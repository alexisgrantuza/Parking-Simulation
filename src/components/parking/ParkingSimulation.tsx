"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Canvas } from "@react-three/fiber";
import { OrbitControls, PerspectiveCamera, Sky } from "@react-three/drei";
import {
  SLOTS,
  SLOT_TYPES,
  TOTAL_SLOTS,
  ROUTE,
  countByType,
  type Slot,
  type SlotType,
} from "@/lib/parkingLayout";
import { Scene } from "./Scene";

const TYPE_ORDER: SlotType[] = ["regular", "pwd", "senior", "motorcycle", "bicycle"];

const TYPE_ICON: Record<SlotType, string> = {
  regular: "🚗",
  pwd: "♿",
  senior: "🧓",
  motorcycle: "🏍️",
  bicycle: "🚲",
};

// Weighted mix used for automatic arrivals so every vehicle class appears on the route.
const ARRIVAL_MIX: SlotType[] = [
  "regular", "regular", "regular", "regular",
  "motorcycle", "motorcycle",
  "bicycle",
  "senior",
  "pwd",
];

function randomArrivalType(): SlotType {
  return ARRIVAL_MIX[Math.floor(Math.random() * ARRIVAL_MIX.length)];
}

export interface TrafficVehicle {
  id: number;
  type: SlotType;
  progress: number;
  targetAt: number | null;
  targetSlotId: string | null;
  phase: "lane" | "parking";
  parkingT: number;
  color: string;
}

const VEHICLE_COLORS = [
  "#ef4444",
  "#2563eb",
  "#f8fafc",
  "#111827",
  "#f59e0b",
  "#10b981",
  "#7c3aed",
  "#ea580c",
  "#64748b",
  "#0ea5e9",
];

const TRAFFIC_PATH: [number, number][] = ROUTE;

const PATH_METRICS = buildPathMetrics(TRAFFIC_PATH);

function buildPathMetrics(points: [number, number][]) {
  const lengths = [0];
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    total += Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]);
    lengths.push(total);
  }
  return { lengths, total };
}

export function trafficPointAt(progress: number) {
  const distance = Math.max(0, Math.min(1, progress)) * PATH_METRICS.total;
  let segment = 0;
  for (let i = 0; i < TRAFFIC_PATH.length - 1; i++) {
    if (distance >= PATH_METRICS.lengths[i] && distance <= PATH_METRICS.lengths[i + 1]) {
      segment = i;
      break;
    }
  }

  const start = TRAFFIC_PATH[segment];
  const end = TRAFFIC_PATH[segment + 1] ?? TRAFFIC_PATH[segment];
  const length = Math.max(0.001, PATH_METRICS.lengths[segment + 1] - PATH_METRICS.lengths[segment]);
  const t = (distance - PATH_METRICS.lengths[segment]) / length;
  const x = start[0] + (end[0] - start[0]) * t;
  const z = start[1] + (end[1] - start[1]) * t;
  const rot = Math.atan2(end[0] - start[0], end[1] - start[1]);
  return { x, z, rot };
}

function progressForSlot(slot: Slot) {
  let bestProgress = 0.2;
  let bestDistance = Infinity;

  for (let i = 0; i <= 240; i++) {
    const progress = i / 240;
    const point = trafficPointAt(progress);
    const distance = Math.hypot(point.x - slot.x, point.z - slot.z);
    if (distance < bestDistance) {
      bestDistance = distance;
      bestProgress = progress;
    }
  }

  return Math.min(0.88, Math.max(0.08, bestProgress));
}

function initialOccupancy() {
  const occupied = new Set<string>();
  SLOTS.forEach((slot, index) => {
    const seed = Math.abs(Math.sin(index * 12.9898) * 43758.5453) % 1;
    const chance =
      slot.type === "regular" ? 0.44 : slot.type === "motorcycle" ? 0.32 : 0.25;
    if (seed < chance) occupied.add(slot.id);
  });
  return occupied;
}

function findAvailableSlot(
  type: SlotType,
  occupied: Set<string>,
  vehicles: TrafficVehicle[],
) {
  const reserved = new Set(
    vehicles
      .map((vehicle) => vehicle.targetSlotId)
      .filter((slotId): slotId is string => Boolean(slotId)),
  );

  return SLOTS.find(
    (slot) => slot.type === type && !occupied.has(slot.id) && !reserved.has(slot.id),
  );
}

