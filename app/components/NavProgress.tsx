"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";

/**
 * Полоса загрузки вверху экрана: появляется при нажатии на внутреннюю ссылку
 * и исчезает, когда новая страница показана. Прежняя страница остаётся на месте, без пустого экрана.
 */
export function NavProgress() {
  const path = usePathname();
  const search = useSearchParams();
  const [on, setOn] = useState(false);

  useEffect(() => setOn(false), [path, search]);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.("a");
      if (!a || a.target === "_blank" || a.hasAttribute("download")) return;
      const url = new URL(a.href, location.href);
      if (url.origin !== location.origin) return;
      if (url.pathname === location.pathname && url.search === location.search) return;
      if (url.pathname.startsWith("/files/") || url.pathname === "/export") return;
      setOn(true);
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, []);

  // Страховка: если переход не состоялся, полоса не должна висеть бесконечно.
  useEffect(() => {
    if (!on) return;
    const timer = setTimeout(() => setOn(false), 10000);
    return () => clearTimeout(timer);
  }, [on]);

  return on ? <div className="topbar" role="progressbar" aria-label="Загрузка" /> : null;
}
