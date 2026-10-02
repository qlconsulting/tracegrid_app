"use client";

import { useEffect, useState } from "react";

const TAGLINE = "Built by Analysts for Analysts";

export function AuthorizationTagline() {
  const [visibleCharacters, setVisibleCharacters] = useState(0);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let count = 0;
    const timer = window.setInterval(() => {
      count += 1;
      setVisibleCharacters(count);
      if (count === TAGLINE.length) window.clearInterval(timer);
    }, 60);
    return () => window.clearInterval(timer);
  }, []);

  return (
    <p className="pointer-events-none absolute inset-x-0 top-full mt-6 text-center font-mono text-[11px] tracking-[0.04em] text-[#8b5cf6] drop-shadow-[0_0_10px_rgba(139,92,246,0.45)] sm:text-[13px]">
      <span className="sr-only">{TAGLINE}</span>
      <span aria-hidden="true" className="hidden motion-reduce:inline">{TAGLINE}</span>
      <span aria-hidden="true" className="relative inline-block whitespace-nowrap motion-reduce:hidden">
        <span className="invisible">{TAGLINE}</span>
        <span className="absolute inset-0 text-left">
          {TAGLINE.slice(0, visibleCharacters)}
          <span className={`ml-0.5 inline-block h-[1em] w-[2px] translate-y-[0.12em] bg-current transition-opacity duration-500 ${visibleCharacters === TAGLINE.length ? "opacity-0" : "animate-pulse"}`} />
        </span>
      </span>
    </p>
  );
}
