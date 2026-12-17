"use client";

import { useEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";

// Тема хранится в localStorage и ставится атрибутом data-theme на <html>.
// Скрипт в layout ставит её до первой отрисовки, поэтому страница не мигает.
export const THEME_SCRIPT =
  "try{var t=localStorage.getItem('theme');if(t!=='dark'&&t!=='light')t=matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light';document.documentElement.dataset.theme=t}catch(e){}";

export function ThemeToggle({ className, darkLabel, lightLabel }: { className: string; darkLabel: string; lightLabel: string }) {
  const [theme, setTheme] = useState<"light" | "dark" | null>(null);
  useEffect(() => {
    setTheme(document.documentElement.dataset.theme === "dark" ? "dark" : "light");
  }, []);
  const dark = theme === "dark";
  const toggle = () => {
    const next = dark ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", next === "dark" ? "#0A0A09" : "#E3E2DE");
    try {
      localStorage.setItem("theme", next);
    } catch {}
    setTheme(next);
  };
  const label = dark ? lightLabel : darkLabel;
  return (
    <button type="button" className={className} onClick={toggle} data-theme-toggle>
      <span className="sheet-ico" aria-hidden>{dark ? <Sun size={20} /> : <Moon size={20} />}</span>
      <span>{label}</span>
    </button>
  );
}
