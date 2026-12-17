import { Award, Briefcase, Building2, FolderTree, KeyRound, Pencil, Plus, Settings, Tags, Users } from "lucide-react";
import Link from "next/link";
import { PageHeader, Pager, pagerLabels, SubTabs } from "@/components/ui";
import { pageOf, urlWith } from "@/lib/paging";
import { notFound } from "next/navigation";
import {
  addCategoryAction, addCertTypeAction, addDocSectionAction, addOrgAction, addProfessionAction, addUserAction, reviewSignupAction, setEscalationAction, setRepeatMonthsAction, setupTelegramAction,
  toggleActiveAction, updateCertTypeAction, updateProfessionAction,
} from "@/app/actions";
import { repeatMonths } from "@/lib/db";
import { escalateAfterDays, telegramEnabled } from "@/lib/telegram";
import { Modal, ModalCancel } from "@/components/Modal";
import { InlineProject } from "@/components/InlineProject";
import { ActionForm } from "@/components/ActionForm";
import { requireUser } from "@/lib/auth";
import { listCategories, listCertTypes, listDocSections, listOrgs, listProfessions, listSignups, listUsers } from "@/lib/data";
import { OrgRolePicker } from "@/components/OrgRolePicker";
import { signupOrgs } from "@/lib/signup";
import { nameOf as docName } from "@/components/Workers";
import { fmtDate, t, tk } from "@/lib/i18n";
import { canCreateOrg, canCreateUser, canManageLists, canReviewSignup, ORG_KINDS, ROLES } from "@/lib/rules";

const TABS = ["orgs", "users", "categories", "docs", "certs", "profs", "settings"] as const;

