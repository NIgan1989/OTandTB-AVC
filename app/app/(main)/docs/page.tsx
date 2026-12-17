import Link from "next/link";
import { BookMarked, CalendarClock, Landmark, Plus, SearchX, Settings2 } from "lucide-react";
import { docKind, sectionName } from "@/components/Docs";
import { Empty, PageHeader, Pager, pagerLabels } from "@/components/ui";
import { pageOf, urlWith } from "@/lib/paging";
import { requireUser } from "@/lib/auth";
import { listDocs, listDocSections, type Doc } from "@/lib/data";
import { todayKz } from "@/lib/db";
import { fmtDate, t } from "@/lib/i18n";
import { canManageDocs, isReviewDue } from "@/lib/rules";

// База инструкций заказчика: разделы вкладками, поиск по номеру, названию и ключевым словам, архив отдельно.
export default async function DocsPage({ searchParams }: { searchParams: Promise<{ s?: string; q?: string; p?: string; added?: string }> }) {
  const u = await requireUser();
  const L = u.lang;
  const sp = await searchParams;
  const sections = await listDocSections();
  const all = await listDocs();
  const today = todayKz();
  const manage = canManageDocs(u);
  const s = sp.s ?? "";
  const query = (sp.q ?? "").trim();
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const matches = (d: Doc) => {
    const hay = `${d.code} ${d.title} ${d.summary} ${d.issuer} ${d.edition} ${d.body}`.toLowerCase();
    return words.every((w) => hay.includes(w));
  };
  const inTab = (v: string) => (d: Doc) => (v === "archive" ? d.archived : !d.archived && (v === "" || String(d.sectionId) === v));
  const docs = all.filter(inTab(s)).filter(matches);
  const { page, pages, from, to } = pageOf(sp.p, docs.length);
  const href = (v: string) => {
    const p = new URLSearchParams();
    if (v) p.set("s", v);
    if (query) p.set("q", query);
    const qs = p.toString();
    return qs ? `/docs?${qs}` : "/docs";
  };
  const tabs: [string, string][] = [
    ["", t(L, "docAllSections")],
    ...sections.map((x): [string, string] => [String(x.id), sectionName(x, L)]),
    ["archive", t(L, "docArchive")],
  ];
  const active = all.filter((d) => !d.archived);
  return (
    <>
      <PageHeader title={t(L, "navDocs")} hint={t(L, "docsSub")}>
        {manage && (
          <>
            <Link href="/lists?tab=docs" className="btn ghost small"><Settings2 size={16} aria-hidden />{t(L, "docSections")}</Link>
            <Link href={s && s !== "archive" ? `/docs/new?s=${s}` : "/docs/new"} className="btn small">
              <Plus size={16} strokeWidth={2.4} aria-hidden />{t(L, "docAdd")}
            </Link>
          </>
        )}
      </PageHeader>
      {Number(sp.added) > 1 && manage && (
        <p className="msg ok" role="status">{t(L, "docAddedMany").replace("{n}", String(Number(sp.added)))}</p>
      )}

      <div className="tabs" role="tablist">
        {tabs.map(([v, label]) => (
          <Link key={v || "all"} href={href(v)} className={s === v ? "on" : ""} aria-current={s === v ? "page" : undefined}>
            {label}
            <span className="count">{all.filter(inTab(v)).filter(matches).length}</span>
          </Link>
        ))}
      </div>

      <div className="toolbar">
        <form method="get" className="search" role="search">
          {s && <input type="hidden" name="s" value={s} />}
          <input type="search" enterKeyHint="search" name="q" defaultValue={query} placeholder={t(L, "docSearch")} aria-label={t(L, "docSearch")} />
          <button className="btn ghost small">{t(L, "docFind")}</button>
        </form>
      </div>

      <section className="card flush">
        {docs.length === 0 ? (
          active.length === 0 && !query && s !== "archive" ? (
            <Empty
              icon={BookMarked}
              title={t(L, "docNone")}
              text={manage ? t(L, "docNoneText") : t(L, "docNoneReader")}
              href={manage ? "/docs/new" : undefined}
              action={manage ? t(L, "docAdd") : undefined}
            />
          ) : (
            <Empty icon={SearchX} title={t(L, "docNoneFilter")} href="/docs" action={t(L, "resetFilter")} />
          )
        ) : (
          <ul className="list">
            {docs.slice(from, to).map((d) => {
              const k = docKind(d);
              const due = isReviewDue(d, today);
              return (
                <li key={d.id}>
                  <Link href={`/docs/${d.id}`} className="item">
                    <div className="vrow">
                      <span className={`vrow-ico ${d.archived ? "" : k.tone}`} aria-hidden><k.Icon size={19} strokeWidth={2} /></span>
                      <div>
                        <div className="vrow-top">
                          <span className="title">
                            {d.code && <span className="doc-code">{d.code}</span>}{d.code && " · "}{d.title}
                          </span>
                          <span className="row">
                            {d.archived && <span className="pill">{t(L, "docArchived")}</span>}
                            {due && <span className="pill orange">{t(L, "docReviewDue")}</span>}
                            {k.label && <span className="ftype">{k.label}</span>}
                          </span>
                        </div>
                        {d.summary && <p className="desc">{d.summary}</p>}
                        <div className="meta">
                          {!s && <span><BookMarked size={14} aria-hidden />{L === "kk" && d.sectionKk ? d.sectionKk : d.sectionRu}</span>}
                          {d.issuer && <span><Landmark size={14} aria-hidden />{d.issuer}</span>}
                          {(d.edition || d.effectiveOn) && (
                            <span>
                              <CalendarClock size={14} aria-hidden />
                              {[d.edition, d.effectiveOn && `${t(L, "docEffective").toLowerCase()} ${fmtDate(d.effectiveOn)}`].filter(Boolean).join(", ")}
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
        )}
        <Pager page={page} pages={pages} total={docs.length} labels={pagerLabels(L)} href={(n) => urlWith("/docs", { s, q: query, p: n })} />
      </section>
    </>
  );
}
