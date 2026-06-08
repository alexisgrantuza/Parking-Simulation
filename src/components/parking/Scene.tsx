"use client";

import { Suspense, useMemo } from "react";
import { Instances, Instance, Html, useGLTF } from "@react-three/drei";
import * as THREE from "three";
import {
  SLOTS,
  BUILDINGS,
  GATES,
  TREES,
  LOT_OUTLINE,
  WATER_TANK,
  AISLES,
  ISLANDS,
  ZONE_LABELS,
  ROUTE,
  FIRE_EXIT_ROUTES,
  type Slot,
  type SlotType,
} from "@/lib/parkingLayout";
import type { TrafficVehicle } from "./ParkingSimulation";
import { Vehicle, carColorFor } from "./Vehicle";

const FILL: Record<SlotType, string> = {
  regular: "#7c8696",
  pwd: "#2563eb",
  senior: "#16a34a",
  motorcycle: "#b45309",
  bicycle: "#0891b2",
};

const CAR_TYPES: SlotType[] = ["regular", "pwd", "senior"];
const GLB_TARGET_SIZE = 108;

function ParkingGlbModel() {
  const { scene } = useGLTF("/parking.glb");
  const { model, scale, position } = useMemo(() => {
    const clone = scene.clone(true);
    const box = new THREE.Box3().setFromObject(clone);
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);
    const maxDim = Math.max(size.x, size.z) || 1;
    const modelScale = GLB_TARGET_SIZE / maxDim;

    clone.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return;
      object.castShadow = true;
      object.receiveShadow = true;
      const materials = Array.isArray(object.material)
        ? object.material
        : [object.material];
      materials.forEach((material) => {
        if (!material) return;
        material.transparent = true;
        material.opacity = 0.9;
        material.depthWrite = true;
        material.needsUpdate = true;
      });
    });

    return {
      model: clone,
      scale: modelScale,
      position: [
        -center.x * modelScale,
        -box.min.y * modelScale + 0.09,
        -center.z * modelScale,
      ] as [number, number, number],
    };
  }, [scene]);

  return <primitive object={model} scale={scale} position={position} />;
}

useGLTF.preload("/parking.glb");

/* --------- Slots: 2 instanced draw calls (borders + fills) --------- */

function Slots({
  occupied,
  hoveredId,
  onToggle,
  onHover,
}: {
  occupied: Set<string>;
  hoveredId: string | null;
  onToggle: (id: string) => void;
  onHover: (slot: Slot | null) => void;
}) {
  return (
    <>
      {/* white painted lines */}
      <Instances limit={SLOTS.length} range={SLOTS.length}>
        <planeGeometry args={[1, 1]} />
        <meshStandardMaterial color="#eef2f7" />
        {SLOTS.map((s) => (
          <Instance
            key={s.id}
            position={[s.x, 0.015, s.z]}
            rotation={[-Math.PI / 2, 0, s.rot]}
            scale={[s.w, s.d, 1]}
          />
        ))}
      </Instances>

      {/* colored fills (clickable / hoverable) */}
      <Instances limit={SLOTS.length} range={SLOTS.length}>
        <planeGeometry args={[1, 1]} />
        <meshStandardMaterial transparent opacity={0.95} />
        {SLOTS.map((s) => {
          const occ = occupied.has(s.id);
          const hov = hoveredId === s.id;
          return (
            <Instance
              key={s.id}
              position={[s.x, 0.025, s.z]}
              rotation={[-Math.PI / 2, 0, s.rot]}
              scale={[s.w - 0.14, s.d - 0.14, 1]}
              color={hov ? "#fde047" : occ ? "#3f4754" : FILL[s.type]}
              onClick={(e) => {
                e.stopPropagation();
                onToggle(s.id);
              }}
              onPointerOver={(e) => {
                e.stopPropagation();
                onHover(s);
                document.body.style.cursor = "pointer";
              }}
              onPointerOut={() => {
                onHover(null);
                document.body.style.cursor = "auto";
              }}
            />
          );
        })}
      </Instances>
    </>
  );
}

/* --------- Parked vehicles: a few instanced draw calls --------- */

function ParkedVehicles({ occupied }: { occupied: Set<string> }) {
  const cars = useMemo(
    () => SLOTS.filter((s) => CAR_TYPES.includes(s.type)),
    [],
  );
  const motos = useMemo(() => SLOTS.filter((s) => s.type === "motorcycle"), []);
  const bikes = useMemo(() => SLOTS.filter((s) => s.type === "bicycle"), []);

  const liveCars = cars.filter((s) => occupied.has(s.id));
  const liveMotos = motos.filter((s) => occupied.has(s.id));
  const liveBikes = bikes.filter((s) => occupied.has(s.id));

  return (
    <>
      {/* car bodies */}
      <Instances limit={cars.length} range={liveCars.length}>
        <boxGeometry args={[1.8, 0.55, 4.4]} />
        <meshStandardMaterial metalness={0.2} roughness={0.5} />
        {liveCars.map((s) => (
          <Instance
            key={s.id}
            position={[s.x, 0.5, s.z]}
            rotation={[0, s.rot, 0]}
            color={carColorFor(s.id)}
          />
        ))}
      </Instances>
      {/* car cabins */}
      <Instances limit={cars.length} range={liveCars.length}>
        <boxGeometry args={[1.55, 0.55, 2.3]} />
        <meshStandardMaterial metalness={0.2} roughness={0.4} />
        {liveCars.map((s) => (
          <Instance
            key={s.id}
            position={[s.x, 1.0, s.z]}
            rotation={[0, s.rot, 0]}
            color={carColorFor(s.id)}
          />
        ))}
      </Instances>

      {/* detailed parked motorcycles */}
      {liveMotos.map((s) => (
        <group
          key={s.id}
          position={[s.x, 0.05, s.z]}
          rotation={[0, s.rot, 0]}
          scale={0.95}
        >
          <Vehicle type="motorcycle" color={carColorFor(s.id)} />
        </group>
      ))}

      {/* detailed parked bicycles */}
      {liveBikes.map((s) => (
        <group
          key={s.id}
          position={[s.x, 0.04, s.z]}
          rotation={[0, s.rot, 0]}
          scale={0.86}
        >
          <Vehicle type="bicycle" color={carColorFor(s.id)} />
        </group>
      ))}
    </>
  );
}

/* ----------------------- Landscaped islands ----------------------- */

function ParkingIslands() {
  return (
    <group>
      {ISLANDS.map((is, i) => (
        <group key={i}>
          {/* concrete kerb */}
          <mesh position={[is.x, 0.05, is.z]} scale={[1.25, 1, is.zr + 0.2]}>
            <cylinderGeometry args={[1, 1, 0.22, 20]} />
            <meshStandardMaterial color="#d6dbe2" />
          </mesh>
          {/* planter */}
          <mesh position={[is.x, 0.12, is.z]} scale={[1.05, 1, is.zr]}>
            <cylinderGeometry args={[1, 1, 0.2, 20]} />
            <meshStandardMaterial color="#3f8f43" />
          </mesh>
        </group>
      ))}
    </group>
  );
}

/* --------------------------- Zone labels --------------------------- */

function ZoneLabels() {
  return (
    <>
      {ZONE_LABELS.map((z) => (
        <Html
          key={z.label}
          position={[z.x, 1.3, z.z]}
          center
          style={{ pointerEvents: "none" }}
        >
          <div className="whitespace-nowrap rounded bg-slate-900/70 px-1.5 py-0.5 text-[9px] font-bold tracking-wide text-white">
            {z.label}
          </div>
        </Html>
      ))}
    </>
  );
}

/* --------------------------- Trees --------------------------- */

