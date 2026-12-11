import { q, repeatMonths, todayKz, type Q, type Row } from "./db";
import {
  canAcknowledge, canIssue, canManagePpe, canSeeHotwork, canReview, canSeeBriefing, canSeeItem, canSubmitFix, isOverdue, nextRepeatDue,
  type Actor, type BriefingType, type HotworkKind, type OrgKind, type Role, type Status,
} from "./rules";

export interface Org {
  id: number;
  name: string;
  kind: OrgKind;
  parentId: number | null;
  note: string;
  active: boolean;
}

export interface Category {
  id: number;
  nameRu: string;
  nameKk: string;
  active: boolean;
}

export interface Item {
  id: number;
  number: string | null;
  status: Status;
  reporterId: number;
  reporterName: string;
  companyId: number;
  companyName: string;
  targetOrgId: number;
  targetOrgName: string;
  categoryId: number;
  categoryRu: string;
  categoryKk: string;
  place: string;
  description: string;
  basis: string;
  measures: string;
  due: string | null;
  immediate: boolean;
  stopWork: boolean;
  createdAt: string;
  issuedAt: string | null;
  issuedByName: string | null;
  closedAt: string | null;
  overdue: boolean;
}

export interface UserRow {
  id: number;
  login: string;
  name: string;
  position: string;
  role: Role;
  orgId: number;
  orgName: string;
  groupWide: boolean;
  active: boolean;
}

export async function listOrgs(includeInactive = false): Promise<Org[]> {
  const rows = await q(`SELECT * FROM org ${includeInactive ? "" : "WHERE active = 1"} ORDER BY kind, name`);
  return rows.map((r) => ({
    id: r.id as number,
    name: r.name as string,
    kind: r.kind as OrgKind,
    parentId: (r.parent_id as number | null) ?? null,
    note: r.note as string,
    active: !!r.active,
  }));
}

export async function getOrg(id: number): Promise<Org | undefined> {
  if (!Number.isInteger(id)) return undefined;
  return (await listOrgs(true)).find((o) => o.id === id);
}

export async function listCategories(includeInactive = false): Promise<Category[]> {
  const rows = await q(`SELECT * FROM category ${includeInactive ? "" : "WHERE active = 1"} ORDER BY id`);
  return rows.map((r) => ({
    id: r.id as number,
    nameRu: r.name_ru as string,
    nameKk: r.name_kk as string,
    active: !!r.active,
  }));
}

export async function listUsers(): Promise<UserRow[]> {
  const rows = await q(`SELECT u.*, o.name AS org_name FROM users u JOIN org o ON o.id = u.org_id ORDER BY o.name, u.name`);
  return rows.map((r) => ({
    id: r.id as number,
    login: r.login as string,
    name: r.name as string,
    position: r.position as string,
    role: r.role as Role,
    orgId: r.org_id as number,
    orgName: r.org_name as string,
    groupWide: !!r.group_wide,
    active: !!r.active,
  }));
}

const ITEM_SQL = `
  SELECT i.*, r.name AS reporter_name, c.name AS company_name, t.name AS target_name,
         cat.name_ru AS cat_ru, cat.name_kk AS cat_kk, ib.name AS issued_by_name
  FROM item i
  JOIN users r ON r.id = i.reporter_id
  JOIN org c ON c.id = i.company_id
  JOIN org t ON t.id = i.target_org_id
  JOIN category cat ON cat.id = i.category_id
  LEFT JOIN users ib ON ib.id = i.issued_by`;

