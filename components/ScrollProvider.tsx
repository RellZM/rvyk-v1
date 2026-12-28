"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import "lenis/dist/lenis.css";
import { refreshScroll, startScroll } from "@/lib/scroll/engine";

/**
 * Mounts the single page-wide scroll rAF loop + Lenis instance once in the
 * root layout, and resets/refreshes scroll bounds across App Router navigations.
 */
export default function ScrollProvider() {
  const pathname = usePathname();
  const prevPathRef = useRef<string | null>(null);

  useEffect(() => startScroll(), []);

  useEffect(() => {
    const isRouteChange =
      prevPathRef.current !== null && prevPathRef.current !== pathname;
    prevPathRef.current = pathname;

    const reset = isRouteChange && !window.location.hash;
    refreshScroll({ reset });

    // Re-measure once the incoming route has laid out its DOM.
    const raf = requestAnimationFrame(() => refreshScroll({ reset: false }));
    return () => cancelAnimationFrame(raf);
  }, [pathname]);

  return null;
}
