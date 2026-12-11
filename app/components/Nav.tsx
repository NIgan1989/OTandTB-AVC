"use client";

import Link, { useLinkStatus } from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import {
  BookOpen, ChevronRight, Ellipsis, FileCheck2, Flame, GraduationCap, HardHat, LayoutDashboard, Library, Plus, TriangleAlert, User, Users, X,
} from "lucide-react";

const ICONS = {
  home: LayoutDashboard,
  items: TriangleAlert,
  workers: Users,
  briefings: GraduationCap,
  ppe: HardHat,
  hot: Flame,
  permits: FileCheck2,
  lists: BookOpen,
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
  items, appName, newLabel, moreLabel, closeLabel, menuLabel, user,
}: {
  items: NavItem[];
  appName: string;
  newLabel: string;
  moreLabel: string;
  closeLabel: string;
  menuLabel: string;
  user: { name: string; org: string; initials: string };
}) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [path]);

  const row = (it: NavItem, cls: string) => (
    <Link key={it.href} href={it.href} className={`${cls} ${isActive(path, it.href) ? "on" : ""}`} aria-current={isActive(path, it.href) ? "page" : undefined}>
      <Glyph icon={it.icon} />
      <span>{it.label}</span>
    </Link>
  );

  // На телефоне помещается четыре раздела и центральная кнопка; остальное уходит в «Ещё».
  const direct = items.length <= 4 ? items : items.slice(0, 3);
  const rest = items.length <= 4 ? [] : items.slice(3);
  const left = direct.slice(0, 2);
  const right = direct.slice(2);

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

      <header className="mtop">
        <Link href="/" className="mtop-brand">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo.svg" alt="AVC Group" />
          <span>{appName}</span>
        </Link>
        <Link href="/profile" className="avatar" aria-label={user.name}>{user.initials}</Link>
      </header>

      <nav className="tabbar">
        {left.map((it) => row(it, "tab"))}
        <Link href="/items/new" className="fab" aria-label={newLabel}>
          <Plus size={26} strokeWidth={2.4} aria-hidden />
        </Link>
        {right.map((it) => row(it, "tab"))}
        {rest.length > 0 && (
          <button type="button" className={`tab ${rest.some((r) => isActive(path, r.href)) ? "on" : ""}`} aria-expanded={open} onClick={() => setOpen(true)}>
            <Ellipsis size={20} strokeWidth={1.9} aria-hidden />
            <span>{moreLabel}</span>
          </button>
        )}
      </nav>

      {open && (
        <div className="sheet-wrap" onClick={() => setOpen(false)}>
          <div
            className="sheet"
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
            {rest.map((it) => row(it, "sheet-link"))}
          </div>
        </div>
      )}
    </>
  );
}
