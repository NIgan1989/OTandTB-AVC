import { Empty, PageHeader, Pager, pagerLabels, SubTabs } from "@/components/ui";
import { FilterSelect } from "@/components/FilterSelect";
import { pageOf, urlWith } from "@/lib/paging";
import { CalendarClock, GraduationCap, ListChecks, Plus } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { listBriefings, repeatSchedule } from "@/lib/data";
import { fmtDate, t, tk } from "@/lib/i18n";
import { BRIEFING_TYPES } from "@/lib/rules";

export default async function BriefingsPage({ searchParams }: { searchParams: Promise<{ type?: string; tab?: string; p?: string }> }) {
  const u = await requireUser();
  if (u.role === "STAFF") notFound();
  const L = u.lang;
  const sp = await searchParams;
  const type = sp.type ?? "";
  const tab = sp.tab === "repeat" ? "repeat" : "journal";
  const all = await listBriefings(u);
  const list = type ? all.filter((b) => b.type === type) : all;
  const schedule = await repeatSchedule(all);
  const late = schedule.filter((s) => s.overdue).length;
  const { page, pages, from, to } = pageOf(sp.p, list.length);
  return (
    <>
      <PageHeader title={t(L, "navBriefings")} hint={t(L, "brSub")}>
        <Link href="/briefings/new" className="btn small"><Plus size={16} strokeWidth={2.4} aria-hidden />{t(L, "brNew")}</Link>
      </PageHeader>

      <SubTabs active={tab} label={t(L, "navBriefings")} tabs={[
        { key: "journal", href: "/briefings", label: t(L, "brJournal"), count: all.length, icon: ListChecks },
        { key: "repeat", href: "/briefings?tab=repeat", label: t(L, "brRepeat"), count: late, warn: true, icon: CalendarClock },
      ]} />

      {tab === "repeat" && (schedule.length === 0 ? (
        <section className="card"><Empty icon={GraduationCap} title={t(L, "brNone")} text={t(L, "brNoneText")} href="/briefings/new" action={t(L, "brNew")} compact /></section>
      ) : (
        <section className={`card ${schedule.some((s) => s.overdue) ? "alert" : ""}`}>
          <h2>{t(L, "brRepeat")}</h2>
          <div className="scroll">
            <table>
              <thead><tr><th>{t(L, "org")}</th><th>{t(L, "brLast")}</th><th>{t(L, "brNext")}</th></tr></thead>
              <tbody>
                {schedule.map((s) => (
                  <tr key={s.orgName}>
                    <td>{s.orgName}</td>
                    <td>{fmtDate(s.last)}</td>
                    <td>
                      {fmtDate(s.due)}{" "}
                      {s.overdue && <span className="pill red">{t(L, "overdue")}</span>}
                      {s.soon && <span className="pill orange">{t(L, "brSoon")}</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ))}

      {tab === "journal" && (<>
      <div className="toolbar">
        <FilterSelect
          label={t(L, "brType")}
          value={type}
          options={[
            { value: "", href: "/briefings", label: `${t(L, "all")} (${all.length})` },
            ...BRIEFING_TYPES.map((bt) => ({ value: bt, href: `/briefings?type=${bt}`, label: `${tk(L, "bt", bt)} (${all.filter((b) => b.type === bt).length})` })),
          ]}
        />
      </div>

      <section className="card">
        <h2>{t(L, "brJournal")}</h2>
        {list.length === 0 ? (
          <Empty icon={GraduationCap} title={t(L, "brNone")} text={t(L, "brNoneText")} href="/briefings/new" action={t(L, "brNew")} />
        ) : (
          <ul className="list">
            {list.slice(from, to).map((b) => (
              <li key={b.id}>
                <Link href={`/briefings/${b.id}`} className="item">
                  <div className="row between">
                    <span className="title">{tk(L, "bt", b.type)} · {fmtDate(b.heldOn)}</span>
                    <span className={`pill ${b.status === "CLOSED" ? "green" : "orange"}`}>{t(L, b.status === "CLOSED" ? "brClosed" : "brOpen")}</span>
                  </div>
                  <div>{b.topic.length > 120 ? b.topic.slice(0, 120) + "…" : b.topic}</div>
                  <div className="meta">{b.orgName} · {t(L, "brAttendees").toLowerCase()}: {b.attendees} · {b.conductorName}</div>
                </Link>
              </li>
            ))}
          </ul>
        )}
        <Pager page={page} pages={pages} total={list.length} labels={pagerLabels(L)}
          href={(n) => urlWith("/briefings", { type, p: n })} />
      </section>
      </>)}
    </>
  );
}