function Trees() {
  return (
    <>
      <Instances limit={TREES.length} range={TREES.length}>
        <cylinderGeometry args={[0.2, 0.28, 2, 6]} />
        <meshStandardMaterial color="#5b3a1d" />
        {TREES.map(([x, z], i) => (
          <Instance key={i} position={[x, 1, z]} />
        ))}
      </Instances>
      <Instances limit={TREES.length} range={TREES.length}>
        <sphereGeometry args={[1.5, 8, 8]} />
        <meshStandardMaterial color="#327a36" />
        {TREES.map(([x, z], i) => (
          <Instance
            key={i}
            position={[x, 2.8, z]}
            scale={0.8 + ((i * 37) % 5) * 0.1}
          />
        ))}
      </Instances>
    </>
  );
}

/* ------------------------- Ground / Lot ------------------------- */

function Ground() {
  const shape = useMemo(() => {
    const s = new THREE.Shape();
    LOT_OUTLINE.forEach(([x, z], i) => {
      if (i === 0) s.moveTo(x, -z);
      else s.lineTo(x, -z);
    });
    s.closePath();
    return s;
  }, []);

  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.05, 0]}>
        <planeGeometry args={[260, 260]} />
        <meshStandardMaterial color="#3f7a3f" />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.02, -46]}>
        <planeGeometry args={[200, 10]} />
        <meshStandardMaterial color="#374151" />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]}>
        <shapeGeometry args={[shape]} />
        <meshStandardMaterial color="#525a66" />
      </mesh>
    </group>
  );
}

/* --------------------- Angled side detail --------------------- */

function GroundSegment({
  from,
  to,
  width,
  color,
  y = 0.08,
}: {
  from: [number, number];
  to: [number, number];
  width: number;
  color: string;
  y?: number;
}) {
  const dx = to[0] - from[0];
  const dz = to[1] - from[1];
  const length = Math.hypot(dx, dz);
  const rot = Math.atan2(dx, dz);

  return (
    <mesh
      position={[(from[0] + to[0]) / 2, y, (from[1] + to[1]) / 2]}
      rotation={[0, rot, 0]}
    >
      <boxGeometry args={[width, 0.08, length]} />
      <meshStandardMaterial color={color} />
    </mesh>
  );
}

function DashedPath({
  points,
  color,
  width,
  y,
  dash = 2.2,
  gap = 1.55,
}: {
  points: [number, number][];
  color: string;
  width: number;
  y: number;
  dash?: number;
  gap?: number;
}) {
  const pieces: { from: [number, number]; to: [number, number] }[] = [];

  points.slice(0, -1).forEach((from, index) => {
    const to = points[index + 1];
    const dx = to[0] - from[0];
    const dz = to[1] - from[1];
    const length = Math.hypot(dx, dz);
    const step = dash + gap;
    for (let offset = 0; offset < length; offset += step) {
      const a = offset / length;
      const b = Math.min(offset + dash, length) / length;
      pieces.push({
        from: [from[0] + dx * a, from[1] + dz * a],
        to: [from[0] + dx * b, from[1] + dz * b],
      });
    }
  });

  return (
    <group>
      {pieces.map((piece, index) => (
        <GroundSegment
          key={index}
          from={piece.from}
          to={piece.to}
          width={width}
          color={color}
          y={y}
        />
      ))}
    </group>
  );
}