function toItem(r: Row, today: string): Item {
  const status = r.status as Status;
  const due = (r.due as string | null) ?? null;
  return {
    id: r.id as number,
    number: (r.number as string | null) ?? null,
    status,
    reporterId: r.reporter_id as number,
    reporterName: r.reporter_name as string,
    companyId: r.company_id as number,
    companyName: r.company_name as string,
    targetOrgId: r.target_org_id as number,
    targetOrgName: r.target_name as string,
    categoryId: r.category_id as number,
    categoryRu: r.cat_ru as string,
    categoryKk: r.cat_kk as string,
    place: r.place as string,
    description: r.description as string,
    basis: r.basis as string,
    measures: r.measures as string,
    due,
    immediate: !!r.immediate,
    stopWork: !!r.stop_work,
    createdAt: r.created_at as string,
    issuedAt: (r.issued_at as string | null) ?? null,
    issuedByName: (r.issued_by_name as string | null) ?? null,
    closedAt: (r.closed_at as string | null) ?? null,
    overdue: isOverdue({ status, due }, today),
  };
}

/** Все записи, которые пользователь вправе видеть. Единственная точка выдачи списков. */
export async function listItems(a: Actor): Promise<Item[]> {
  const today = todayKz();
  const rows = await q(`${ITEM_SQL} ORDER BY i.id DESC`);
  return rows.map((r) => toItem(r, today)).filter((it) => canSeeItem(a, it));
}

/** Запись по номеру, только если пользователь вправе её видеть. */
export async function getItem(a: Actor, id: number): Promise<Item | null> {
  if (!Number.isInteger(id)) return null;
  const [r] = await q(`${ITEM_SQL} WHERE i.id = ?`, [id]);
  if (!r) return null;
  const it = toItem(r, todayKz());
  return canSeeItem(a, it) ? it : null;
}

export function needsMyAction(a: Actor, it: Item): boolean {
  return canIssue(a, it) || canAcknowledge(a, it) || canSubmitFix(a, it) || canReview(a, it);
}

export interface Photo {
  id: string;
  kind: "BEFORE" | "AFTER";
}
export function listPhotos(itemId: number): Promise<Photo[]> {
  return q<Photo>("SELECT id, kind FROM photo WHERE item_id = ? ORDER BY created_at, id", [itemId]);
}

export interface EventRow {
  id: number;
  type: string;
  comment: string;
  signature: string | null;
  createdAt: string;
  userName: string;
  userPosition: string;
  orgName: string;
}
export async function listEvents(itemId: number): Promise<EventRow[]> {
  const rows = await q(
    `SELECT e.*, u.name AS user_name, u.position AS user_position, o.name AS org_name
     FROM event e JOIN users u ON u.id = e.user_id JOIN org o ON o.id = u.org_id
     WHERE e.item_id = ? ORDER BY e.id`,
    [itemId]
  );
  return rows.map((r) => ({
    id: r.id as number,
    type: r.type as string,
    comment: r.comment as string,
    signature: (r.signature as string | null) ?? null,
    createdAt: r.created_at as string,
    userName: r.user_name as string,
    userPosition: r.user_position as string,
    orgName: r.org_name as string,
  }));
}

// ---------- Инструктажи ----------

export interface Briefing {
  id: number;
  type: BriefingType;
  status: "OPEN" | "CLOSED";
  orgId: number;
  orgName: string;
  companyId: number;
  conductorId: number;
  conductorName: string;
  conductorPosition: string;
  topic: string;
  reason: string;
  place: string;
  heldOn: string;
  closedAt: string | null;
  conductorSignature: string | null;
  attendees: number;
  videoId: string | null;
  videoUrl: string | null;
}

const BRIEFING_SQL = `
  SELECT b.*, o.name AS org_name, u.name AS conductor_name, u.position AS conductor_position,
         (SELECT COUNT(*)::int FROM briefing_attendee a WHERE a.briefing_id = b.id) AS attendees
  FROM briefing b JOIN org o ON o.id = b.org_id JOIN users u ON u.id = b.conductor_id`;

