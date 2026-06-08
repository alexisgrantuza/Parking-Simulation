"use client";

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Canvas, type ThreeEvent } from "@react-three/fiber";
import { OrbitControls, PerspectiveCamera, useGLTF, Html, Sky } from "@react-three/drei";
import * as THREE from "three";

/* ----------------------------- Types & config ----------------------------- */

type SlotType = "regular" | "pwd" | "senior" | "motorcycle" | "bicycle";
type Vec3 = [number, number, number];
type Mode = "view" | "place" | "delete" | "route";

interface TypeInfo {
  key: SlotType;
  label: string;
  color: string;
  icon: string;
  r: number;
}

const TYPES: TypeInfo[] = [
  { key: "regular", label: "Regular", color: "#cbd5e1", icon: "🚗", r: 1.4 },
  { key: "pwd", label: "PWD", color: "#2563eb", icon: "♿", r: 1.7 },
  { key: "senior", label: "Senior", color: "#16a34a", icon: "🧓", r: 1.4 },
  { key: "motorcycle", label: "Motorcycle", color: "#f59e0b", icon: "🏍️", r: 0.8 },
  { key: "bicycle", label: "Bicycle", color: "#06b6d4", icon: "🚲", r: 0.6 },
];
const TYPE_MAP = Object.fromEntries(TYPES.map((t) => [t.key, t])) as Record<SlotType, TypeInfo>;

interface PlacedSlot {
  id: string;
  type: SlotType;
  x: number;
  y: number;
  z: number;
  occupied: boolean;
  approach?: number; // baked route progress where a car peels off toward this slot
  facing?: number; // baked heading (radians) so the car parks aligned to the stall
  color?: string; // color of the car currently parked here (persists the exact car)
}

interface TrafficVehicle {
  id: number;
  type: SlotType;
  progress: number;
  targetSlotId: string | null;
  targetAt: number | null;
  phase: "lane" | "parking";
  parkingT: number;
  color: string;
}

const MODEL_URL = "/parking2.glb";
const STORAGE_KEY = "parking.sim.parking2.v1";
const MODEL_TARGET_SIZE = 100;
const VEHICLE_COLORS = ["#ef4444", "#2563eb", "#f8fafc", "#111827", "#f59e0b", "#10b981", "#7c3aed", "#ea580c", "#64748b", "#0ea5e9"];

function readStoredLayout(): { slots: PlacedSlot[]; route: Vec3[] } {
  if (typeof window === "undefined") return { slots: [], route: [] };
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { slots: [], route: [] };
    const data = JSON.parse(raw) as unknown;
    if (Array.isArray(data)) return { slots: data as PlacedSlot[], route: [] };
    if (data && typeof data === "object") {
      const layout = data as { slots?: PlacedSlot[]; route?: Vec3[] };
      return {
        slots: Array.isArray(layout.slots) ? layout.slots : [],
        route: Array.isArray(layout.route) ? layout.route : [],
      };
    }
  } catch {
    /* ignore */
  }
  return { slots: [], route: [] };
}

/* ----------------------------- Path helpers ----------------------------- */

function buildPath(route: Vec3[]) {
  const lengths = [0];
  let total = 0;
  for (let i = 1; i < route.length; i++) {
    total += Math.hypot(route[i][0] - route[i - 1][0], route[i][2] - route[i - 1][2]);
    lengths.push(total);
  }
  const at = (p: number) => {
    if (route.length === 0) return { x: 0, y: 0, z: 0, rot: 0 };
    if (route.length === 1) return { x: route[0][0], y: route[0][1], z: route[0][2], rot: 0 };
    const dist = Math.max(0, Math.min(1, p)) * total;
    let seg = route.length - 2;
    for (let i = 0; i < route.length - 1; i++) {
      if (dist >= lengths[i] && dist <= lengths[i + 1]) {
        seg = i;
        break;
      }
    }
    const a = route[seg];
    const b = route[seg + 1] ?? route[seg];
    const segLen = Math.max(0.001, lengths[seg + 1] - lengths[seg]);
    const t = (dist - lengths[seg]) / segLen;
    return {
      x: a[0] + (b[0] - a[0]) * t,
      y: a[1] + (b[1] - a[1]) * t,
      z: a[2] + (b[2] - a[2]) * t,
      rot: Math.atan2(b[0] - a[0], b[2] - a[2]),
    };
  };
  return { total, at };
}

