// Parking facility layout — modeled to match the floor plan's central parking area.
// Coordinate system: meters. X = east(+)/west(-), Z = north(+, back)/south(-, street side).
// J.P. Rizal Street frontage is at the south edge (z = -40).
//
// Structure (north → south), matching the plan:
//   • top perimeter row (T)
//   • Aisle 1
//   • Module U: rows U1 / U2 (tight, nose-to-nose) broken by tall landscaped islands  (PWD in U2)
//   • Aisle 2  (central 15 kph sign)
//   • Module L: rows L1 / L2 (tight) broken by tall landscaped islands  (Senior in L2)
//   • Aisle 3  (central 15 kph sign)
//   • Admin building + pedestrian crossing + street

export type SlotType = "regular" | "pwd" | "senior" | "motorcycle" | "bicycle";

export interface Slot {
  id: string;
  type: SlotType;
  x: number;
  z: number;
  rot: number;
  w: number;
  d: number;
}

export interface SlotTypeInfo {
  label: string;
  color: string;
  count: number;
  size: string;
}

export const SLOT_TYPES: Record<SlotType, SlotTypeInfo> = {
  regular: { label: "Regular Car", color: "#cbd5e1", count: 110, size: "2.50 × 5.00 m" },
  pwd: { label: "PWD (Accessible)", color: "#2563eb", count: 4, size: "3.60 × 5.00 m" },
  senior: { label: "Senior Citizen", color: "#16a34a", count: 6, size: "2.50 × 5.00 m" },
  motorcycle: { label: "Motorcycle", color: "#f59e0b", count: 40, size: "1.00 × 2.20 m" },
  bicycle: { label: "Bicycle", color: "#06b6d4", count: 20, size: "0.60 × 1.80 m" },
};

const DIMS: Record<SlotType, { w: number; d: number }> = {
  regular: { w: 2.5, d: 5.0 },
  pwd: { w: 3.6, d: 5.0 },
  senior: { w: 2.5, d: 5.0 },
  motorcycle: { w: 1.0, d: 2.2 },
  bicycle: { w: 0.6, d: 1.8 },
};

// ----------------------------- Aisle grid geometry -----------------------------

export const AISLES = {
  ewZ: [30, 11, -8] as [number, number, number], // Aisle 1, 2, 3 centerlines
  westX: -33,
  eastX: 47,
  frontZ: -22,
  northZ: 38,
  centerX: 7, // central vertical lane between left & right slot groups
};

// Updated outline to match the floor plan angled sides:
// Top edge is 98.00 (from x=-49 to 49).
// Left edge is 80.00 (from z=40 to -40).
// Upper right angled boundary is ~58.00 (from [49, 40] to [36, -12]).
// Lower right angled boundary is ~30.00 (from [36, -12] to [26, -40]).
// Bottom edge is 75.00 (from x=-49 to 26).
export const LOT_OUTLINE: [number, number][] = [
  [-49, 40],
  [49, 40],
  [36, -12],
  [26, -40],
  [-49, -40],
];

export interface Building {
  id: string;
  label: string;
  x: number;
  z: number;
  w: number;
  d: number;
  h: number;
  color: string;
}

export const BUILDINGS: Building[] = [
  { id: "service", label: "Service / Maintenance", x: -41, z: 35, w: 12, d: 8, h: 4, color: "#cbd5e1" },
];

export interface Gate {
  id: string;
  label: string;
  x: number;
  z: number;
  type: "entry" | "exit";
}

export const GATES: Gate[] = [
  { id: "entry", label: "Entry", x: -38, z: -40, type: "entry" },
  { id: "exit", label: "Exit", x: 24, z: -40, type: "exit" },
];

export const WATER_TANK = { x: -44, z: 31, r: 2.6, h: 2.5 };

// ----------------------------- Slot generation -----------------------------
// The slot generator below follows the thesis floor-plan modules directly:
// top row, two paired central modules, west-strip motorcycle/bicycle areas,
// and the accessible PWD / senior clusters near the admin building approach.

