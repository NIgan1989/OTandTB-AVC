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
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.("a");
      if (!a || a.target === "_blank" || a.hasAttribute("download")) return;
      const url = new URL(a.href, location.href);
      if (url.origin !== location.origin) return;
      if (url.pathname === location.pathname && url.search === location.search) return;
      if (url.pathname.startsWith("/files/") || url.pathname === "/export") return;
      setOn(true);
    };
    // Слушаем на этапе погружения: ссылки Next.js отменяют обычный переход ещё до всплытия события.
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, []);

  // Страховка: если переход не состоялся, полоса не должна висеть бесконечно.
  useEffect(() => {
    if (!on) return;
    const timer = setTimeout(() => setOn(false), 10000);
    return () => clearTimeout(timer);
  }, [on]);

  if (!on) return null;
  return (
    <>
      <div className="topbar" role="progressbar" aria-label="Загрузка" />
      {/* Каркас страницы появляется, только если переход длится дольше мгновения (задержка в CSS). */}
      <div className="nav-skel" aria-hidden>
        <div className="sk sk-title" />
        <div className="sk sk-sub" />
        <div className="sk-row">
          {[0, 1, 2, 3].map((i) => <div key={i} className="sk sk-tile" />)}
        </div>
        {[0, 1, 2].map((i) => (
          <div key={i} className="sk-card">
            <div className="sk sk-ico" />
            <div className="sk-lines">
              <div className="sk sk-l1" />
              <div className="sk sk-l2" />
              <div className="sk sk-l3" />
            </div>
          </div>
        ))}
      </div>
    </>
  );
}
