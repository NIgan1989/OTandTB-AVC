import Link from "next/link";
import { notFound } from "next/navigation";
import { BookOpenCheck, Building2, CalendarClock, FileCheck2, Flame, FileText, Plus, UserRound } from "lucide-react";
import { Empty, PageHeader, Pager, pagerLabels, SubTabs, type SubTab } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { abvrDone, listPermits, listPermitShiftSpans, listPermitSteps, type Permit } from "@/lib/data";
import { fmtDate, t, tk } from "@/lib/i18n";
import { canWritePermit, permitIssueBlockers, permitStage, type PermitStage, type PermitStep } from "@/lib/rules";

const PER_PAGE = 10;
const TONE: Record<PermitStage, string> = { PREPARE: "blue", ISSUE: "blue", ADMIT: "orange", WORK: "orange", DONE: "green", CANCELLED: "red" };

function stageOf(p: Permit, signed: Set<PermitStep>): PermitStage {
  const ready = p.legacy || permitIssueBlockers({ hasScheme: Boolean(p.schemeId), abvrDone: abvrDone(p.extra.abvr), approvals: p.extra.approvals, signed }).length === 0;
  return permitStage(p.status, signed, ready);
}

// Наряды-допуски: список нарядов с этапом и журнал учёта выдачи нарядов-допусков (Приложение Е), по 10 строк.
export default async function PermitsPage({ searchParams }: { searchParams: Promise<{ tab?: string; p?: string; st?: string }> }) {
  const u = await requireUser();
  if (!canWritePermit(u)) notFound();
  const L = u.lang;
  const sp = await searchParams;
  const tab = sp.tab === "journal" ? "journal" : "list";
  const [all, steps] = await Promise.all([listPermits(u), listPermitSteps()]);
  const withStage = all.map((p) => ({ p, stage: stageOf(p, steps.get(p.id) ?? new Set()) }));
  const active = withStage.filter((x) => x.stage !== "DONE" && x.stage !== "CANCELLED");
  const filter = sp.st === "active" ? "active" : sp.st === "done" ? "done" : "";
  const shown = filter === "active" ? active : filter === "done" ? withStage.filter((x) => x.stage === "DONE" || x.stage === "CANCELLED") : withStage;

  const tabs: SubTab[] = [
    { key: "list", href: "/permits", label: t(L, "permTabList"), icon: FileCheck2, count: active.length },
    { key: "journal", href: "/permits?tab=journal", label: t(L, "permTabJournal"), icon: BookOpenCheck },
  ];
  const rows = tab === "journal" ? withStage.filter((x) => x.stage !== "CANCELLED").map((x) => x.p) : [];
  const total = tab === "journal" ? rows.length : shown.length;
  const pages = Math.max(1, Math.ceil(total / PER_PAGE));
  const page = Math.min(pages, Math.max(1, Number(sp.p) || 1));
  const from = (page - 1) * PER_PAGE;
  const spans = tab === "journal" ? await listPermitShiftSpans() : new Map();
  const href = (n: number) => {
    const q = new URLSearchParams();
    if (tab === "journal") q.set("tab", "journal");
    if (filter) q.set("st", filter);
    if (n > 1) q.set("p", String(n));
    const s = q.toString();
    return s ? `/permits?${s}` : "/permits";
  };

  return (
    <>
      <PageHeader title={t(L, "permTitle")} hint={t(L, "permSub")}>
        <Link href="/permits/new" className="btn small"><Plus size={16} strokeWidth={2.4} aria-hidden />{t(L, "permNew")}</Link>
      </PageHeader>
      <SubTabs tabs={tabs} active={tab} label={t(L, "permTitle")} />

      {tab === "list" && (
        <>
          <div className="pills seg" role="group">
            {([["", t(L, "permAll"), withStage.length], ["active", t(L, "permActive"), active.length], ["done", t(L, "permDone"), withStage.length - active.length]] as const).map(([v, label, n]) => (
              <Link key={v || "all"} href={v ? `/permits?st=${v}` : "/permits"} className={`pill ${filter === v ? "on" : ""}`}>{label} · {n}</Link>
            ))}
          </div>
          {shown.length === 0 ? (
            <Empty icon={FileCheck2} title={t(L, "permNone")} text={t(L, "permNoneText")} href="/permits/new" action={t(L, "permNew")} />
          ) : (
            <section className="card">
              <ul className="list">
                {shown.slice(from, from + PER_PAGE).map(({ p, stage }) => {
                  const hot = !p.legacy && (p.extra.types.includes("HOT") || p.extra.types.includes("GAS"));
                  const I = hot ? Flame : FileText;
                  return (
                    <li key={p.id}>
                      <Link href={`/permits/${p.id}`} className="item">
                        <div className="vrow">
                          <span className={`vrow-ico ${TONE[stage]}`} aria-hidden><I size={19} strokeWidth={2} /></span>
                          <div>
                            <div className="vrow-top">
                              <span className="title">{p.number}{!p.legacy && p.extra.types.length > 0 && ` · ${p.extra.types.map((k) => tk(L, "wt", k)).join(", ")}`}</span>
                              <span className={`pill dot ${TONE[stage]}`}>{tk(L, "pstage", stage)}</span>
                            </div>
                            <p className="desc">{p.data.place}</p>
                            <div className="meta">
                              <span><Building2 size={14} aria-hidden />{p.orgName}</span>
                              <span><UserRound size={14} aria-hidden />{p.producerName}</span>
                              <span><CalendarClock size={14} aria-hidden />{fmtDate(p.createdAt.slice(0, 10))}</span>
                            </div>
                          </div>
                        </div>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
        </>
      )}

      {tab === "journal" && (
        <section className="card">
          <p className="hint">{t(L, "permJournalHint")}</p>
          {rows.length === 0 ? <p className="muted">{t(L, "permNone")}</p> : (
            <div className="scroll">
              <table>
                <thead>
                  <tr>
                    <th>№</th>
                    <th>{t(L, "permJFirst")}</th>
                    <th>{t(L, "permJRepeat")}</th>
                    <th>{t(L, "permNumber")}</th>
                    <th>{t(L, "permIssuer")}</th>
                    <th>{t(L, "permJKind")}</th>
                    <th>{t(L, "permOrg")}</th>
                    <th>{t(L, "permJPlace")}</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.slice(from, from + PER_PAGE).map((p, i) => {
                    const span = spans.get(p.id);
                    const first = p.startedAt ?? p.openedAt;
                    return (
                      <tr key={p.id}>
                        <td>{Number(p.number.split("-").at(-1)) || rows.length - from - i}</td>
                        <td>{first ? fmtDate(first) : "—"}{span ? ` – ${fmtDate(span.first)}` : p.finishedAt ? ` – ${fmtDate(p.finishedAt)}` : ""}</td>
                        <td>{span ? `${fmtDate(span.first)} – ${p.finishedAt ? fmtDate(p.finishedAt) : fmtDate(span.last)}` : "—"}</td>
                        <td><Link href={`/permits/${p.id}`}>{p.number}</Link></td>
                        <td>{p.issuerName}</td>
                        <td>{p.legacy ? tk(L, "perm", p.kind) : p.extra.types.map((k) => tk(L, "wt", k)).join(", ")}</td>
                        <td>{p.orgName}</td>
                        <td className="clip">{(p.data.place ?? "").slice(0, 90)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
      <Pager page={page} pages={pages} total={total} labels={pagerLabels(L)} href={href} />
    </>
  );
}
