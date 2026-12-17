import { idxList, KG_CATEGORIES, KG_TYPES, type Korgau, type YesNo } from "./korgau";
import { certSoonDays, q, repeatMonths, todayKz, type Q, type Row } from "./db";
import {
  canManageWorkers, workerCertStates, worstState, type CertState,
  canAcknowledge, canIssue, canManagePpe, canSeeHotwork, canSeePermit, canReview, canSeeBriefing, canSeeItem, canSubmitFix, isOverdue, nextRepeatDue,
  APPROVERS, WORK_TYPES, type AnnexKind, type Approver, type WorkType,
  type Actor, type BriefingType, type FeedbackStatus, type HotworkKind, type NewsKind, type OrgKind, type PermitKind, type PermitStatus, type PermitStep, type Role, type Status,
} from "./rules";

export interface Org {
  id: number;
  name: string;
  kind: OrgKind;
  parentId: number | null;
  note: string;
  /** Проект, на котором работает организация (свободный текст, подсказки из уже введённых). */
  project: string;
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
  reporterOrgId: number;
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
  /** Полное основание: пункты из базы инструкций и текст, дописанный инженером ТБ. */
  basis: string;
  /** Только текст, дописанный инженером ТБ вручную. */
  basisNote: string;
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
    project: (r.project as string | null) ?? "",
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
  const rows = await q(`SELECT u.*, o.name AS org_name FROM users u JOIN org o ON o.id = u.org_id WHERE u.pending = 0 AND u.removed = 0 ORDER BY o.name, u.name`);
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

export interface SignupRow {
  id: number; email: string; name: string; position: string; phone: string; role: Role; requestedRole: Role;
  orgId: number; orgName: string; companyId: number; createdAt: string;
}

/** Запросы роли от зарегистрировавшихся. companyId: компания группы, к которой относится организация. */
export async function listSignups(): Promise<SignupRow[]> {
  const rows = await q(
    `SELECT u.*, o.name AS org_name, CASE WHEN o.kind = 'GROUP_COMPANY' THEN o.id ELSE o.parent_id END AS company_id
     FROM users u JOIN org o ON o.id = u.org_id
     WHERE u.requested_role IS NOT NULL AND u.active = 1 AND u.removed = 0 ORDER BY u.created_at`
  );
  return rows.map((r) => ({
    id: r.id as number,
    email: r.login as string,
    name: r.name as string,
    position: r.position as string,
    phone: r.phone as string,
    role: r.role as Role,
    requestedRole: r.requested_role as Role,
    orgId: r.org_id as number,
    orgName: r.org_name as string,
    companyId: r.company_id as number,
    createdAt: (r.created_at as string) ?? "",
  }));
}

const ITEM_SQL = `
  SELECT i.*, r.name AS reporter_name, r.org_id AS reporter_org_id, c.name AS company_name, t.name AS target_name,
         cat.name_ru AS cat_ru, cat.name_kk AS cat_kk, ib.name AS issued_by_name,
         (SELECT string_agg(ic.ref, '; ' ORDER BY ic.pos) FROM item_clause ic WHERE ic.item_id = i.id) AS clause_refs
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
    reporterOrgId: r.reporter_org_id as number,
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
    basis: [r.clause_refs as string | null, r.basis as string].filter(Boolean).join("; "),
    basisNote: r.basis as string,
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
  active: boolean;
  received: number;
  issued: number;
  writtenOff: number;
  /** Сейчас у субподрядчиков: передано минус возвращено. */
  lent: number;
  stock: number;
  low: boolean;
}

/**
 * Остатки СИЗ по организациям, доступным пользователю. Внутри транзакции передаётся её запрос.
 * Остаток = приход + возврат − выдача − списание − передача.
 * withArchived: вместе с удалёнными позициями, чтобы журналы не теряли их историю.
 */
export async function listPpe(a: Actor, query: Q = q, withArchived = false): Promise<PpeRow[]> {
  const orgRows = await query<{ id: number; kind: OrgKind; parent_id: number | null }>("SELECT id, kind, parent_id FROM org");
  const orgs = new Map(orgRows.map((o) => [o.id, { id: o.id, kind: o.kind, parentId: o.parent_id ?? null }]));
  const sum = (kind: string) => `COALESCE((SELECT SUM(qty) FROM ppe_move m WHERE m.ppe_id = p.id AND m.kind = '${kind}' AND m.removed = 0), 0)::int`;
  const rows = await query(
    `SELECT p.*, o.name AS org_name, ${sum("IN")} AS received, ${sum("OUT")} AS issued, ${sum("WRITEOFF")} AS written_off,
            ${sum("LEND")} AS lent_total, ${sum("RETURN")} AS returned
     FROM ppe p JOIN org o ON o.id = p.org_id ${withArchived ? "" : "WHERE p.active = 1"} ORDER BY o.name, p.name`
  );
  return rows
    .filter((r) => {
      const o = orgs.get(r.org_id as number);
      return !!o && canManagePpe(a, o);
    })
    .map((r) => {
      const n = (k: string) => r[k] as number;
      const lent = n("lent_total") - n("returned");
      const stock = n("received") + n("returned") - n("issued") - n("written_off") - n("lent_total");
      return {
        id: r.id as number,
        orgId: r.org_id as number,
        orgName: r.org_name as string,
        name: r.name as string,
        unit: r.unit as string,
        minQty: r.min_qty as number,
        active: !!r.active,
        received: n("received"),
        issued: n("issued"),
        writtenOff: n("written_off"),
        lent,
        stock,
        low: stock <= (r.min_qty as number),
      };
    });
}

export type PpeMoveKind = "IN" | "OUT" | "WRITEOFF" | "LEND" | "RETURN";

export interface PpeMove {
  id: number;
  kind: PpeMoveKind;
  ppeId: number;
  ppeName: string;
  unit: string;
  orgName: string;
  qty: number;
  recipientName: string;
  recipientPosition: string;
  signature: string | null;
  note: string;
  reason: string;
  docNo: string;
  toOrgId: number | null;
  toOrgName: string;
  dateFrom: string | null;
  dateTo: string | null;
  lendId: number | null;
  workerId: number | null;
  editedAt: string | null;
  /** Для передачи: сколько уже вернули. */
  returned: number;
  issuedBy: string;
  createdAt: string;
}
export type PpeIssue = PpeMove;

/** Движения по складам, доступным пользователю, новые сверху. kinds пустой, значит все виды. */
export async function listPpeMoves(ppe: PpeRow[], kinds: PpeMoveKind[] = [], ppeId?: number): Promise<PpeMove[]> {
  const allowed = new Map(ppe.map((p) => [p.id, p]));
  const where: string[] = ["m.removed = 0"];
  const args: unknown[] = [];
  if (kinds.length) where.push(`m.kind IN (${kinds.map(() => "?").join(",")})`), args.push(...kinds);
  if (ppeId) where.push("m.ppe_id = ?"), args.push(ppeId);
  const rows = await q(
    `SELECT m.*, u.name AS user_name, o.name AS to_org_name,
            COALESCE((SELECT SUM(r.qty) FROM ppe_move r WHERE r.lend_id = m.id AND r.kind = 'RETURN' AND r.removed = 0), 0)::int AS returned_qty
     FROM ppe_move m JOIN users u ON u.id = m.user_id LEFT JOIN org o ON o.id = m.to_org_id
     ${where.length ? "WHERE " + where.join(" AND ") : ""} ORDER BY m.id DESC`,
    args
  );
  return rows
    .filter((r) => allowed.has(r.ppe_id as number))
    .map((r) => {
      const p = allowed.get(r.ppe_id as number)!;
      return {
        id: r.id as number,
        kind: r.kind as PpeMoveKind,
        ppeId: p.id,
        ppeName: p.name,
        unit: p.unit,
        orgName: p.orgName,
        qty: r.qty as number,
        recipientName: r.recipient_name as string,
        recipientPosition: r.recipient_position as string,
        signature: (r.signature as string | null) ?? null,
        note: r.note as string,
        reason: (r.reason as string) ?? "",
        docNo: (r.doc_no as string) ?? "",
        toOrgId: (r.to_org_id as number | null) ?? null,
        toOrgName: (r.to_org_name as string | null) ?? "",
        dateFrom: (r.date_from as string | null) ?? null,
        dateTo: (r.date_to as string | null) ?? null,
        lendId: (r.lend_id as number | null) ?? null,
        workerId: (r.worker_id as number | null) ?? null,
        editedAt: (r.edited_at as string | null) ?? null,
        returned: r.returned_qty as number,
        issuedBy: r.user_name as string,
        createdAt: r.created_at as string,
      };
    });
}

/** Кому и что выдано, только по складам, доступным пользователю. */
export const listPpeIssues = (ppe: PpeRow[]) => listPpeMoves(ppe, ["OUT"]);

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

// ---------- Наряды-допуски ----------

/** Тексты пунктов 2 и 5 бланка наряда на ремонтные работы. */
export const PERMIT_TEXT_FIELDS = [
  "place", "stop", "disconnect", "install", "air", "fence", "height", "warn", "rail", "routes", "extra",
] as const;
export type PermitTextField = (typeof PERMIT_TEXT_FIELDS)[number];

/** Анализ безопасного выполнения работ (Приложение Г): отмеченные факторы и меры, свои пункты в «Другие». */
export interface PermitAbvr {
  risks: string[];
  measures: string[];
  otherRisks: string;
  otherMeasures: string;
}
/** Настройки наряда по Правилам ПР-III-ЗУ-01.09-05, хранятся в data вместе с текстами пунктов. */
export interface PermitExtra {
  types: WorkType[];
  approvals: Approver[];
  hose: boolean;
  control: string;
  abvr: PermitAbvr | null;
  returned: { reason: string; by: string; at: string } | null;
}

export interface Permit {
  id: number;
  kind: PermitKind;
  number: string;
  status: PermitStatus;
  orgId: number;
  orgName: string;
  companyId: number;
  companyName: string;
  producerName: string;
  producerInfo: string;
  admitterName: string;
  admitterPosition: string;
  managerName: string;
  managerPosition: string;
  issuerName: string;
  issuerPosition: string;
  data: Partial<Record<PermitTextField, string>>;
  extra: PermitExtra;
  /** Наряд оформлен до новых правил: без видов работ, АБВР и этапа выдачи. */
  legacy: boolean;
  schemeId: string | null;
  schemeMime: string | null;
  startedAt: string | null;
  finishedAt: string | null;
  createdBy: number;
  createdByName: string;
  createdAt: string;
  openedAt: string | null;
  closedAt: string | null;
  people: string[];
}

export interface PermitSign {
  step: PermitStep;
  fullName: string;
  position: string;
  note: string;
  signature: string;
  signedAt: string;
}
export interface PermitMember {
  id: number;
  workAt: string;
  fullName: string;
  profession: string;
  signature: string;
  admitterSignature: string;
}
export interface PermitShift {
  id: number;
  shiftAt: string;
  outName: string;
  outSignature: string;
  crew: number;
  inName: string;
  inSignature: string;
  admitName: string;
  admitSignature: string;
}

const strs = (v: unknown, allowed?: readonly string[]) =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && (!allowed || allowed.includes(x))) : [];

function parseExtra(v: unknown): { extra: PermitExtra; legacy: boolean } {
  let d: Record<string, unknown> = {};
  try {
    const j = JSON.parse(String(v ?? "{}"));
    if (j && typeof j === "object" && !Array.isArray(j)) d = j;
  } catch { /* пусто */ }
  const a = d.abvr as Record<string, unknown> | undefined;
  const r = d.returned as Record<string, unknown> | undefined;
  return {
    legacy: !Array.isArray(d.types),
    extra: {
      types: strs(d.types, WORK_TYPES) as WorkType[],
      approvals: strs(d.approvals, APPROVERS) as Approver[],
      hose: d.hose === true,
      control: typeof d.control === "string" ? d.control : "",
      abvr: a && typeof a === "object" ? {
        risks: strs(a.risks), measures: strs(a.measures),
        otherRisks: typeof a.otherRisks === "string" ? a.otherRisks : "",
        otherMeasures: typeof a.otherMeasures === "string" ? a.otherMeasures : "",
      } : null,
      returned: r && typeof r.reason === "string" ? { reason: r.reason, by: String(r.by ?? ""), at: String(r.at ?? "") } : null,
    },
  };
}

/** АБВР заполнен, если отмечен хотя бы один фактор и хотя бы одна мера. */
export const abvrDone = (a: PermitAbvr | null) =>
  Boolean(a && (a.risks.length || a.otherRisks.trim()) && (a.measures.length || a.otherMeasures.trim()));

function parseData(v: unknown): Permit["data"] {
  try {
    const d = JSON.parse(String(v ?? "{}"));
    if (!d || typeof d !== "object" || Array.isArray(d)) return {};
    const out: Permit["data"] = {};
    for (const k of PERMIT_TEXT_FIELDS) if (typeof d[k] === "string") out[k] = d[k];
    return out;
  } catch {
    return {};
  }
}

const nul = (v: unknown) => (v as string | null) ?? null;

function toPermit(r: Row): Permit {
  return {
    id: r.id as number,
    kind: r.kind as PermitKind,
    number: r.number as string,
    status: r.status as PermitStatus,
    orgId: r.org_id as number,
    orgName: r.org_name as string,
    companyId: r.company_id as number,
    companyName: r.company_name as string,
    producerName: r.producer_name as string,
    producerInfo: r.producer_info as string,
    admitterName: r.admitter_name as string,
    admitterPosition: r.admitter_position as string,
    managerName: r.manager_name as string,
    managerPosition: r.manager_position as string,
    issuerName: r.issuer_name as string,
    issuerPosition: r.issuer_position as string,
    data: parseData(r.data),
    ...parseExtra(r.data),
    schemeId: nul(r.scheme_id),
    schemeMime: nul(r.scheme_mime),
    startedAt: nul(r.started_at),
    finishedAt: nul(r.finished_at),
    createdBy: r.created_by as number,
    createdByName: r.created_by_name as string,
    createdAt: r.created_at as string,
    openedAt: nul(r.opened_at),
    closedAt: nul(r.closed_at),
    people: [r.issuer_name, r.admitter_name, r.manager_name, r.producer_name].map(String),
  };
}

const PERMIT_SQL = `
  SELECT p.*, o.name AS org_name, c.name AS company_name, u.name AS created_by_name
  FROM permit p JOIN org o ON o.id = p.org_id JOIN org c ON c.id = p.company_id JOIN users u ON u.id = p.created_by`;

/** Наряды, которые пользователь вправе видеть, новые сверху. */
export async function listPermits(a: Actor): Promise<Permit[]> {
  const rows = await q(`${PERMIT_SQL} ORDER BY p.id DESC`);
  return rows.map(toPermit).filter((p) => canSeePermit(a, p));
}

export async function getPermit(a: Actor, id: number): Promise<Permit | null> {
  if (!Number.isInteger(id)) return null;
  const [r] = await q(`${PERMIT_SQL} WHERE p.id = ?`, [id]);
  if (!r) return null;
  const p = toPermit(r);
  return canSeePermit(a, p) ? p : null;
}

// ---------- Шаблоны нарядов ----------

/** Шаблон наряда: участники, виды работ, мероприятия и АБВР без подписей и схемы. */
export interface PermitTemplate {
  id: number;
  name: string;
  ownerId: number;
  ownerName: string;
  orgId: number;
  orgName: string;
  companyId: number;
  producerName: string;
  producerInfo: string;
  admitterName: string;
  admitterPosition: string;
  managerName: string;
  managerPosition: string;
  issuerName: string;
  issuerPosition: string;
  data: Partial<Record<PermitTextField, string>>;
  extra: PermitExtra;
  legacy: boolean;
  updatedAt: string;
}

const TEMPLATE_SQL = `
  SELECT t.*, o.name AS org_name, o.parent_id AS org_parent, u.name AS owner_name
  FROM permit_template t JOIN org o ON o.id = t.org_id JOIN users u ON u.id = t.owner_id`;

function toTemplate(r: Row): PermitTemplate {
  return {
    id: r.id as number, name: r.name as string, ownerId: r.owner_id as number, ownerName: r.owner_name as string,
    orgId: r.org_id as number, orgName: r.org_name as string, companyId: (r.org_parent as number | null) ?? (r.org_id as number),
    producerName: r.producer_name as string, producerInfo: r.producer_info as string,
    admitterName: r.admitter_name as string, admitterPosition: r.admitter_position as string,
    managerName: r.manager_name as string, managerPosition: r.manager_position as string,
    issuerName: r.issuer_name as string, issuerPosition: r.issuer_position as string,
    data: parseData(r.data), ...parseExtra(r.data), updatedAt: r.updated_at as string,
  };
}

/** Свои шаблоны пользователя; инженер ТБ и администратор видят и шаблоны коллег в своей зоне. */
export async function listPermitTemplates(a: Actor): Promise<PermitTemplate[]> {
  const rows = await q(`${TEMPLATE_SQL} ORDER BY t.updated_at DESC, t.id DESC`);
  return rows.map(toTemplate).filter((t) => canSeePermit(a, { orgId: t.orgId, companyId: t.companyId, createdBy: t.ownerId, status: "DRAFT" }));
}

export async function getPermitTemplate(a: Actor, id: number): Promise<PermitTemplate | null> {
  if (!Number.isInteger(id)) return null;
  const [r] = await q(`${TEMPLATE_SQL} WHERE t.id = ?`, [id]);
  if (!r) return null;
  const t = toTemplate(r);
  return canSeePermit(a, { orgId: t.orgId, companyId: t.companyId, createdBy: t.ownerId, status: "DRAFT" }) ? t : null;
}

export async function getPermitParts(permitId: number) {
  const [signs, members, shifts, annex, files] = await Promise.all([
    q("SELECT * FROM permit_sign WHERE permit_id = ? ORDER BY id", [permitId]),
    q("SELECT * FROM permit_member WHERE permit_id = ? ORDER BY id", [permitId]),
    q("SELECT * FROM permit_shift WHERE permit_id = ? ORDER BY id", [permitId]),
    q("SELECT * FROM permit_annex WHERE permit_id = ? ORDER BY at, id", [permitId]),
    q("SELECT * FROM permit_file WHERE permit_id = ? ORDER BY created_at", [permitId]),
  ]);
  const sign = new Map<PermitStep, PermitSign>();
  for (const r of signs) {
    sign.set(r.step as PermitStep, {
      step: r.step as PermitStep, fullName: r.full_name as string, position: r.position as string,
      note: r.note as string, signature: r.signature as string, signedAt: r.signed_at as string,
    });
  }
  return {
    sign,
    members: members.map((r): PermitMember => ({
      id: r.id as number, workAt: r.work_at as string, fullName: r.full_name as string, profession: r.profession as string,
      signature: r.signature as string, admitterSignature: r.admitter_signature as string,
    })),
    shifts: shifts.map((r): PermitShift => ({
      id: r.id as number, shiftAt: r.shift_at as string, outName: r.out_name as string, outSignature: r.out_signature as string,
      crew: r.crew as number, inName: r.in_name as string, inSignature: r.in_signature as string,
      admitName: r.admit_name as string, admitSignature: r.admit_signature as string,
    })),
    annex: annex.map((r): PermitAnnex => {
      let data: Record<string, string> = {};
      try { data = JSON.parse(String(r.data ?? "{}")); } catch { /* пусто */ }
      return {
        id: r.id as number, kind: r.kind as AnnexKind, at: r.at as string, data,
        signature: r.signature as string, signature2: nul(r.signature2),
      };
    }),
    files: files.map((r) => ({ id: r.id as string, kind: r.kind as "ISOLATION" | "SCAN", mime: r.mime as string, createdAt: r.created_at as string })),
  };
}

export interface PermitAnnex {
  id: number;
  kind: AnnexKind;
  at: string;
  data: Record<string, string>;
  signature: string;
  signature2: string | null;
}

/** Для журнала учёта выдачи нарядов (Приложение Е): первое и последнее продление каждого наряда. */
export async function listPermitShiftSpans(): Promise<Map<number, { first: string; last: string }>> {
  const rows = await q("SELECT permit_id, MIN(shift_at) AS first, MAX(shift_at) AS last FROM permit_shift GROUP BY permit_id");
  return new Map(rows.map((r) => [r.permit_id as number, { first: r.first as string, last: r.last as string }]));
}

/** Подписанные шаги по нарядам: чтобы показать этап наряда в списке без загрузки всех подписей. */
export async function listPermitSteps(): Promise<Map<number, Set<PermitStep>>> {
  const rows = await q("SELECT permit_id, step FROM permit_sign");
  const out = new Map<number, Set<PermitStep>>();
  for (const r of rows) {
    const id = r.permit_id as number;
    if (!out.has(id)) out.set(id, new Set());
    out.get(id)!.add(r.step as PermitStep);
  }
  return out;
}

/** Имена пользователей для подсказок в полях участников наряда. */
/** Зарегистрированные пользователи: Ф.И.О., должность из регистрации и организация — для подстановки в наряд. */
export async function listPeopleNames(): Promise<{ name: string; position: string; org: string }[]> {
  const rows = await q(
    `SELECT DISTINCT u.name, u.position, COALESCE(o.name, '') AS org
       FROM users u LEFT JOIN org o ON o.id = u.org_id
      WHERE u.active = 1 ORDER BY u.name`
  );
  return rows.map((r) => ({ name: r.name as string, position: r.position as string, org: r.org as string }));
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
     WHERE m.kind = 'OUT' AND m.removed = 0 AND p.org_id = ? ORDER BY m.id DESC`,
    [u.orgId]
  );
  return rows
    .filter((r) => sameName(r.recipient_name as string, u.name))
    .map((r) => ({
      id: r.id as number, name: r.name as string, qty: r.qty as number, unit: r.unit as string, createdAt: r.created_at as string,
    }));
}

