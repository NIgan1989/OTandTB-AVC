import Link from "next/link";
import { notFound } from "next/navigation";
import { AlarmClock, ChevronRight, FileSpreadsheet, HeartPulse, Plus, SearchX, ShieldAlert, Stethoscope, Trash2, Users, UserX, type LucideIcon } from "lucide-react";
import { FilterSelect } from "@/components/FilterSelect";
import { CardHead, Empty, PageHeader, Pager, pagerLabels, TabBody } from "@/components/ui";
import { initials } from "@/components/QuickActions";
import { pageOf } from "@/lib/paging";
import { CertPill, nameOf } from "@/components/Workers";
import { requireUser } from "@/lib/auth";
import { listCertTypes, listOrgs, listProfessions, listWorkers, paramedicCoverage, type Worker } from "@/lib/data";
import { t } from "@/lib/i18n";
import { canManageWorkers } from "@/lib/rules";

export default async function WorkersPage({ searchParams }: { searchParams: Promise<{ f?: string; org?: string; q?: string; p?: string; deleted?: string }> }) {
  const u = await requireUser();
  const orgs = (await listOrgs()).filter((o) => canManageWorkers(u, o));
  if (orgs.length === 0) notFound();
  const L = u.lang;
  const sp = await searchParams;
  // «cover» — прежний адрес таблицы парамедиков по организациям; теперь она во вкладке «Парамедики».
  const f = sp.f === "cover" ? "para" : sp.f ?? "all";
  const orgId = Number(sp.org) || 0;
  const query = (sp.q ?? "").trim().toLowerCase();
  const everyone = await listWorkers(u, { includeInactive: true });
  const all = everyone.filter((w) => w.active);
  const gone = everyone.filter((w) => !w.active && (!orgId || w.orgId === orgId));
  const types = await listCertTypes();
  const profs = await listProfessions();
  const cover = await paramedicCoverage(u, all);
  const noPara = cover.filter((c) => c.paramedics === 0);

  const inOrg = all.filter((w) => !orgId || w.orgId === orgId);
  const test = (v: string) => (w: Worker) => {
    if (v === "bad") return w.state === "EXPIRED" || w.state === "MISSING";
    if (v === "soon") return w.state === "SOON";
    if (v === "para") return w.paramedic;
    return true;
  };
  const list = (f === "gone" ? gone : inOrg.filter(test(f)))
    .filter((w) => !query || `${w.fullName} ${w.iin} ${w.position}`.toLowerCase().includes(query));
  const cov = f === "para" && (cover.length > 1 || noPara.length > 0);
  const { page, pages, from, to } = pageOf(sp.p, list.length);
  const qs = (p: Record<string, string | number | undefined>) => {
    const s = new URLSearchParams();
    const merged = { f: f === "all" ? undefined : f, org: orgId || undefined, q: query || undefined, ...p };
    for (const [k, v] of Object.entries(merged)) if (v !== undefined && v !== "" && v !== "all" && v !== 0 && !(k === "p" && Number(v) <= 1)) s.set(k, String(v));
    const str = s.toString();
    return str ? `/workers?${str}` : "/workers";
  };
  const tabs: [string, string, LucideIcon][] = [
    ["all", t(L, "all"), Users],
    ["bad", t(L, "wkBadShort"), ShieldAlert],
    ["soon", t(L, "wkSoonShort"), AlarmClock],
    ["para", t(L, "wkParamedics"), Stethoscope],
  ];
  const tabCount = (v: string) => (v === "gone" ? gone.length : inOrg.filter(test(v)).length);
  const typeName = (id: number) => nameOf(L, types.find((x) => x.id === id) ?? { nameRu: "", nameKk: "" });
  const profName = (id: number) => {
    const p = profs.find((x) => x.id === id);
    return p ? nameOf(L, p) : "";
  };

  return (
    <>
      {sp.deleted && (
        <p className="msg ok banner-link" role="status"><Trash2 size={16} aria-hidden /> {t(L, "wkDeleted").replace("{name}", sp.deleted.slice(0, 80))}</p>
      )}
      <PageHeader title={t(L, "navWorkers")} hint={t(L, "wkSub")}>
        <Link href="/workers/import" className="btn ghost small"><FileSpreadsheet size={16} aria-hidden />{t(L, "wkImport")}</Link>
        <Link href="/workers/new" className="btn small"><Plus size={16} strokeWidth={2.4} aria-hidden />{t(L, "wkAdd")}</Link>
      </PageHeader>

      <div className="tabs ico" role="tablist">
        {tabs.map(([v, label, icon]) => {
          const n = tabCount(v);
          return (
            <Link key={v} href={qs({ f: v })} className={f === v ? "on" : ""} aria-current={f === v ? "page" : undefined} title={label}>
              <TabBody icon={icon} label={label} count={n} red={(v === "bad" && n > 0 && f !== v) || (v === "para" && noPara.length > 0 && f !== v)} />
            </Link>
          );
        })}
        <Link href={qs({ f: "gone" })} className={f === "gone" ? "on" : ""} aria-current={f === "gone" ? "page" : undefined} title={t(L, "wkGoneTab")}>
          <TabBody icon={UserX} label={t(L, "wkGoneTab")} count={gone.length} />
        </Link>
      </div>
      <>
      {cov && (
      <section className={`card ${noPara.length ? "alert" : ""}`} id="paramedics">
        <CardHead title={t(L, "wkParaTitle")} />
        <p className="hint" style={{ marginTop: -6, marginBottom: 10 }}>{t(L, "wkParaHint")}</p>
        <div className="scroll">
          <table>
            <thead>
              <tr><th>{t(L, "org")}</th><th className="num">{t(L, "wkTotal")}</th><th className="num">{t(L, "wkParamedics")}</th></tr>
            </thead>
            <tbody>
              {cover.map((c) => (
                <tr key={c.orgId}>
                  <td><Link className="link" href={qs({ org: c.orgId, f: "para" })}>{c.orgName}</Link></td>
                  <td className="num">{c.workers}</td>
                  <td className="num">{c.paramedics > 0 ? <b>{c.paramedics}</b> : <span className="pill red">{t(L, "wkParaMissing")}</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      )}

      <div className="toolbar">
        {orgs.length > 1 && (
          <FilterSelect
            label={t(L, "org")}
            value={String(orgId || "")}
            options={[
              { value: "", href: qs({ org: undefined }), label: t(L, "wkAllOrgs") },
              ...orgs.map((o) => ({ value: String(o.id), href: qs({ org: o.id }), label: o.name })),
            ]}
          />
        )}
        <form className="row" style={{ flex: 1, minWidth: 220 }}>
          {f !== "all" && <input type="hidden" name="f" value={f} />}
          {orgId > 0 && <input type="hidden" name="org" value={orgId} />}
          <input type="search" enterKeyHint="search" name="q" defaultValue={query} placeholder={t(L, "wkSearch")} style={{ flex: 1, minHeight: 40 }} />
          <button className="btn ghost small">{t(L, "find")}</button>
        </form>
      </div>

      <section className="card flush">
        {list.length === 0 && f === "gone" ? (
          <Empty icon={UserX} title={t(L, "wkGoneNone")} text={t(L, "wkGoneNoneText")} />
        ) : list.length === 0 ? (
          <Empty
            icon={all.length === 0 ? Users : SearchX}
            title={all.length === 0 ? t(L, "wkNone") : t(L, "itemsNoneFilter")}
            text={all.length === 0 ? t(L, "wkNoneText") : undefined}
            href={all.length === 0 ? "/workers/import" : "/workers"}
            action={all.length === 0 ? t(L, "wkImport") : t(L, "resetFilter")}
          />
        ) : (
          <ul className="list">
            {list.slice(from, to).map((w) => {
              const problems = w.active ? [...w.states].filter(([, s]) => s !== "OK") : [];
              return (
                <li key={w.id}>
                  <Link href={`/workers/${w.id}`} className="item wk-row">
                    <span className={`avatar ${!w.active ? "grey" : w.state === "EXPIRED" || w.state === "MISSING" ? "red" : w.state === "SOON" ? "orange" : "green"}`} aria-hidden>{initials(w.fullName)}</span>
                    <div className="wk-main">
                      <b>{w.fullName}</b>
                      <div className="small muted">
                        {[...new Set([w.position, orgs.length > 1 ? w.orgName : "", ...w.professionIds.map(profName)].filter(Boolean))].join(" · ")}
                      </div>
                      {problems.length > 0 && (
                        <div className={`wk-prob ${problems.every(([, x]) => x === "SOON") ? "soon" : ""}`}>
                          {(["MISSING", "EXPIRED", "SOON"] as const)
                            .map((st) => [st, problems.filter(([, x]) => x === st).map(([id]) => typeName(id))] as const)
                            .filter(([, names]) => names.length)
                            .map(([st, names]) => `${t(L, `cs_${st}` as never)}: ${names.join(", ")}`)
                            .join(" · ")}
                        </div>
                      )}
                    </div>
                    <div className="wk-side">
                      {w.paramedic && <span className={`pill ${w.paramedicOk ? "blue" : "red"}`} title={t(L, "profParamedic")}><HeartPulse size={13} aria-hidden /><span className="phone-hide">{t(L, "profParamedic")}</span></span>}
                      {!w.active && <span className="pill">{t(L, "wkInactive")}</span>}
                      <ChevronRight size={18} className="muted" aria-hidden />
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
        <Pager page={page} pages={pages} total={list.length} labels={pagerLabels(L)} href={(n) => qs({ p: n })} />
      </section>
      </>

    </>
  );
}
