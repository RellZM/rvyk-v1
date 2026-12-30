"use client";

import useHoverHighlight from "@/components/useHoverHighlight";

const SOCIALS = [
  { label: "github", href: "https://github.com/RellZM" },
  { label: "linkedin", href: "https://www.linkedin.com/in/afrel-zharif-muflih/" },
  { label: "instagram", href: "https://instagram.com/afrlzhm" },
];

export default function Footer() {
  const { listRef, style: highlightStyle, onEnter, onLeave } = useHoverHighlight();

  return (
    <footer className="w-full shrink-0 border-t border-foreground/10 bg-background/80 backdrop-blur-md">
      <div className="flex min-h-12 w-full items-center justify-between gap-x-3 px-4 pt-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))] font-mono text-xs text-foreground/50 sm:px-6">
        <span className="shrink-0">
          © 2026 RVYK<span className="hidden sm:inline"> · Surabaya</span>
        </span>
        <ul
          ref={listRef}
          className="relative flex shrink-0 items-center gap-0.5 sm:gap-2"
          onMouseLeave={onLeave}
        >
          <div
            className="pointer-events-none absolute rounded bg-foreground/10 transition-all duration-150 ease-out"
            style={highlightStyle}
            aria-hidden
          />
          {SOCIALS.map((s) => (
            <li key={s.href}>
              <a
                href={s.href}
                target="_blank"
                rel="noreferrer"
                onMouseEnter={onEnter}
                className="relative z-10 rounded px-1.5 py-1 text-foreground/60 transition-colors duration-100 ease-out hover:text-foreground sm:px-2"
              >
                {s.label}
              </a>
            </li>
          ))}
        </ul>
      </div>
    </footer>
  );
}