// ---------- Для уведомлений (без проверки доступа, только для серверной рассылки) ----------

/** Запись по номеру без проверки доступа: нужна рассылке, которая сама решает, кому писать. */
export async function itemForNotify(id: number): Promise<Item | null> {
  const [r] = await q(`${ITEM_SQL} WHERE i.id = ?`, [id]);
  return r ? toItem(r, todayKz()) : null;
}

/** Все просроченные предписания на сегодня. */
export async function overdueItems(): Promise<Item[]> {
  const today = todayKz();
  const rows = await q(`${ITEM_SQL} WHERE i.due IS NOT NULL AND i.due < ? AND i.status IN ('ISSUED','IN_WORK','ON_REVIEW','RETURNED')`, [today]);
  return rows.map((r) => toItem(r, today));
}

export interface TgUser extends Actor {
  name: string;
  lang: "ru" | "kk";
  /** Чат Telegram, если пользователь подключил бота. */
  chatId: string | null;
  /** Включены ли пуш-уведомления хотя бы на одном устройстве. */
  push: boolean;
}

/** Активные пользователи, которым можно что-то отправить: подключившие Telegram или включившие пуш-уведомления. */
export async function telegramUsers(): Promise<TgUser[]> {
  const rows = await q(
    `SELECT u.id, u.name, u.role, u.org_id, u.lang, u.group_wide, u.tg_chat_id, o.kind AS org_kind, o.parent_id AS org_parent_id,
            EXISTS (SELECT 1 FROM push_sub p WHERE p.user_id = u.id) AS push
     FROM users u JOIN org o ON o.id = u.org_id
     WHERE u.active = 1 AND u.removed = 0 AND o.active = 1
       AND (u.tg_chat_id IS NOT NULL OR EXISTS (SELECT 1 FROM push_sub p WHERE p.user_id = u.id))`
  );
  return rows.map((r) => ({
    id: r.id as number,
    name: r.name as string,
    role: r.role as Actor["role"],
    orgId: r.org_id as number,
    orgKind: r.org_kind as Actor["orgKind"],
    orgParentId: (r.org_parent_id as number | null) ?? null,
    groupWide: !!r.group_wide,
    lang: r.lang === "kk" ? "kk" : "ru",
    chatId: (r.tg_chat_id as string | null) ?? null,
    push: !!r.push,
  }));
}
// ---------- Реестр сотрудников ----------

