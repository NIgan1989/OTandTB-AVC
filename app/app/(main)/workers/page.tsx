import Link from "next/link";
import { notFound } from "next/navigation";
import { AlarmClock, FileSpreadsheet, HeartPulse, Plus, SearchX, ShieldAlert, Stethoscope, Trash2, Users, UserX, type LucideIcon } from "lucide-react";
import { FilterSelect } from "@/components/FilterSelect";
import { CardHead, Empty, PageHeader, Pager, pagerLabels, Stat, TabBody } from "@/components/ui";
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
  const f = sp.f ?? "all";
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
  const cov = f === "cover";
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
    ["bad", t(L, "wkProblems"), ShieldAlert],
    ["soon", t(L, "wkSoonTab"), AlarmClock],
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

      {/* На телефоне показатели повторяют вкладки ниже, поэтому там остаются только вкладки. */}
      <div className="stats dup">
        <Stat icon={Users} label={t(L, "wkTotal")} value={inOrg.length} href={qs({ f: "all" })} />
        <Stat icon={ShieldAlert} tone="red" label={t(L, "wkProblems")} value={inOrg.filter(test("bad")).length} href={qs({ f: "bad" })} />
        <Stat icon={AlarmClock} tone="orange" label={t(L, "wkSoonTab")} value={inOrg.filter(test("soon")).length} href={qs({ f: "soon" })} />
        <Stat
          icon={HeartPulse}
          tone={noPara.length ? "red" : "green"}
          label={t(L, "wkParamedics")}
          value={inOrg.filter((w) => w.paramedicOk).length}
          note={noPara.length ? `${t(L, "wkParaNeed")}: ${noPara.length}` : undefined}
          href={qs({ f: "cover", q: undefined })}
        />
      </div>

      <div className="tabs ico" role="tablist">
        {tabs.map(([v, label, icon]) => {
          const n = tabCount(v);
          return (
            <Link key={v} href={qs({ f: v })} className={f === v ? "on" : ""} aria-current={f === v ? "page" : undefined} title={label}>
              <TabBody icon={icon} label={label} count={n} red={v === "bad" && n > 0 && f !== v} />
            </Link>
          );
        })}
        <Link href={qs({ f: "gone" })} className={f === "gone" ? "on" : ""} aria-current={f === "gone" ? "page" : undefined} title={t(L, "wkGoneTab")}>
          <TabBody icon={UserX} label={t(L, "wkGoneTab")} count={gone.length} />
        </Link>
        <Link href={qs({ f: "cover", q: undefined })} className={cov ? "on" : ""} aria-current={cov ? "page" : undefined} title={t(L, "wkParaTitle")}>
          <TabBody icon={HeartPulse} label={t(L, "wkParaTitle")} count={noPara.length} red={noPara.length > 0 && !cov} />
        </Link>
      </div>
      {!cov && (<>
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
                    <div className="wk-main">
                      <b>{w.fullName}</b>
                      <div className="small muted">
                        {[...new Set([w.position, orgs.length > 1 ? w.orgName : "", ...w.professionIds.map(profName)].filter(Boolean))].join(" · ")}
                      </div>
                      {(["MISSING", "EXPIRED", "SOON"] as const).map((st) => {
                        const names = problems.filter(([, x]) => x === st).map(([id]) => typeName(id));
                        return names.length ? (
                          <div key={st} className={`wk-prob ${st === "SOON" ? "soon" : ""}`}>
                            <b>{t(L, `cs_${st}` as never)}:</b> {names.join(", ")}
                          </div>
                        ) : null;
                      })}
                    </div>
                    <div className="wk-side">
                      {w.paramedic && <span className={`pill ${w.paramedicOk ? "blue" : "red"}`}><HeartPulse size={13} aria-hidden />{t(L, "profParamedic")}</span>}
                      {w.active ? <CertPill state={w.state} lang={L} /> : <span className="pill">{t(L, "wkInactive")}</span>}
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
        <Pager page={page} pages={pages} total={list.length} labels={pagerLabels(L)} href={(n) => qs({ p: n })} />
      </section>
      </>)}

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
    </>
  );
}