// Realistic turn-in: a quadratic curve that leaves the aisle along the driving direction
// and arrives at the stall along its facing line, with the car always pointing where it moves.
function parkPose(
  lane: { x: number; z: number; rot: number },
  slot: { x: number; z: number; facing?: number },
  t: number,
) {
  const facing = slot.facing ?? Math.atan2(slot.x - lane.x, slot.z - lane.z);
  const d0x = Math.sin(lane.rot);
  const d0z = Math.cos(lane.rot);
  const d2x = Math.sin(facing);
  const d2z = Math.cos(facing);
  const Dx = slot.x - lane.x;
  const Dz = slot.z - lane.z;
  const det = d0x * d2z - d0z * d2x;

  let p1x: number;
  let p1z: number;
  if (Math.abs(det) < 1e-4) {
    p1x = (lane.x + slot.x) / 2;
    p1z = (lane.z + slot.z) / 2;
  } else {
    const s = (Dx * d2z - Dz * d2x) / det;
    p1x = lane.x + s * d0x;
    p1z = lane.z + s * d0z;
  }

  const mt = 1 - t;
  const x = mt * mt * lane.x + 2 * mt * t * p1x + t * t * slot.x;
  const z = mt * mt * lane.z + 2 * mt * t * p1z + t * t * slot.z;
  const tanx = 2 * mt * (p1x - lane.x) + 2 * t * (slot.x - p1x);
  const tanz = 2 * mt * (p1z - lane.z) + 2 * t * (slot.z - p1z);
  const rot = Math.abs(tanx) + Math.abs(tanz) > 1e-4 ? Math.atan2(tanx, tanz) : facing;
  return { x, z, rot };
}

function progressForSlot(slot: PlacedSlot, path: ReturnType<typeof buildPath>) {
  let best = 0.2;
  let bestDist = Infinity;
  for (let i = 0; i <= 200; i++) {
    const p = i / 200;
    const pt = path.at(p);
    const d = Math.hypot(pt.x - slot.x, pt.z - slot.z);
    if (d < bestDist) {
      bestDist = d;
      best = p;
    }
  }
  return Math.min(0.9, Math.max(0.06, best));
}

/* ------------------------------- GLB model ------------------------------- */

function Model({ onPick }: { onPick: (p: THREE.Vector3) => void }) {
  const { scene } = useGLTF(MODEL_URL);
  const { rotation, scale, position } = useMemo(() => {
    const box0 = new THREE.Box3().setFromObject(scene);
    const size = new THREE.Vector3();
    box0.getSize(size);
    // The "up" axis is the thinnest dimension; rotate so the model lies flat (Y-up).
    const dims = [size.x, size.y, size.z];
    const upIdx = dims.indexOf(Math.min(...dims));
    const rotation: Vec3 = upIdx === 2 ? [-Math.PI / 2, 0, 0] : upIdx === 0 ? [0, 0, Math.PI / 2] : [0, 0, 0];

    const rotMat = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rotation[0], rotation[1], rotation[2]));
    const rbox = box0.clone().applyMatrix4(rotMat);
    const rsize = new THREE.Vector3();
    const rcenter = new THREE.Vector3();
    rbox.getSize(rsize);
    rbox.getCenter(rcenter);
    const maxDim = Math.max(rsize.x, rsize.z) || 1;
    const s = MODEL_TARGET_SIZE / maxDim;
    const position: Vec3 = [-rcenter.x * s, -rbox.min.y * s, -rcenter.z * s];
    return { rotation, scale: s, position };
  }, [scene]);
  return (
    <group position={position} scale={scale} rotation={rotation}>
      <primitive
        object={scene}
        onClick={(e: ThreeEvent<MouseEvent>) => {
          e.stopPropagation();
          onPick(e.point.clone());
        }}
      />
    </group>
  );
}
useGLTF.preload(MODEL_URL);

/* ------------------------------- Vehicles ------------------------------- */