function PathArrows({
  points,
  color,
  y,
  every = 14,
}: {
  points: [number, number][];
  color: string;
  y: number;
  every?: number;
}) {
  const arrows: { x: number; z: number; rot: number }[] = [];
  let remaining = every * 0.65;

  points.slice(0, -1).forEach((from, index) => {
    const to = points[index + 1];
    const dx = to[0] - from[0];
    const dz = to[1] - from[1];
    const length = Math.hypot(dx, dz);
    const rot = Math.atan2(dx, dz);
    while (remaining < length) {
      const t = remaining / length;
      arrows.push({ x: from[0] + dx * t, z: from[1] + dz * t, rot });
      remaining += every;
    }
    remaining -= length;
  });

  return (
    <group>
      {arrows.map((arrow, index) => (
        <group
          key={index}
          position={[arrow.x, y, arrow.z]}
          rotation={[0, arrow.rot, 0]}
        >
          <mesh rotation={[-Math.PI / 2, 0, 0]}>
            <planeGeometry args={[0.5, 1.55]} />
            <meshStandardMaterial color={color} />
          </mesh>
          <mesh position={[0, 0.01, 1.12]} rotation={[-Math.PI / 2, 0, 0]}>
            <circleGeometry args={[0.62, 3]} />
            <meshStandardMaterial color={color} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

function AngledSideDetail() {
  const grassShape = useMemo(() => {
    const s = new THREE.Shape();
    [
      [49, 40],
      [56, 41.5],
      [43, -11],
      [33, -42],
      [26, -40],
      [36, -12],
    ].forEach(([x, z], i) => {
      if (i === 0) s.moveTo(x, -z);
      else s.lineTo(x, -z);
    });
    s.closePath();
    return s;
  }, []);

  const sideTrees: [number, number, number][] = [
    [52.5, 34, 1.05],
    [49.5, 22, 0.95],
    [46.5, 10, 1.15],
    [43.5, -2, 0.9],
    [38.0, -14, 1.25],
    [34.5, -24, 1.05],
    [31.0, -34, 1.15],
  ];

  return (
    <group>
      {/* raised landscaped verge following the clipped boundary in the reference */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.075, 0]}>
        <shapeGeometry args={[grassShape]} />
        <meshStandardMaterial color="#79a85c" />
      </mesh>
      <GroundSegment
        from={[49, 40]}
        to={[36, -12]}
        width={0.45}
        color="#dbe1e7"
        y={0.16}
      />
      <GroundSegment
        from={[36, -12]}
        to={[26, -40]}
        width={0.45}
        color="#dbe1e7"
        y={0.16}
      />
      <GroundSegment
        from={[56, 41.5]}
        to={[43, -11]}
        width={0.22}
        color="#f8fafc"
        y={0.14}
      />
      <GroundSegment
        from={[43, -11]}
        to={[33, -42]}
        width={0.22}
        color="#f8fafc"
        y={0.14}
      />

      {/* tree clusters along the side strip */}
      {sideTrees.map(([x, z, scale], index) => (
        <group key={index} position={[x, 0, z]} scale={scale}>
          <mesh position={[0, 0.95, 0]}>
            <cylinderGeometry args={[0.18, 0.28, 1.9, 7]} />
            <meshStandardMaterial color="#5b3a1d" />
          </mesh>
          <mesh position={[0, 2.45, 0]}>
            <sphereGeometry args={[1.35, 10, 10]} />
            <meshStandardMaterial color="#2f6b34" />
          </mesh>
          <mesh position={[-0.45, 2.7, -0.2]}>
            <sphereGeometry args={[0.85, 8, 8]} />
            <meshStandardMaterial color="#4f8a3c" />
          </mesh>
        </group>
      ))}

      {/* side labels from the plan */}
      <Html position={[46.5, 0.5, 14]} center style={{ pointerEvents: "none" }}>
        <div className="rotate-75 bg-slate-900/90 border border-slate-700 rounded px-1.5 py-0.5 text-[10px] font-black text-white shadow-lg font-sans">
          58.00 m
        </div>
      </Html>
      <Html position={[35.0, 0.5, -26]} center style={{ pointerEvents: "none" }}>
        <div className="-rotate-65 bg-slate-900/90 border border-slate-700 rounded px-1.5 py-0.5 text-[10px] font-black text-white shadow-lg font-sans">
          30.00 m
        </div>
      </Html>
      <Html position={[40.0, 2.2, -5]} center style={{ pointerEvents: "none" }}>
        <div className="whitespace-nowrap rounded bg-red-600 border border-red-500 px-2 py-0.5 text-[9px] font-black text-white shadow-lg flex items-center gap-1 uppercase font-sans animate-pulse">
          FIRE EXIT ➜
        </div>
      </Html>
    </group>
  );
}

function WestSideTreeStrip() {
  const grassShape = useMemo(() => {
    const s = new THREE.Shape();
    [
      [-56, 40],
      [-49, 40],
      [-49, -40],
      [-56, -40],
    ].forEach(([x, z], index) => {
      if (index === 0) s.moveTo(x, -z);
      else s.lineTo(x, -z);
    });
    s.closePath();
    return s;
  }, []);

  const trees: [number, number, number][] = [
    [-52.5, 35.5, 1.18],
    [-53.2, 28.5, 0.95],
    [-52.1, 21.5, 1.08],
    [-53.4, 13.5, 0.92],
    [-52.4, 5.5, 1.22],
    [-53.1, -3.5, 0.98],
    [-52.2, -12, 1.12],
    [-53.2, -20, 1.02],
    [-52, -28.5, 1.25],
    [-53.3, -36, 1.1],
  ];
  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.07, 0]}>
        <shapeGeometry args={[grassShape]} />
        <meshStandardMaterial color="#79a85c" />
      </mesh>
      <GroundSegment
        from={[-49, 39]}
        to={[-49, -39]}
        width={0.45}
        color="#dbe1e7"
        y={0.16}
      />
      <GroundSegment
        from={[-55.5, 38]}
        to={[-55.5, -38]}
        width={0.22}
        color="#f8fafc"
        y={0.14}
      />
      <GroundSegment
        from={[-51.2, 29]}
        to={[-51.2, -29]}
        width={0.16}
        color="#cbd5e1"
        y={0.17}
      />
      <GroundSegment
        from={[-50.2, 29]}
        to={[-50.2, -29]}
        width={0.16}
        color="#cbd5e1"
        y={0.17}
      />

      {trees.map(([x, z, scale], index) => (
        <group key={index} position={[x, 0, z]} scale={scale}>
          <mesh position={[0, 0.9, 0]}>
            <cylinderGeometry args={[0.18, 0.28, 1.8, 7]} />
            <meshStandardMaterial color="#5b3a1d" />
          </mesh>
          <mesh position={[0, 2.35, 0]}>
            <sphereGeometry args={[1.35, 10, 10]} />
            <meshStandardMaterial color="#2f6b34" />
          </mesh>
          <mesh position={[0.46, 2.65, -0.25]}>
            <sphereGeometry args={[0.82, 8, 8]} />
            <meshStandardMaterial color="#4f8a3c" />
          </mesh>
        </group>
      ))}

      <Html
        position={[-53.8, 0.5, -1]}
        center
        style={{ pointerEvents: "none" }}
      >
        <div className="-rotate-90 bg-white/80 px-1 text-[11px] font-black text-neutral-900 shadow">
          80.00
        </div>
      </Html>
      <Html
        position={[-50.6, 2.2, 19]}
        center
        style={{ pointerEvents: "none" }}
      >
        <div className="whitespace-nowrap border-2 border-red-600 bg-white px-1.5 py-0.5 text-[11px] font-black text-red-600 shadow-lg">
          ◀ FIRE EXIT
        </div>
      </Html>
    </group>
  );
}

function NorthSideTreeStrip() {
  const grassShape = useMemo(() => {
    const s = new THREE.Shape();
    [
      [-49, 40],
      [49, 40],
      [56, 43.5],
      [-56, 43.5],
    ].forEach(([x, z], index) => {
      if (index === 0) s.moveTo(x, -z);
      else s.lineTo(x, -z);
    });
    s.closePath();
    return s;
  }, []);

  const trees: [number, number, number][] = [
    [-44, 42, 1.05],
    [-35, 42.4, 0.95],
    [-27, 41.8, 1.16],
    [-18, 42.5, 1.02],
    [-9, 41.9, 0.95],
    [0, 42.4, 1.18],
    [9, 41.8, 1.0],
    [18, 42.5, 1.1],
    [27, 41.9, 0.96],
    [36, 42.5, 1.2],
    [46, 41.8, 1.05],
  ];
  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.07, 0]}>
        <shapeGeometry args={[grassShape]} />
        <meshStandardMaterial color="#79a85c" />
      </mesh>
      <GroundSegment
        from={[-48, 40]}
        to={[48, 40]}
        width={0.45}
        color="#dbe1e7"
        y={0.16}
      />
      <GroundSegment
        from={[-50, 43]}
        to={[51, 43]}
        width={0.22}
        color="#f8fafc"
        y={0.14}
      />
      <GroundSegment
        from={[-42, 41.15]}
        to={[46, 41.15]}
        width={0.16}
        color="#cbd5e1"
        y={0.17}
      />
      <GroundSegment
        from={[-42, 40.55]}
        to={[46, 40.55]}
        width={0.16}
        color="#cbd5e1"
        y={0.17}
      />

      {trees.map(([x, z, scale], index) => (
        <group key={index} position={[x, 0, z]} scale={scale}>
          <mesh position={[0, 0.9, 0]}>
            <cylinderGeometry args={[0.18, 0.28, 1.8, 7]} />
            <meshStandardMaterial color="#5b3a1d" />
          </mesh>
          <mesh position={[0, 2.35, 0]}>
            <sphereGeometry args={[1.35, 10, 10]} />
            <meshStandardMaterial color="#2f6b34" />
          </mesh>
          <mesh position={[-0.45, 2.65, 0.18]}>
            <sphereGeometry args={[0.82, 8, 8]} />
            <meshStandardMaterial color="#4f8a3c" />
          </mesh>
        </group>
      ))}

      <Html position={[0, 0.5, 45.2]} center style={{ pointerEvents: "none" }}>
        <div className="bg-white/80 px-1 text-[11px] font-black text-neutral-900 shadow">
          98.00
        </div>
      </Html>
      <Html position={[34, 2.2, 41.2]} center style={{ pointerEvents: "none" }}>
        <div className="whitespace-nowrap border-2 border-red-600 bg-white px-1.5 py-0.5 text-[11px] font-black text-red-600 shadow-lg">
          FIRE EXIT →
        </div>
      </Html>
    </group>
  );
}

/* --------------------------- Buildings -------------------------- */

function Buildings() {
  return (
    <>
      {BUILDINGS.map((b) => (
        <group key={b.id} position={[b.x, 0, b.z]}>
          <mesh position={[0, b.h / 2, 0]}>
            <boxGeometry args={[b.w, b.h, b.d]} />
            <meshStandardMaterial color={b.color} />
          </mesh>
          <mesh position={[0, b.h + 0.15, 0]}>
            <boxGeometry args={[b.w + 0.4, 0.3, b.d + 0.4]} />
            <meshStandardMaterial color="#94a3b8" />
          </mesh>
          <Html
            position={[0, b.h + 1.2, 0]}
            center
            style={{ pointerEvents: "none" }}
          >
            <div className="whitespace-nowrap rounded bg-slate-900/80 px-1.5 py-0.5 text-[10px] font-medium text-white">
              {b.label}
            </div>
          </Html>
        </group>
      ))}
    </>
  );
}