function toBriefing(r: Row): Briefing {
  return {
    id: r.id as number,
    type: r.type as BriefingType,
    status: r.status as "OPEN" | "CLOSED",
    orgId: r.org_id as number,
    orgName: r.org_name as string,
    companyId: r.company_id as number,
    conductorId: r.conductor_id as number,
    conductorName: r.conductor_name as string,
    conductorPosition: r.conductor_position as string,
    topic: r.topic as string,
    reason: r.reason as string,
    place: r.place as string,
    heldOn: r.held_on as string,
    closedAt: (r.closed_at as string | null) ?? null,
    conductorSignature: (r.conductor_signature as string | null) ?? null,
    attendees: r.attendees as number,
    videoId: (r.video_id as string | null) ?? null,
    videoUrl: (r.video_url as string | null) ?? null,
  };
}

/** Журнал инструктажей, только записи, которые пользователь вправе видеть. */
export async function listBriefings(a: Actor): Promise<Briefing[]> {
  const rows = await q(`${BRIEFING_SQL} ORDER BY b.held_on DESC, b.id DESC`);
  return rows.map(toBriefing).filter((b) => canSeeBriefing(a, b));
}

export async function getBriefing(a: Actor, id: number): Promise<Briefing | null> {
  if (!Number.isInteger(id)) return null;
  const [r] = await q(`${BRIEFING_SQL} WHERE b.id = ?`, [id]);
  if (!r) return null;
  const b = toBriefing(r);
  return canSeeBriefing(a, b) ? b : null;
}

export interface Attendee {
  id: number;
  fullName: string;
  position: string;
  signature: string;
  signedAt: string;
}
export async function listAttendees(briefingId: number): Promise<Attendee[]> {
  const rows = await q("SELECT * FROM briefing_attendee WHERE briefing_id = ? ORDER BY id", [briefingId]);
  return rows.map((r) => ({
    id: r.id as number,
    fullName: r.full_name as string,
    position: r.position as string,
    signature: r.signature as string,
    signedAt: r.signed_at as string,
  }));
}

export interface RepeatDue {
  orgName: string;
  last: string;
  due: string;
  overdue: boolean;
  soon: boolean;
}
/** По каждой организации: когда был последний первичный или повторный инструктаж и когда нужен следующий. */
export async function repeatSchedule(briefings: Briefing[]): Promise<RepeatDue[]> {
  const months = await repeatMonths();
  const today = todayKz();
  const soonLimit = nextRepeatDue(today, 1);
  const last = new Map<string, string>();
  for (const b of briefings) {
    if (b.status !== "CLOSED" || (b.type !== "REPEAT" && b.type !== "PRIMARY")) continue;
    if (!last.has(b.orgName) || last.get(b.orgName)! < b.heldOn) last.set(b.orgName, b.heldOn);
  }
  return [...last]
    .map(([orgName, l]) => {
      const due = nextRepeatDue(l, months);
      return { orgName, last: l, due, overdue: due < today, soon: due >= today && due <= soonLimit };
    })
    .sort((x, y) => x.due.localeCompare(y.due));
}

// ---------- СИЗ ----------

export interface PpeRow {
  id: number;
  orgId: number;
  orgName: string;
  name: string;
  unit: string;
  minQty: number;
  received: number;
  issued: number;
  stock: number;
  low: boolean;
}

/** Остатки СИЗ по организациям, доступным пользователю. Внутри транзакции передаётся её запрос. */
export async function listPpe(a: Actor, query: Q = q): Promise<PpeRow[]> {
  const orgRows = await query<{ id: number; kind: OrgKind; parent_id: number | null }>("SELECT id, kind, parent_id FROM org");
  const orgs = new Map(orgRows.map((o) => [o.id, { id: o.id, kind: o.kind, parentId: o.parent_id ?? null }]));
  const rows = await query(
    `SELECT p.*, o.name AS org_name,
            COALESCE((SELECT SUM(qty) FROM ppe_move m WHERE m.ppe_id = p.id AND m.kind = 'IN'), 0)::int AS received,
            COALESCE((SELECT SUM(qty) FROM ppe_move m WHERE m.ppe_id = p.id AND m.kind = 'OUT'), 0)::int AS issued
     FROM ppe p JOIN org o ON o.id = p.org_id WHERE p.active = 1 ORDER BY o.name, p.name`
  );
  return rows
    .filter((r) => {
      const o = orgs.get(r.org_id as number);
      return !!o && canManagePpe(a, o);
    })
    .map((r) => {
      const stock = (r.received as number) - (r.issued as number);
      return {
        id: r.id as number,
        orgId: r.org_id as number,
        orgName: r.org_name as string,
        name: r.name as string,
        unit: r.unit as string,
        minQty: r.min_qty as number,
        received: r.received as number,
        issued: r.issued as number,
        stock,
        low: stock <= (r.min_qty as number),
      };
    });
}