export interface CertType {
  id: number;
  nameRu: string;
  nameKk: string;
  kind: "MED" | "TRAINING" | "PERMIT";
  months: number;
  forAll: boolean;
  active: boolean;
}

export interface Profession {
  id: number;
  nameRu: string;
  nameKk: string;
  paramedic: boolean;
  certTypeIds: number[];
  active: boolean;
  /** Сколько действующих сотрудников с этой профессией. */
  workers: number;
}

export async function listCertTypes(includeInactive = false): Promise<CertType[]> {
  const rows = await q(`SELECT * FROM cert_type ${includeInactive ? "" : "WHERE active = 1"} ORDER BY kind, id`);
  return rows.map((r) => ({
    id: r.id as number,
    nameRu: r.name_ru as string,
    nameKk: r.name_kk as string,
    kind: r.kind as CertType["kind"],
    months: r.months as number,
    forAll: !!r.for_all,
    active: !!r.active,
  }));
}

export async function listProfessions(includeInactive = false): Promise<Profession[]> {
  const rows = await q(`SELECT * FROM profession ${includeInactive ? "" : "WHERE active = 1"} ORDER BY paramedic DESC, name_ru`);
  const links = await q<{ profession_id: number; cert_type_id: number }>("SELECT * FROM profession_cert");
  const counts = await q<{ profession_id: number; n: number }>(
    `SELECT wp.profession_id, COUNT(*)::int AS n FROM worker_profession wp JOIN worker w ON w.id = wp.worker_id
     WHERE w.removed = 0 AND w.active = 1 GROUP BY wp.profession_id`
  );
  return rows.map((r) => ({
    id: r.id as number,
    nameRu: r.name_ru as string,
    nameKk: r.name_kk as string,
    paramedic: !!r.paramedic,
    certTypeIds: links.filter((l) => l.profession_id === r.id).map((l) => l.cert_type_id),
    active: !!r.active,
    workers: counts.find((c) => c.profession_id === r.id)?.n ?? 0,
  }));
}

