"use client";

import Link, { useLinkStatus } from "next/link";
import { ThemeToggle } from "./ThemeToggle";
import { usePathname } from "next/navigation";
import { MobileTop } from "@/components/MobileTop";
import { MobileEnhance } from "@/components/MobileEnhance";
import { ChevronRight, Plus } from "lucide-react";
import { ICONS } from "@/components/navIcons";

export interface NavItem {
  href: string;
  label: string;
  icon: keyof typeof ICONS;
  /** Непрочитанное в разделе: число справа в боковой панели и на плитке меню «⋯». */
  count?: number;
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
 * на телефоне верхняя строка с «⋯» и нижняя панель с кнопкой «Сообщить» по центру и профилем справа.
 */
export function Nav({
  items, appName, newLabel, moreLabel, themeLabels, closeLabel, menuLabel, backLabel, user, mine, actionsLabel,
}: {
  /** Сколько дел ждут действия пользователя: число на значке «Задачи». */
  mine: number;
  actionsLabel: string;
  items: NavItem[];
  appName: string;
  newLabel: string;
  moreLabel: string;
  themeLabels: { dark: string; light: string };
  closeLabel: string;
  menuLabel: string;
  backLabel: string;
  user: { name: string; org: string; initials: string };
}) {
  const path = usePathname();

  const row = (it: NavItem, cls: string) => (
    <Link key={it.href} href={it.href} className={`${cls} ${isActive(path, it.href) ? "on" : ""}`} aria-current={isActive(path, it.href) ? "page" : undefined}>
      <Glyph icon={it.icon} />
      <span>{it.label}</span>
      {it.icon === "home" && mine > 0 && <span className="count on">{mine}</span>}
      {it.icon !== "home" && (it.count ?? 0) > 0 && <span className="count on">{it.count}</span>}
    </Link>
  );

  // Телефон: в панели значки «Задачи», «Нарушения», центральная кнопка, «Календарь» и «Профиль».
  // Остальные разделы открываются кнопкой «⋯» в верхней строке.
  const direct = items.filter((i) => i.icon === "home" || i.icon === "items" || i.icon === "calendar" || i.icon === "profile");
  // Если основных разделов нет (пожарная служба), в панель встают первые открытые разделы.
  for (const it of items) {
    if (direct.length >= 4) break;
    if (!direct.includes(it)) direct.splice(Math.max(direct.length - 1, 0), 0, it);
  }
  const rest = items.filter((i) => !direct.includes(i));
  const left = direct.slice(0, 2);
  const right = direct.slice(2);
  const tab = (it: NavItem) => (
    <Link key={it.href} href={it.href} className={`tab ${isActive(path, it.href) ? "on" : ""}`} aria-current={isActive(path, it.href) ? "page" : undefined} title={it.label}>
      {it.icon === "profile" ? <span className="avatar tab-av" aria-hidden>{user.initials}</span> : <Glyph icon={it.icon} />}
      <span className="sr-only">{it.label}{it.icon === "home" && mine > 0 ? `: ${mine}` : ""}</span>
      {it.icon === "home" && mine > 0 && <span className="tab-badge" aria-hidden>{mine > 99 ? "99+" : mine}</span>}
    </Link>
  );

  return (
    <>
      <aside className="side">
        <Link href="/" className="side-logo">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo.svg" alt="AVC Group" />
          <span>{appName}</span>
        </Link>
        {/* Без доступа к нарушениям (пожарная служба) кнопки «Сообщить» нет */}
        {newLabel && (
          <Link href="/items/new" className="btn side-new">
            <Plus size={18} strokeWidth={2.4} aria-hidden />
            {newLabel}
          </Link>
        )}
        <nav className="side-nav">
          <div className="side-cap">{menuLabel}</div>{items.filter((i) => i.icon !== "profile").map((it) => row(it, "side-link"))}</nav>
        <ThemeToggle className="side-link side-theme" darkLabel={themeLabels.dark} lightLabel={themeLabels.light} />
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
        sections={rest}
        labels={{ more: moreLabel, actions: actionsLabel, close: closeLabel, dark: themeLabels.dark, light: themeLabels.light }}
      />
      <MobileEnhance />

      <nav className="tabbar">
        {left.map(tab)}
        {/* Место центральной кнопки. Если у страницы есть своё главное действие, оно встаёт сюда же, а эта кнопка прячется. */}
        {newLabel ? (
          <Link href="/items/new" className="fab" aria-label={newLabel} title={newLabel}>
            <Plus size={26} strokeWidth={2.4} aria-hidden />
          </Link>
        ) : (
          <span className="fab" aria-hidden style={{ visibility: "hidden" }} />
        )}
        {right.map(tab)}
      </nav>

    </>
  );
}
