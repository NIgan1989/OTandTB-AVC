"use client";

import { useEffect, useRef, useState } from "react";

/** Число на плитке сводки плавно набирается от нуля при первом показе (не дольше 0,7 с). */
export function CountUp({ value }: { value: number | string }) {
  const target = typeof value === "number" ? value : Number.NaN;
  const [shown, setShown] = useState<number | string>(Number.isFinite(target) && target > 0 ? 0 : value);
  const done = useRef(false);
  useEffect(() => {
    if (!Number.isFinite(target) || target <= 0 || done.current) {
      setShown(value);
      return;
    }
    // На телефоне числа стоят на месте сразу (просьба пользователя: без движения).
    if (window.matchMedia?.("(prefers-reduced-motion: reduce), (max-width: 899px)").matches) {
      setShown(target);
      done.current = true;
      return;
    }
    const start = performance.now();
    const dur = Math.min(700, 300 + target * 40);
    let raf = 0;
    const tick = (now: number) => {
      const k = Math.min(1, (now - start) / dur);
      const eased = 1 - Math.pow(1 - k, 3);
      setShown(Math.round(target * eased));
      if (k < 1) raf = requestAnimationFrame(tick);
      else done.current = true;
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, value]);
  return <>{shown}</>;
}