export interface PpeIssue {
  id: number;
  ppeId: number;
  ppeName: string;
  unit: string;
  orgName: string;
  qty: number;
  recipientName: string;
  recipientPosition: string;
  signature: string | null;
  note: string;
  issuedBy: string;
  createdAt: string;
}

/** Кому и что выдано, только по складам, доступным пользователю. */
export async function listPpeIssues(ppe: PpeRow[]): Promise<PpeIssue[]> {
  const allowed = new Map(ppe.map((p) => [p.id, p]));
  const rows = await q(
    `SELECT m.*, u.name AS user_name FROM ppe_move m JOIN users u ON u.id = m.user_id
     WHERE m.kind = 'OUT' ORDER BY m.id DESC`
  );
  return rows
    .filter((r) => allowed.has(r.ppe_id as number))
    .map((r) => {
      const p = allowed.get(r.ppe_id as number)!;
      return {
        id: r.id as number,
        ppeId: p.id,
        ppeName: p.name,
        unit: p.unit,
        orgName: p.orgName,
        qty: r.qty as number,
        recipientName: r.recipient_name as string,
        recipientPosition: r.recipient_position as string,
        signature: (r.signature as string | null) ?? null,
        note: r.note as string,
        issuedBy: r.user_name as string,
        createdAt: r.created_at as string,
      };
    });
}

// ---------- Акт о нарушении ----------

export interface Act {
  id: number;
  itemId: number;
  actDate: string;
  actTime: string;
  authorName: string;
  authorPosition: string;
  violator: string;
  body: string;
  explanation: string;
  authorSignature: string;
  violatorSignature: string | null;
  violatorSignedAt: string | null;
  repName: string;
  repSignature: string | null;
  repSignedAt: string | null;
  createdAt: string;
}

/** Акт по записи о нарушении. Права на саму запись проверяет вызывающий через getItem. */
export async function getAct(itemId: number): Promise<Act | null> {
  const [r] = await q(
    `SELECT a.*, u.name AS author_name, u.position AS author_position
     FROM act a JOIN users u ON u.id = a.author_id WHERE a.item_id = ?`,
    [itemId]
  );
  if (!r) return null;
  return {
    id: r.id as number,
    itemId: r.item_id as number,
    actDate: r.act_date as string,
    actTime: r.act_time as string,
    authorName: r.author_name as string,
    authorPosition: r.author_position as string,
    violator: r.violator as string,
    body: r.body as string,
    explanation: r.explanation as string,
    authorSignature: r.author_signature as string,
    violatorSignature: (r.violator_signature as string | null) ?? null,
    violatorSignedAt: (r.violator_signed_at as string | null) ?? null,
    repName: r.rep_name as string,
    repSignature: (r.rep_signature as string | null) ?? null,
    repSignedAt: (r.rep_signed_at as string | null) ?? null,
    createdAt: r.created_at as string,
  };
}

// ---------- Заявки на огневые и газоопасные работы ----------

export interface Hotwork {
  id: number;
  workDate: string;
  kind: HotworkKind;
  orgId: number;
  orgName: string;
  companyId: number;
  place: string;
  timeFrom: string;
  responsible: string;
  createdBy: number;
  createdByName: string;
}

