"use client";

import type { SlotType } from "@/lib/parkingLayout";

const CAR_COLORS = [
  "#ef4444", "#3b82f6", "#f8fafc", "#1e293b", "#eab308",
  "#10b981", "#8b5cf6", "#f97316", "#64748b", "#0ea5e9",
];

export function carColorFor(id: string): string {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return CAR_COLORS[h % CAR_COLORS.length];
}

function Wheel({ x, z }: { x: number; z: number }) {
  return (
    <mesh position={[x, 0.33, z]} rotation={[0, 0, Math.PI / 2]} castShadow>
      <cylinderGeometry args={[0.33, 0.33, 0.25, 16]} />
      <meshStandardMaterial color="#111827" roughness={0.8} />
    </mesh>
  );
}

function Car({ color }: { color: string }) {
  return (
    <group>
      {/* lower body */}
      <mesh position={[0, 0.55, 0]} castShadow>
        <boxGeometry args={[1.8, 0.55, 4.4]} />
        <meshStandardMaterial color={color} metalness={0.3} roughness={0.4} />
      </mesh>
      {/* cabin */}
      <mesh position={[0, 1.05, -0.15]} castShadow>
        <boxGeometry args={[1.6, 0.6, 2.3]} />
        <meshStandardMaterial color={color} metalness={0.3} roughness={0.35} />
      </mesh>
      {/* windshield tint */}
      <mesh position={[0, 1.06, 0.95]} rotation={[0.5, 0, 0]}>
        <boxGeometry args={[1.45, 0.55, 0.1]} />
        <meshStandardMaterial color="#0f172a" metalness={0.6} roughness={0.1} opacity={0.85} transparent />
      </mesh>
      <Wheel x={-0.85} z={1.4} />
      <Wheel x={0.85} z={1.4} />
      <Wheel x={-0.85} z={-1.4} />
      <Wheel x={0.85} z={-1.4} />
    </group>
  );
}

function Motorcycle({ color }: { color: string }) {
  return (
    <group>
      <mesh position={[0, 0.3, 0.78]} rotation={[0, 0, Math.PI / 2]} castShadow>
        <torusGeometry args={[0.34, 0.07, 10, 22]} />
        <meshStandardMaterial color="#111827" roughness={0.7} />
      </mesh>
      <mesh position={[0, 0.3, -0.78]} rotation={[0, 0, Math.PI / 2]} castShadow>
        <torusGeometry args={[0.34, 0.07, 10, 22]} />
        <meshStandardMaterial color="#111827" roughness={0.7} />
      </mesh>
      <mesh position={[0, 0.66, 0]} castShadow>
        <boxGeometry args={[0.38, 0.26, 1.15]} />
        <meshStandardMaterial color={color} metalness={0.4} roughness={0.4} />
      </mesh>
      <mesh position={[0, 0.86, 0.12]} castShadow>
        <sphereGeometry args={[0.32, 12, 8]} />
        <meshStandardMaterial color={color} metalness={0.35} roughness={0.38} />
      </mesh>
      <mesh position={[0, 0.98, -0.36]} rotation={[0.16, 0, 0]} castShadow>
        <boxGeometry args={[0.46, 0.12, 0.58]} />
        <meshStandardMaterial color="#0f172a" />
      </mesh>
      <mesh position={[0, 0.72, 0.86]} rotation={[0.28, 0, 0]} castShadow>
        <boxGeometry args={[0.1, 0.1, 0.62]} />
        <meshStandardMaterial color="#475569" metalness={0.5} roughness={0.35} />
      </mesh>
      <mesh position={[0, 1.08, 0.98]} rotation={[0, 0, Math.PI / 2]} castShadow>
        <boxGeometry args={[0.72, 0.08, 0.08]} />
        <meshStandardMaterial color="#1f2937" metalness={0.45} roughness={0.4} />
      </mesh>
      <mesh position={[0, 0.82, 1.02]} castShadow>
        <sphereGeometry args={[0.12, 10, 8]} />
        <meshStandardMaterial color="#fef3c7" emissive="#fef3c7" emissiveIntensity={0.65} />
      </mesh>
      <mesh position={[0, 0.5, -0.55]} rotation={[-0.45, 0, 0]} castShadow>
        <boxGeometry args={[0.08, 0.08, 0.76]} />
        <meshStandardMaterial color="#475569" metalness={0.45} roughness={0.4} />
      </mesh>
      <mesh position={[0, 0.03, 0]} rotation={[-Math.PI / 2, 0, 0.18]} receiveShadow>
        <planeGeometry args={[0.9, 2.0]} />
        <meshStandardMaterial color="#020617" opacity={0.22} transparent />
      </mesh>
    </group>
  );
}

function Bicycle({ color }: { color: string }) {
  return (
    <group>
      {[0.58, -0.58].map((z, i) => (
        <group key={i} position={[0, 0.34, z]} rotation={[0, 0, Math.PI / 2]}>
          <mesh>
            <torusGeometry args={[0.34, 0.035, 8, 24]} />
            <meshStandardMaterial color="#111827" roughness={0.75} />
          </mesh>
          <mesh>
            <torusGeometry args={[0.22, 0.012, 6, 18]} />
            <meshStandardMaterial color="#cbd5e1" metalness={0.4} roughness={0.35} />
          </mesh>
        </group>
      ))}
      <mesh position={[0, 0.62, 0]} rotation={[0.45, 0, 0]} castShadow>
        <boxGeometry args={[0.06, 0.06, 1.18]} />
        <meshStandardMaterial color={color} metalness={0.25} roughness={0.45} />
      </mesh>
      <mesh position={[0, 0.62, 0]} rotation={[-0.45, 0, 0]} castShadow>
        <boxGeometry args={[0.06, 0.06, 1.18]} />
        <meshStandardMaterial color={color} metalness={0.25} roughness={0.45} />
      </mesh>
      <mesh position={[0, 0.58, 0]} castShadow>
        <boxGeometry args={[0.06, 0.06, 0.86]} />
        <meshStandardMaterial color={color} metalness={0.25} roughness={0.45} />
      </mesh>
      <mesh position={[0, 0.88, -0.34]} rotation={[0.08, 0, 0]} castShadow>
        <boxGeometry args={[0.34, 0.06, 0.18]} />
        <meshStandardMaterial color="#111827" roughness={0.55} />
      </mesh>
      <mesh position={[0, 0.86, 0.58]} rotation={[0.35, 0, 0]} castShadow>
        <boxGeometry args={[0.06, 0.06, 0.56]} />
        <meshStandardMaterial color="#334155" />
      </mesh>
      <mesh position={[0, 1.08, 0.78]} rotation={[0, 0, Math.PI / 2]} castShadow>
        <boxGeometry args={[0.52, 0.05, 0.05]} />
        <meshStandardMaterial color="#1f2937" />
      </mesh>
      <mesh position={[0, 0.025, 0.02]} rotation={[-Math.PI / 2, 0, 0.1]} receiveShadow>
        <planeGeometry args={[0.7, 1.7]} />
        <meshStandardMaterial color="#020617" opacity={0.16} transparent />
      </mesh>
    </group>
  );
}

export function Vehicle({ type, color }: { type: SlotType; color: string }) {
  if (type === "motorcycle") return <Motorcycle color={color} />;
  if (type === "bicycle") return <Bicycle color={color} />;
  return <Car color={color} />;
}
