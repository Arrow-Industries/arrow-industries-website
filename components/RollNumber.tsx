"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";

/** False until the first page has been drawn in the browser. */
let pageDrawn = false;

/**
 * A count that rolls up to its figure the first time it is seen.
 *
 * For counts only ("25+" years, "50+" lenders), never a price: a price that
 * is still climbing is a price someone can misread. The page is sent with the
 * real figure in it, so it reads the same with scripts off, to a search
 * engine, and to anyone who asks for less motion. A figure that is already on
 * screen when the site first loads has been read, so it is left alone.
 */
export function RollNumber({ value }: { value: string }) {
  const match = /^(\d+)(\D*)$/.exec(value);
  const target = match ? Number(match[1]) : 0;
  const suffix = match?.[2] ?? "";
  const ref = useRef<HTMLSpanElement>(null);
  const [shown, setShown] = useState<number | null>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || target < 2) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    if (!("IntersectionObserver" in window)) return;
    const onScreen = el.getBoundingClientRect().top < window.innerHeight;
    if (!pageDrawn && onScreen) return;

    // Starts from nothing before it is ever painted, so there is no jump back.
    setShown(0);
    let frame = 0;
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        observer.disconnect();
        const start = performance.now();
        const DURATION = 1100;
        const tick = (now: number) => {
          const t = Math.min(1, (now - start) / DURATION);
          // Fast at first, settling onto the figure.
          const eased = 1 - Math.pow(1 - t, 3);
          setShown(t < 1 ? Math.round(target * eased) : null);
          if (t < 1) frame = requestAnimationFrame(tick);
        };
        frame = requestAnimationFrame(tick);
      },
      { threshold: 0.6 },
    );
    observer.observe(el);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      setShown(null);
    };
  }, [target]);

  useEffect(() => {
    pageDrawn = true;
  }, []);

  if (!match) return <>{value}</>;
  return (
    <span ref={ref} aria-label={value}>
      <span aria-hidden>{shown === null ? value : `${shown}${suffix}`}</span>
    </span>
  );
}