export interface WorkerCert {
  id: number;
  typeId: number;
  number: string;
  issuedOn: string | null;
  validUntil: string | null;
  fileId: string | null;
  fileMime: string | null;
  addedBy: string;
  createdAt: string;
}

export interface Worker {
  id: number;
  orgId: number;
  orgName: string;
  orgKind: OrgKind;
  orgParentId: number | null;
  fullName: string;
  iin: string;
  position: string;
  phone: string;
  note: string;
  active: boolean;
  professionIds: number[];
  /** Документы, обязательные лично этому сотруднику. */
  extraCertIds: number[];
  paramedic: boolean;
  certs: WorkerCert[];
  /** Обязательные документы и их состояние. */
  states: Map<number, CertState>;
  state: CertState;
  /** Парамедик с действующим документом о первой помощи. */
  paramedicOk: boolean;
}

export interface WorkerRef { id: number; fullName: string; position: string; orgId: number; orgName: string }

/** Короткий список сотрудников для выбора получателя СИЗ: только те, кого пользователь вправе вести. */
export async function listWorkerRefs(a: Actor): Promise<WorkerRef[]> {
  const rows = await q(
    `SELECT w.id, w.full_name, w.position, w.org_id, o.name AS org_name, o.kind AS org_kind, o.parent_id AS org_parent_id
     FROM worker w JOIN org o ON o.id = w.org_id WHERE w.active = 1 ORDER BY w.full_name`
  );
  return rows
    .filter((r) => canManageWorkers(a, { id: r.org_id as number, kind: r.org_kind as OrgKind, parentId: (r.org_parent_id as number | null) ?? null }))
    .map((r) => ({ id: r.id as number, fullName: r.full_name as string, position: r.position as string, orgId: r.org_id as number, orgName: r.org_name as string }));
}