function toHotwork(r: Row): Hotwork {
  return {
    id: r.id as number,
    workDate: r.work_date as string,
    kind: r.kind as HotworkKind,
    orgId: r.org_id as number,
    orgName: r.org_name as string,
    companyId: r.company_id as number,
    place: r.place as string,
    timeFrom: r.time_from as string,
    responsible: r.responsible as string,
    createdBy: r.created_by as number,
    createdByName: r.created_by_name as string,
  };
}

const HOTWORK_SQL = `
  SELECT h.*, o.name AS org_name, u.name AS created_by_name
  FROM hotwork h JOIN org o ON o.id = h.org_id JOIN users u ON u.id = h.created_by
  WHERE h.cancelled = 0`;

/** Действующие заявки на дату, которые пользователь вправе видеть. */
export async function listHotworks(a: Actor, date: string): Promise<Hotwork[]> {
  const rows = await q(`${HOTWORK_SQL} AND h.work_date = ? ORDER BY h.time_from, h.id`, [date]);
  return rows.map(toHotwork).filter((h) => canSeeHotwork(a, h));
}

export async function getHotwork(a: Actor, id: number): Promise<Hotwork | null> {
  if (!Number.isInteger(id)) return null;
  const [r] = await q(`${HOTWORK_SQL} AND h.id = ?`, [id]);
  if (!r) return null;
  const h = toHotwork(r);
  return canSeeHotwork(a, h) ? h : null;
}

// ---------- Личная карточка ----------

export interface MyBriefing {
  id: number;
  type: BriefingType;
  topic: string;
  heldOn: string;
}
export interface MyPpe {
  id: number;
  name: string;
  qty: number;
  unit: string;
  createdAt: string;
}

const sameName = (a: string, b: string) => a.trim().toLowerCase().replace(/\s+/g, " ") === b.trim().toLowerCase().replace(/\s+/g, " ");

/** Инструктажи, в журнале которых расписался человек с таким же Ф.И.О. из той же организации. */
export async function listMyBriefings(u: { name: string; orgId: number }): Promise<MyBriefing[]> {
  const rows = await q(
    `SELECT b.id, b.type, b.topic, b.held_on, a.full_name
     FROM briefing_attendee a JOIN briefing b ON b.id = a.briefing_id
     WHERE b.org_id = ? ORDER BY b.held_on DESC, b.id DESC`,
    [u.orgId]
  );
  return rows
    .filter((r) => sameName(r.full_name as string, u.name))
    .map((r) => ({ id: r.id as number, type: r.type as BriefingType, topic: r.topic as string, heldOn: r.held_on as string }));
}

/** СИЗ, выданные человеку с таким же Ф.И.О. в его организации. */
export async function listMyPpe(u: { name: string; orgId: number }): Promise<MyPpe[]> {
  const rows = await q(
    `SELECT m.id, m.qty, m.created_at, m.recipient_name, p.name, p.unit
     FROM ppe_move m JOIN ppe p ON p.id = m.ppe_id
     WHERE m.kind = 'OUT' AND p.org_id = ? ORDER BY m.id DESC`,
    [u.orgId]
  );
  return rows
    .filter((r) => sameName(r.recipient_name as string, u.name))
    .map((r) => ({
      id: r.id as number, name: r.name as string, qty: r.qty as number, unit: r.unit as string, createdAt: r.created_at as string,
    }));
}

// ---------- База инструкций заказчика ----------

export interface DocSection {
  id: number;
  nameRu: string;
  nameKk: string;
  active: boolean;
}

export interface DocFile {
  fileId: string | null;
  fileMime: string | null;
  fileName: string | null;
  fileSize: number | null;
  link: string | null;
}

