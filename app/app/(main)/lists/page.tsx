import { Award, BellRing, Briefcase, Building2, CalendarCheck, ChevronRight, FolderTree, GraduationCap, HeartPulse, KeyRound, Pencil, Plus, Send, Settings, Tags, Users, X } from "lucide-react";
import Link from "next/link";
import { PageHeader, Pager, pagerLabels, SubTabs } from "@/components/ui";
import { pageOf, urlWith } from "@/lib/paging";
import { notFound } from "next/navigation";
import {
  addCategoryAction, addCertTypeAction, addDocSectionAction, addOrgAction, addProfessionAction, addUserAction, deleteUserAction, reviewSignupAction, saveSettingsAction, setupTelegramAction,
  toggleActiveAction, updateCertTypeAction, updateProfessionAction,
} from "@/app/actions";
import { attendanceEditDays, attendanceRemindOn, certSoonDays, repeatMonths } from "@/lib/db";
import { escalateAfterDays, telegramEnabled } from "@/lib/telegram";
import { Modal, ModalCancel, OpenModal } from "@/components/Modal";
import { AutoSelect } from "@/components/AutoSelect";
import { WorkerPicker } from "@/components/WorkerPicker";
import { InlineProject } from "@/components/InlineProject";
import { ActionForm } from "@/components/ActionForm";
import { requireUser } from "@/lib/auth";
import { listCategories, listCertTypes, listDocSections, listOrgs, listProfessions, listSignups, listUsers, listWorkers } from "@/lib/data";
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
  const [soonDays, editDays, remindOn] = [await certSoonDays(), await attendanceEditDays(), await attendanceRemindOn()];
  const initials = (name: string) => name.split(/\s+/).filter((x) => /^\p{L}/u.test(x)).slice(0, 2).map((x) => x[0]).join("").toUpperCase();
  const certTypes = await listCertTypes(true);
  const profs = await listProfessions(true);
  const docSections = await listDocSections(true);
  // Сотрудники для назначения документа лично: ФИО с организацией, чтобы однофамильцы различались.
  const workers = tab === "certs" ? await listWorkers(u) : [];
  // Тёзок в одной организации различаем по последним цифрам ИИН (или по номеру записи), иначе подсказка выбирает не того.
  const wkBase = (w: { fullName: string; orgName: string }) => `${w.fullName} · ${w.orgName}`;
  const wkSeen = new Map<string, number>();
  for (const w of workers) wkSeen.set(wkBase(w), (wkSeen.get(wkBase(w)) ?? 0) + 1);
  const workerLabel = (w: { id: number; fullName: string; orgName: string; iin: string }) =>
    (wkSeen.get(wkBase(w)) ?? 0) > 1 ? `${wkBase(w)} · ${w.iin ? `ИИН …${w.iin.slice(-4)}` : `№ ${w.id}`}` : wkBase(w);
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
                  <td>
                    <div className="who">
                      <span className="avatar sm" aria-hidden>{initials(x.name)}</span>
                      <div>{x.name}<div className="small muted">{x.position}</div></div>
                    </div>
                  </td>
                  <td>{x.login}</td>
                  <td>
                    {/* Роль меняется выпадающим списком прямо в строке и сохраняется сразу. */}
                    {canEditRole(x) && x.active && (signupPick.get(companyOfOrg(x.orgId)) ?? []).some((o) => o.id === x.orgId) ? (
                      <ActionForm action={reviewSignupAction} className="inline-form">
                        <input type="hidden" name="id" value={x.id} />
                        <input type="hidden" name="orgId" value={x.orgId} />
                        <input type="hidden" name="decision" value="approve" />
                        <AutoSelect key={x.role} name="role" value={x.role} label={t(L, "roleChange")}
                          options={(signupPick.get(companyOfOrg(x.orgId)) ?? []).find((o) => o.id === x.orgId)!.roles} />
                      </ActionForm>
                    ) : tk(L, "role", x.role)}
                    {x.groupWide && <div className="small muted">{t(L, "groupWide")}</div>}
                  </td>
                  <td>{x.orgName}</td>
                  <td>
                    {x.id !== u.id && (
                      <div className="row-actions tight">
                        <Toggle table="user" id={x.id} active={x.active} />
                        {canEditRole(x) && (
                          <OpenModal target="m-user-del" values={{ id: x.id, title: `${x.name} · ${x.login}` }} className="icon-btn danger" title={t(L, "userDelete")}>
                            <X size={18} aria-label={t(L, "userDelete")} />
                          </OpenModal>
                        )}
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {pager}
        <Modal id="m-user-del" title={t(L, "userDelete")} closeLabel={t(L, "close")}>
          <ActionForm action={deleteUserAction}>
            <input type="hidden" name="id" />
            <label className="field"><span>{t(L, "user")}</span><input type="text" name="title" readOnly tabIndex={-1} /></label>
            <p className="hint">{t(L, "userDeleteHint")}</p>
            <div className="form-actions modal-foot">
              <ModalCancel label={t(L, "cancel")} />
              <button className="btn danger"><X size={18} aria-hidden />{t(L, "userDelete")}</button>
            </div>
          </ActionForm>
        </Modal>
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
        <datalist id="wk-all">{workers.map((w) => <option key={w.id} value={workerLabel(w)} data-id={w.id} />)}</datalist>
        <ul className="dir-list">
          {certTypes.map((c) => {
            const forProfs = profs.filter((p) => p.active && p.certTypeIds.includes(c.id));
            const personal = workers.filter((w) => w.extraCertIds.includes(c.id));
            return (
              <li key={c.id} className={c.active ? "" : "off"}>
                <span className={`dir-ico ${c.kind === "MED" ? "red" : c.kind === "TRAINING" ? "blue" : ""}`} aria-hidden>
                  {c.kind === "MED" ? <HeartPulse size={18} /> : c.kind === "TRAINING" ? <GraduationCap size={18} /> : <Award size={18} />}
                </span>
                <div className="dir-main">
                  <b>{docName(L, c)}</b>
                  <div className="small muted">{tk(L, "ck", c.kind)} · {c.months ? `${c.months} ${t(L, "unitMonths")}` : t(L, "wkNoLimit")}</div>
                </div>
                <div className="dir-tags" data-label={t(L, "certWho")}>
                  {c.forAll ? <span className="pill green">{t(L, "certWhoAll")}</span>
                    : <>
                        {forProfs.map((p) => <span key={p.id} className="pill">{docName(L, p)}</span>)}
                        {personal.slice(0, 3).map((w) => <span key={w.id} className="pill blue">{w.fullName}</span>)}
                        {personal.length > 3 && <span className="pill blue">+{personal.length - 3}</span>}
                        {forProfs.length + personal.length === 0 && <span className="small muted">{t(L, "certWhoNone")}</span>}
                      </>}
                </div>
                <div className="row-actions tight">
                  <Modal id={`m-cert-${c.id}`} title={docName(L, c)} closeLabel={t(L, "close")} triggerClass="icon-btn sm" trigger={<Pencil size={16} aria-label={t(L, "edit")} />}>
                    <ActionForm action={updateCertTypeAction}>
                      <input type="hidden" name="id" value={c.id} />
                      <input type="hidden" name="withProfs" value="1" />
                      <label className="field"><span>{t(L, "certMonths")}</span><input type="number" name="months" min={0} max={240} defaultValue={c.months} style={{ maxWidth: 140 }} /></label>
                      <label className="check"><input type="checkbox" name="forAll" value="1" defaultChecked={c.forAll} /><span>{t(L, "certForAll")}</span></label>
                      <div className="field">
                        <span>{t(L, "certWhoProfs")}</span>
                        <div className="chips">
                          {profs.filter((p) => p.active).map((p) => (
                            <label key={p.id} className="chip">
                              <input type="checkbox" name="professions" value={p.id} defaultChecked={p.certTypeIds.includes(c.id)} />
                              <span>{docName(L, p)}</span>
                            </label>
                          ))}
                        </div>
                      </div>
                      <div className="field">
                        <span>{t(L, "certWhoWorkers")}</span>
                        <input type="hidden" name="withWorkers" value="1" />
                        <WorkerPicker listId="wk-all" name="workers" placeholder={t(L, "certWorkerFind")} removeLabel={t(L, "ppeDelete")}
                          selected={personal.map((w) => ({ id: w.id, label: workerLabel(w) }))} />
                        <p className="hint">{t(L, "certWorkersHint")}</p>
                      </div>
                      <div className="form-actions modal-foot">
                        <ModalCancel label={t(L, "cancel")} />
                        <button className="btn submit">{t(L, "save")}</button>
                      </div>
                    </ActionForm>
                  </Modal>
                  <Toggle table="certType" id={c.id} active={c.active} />
                </div>
              </li>
            );
          })}
        </ul>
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
        <ul className="dir-list">
          {profRows.slice(from, to).map((p) => (
            <li key={p.id} className={p.active ? "" : "off"}>
              <span className={`dir-ico ${p.paramedic ? "red" : ""}`} aria-hidden>{p.paramedic ? <HeartPulse size={18} /> : <Briefcase size={18} />}</span>
              <div className="dir-main">
                <b>{docName(L, p)}</b>{p.paramedic && <span className="pill blue" style={{ marginLeft: 8 }}>{t(L, "profParamedic")}</span>}
                <div className="small muted">{t(L, "profWorkers")}: {p.workers}</div>
              </div>
              <div className="dir-tags" data-label={t(L, "profCerts")}>
                {p.certTypeIds.length
                  ? p.certTypeIds.map((id) => certTypes.find((c) => c.id === id)).filter((c) => !!c).map((c) => <span key={c.id} className="pill">{docName(L, c)}</span>)
                  : <span className="small muted">{t(L, "profNoCerts")}</span>}
              </div>
              <div className="row-actions tight">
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
                <Toggle table="profession" id={p.id} active={p.active} />
              </div>
            </li>
          ))}
        </ul>
        {pager}
      </section>
      )}

      {tab === "settings" && (
      <section className="card set-card">
        <ActionForm action={saveSettingsAction}>
          <h3 className="set-h"><GraduationCap size={17} aria-hidden />{t(L, "navBriefings")}</h3>
          <label className="set-row">
            <span className="set-text"><b>{t(L, "setRepeat")}</b><span className="small muted">{t(L, "setRepeatHint")}</span></span>
            <span className="set-ctl"><input type="number" name="months" min={1} max={36} defaultValue={months} required />{t(L, "unitMonths")}</span>
          </label>

          <h3 className="set-h"><Award size={17} aria-hidden />{t(L, "setGroupDocs")}</h3>
          <label className="set-row">
            <span className="set-text"><b>{t(L, "setCertSoon")}</b><span className="small muted">{t(L, "setCertSoonHint")}</span></span>
            <span className="set-ctl"><input type="number" name="certSoon" min={1} max={180} defaultValue={soonDays} required />{t(L, "unitDays")}</span>
          </label>
          <Link href="/lists?tab=certs" className="set-row link-row">
            <span className="set-text"><b>{t(L, "listsTabCerts")}</b><span className="small muted">{t(L, "setCertsLink")}</span></span>
            <ChevronRight size={18} aria-hidden />
          </Link>

          <h3 className="set-h"><CalendarCheck size={17} aria-hidden />{t(L, "setGroupAtt")}</h3>
          <label className="set-row">
            <span className="set-text"><b>{t(L, "setEditDays")}</b><span className="small muted">{t(L, "setEditDaysHint")}</span></span>
            <span className="set-ctl"><input type="number" name="editDays" min={0} max={60} defaultValue={editDays} required />{t(L, "unitDays")}</span>
          </label>
          <label className="set-row">
            <span className="set-text"><b>{t(L, "setRemind")}</b><span className="small muted">{t(L, "setRemindHint")}</span></span>
            <span className="set-ctl"><input type="checkbox" className="switch" name="remind" value="1" defaultChecked={remindOn} /></span>
          </label>

          <h3 className="set-h"><BellRing size={17} aria-hidden />{t(L, "notifTitle")}</h3>
          <label className="set-row">
            <span className="set-text"><b>{t(L, "setEscalate")}</b><span className="small muted">{t(L, "escalateHint")}</span></span>
            <span className="set-ctl"><input type="number" name="days" min={1} max={60} defaultValue={escalate} required />{t(L, "unitDays")}</span>
          </label>

          <div className="form-actions">
            <button type="reset" className="btn ghost">{t(L, "cancel")}</button>
            <button className="btn submit">{t(L, "save")}</button>
          </div>
        </ActionForm>

        <h3 className="set-h"><KeyRound size={17} aria-hidden />{t(L, "setGroupAccess")}</h3>
        <Link href="/access" className="set-row link-row">
          <span className="set-text"><b>{t(L, "accTitle")}</b><span className="small muted">{t(L, "setAccessHint")}</span></span>
          <ChevronRight size={18} aria-hidden />
        </Link>
        {isAdmin && (
          <div className="set-row">
            <span className="set-text"><b><Send size={15} aria-hidden style={{ verticalAlign: -2, marginRight: 6 }} />{t(L, "setTg")}</b><span className="small muted">{telegramEnabled() ? t(L, "tgSetupHint") : t(L, "tgOff")}</span></span>
            {telegramEnabled() && (
              <ActionForm action={setupTelegramAction} className="set-ctl">
                <button className="btn ghost small">{t(L, "tgSetup")}</button>
              </ActionForm>
            )}
          </div>
        )}
      </section>
      )}
    </>
  );
}
