"use client";

import { useSyncExternalStore } from "react";
import Mascot from "@/components/Mascot";
import { loadRig } from "@/lib/sprite-stack";

const LG_MQ = "(min-width: 1024px)";

// Warm the shared rig cache as soon as this chunk loads on desktop so the 3D avatar is ready before it mounts.
if (typeof window !== "undefined" && window.matchMedia(LG_MQ).matches) {
  void loadRig("/sprites/mascot?v=2").catch(() => {});
}

function subscribeLg(cb: () => void) {
  const mq = window.matchMedia(LG_MQ);
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
}
const getLgSnapshot = () => window.matchMedia(LG_MQ).matches;
const getLgServerSnapshot = () => false;

export default function AboutMascot() {
  const isLg = useSyncExternalStore(subscribeLg, getLgSnapshot, getLgServerSnapshot);

  if (!isLg) {
    return null;
  }

  return (
    <aside aria-label="Rvyk mascot" className="hidden lg:block">
      <div className="sticky top-36 z-20 flex justify-center pt-4">
        <Mascot />
      </div>
    </aside>
  );
}