function SolarStreetLight({ position, rotation = 0 }: { position: [number, number, number]; rotation?: number }) {
  return (
    <group position={position} rotation={[0, rotation, 0]}>
      {/* Pole */}
      <mesh position={[0, 3, 0]}>
        <cylinderGeometry args={[0.08, 0.12, 6, 8]} />
        <meshStandardMaterial color="#334155" metalness={0.75} roughness={0.2} />
      </mesh>
      {/* Angled Solar Panel */}
      <group position={[0, 6, 0]} rotation={[0.4, 0, 0]}>
        <mesh position={[0, 0.05, 0]}>
          <boxGeometry args={[1.2, 0.04, 0.8]} />
          <meshStandardMaterial color="#1e293b" metalness={0.9} roughness={0.1} />
        </mesh>
        {/* Solar cell face */}
        <mesh position={[0, 0.071, 0]}>
          <planeGeometry args={[1.15, 0.75]} />
          <meshStandardMaterial color="#1e3a8a" emissive="#1d4ed8" emissiveIntensity={0.25} />
        </mesh>
      </group>
      {/* Light Fixture arm */}
      <mesh position={[0, 5.5, 0.35]} rotation={[0.1, 0, 0]}>
        <boxGeometry args={[0.2, 0.1, 0.8]} />
        <meshStandardMaterial color="#475569" />
      </mesh>
      {/* LED Light Fixture */}
      <mesh position={[0, 5.42, 0.7]}>
        <boxGeometry args={[0.35, 0.08, 0.5]} />
        <meshStandardMaterial color="#64748b" metalness={0.5} />
      </mesh>
      {/* Emissive light source */}
      <mesh position={[0, 5.37, 0.7]} rotation={[Math.PI / 2, 0, 0]}>
        <planeGeometry args={[0.3, 0.45]} />
        <meshStandardMaterial
          color="#fff"
          emissive="#fff"
          emissiveIntensity={1.5}
        />
      </mesh>
      {/* Light cone representation */}
      <mesh position={[0, 2.7, 0.7]}>
        <coneGeometry args={[1.8, 5.4, 16, 1, true]} />
        <meshBasicMaterial color="#fef08a" transparent opacity={0.05} side={THREE.DoubleSide} />
      </mesh>
    </group>
  );
}

function SolarStreetLights() {
  const lights: { pos: [number, number, number]; rot: number }[] = [
    // North boundary
    { pos: [-40, 0, 39.2], rot: 0 },
    { pos: [-20, 0, 39.2], rot: 0 },
    { pos: [0, 0, 39.2], rot: 0 },
    { pos: [20, 0, 39.2], rot: 0 },
    { pos: [40, 0, 39.2], rot: 0 },
    // West boundary
    { pos: [-48.2, 0, 25], rot: Math.PI / 2 },
    { pos: [-48.2, 0, 10], rot: Math.PI / 2 },
    { pos: [-48.2, 0, -5], rot: Math.PI / 2 },
    { pos: [-48.2, 0, -20], rot: Math.PI / 2 },
    { pos: [-48.2, 0, -35], rot: Math.PI / 2 },
    // Right/East angled boundary
    { pos: [45.5, 0, 23.5], rot: -Math.PI / 2 - 0.25 },
    { pos: [38.2, 0, -3.5], rot: -Math.PI / 2 - 0.25 },
    { pos: [30.5, 0, -26.5], rot: -Math.PI / 2 - 0.35 },
  ];
  return (
    <group>
      {lights.map((l, idx) => (
        <SolarStreetLight key={idx} position={l.pos} rotation={l.rot} />
      ))}
    </group>
  );
}

function FenceSegment({ from, to }: { from: [number, number]; to: [number, number] }) {
  const [x1, z1] = from;
  const [x2, z2] = to;
  const dx = x2 - x1;
  const dz = z2 - z1;
  const len = Math.sqrt(dx * dx + dz * dz);
  const rot = Math.atan2(dx, dz);
  const cx = (x1 + x2) / 2;
  const cz = (z1 + z2) / 2;

  // Posts every 4 meters
  const numPosts = Math.max(2, Math.floor(len / 4.0) + 1);
  const posts = [];
  for (let i = 0; i < numPosts; i++) {
    const t = i / (numPosts - 1);
    posts.push([x1 + dx * t, z1 + dz * t]);
  }

  return (
    <group>
      {/* Posts */}
      {posts.map(([px, pz], idx) => (
        <mesh key={idx} position={[px, 0.9, pz]}>
          <cylinderGeometry args={[0.04, 0.04, 1.8, 6]} />
          <meshStandardMaterial color="#334155" metalness={0.7} roughness={0.3} />
        </mesh>
      ))}
      {/* Horizontal Rails */}
      <mesh position={[cx, 0.35, cz]} rotation={[0, rot, 0]}>
        <boxGeometry args={[0.03, 0.03, len]} />
        <meshStandardMaterial color="#475569" metalness={0.6} />
      </mesh>
      <mesh position={[cx, 1.65, cz]} rotation={[0, rot, 0]}>
        <boxGeometry args={[0.03, 0.03, len]} />
        <meshStandardMaterial color="#475569" metalness={0.6} />
      </mesh>
      {/* Mesh infill */}
      <mesh position={[cx, 1.0, cz]} rotation={[0, rot, 0]}>
        <planeGeometry args={[len, 1.3]} />
        <meshStandardMaterial
          color="#94a3b8"
          transparent
          opacity={0.3}
          side={THREE.DoubleSide}
          wireframe
        />
      </mesh>
    </group>
  );
}

function PerimeterFence() {
  return (
    <group>
      {/* Left border */}
      <FenceSegment from={[-49, -40]} to={[-49, 40]} />
      {/* North border */}
      <FenceSegment from={[-49, 40]} to={[49, 40]} />
      {/* Right angled border 1 */}
      <FenceSegment from={[49, 40]} to={[36, -12]} />
      {/* Right angled border 2 */}
      <FenceSegment from={[36, -12]} to={[26, -40]} />
      {/* Front boundary segments outside gates */}
      <FenceSegment from={[-49, -40]} to={[-41, -40]} />
      <FenceSegment from={[-35, -40]} to={[21.2, -40]} />
      <FenceSegment from={[26.8, -40]} to={[26, -40]} />
    </group>
  );
}