export default async function ListsPage({ searchParams }: { searchParams: Promise<{ tab?: string; q?: string; p?: string }> }) {
  const u = await requireUser();
  if (!canManageLists(u)) notFound();
  const L = u.lang;
  const sp = await searchParams;
  const tab = (TABS as readonly string[]).includes(sp.tab ?? "") ? (sp.tab as (typeof TABS)[number]) : "orgs";
  const q = (sp.q ?? "").trim();
  const ql = q.toLowerCase();
  const href = (n: number) => urlWith("/lists", { tab: tab === "orgs" ? undefined : tab, q, p: n });
  const isAdmin = u.role === "ADMIN";
  const allOrgs = await listOrgs(true);
  // ТБ компании видит в справочниках свою компанию и её субподрядчиков и партнёров.
  const inScope = (o: { id: number; parentId: number | null }) =>
    isAdmin || u.groupWide || o.id === u.orgId || o.parentId === u.orgId;
  const orgs = allOrgs.filter(inScope);
  const companies = allOrgs.filter((o) => o.kind === "GROUP_COMPANY" && o.active);
  const parents = companies.filter((c) => canCreateOrg(u, "SUBCONTRACTOR", c.id));
  const kinds = ORG_KINDS.filter((k) => k !== "GROUP_COMPANY" || isAdmin);
  const users = (await listUsers()).filter((x) => orgs.some((o) => o.id === x.orgId));
  const signups = (await listSignups()).filter((x) => canReviewSignup(u, x.companyId));
  const signupPick = new Map<number, Awaited<ReturnType<typeof signupOrgs>>>();
  const companyOfOrg = (id: number) => {
    const o = allOrgs.find((x) => x.id === id);
    return o ? (o.kind === "GROUP_COMPANY" ? o.id : o.parentId ?? 0) : 0;
  };
  // Роль можно менять тем, чью компанию ведёт смотрящий; себе и (не администратору) администраторам нельзя.
  const canEditRole = (x: { id: number; orgId: number; role: string }) =>
    x.id !== u.id && (x.role !== "ADMIN" || isAdmin) && canReviewSignup(u, companyOfOrg(x.orgId));
  const pickCompanies = new Set([...signups.map((x) => x.companyId), ...users.filter(canEditRole).map((x) => companyOfOrg(x.orgId))]);
  for (const c of pickCompanies) signupPick.set(c, await signupOrgs(L, c, isAdmin));
  const userOrgs = orgs.filter((o) => o.active && canCreateUser(u, o, "STAFF", false));
  const roles = ROLES.filter((r) => r !== "ADMIN" || isAdmin);
  const categories = await listCategories(true);
  const months = await repeatMonths();
  const escalate = await escalateAfterDays();
  const certTypes = await listCertTypes(true);
  const profs = await listProfessions(true);
  const docSections = await listDocSections(true);
  const CertChecks = ({ selected }: { selected: number[] }) => (
    <div className="chips" style={{ marginBottom: 12 }}>
      {certTypes.filter((c) => c.active).map((c) => (
        <label key={c.id} className="chip">
          <input type="checkbox" name="certs" value={c.id} defaultChecked={selected.includes(c.id)} />
          <span>{docName(L, c)}</span>
        </label>
      ))}
    </div>
  );
  const nameOf = (id: number | null) => allOrgs.find((o) => o.id === id)?.name ?? "";
  const projects = [...new Set(orgs.map((o) => o.project).filter(Boolean))].sort((a, b) => a.localeCompare(b, "ru"));
  const orgRows = ql ? orgs.filter((o) => `${o.name} ${o.project} ${o.note} ${nameOf(o.parentId)}`.toLowerCase().includes(ql)) : orgs;
  const userRows = ql ? users.filter((x) => `${x.name} ${x.login} ${x.position} ${x.orgName}`.toLowerCase().includes(ql)) : users;
  const profRows = ql ? profs.filter((x) => `${x.nameRu} ${x.nameKk}`.toLowerCase().includes(ql)) : profs;
  const rowsOf = { orgs: orgRows, users: userRows, profs: profRows } as Record<string, unknown[]>;
  const paged = pageOf(sp.p, rowsOf[tab]?.length ?? 0);
  const { from, to } = paged;
  const pager = rowsOf[tab] ? (
    <Pager page={paged.page} pages={paged.pages} total={rowsOf[tab].length} labels={pagerLabels(L)} href={href} />
  ) : null;
  const search = rowsOf[tab] ? (
    <form className="search-row">
      <input type="hidden" name="tab" value={tab} />
      <input type="search" enterKeyHint="search" name="q" defaultValue={q} placeholder={t(L, "listsSearch")} />
      <button className="btn ghost small">{t(L, "find")}</button>
    </form>
  ) : null;

  const Toggle = ({ table, id, active }: { table: string; id: number; active: boolean }) =>
    isAdmin ? (
      <form action={toggleActiveAction}>
        <input type="hidden" name="table" value={table} />
        <input type="hidden" name="id" value={id} />
        <button className="btn ghost small" title={active ? t(L, table === "org" ? "disableHintOrg" : table === "user" ? "disableHintUser" : "disableHintOther") : undefined}>{t(L, active ? "disable" : "enable")}</button>
      </form>
    ) : null;

  return (
    <>
      <PageHeader title={t(L, "navLists")} hint={t(L, "listsSub")}>
        <Link href="/access" className="btn ghost small"><KeyRound size={16} aria-hidden />{t(L, "accTitle")}</Link>
      </PageHeader>
      <SubTabs active={tab} label={t(L, "navLists")} tabs={[
        { key: "orgs", href: "/lists", label: t(L, "orgs"), count: orgs.length, icon: Building2 },
        { key: "users", href: "/lists?tab=users", label: t(L, "users"), count: signups.length || users.length, warn: signups.length > 0, icon: Users },
        { key: "categories", href: "/lists?tab=categories", label: t(L, "categories"), count: categories.length, icon: Tags },
        { key: "docs", href: "/lists?tab=docs", label: t(L, "docSections"), count: docSections.length, icon: FolderTree },
        { key: "certs", href: "/lists?tab=certs", label: t(L, "listsTabCerts"), count: certTypes.length, icon: Award },
        { key: "profs", href: "/lists?tab=profs", label: t(L, "listsTabProfs"), count: profs.length, icon: Briefcase },
        { key: "settings", href: "/lists?tab=settings", label: t(L, "settings"), icon: Settings },
      ]} />

      {tab === "orgs" && (
      <section className="card">
        <h2>{t(L, "orgs")}</h2>
        {/* Кнопка «Добавить» наверху карточки открывает форму во всплывающем окне. */}
        <Modal id="m-list-1" title={t(L, "orgs")} closeLabel={t(L, "close")} triggerClass="btn small add-btn" trigger={<><Plus size={16} strokeWidth={2.4} aria-hidden />{t(L, "add")}</>}>
          <ActionForm action={addOrgAction}>
            <div className="grid2">
              <label className="field"><span>{t(L, "name")}</span><input type="text" name="name" required maxLength={200} /></label>
              <label className="field">
                <span>{t(L, "kind")}</span>
                <select name="kind" required>
                  {kinds.map((k) => <option key={k} value={k}>{tk(L, "kind", k)}</option>)}
                </select>
              </label>
              <label className="field">
                <span>{t(L, "parent")}</span>
                <select name="parentId">
                  {parents.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </label>
              <label className="field"><span>{t(L, "project")}</span><input type="text" name="project" list="org-projects" maxLength={200} placeholder={t(L, "projectHint")} /></label>
              <label className="field"><span>{t(L, "note")}</span><input type="text" name="note" maxLength={300} /></label>
            </div>
            <div className="form-actions">
              <ModalCancel label={t(L, "cancel")} />
              <button className="btn submit">{t(L, "add")}</button>
            </div>
          </ActionForm>
        </Modal>
        <datalist id="org-projects">{projects.map((p) => <option key={p} value={p} />)}</datalist>
        {search}
        <div className="scroll">
          <table>
            <thead>
              <tr><th>{t(L, "name")}</th><th>{t(L, "kind")}</th><th>{t(L, "parent")}</th><th>{t(L, "project")}</th><th>{t(L, "note")}</th><th /></tr>
            </thead>
            <tbody>
              {orgRows.slice(from, to).map((o) => (
                <tr key={o.id} className={o.active ? "" : "off"}>
                  <td>{o.name}</td>
                  <td>{tk(L, "kind", o.kind)}</td>
                  <td>{nameOf(o.parentId)}</td>
                  <td>
                    <InlineProject id={o.id} value={o.project} listId="org-projects" label={t(L, "project")} setLabel={t(L, "projectSet")}
                      canEdit={o.kind === "GROUP_COMPANY" ? u.role === "ADMIN" || u.groupWide : canCreateOrg(u, o.kind, o.parentId)} />
                  </td>
                  <td>{o.note}</td>
                  <td><Toggle table="org" id={o.id} active={o.active} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {pager}
      </section>
      )}

      {tab === "users" && signups.length > 0 && (
      <section className="card signups">
        <h2>{t(L, "signupRequests")} <span className="pill orange">{signups.length}</span></h2>
        <ul className="list">
          {signups.map((x) => (
            <li key={x.id} className="signup">
              <div>
                <b>{x.name}</b>
                <div className="small muted">{x.position} · {x.email} · <a href={`tel:${x.phone.replace(/[^\d+]/g, "")}`}>{x.phone}</a></div>
                <div className="small muted">
                  {x.orgName} · {t(L, "roleNow")}: {tk(L, "role", x.role)} · {fmtDate(x.createdAt)}
                </div>
                <div className="small"><b>{t(L, "roleAsked")}: {tk(L, "role", x.requestedRole)}</b></div>
              </div>
              <ActionForm action={reviewSignupAction}>
                <input type="hidden" name="id" value={x.id} />
                <div className="grid2">
                  <OrgRolePicker orgs={signupPick.get(x.companyId) ?? []} orgLabel={t(L, "org")} roleLabel={t(L, "role")}
                    defaultOrg={x.orgId} defaultRole={x.requestedRole} />
                </div>
                <div className="row">
                  <button className="btn small" name="decision" value="approve">{t(L, "roleGrant")}</button>
                  <button className="btn ghost small" name="decision" value="reject" formNoValidate>{t(L, "signupReject")}</button>
                </div>
              </ActionForm>
            </li>
          ))}
        </ul>
      </section>
      )}

      {tab === "users" && (
      <section className="card">
        <h2>{t(L, "users")}</h2>
        {/* Кнопка «Добавить» наверху карточки открывает форму во всплывающем окне. */}
        <Modal id="m-list-2" title={t(L, "users")} closeLabel={t(L, "close")} triggerClass="btn small add-btn" trigger={<><Plus size={16} strokeWidth={2.4} aria-hidden />{t(L, "add")}</>}>
          <ActionForm action={addUserAction}>
            <div className="grid2">
              <label className="field"><span>{t(L, "fullName")}</span><input type="text" name="name" required maxLength={200} /></label>
              <label className="field"><span>{t(L, "position")}</span><input type="text" name="position" maxLength={200} /></label>
              <label className="field">
                <span>{t(L, "org")}</span>
                <select name="orgId" required>
                  {userOrgs.map((o) => <option key={o.id} value={o.id}>{o.name} ({tk(L, "kind", o.kind)})</option>)}
                </select>
              </label>
              <label className="field">
                <span>{t(L, "role")}</span>
                <select name="role" required>
                  {roles.map((r) => <option key={r} value={r}>{tk(L, "role", r)}</option>)}
                </select>
              </label>
              <label className="field"><span>{t(L, "email")}</span><input type="email" name="login" required autoCapitalize="none" autoComplete="off" /></label>
              <label className="field"><span>{t(L, "password")}</span><input type="text" name="password" required minLength={8} autoComplete="off" /></label>
            </div>
            {isAdmin && (
              <label className="check"><input type="checkbox" name="groupWide" value="1" /><span>{t(L, "groupWide")}</span></label>
            )}
            <div className="form-actions">
              <ModalCancel label={t(L, "cancel")} />
              <button className="btn submit">{t(L, "add")}</button>
            </div>
          </ActionForm>
        </Modal>
        {search}
        <div className="scroll">
          <table>
            <thead>
              <tr><th>{t(L, "fullName")}</th><th>{t(L, "email")}</th><th>{t(L, "role")}</th><th>{t(L, "org")}</th><th /></tr>
            </thead>
            <tbody>
              {userRows.slice(from, to).map((x) => (
                <tr key={x.id} className={x.active ? "" : "off"}>
                  <td>{x.name}<div className="small muted">{x.position}</div></td>
                  <td>{x.login}</td>
                  <td>
                    {tk(L, "role", x.role)}{x.groupWide ? ` · ${t(L, "groupWide")}` : ""}
                    {canEditRole(x) && x.active && (
                      <Modal id={`m-role-${x.id}`} title={t(L, "roleChange")} closeLabel={t(L, "close")} triggerClass="btn ghost small role-btn" trigger={<>{t(L, "roleChange")}</>}>
                        <ActionForm action={reviewSignupAction}>
                          <input type="hidden" name="id" value={x.id} />
                          <OrgRolePicker orgs={signupPick.get(companyOfOrg(x.orgId)) ?? []} orgLabel={t(L, "org")} roleLabel={t(L, "role")}
                            defaultOrg={x.orgId} defaultRole={x.role} />
                          <button className="btn small" name="decision" value="approve">{t(L, "save")}</button>
                        </ActionForm>
                      </Modal>
                    )}
                  </td>
                  <td>{x.orgName}</td>
                  <td>{x.id !== u.id && <Toggle table="user" id={x.id} active={x.active} />}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {pager}
      </section>
      )}

      {tab === "categories" && (
      <section className="card">
        <h2>{t(L, "categories")}</h2>
        {/* Кнопка «Добавить» наверху карточки открывает форму во всплывающем окне. */}
        <Modal id="m-list-3" title={t(L, "categories")} closeLabel={t(L, "close")} triggerClass="btn small add-btn" trigger={<><Plus size={16} strokeWidth={2.4} aria-hidden />{t(L, "add")}</>}>
          <ActionForm action={addCategoryAction}>
            <div className="grid2">
              <label className="field"><span>{t(L, "name")}</span><input type="text" name="nameRu" required maxLength={200} /></label>
              <label className="field"><span>{t(L, "nameKk")}</span><input type="text" name="nameKk" maxLength={200} /></label>
            </div>
            <div className="form-actions">
              <ModalCancel label={t(L, "cancel")} />
              <button className="btn submit">{t(L, "add")}</button>
            </div>
          </ActionForm>
        </Modal>
        <div className="scroll">
          <table>
            <thead><tr><th>{t(L, "name")}</th><th>{t(L, "nameKk")}</th><th /></tr></thead>
            <tbody>
              {categories.map((c) => (
                <tr key={c.id} className={c.active ? "" : "off"}>
                  <td>{c.nameRu}</td>
                  <td>{c.nameKk}</td>
                  <td><Toggle table="category" id={c.id} active={c.active} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      )}

      {tab === "docs" && (
      <section className="card" id="doc-sections">
        <h2>{t(L, "docSections")}</h2>
        {/* Кнопка «Добавить» наверху карточки открывает форму во всплывающем окне. */}
        <Modal id="m-list-4" title={t(L, "docSections")} closeLabel={t(L, "close")} triggerClass="btn small add-btn" trigger={<><Plus size={16} strokeWidth={2.4} aria-hidden />{t(L, "docSectionAdd")}</>}>
          <ActionForm action={addDocSectionAction}>
            <div className="grid2">
              <label className="field"><span>{t(L, "name")}</span><input type="text" name="nameRu" required maxLength={200} /></label>
              <label className="field"><span>{t(L, "nameKk")}</span><input type="text" name="nameKk" maxLength={200} /></label>
            </div>
            <div className="form-actions">
              <ModalCancel label={t(L, "cancel")} />
              <button className="btn submit">{t(L, "add")}</button>
            </div>
          </ActionForm>
        </Modal>
        <div className="scroll">
          <table>
            <thead><tr><th>{t(L, "name")}</th><th>{t(L, "nameKk")}</th><th /></tr></thead>
            <tbody>
              {docSections.map((c) => (
                <tr key={c.id} className={c.active ? "" : "off"}>
                  <td>{c.nameRu}</td>
                  <td>{c.nameKk}</td>
                  <td><Toggle table="docSection" id={c.id} active={c.active} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      )}

      {tab === "certs" && (
      <section className="card" id="cert-types">
        <h2>{t(L, "certTypes")}</h2>
        {/* Кнопка «Добавить» наверху карточки открывает форму во всплывающем окне. */}
        <Modal id="m-list-5" title={t(L, "certTypes")} closeLabel={t(L, "close")} triggerClass="btn small add-btn" trigger={<><Plus size={16} strokeWidth={2.4} aria-hidden />{t(L, "add")}</>}>
          <ActionForm action={addCertTypeAction}>
            <div className="grid2">
              <label className="field"><span>{t(L, "name")}</span><input type="text" name="nameRu" required maxLength={200} /></label>
              <label className="field"><span>{t(L, "nameKk")}</span><input type="text" name="nameKk" maxLength={200} /></label>
              <label className="field">
                <span>{t(L, "certKind")}</span>
                <select name="kind" required>
                  {["MED", "TRAINING", "PERMIT"].map((k) => <option key={k} value={k}>{tk(L, "ck", k)}</option>)}
                </select>
              </label>
              <label className="field"><span>{t(L, "certMonths")}</span><input type="number" name="months" min={0} max={240} defaultValue={12} /></label>
            </div>
            <label className="check"><input type="checkbox" name="forAll" value="1" /><span>{t(L, "certForAll")}</span></label>
            <div className="form-actions">
              <ModalCancel label={t(L, "cancel")} />
              <button className="btn submit">{t(L, "add")}</button>
            </div>
          </ActionForm>
        </Modal>
        <p className="hint" style={{ marginTop: -6, marginBottom: 10 }}>{t(L, "certTypesHint")}</p>
        <div className="scroll">
          <table>
            <thead><tr><th>{t(L, "name")}</th><th>{t(L, "certKind")}</th><th>{t(L, "certMonths")} · {t(L, "certForAll")}</th><th /></tr></thead>
            <tbody>
              {certTypes.map((c) => (
                <tr key={c.id} className={c.active ? "" : "off"}>
                  <td>{c.nameRu}{c.nameKk && <div className="small muted">{c.nameKk}</div>}</td>
                  <td>{tk(L, "ck", c.kind)}</td>
                  <td>
                    <ActionForm action={updateCertTypeAction} className="row">
                      <input type="hidden" name="id" value={c.id} />
                      <input type="number" name="months" min={0} max={240} defaultValue={c.months} style={{ width: 80, minHeight: 38 }} aria-label={t(L, "certMonths")} />
                      <label className="row small"><input type="checkbox" name="forAll" value="1" defaultChecked={c.forAll} />{t(L, "certForAll")}</label>
                      <button className="btn ghost small">{t(L, "save")}</button>
                    </ActionForm>
                  </td>
                  <td><Toggle table="certType" id={c.id} active={c.active} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      )}

      {tab === "profs" && (
      <section className="card" id="professions">
        <h2>{t(L, "professions")}</h2>
        {/* Кнопка «Добавить» наверху карточки открывает форму во всплывающем окне. */}
        <Modal id="m-list-6" title={t(L, "professions")} closeLabel={t(L, "close")} triggerClass="btn small add-btn" trigger={<><Plus size={16} strokeWidth={2.4} aria-hidden />{t(L, "add")}</>}>
          <ActionForm action={addProfessionAction}>
            <div className="grid2">
              <label className="field"><span>{t(L, "name")}</span><input type="text" name="nameRu" required maxLength={200} /></label>
              <label className="field"><span>{t(L, "nameKk")}</span><input type="text" name="nameKk" maxLength={200} /></label>
            </div>
            <span className="small muted">{t(L, "profCerts")}</span>
            <CertChecks selected={[]} />
            <label className="check"><input type="checkbox" name="paramedic" value="1" /><span>{t(L, "profParamedic")}</span></label>
            <div className="form-actions">
              <ModalCancel label={t(L, "cancel")} />
              <button className="btn submit">{t(L, "add")}</button>
            </div>
          </ActionForm>
        </Modal>
        {search}
        <ul className="list">
          {profRows.slice(from, to).map((p) => (
            <li key={p.id} className={p.active ? "" : "off"} style={{ padding: "10px 0" }}>
              <div className="prof-row">
                <div className="prof-name">
                  <b>{docName(L, p)}</b>{p.paramedic && <> · <span className="pill blue">{t(L, "profParamedic")}</span></>}
                  <div className="small muted">
                    {p.certTypeIds.map((id) => docName(L, certTypes.find((c) => c.id === id) ?? { nameRu: "", nameKk: "" })).join(", ")}
                  </div>
                </div>
                <Toggle table="profession" id={p.id} active={p.active} />
                <Modal id={`m-prof-${p.id}`} title={docName(L, p)} closeLabel={t(L, "close")} triggerClass="icon-btn sm" trigger={<Pencil size={16} aria-label={t(L, "edit")} />}>
                  <ActionForm action={updateProfessionAction}>
                    <input type="hidden" name="id" value={p.id} />
                    <span className="small muted">{t(L, "profCerts")}</span>
                    <CertChecks selected={p.certTypeIds} />
                    <label className="check"><input type="checkbox" name="paramedic" value="1" defaultChecked={p.paramedic} /><span>{t(L, "profParamedic")}</span></label>
                    <div className="form-actions modal-foot">
                      <ModalCancel label={t(L, "cancel")} />
                      <button className="btn submit">{t(L, "save")}</button>
                    </div>
                  </ActionForm>
                </Modal>
              </div>
            </li>
          ))}
        </ul>
        {pager}
      </section>
      )}

      {tab === "settings" && (<>
      <section className="card">
        <h2>{t(L, "navBriefings")}</h2>
        <ActionForm action={setRepeatMonthsAction}>
          <label className="field">
            <span>{t(L, "brMonths")}</span>
            <input type="text" inputMode="numeric" name="months" defaultValue={months} required style={{ maxWidth: 120 }} />
          </label>
          <button className="btn">{t(L, "save")}</button>
        </ActionForm>
      </section>

      <section className="card">
        <h2>{t(L, "notifTitle")}</h2>
        <ActionForm action={setEscalationAction}>
          <label className="field">
            <span>{t(L, "escalateDays")}</span>
            <input type="text" inputMode="numeric" name="days" defaultValue={escalate} required style={{ maxWidth: 120 }} />
          </label>
          <p className="hint" style={{ marginTop: -6, marginBottom: 12 }}>{t(L, "escalateHint")}</p>
          <button className="btn">{t(L, "save")}</button>
        </ActionForm>
        {isAdmin && (
          <div style={{ marginTop: 18, paddingTop: 16, borderTop: "1px solid var(--line)" }}>
            {telegramEnabled() ? (
              <ActionForm action={setupTelegramAction}>
                <p className="hint">{t(L, "tgSetupHint")}</p>
                <button className="btn ghost small">{t(L, "tgSetup")}</button>
              </ActionForm>
            ) : (
              <p className="hint">{t(L, "tgOff")}</p>
            )}
          </div>
        )}
      </section>
      </>)}
    </>
  );
}
