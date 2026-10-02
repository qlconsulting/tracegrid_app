"use client";

import { useEffect, useState } from "react";

const TAGLINE = "Built by Analysts for Analysts";

export function AuthorizationTagline() {
  const [visibleCharacters, setVisibleCharacters] = useState(0);
  const [cursorVisible, setCursorVisible] = useState(true);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let count = 0;
    const timer = window.setInterval(() => {
      count += 1;
      setVisibleCharacters(count);
      if (count === TAGLINE.length) window.clearInterval(timer);
    }, 60);
    const cursorTimer = window.setInterval(() => setCursorVisible(visible => !visible), 550);
    return () => {
      window.clearInterval(timer);
      window.clearInterval(cursorTimer);
    };
  }, []);

  return (
    <p className="pointer-events-none absolute inset-x-0 top-[max(calc(100%+3rem),calc(50%+36svh+1.5rem))] text-center font-mono text-[11px] tracking-[0.04em] text-[#8b5cf6] drop-shadow-[0_0_10px_rgba(139,92,246,0.45)] sm:text-[13px] min-[900px]:top-[max(calc(100%+3rem),calc(50%+50svh+1.5rem))]">
      <span className="sr-only">{TAGLINE}</span>
      <span aria-hidden="true" className="hidden motion-reduce:inline">{TAGLINE}</span>
      <span aria-hidden="true" className="relative inline-block whitespace-nowrap motion-reduce:hidden">
        <span className="invisible">{TAGLINE}</span>
        <span className="absolute inset-0 text-left">
          {TAGLINE.slice(0, visibleCharacters)}
          <span className={`ml-0.5 inline-block h-[1em] w-[2px] translate-y-[0.12em] bg-current ${cursorVisible ? "opacity-100" : "opacity-0"}`} />
        </span>
      </span>
    </p>
  );
}