function WaterTank() {
  return (
    <group position={[WATER_TANK.x, 0, WATER_TANK.z]}>
      {/* Concrete foundation pad */}
      <mesh position={[0, 0.08, 0]}>
        <cylinderGeometry args={[WATER_TANK.r + 0.3, WATER_TANK.r + 0.3, 0.16, 16]} />
        <meshStandardMaterial color="#64748b" roughness={0.8} />
      </mesh>
      {/* Cylindrical metal tank */}
      <mesh position={[0, WATER_TANK.h / 2 + 0.16, 0]}>
        <cylinderGeometry args={[WATER_TANK.r, WATER_TANK.r, WATER_TANK.h, 16]} />
        <meshStandardMaterial color="#cbd5e1" metalness={0.7} roughness={0.3} />
      </mesh>
      {/* Metal bands around the tank */}
      {[0.5, 1.25, 2.0].map((dy) => (
        <mesh key={dy} position={[0, dy + 0.16, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[WATER_TANK.r + 0.03, 0.03, 8, 24]} />
          <meshStandardMaterial color="#475569" metalness={0.9} />
        </mesh>
      ))}
      {/* Access ladder */}
      <group position={[0, WATER_TANK.h / 2 + 0.16, WATER_TANK.r + 0.08]}>
        {/* Left rail */}
        <mesh position={[-0.2, 0, 0]}>
          <cylinderGeometry args={[0.015, 0.015, WATER_TANK.h, 6]} />
          <meshStandardMaterial color="#475569" metalness={0.8} />
        </mesh>
        {/* Right rail */}
        <mesh position={[0.2, 0, 0]}>
          <cylinderGeometry args={[0.015, 0.015, WATER_TANK.h, 6]} />
          <meshStandardMaterial color="#475569" metalness={0.8} />
        </mesh>
        {/* Rungs */}
        {Array.from({ length: 8 }).map((_, i) => (
          <mesh key={i} position={[0, -WATER_TANK.h / 2 + (i + 0.5) * (WATER_TANK.h / 8), 0]}>
            <boxGeometry args={[0.4, 0.015, 0.015]} />
            <meshStandardMaterial color="#475569" metalness={0.8} />
          </mesh>
        ))}
      </group>
      {/* Inlet / Outlet Pipe */}
      <group position={[-WATER_TANK.r - 0.1, 0.8, 0]}>
        <mesh position={[0, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.1, 0.1, 0.6, 8]} />
          <meshStandardMaterial color="#475569" metalness={0.8} />
        </mesh>
        <mesh position={[-0.3, -0.4, 0]}>
          <cylinderGeometry args={[0.1, 0.1, 0.8, 8]} />
          <meshStandardMaterial color="#475569" metalness={0.8} />
        </mesh>
      </group>
      {/* Water Tank Label */}
      <Html position={[0, WATER_TANK.h + 0.6, 0]} center style={{ pointerEvents: "none" }}>
        <div className="whitespace-nowrap rounded bg-slate-900 border border-slate-700 px-2 py-0.5 text-[9px] font-black text-blue-400 tracking-wider uppercase font-sans shadow-lg select-none">
          WATER TANK (BELOW)
        </div>
      </Html>
    </group>
  );
}

/* ----------------------------- Gates ---------------------------- */

function Gates() {
  return (
    <>
      {GATES.map((g) => (
        <group key={g.id} position={[g.x, 0, g.z]}>
          {[-2.2, 2.2].map((dx, i) => (
            <mesh key={i} position={[dx, 1.4, 0]}>
              <boxGeometry args={[0.4, 2.8, 0.4]} />
              <meshStandardMaterial color="#1e293b" />
            </mesh>
          ))}
          <mesh position={[0, 3, 0]}>
            <boxGeometry args={[5.2, 0.5, 0.5]} />
            <meshStandardMaterial
              color={g.type === "entry" ? "#16a34a" : "#dc2626"}
            />
          </mesh>
          <mesh position={[0, 1.5, 1]} rotation={[0, 0, 0.2]}>
            <boxGeometry args={[3.6, 0.18, 0.18]} />
            <meshStandardMaterial color="#fbbf24" />
          </mesh>
          <Html position={[0, 3.9, 0]} center style={{ pointerEvents: "none" }}>
            <div
              className={`whitespace-nowrap rounded-md border text-[10px] font-black uppercase tracking-wider px-2.5 py-1 text-white shadow-xl flex items-center gap-1.5 font-sans hover:scale-105 transition-all ${
                g.type === "entry" 
                  ? "bg-emerald-600 border-emerald-500" 
                  : "bg-red-600 border-red-500"
              }`}
            >
              {g.type === "entry" ? "Entry ➜" : "◀ Exit"}
            </div>
          </Html>
        </group>
      ))}
    </>
  );
}

/* ----------------------- Traffic markings ----------------------- */

const { ewZ, westX, eastX, frontZ, northZ, centerX } = AISLES;
const [zA, zB, zC] = ewZ;
const LANE = "#cbd5e1";

function Lane({
  x,
  z,
  length,
  axis,
}: {
  x: number;
  z: number;
  length: number;
  axis: "x" | "z";
}) {
  // dashed center line along the given axis
  return (
    <mesh
      rotation={[-Math.PI / 2, 0, axis === "x" ? Math.PI / 2 : 0]}
      position={[x, 0.04, z]}
    >
      <planeGeometry args={[0.22, length]} />
      <meshStandardMaterial color={LANE} />
    </mesh>
  );
}

function DirectionArrow({ x, z, rot }: { x: number; z: number; rot: number }) {
  // points toward +z in local space, then rotated by rot about Y
  return (
    <group position={[x, 0.05, z]} rotation={[0, rot, 0]}>
      <mesh rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[0.5, 2.2]} />
        <meshStandardMaterial color={LANE} />
      </mesh>
      <mesh position={[0, 0, 1.55]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[0.8, 3]} />
        <meshStandardMaterial color={LANE} />
      </mesh>
    </group>
  );
}

const W = -Math.PI / 2; // arrow points west (-x)
const E = Math.PI / 2; // arrow points east (+x)
const N = 0; // arrow points north (+z)
const S = Math.PI; // arrow points south (-z)

function TrafficMarkings() {
  const aisleLen = eastX - westX;
  const midX = (eastX + westX) / 2;

  // Drainage Path coordinates following the curb edge
  const DRAINAGE_PATH: [number, number][] = [
    [-45, 38.5],
    [45, 38.5],
    [33, -11],
    [23.5, -37.5],
  ];

  // Grate positions along the drainage line
  const GRATE_POINTS = [
    { x: -40, z: 38.5, rot: 0 },
    { x: -20, z: 38.5, rot: 0 },
    { x: 0, z: 38.5, rot: 0 },
    { x: 20, z: 38.5, rot: 0 },
    { x: 40, z: 38.5, rot: 0 },
    { x: 39.5, z: 13.0, rot: Math.atan2(33 - 45, -11 - 38.5) },
    { x: 28.25, z: -24.25, rot: Math.atan2(23.5 - 33, -37.5 - (-11)) },
  ];

  return (
    <group>
      {FIRE_EXIT_ROUTES.map((path, index) => (
        <group key={index}>
          <DashedPath
            points={path}
            color="#ef4444"
            width={0.32}
            y={0.23}
            dash={2.4}
            gap={1.35}
          />
          <PathArrows points={path} color="#ef4444" y={0.28} every={24} />
        </group>
      ))}
      <DashedPath
        points={ROUTE}
        color="#2563eb" // Blue thermoplastic line
        width={0.25}
        y={0.18}
        dash={1.8}
        gap={1.4}
      />
      <PathArrows points={ROUTE} color="#60a5fa" y={0.24} every={18} />

      {/* Blue Drainage Line */}
      <DashedPath
        points={DRAINAGE_PATH}
        color="#3b82f6"
        width={0.15}
        y={0.12}
        dash={1.5}
        gap={1.5}
      />

      {/* 3D Trench Grates */}
      {GRATE_POINTS.map((g, i) => (
        <group key={`grate-${i}`}>
          <mesh position={[g.x, 0.045, g.z]} rotation={[0, g.rot, 0]}>
            <boxGeometry args={[1.2, 0.03, 0.4]} />
            <meshStandardMaterial color="#2d3748" metalness={0.8} roughness={0.2} />
          </mesh>
          <mesh position={[g.x, 0.05, g.z]} rotation={[0, g.rot, 0]}>
            <boxGeometry args={[1.1, 0.032, 0.3]} />
            <meshStandardMaterial color="#1a202c" metalness={0.9} roughness={0.1} wireframe />
          </mesh>
        </group>
      ))}

      {/* east-west drive aisles (Aisle 1, 2, 3) */}
      {ewZ.map((z) => (
        <Lane key={`ew-${z}`} x={midX} z={z} length={aisleLen} axis="x" />
      ))}
      {/* north-south connectors + central lane + front + north lanes */}
      <Lane
        x={westX}
        z={(northZ + frontZ) / 2}
        length={northZ - frontZ}
        axis="z"
      />
      <Lane x={eastX} z={(zA + zC) / 2} length={zA - zC} axis="z" />
      <Lane x={centerX} z={(zA + zC) / 2} length={zA - zC} axis="z" />
      <Lane x={(24 + -38) / 2} z={frontZ} length={24 - -38} axis="x" />
      <Lane x={midX} z={northZ} length={aisleLen} axis="x" />

      {/* flow arrows along the one-way route */}
      {[-20, 0, 20, 36].map((x) => (
        <DirectionArrow key={`a${x}`} x={x} z={zA} rot={E} />
      ))}
      {[-20, 0, 20, 36].map((x) => (
        <DirectionArrow key={`b${x}`} x={x} z={zB} rot={W} />
      ))}
      {[-20, 0, 20, 36].map((x) => (
        <DirectionArrow key={`c${x}`} x={x} z={zC} rot={E} />
      ))}
      <DirectionArrow x={westX} z={20} rot={N} />
      <DirectionArrow x={westX} z={-2} rot={S} />
      <DirectionArrow x={eastX} z={20} rot={S} />

      {/* J.P. Rizal Street painted label */}
      <Html
        transform
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, 0.04, -49.5]}
        scale={1.2}
        center
        style={{ pointerEvents: "none" }}
      >
        <div className="whitespace-nowrap text-[12px] font-black tracking-[0.25em] text-white/50 uppercase font-sans select-none">
          J. P. RIZAL STREET
        </div>
      </Html>

      {/* Pavement Painted Speed Limit 1 (Middle Aisle) */}
      <Html
        transform
        rotation={[-Math.PI / 2, 0, 0]}
        position={[1.25, 0.045, 11]}
        scale={0.45}
        center
        style={{ pointerEvents: "none" }}
      >
        <div className="flex h-12 w-12 flex-col items-center justify-center rounded-full border-[4px] border-red-600 bg-white text-neutral-900 font-sans font-black select-none shadow-md">
          <span className="text-[5px] text-red-600 font-bold uppercase leading-none">SPEED</span>
          <span className="text-lg leading-none font-black my-0.5">15</span>
          <span className="text-[5px] text-slate-800 font-bold uppercase leading-none">KPH</span>
        </div>
      </Html>

      {/* Pavement Painted Speed Limit 2 (Bottom Aisle) */}
      <Html
        transform
        rotation={[-Math.PI / 2, 0, 0]}
        position={[13.75, 0.045, -8]}
        scale={0.45}
        center
        style={{ pointerEvents: "none" }}
      >
        <div className="flex h-12 w-12 flex-col items-center justify-center rounded-full border-[4px] border-red-600 bg-white text-neutral-900 font-sans font-black select-none shadow-md">
          <span className="text-[5px] text-red-600 font-bold uppercase leading-none">SPEED</span>
          <span className="text-lg leading-none font-black my-0.5">15</span>
          <span className="text-[5px] text-slate-800 font-bold uppercase leading-none">KPH</span>
        </div>
      </Html>

      {/* Green Entry ground decal */}
      <Html
        transform
        rotation={[-Math.PI / 2, 0, 0]}
        position={[-38, 0.045, -45]}
        scale={0.4}
        center
        style={{ pointerEvents: "none" }}
      >
        <div className="flex flex-col items-center select-none font-sans font-black">
          <div className="bg-emerald-600 border-2 border-emerald-500 text-white text-[9px] font-black px-2 py-0.5 uppercase rounded shadow-lg">
            ENTRY
          </div>
          <div className="text-emerald-500 text-lg leading-none font-black mt-1">⬇</div>
        </div>
      </Html>

      {/* Red Exit ground decal */}
      <Html
        transform
        rotation={[-Math.PI / 2, 0, 0]}
        position={[24, 0.045, -45]}
        scale={0.4}
        center
        style={{ pointerEvents: "none" }}
      >
        <div className="flex flex-col items-center select-none font-sans font-black">
          <div className="bg-red-600 border-2 border-red-500 text-white text-[9px] font-black px-2 py-0.5 uppercase rounded shadow-lg">
            EXIT
          </div>
          <div className="text-red-500 text-lg leading-none font-black mt-1">⬆</div>
        </div>
      </Html>

      {/* speed-limit signs on the central lane */}
      {[
        [centerX, 20.5],
        [centerX, 1.5],
      ].map(([x, z], i) => (
        <group key={i} position={[x, 0, z]}>
          <mesh position={[0, 1.35, 0]}>
            <cylinderGeometry args={[0.08, 0.08, 2.7, 8]} />
            <meshStandardMaterial color="#111827" />
          </mesh>
          <mesh position={[0, 2.8, 0]}>
            <cylinderGeometry args={[0.9, 0.9, 0.12, 24]} />
            <meshStandardMaterial color="#fff" />
          </mesh>
          <Html
            position={[0, 2.8, 0.08]}
            center
            style={{ pointerEvents: "none" }}
          >
            <div className="w-10 h-10 rounded-full border-4 border-red-600 bg-white flex flex-col items-center justify-center text-neutral-900 shadow-xl font-sans font-black select-none">
              <span className="text-sm leading-none font-bold">15</span>
              <span className="text-[5px] text-red-600">KPH</span>
            </div>
          </Html>
        </group>
      ))}
    </group>
  );
}

