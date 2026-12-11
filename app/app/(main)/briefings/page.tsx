import { Empty, PageHeader } from "@/components/ui";
import { GraduationCap, Plus } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { listBriefings, repeatSchedule } from "@/lib/data";
import { fmtDate, t, tk } from "@/lib/i18n";
import { BRIEFING_TYPES } from "@/lib/rules";

export default async function BriefingsPage({ searchParams }: { searchParams: Promise<{ type?: string }> }) {
  const u = await requireUser();
  if (u.role === "STAFF") notFound();
  const L = u.lang;
  const type = (await searchParams).type ?? "";
  const all = await listBriefings(u);
  const list = type ? all.filter((b) => b.type === type) : all;
  const schedule = await repeatSchedule(all);
  return (
    <>
      <PageHeader title={t(L, "navBriefings")} sub={t(L, "brSub")}>
        <Link href="/briefings/new" className="btn small"><Plus size={16} strokeWidth={2.4} aria-hidden />{t(L, "brNew")}</Link>
      </PageHeader>

      {schedule.length > 0 && (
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
      )}

      <div className="tabs">
        <Link href="/briefings" className={type === "" ? "on" : ""}>{t(L, "all")}<span className="count">{all.length}</span></Link>
        {BRIEFING_TYPES.map((bt) => (
          <Link key={bt} href={`/briefings?type=${bt}`} className={type === bt ? "on" : ""}>
            {tk(L, "bt", bt)}<span className="count">{all.filter((b) => b.type === bt).length}</span>
          </Link>
        ))}
      </div>

      <section className="card">
        <h2>{t(L, "brJournal")}</h2>
        {list.length === 0 ? (
          <Empty icon={GraduationCap} title={t(L, "brNone")} text={t(L, "brNoneText")} href="/briefings/new" action={t(L, "brNew")} />
        ) : (
          <ul className="list">
            {list.map((b) => (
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
      </section>
    </>
  );
}
