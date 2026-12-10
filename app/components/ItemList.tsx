import Link from "next/link";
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

export function ItemList({ items, lang }: { items: Item[]; lang: Lang }) {
  if (items.length === 0) return <p className="muted">{t(lang, "empty")}</p>;
  return (
    <ul className="list">
      {items.map((it) => (
        <li key={it.id}>
          <Link href={`/items/${it.id}`} className="item">
            <div className="row between">
              <span className="title">{it.number ?? `№ ${it.id}`}</span>
              <span className="row">
                <StatusPill item={it} lang={lang} />
              </span>
            </div>
            <div>{it.description.length > 140 ? it.description.slice(0, 140) + "…" : it.description}</div>
            <div className="meta">
              {it.targetOrgName} · {lang === "kk" && it.categoryKk ? it.categoryKk : it.categoryRu} · {it.place}
              {it.due ? ` · ${t(lang, "due").toLowerCase()}: ${dueText(it, lang)}` : ""}
            </div>
          </Link>
        </li>
      ))}
    </ul>
  );
}