function VehicleMesh({ type, color }: { type: SlotType; color: string }) {
  if (type === "motorcycle")
    return (
      <mesh position={[0, 0.4, 0]}>
        <boxGeometry args={[0.45, 0.5, 1.6]} />
        <meshStandardMaterial color={color} />
      </mesh>
    );
  if (type === "bicycle")
    return (
      <mesh position={[0, 0.45, 0]}>
        <boxGeometry args={[0.14, 0.7, 1.2]} />
        <meshStandardMaterial color="#1f2937" />
      </mesh>
    );
  return (
    <group>
      <mesh position={[0, 0.5, 0]}>
        <boxGeometry args={[1.8, 0.55, 4.2]} />
        <meshStandardMaterial color={color} metalness={0.2} roughness={0.5} />
      </mesh>
      <mesh position={[0, 1.0, -0.1]}>
        <boxGeometry args={[1.55, 0.5, 2.2]} />
        <meshStandardMaterial color={color} metalness={0.2} roughness={0.4} />
      </mesh>
    </group>
  );
}

/* ------------------------------- Markers -------------------------------- */

function Markers({
  slots,
  mode,
  hoveredId,
  onSlotClick,
  onHover,
}: {
  slots: PlacedSlot[];
  mode: Mode;
  hoveredId: string | null;
  onSlotClick: (id: string) => void;
  onHover: (id: string | null) => void;
}) {
  return (
    <group>
      {slots.map((s) => {
        const info = TYPE_MAP[s.type];
        const hov = hoveredId === s.id;
        return (
          <group key={s.id} position={[s.x, s.y + 0.06, s.z]}>
            <mesh
              rotation={[-Math.PI / 2, 0, 0]}
              onClick={(e) => {
                e.stopPropagation();
                if (mode === "place" || mode === "route") return;
                onSlotClick(s.id);
              }}
              onPointerOver={(e) => {
                e.stopPropagation();
                onHover(s.id);
                document.body.style.cursor = mode === "delete" ? "not-allowed" : "pointer";
              }}
              onPointerOut={() => {
                onHover(null);
                document.body.style.cursor = "auto";
              }}
            >
              <circleGeometry args={[info.r, 28]} />
              <meshStandardMaterial
                color={mode === "delete" && hov ? "#ef4444" : s.occupied ? "#475569" : info.color}
                emissive={hov ? "#fde047" : "#000000"}
                emissiveIntensity={hov ? 0.5 : 0}
                transparent
                opacity={0.85}
              />
            </mesh>
            {/* heading arrow so you can see which way a car will park */}
            {s.facing != null && !s.occupied && (
              <group rotation={[0, s.facing, 0]}>
                <mesh position={[0, 0.12, info.r + 0.3]} rotation={[Math.PI / 2, 0, 0]}>
                  <coneGeometry args={[0.4, 1, 10]} />
                  <meshStandardMaterial color="#f8fafc" />
                </mesh>
              </group>
            )}
            {s.occupied && (
              <group rotation={[0, s.facing ?? 0, 0]}>
                <VehicleMesh type={s.type} color={s.color ?? info.color} />
              </group>
            )}
          </group>
        );
      })}
    </group>
  );
}

function PendingMarker({ pos }: { pos: Vec3 }) {
  return (
    <mesh position={[pos[0], pos[1] + 0.08, pos[2]]} rotation={[-Math.PI / 2, 0, 0]}>
      <ringGeometry args={[1.1, 1.5, 24]} />
      <meshStandardMaterial color="#fde047" emissive="#facc15" emissiveIntensity={0.6} transparent opacity={0.9} />
    </mesh>
  );
}

/* ----------------------- Parking-approach routes ----------------------- */

function ParkingApproaches({ slots, path }: { slots: PlacedSlot[]; path: ReturnType<typeof buildPath> }) {
  return (
    <group>
      {slots.map((s) => {
        if (s.approach == null) return null;
        const lane = path.at(s.approach);
        const mx = (lane.x + s.x) / 2;
        const my = (lane.y + s.y) / 2;
        const mz = (lane.z + s.z) / 2;
        const len = Math.hypot(s.x - lane.x, s.z - lane.z);
        if (len < 0.01) return null;
        const rot = Math.atan2(s.x - lane.x, s.z - lane.z);
        return (
          <mesh key={s.id} position={[mx, my + 0.07, mz]} rotation={[0, rot, 0]}>
            <boxGeometry args={[0.18, 0.04, len]} />
            <meshStandardMaterial color="#a7f3d0" emissive="#34d399" emissiveIntensity={0.3} />
          </mesh>
        );
      })}
    </group>
  );
}

/* ------------------------------- Route viz ------------------------------ */

