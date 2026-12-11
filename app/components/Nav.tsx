"use client";

import Link, { useLinkStatus } from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { MobileTop } from "@/components/MobileTop";
import { MobileEnhance } from "@/components/MobileEnhance";
import {
  BarChart3, BookOpen, CalendarDays, ChevronRight, Ellipsis, FileCheck2, Flame, GraduationCap, HardHat, LayoutDashboard, Library, MessageSquareText, Plus, TriangleAlert, User, Users, X,
} from "lucide-react";

const ICONS = {
  home: LayoutDashboard,
  items: TriangleAlert,
  calendar: CalendarDays,
  reports: BarChart3,
  workers: Users,
  briefings: GraduationCap,
  ppe: HardHat,
  hot: Flame,
  permits: FileCheck2,
  lists: BookOpen,
  feedback: MessageSquareText,
  docs: Library,
  profile: User,
} as const;

export interface NavItem {
  href: string;
  label: string;
  icon: keyof typeof ICONS;
}

/** Значок раздела; пока страница загружается после нажатия, вместо него крутится индикатор. */
function Glyph({ icon }: { icon: keyof typeof ICONS }) {
  const { pending } = useLinkStatus();
  const I = ICONS[icon];
  return pending ? <span className="spin" aria-hidden /> : <I size={20} strokeWidth={1.9} aria-hidden />;
}

function isActive(path: string, href: string): boolean {
  if (href === "/") return path === "/";
  if (path === "/items/new") return false;
  return path === href || path.startsWith(href + "/");
}

/**
 * Навигация: на компьютере боковая панель с логотипом и карточкой пользователя,
 * на телефоне верхняя строка и плавающая нижняя панель с кнопкой «Сообщить» по центру.
 */
export function Nav({
  items, appName, newLabel, moreLabel, closeLabel, menuLabel, backLabel, user, mine, mineLabel, actionsLabel,
}: {
  mine: number;
  mineLabel: string;
  actionsLabel: string;
  items: NavItem[];
  appName: string;
  newLabel: string;
  moreLabel: string;
  closeLabel: string;
  menuLabel: string;
  backLabel: string;
  user: { name: string; org: string; initials: string };
}) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [path]);
  // Панель «Ещё» закрывается и смахиванием вниз, как в приложениях.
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
    if (dy > 80) setOpen(false);
  };

  const row = (it: NavItem, cls: string) => (
    <Link key={it.href} href={it.href} className={`${cls} ${isActive(path, it.href) ? "on" : ""}`} aria-current={isActive(path, it.href) ? "page" : undefined}>
      <Glyph icon={it.icon} />
      <span>{it.label}</span>
    </Link>
  );

  // Телефон (концепт): в панели только значки «Сводка», «Нарушения», центральная кнопка, «Календарь» и «Ещё».
  // Профиль открывается аватаром вверху, поэтому в «Ещё» его нет.
  const direct = items.filter((i) => i.icon === "home" || i.icon === "items" || i.icon === "calendar");
  const rest = items.filter((i) => !direct.includes(i) && i.icon !== "profile");
  const left = direct.slice(0, 2);
  const right = direct.slice(2);
  const tab = (it: NavItem) => (
    <Link key={it.href} href={it.href} className={`tab ${isActive(path, it.href) ? "on" : ""}`} aria-current={isActive(path, it.href) ? "page" : undefined} title={it.label}>
      <Glyph icon={it.icon} />
      <span className="sr-only">{it.label}</span>
    </Link>
  );
  const tile = (it: NavItem) => {
    const I = ICONS[it.icon];
    return (
      <Link key={it.href} href={it.href} className={`more-tile ${isActive(path, it.href) ? "on" : ""}`} aria-current={isActive(path, it.href) ? "page" : undefined}>
        <span className="more-ico" aria-hidden><I size={24} strokeWidth={1.9} /></span>
        <span className="more-label">{it.label}</span>
      </Link>
    );
  };

  return (
    <>
      <aside className="side">
        <Link href="/" className="side-logo">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo.svg" alt="AVC Group" />
          <span>{appName}</span>
        </Link>
        <Link href="/items/new" className="btn side-new">
          <Plus size={18} strokeWidth={2.4} aria-hidden />
          {newLabel}
        </Link>
        <nav className="side-nav">
          <div className="side-cap">{menuLabel}</div>{items.filter((i) => i.icon !== "profile").map((it) => row(it, "side-link"))}</nav>
        <Link href="/profile" className={`side-user ${isActive(path, "/profile") ? "on" : ""}`}>
          <span className="avatar" aria-hidden>{user.initials}</span>
          <span className="who">
            <b>{user.name}</b>
            <small>{user.org}</small>
          </span>
          <ChevronRight size={16} aria-hidden />
        </Link>
      </aside>

      <MobileTop
        roots={items.map((i) => i.href)}
        appName={appName}
        backLabel={backLabel}
        user={{ name: user.name, initials: user.initials }}
        mine={mine}
        labels={{ mine: mineLabel, more: actionsLabel, close: closeLabel }}
      />
      <MobileEnhance />

      <nav className="tabbar">
        {left.map(tab)}
        {/* Место центральной кнопки. Если у страницы есть своё главное действие, оно встаёт сюда же, а эта кнопка прячется. */}
        <Link href="/items/new" className="fab" aria-label={newLabel} title={newLabel}>
          <Plus size={26} strokeWidth={2.4} aria-hidden />
        </Link>
        {right.map(tab)}
        {rest.length > 0 && (
          <button type="button" className={`tab ${rest.some((r) => isActive(path, r.href)) ? "on" : ""}`} aria-expanded={open} aria-label={moreLabel} title={moreLabel} onClick={() => setOpen(true)}>
            <Ellipsis size={22} strokeWidth={1.9} aria-hidden />
          </button>
        )}
      </nav>

      {open && (
        <div className="sheet-wrap" onClick={() => setOpen(false)}>
          <div
            ref={sheetRef}
            className="sheet"
            onTouchStart={onTouchStart}
            onTouchMove={onTouchMove}
            onTouchEnd={onTouchEnd}
            role="dialog"
            aria-label={moreLabel}
            onClick={(e) => {
              e.stopPropagation();
              // Нажатие на раздел сразу закрывает панель, не дожидаясь загрузки страницы.
              if ((e.target as Element).closest("a")) setOpen(false);
            }}
          >
            <div className="sheet-head">
              <b>{moreLabel}</b>
              <button type="button" className="icon-btn" aria-label={closeLabel} onClick={() => setOpen(false)}>
                <X size={20} aria-hidden />
              </button>
            </div>
            <div className="more-grid">{rest.map(tile)}</div>
          </div>
        </div>
      )}
    </>
  );
}
