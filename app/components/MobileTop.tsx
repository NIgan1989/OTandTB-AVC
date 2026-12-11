"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Bell, ChevronLeft, EllipsisVertical, X } from "lucide-react";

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
 * В разделах: логотип и аватар. Во вложенных страницах: кнопка «назад».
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
  roots, appName, backLabel, user, mine, labels,
}: {
  roots: string[];
  appName: string;
  backLabel: string;
  user: { name: string; initials: string };
  /** Сколько дел ждут действия пользователя: число на колокольчике. */
  mine: number;
  labels: { mine: string; more: string; close: string };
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
        {actions.length > 0 && (
          <button type="button" className="mtop-ib" aria-label={labels.more} title={labels.more} aria-expanded={menu} onClick={() => setMenu(true)}>
            <EllipsisVertical size={22} aria-hidden />
          </button>
        )}
        {isRoot && (
          <>
            <Link href="/items?f=mine" className="mtop-ib" aria-label={`${labels.mine}: ${mine}`} title={labels.mine}>
              <Bell size={21} aria-hidden />
              {mine > 0 && <span className="mtop-badge" aria-hidden>{mine > 99 ? "99+" : mine}</span>}
            </Link>
            <Link href="/profile" className="avatar" aria-label={user.name}>{user.initials}</Link>
          </>
        )}
      </div>
      {menu && createPortal(
        <div className="sheet-wrap" onClick={() => setMenu(false)}>
          <div className="sheet" role="dialog" aria-label={labels.more} onClick={(e) => e.stopPropagation()}>
            <div className="sheet-head">
              <b>{labels.more}</b>
              <button type="button" className="icon-btn" aria-label={labels.close} onClick={() => setMenu(false)}>
                <X size={20} aria-hidden />
              </button>
            </div>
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
        </div>,
        document.body,
      )}
    </header>
  );
}
