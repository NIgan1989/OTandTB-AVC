import Link from "next/link";
import { Info, type LucideIcon } from "lucide-react";
import { t, type Lang } from "@/lib/i18n";
import { CountUp } from "./CountUp";

/**
 * Шапка страницы: короткий заголовок и кнопки действий справа.
 * sub: короткая строка по делу (организация, дата, вид наряда), видна всегда.
 * hint: пояснение «что это за раздел»; спрятано под значок ⓘ рядом с заголовком и раскрывается по нажатию,
 * чтобы длинный текст не занимал первый экран.
 */
export function PageHeader({
  title, sub, hint, children, className = "",
}: {
  title: React.ReactNode;
  sub?: React.ReactNode;
  hint?: string;
  children?: React.ReactNode;
  className?: string;
}) {
  return (
    <header className={`ph ${className}`}>
      <div className="ph-text">
        {hint ? (
          <details className="ph-hint">
            <summary>
              <h1>{title}</h1>
              <span className="ph-hint-btn" title={hint}><Info size={18} strokeWidth={2} aria-hidden /><span className="sr-only">ⓘ</span></span>
            </summary>
            <p className="ph-sub">{hint}</p>
          </details>
        ) : (
          <h1>{title}</h1>
        )}
        {sub && <p className="ph-sub">{sub}</p>}
      </div>
      {children && <div className="ph-actions">{children}</div>}
    </header>
  );
}

/** Пустое состояние: значок, короткий текст и, если нужно, кнопка следующего шага. */
export function Empty({
  icon: Icon, title, text, href, action, compact = false,
}: {
  icon: LucideIcon;
  title: string;
  text?: string;
  href?: string;
  action?: string;
  compact?: boolean;
}) {
  return (
    <div className={`empty ${compact ? "compact" : ""}`}>
      <span className="empty-ico" aria-hidden><Icon size={compact ? 20 : 24} strokeWidth={1.8} /></span>
      <div>
        <b>{title}</b>
        {text && <p>{text}</p>}
      </div>
      {href && action && <Link href={href} className="btn ghost small">{action}</Link>}
    </div>
  );
}

/** Плитка с показателем для сводки. */
export function Stat({
  icon: Icon, label, value, tone = "", href, note,
}: {
  icon: LucideIcon;
  label: string;
  value: number | string;
  tone?: "" | "red" | "orange" | "blue" | "green";
  href?: string;
  note?: string;
}) {
  const body = (
    <>
      <span className={`stat-ico ${tone}`} aria-hidden><Icon size={18} strokeWidth={2} /></span>
      <span className="stat-label">{label}</span>
      <span className="stat-value"><CountUp value={value} /></span>
      {note && <span className="stat-note">{note}</span>}
    </>
  );
  return href ? <Link href={href} className={`stat ${tone}`}>{body}</Link> : <div className={`stat ${tone}`}>{body}</div>;
}

/** Заголовок карточки с необязательным действием справа. */
export function CardHead({ title, children }: { title: React.ReactNode; children?: React.ReactNode }) {
  return (
    <div className="card-head">
      <h2>{title}</h2>
      {children}
    </div>
  );
}

/** Переключение страниц длинной таблицы: «назад», «стр. N из M», «вперёд». */
export function Pager({
  page, pages, href, total, labels,
}: {
  page: number;
  pages: number;
  href: (p: number) => string;
  total: number;
  labels: { prev: string; next: string; of: string; shown: string };
}) {
  if (pages <= 1) return null;
  return (
    <nav className="pager" aria-label={labels.shown}>
      <span className="muted small">{labels.shown}: {total}</span>
      <div className="row">
        {page > 1 ? (
          <Link href={href(page - 1)} className="btn ghost small" rel="prev">← {labels.prev}</Link>
        ) : (
          <span className="btn ghost small" aria-disabled>← {labels.prev}</span>
        )}
        <span className="pager-n">{page} {labels.of} {pages}</span>
        {page < pages ? (
          <Link href={href(page + 1)} className="btn ghost small" rel="next">{labels.next} →</Link>
        ) : (
          <span className="btn ghost small" aria-disabled>{labels.next} →</span>
        )}
      </div>
    </nav>
  );
}

export interface SubTab {
  key: string;
  href: string;
  label: string;
  count?: number;
  /** Подсветить счётчик красным, когда вкладка не открыта. */
  warn?: boolean;
  /** Значок: на телефоне вкладка показывается значком вместо подписи. */
  icon?: LucideIcon;
}

/** Содержимое вкладки: значок, подпись (на телефоне скрыта, если есть значок) и счётчик. */
export function TabBody({ icon: Icon, label, count, red }: { icon?: LucideIcon; label: string; count?: number; red?: boolean }) {
  return (
    <>
      {Icon && <Icon className="tab-ico" size={18} strokeWidth={2} aria-hidden />}
      <span className="tab-label">{label}</span>
      {count !== undefined && <span className={`count ${red ? "red" : ""}`}>{count}</span>}
    </>
  );
}

/** Подстраницы раздела вкладками: одна строка, на телефоне прокручивается вбок. */
export function SubTabs({ tabs, active, label }: { tabs: SubTab[]; active: string; label?: string }) {
  return (
    <nav className={`tabs ${tabs.every((x) => x.icon) ? "ico" : ""}`} aria-label={label}>
      {tabs.map((x) => (
        <Link key={x.key} href={x.href} className={active === x.key ? "on" : ""} aria-current={active === x.key ? "page" : undefined} title={x.label}>
          <TabBody icon={x.icon} label={x.label} count={x.count} red={Boolean(x.warn && x.count && active !== x.key)} />
        </Link>
      ))}
    </nav>
  );
}

/** Подписи для Pager на языке пользователя. */
export const pagerLabels = (L: Lang) => ({ prev: t(L, "pgPrev"), next: t(L, "pgNext"), of: t(L, "pgOf"), shown: t(L, "pgTotal") });