export interface ZoneLabel {
  label: string;
  x: number;
  z: number;
}
export const ZONE_LABELS: ZoneLabel[] = [
  { label: "MOTORCYCLE PARKING (9 SLOTS)", x: -45.5, z: 12 },
  { label: "BICYCLE PARKING (10 SLOTS)", x: -45, z: -19.5 },
];

function buildSlots(): Slot[] {
  const slots: Slot[] = [];
  const reg = DIMS.regular;
  let regN = 0;
  let pwdN = 0;
  let scN = 0;

  // Top perimeter row T (continuous, 25 slots)
  for (let c = 0; c < 25; c++) {
    const x = -28.75 + c * 2.5;
    slots.push({ id: `R-${++regN}`, type: "regular", x, z: 35.5, rot: 0, w: reg.w, d: reg.d });
  }

  // Rows U1, U2, L1, L2
  // Island centers are at X = -21.25, 1.25, 16.25
  const otherRows = [
    { z: 24.5, rot: Math.PI, id: "U1" },
    { z: 16.5, rot: 0, id: "U2" },
    { z: 5.5, rot: Math.PI, id: "L1" },
    { z: -2.5, rot: 0, id: "L2" }
  ];

  otherRows.forEach((row) => {
    const isU2 = row.id === "U2";
    const isL2 = row.id === "L2";

    // 1. Left section (3 slots)
    for (let c = 0; c < 3; c++) {
      const x = -28.75 + c * 2.5;
      slots.push({ id: `R-${++regN}`, type: "regular", x, z: row.z, rot: row.rot, w: reg.w, d: reg.d });
    }

    // 2. Middle section (8 slots)
    for (let c = 0; c < 8; c++) {
      const x = -18.75 + c * 2.5;
      slots.push({ id: `R-${++regN}`, type: "regular", x, z: row.z, rot: row.rot, w: reg.w, d: reg.d });
    }

    // 3. Right-mid section (5 slots total width equivalent)
    if (isU2) {
      // Top row U2: 2 regular slots + 2 PWD slots next to the island
      slots.push({ id: `R-${++regN}`, type: "regular", x: 3.75, z: row.z, rot: row.rot, w: reg.w, d: reg.d });
      slots.push({ id: `R-${++regN}`, type: "regular", x: 6.25, z: row.z, rot: row.rot, w: reg.w, d: reg.d });
      slots.push({ id: `PWD-${++pwdN}`, type: "pwd", x: 9.3, z: row.z, rot: row.rot, w: DIMS.pwd.w, d: DIMS.pwd.d });
      slots.push({ id: `PWD-${++pwdN}`, type: "pwd", x: 12.9, z: row.z, rot: row.rot, w: DIMS.pwd.w, d: DIMS.pwd.d });
    } else if (isL2) {
      // Bottom row L2: 1 regular slot + 4 SC slots next to the island
      slots.push({ id: `R-${++regN}`, type: "regular", x: 3.75, z: row.z, rot: row.rot, w: reg.w, d: reg.d });
      for (let c = 0; c < 4; c++) {
        const x = 6.25 + c * 2.5;
        slots.push({ id: `SC-${++scN}`, type: "senior", x, z: row.z, rot: row.rot, w: DIMS.senior.w, d: DIMS.senior.d });
      }
    } else {
      // U1 and L1 have 5 regular slots
      for (let c = 0; c < 5; c++) {
        const x = 3.75 + c * 2.5;
        slots.push({ id: `R-${++regN}`, type: "regular", x, z: row.z, rot: row.rot, w: reg.w, d: reg.d });
      }
    }

    // 4. Rightmost section (6 slots)
    for (let c = 0; c < 6; c++) {
      const x = 18.75 + c * 2.5;
      slots.push({ id: `R-${++regN}`, type: "regular", x, z: row.z, rot: row.rot, w: reg.w, d: reg.d });
    }
  });

  // Motorcycle (9 slots) along the west strip
  const mc = DIMS.motorcycle;
  for (let i = 0; i < 9; i++) {
    slots.push({ id: `MC-${i + 1}`, type: "motorcycle", x: -43.0, z: 26.0 - i * 2.0, rot: Math.PI / 2, w: mc.w, d: mc.d });
  }

  // Bicycle (10 slots) in the lower west strip
  const bc = DIMS.bicycle;
  for (let i = 0; i < 10; i++) {
    slots.push({ id: `BC-${i + 1}`, type: "bicycle", x: -43.0, z: -10.0 - i * 1.1, rot: Math.PI / 2, w: bc.w, d: bc.d });
  }

  return slots;
}