/* ----------------- Accessible-slot highlights (PWD / Senior) ----------------- */

function AccessibleMarkers() {
  const special = useMemo(
    () => SLOTS.filter((s) => s.type === "pwd" || s.type === "senior"),
    [],
  );
  return (
    <group>
      {special.map((s) => {
        const isPwd = s.type === "pwd";
        const color = isPwd ? "#2563eb" : "#16a34a";
        return (
          <group key={s.id} position={[s.x, 0, s.z]}>
            {/* glowing painted pad */}
            <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.035, 0]}>
              <planeGeometry args={[s.w - 0.05, s.d - 0.05]} />
              <meshStandardMaterial
                color={color}
                emissive={color}
                emissiveIntensity={0.55}
              />
            </mesh>

            {/* Painted flat symbol on the ground */}
            <Html
              transform
              rotation={[-Math.PI / 2, 0, s.rot]}
              position={[0, 0.045, 0]}
              scale={0.4}
              center
              style={{ pointerEvents: "none" }}
            >
              <div className="flex h-16 w-16 items-center justify-center rounded-lg border-2 border-white text-3xl font-black text-white select-none">
                {isPwd ? "♿" : "SC"}
              </div>
            </Html>

            {/* roadside sign post */}
            <mesh position={[0, 0.9, -s.d / 2 + 0.2]}>
              <cylinderGeometry args={[0.06, 0.06, 1.8, 6]} />
              <meshStandardMaterial color="#111827" />
            </mesh>
            <mesh position={[0, 1.9, -s.d / 2 + 0.2]}>
              <boxGeometry args={[0.9, 0.9, 0.08]} />
              <meshStandardMaterial
                color={color}
                emissive={color}
                emissiveIntensity={0.3}
              />
            </mesh>
            <Html
              position={[0, 1.9, -s.d / 2 + 0.15]}
              center
              style={{ pointerEvents: "none" }}
            >
              <div className="text-lg leading-none">{isPwd ? "♿" : "SC"}</div>
            </Html>
            {/* floating badge above (stays visible when a car is parked) */}
            <Html
              position={[0, 3.1, 0]}
              center
              style={{ pointerEvents: "none" }}
            >
              <div
                className="whitespace-nowrap rounded-full px-2 py-0.5 text-[10px] font-bold text-white shadow-lg"
                style={{ background: color }}
              >
                {isPwd ? "♿ PWD" : "🧓 Senior"}
              </div>
            </Html>
          </group>
        );
      })}

      {/* Painted symbols for Motorcycle and Bicycle slots */}
      {SLOTS.filter(s => s.type === "motorcycle" || s.type === "bicycle").map((s) => (
        <group key={`paint-${s.id}`} position={[s.x, 0, s.z]}>
          <Html
            transform
            rotation={[-Math.PI / 2, 0, s.rot]}
            position={[0, 0.045, 0]}
            scale={0.25}
            center
            style={{ pointerEvents: "none" }}
          >
            <div className="flex h-12 w-12 items-center justify-center rounded border border-white/20 text-xl font-bold text-white/50 select-none">
              {s.type === "motorcycle" ? "🏍️" : "🚲"}
            </div>
          </Html>
        </group>
      ))}
    </group>
  );
}

/* ----------------------- Moving traffic ----------------------- */

function MovingTraffic({
  vehicles,
  trafficPointAt,
}: {
  vehicles: TrafficVehicle[];
  trafficPointAt: (progress: number) => { x: number; z: number; rot: number };
}) {
  return (
    <group>
      {vehicles.map((vehicle) => {
        const lane = trafficPointAt(vehicle.progress);
        const slot = vehicle.targetSlotId
          ? SLOTS.find((candidate) => candidate.id === vehicle.targetSlotId)
          : null;
        const t = vehicle.phase === "parking" && slot ? vehicle.parkingT : 0;
        const x = slot ? lane.x + (slot.x - lane.x) * t : lane.x;
        const z = slot ? lane.z + (slot.z - lane.z) * t : lane.z;
        const rot =
          slot && vehicle.phase === "parking"
            ? Math.atan2(slot.x - lane.x, slot.z - lane.z)
            : lane.rot;

        return (
          <group
            key={vehicle.id}
            position={[x, 0.08, z]}
            rotation={[0, rot, 0]}
          >
            <Vehicle type={vehicle.type} color={vehicle.color} />
            {vehicle.targetSlotId === null && (
              <Html
                position={[0, 2.2, 0]}
                center
                style={{ pointerEvents: "none" }}
              >
                <div className="rounded bg-red-600 px-1.5 py-0.5 text-[10px] font-black text-white shadow">
                  FULL - EXIT
                </div>
              </Html>
            )}
          </group>
        );
      })}
    </group>
  );
}