function RouteViz({ route }: { route: Vec3[] }) {
  return (
    <group>
      {route.map((p, i) => (
        <mesh key={i} position={[p[0], p[1] + 0.1, p[2]]}>
          <sphereGeometry args={[0.6, 12, 12]} />
          <meshStandardMaterial color="#38bdf8" emissive="#0ea5e9" emissiveIntensity={0.4} />
        </mesh>
      ))}
      {route.slice(0, -1).map((a, i) => {
        const b = route[i + 1];
        const mx = (a[0] + b[0]) / 2;
        const my = (a[1] + b[1]) / 2;
        const mz = (a[2] + b[2]) / 2;
        const len = Math.hypot(b[0] - a[0], b[2] - a[2]);
        const rot = Math.atan2(b[0] - a[0], b[2] - a[2]);
        return (
          <mesh key={`l${i}`} position={[mx, my + 0.08, mz]} rotation={[0, rot, 0]}>
            <boxGeometry args={[0.25, 0.05, len]} />
            <meshStandardMaterial color="#7dd3fc" emissive="#38bdf8" emissiveIntensity={0.3} />
          </mesh>
        );
      })}
    </group>
  );
}

function MovingTraffic({
  vehicles,
  slots,
  path,
}: {
  vehicles: TrafficVehicle[];
  slots: PlacedSlot[];
  path: ReturnType<typeof buildPath>;
}) {
  return (
    <group>
      {vehicles.map((v) => {
        const lane = path.at(v.progress);
        const slot = v.targetSlotId ? slots.find((s) => s.id === v.targetSlotId) : null;
        const parking = v.phase === "parking" && slot;
        const t = parking ? v.parkingT : 0;
        const pose = parking ? parkPose(lane, slot, t) : null;
        const x = pose ? pose.x : lane.x;
        const z = pose ? pose.z : lane.z;
        const y = slot ? lane.y + (slot.y - lane.y) * t : lane.y;
        const rot = pose ? pose.rot : lane.rot;
        return (
          <group key={v.id} position={[x, y + 0.05, z]} rotation={[0, rot, 0]}>
            <VehicleMesh type={v.type} color={v.color} />
          </group>
        );
      })}
    </group>
  );
}

function Loader() {
  return (
    <Html center>
      <div className="rounded-lg bg-slate-900/80 px-4 py-2 text-sm text-slate-100 shadow-lg backdrop-blur">
        Loading 3D model…
      </div>
    </Html>
  );
}

function useInterval(cb: () => void, delay: number | null) {
  const saved = useRef(cb);
  useEffect(() => {
    saved.current = cb;
  }, [cb]);
  useEffect(() => {
    if (delay === null) return;
    const id = window.setInterval(() => saved.current(), delay);
    return () => window.clearInterval(id);
  }, [delay]);
}

/* ------------------------------- Main UI -------------------------------- */