function useInterval(callback: () => void, delay: number | null) {
  const saved = useRef(callback);

  useEffect(() => {
    saved.current = callback;
  }, [callback]);

  useEffect(() => {
    if (delay === null) return;
    const interval = window.setInterval(() => saved.current(), delay);
    return () => window.clearInterval(interval);
  }, [delay]);
}

export default function ParkingSimulation() {
  const [occupied, setOccupied] = useState<Set<string>>(initialOccupancy);
  const [hovered, setHovered] = useState<Slot | null>(null);
  const [night, setNight] = useState(false);
  const [autoArrivals, setAutoArrivals] = useState(true);
  const [selectedType, setSelectedType] = useState<SlotType>("regular");
  const [vehicles, setVehicles] = useState<TrafficVehicle[]>([]);
  const [lastEvent, setLastEvent] = useState("3D facility active: vehicles follow the marked internal route.");
  const [showControls, setShowControls] = useState(false);
  const nextVehicleId = useRef(1);
  const lastFrame = useRef<number | null>(null);

  const slotProgress = useMemo(() => {
    const map = new Map<string, number>();
    SLOTS.forEach((slot) => map.set(slot.id, progressForSlot(slot)));
    return map;
  }, []);

  const stats = useMemo(() => {
    const total = countByType();
    const used = TYPE_ORDER.reduce(
      (acc, type) => ({ ...acc, [type]: 0 }),
      {} as Record<SlotType, number>,
    );
    SLOTS.forEach((slot) => {
      if (occupied.has(slot.id)) used[slot.type]++;
    });
    return { total, used };
  }, [occupied]);

  const dispatchVehicle = useCallback(
    (type: SlotType = selectedType) => {
      setVehicles((current) => {
        if (current.length >= 8) {
          setLastEvent("Entry gate is holding traffic because the internal aisle is busy.");
          return current;
        }

        const target = findAvailableSlot(type, occupied, current);
        const id = nextVehicleId.current++;
        setLastEvent(
          target
            ? `${SLOT_TYPES[type].label} vehicle entered and was assigned to ${target.id}.`
            : `${SLOT_TYPES[type].label} vehicle entered, found no matching vacant slot, and will exit.`,
        );

        return [
          ...current,
          {
            id,
            type,
            progress: 0,
            targetAt: target ? slotProgress.get(target.id) ?? 0.5 : null,
            targetSlotId: target?.id ?? null,
            phase: "lane",
            parkingT: 0,
            color: VEHICLE_COLORS[id % VEHICLE_COLORS.length],
          },
        ];
      });
    },
    [occupied, selectedType, slotProgress],
  );

  useInterval(() => {
    if (autoArrivals) dispatchVehicle(randomArrivalType());
  }, autoArrivals ? 2600 : null);

  useEffect(() => {
    let frameId = 0;

    const tick = (time: number) => {
      const previous = lastFrame.current ?? time;
      const dt = Math.min(0.05, (time - previous) / 1000);
      lastFrame.current = time;

      setVehicles((current) => {
        if (current.length === 0) return current;

        const ordered = [...current].sort((a, b) => b.progress - a.progress);
        const updatedById = new Map<number, TrafficVehicle>();
        const completed = new Set<number>();
        let frontProgress = 1.2;
        let changed = false;

        ordered.forEach((vehicle) => {
          const next = { ...vehicle };

          if (vehicle.phase === "parking") {
            next.parkingT = Math.min(1, vehicle.parkingT + dt * 0.65);
            if (next.parkingT >= 1) completed.add(vehicle.id);
            updatedById.set(vehicle.id, next);
            frontProgress = Math.min(frontProgress, vehicle.progress);
            changed = true;
            return;
          }

          const desiredProgress = vehicle.progress + dt * 0.085;
          const cappedProgress = Math.min(desiredProgress, frontProgress - 0.032);
          next.progress = Math.max(vehicle.progress, cappedProgress);

          if (vehicle.targetAt !== null && next.progress >= vehicle.targetAt) {
            next.progress = vehicle.targetAt;
            next.phase = "parking";
            next.parkingT = 0;
          }

          if (vehicle.targetAt === null && next.progress >= 1) {
            completed.add(vehicle.id);
            setLastEvent("The lot stayed full for that vehicle, so it drove out through the exit.");
          }

          if (next.progress !== vehicle.progress || next.phase !== vehicle.phase) changed = true;
          updatedById.set(vehicle.id, next);
          frontProgress = Math.min(frontProgress, next.progress);
        });

        completed.forEach((id) => {
          const vehicle = current.find((item) => item.id === id);
          if (vehicle?.targetSlotId) {
            setOccupied((previousOccupied) => {
              const nextOccupied = new Set(previousOccupied);
              nextOccupied.add(vehicle.targetSlotId as string);
              return nextOccupied;
            });
            setLastEvent(`${vehicle.targetSlotId} is now occupied. Following cars waited instead of bypassing.`);
          }
        });

        if (!changed && completed.size === 0) return current;
        return current
          .map((vehicle) => updatedById.get(vehicle.id) ?? vehicle)
          .filter((vehicle) => !completed.has(vehicle.id));
      });

      frameId = window.requestAnimationFrame(tick);
    };

    frameId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frameId);
  }, []);

  const toggleSlot = useCallback((id: string) => {
    setOccupied((previous) => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const clearLot = () => {
    setOccupied(new Set());
    setVehicles([]);
    setLastEvent("All slots were cleared. New vehicles can park normally.");
  };

  const fillLot = () => {
    setOccupied(new Set(SLOTS.map((slot) => slot.id)));
    setVehicles([]);
    setLastEvent("The facility is full. Incoming vehicles will inspect the route and leave.");
  };

  const totalUsed = occupied.size;
  const available = TOTAL_SLOTS - totalUsed;
  const occupancyPct = Math.round((totalUsed / TOTAL_SLOTS) * 100);

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-slate-950 text-white">
      <Canvas
        dpr={[1, 1.5]}
        gl={{ antialias: true, powerPreference: "high-performance" }}
        shadows
        onCreated={({ gl }) => {
          gl.domElement.setAttribute("data-testid", "parking-3d-canvas");
          gl.domElement.addEventListener(
            "webglcontextlost",
            (event) => event.preventDefault(),
            false,
          );
        }}
      >
        <PerspectiveCamera makeDefault position={[6, 66, -96]} fov={42} near={0.1} far={500} />
        <OrbitControls
          makeDefault
          target={[0, 0, -2]}
          enableRotate
          enablePan
          enableZoom
          minDistance={28}
          maxDistance={230}
          maxPolarAngle={Math.PI / 2.05}
          enableDamping
        />
        {!night && <Sky distance={450000} sunPosition={[45, 45, 20]} turbidity={6} rayleigh={1.4} />}
        <color attach="background" args={[night ? "#08111f" : "#b8d7ee"]} />
        <fog attach="fog" args={[night ? "#08111f" : "#cde3f6", 120, 290]} />
        <Scene
          occupied={occupied}
          hoveredId={hovered?.id ?? null}
          onToggle={toggleSlot}
          onHover={setHovered}
          night={night}
          trafficVehicles={vehicles}
          trafficPointAt={trafficPointAt}
        />
      </Canvas>

      {/* Mobile Drawer Toggle Button */}
      <button
        onClick={() => setShowControls(prev => !prev)}
        className="absolute right-4 top-4 z-50 flex h-10 w-10 items-center justify-center rounded-xl bg-slate-900/90 border border-slate-700/80 text-white shadow-lg lg:hidden hover:bg-slate-800 active:scale-95 transition-all cursor-pointer"
        title="Toggle controls"
      >
        {showControls ? (
          <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M6 18L18 6M6 6l12 12" />
          </svg>
        ) : (
          <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M4 6h16M4 12h16M4 18h16" />
          </svg>
        )}
      </button>

      {/* ---- Title / Header (Desktop) ---- */}
      <div className="pointer-events-none absolute inset-x-0 top-0 hidden justify-center p-4 lg:flex">
        <div className="glass pointer-events-auto border border-white/10 px-6 py-3 text-center shadow-2xl backdrop-blur-md max-w-xl">
          <h1 className="text-sm font-extrabold uppercase tracking-widest text-white sm:text-base">
            Parking Facility Simulation
          </h1>
          <p className="text-[10px] text-slate-300 font-medium mt-0.5">
            J.P. Rizal St., Sherinah, Quezon · Lot Area: ±8,000 SQ.M. · Design Code: NBCP 2015
          </p>
        </div>
      </div>

      {/* ---- Left: Occupancy Dashboard (Desktop) ---- */}
      <aside className="sim-scroll absolute left-4 top-20 hidden w-76 max-h-[calc(100vh-12rem)] flex-col gap-4 overflow-auto lg:flex">
        {/* Thesis Details Card */}
        <div className="glass p-4 border border-white/10">
          <p className="text-[9px] font-black uppercase tracking-wider text-blue-400 mb-1.5">Project Overview</p>
          <div className="text-[11px] text-slate-300 space-y-1">
            <div className="flex justify-between"><span className="text-slate-500">Design Standard:</span><span className="font-medium text-white">NBCP Rule VII & VIII</span></div>
            <div className="flex justify-between"><span className="text-slate-500">Total Lot Area:</span><span className="font-medium text-white">8,012.00 sq.m.</span></div>
            <div className="flex justify-between"><span className="text-slate-500">Total Car Slots:</span><span className="font-medium text-white">{stats.total.regular + stats.total.pwd + stats.total.senior} Slots</span></div>
            <div className="flex justify-between"><span className="text-slate-500">Motorcycle/Bicycle:</span><span className="font-medium text-white">60 Slots</span></div>
          </div>
        </div>

        <div className="glass p-4 border border-white/10">
          <div className="mb-3 flex items-end justify-between">
            <div>
              <p className="text-[10px] font-black uppercase tracking-wider text-slate-400">Total Occupancy</p>
              <p className="text-3xl font-extrabold leading-none mt-1">
                {occupancyPct}<span className="text-base font-normal text-slate-400">%</span>
              </p>
            </div>
            <div className="text-right text-[11px] text-slate-300">
              <p><span className="font-semibold text-emerald-400">{available}</span> vacant</p>
              <p><span className="font-semibold text-rose-400">{totalUsed}</span> occupied</p>
              <p className="text-slate-500 text-[10px]">of {TOTAL_SLOTS} slots</p>
            </div>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800/80">
            <div
              className="h-full rounded-full bg-gradient-to-r from-emerald-500 via-teal-500 to-blue-500 transition-all duration-500"
              style={{ width: `${occupancyPct}%` }}
            />
          </div>

          <div className="mt-4 space-y-3">
            {TYPE_ORDER.map((type) => {
              const used = stats.used[type];
              const tot = stats.total[type];
              const free = tot - used;
              const pc = tot ? (used / tot) * 100 : 0;
              return (
                <div key={type}>
                  <div className="mb-1 flex items-center gap-2 text-xs">
                    <span className="text-sm leading-none">{TYPE_ICON[type]}</span>
                    <span
                      className="h-2 w-2 shrink-0 rounded-full"
                      style={{ background: SLOT_TYPES[type].color }}
                    />
                    <span className="flex-1 truncate text-slate-300 font-medium">
                      {SLOT_TYPES[type].label}
                    </span>
                    <span className="tabular-nums text-slate-400 text-[11px]">
                      <span className="font-semibold text-emerald-400">{free}</span>/{tot}
                    </span>
                  </div>
                  <div className="h-1 w-full overflow-hidden rounded-full bg-slate-800/50">
                    <div
                      className="h-full rounded-full transition-all duration-300"
                      style={{ width: `${pc}%`, background: SLOT_TYPES[type].color }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="glass p-4 border border-white/10">
          <p className="mb-2.5 text-[10px] font-black uppercase tracking-wider text-slate-400">
            Accessible Allocations
          </p>
          <div className="grid grid-cols-2 gap-2.5">
            <div className="rounded-xl bg-blue-500/10 border border-blue-500/20 p-2.5 text-center">
              <p className="text-xl font-black text-blue-300">{stats.total.pwd - stats.used.pwd}</p>
              <p className="text-[9px] text-slate-400 font-bold uppercase mt-0.5">♿ PWD Free</p>
            </div>
            <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/20 p-2.5 text-center">
              <p className="text-xl font-black text-emerald-300">{stats.total.senior - stats.used.senior}</p>
              <p className="text-[9px] text-slate-400 font-bold uppercase mt-0.5">🧓 Senior Free</p>
            </div>
          </div>
        </div>
      </aside>

      {/* ---- Right: Live Event Log (Desktop) ---- */}
      <aside className="absolute right-4 top-20 hidden w-72 lg:block">
        <div className="glass p-4 border border-white/10">
          <p className="mb-2.5 flex items-center gap-2 text-[10px] font-black uppercase tracking-wider text-slate-400">
            <span className="relative flex h-2 w-2">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
            </span>
            Simulation Telemetry
          </p>
          <div className="rounded-lg bg-slate-950/40 p-2.5 border border-white/5 min-h-[4rem]">
            <p className="text-xs leading-relaxed text-slate-200 font-medium">{lastEvent}</p>
          </div>
          <p className="mt-3 border-t border-white/10 pt-3 text-[10px] leading-relaxed text-slate-400">
            Vehicles enter the entry gate, follow the designated one-way path, queue behind parked cars, and dock at vacant slot allocations.
          </p>
        </div>
      </aside>

      {/* ---- Bottom: Control Dock (Desktop) ---- */}
      <div className="absolute bottom-4 left-1/2 -translate-x-1/2 hidden w-[min(640px,calc(100vw-2rem))] lg:block">
        <div className="glass flex flex-wrap items-center gap-2 p-2.5 border border-white/10 shadow-2xl">
          <span className="px-1.5 text-[9px] font-black uppercase tracking-wider text-slate-400">Admit</span>
          {TYPE_ORDER.map((type) => (
            <button
              key={type}
              className={`type-chip cursor-pointer ${selectedType === type ? "is-active" : ""}`}
              onClick={() => setSelectedType(type)}
              title={SLOT_TYPES[type].label}
            >
              <span className="text-sm leading-none">{TYPE_ICON[type]}</span>
              <span className="text-[10px] font-bold">{SLOT_TYPES[type].label.replace(" (Accessible)", "")}</span>
            </button>
          ))}
          <button className="sim-button cursor-pointer font-bold" onClick={() => dispatchVehicle()}>
            ➕ Admit
          </button>

          <span className="mx-1.5 h-6 w-px bg-white/15" />

          <button
            className={`sim-button cursor-pointer ${autoArrivals ? "is-active" : ""}`}
            onClick={() => setAutoArrivals((value) => !value)}
          >
            {autoArrivals ? "⏸ Stop Auto" : "▶ Start Auto"}
          </button>
          <button className="sim-button cursor-pointer" onClick={() => setNight((value) => !value)}>
            {night ? "☀️ Day" : "🌙 Night"}
          </button>
          <button className="sim-button cursor-pointer bg-red-955/40 border-red-900/40 hover:bg-red-900/60" onClick={clearLot}>
            Empty
          </button>
          <button className="sim-button cursor-pointer bg-slate-800/80" onClick={fillLot}>
            Fill
          </button>

          <div className="w-full mt-2 pt-2 border-t border-white/5 flex items-center justify-between text-[10px] text-slate-400">
            <div>
              {hovered
                ? `Active Target: ${hovered.id} · ${SLOT_TYPES[hovered.type].label} · ${occupied.has(hovered.id) ? "Occupied" : "Vacant"}`
                : "Controls: drag to orbit · scroll to zoom · click slot to toggle occupancy"}
            </div>
            <div className="text-[9px] font-semibold text-slate-500 uppercase tracking-widest">
              thesis simulation dashboard
            </div>
          </div>
        </div>
      </div>

      {/* ---- Mobile Sidebar Drawer ---- */}
      <div
        className={`fixed inset-y-0 left-0 z-40 w-80 max-w-[85vw] transform bg-slate-950/95 border-r border-slate-800/80 p-5 shadow-2xl backdrop-blur-xl transition-transform duration-300 ease-out lg:hidden overflow-y-auto flex flex-col gap-5 ${
          showControls ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="pt-8">
          <h1 className="text-xs font-black tracking-widest text-white uppercase">
            Parking Facility Simulation
          </h1>
          <p className="text-[9px] text-slate-400 mt-0.5">
            Thesis Project · J.P. Rizal St., Quezon
          </p>
        </div>

        {/* Project info widget */}
        <div className="rounded-xl border border-white/10 bg-slate-900/40 p-3 text-[11px] space-y-1">
          <div className="flex justify-between"><span className="text-slate-500">Standard:</span><span className="font-medium text-slate-200">NBCP Rule VII & VIII</span></div>
          <div className="flex justify-between"><span className="text-slate-500">Lot Area:</span><span className="font-medium text-slate-200">8,012.00 sq.m.</span></div>
          <div className="flex justify-between"><span className="text-slate-500">Total Slots:</span><span className="font-medium text-slate-200">{TOTAL_SLOTS} Allocations</span></div>
        </div>

        {/* Occupancy metrics */}
        <div className="rounded-xl border border-white/10 bg-slate-900/40 p-3">
          <p className="text-[10px] font-black uppercase tracking-wider text-slate-400 mb-2">Occupancy State</p>
          <div className="flex items-baseline justify-between mb-1.5">
            <span className="text-2xl font-extrabold text-white">{occupancyPct}%</span>
            <span className="text-xs text-slate-400">{available} vacant</span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800/80">
            <div
              className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-blue-500 transition-all duration-300"
              style={{ width: `${occupancyPct}%` }}
            />
          </div>
        </div>

        {/* Allocation breakdown */}
        <div className="rounded-xl border border-white/10 bg-slate-900/40 p-3 space-y-2">
          <p className="text-[10px] font-black uppercase tracking-wider text-slate-400">Class Breakdown</p>
          {TYPE_ORDER.map((type) => {
            const used = stats.used[type];
            const tot = stats.total[type];
            const free = tot - used;
            return (
              <div key={type} className="flex items-center justify-between text-xs">
                <span className="flex items-center gap-1.5 font-medium text-slate-300">
                  <span className="text-sm">{TYPE_ICON[type]}</span>
                  {SLOT_TYPES[type].label.split(" ")[0]}
                </span>
                <span className="tabular-nums text-slate-400 text-[11px]">
                  <span className="font-semibold text-emerald-400">{free}</span>/{tot} free
                </span>
              </div>
            );
          })}
        </div>

        {/* Admit controls */}
        <div className="rounded-xl border border-white/10 bg-slate-900/40 p-3 space-y-3">
          <p className="text-[10px] font-black uppercase tracking-wider text-slate-400">Operations</p>
          <div className="grid grid-cols-2 gap-1.5">
            {TYPE_ORDER.map((type) => (
              <button
                key={type}
                className={`type-chip justify-center cursor-pointer ${selectedType === type ? "is-active" : ""}`}
                onClick={() => setSelectedType(type)}
              >
                <span className="text-sm">{TYPE_ICON[type]}</span>
                <span className="text-[10px] font-bold truncate">{SLOT_TYPES[type].label.split(" ")[0]}</span>
              </button>
            ))}
          </div>
          <div className="flex flex-col gap-1.5">
            <button className="sim-button justify-center cursor-pointer font-bold w-full" onClick={() => dispatchVehicle()}>
              ➕ Admit Vehicle
            </button>
            <button
              className={`sim-button justify-center cursor-pointer w-full ${autoArrivals ? "is-active" : ""}`}
              onClick={() => setAutoArrivals((value) => !value)}
            >
              {autoArrivals ? "⏸ Stop Auto" : "▶ Start Auto"}
            </button>
            <button className="sim-button justify-center cursor-pointer w-full" onClick={() => setNight((value) => !value)}>
              {night ? "☀️ Day Mode" : "🌙 Night Mode"}
            </button>
            <div className="grid grid-cols-2 gap-1.5 mt-1">
              <button className="sim-button justify-center cursor-pointer bg-red-955/40 border-red-900/40 hover:bg-red-900/60 w-full" onClick={clearLot}>
                Clear
              </button>
              <button className="sim-button justify-center cursor-pointer bg-slate-800/80 w-full" onClick={fillLot}>
                Fill
              </button>
            </div>
          </div>
        </div>

        {/* Telemetry log inside mobile */}
        <div className="rounded-xl border border-white/10 bg-slate-900/40 p-3 mt-auto">
          <p className="text-[9px] font-black uppercase tracking-wider text-slate-400 mb-1.5">Activity Log</p>
          <p className="text-[11px] leading-relaxed text-slate-300 min-h-[2.5rem] italic">&ldquo;{lastEvent}&rdquo;</p>
        </div>
      </div>
    </main>
  );
}