export interface WorkerPpe {
  id: number;
  kind: "OUT" | "LEND";
  ppeName: string;
  unit: string;
  qty: number;
  returned: number;
  dateTo: string | null;
  issuedBy: string;
  createdAt: string;
  signature: string | null;
}

/**
 * СИЗ сотрудника: выдачи и передачи, где он выбран получателем.
 * Старые записи без привязки находятся по совпадению ФИО, но только в его организации:
 * склад его организации или её головной компании, либо передача его организации.
 */
export async function listWorkerPpe(w: { id: number; fullName: string; orgId: number; orgParentId: number | null }): Promise<WorkerPpe[]> {
  const rows = await q(
    `SELECT m.id, m.kind, m.qty, m.date_to, m.created_at, m.signature, m.recipient_name, m.worker_id, p.name, p.unit, u.name AS user_name,
            COALESCE((SELECT SUM(r.qty) FROM ppe_move r WHERE r.lend_id = m.id AND r.kind = 'RETURN' AND r.removed = 0), 0)::int AS returned
     FROM ppe_move m JOIN ppe p ON p.id = m.ppe_id JOIN users u ON u.id = m.user_id
     WHERE m.kind IN ('OUT','LEND') AND m.removed = 0
       AND (m.worker_id = ? OR (m.worker_id IS NULL AND (
            (m.kind = 'OUT' AND p.org_id IN (?, ?)) OR (m.kind = 'LEND' AND m.to_org_id = ?))))
     ORDER BY m.id DESC`,
    [w.id, w.orgId, w.orgParentId ?? w.orgId, w.orgId]
  );
  return rows
    .filter((r) => r.worker_id === w.id || sameName(r.recipient_name as string, w.fullName))
    .map((r) => ({
      id: r.id as number,
      kind: r.kind as "OUT" | "LEND",
      ppeName: r.name as string,
      unit: r.unit as string,
      qty: r.qty as number,
      returned: r.returned as number,
      dateTo: (r.date_to as string | null) ?? null,
      issuedBy: r.user_name as string,
      createdAt: r.created_at as string,
      signature: (r.signature as string | null) ?? null,
    }));
}

