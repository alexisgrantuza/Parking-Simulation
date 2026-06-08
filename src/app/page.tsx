"use client";

import dynamic from "next/dynamic";

const ParkingModel = dynamic(
  () => import("@/components/parking/ParkingModel"),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-screen w-screen items-center justify-center bg-slate-900 text-slate-300">
        Loading 3D model…
      </div>
    ),
  },
);

export default function Home() {
  return <ParkingModel />;
}
