import Link from "next/link";
import { notFound } from "next/navigation";
import { Building2, Check, ShieldCheck, Users, ChevronLeft, ChevronRight, Minus, SearchX, UserRound } from "lucide-react";
import { setAccessAction } from "@/app/actions";
import { ActionForm } from "@/components/ActionForm";
import { CardHead, Empty, PageHeader, Pager, pagerLabels, SubTabs } from "@/components/ui";
import { allowedBy, capable, listRules, listScopeRules, roleDefault, ruleFor, SECTIONS, type Rule, type Section } from "@/lib/access";
import { requireUser } from "@/lib/auth";
import { listOrgs, listUsers } from "@/lib/data";
import { t, tk, type Key, type Lang } from "@/lib/i18n";
import { pageOf, urlWith } from "@/lib/paging";
import { canManageLists, canReviewSignup, defaultItemScope, isPlantService, ITEM_SCOPES, ROLES, rolesForOrgKind, type OrgKind, type Role } from "@/lib/rules";

const SECTION_LABEL: Record<Section, Key> = {
  news: "navNews", items: "navItems", calendar: "navCalendar", docs: "navDocs",
  workers: "navWorkers", briefings: "navBriefings", ppe: "navPpe", hotworks: "navHot", permits: "navPermits", reports: "navReports",
};

function Chips({ L, on }: { L: Lang; on: (s: Section) => boolean | null }) {
  return (
    <div className="acc-chips">
      {SECTIONS.map((s) => {
        const v = on(s);
        if (v === null) return null;
        return (
          <span key={s} className={`acc-chip ${v ? "on" : "off"}`}>
            {v ? <Check size={12} strokeWidth={3} aria-hidden /> : <Minus size={12} strokeWidth={3} aria-hidden />}
            {t(L, SECTION_LABEL[s])}
          </span>
        );
      })}
    </div>
  );
}