/** Сотрудники организаций, которые пользователь вправе вести. */
export async function listWorkers(a: Actor, opts: { includeInactive?: boolean; id?: number; withRemoved?: boolean } = {}): Promise<Worker[]> {
  const where = [opts.withRemoved ? "1=1" : "w.removed = 0", opts.includeInactive || opts.id ? "1=1" : "w.active = 1"];
  const params: unknown[] = [];
  if (opts.id) { where.push("w.id = ?"); params.push(opts.id); }
  const rows = await q(
    `SELECT w.*, o.name AS org_name, o.kind AS org_kind, o.parent_id AS org_parent_id
     FROM worker w JOIN org o ON o.id = w.org_id WHERE ${where.join(" AND ")} ORDER BY o.name, w.full_name`,
    params
  );
  const visible = rows.filter((r) =>
    canManageWorkers(a, { id: r.org_id as number, kind: r.org_kind as OrgKind, parentId: (r.org_parent_id as number | null) ?? null })
  );
  if (visible.length === 0) return [];
  const ids = visible.map((r) => r.id as number);
  const [types, profs] = [await listCertTypes(true), await listProfessions(true)];
  const wp = await q<{ worker_id: number; profession_id: number }>(
    "SELECT * FROM worker_profession WHERE worker_id = ANY(?::int[])", [ids]
  );
  const certRows = await q(
    `SELECT c.*, u.name AS user_name FROM worker_cert c JOIN users u ON u.id = c.user_id
     WHERE c.removed = 0 AND c.worker_id = ANY(?::int[]) ORDER BY c.valid_until DESC NULLS FIRST, c.id DESC`,
    [ids]
  );
  const reqRows = await q<{ worker_id: number; cert_type_id: number }>(
    "SELECT * FROM worker_req WHERE worker_id = ANY(?::int[])", [ids]
  );
  const soon = await certSoonDays();
  const today = todayKz();
  const activeTypes = types.filter((t) => t.active);
  return visible.map((r) => {
    const id = r.id as number;
    const professionIds = wp.filter((x) => x.worker_id === id).map((x) => x.profession_id);
    const myProfs = profs.filter((p) => p.active && professionIds.includes(p.id));
    const certs: WorkerCert[] = certRows.filter((c) => c.worker_id === id).map((c) => ({
      id: c.id as number,
      typeId: c.cert_type_id as number,
      number: c.number as string,
      issuedOn: (c.issued_on as string | null) ?? null,
      validUntil: (c.valid_until as string | null) ?? null,
      fileId: (c.file_id as string | null) ?? null,
      fileMime: (c.file_mime as string | null) ?? null,
      addedBy: c.user_name as string,
      createdAt: c.created_at as string,
    }));
    const extraCertIds = reqRows.filter((x) => x.worker_id === id).map((x) => x.cert_type_id);
    const required = [...myProfs.flatMap((p) => p.certTypeIds), ...extraCertIds].filter((tid) => activeTypes.some((t) => t.id === tid));
    const states = workerCertStates(
      activeTypes.map((t) => ({ typeId: t.id, forAll: t.forAll })),
      required,
      certs.map((c) => ({ typeId: c.typeId, validUntil: c.validUntil })),
      today,
      soon
    );
    const paramedicProfs = myProfs.filter((p) => p.paramedic);
    const paramedicOk =
      !!r.active &&
      paramedicProfs.length > 0 &&
      paramedicProfs.every((p) => p.certTypeIds.every((tid) => {
        const s = states.get(tid);
        return s === undefined || s === "OK" || s === "SOON";
      }));
    return {
      id,
      orgId: r.org_id as number,
      orgName: r.org_name as string,
      orgKind: r.org_kind as OrgKind,
      orgParentId: (r.org_parent_id as number | null) ?? null,
      fullName: r.full_name as string,
      iin: r.iin as string,
      position: r.position as string,
      phone: r.phone as string,
      note: r.note as string,
      active: !!r.active,
      professionIds,
      extraCertIds,
      paramedic: paramedicProfs.length > 0,
      certs,
      states,
      state: worstState(states.values()),
      paramedicOk,
    };
  });
}

