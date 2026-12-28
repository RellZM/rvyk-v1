"use client";

import { useEffect } from "react";

export default function RevealObserver() {
  useEffect(() => {
    document.documentElement.classList.add("js");

    const targets = Array.from(document.querySelectorAll<HTMLElement>("[data-reveal]"));
    if (targets.length === 0) return;

    const revealAll = () => {
      for (const el of targets) el.classList.add("is-in");
    };

    if (
      !("IntersectionObserver" in window) ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      revealAll();
      return;
    }

    const reveal = (el: Element) => {
      el.classList.add("is-in");
    };

    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting || entry.boundingClientRect.top < window.innerHeight) {
            reveal(entry.target);
            io.unobserve(entry.target);
          }
        }
      },
      { rootMargin: "0px 0px -8% 0px", threshold: 0.01 },
    );

    const vh = window.innerHeight;
    for (const el of targets) {
      if (el.classList.contains("is-in")) continue;
      if (el.getBoundingClientRect().top < vh * 0.96) {
        reveal(el);
      } else {
        io.observe(el);
      }
    }

    return () => {
      io.disconnect();
    };
  }, []);

  return null;
}
