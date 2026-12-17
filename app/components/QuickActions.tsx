import Link from "next/link";
import type { LucideIcon } from "lucide-react";

export interface QuickAction {
  href: string;
  label: string;
  icon: LucideIcon;
  /** Главное действие карточки: залито фирменным цветом. */
  primary?: boolean;
}

/**
 * Кнопки действий под шапкой карточки (сотрудник, позиция склада, документ).
 * На телефоне это ряд круглых значков с подписью, как в «Контактах» iOS, на компьютере кнопки в строку.
 * Ряд стоит в теле страницы, а не в шапке, поэтому на телефоне кнопки не уходят в меню «⋯» и всегда видны.
 */
export function QuickActions({ items, label }: { items: QuickAction[]; label: string }) {
  return (
    <nav className="qa" aria-label={label}>
      {items.map(({ href, label: text, icon: Icon, primary }) => {
        const body = (
          <>
            <span className="qa-ico" aria-hidden><Icon size={20} strokeWidth={2} /></span>
            <span className="qa-label">{text}</span>
          </>
        );
        const cls = `qa-btn ${primary ? "primary" : ""}`;
        return href.startsWith("/") ? (
          <Link key={href + text} href={href} className={cls}>{body}</Link>
        ) : (
          <a key={href + text} href={href} className={cls}>{body}</a>
        );
      })}
    </nav>
  );
}

/** Инициалы для круглого значка: «Иванов Пётр Сергеевич» → «ИП». */
export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "") + (parts[1]?.[0] ?? "")).toUpperCase() || "?";
}