/**
 * Сотрудник, которого пользователь вправе вести. Удалённые из базы не находятся (их нельзя править),
 * кроме чтения истории: withRemoved открывает их карты «Қорғау» и сканы документов.
 */
export async function getWorker(a: Actor, id: number, withRemoved = false): Promise<Worker | null> {
  if (!Number.isInteger(id)) return null;
  return (await listWorkers(a, { id, withRemoved }))[0] ?? null;
}

export interface ParamedicCover {
  orgId: number;
  orgName: string;
  workers: number;
  paramedics: number;
}

/**
 * Есть ли парамедик с действующим документом в каждой компании группы и у каждого субподрядчика,
 * которых пользователь вправе вести. Партнёры (например, развозка) не проверяются.
 */
export async function paramedicCoverage(a: Actor, workers: Worker[]): Promise<ParamedicCover[]> {
  const orgs = (await listOrgs()).filter((o) => o.kind !== "PARTNER" && canManageWorkers(a, o));
  return orgs.map((o) => {
    const mine = workers.filter((w) => w.orgId === o.id && w.active);
    return { orgId: o.id, orgName: o.name, workers: mine.length, paramedics: mine.filter((w) => w.paramedicOk).length };
  });
}

// ---------- Карты «Қорғау» ----------

const yn = (v: unknown): YesNo => (v === "Y" || v === "N" ? v : "");

function toKorgau(r: Row): Korgau {
  return {
    id: r.id as number,
    workerId: r.worker_id as number,
    types: idxList(r.types as string, KG_TYPES.length),
    observedAt: r.observed_at as string,
    place: r.place as string,
    observedOrg: r.observed_org as string,
    categories: idxList(r.categories as string, KG_CATEGORIES.length),
    description: r.description as string,
    consequences: r.consequences as string,
    measures: r.measures as string,
    encourage: r.encourage as string,
    discussed: yn(r.discussed),
    reported: yn(r.reported),
    reportedTo: r.reported_to as string,
    fixed: yn(r.fixed),
    corrective: r.corrective as string,
    respName: r.resp_name as string,
    respDate: r.resp_date as string,
    potential: yn(r.potential),
    ebdNumber: r.ebd_number as string,
    scanId: (r.scan_id as string | null) ?? null,
    scanMime: (r.scan_mime as string | null) ?? null,
    authorName: r.user_name as string,
    createdAt: r.created_at as string,
  };
}