// Доступ к разделам: инженер ТБ открывает или закрывает разделы для организаций и отдельных пользователей.
export default async function AccessPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const u = await requireUser();
  if (!canManageLists(u)) notFound();
  const L = u.lang;
  const sp = await searchParams;
  const tab = sp.tab === "users" ? "users" : sp.tab === "roles" ? "roles" : "orgs";
  const ql = (sp.q ?? "").trim().toLowerCase();
  const allOrgs = await listOrgs();
  const companyOf = (id: number) => {
    const o = allOrgs.find((x) => x.id === id);
    return o ? (o.kind === "GROUP_COMPANY" ? o.id : o.parentId ?? 0) : 0;
  };
  const orgs = allOrgs.filter((o) => canReviewSignup(u, companyOf(o.id)));
  const users = (await listUsers()).filter((x) => x.active && x.role !== "ADMIN" && x.id !== u.id && orgs.some((o) => o.id === x.orgId));
  const rules = await listRules();
  const scopeRules = await listScopeRules();
  const orgKind = (id: number): OrgKind => allOrgs.find((o) => o.id === id)?.kind ?? "SUBCONTRACTOR";
  const actorOf = (x: { id: number; orgId: number; role: Role }) => ({ id: x.id, orgId: x.orgId, role: x.role, orgKind: orgKind(x.orgId) });
  const base = { tab: tab === "orgs" ? undefined : tab, q: ql || undefined };
  const href = (p: Record<string, string | number | undefined>) => urlWith("/access", { ...base, ...p });

  const [ek, eid] = (sp.edit ?? "").split(":");
  const editOrg = ek === "org" ? orgs.find((o) => o.id === Number(eid)) : undefined;
  const editUser = ek === "user" ? users.find((x) => x.id === Number(eid)) : undefined;
  const ruleOf = (kind: "ORG" | "USER", id: number, s: Section): Rule | undefined =>
    rules.find((r) => r.kind === kind && r.subjectId === id && r.section === s);

  const orgRows = orgs.filter((o) => !ql || o.name.toLowerCase().includes(ql));
  const userRows = users.filter((x) => !ql || `${x.name} ${x.login} ${x.position} ${x.orgName}`.toLowerCase().includes(ql));
  const rows = tab === "users" ? userRows : orgRows;
  const pg = pageOf(sp.p, rows.length);

  const editor = (editOrg || editUser) && (() => {
    const kind = editOrg ? "ORG" : "USER";
    const id = editOrg?.id ?? editUser!.id;
    const title = editOrg?.name ?? editUser!.name;
    const roles = editOrg ? rolesForOrgKind(editOrg.kind).filter((r) => r !== "ADMIN") : [editUser!.role];
    const kindOf = editOrg?.kind ?? orgKind(editUser!.orgId);
    const orgRule = (s: Section) => (editUser ? ruleFor(rules, { id: -1, orgId: editUser.orgId }, s) : undefined);
    return (
      <section className="card acc-edit">
        <CardHead title={<span className="row" style={{ gap: 8 }}>{editOrg ? <Building2 size={18} aria-hidden /> : <UserRound size={18} aria-hidden />}{title}</span>}>
          <Link className="link" href={href({ edit: undefined })}><ChevronLeft size={15} aria-hidden />{t(L, "back")}</Link>
        </CardHead>
        <p className="hint" style={{ marginTop: -6 }}>
          {editUser ? `${tk(L, "role", editUser.role)} · ${editUser.orgName}` : t(L, "accOrgHint")}
        </p>
        <ActionForm action={setAccessAction}>
          <input type="hidden" name="kind" value={kind} />
          <input type="hidden" name="id" value={id} />
          {/* Видимость нарушений: отдельная настройка, не «открыт/закрыт», а чьи нарушения видны */}
          {(() => {
            const own = scopeRules.find((r) => r.kind === kind && r.subjectId === id);
            const orgScope = editUser ? scopeRules.find((r) => r.kind === "ORG" && r.subjectId === editUser.orgId) : undefined;
            const cur = own ? ITEM_SCOPES[own.scopeIndex] : null;
            const inherited = editUser
              ? (orgScope ? ITEM_SCOPES[orgScope.scopeIndex] : defaultItemScope({ role: editUser.role, orgKind: kindOf, groupWide: editUser.groupWide }))
              : null;
            return (
              <div className="acc-scope">
                <div className="acc-sec-name">
                  <b>{t(L, "accItemsScope")}</b>
                  <small className="muted">{t(L, "accItemsScopeHint")}</small>
                  {own && <small className="muted">{t(L, "accChangedBy")} {own.setByName}, {own.setAt.slice(0, 10).split("-").reverse().join(".")}</small>}
                </div>
                <div className="seg wrap" role="radiogroup" aria-label={t(L, "accItemsScope")}>
                  <label><input type="radio" name="items_scope" value="role" defaultChecked={!cur} />
                    <span>{inherited ? `${t(L, orgScope ? "accByOrg" : "accByRole")}: ${tk(L, "scope", inherited).toLowerCase()}` : t(L, "accByRole")}</span></label>
                  {ITEM_SCOPES.map((sc) => (
                    <label key={sc}><input type="radio" name="items_scope" value={sc} defaultChecked={cur === sc} /><span>{tk(L, "scope", sc)}</span></label>
                  ))}
                </div>
              </div>
            );
          })()}
          <ul className="acc-sections">
            {SECTIONS.map((s) => {
              const r = ruleOf(kind, id, s);
              const can = roles.some((role) => capable({ role }, s));
              // Что будет «по умолчанию»: для пользователя — правило организации или настройка роли, для организации — по ролям.
              const inherited = editUser
                ? (orgRule(s) ? orgRule(s)!.allowed : roleDefault({ role: editUser.role, orgKind: kindOf }, s)) && capable(editUser, s)
                : null;
              const defLabel = editUser
                ? `${t(L, orgRule(s) ? "accByOrg" : "accByRole")}: ${inherited ? t(L, "accOn") : t(L, "accOff")}`
                : t(L, "accByRole");
              return (
                <li key={s}>
                  <div className="acc-sec-name">
                    <b>{t(L, SECTION_LABEL[s])}</b>
                    <small className="muted">{t(L, `accHint_${s}` as Key)}</small>
                    {r && <small className="muted">{t(L, "accChangedBy")} {r.setByName}, {r.setAt.slice(0, 10).split("-").reverse().join(".")}</small>}
                  </div>
                  {can ? (
                    <div className="seg" role="radiogroup" aria-label={t(L, SECTION_LABEL[s])}>
                      <label><input type="radio" name={`s_${s}`} value="role" defaultChecked={!r} /><span>{defLabel}</span></label>
                      <label><input type="radio" name={`s_${s}`} value="on" defaultChecked={r?.allowed === true} /><span>{t(L, "accOpen")}</span></label>
                      <label><input type="radio" name={`s_${s}`} value="off" defaultChecked={r?.allowed === false} /><span>{t(L, "accClose")}</span></label>
                    </div>
                  ) : (
                    <span className="pill">{t(L, "accNotForRole")}</span>
                  )}
                </li>
              );
            })}
          </ul>
          <button className="btn wide submit">{t(L, "save")}</button>
        </ActionForm>
      </section>
    );
  })();

  return (
    <>
      <PageHeader title={t(L, "accTitle")} hint={t(L, "accSub")}>
        <Link href="/lists?tab=users" className="btn ghost small">{t(L, "navLists")}</Link>
      </PageHeader>

      <SubTabs active={tab} label={t(L, "accTitle")} tabs={[
        { key: "orgs", href: urlWith("/access", {}), label: t(L, "accTabOrgs"), count: orgs.length, icon: Building2 },
        { key: "users", href: urlWith("/access", { tab: "users" }), label: t(L, "users"), count: users.length, icon: Users },
        { key: "roles", href: urlWith("/access", { tab: "roles" }), label: t(L, "accTabRoles"), icon: ShieldCheck },
      ]} />

      {editor}

      {!editor && tab === "roles" && (
        <section className="card">
          <p className="hint" style={{ marginTop: 0 }}>{t(L, "accRolesHint")}</p>
          <div className="scroll">
            <table className="acc-matrix">
              <thead>
                <tr><th>{t(L, "role")}</th>{SECTIONS.map((s) => <th key={s} className="c">{t(L, SECTION_LABEL[s])}</th>)}<th>{t(L, "accItemsCol")}</th></tr>
              </thead>
              <tbody>
                {ROLES.filter((r) => r !== "ADMIN").flatMap((role) =>
                  (role === "LINE" || role === "MECHANIC" || role === "STAFF" ? (["GROUP_COMPANY", "SUBCONTRACTOR"] as OrgKind[]) : [role.startsWith("SUB_") ? "SUBCONTRACTOR" : isPlantService({ role }) ? "PARTNER" : "GROUP_COMPANY"] as OrgKind[]).map((kind) => (
                    <tr key={role + kind}>
                      <td>{tk(L, "role", role)}<small className="muted"> · {kind === "PARTNER" ? t(L, "accPlant") : t(L, kind === "GROUP_COMPANY" ? "accOurCompany" : "accSubs")}</small></td>
                      {SECTIONS.map((s) => (
                        <td key={s} className="c">
                          {roleDefault({ role, orgKind: kind }, s) ? <Check size={16} className="ok" aria-label={t(L, "accOn")} /> : capable({ role }, s) ? <span className="muted" aria-label={t(L, "accOff")}>—</span> : <span className="muted small">{t(L, "accNA")}</span>}
                        </td>
                      ))}
                      <td className="small">{tk(L, "scope", defaultItemScope({ role, orgKind: kind, groupWide: false }))}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          <p className="hint">{t(L, "accAlwaysOpen")}</p>
        </section>
      )}

      {!editor && tab !== "roles" && (
        <>
          <form className="row toolbar">
            {tab === "users" && <input type="hidden" name="tab" value="users" />}
            <input type="search" enterKeyHint="search" name="q" defaultValue={ql} placeholder={t(L, "wkSearch")} style={{ flex: 1, minHeight: 40 }} />
            <button className="btn ghost small">{t(L, "find")}</button>
          </form>
          <section className="card flush">
            {rows.length === 0 ? (
              <Empty icon={SearchX} title={t(L, "itemsNoneFilter")} compact />
            ) : (
              <ul className="list">
                {tab === "users"
                  ? userRows.slice(pg.from, pg.to).map((x) => {
                      const a = actorOf(x);
                      const changed = rules.some((r) => r.kind === "USER" && r.subjectId === x.id);
                      return (
                        <li key={x.id}>
                          <Link href={href({ edit: `user:${x.id}` })} className="item acc-row">
                            <div>
                              <b>{x.name}</b>{changed && <span className="pill blue">{t(L, "accCustom")}</span>}
                              <div className="small muted">{tk(L, "role", x.role)} · {x.orgName}</div>
                              <Chips L={L} on={(s) => (capable(a, s) || s === "reports" ? allowedBy(rules, a, s) : null)} />
                            </div>
                            <ChevronRight size={18} aria-hidden />
                          </Link>
                        </li>
                      );
                    })
                  : orgRows.slice(pg.from, pg.to).map((o) => {
                      const own = rules.filter((r) => r.kind === "ORG" && r.subjectId === o.id);
                      return (
                        <li key={o.id}>
                          <Link href={href({ edit: `org:${o.id}` })} className="item acc-row">
                            <div>
                              <b>{o.name}</b>{own.length > 0 && <span className="pill blue">{t(L, "accCustom")}</span>}
                              <div className="small muted">{tk(L, "kind", o.kind)} · {users.filter((x) => x.orgId === o.id).length} {t(L, "accUsersN")}</div>
                              {own.length > 0 && <Chips L={L} on={(s) => { const r = own.find((x) => x.section === s); return r ? r.allowed : null; }} />}
                            </div>
                            <ChevronRight size={18} aria-hidden />
                          </Link>
                        </li>
                      );
                    })}
              </ul>
            )}
            <Pager page={pg.page} pages={pg.pages} total={rows.length} labels={pagerLabels(L)} href={(n) => href({ p: n })} />
          </section>
        </>
      )}
    </>
  );
}