export const SLOTS: Slot[] = buildSlots();
export const TOTAL_SLOTS = SLOTS.length;

export function countByType(): Record<SlotType, number> {
  return SLOTS.reduce(
    (acc, s) => {
      acc[s.type]++;
      return acc;
    },
    { regular: 0, pwd: 0, senior: 0, motorcycle: 0, bicycle: 0 } as Record<SlotType, number>,
  );
}

// ----------------------------- Tall landscaped islands -----------------------------
// Vertical ovals spanning each module's depth.
export interface Island {
  x: number;
  z: number;
  zr: number; // half-length along z (the "tall" axis in plan view)
}

export const ISLANDS: Island[] = [
  // Top module islands
  { x: -21.25, z: 20.5, zr: 5.0 },
  { x: 1.25, z: 20.5, zr: 5.0 },
  { x: 16.25, z: 20.5, zr: 5.0 },
  // Bottom module islands
  { x: -21.25, z: 1.5, zr: 5.0 },
  { x: 1.25, z: 1.5, zr: 5.0 },
  { x: 16.25, z: 1.5, zr: 5.0 },
];

export const TREES: [number, number][] = [
  // Center trees of the 6 islands
  [-21.25, 20.5],
  [1.25, 20.5],
  [16.25, 20.5],
  [-21.25, 1.5],
  [1.25, 1.5],
  [16.25, 1.5],
];

// Boundary trees matching the drawing
// Top boundary trees (spaced 8m)
for (let x = -44; x <= 44; x += 8) {
  TREES.push([x, 39]);
}
// Left boundary trees (spaced 8m)
for (let z = 32; z >= -35; z -= 8) {
  TREES.push([-48.5, z]);
}

// ----------------------------- One-way traffic route -----------------------------

const { westX, eastX, frontZ } = AISLES;
const [a1, a2, a3] = AISLES.ewZ;

// ROUTE points adjusted to flow correctly within the new sloped perimeter on the right:
export const ROUTE: [number, number][] = [
  [-38, -40], // entry gate (far west)
  [-38, frontZ],
  [westX, frontZ],
  [westX, a1],
  [eastX, a1], // Aisle 1 (east)
  [eastX, a2],
  [westX, a2], // Aisle 2 (west)
  [westX, a3],
  [34, a3],    // Aisle 3 (east, capped at 34 inside the new angled boundary)
  [29, frontZ], // connector running parallel to angled boundary
  [24, frontZ], // aligned with exit gate
  [24, -40],   // exit gate (east)
];

// FIRE EXIT routes adjusted to run exactly parallel to the new sloped boundary
export const FIRE_EXIT_ROUTES: [number, number][][] = [
  [
    [-46.8, 37.2],
    [45.5, 37.2],
    [41.5, 22.0],
    [37.5, 6.8],
    [34.5, -6.0],
    [32.5, -14.0],
    [30.0, -21.0],
    [27.0, -29.5],
    [24.0, -37.5],
  ],
  [
    [-38, -39],
    [-44.5, -28],
    [-48.6, -14],
    [-48.6, 2],
    [-48.6, 18],
    [-48.6, 32],
    [-46.8, 37.2],
  ],
];