/** Карты из личного дела сотрудника; доступ проверяется по самому сотруднику. */
export async function listKorgau(workerId: number): Promise<Korgau[]> {
  const rows = await q(
    `SELECT k.*, u.name AS user_name FROM korgau k JOIN users u ON u.id = k.user_id
     WHERE k.worker_id = ? AND k.removed = 0 ORDER BY k.observed_at DESC, k.id DESC`,
    [workerId]
  );
  return rows.map(toKorgau);
}

// ---------- Замечания по проекту ----------

export interface Feedback {
  id: number;
  userId: number;
  authorName: string;
  authorRole: string;
  orgName: string;
  page: string;
  description: string;
  status: FeedbackStatus;
  reply: string;
  prUrl: string;
  createdAt: string;
  updatedAt: string;
  files: { id: string; mime: string }[];
}

/** Замечания, новые сверху. Без проверки доступа: страница и закрытый API проверяют его сами. */
export async function listFeedback(statuses?: FeedbackStatus[]): Promise<Feedback[]> {
  const rows = await q(
    `SELECT f.*, u.name AS author_name, u.role AS author_role, o.name AS org_name
     FROM feedback f JOIN users u ON u.id = f.user_id JOIN org o ON o.id = u.org_id
     ORDER BY f.id DESC`
  );
  const files = await q<{ id: string; feedback_id: number; mime: string }>("SELECT id, feedback_id, mime FROM feedback_file ORDER BY id");
  return rows
    .map((r) => ({
      id: r.id as number,
      userId: r.user_id as number,
      authorName: r.author_name as string,
      authorRole: r.author_role as string,
      orgName: r.org_name as string,
      page: r.page as string,
      description: r.description as string,
      status: r.status as FeedbackStatus,
      reply: r.reply as string,
      prUrl: r.pr_url as string,
      createdAt: r.created_at as string,
      updatedAt: r.updated_at as string,
      files: files.filter((f) => f.feedback_id === r.id).map((f) => ({ id: f.id, mime: f.mime })),
    }))
    .filter((f) => !statuses || statuses.includes(f.status));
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
  /** Текст инструкции, из которого собраны пункты. */
  body: string;
  /** '' ещё не читали файл, 'ok' пункты есть, 'none' текст не найден (скан, Excel). */
  textState: string;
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
    body: (r.body as string) ?? "",
    textState: (r.text_state as string) ?? "",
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

// ---------- Новости и оповещения ----------

export interface News {
  id: number;
  userId: number;
  authorName: string;
  authorPosition: string;
  orgName: string;
  kind: NewsKind;
  title: string;
  body: string;
  showUntil: string | null;
  archived: boolean;
  createdAt: string;
  read: boolean;
  files: { id: string; mime: string }[];
}

/** Публикации для всех участников, новые сверху, с отметкой «прочитано» для данного пользователя. */
export async function listNews(userId: number, opts: { limit?: number; unreadOnly?: boolean } = {}): Promise<News[]> {
  const rows = await q(
    `SELECT n.*, u.name AS author_name, u.position AS author_position, o.name AS org_name,
            (SELECT 1 FROM news_read r WHERE r.news_id = n.id AND r.user_id = ?) AS is_read
     FROM news n JOIN users u ON u.id = n.user_id JOIN org o ON o.id = u.org_id
     WHERE n.archived = 0
     ORDER BY n.id DESC`,
    [userId]
  );
  const ids = rows.map((r) => r.id as number);
  const files = ids.length
    ? await q<{ id: string; news_id: number; mime: string }>(
        `SELECT f.id, f.news_id, f.mime FROM news_file f JOIN news n ON n.id = f.news_id WHERE n.archived = 0 ORDER BY f.id`
      )
    : [];
  const list = rows
    .map((r) => ({
      id: r.id as number,
      userId: r.user_id as number,
      authorName: r.author_name as string,
      authorPosition: (r.author_position as string | null) ?? "",
      orgName: r.org_name as string,
      kind: r.kind as NewsKind,
      title: r.title as string,
      body: r.body as string,
      showUntil: (r.show_until as string | null) ?? null,
      archived: !!r.archived,
      createdAt: r.created_at as string,
      read: !!r.is_read,
      files: files.filter((f) => f.news_id === r.id).map((f) => ({ id: f.id, mime: f.mime })),
    }))
    .filter((n) => !opts.unreadOnly || !n.read);
  return opts.limit ? list.slice(0, opts.limit) : list;
}

export async function unreadNewsCount(userId: number): Promise<number> {
  const [r] = await q<{ n: number }>(
    `SELECT COUNT(*)::int AS n FROM news n WHERE n.archived = 0
       AND NOT EXISTS (SELECT 1 FROM news_read r WHERE r.news_id = n.id AND r.user_id = ?)`,
    [userId]
  );
  return Number(r?.n ?? 0);
}

export async function markNewsRead(userId: number, ids: number[]): Promise<void> {
  for (const id of ids) await q("INSERT INTO news_read (news_id, user_id) VALUES (?, ?) ON CONFLICT DO NOTHING", [id, userId]);
}