export interface Doc extends DocFile {
  id: number;
  sectionId: number;
  sectionRu: string;
  sectionKk: string;
  code: string;
  title: string;
  issuer: string;
  edition: string;
  effectiveOn: string | null;
  reviewOn: string | null;
  summary: string;
  archived: boolean;
  createdByName: string;
  createdAt: string;
  updatedByName: string | null;
  updatedAt: string | null;
}

export interface DocVersion extends DocFile {
  id: number;
  edition: string;
  effectiveOn: string | null;
  replacedByName: string;
  replacedAt: string;
}

const fileOf = (r: Row): DocFile => ({
  fileId: (r.file_id as string | null) ?? null,
  fileMime: (r.file_mime as string | null) ?? null,
  fileName: (r.file_name as string | null) ?? null,
  fileSize: (r.file_size as number | null) ?? null,
  link: (r.link as string | null) ?? null,
});

export async function listDocSections(includeInactive = false): Promise<DocSection[]> {
  const rows = await q(`SELECT * FROM doc_section ${includeInactive ? "" : "WHERE active = 1"} ORDER BY id`);
  return rows.map((r) => ({ id: r.id as number, nameRu: r.name_ru as string, nameKk: r.name_kk as string, active: !!r.active }));
}

const DOC_SQL = `
  SELECT d.*, s.name_ru AS section_ru, s.name_kk AS section_kk, c.name AS created_by_name, e.name AS updated_by_name
  FROM doc d JOIN doc_section s ON s.id = d.section_id
  JOIN users c ON c.id = d.created_by LEFT JOIN users e ON e.id = d.updated_by`;

function toDoc(r: Row): Doc {
  return {
    ...fileOf(r),
    id: r.id as number,
    sectionId: r.section_id as number,
    sectionRu: r.section_ru as string,
    sectionKk: r.section_kk as string,
    code: r.code as string,
    title: r.title as string,
    issuer: r.issuer as string,
    edition: r.edition as string,
    effectiveOn: (r.effective_on as string | null) ?? null,
    reviewOn: (r.review_on as string | null) ?? null,
    summary: r.summary as string,
    archived: !!r.archived,
    createdByName: r.created_by_name as string,
    createdAt: r.created_at as string,
    updatedByName: (r.updated_by_name as string | null) ?? null,
    updatedAt: (r.updated_at as string | null) ?? null,
  };
}

/** База открыта всем пользователям платформы, поэтому отбора по доступу здесь нет. */
export async function listDocs(): Promise<Doc[]> {
  const rows = await q(`${DOC_SQL} ORDER BY d.archived, s.id, d.code, d.title`);
  return rows.map(toDoc);
}

export async function getDoc(id: number): Promise<Doc | null> {
  if (!Number.isInteger(id)) return null;
  const [r] = await q(`${DOC_SQL} WHERE d.id = ?`, [id]);
  return r ? toDoc(r) : null;
}

export async function listDocVersions(docId: number): Promise<DocVersion[]> {
  const rows = await q(
    `SELECT v.*, u.name AS replaced_by_name FROM doc_version v JOIN users u ON u.id = v.replaced_by
     WHERE v.doc_id = ? ORDER BY v.id DESC`,
    [docId]
  );
  return rows.map((r) => ({
    ...fileOf(r),
    id: r.id as number,
    edition: r.edition as string,
    effectiveOn: (r.effective_on as string | null) ?? null,
    replacedByName: r.replaced_by_name as string,
    replacedAt: r.replaced_at as string,
  }));
}

/** Короткая ссылка на документ для поля «Основание»: номер и название. */
export const docRef = (d: Pick<Doc, "code" | "title">) => (d.code ? `${d.code} «${d.title}»` : `«${d.title}»`);

/** Действующие документы базы, номер которых упомянут в тексте (например, в основании предписания). */
export async function docsMentionedIn(text: string): Promise<Doc[]> {
  const low = text.toLowerCase();
  if (!low.trim()) return [];
  return (await listDocs()).filter((d) => !d.archived && d.code.length >= 3 && low.includes(d.code.toLowerCase()));
}
