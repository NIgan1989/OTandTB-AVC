"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ChevronLeft } from "lucide-react";

// Сколько переходов было внутри приложения: если ноль, «назад» ведёт в раздел, а не из приложения.
let inAppSteps = -1;

/**
 * Верхняя строка на телефоне, как в приложениях iOS и Android.
 * В разделах: логотип и аватар. Во вложенных страницах: кнопка «назад».
 * Когда крупный заголовок страницы уходит вверх при прокрутке, его текст появляется в строке.
 */
export function MobileTop({
  roots, appName, backLabel, user,
}: {
  roots: string[];
  appName: string;
  backLabel: string;
  user: { name: string; initials: string };
}) {
  const path = usePathname();
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [shown, setShown] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  const isRoot = roots.includes(path);
  // Ближайший раздел, если открыли страницу по ссылке и истории внутри приложения нет.
  const section = "/" + (path.split("/")[1] ?? "");
  const fallback = roots.includes(section) && section !== path ? section : "/";

  useEffect(() => {
    inAppSteps += 1;
  }, [path]);

  useEffect(() => {
    setShown(false);
    let io: IntersectionObserver | null = null;
    // Заголовок появляется после отрисовки страницы, поэтому ищем его в следующем кадре.
    const raf = requestAnimationFrame(() => {
      const h1 = document.querySelector("main h1");
      setTitle(h1?.textContent?.trim() ?? "");
      if (!h1) return;
      io = new IntersectionObserver(([e]) => setShown(!e.isIntersecting && e.boundingClientRect.top < 60), {
        rootMargin: "-56px 0px 0px 0px",
      });
      io.observe(h1);
    });
    const onScroll = () => setScrolled(window.scrollY > 4);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      cancelAnimationFrame(raf);
      io?.disconnect();
      window.removeEventListener("scroll", onScroll);
    };
  }, [path]);

  const goBack = (e: React.MouseEvent) => {
    if (inAppSteps > 0 && window.history.length > 1) {
      e.preventDefault();
      router.back();
    }
  };

  return (
    <header className={`mtop ${scrolled ? "scrolled" : ""} ${shown ? "titled" : ""}`}>
      {isRoot ? (
        <Link href="/" className="mtop-brand">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo.svg" alt="AVC Group" />
          <span>{appName}</span>
        </Link>
      ) : (
        <Link href={fallback} className="mtop-back" onClick={goBack} aria-label={backLabel}>
          <ChevronLeft size={26} strokeWidth={2.2} aria-hidden />
        </Link>
      )}
      <div className="mtop-title" aria-hidden={!shown}>{title}</div>
      <Link href="/profile" className="avatar" aria-label={user.name}>{user.initials}</Link>
    </header>
  );
}
