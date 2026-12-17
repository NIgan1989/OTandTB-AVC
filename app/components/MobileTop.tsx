"use client";

import Link from "next/link";
import { ThemeToggle } from "./ThemeToggle";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronLeft, Ellipsis, X } from "lucide-react";
import type { NavItem } from "@/components/Nav";
import { ICONS } from "@/components/navIcons";

// Номер текущей записи истории внутри приложения. Хранится в самой записи истории,
// поэтому переход назад возвращает прежний номер. Ноль: дальше назад только чужая страница.
let lastIdx = -1;
function historyIndex(): number {
  const st = window.history.state ?? {};
  if (typeof st.otIdx === "number") {
    lastIdx = st.otIdx;
    return st.otIdx;
  }
  lastIdx += 1;
  window.history.replaceState({ ...st, otIdx: lastIdx }, "");
  return lastIdx;
}

/**
 * Верхняя строка на телефоне, как в приложениях iOS и Android.
 * В разделах: логотип, во вложенных страницах: кнопка «назад». Справа одна кнопка «⋯»:
 * действия страницы и остальные разделы. Профиль и «Задачи» живут в нижней панели.
 * Когда крупный заголовок страницы уходит вверх при прокрутке, его текст появляется в строке.
 */
interface PageAction { el: HTMLElement; label: string; svg: string }

/**
 * Второстепенные действия страницы (ссылки-кнопки в шапке и всё, что помечено data-more)
 * на телефоне уходят в меню «⋯» верхней строки. Главное действие занимает центральную кнопку.
 */
function collectActions(): PageAction[] {
  const els = Array.from(document.querySelectorAll<HTMLElement>(
    "main .ph-actions > a, main .ph-actions > button, main .ph-actions > form, main [data-more]",
  ));
  const out: PageAction[] = [];
  for (const el of els) {
    if (el.hasAttribute("data-fab-src")) continue;
    const target = el.tagName === "FORM" ? el.querySelector<HTMLElement>("button, a") : el;
    const label = target?.textContent?.trim();
    if (!target || !label) continue;
    el.setAttribute("data-more-src", "");
    out.push({ el: target, label, svg: target.querySelector("svg")?.outerHTML ?? "" });
  }
  document.querySelectorAll<HTMLElement>("[data-more-src]").forEach((el) => {
    if (!els.includes(el) || el.hasAttribute("data-fab-src")) el.removeAttribute("data-more-src");
  });
  return out;
}

export function MobileTop({
  roots, appName, backLabel, sections, labels,
}: {
  roots: string[];
  appName: string;
  backLabel: string;
  /** Разделы, которых нет в нижней панели: плитками в меню «⋯». */
  sections: NavItem[];
  labels: { more: string; actions: string; close: string; dark: string; light: string };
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

  const [idx, setIdx] = useState(0);
  useEffect(() => {
    setIdx(historyIndex());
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

  // Меню «⋯»: пересобирается, когда меняется страница или её содержимое.
  const [actions, setActions] = useState<PageAction[]>([]);
  const [menu, setMenu] = useState(false);
  useEffect(() => {
    setMenu(false);
    const main = document.querySelector("main");
    if (!main) return;
    let raf = 0;
    const run = () => {
      cancelAnimationFrame(raf);
      // После выбора центральной кнопки, чтобы не взять её в меню.
      raf = requestAnimationFrame(() => requestAnimationFrame(() => setActions(collectActions())));
    };
    run();
    const mo = new MutationObserver(run);
    mo.observe(main, { childList: true, subtree: true });
    return () => {
      cancelAnimationFrame(raf);
      mo.disconnect();
    };
  }, [path]);

  // Меню закрывается и смахиванием вниз, как в приложениях.
  const sheetRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{ y: number; dy: number } | null>(null);
  const onTouchStart = (e: React.TouchEvent) => { drag.current = { y: e.touches[0].clientY, dy: 0 }; };
  const onTouchMove = (e: React.TouchEvent) => {
    if (!drag.current || !sheetRef.current) return;
    drag.current.dy = Math.max(0, e.touches[0].clientY - drag.current.y);
    sheetRef.current.style.transition = "none";
    sheetRef.current.style.transform = `translateY(${drag.current.dy}px)`;
  };
  const onTouchEnd = () => {
    const el = sheetRef.current;
    const dy = drag.current?.dy ?? 0;
    drag.current = null;
    if (!el) return;
    el.style.transition = "";
    el.style.transform = "";
    if (dy > 80) setMenu(false);
  };
  const isOn = (href: string) => path === href || path.startsWith(href + "/");

  const goBack = (e: React.MouseEvent) => {
    if (idx > 0) {
      e.preventDefault();
      router.back();
    }
  };

  return (
    <header className={`mtop ${isRoot ? "root" : ""} ${scrolled ? "scrolled" : ""} ${shown ? "titled" : ""}`}>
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
      <div className="mtop-end">
        {(actions.length > 0 || sections.length > 0) && (
          <button
            type="button"
            className={`mtop-ib ${sections.some((x) => isOn(x.href)) ? "on" : ""}`}
            aria-label={labels.more}
            title={labels.more}
            aria-expanded={menu}
            onClick={() => setMenu(true)}
          >
            <Ellipsis size={22} aria-hidden />
            {sections.some((x) => (x.count ?? 0) > 0) && <span className="mtop-dot" aria-hidden />}
          </button>
        )}
      </div>
      {menu && createPortal(
        <div className="sheet-wrap" onClick={() => setMenu(false)}>
          <div
            ref={sheetRef}
            className="sheet"
            role="dialog"
            aria-label={labels.more}
            onTouchStart={onTouchStart}
            onTouchMove={onTouchMove}
            onTouchEnd={onTouchEnd}
            onClick={(e) => {
              e.stopPropagation();
              // Нажатие на раздел сразу закрывает меню, не дожидаясь загрузки страницы.
              if ((e.target as Element).closest("a")) setMenu(false);
            }}
          >
            <div className="sheet-head">
              <b>{labels.more}</b>
              <button type="button" className="icon-btn" aria-label={labels.close} onClick={() => setMenu(false)}>
                <X size={20} aria-hidden />
              </button>
            </div>
            {actions.length > 0 && (
              <div className="sheet-actions" role="group" aria-label={labels.actions}>
                {actions.map((a, i) => (
                  <button
                    key={i}
                    type="button"
                    className="sheet-link"
                    onClick={() => {
                      setMenu(false);
                      a.el.click();
                    }}
                  >
                    <span className="sheet-ico" aria-hidden dangerouslySetInnerHTML={{ __html: a.svg }} />
                    <span>{a.label}</span>
                  </button>
                ))}
              </div>
            )}
            <ThemeToggle className="sheet-link sheet-theme" darkLabel={labels.dark} lightLabel={labels.light} />
            {sections.length > 0 && (
              <div className="more-grid">
                {sections.map((it) => {
                  const I = ICONS[it.icon];
                  return (
                    <Link key={it.href} href={it.href} className={`more-tile ${isOn(it.href) ? "on" : ""}`} aria-current={isOn(it.href) ? "page" : undefined}>
                      <span className="more-ico" aria-hidden>
                        <I size={24} strokeWidth={1.9} />
                        {(it.count ?? 0) > 0 && <span className="tab-badge">{it.count! > 99 ? "99+" : it.count}</span>}
                      </span>
                      <span className="more-label">{it.label}</span>
                    </Link>
                  );
                })}
              </div>
            )}
          </div>
        </div>,
        document.body,
      )}
    </header>
  );
}
