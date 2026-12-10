import { getDb, todayKz } from "./db";
import {
  canAcknowledge, canIssue, canReview, canSeeItem, canSubmitFix, isOverdue,
  type Actor, type OrgKind, type Role, type Status,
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

type Row = Record<string, unknown>;

export function listOrgs(includeInactive = false): Org[] {
  const rows = getDb()
    .prepare(`SELECT * FROM org ${includeInactive ? "" : "WHERE active = 1"} ORDER BY kind, name`)
    .all() as Row[];
  return rows.map((r) => ({
    id: r.id as number,
    name: r.name as string,
    kind: r.kind as OrgKind,
    parentId: (r.parent_id as number | null) ?? null,
    note: r.note as string,
    active: !!r.active,
  }));
}

export function getOrg(id: number): Org | undefined {
  return listOrgs(true).find((o) => o.id === id);
}

export function listCategories(includeInactive = false): Category[] {
  const rows = getDb()
    .prepare(`SELECT * FROM category ${includeInactive ? "" : "WHERE active = 1"} ORDER BY id`)
    .all() as Row[];
  return rows.map((r) => ({
    id: r.id as number,
    nameRu: r.name_ru as string,
    nameKk: r.name_kk as string,
    active: !!r.active,
  }));
}

export function listUsers(): UserRow[] {
  const rows = getDb()
    .prepare(
      `SELECT u.*, o.name AS org_name FROM user u JOIN org o ON o.id = u.org_id ORDER BY o.name, u.name`
    )
    .all() as Row[];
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
  JOIN user r ON r.id = i.reporter_id
  JOIN org c ON c.id = i.company_id
  JOIN org t ON t.id = i.target_org_id
  JOIN category cat ON cat.id = i.category_id
  LEFT JOIN user ib ON ib.id = i.issued_by`;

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
export function listItems(a: Actor): Item[] {
  const today = todayKz();
  const rows = getDb().prepare(`${ITEM_SQL} ORDER BY i.id DESC`).all() as Row[];
  return rows.map((r) => toItem(r, today)).filter((it) => canSeeItem(a, it));
}

/** Запись по номеру, только если пользователь вправе её видеть. */
export function getItem(a: Actor, id: number): Item | null {
  const r = getDb().prepare(`${ITEM_SQL} WHERE i.id = ?`).get(id) as Row | undefined;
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
export function listPhotos(itemId: number): Photo[] {
  return getDb().prepare("SELECT id, kind FROM photo WHERE item_id = ? ORDER BY created_at, id").all(itemId) as Photo[];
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
export function listEvents(itemId: number): EventRow[] {
  const rows = getDb()
    .prepare(
      `SELECT e.*, u.name AS user_name, u.position AS user_position, o.name AS org_name
       FROM event e JOIN user u ON u.id = e.user_id JOIN org o ON o.id = u.org_id
       WHERE e.item_id = ? ORDER BY e.id`
    )
    .all(itemId) as Row[];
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