export default function ParkingModel() {
  const [initialLayout] = useState(readStoredLayout);
  const [slots, setSlots] = useState<PlacedSlot[]>(initialLayout.slots);
  const [route, setRoute] = useState<Vec3[]>(initialLayout.route);
  const [mode, setMode] = useState<Mode>("view");
  const [placeType, setPlaceType] = useState<SlotType>("regular");
  const [pendingPos, setPendingPos] = useState<Vec3 | null>(null);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [vehicles, setVehicles] = useState<TrafficVehicle[]>([]);
  const [auto, setAuto] = useState(false);
  const [loaded] = useState(true);

  const nextId = useRef(1);
  const lastFrame = useRef<number | null>(null);

  const path = useMemo(() => buildPath(route), [route]);
  const pathRef = useRef(path);
  const slotsRef = useRef(slots);
  const vehiclesRef = useRef(vehicles);
  useEffect(() => {
    pathRef.current = path;
  }, [path]);
  useEffect(() => {
    slotsRef.current = slots;
  }, [slots]);
  useEffect(() => {
    vehiclesRef.current = vehicles;
  }, [vehicles]);

  // persist
  useEffect(() => {
    if (!loaded) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ slots, route }));
    } catch {
      /* ignore */
    }
  }, [slots, route, loaded]);

  const onPick = useCallback(
    (p: THREE.Vector3) => {
      if (mode === "place") {
        if (!pendingPos) {
          // first click: stall position
          setPendingPos([p.x, p.y, p.z]);
        } else {
          // second click: the direction the car's nose should point (aligns to the stall line)
          const facing = Math.atan2(p.x - pendingPos[0], p.z - pendingPos[2]);
          setSlots((prev) => [
            ...prev,
            {
              id: `${placeType}-${Date.now()}-${Math.round(Math.random() * 1e4)}`,
              type: placeType,
              x: pendingPos[0],
              y: pendingPos[1],
              z: pendingPos[2],
              occupied: false,
              facing,
            },
          ]);
          setPendingPos(null);
        }
      } else if (mode === "route") {
        setRoute((prev) => [...prev, [p.x, p.y, p.z]]);
      }
    },
    [mode, placeType, pendingPos],
  );

  // reset a half-placed slot when leaving place mode
  useEffect(() => {
    if (mode !== "place") setPendingPos(null);
  }, [mode]);

  const onSlotClick = useCallback(
    (id: string) => {
      if (mode === "delete") setSlots((prev) => prev.filter((s) => s.id !== id));
      else setSlots((prev) => prev.map((s) => (s.id === id ? { ...s, occupied: !s.occupied } : s)));
    },
    [mode],
  );

  // Bake a parking route for every placed slot: the point on the main route where the
  // car peels off, and the heading so it parks aligned to the stall line.
  const generateRoutes = useCallback(() => {
    if (route.length < 2) {
      alert("Draw the main driving route first (🛣 Draw route, at least 2 points).");
      return;
    }
    const p = buildPath(route);
    setSlots((prev) =>
      prev.map((s) => {
        const approach = progressForSlot(s, p);
        const lane = p.at(approach);
        // keep the heading set when placing the stall; only fall back if it was never set
        const facing = s.facing ?? Math.atan2(s.x - lane.x, s.z - lane.z);
        return { ...s, approach, facing };
      }),
    );
  }, [route]);

  // Send a car to a RANDOM free slot (must have a baked parking route).
  const dispatchRandom = useCallback(() => {
    if (route.length < 2) return;
    setVehicles((current) => {
      if (current.length >= 8) return current;
      const reserved = new Set(current.map((v) => v.targetSlotId).filter(Boolean) as string[]);
      const free = slotsRef.current.filter((s) => !s.occupied && s.approach != null && !reserved.has(s.id));
      if (free.length === 0) return current;
      const target = free[Math.floor(Math.random() * free.length)];
      const id = nextId.current++;
      return [
        ...current,
        {
          id,
          type: target.type,
          progress: 0,
          targetSlotId: target.id,
          targetAt: target.approach ?? progressForSlot(target, pathRef.current),
          phase: "lane",
          parkingT: 0,
          color: VEHICLE_COLORS[id % VEHICLE_COLORS.length],
        },
      ];
    });
  }, [route.length]);

  useInterval(() => {
    if (auto) dispatchRandom();
  }, auto ? 2600 : null);

  // animation loop — computed imperatively from refs, then committed once per frame
  useEffect(() => {
    let frame = 0;
    const tick = (time: number) => {
      const prev = lastFrame.current ?? time;
      const dt = Math.min(0.05, (time - prev) / 1000);
      lastFrame.current = time;

      const current = vehiclesRef.current;
      if (current.length > 0) {
        const ordered = [...current].sort((a, b) => b.progress - a.progress);
        const updated = new Map<number, TrafficVehicle>();
        const done = new Set<number>();
        const parkedSlots: { id: string; color: string }[] = [];
        let front = 1.3;

        ordered.forEach((v) => {
          const next = { ...v };
          if (v.phase === "parking") {
            next.parkingT = Math.min(1, v.parkingT + dt * 0.6);
            if (next.parkingT >= 1) {
              done.add(v.id);
              if (v.targetSlotId) parkedSlots.push({ id: v.targetSlotId, color: v.color });
            }
            updated.set(v.id, next);
            front = Math.min(front, v.progress);
            return;
          }
          const desired = v.progress + dt * 0.075;
          const capped = Math.min(desired, front - 0.035);
          next.progress = Math.max(v.progress, capped);
          if (v.targetAt !== null && next.progress >= v.targetAt) {
            next.progress = v.targetAt;
            next.phase = "parking";
            next.parkingT = 0;
          }
          if (v.targetAt === null && next.progress >= 1) done.add(v.id);
          updated.set(v.id, next);
          front = Math.min(front, next.progress);
        });

        const nextVehicles = current.map((v) => updated.get(v.id) ?? v).filter((v) => !done.has(v.id));
        vehiclesRef.current = nextVehicles;
        setVehicles(nextVehicles);

        if (parkedSlots.length) {
          setSlots((ps) =>
            ps.map((s) => {
              const pk = parkedSlots.find((p) => p.id === s.id);
              return pk ? { ...s, occupied: true, color: pk.color } : s;
            }),
          );
        }
      }

      frame = window.requestAnimationFrame(tick);
    };
    frame = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frame);
  }, []);

  const stats = useMemo(() => {
    const total: Record<SlotType, number> = { regular: 0, pwd: 0, senior: 0, motorcycle: 0, bicycle: 0 };
    const used: Record<SlotType, number> = { regular: 0, pwd: 0, senior: 0, motorcycle: 0, bicycle: 0 };
    slots.forEach((s) => {
      total[s.type]++;
      if (s.occupied) used[s.type]++;
    });
    return { total, used };
  }, [slots]);

  const totalUsed = slots.filter((s) => s.occupied).length;
  const pct = slots.length ? Math.round((totalUsed / slots.length) * 100) : 0;
  const routedCount = slots.filter((s) => s.approach != null).length;
  const routedFree = slots.filter((s) => s.approach != null && !s.occupied).length;

  const exportJson = () => {
    const data = {
      slots: slots.map(({ type, x, y, z }) => ({ type, x: +x.toFixed(3), y: +y.toFixed(3), z: +z.toFixed(3) })),
      route: route.map(([x, y, z]) => [+x.toFixed(3), +y.toFixed(3), +z.toFixed(3)]),
    };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "parking-layout.json";
    a.click();
    URL.revokeObjectURL(url);
  };

  const btn = (active: boolean) =>
    `rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
      active ? "bg-emerald-500 text-white" : "bg-slate-700/70 text-slate-200 hover:bg-slate-600"
    }`;

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-slate-900 font-sans">
      <Canvas
        dpr={[1, 1.5]}
        gl={{ antialias: true, powerPreference: "high-performance" }}
        onCreated={({ gl }) => {
          gl.domElement.addEventListener("webglcontextlost", (e) => e.preventDefault(), false);
        }}
      >
        <PerspectiveCamera makeDefault position={[0, 80, 115]} fov={45} near={0.01} far={5000} />
        <OrbitControls makeDefault target={[0, 0, 0]} enableDamping enablePan maxPolarAngle={Math.PI / 2.02} minDistance={10} maxDistance={400} />

        <Sky distance={450000} sunPosition={[40, 30, 25]} turbidity={6} rayleigh={1.4} />
        <color attach="background" args={["#aaccee"]} />
        <hemisphereLight args={["#dbeeff", "#5b7a4a", 1.0]} />
        <ambientLight intensity={0.45} />
        <directionalLight position={[30, 60, 25]} intensity={1.4} />
        <directionalLight position={[-30, 40, -20]} intensity={0.5} />

        <Suspense fallback={<Loader />}>
          <Model onPick={onPick} />
        </Suspense>

        {mode === "route" && <RouteViz route={route} />}
        {pendingPos && <PendingMarker pos={pendingPos} />}
        <ParkingApproaches slots={slots} path={path} />
        <Markers slots={slots} mode={mode} hoveredId={hoveredId} onSlotClick={onSlotClick} onHover={setHoveredId} />
        <MovingTraffic vehicles={vehicles} slots={slots} path={path} />
      </Canvas>

      {/* Title */}
      <div className="pointer-events-none absolute left-4 top-4 max-w-sm">
        <h1 className="text-lg font-bold tracking-tight text-white drop-shadow">Parking Facility — 3D Simulation</h1>
        <p className="text-xs text-slate-100/90 drop-shadow">J.P. Rizal Street · interactive model</p>
      </div>

      {/* Occupancy */}
      <div className="absolute right-4 top-4 w-60 rounded-xl bg-slate-900/80 p-4 text-sm text-slate-100 shadow-xl backdrop-blur">
        <div className="mb-2 flex items-baseline justify-between">
          <span className="font-semibold">Occupancy</span>
          <span className="text-lg font-bold text-emerald-400">{pct}%</span>
        </div>
        <div className="mb-3 h-2 w-full overflow-hidden rounded-full bg-slate-700">
          <div className="h-full rounded-full bg-emerald-400 transition-all" style={{ width: `${pct}%` }} />
        </div>
        <div className="mb-3 text-xs text-slate-300">
          {totalUsed} occupied · {slots.length - totalUsed} free · {slots.length} placed
        </div>
        <ul className="space-y-1.5">
          {TYPES.map((t) => (
            <li key={t.key} className="flex items-center gap-2 text-xs">
              <span className="h-3 w-3 shrink-0 rounded-sm" style={{ background: t.color }} />
              <span className="flex-1 truncate">{t.label}</span>
              <span className="tabular-nums text-slate-300">
                {stats.used[t.key]}/{stats.total[t.key]}
              </span>
            </li>
          ))}
        </ul>
      </div>

      {/* Controls */}
      <div className="absolute bottom-4 left-1/2 w-[min(94vw,820px)] -translate-x-1/2 rounded-xl bg-slate-900/85 p-3 text-slate-100 shadow-xl backdrop-blur">
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-semibold uppercase text-slate-400">Mode</span>
          <button className={btn(mode === "view")} onClick={() => setMode("view")}>👆 Park / View</button>
          <button className={btn(mode === "place")} onClick={() => setMode("place")}>➕ Place slots</button>
          <button className={btn(mode === "route")} onClick={() => setMode("route")}>🛣 Draw route</button>
          <button className={btn(mode === "delete")} onClick={() => setMode("delete")}>🗑 Delete</button>

          <span className="mx-1 h-5 w-px bg-white/15" />

          <button
            className={btn(false)}
            onClick={generateRoutes}
            disabled={route.length < 2 || slots.length === 0}
            style={{ opacity: route.length < 2 || slots.length === 0 ? 0.4 : 1 }}
          >
            🅿️ Generate parking routes
          </button>
          <button
            className={btn(false)}
            onClick={dispatchRandom}
            disabled={routedFree === 0}
            style={{ opacity: routedFree === 0 ? 0.4 : 1 }}
          >
            ➕ Admit car
          </button>
          <button
            className={btn(auto)}
            onClick={() => setAuto((a) => !a)}
            disabled={routedCount === 0}
            style={{ opacity: routedCount === 0 ? 0.4 : 1 }}
          >
            ▶ Auto {auto ? "on" : "off"}
          </button>

          <span className="mx-1 h-5 w-px bg-white/15" />
          <button className={btn(false)} onClick={exportJson}>⤓ Export</button>
          <button
            className={btn(false)}
            onClick={() => {
              if (confirm("Empty all parked cars?")) setSlots((ps) => ps.map((s) => ({ ...s, occupied: false, color: undefined })));
            }}
          >
            Empty cars
          </button>
          <button className={btn(false)} onClick={() => { if (confirm("Clear all slots?")) { setSlots([]); setVehicles([]); } }}>Clear slots</button>
        </div>

        {mode === "place" && (
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-semibold uppercase text-slate-400">Type</span>
            {TYPES.map((t) => (
              <button key={t.key} className={`flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors ${placeType === t.key ? "bg-white text-slate-900" : "bg-slate-700/70 text-slate-200 hover:bg-slate-600"}`} onClick={() => setPlaceType(t.key)}>
                <span>{t.icon}</span>
                {t.label}
              </button>
            ))}
          </div>
        )}

        {mode === "route" && (
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <span className="text-[11px] text-slate-400">{route.length} waypoint{route.length === 1 ? "" : "s"}</span>
            <button className={btn(false)} onClick={() => setRoute((r) => r.slice(0, -1))}>↩ Undo point</button>
            <button className={btn(false)} onClick={() => setRoute([])}>Clear route</button>
          </div>
        )}

        <p className="text-[11px] text-slate-400">
          {mode === "place"
            ? pendingPos
              ? `Now click in the direction the car's nose should point (along the stall line) to finish this ${TYPE_MAP[placeType].label} slot.`
              : `Click the stall center to start a ${TYPE_MAP[placeType].label} slot (you'll click a 2nd point for its facing).`
            : mode === "route"
              ? "Click the model in order to lay the main driving path (the aisle). Need at least 2 points; cars enter at point 1."
              : mode === "delete"
                ? "Click a slot marker to remove it."
                : `Setup: 🛣 draw the aisle → ➕ place slots → 🅿️ Generate parking routes. Then Admit / Auto sends cars to a random free slot where they park and stay. ${routedCount} routed · ${routedFree} free.`}
        </p>
      </div>
    </div>
  );
}
