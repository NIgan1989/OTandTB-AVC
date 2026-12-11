import Link from "next/link";
import { Building2, CalendarClock, CheckCircle2, CircleDot, Clock, MapPin, ShieldAlert, TriangleAlert } from "lucide-react";
import { Empty } from "@/components/ui";
import type { Item } from "@/lib/data";
import { fmtDate, t, tk, type Lang } from "@/lib/i18n";
import type { Status } from "@/lib/rules";

const COLOR: Record<Status, string> = {
  REPORTED: "blue",
  REJECTED: "",
  ISSUED: "orange",
  IN_WORK: "orange",
  ON_REVIEW: "blue",
  RETURNED: "red",
  CLOSED: "green",
};

export function StatusPill({ item, lang }: { item: Item; lang: Lang }) {
  return (
    <>
      <span className={`pill ${COLOR[item.status]}`}>{tk(lang, "st", item.status)}</span>
      {item.overdue && <span className="pill red">{t(lang, "overdue")}</span>}
    </>
  );
}

export function dueText(item: Item, lang: Lang): string {
  if (!item.due) return "";
  return item.immediate ? t(lang, "immediately") : fmtDate(item.due);
}

const ICON: Record<Status, typeof Clock> = {
  REPORTED: CircleDot,
  REJECTED: CircleDot,
  ISSUED: ShieldAlert,
  IN_WORK: Clock,
  ON_REVIEW: CircleDot,
  RETURNED: TriangleAlert,
  CLOSED: CheckCircle2,
};

export function ItemList({
  items, lang, emptyTitle, emptyText,
}: {
  items: Item[];
  lang: Lang;
  emptyTitle?: string;
  emptyText?: string;
}) {
  if (items.length === 0) {
    return <Empty icon={CheckCircle2} title={emptyTitle ?? t(lang, "empty")} text={emptyText} compact />;
  }
  return (
    <ul className="list">
      {items.map((it) => {
        const I = ICON[it.status];
        const tone = it.overdue ? "red" : COLOR[it.status];
        return (
          <li key={it.id}>
            <Link href={`/items/${it.id}`} className="item">
              <div className="vrow">
                <span className={`vrow-ico ${tone}`} aria-hidden><I size={19} strokeWidth={2} /></span>
                <div>
                  <div className="vrow-top">
                    <span className="title">
                      {it.number ?? `№ ${it.id}`} · {lang === "kk" && it.categoryKk ? it.categoryKk : it.categoryRu}
                    </span>
                    <span className="row"><StatusPill item={it} lang={lang} /></span>
                  </div>
                  <p className="desc">{it.description}</p>
                  <div className="meta">
                    <span><Building2 size={14} aria-hidden />{it.targetOrgName}</span>
                    {it.place && <span><MapPin size={14} aria-hidden />{it.place}</span>}
                    {it.due && (
                      <span className={it.overdue ? "bad" : ""}>
                        <CalendarClock size={14} aria-hidden />{t(lang, "due")}: {dueText(it, lang)}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