/* --------------------- Detailed admin building --------------------- */

interface Room {
  l: string;
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  c: string;
  sym?: string;
  cross?: boolean;
}

// Two depth bands matching the floor plan: larger offices to the back (north),
// service rooms + comfort rooms to the front (south, toward the street).
const ROOMS: Room[] = [
  // back band
  { l: "Admin Office", x0: -22, x1: -6, z0: -34, z1: -29.5, c: "#eaf0f7" },
  { l: "Staff Room", x0: -6, x1: 2, z0: -34, z1: -29.5, c: "#eaf0f7" },
  { l: "Security Control", x0: 2, x1: 9, z0: -34, z1: -29.5, c: "#eaf0f7", cross: true },
  // front band
  { l: "Pantry", x0: -22, x1: -14, z0: -38.5, z1: -34, c: "#eef3e8" },
  { l: "Storage", x0: -14, x1: -6, z0: -38.5, z1: -34, c: "#eef3e8" },
  { l: "Lobby / Entrance", x0: -6, x1: 9, z0: -38.5, z1: -34, c: "#f8fafc", sym: "♿" },
  // comfort rooms split vertically, Male on left, Female on right
  { l: "Male CR", x0: 9, x1: 14.5, z0: -38.5, z1: -29.5, c: "#dbeafe", sym: "🚹" },
  { l: "Female CR", x0: 14.5, x1: 20, z0: -38.5, z1: -29.5, c: "#dbeafe", sym: "🚺" },
];

const WALL_H = 2.4;
const WALL_T = 0.22;
const WALL_COLOR = "#f8fafc";

function RoomCell({ room }: { room: Room }) {
  const cx = (room.x0 + room.x1) / 2;
  const cz = (room.z0 + room.z1) / 2;
  const w = room.x1 - room.x0;
  const d = room.z1 - room.z0;
  return (
    <group>
      {/* floor */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[cx, 0.12, cz]}>
        <planeGeometry args={[w, d]} />
        <meshStandardMaterial color={room.c} />
      </mesh>
      {/* 4 low walls */}
      <mesh position={[cx, WALL_H / 2, room.z0]}>
        <boxGeometry args={[w, WALL_H, WALL_T]} />
        <meshStandardMaterial color={WALL_COLOR} />
      </mesh>
      <mesh position={[cx, WALL_H / 2, room.z1]}>
        <boxGeometry args={[w, WALL_H, WALL_T]} />
        <meshStandardMaterial color={WALL_COLOR} />
      </mesh>
      <mesh position={[room.x0, WALL_H / 2, cz]}>
        <boxGeometry args={[WALL_T, WALL_H, d]} />
        <meshStandardMaterial color={WALL_COLOR} />
      </mesh>
      <mesh position={[room.x1, WALL_H / 2, cz]}>
        <boxGeometry args={[WALL_T, WALL_H, d]} />
        <meshStandardMaterial color={WALL_COLOR} />
      </mesh>

      {/* 3D Furniture Detail based on Room Type */}
      {room.l === "Admin Office" && (
        <group position={[cx, 0.12, cz]}>
          {/* Desks */}
          <mesh position={[-2, 0.35, 0]}>
            <boxGeometry args={[1.5, 0.7, 0.8]} />
            <meshStandardMaterial color="#8B4513" roughness={0.6} />
          </mesh>
          <mesh position={[2, 0.35, 0]}>
            <boxGeometry args={[1.5, 0.7, 0.8]} />
            <meshStandardMaterial color="#8B4513" roughness={0.6} />
          </mesh>
          {/* Office Chairs */}
          <mesh position={[-2, 0.45, 0.6]}>
            <boxGeometry args={[0.5, 0.5, 0.5]} />
            <meshStandardMaterial color="#2d3748" />
          </mesh>
          <mesh position={[2, 0.45, 0.6]}>
            <boxGeometry args={[0.5, 0.5, 0.5]} />
            <meshStandardMaterial color="#2d3748" />
          </mesh>
          {/* File cabinet */}
          <mesh position={[-6, 0.6, -1.2]}>
            <boxGeometry args={[0.8, 1.2, 0.6]} />
            <meshStandardMaterial color="#718096" metalness={0.5} />
          </mesh>
        </group>
      )}

      {room.l === "Staff Room" && (
        <group position={[cx, 0.12, cz]}>
          {/* Conference Table */}
          <mesh position={[0, 0.35, 0]}>
            <boxGeometry args={[2.5, 0.7, 1.2]} />
            <meshStandardMaterial color="#5C4033" roughness={0.5} />
          </mesh>
          {/* Chairs */}
          {[-1, 1].map((dx, i) => (
            <group key={i}>
              <mesh position={[dx, 0.4, 0.9]}>
                <boxGeometry args={[0.4, 0.5, 0.4]} />
                <meshStandardMaterial color="#4a5568" />
              </mesh>
              <mesh position={[dx, 0.4, -0.9]}>
                <boxGeometry args={[0.4, 0.5, 0.4]} />
                <meshStandardMaterial color="#4a5568" />
              </mesh>
            </group>
          ))}
        </group>
      )}

      {(room.l === "Security / Control" || room.l === "Security Control") && (
        <group position={[cx, 0.12, cz]}>
          {/* Security console */}
          <mesh position={[0, 0.4, -0.8]}>
            <boxGeometry args={[2.2, 0.8, 0.6]} />
            <meshStandardMaterial color="#1a202c" metalness={0.7} />
          </mesh>
          {/* CCTV Monitor screens */}
          <mesh position={[0, 1.2, -1.05]}>
            <boxGeometry args={[1.8, 0.6, 0.1]} />
            <meshStandardMaterial color="#2d3748" emissive="#10b981" emissiveIntensity={0.2} />
          </mesh>
          {/* Monitor Stand/Pole */}
          <mesh position={[0, 0.8, -1.0]}>
            <cylinderGeometry args={[0.05, 0.05, 0.8, 6]} />
            <meshStandardMaterial color="#4a5568" metalness={0.8} />
          </mesh>
          {/* Operator Chair */}
          <mesh position={[0, 0.45, 0.1]}>
            <boxGeometry args={[0.5, 0.5, 0.5]} />
            <meshStandardMaterial color="#2b6cb0" />
          </mesh>
        </group>
      )}

      {(room.l.includes("Male") || room.l.includes("Female") || room.l.includes("Comfort") || room.l === "PWD") && (
        <group position={[cx, 0.12, cz]}>
          {/* Toilet bowl */}
          <mesh position={[0, 0.2, -d/2 + 0.4]}>
            <cylinderGeometry args={[0.2, 0.2, 0.4, 12]} />
            <meshStandardMaterial color="#f7fafc" roughness={0.1} />
          </mesh>
          <mesh position={[0, 0.5, -d/2 + 0.15]}>
            <boxGeometry args={[0.4, 0.4, 0.2]} />
            <meshStandardMaterial color="#f7fafc" roughness={0.1} />
          </mesh>
          {/* Sink */}
          <mesh position={[w/2 - 0.4, 0.4, 0]}>
            <boxGeometry args={[0.4, 0.1, 0.35]} />
            <meshStandardMaterial color="#edf2f7" roughness={0.15} />
          </mesh>
          <mesh position={[w/2 - 0.4, 0.15, 0]}>
            <cylinderGeometry args={[0.06, 0.06, 0.3, 8]} />
            <meshStandardMaterial color="#cbd5e0" metalness={0.6} />
          </mesh>
        </group>
      )}

      {room.l === "First Aid" && (
        <group position={[cx, 0.12, cz]}>
          {/* Medical Bed / Stretcher */}
          <mesh position={[0, 0.35, 0]}>
            <boxGeometry args={[1.6, 0.7, 0.7]} />
            <meshStandardMaterial color="#edf2f7" roughness={0.4} />
          </mesh>
          <mesh position={[0.7, 0.73, 0]}>
            <boxGeometry args={[0.3, 0.1, 0.6]} />
            <meshStandardMaterial color="#e2e8f0" roughness={0.5} />
          </mesh>
          {/* First Aid Supplies Cabinet */}
          <mesh position={[-w/2 + 0.4, 0.6, -d/2 + 0.4]}>
            <boxGeometry args={[0.6, 1.2, 0.5]} />
            <meshStandardMaterial color="#f7fafc" roughness={0.3} />
          </mesh>
        </group>
      )}

      {room.l === "Pantry" && (
        <group position={[cx, 0.12, cz]}>
          {/* Countertop */}
          <mesh position={[-w/2 + 1.2, 0.4, -d/2 + 0.4]}>
            <boxGeometry args={[2.0, 0.8, 0.6]} />
            <meshStandardMaterial color="#e2e8f0" roughness={0.3} />
          </mesh>
          {/* Fridge */}
          <mesh position={[w/2 - 0.5, 0.8, -d/2 + 0.5]}>
            <boxGeometry args={[0.8, 1.6, 0.8]} />
            <meshStandardMaterial color="#cbd5e0" metalness={0.7} roughness={0.2} />
          </mesh>
        </group>
      )}

      {room.l === "Storage" && (
        <group position={[cx, 0.12, cz]}>
          {/* Storage shelves */}
          <mesh position={[-w/2 + 0.4, 0.7, 0]}>
            <boxGeometry args={[0.4, 1.4, d - 0.6]} />
            <meshStandardMaterial color="#4a5568" metalness={0.6} wireframe />
          </mesh>
          <mesh position={[w/2 - 0.4, 0.7, 0]}>
            <boxGeometry args={[0.4, 1.4, d - 0.6]} />
            <meshStandardMaterial color="#4a5568" metalness={0.6} wireframe />
          </mesh>
        </group>
      )}

      {/* first-aid green cross */}
      {room.cross && (
        <group position={[cx, 0.2, cz]}>
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.05, 0]}>
            <planeGeometry args={[1.4, 0.45]} />
            <meshStandardMaterial
              color="#16a34a"
              emissive="#16a34a"
              emissiveIntensity={0.3}
            />
          </mesh>
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.05, 0]}>
            <planeGeometry args={[0.45, 1.4]} />
            <meshStandardMaterial
              color="#16a34a"
              emissive="#16a34a"
              emissiveIntensity={0.3}
            />
          </mesh>
        </group>
      )}
      {/* symbol on floor */}
      {room.sym && (
        <Html
          position={[cx, 0.35, cz + 0.5]}
          center
          style={{ pointerEvents: "none" }}
        >
          <div className="text-2xl leading-none">{room.sym}</div>
        </Html>
      )}
      {/* label */}
      <Html
        position={[cx, 0.45, cz - 0.6]}
        center
        style={{ pointerEvents: "none" }}
      >
        <div className="flex flex-col items-center text-center select-none">
          {room.l === "Male CR" && (
            <span className="text-[7px] font-black tracking-widest text-slate-500 uppercase mb-1 whitespace-nowrap">
              COMFORT ROOMS
            </span>
          )}
          <span className="whitespace-nowrap text-[10px] font-bold uppercase tracking-wide text-slate-700">
            {room.l.replace(" CR", "")}
          </span>
        </div>
      </Html>
    </group>
  );
}

