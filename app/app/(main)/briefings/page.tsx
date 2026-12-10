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
      <div className="row between" style={{ marginBottom: 12 }}>
        <h1 style={{ margin: 0 }}>{t(L, "navBriefings")}</h1>
        <Link href="/briefings/new" className="btn small">+ {t(L, "brNew")}</Link>
      </div>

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

      <div className="pills" style={{ marginBottom: 14 }}>
        <Link href="/briefings" className={`pill ${type === "" ? "on" : ""}`}>{t(L, "all")}</Link>
        {BRIEFING_TYPES.map((bt) => (
          <Link key={bt} href={`/briefings?type=${bt}`} className={`pill ${type === bt ? "on" : ""}`}>{tk(L, "bt", bt)}</Link>
        ))}
      </div>

      <section className="card">
        <h2>{t(L, "brJournal")}</h2>
        {list.length === 0 ? (
          <p className="muted">{t(L, "empty")}</p>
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