function AdminBuilding() {
  return (
    <group>
      {/* foundation slab */}
      <mesh position={[-1, 0.05, -34]}>
        <boxGeometry args={[43.4, 0.18, 9.4]} />
        <meshStandardMaterial color="#94a3b8" />
      </mesh>
      {ROOMS.map((room) => (
        <RoomCell key={room.l} room={room} />
      ))}
    </group>
  );
}

/* --------------------- Pedestrian crossing --------------------- */

function PedestrianCrossing() {
  const stripes = [];
  for (let i = 0; i < 8; i++) stripes.push(-11 + i * 3.1);
  return (
    <group position={[-1, 0, -46]}>
      {stripes.map((x, i) => (
        <mesh key={i} rotation={[-Math.PI / 2, 0, 0]} position={[x, 0.02, 0]}>
          <planeGeometry args={[1.4, 8.5]} />
          <meshStandardMaterial color="#f8fafc" />
        </mesh>
      ))}
      <Html position={[0, 0.2, 6]} center style={{ pointerEvents: "none" }}>
        <div className="whitespace-nowrap text-[9px] font-bold tracking-widest text-slate-200">
          PEDESTRIAN CROSSING
        </div>
      </Html>
    </group>
  );
}

/* ----------------------------- Scene ---------------------------- */

export function Scene({
  occupied,
  hoveredId,
  onToggle,
  onHover,
  night,
  trafficVehicles,
  trafficPointAt,
}: {
  occupied: Set<string>;
  hoveredId: string | null;
  onToggle: (id: string) => void;
  onHover: (slot: Slot | null) => void;
  night: boolean;
  trafficVehicles: TrafficVehicle[];
  trafficPointAt: (progress: number) => { x: number; z: number; rot: number };
}) {
  return (
    <group>
      <hemisphereLight
        args={[night ? "#1e293b" : "#cfe3ff", "#5b7a4a", night ? 0.45 : 1.05]}
      />
      <ambientLight intensity={night ? 0.25 : 0.55} />
      <directionalLight position={[55, 80, 40]} intensity={night ? 0.45 : 1.5} />
      {/* soft fill from the opposite side so nothing reads flat */}
      <directionalLight position={[-50, 45, -30]} intensity={night ? 0.15 : 0.45} />

      <Ground />
      <Suspense fallback={null}>
        <ParkingGlbModel />
      </Suspense>
      <AngledSideDetail />
      <WestSideTreeStrip />
      <NorthSideTreeStrip />
      <Buildings />
      <AdminBuilding />
      <PedestrianCrossing />
      <WaterTank />
      <SolarStreetLights />
      <PerimeterFence />
      <ParkingIslands />
      <Trees />
      <ZoneLabels />
      <Gates />
      <TrafficMarkings />
      <Slots
        occupied={occupied}
        hoveredId={hoveredId}
        onToggle={onToggle}
        onHover={onHover}
      />
      <AccessibleMarkers />
      <ParkedVehicles occupied={occupied} />
      <MovingTraffic
        vehicles={trafficVehicles}
        trafficPointAt={trafficPointAt}
      />

      {night &&
        [
          [-26, 22],
          [-26, -6],
          [10, 22],
          [40, 10],
          [10, -10],
        ].map(([x, z], i) => (
          <group key={i} position={[x, 0, z]}>
            <mesh position={[0, 3, 0]}>
              <cylinderGeometry args={[0.12, 0.12, 6, 6]} />
              <meshStandardMaterial color="#1f2937" />
            </mesh>
            <mesh position={[0, 6, 0]}>
              <sphereGeometry args={[0.5, 10, 10]} />
              <meshStandardMaterial
                color="#fde68a"
                emissive="#fde68a"
                emissiveIntensity={2}
              />
            </mesh>
            <pointLight
              position={[0, 6, 0]}
              intensity={30}
              distance={20}
              color="#fff4cc"
            />
          </group>
        ))}
    </group>
  );
}
