"use server";

import bcrypt from "bcryptjs";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  endSession, loginAllowed, loginFailed, loginSucceeded, requireUser, startSession, type SessionUser,
} from "@/lib/auth";
import { getBriefing, getItem, getOrg, listPpe } from "@/lib/data";
import { getDb, nowKz, setSetting, todayKz } from "@/lib/db";
import { t, type Key } from "@/lib/i18n";
import {
  canAcknowledge, canCreateOrg, canCreateUser, canIssue, canIssueFor, canManageLists, canReject,
  canReportOn, canReview, canSubmitFix, responsibleCompanyId, rolesForOrgKind,
  canConductBriefing, canEditBriefing, canManagePpe, BRIEFING_NEEDS_REASON, BRIEFING_TYPES,
  ORG_KINDS, ROLES, type BriefingType, type OrgKind, type Role,
} from "@/lib/rules";
import { isAcceptableImage, saveUpload } from "@/lib/storage";

export type FormState = { error?: string; ok?: string } | null;

const str = (fd: FormData, k: string, max = 4000) => String(fd.get(k) ?? "").trim().slice(0, max);
const err = (u: SessionUser, k: Key): FormState => ({ error: t(u.lang, k) });

function signatureFrom(fd: FormData): string | null {
  const s = String(fd.get("signature") ?? "");
  return s.startsWith("data:image/png;base64,") && s.length > 200 && s.length < 400_000 ? s : null;
}

function imagesFrom(fd: FormData): File[] {
  return fd.getAll("photos").filter((f): f is File => f instanceof File && isAcceptableImage(f)).slice(0, 10);
}

/** Срок из формы: «немедленно», через N дней или конкретная дата. */
function dueFrom(fd: FormData): { due: string; immediate: number } | null {
  const term = str(fd, "term");
  const today = todayKz();
  if (term === "now") return { due: today, immediate: 1 };
  if (/^\d{1,3}$/.test(term)) {
    const d = new Date(today + "T00:00:00Z");
    d.setUTCDate(d.getUTCDate() + Number(term));
    return { due: d.toISOString().slice(0, 10), immediate: 0 };
  }
  const date = str(fd, "dueDate");
  if (term === "date" && /^\d{4}-\d{2}-\d{2}$/.test(date) && date >= today) return { due: date, immediate: 0 };
  return null;
}

function nextNumber(): string {
  const year = todayKz().slice(0, 4);
  const row = getDb()
    .prepare("SELECT COUNT(*) AS n FROM item WHERE number LIKE ?")
    .get(`П-${year}-%`) as { n: number };
  return `П-${year}-${String(row.n + 1).padStart(4, "0")}`;
}

function logEvent(itemId: number, userId: number, type: string, comment = "", signature: string | null = null) {
  getDb()
    .prepare("INSERT INTO event (item_id, user_id, type, comment, signature, created_at) VALUES (?,?,?,?,?,?)")
    .run(itemId, userId, type, comment, signature, nowKz());
}

async function storePhotos(itemId: number, userId: number, kind: "BEFORE" | "AFTER", files: File[]) {
  for (const f of files) {
    const { id, mime } = await saveUpload(f);
    getDb()
      .prepare("INSERT INTO photo (id, item_id, kind, mime, user_id, created_at) VALUES (?,?,?,?,?,?)")
      .run(id, itemId, kind, mime, userId, nowKz());
  }
}

// ---------- Вход ----------

export async function loginAction(_: FormState, fd: FormData): Promise<FormState> {
  const login = str(fd, "login", 100).toLowerCase();
  const password = String(fd.get("password") ?? "");
  const lang = fd.get("lang") === "kk" ? "kk" : "ru";
  if (!loginAllowed(login)) return { error: t(lang, "tooMany") };
  const row = getDb()
    .prepare("SELECT u.id, u.password_hash FROM user u JOIN org o ON o.id = u.org_id WHERE u.login = ? AND u.active = 1 AND o.active = 1")
    .get(login) as { id: number; password_hash: string } | undefined;
  // Хеш сравнивается и для несуществующего логина, чтобы время ответа не выдавало его наличие.
  const ok = await bcrypt.compare(password, row?.password_hash ?? "$2b$10$0000000000000000000000000000000000000000000000000000a");
  if (!row || !ok) {
    loginFailed(login);
    return { error: t(lang, "badLogin") };
  }
  loginSucceeded(login);
  await startSession(row.id);
  redirect("/");
}

export async function logoutAction() {
  await endSession();
  redirect("/login");
}

// ---------- Нарушения и предписания ----------

export async function createItemAction(_: FormState, fd: FormData): Promise<FormState> {
  const u = await requireUser();
  const target = getOrg(Number(fd.get("targetOrgId")));
  const categoryId = Number(fd.get("categoryId"));
  const place = str(fd, "place", 300);
  const description = str(fd, "description");
  const photos = imagesFrom(fd);
  const category = getDb().prepare("SELECT id FROM category WHERE id = ? AND active = 1").get(categoryId);
  if (!target || !target.active || !category || !place || !description) return err(u, "required");
  if (!canReportOn(u, target)) return err(u, "noAccess");
  if (photos.length === 0) return err(u, "needPhoto");
  const companyId = responsibleCompanyId(u, target);
  if (!companyId) return err(u, "required");

  const issueNow = fd.get("issueNow") === "1" && canIssueFor(u, companyId);
  const term = issueNow ? dueFrom(fd) : null;
  if (issueNow && !term) return err(u, "needDue");
  const now = nowKz();
  const db = getDb();
  const id = db.transaction(() => {
    const res = db
      .prepare(
        `INSERT INTO item (number, status, reporter_id, company_id, target_org_id, category_id, place, description,
                           basis, measures, due, immediate, stop_work, created_at, issued_at, issued_by)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
      )
      .run(
        issueNow ? nextNumber() : null,
        issueNow ? "ISSUED" : "REPORTED",
        u.id, companyId, target.id, categoryId, place, description,
        issueNow ? str(fd, "basis") : "",
        issueNow ? str(fd, "measures") : "",
        term?.due ?? null, term?.immediate ?? 0,
        issueNow && fd.get("stopWork") === "1" ? 1 : 0,
        now, issueNow ? now : null, issueNow ? u.id : null
      );
    const itemId = Number(res.lastInsertRowid);
    logEvent(itemId, u.id, "REPORTED");
    if (issueNow) logEvent(itemId, u.id, "ISSUED");
    return itemId;
  })();
  await storePhotos(id, u.id, "BEFORE", photos);
  revalidatePath("/", "layout");
  redirect(`/items/${id}`);
}

export async function issueAction(_: FormState, fd: FormData): Promise<FormState> {
  const u = await requireUser();
  const it = getItem(u, Number(fd.get("id")));
  if (!it || !canIssue(u, it)) return err(u, "noAccess");
  const term = dueFrom(fd);
  if (!term) return err(u, "needDue");
  const db = getDb();
  db.transaction(() => {
    const res = db
      .prepare(
        `UPDATE item SET status='ISSUED', number=?, basis=?, measures=?, due=?, immediate=?, stop_work=?, issued_at=?, issued_by=?
         WHERE id=? AND status='REPORTED'`
      )
      .run(nextNumber(), str(fd, "basis"), str(fd, "measures"), term.due, term.immediate,
        fd.get("stopWork") === "1" ? 1 : 0, nowKz(), u.id, it.id);
    if (res.changes) logEvent(it.id, u.id, "ISSUED");
  })();
  revalidatePath("/", "layout");
  return null;
}

export async function rejectAction(_: FormState, fd: FormData): Promise<FormState> {
  const u = await requireUser();
  const it = getItem(u, Number(fd.get("id")));
  if (!it || !canReject(u, it)) return err(u, "noAccess");
  const comment = str(fd, "comment");
  if (!comment) return err(u, "required");
  const db = getDb();
  db.transaction(() => {
    const res = db.prepare("UPDATE item SET status='REJECTED', closed_at=? WHERE id=? AND status='REPORTED'").run(nowKz(), it.id);
    if (res.changes) logEvent(it.id, u.id, "REJECTED", comment);
  })();
  revalidatePath("/", "layout");
  return null;
}

export async function acknowledgeAction(_: FormState, fd: FormData): Promise<FormState> {
  const u = await requireUser();
  const it = getItem(u, Number(fd.get("id")));
  if (!it || !canAcknowledge(u, it)) return err(u, "noAccess");
  const signature = signatureFrom(fd);
  if (!signature) return err(u, "needSignature");
  const db = getDb();
  db.transaction(() => {
    const res = db.prepare("UPDATE item SET status='IN_WORK' WHERE id=? AND status='ISSUED'").run(it.id);
    if (res.changes) logEvent(it.id, u.id, "ACKNOWLEDGED", "", signature);
  })();
  revalidatePath("/", "layout");
  return null;
}

export async function submitFixAction(_: FormState, fd: FormData): Promise<FormState> {
  const u = await requireUser();
  const it = getItem(u, Number(fd.get("id")));
  if (!it || !canSubmitFix(u, it)) return err(u, "noAccess");
  const comment = str(fd, "comment");
  const photos = imagesFrom(fd);
  if (!comment) return err(u, "required");
  if (photos.length === 0) return err(u, "needPhoto");
  const db = getDb();
  const changed = db.transaction(() => {
    const res = db.prepare("UPDATE item SET status='ON_REVIEW' WHERE id=? AND status IN ('IN_WORK','RETURNED')").run(it.id);
    if (res.changes) logEvent(it.id, u.id, "FIX_SUBMITTED", comment);
    return res.changes;
  })();
  if (changed) await storePhotos(it.id, u.id, "AFTER", photos);
  revalidatePath("/", "layout");
  return null;
}

export async function reviewAction(_: FormState, fd: FormData): Promise<FormState> {
  const u = await requireUser();
  const it = getItem(u, Number(fd.get("id")));
  if (!it || !canReview(u, it)) return err(u, "noAccess");
  const accept = fd.get("decision") === "accept";
  const comment = str(fd, "comment");
  const signature = signatureFrom(fd);
  if (accept && !signature) return err(u, "needSignature");
  if (!accept && !comment) return err(u, "returnNeedsComment");
  const db = getDb();
  db.transaction(() => {
    const res = accept
      ? db.prepare("UPDATE item SET status='CLOSED', closed_at=? WHERE id=? AND status='ON_REVIEW'").run(nowKz(), it.id)
      : db.prepare("UPDATE item SET status='RETURNED' WHERE id=? AND status='ON_REVIEW'").run(it.id);
    if (res.changes) logEvent(it.id, u.id, accept ? "ACCEPTED" : "RETURNED", comment, accept ? signature : null);
  })();
  revalidatePath("/", "layout");
  return null;
}

// ---------- Инструктажи ----------

export async function createBriefingAction(_: FormState, fd: FormData): Promise<FormState> {
  const u = await requireUser();
  const type = str(fd, "type") as BriefingType;
  const org = getOrg(Number(fd.get("orgId")));
  const topic = str(fd, "topic");
  const reason = str(fd, "reason", 1000);
  const heldOn = str(fd, "heldOn");
  if (!BRIEFING_TYPES.includes(type) || !org || !org.active || !topic) return err(u, "required");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(heldOn) || heldOn > todayKz()) return err(u, "required");
  if (BRIEFING_NEEDS_REASON.includes(type) && !reason) return err(u, "brNeedReason");
  if (!canConductBriefing(u, org)) return err(u, "noAccess");
  const companyId = responsibleCompanyId(u, org);
  if (!companyId) return err(u, "required");
  const res = getDb()
    .prepare(
      `INSERT INTO briefing (type, org_id, company_id, conductor_id, topic, reason, place, held_on, created_at)
       VALUES (?,?,?,?,?,?,?,?,?)`
    )
    .run(type, org.id, companyId, u.id, topic, reason, str(fd, "place", 300), heldOn, nowKz());
  revalidatePath("/", "layout");
  redirect(`/briefings/${res.lastInsertRowid}`);
}

/** Работник расписывается пальцем на устройстве проводящего инструктаж. */
export async function addAttendeeAction(_: FormState, fd: FormData): Promise<FormState> {
  const u = await requireUser();
  const b = getBriefing(u, Number(fd.get("id")));
  if (!b || !canEditBriefing(u, b)) return err(u, "noAccess");
  const fullName = str(fd, "fullName", 200);
  if (!fullName) return err(u, "required");
  const signature = signatureFrom(fd);
  if (!signature) return err(u, "needSignature");
  getDb()
    .prepare("INSERT INTO briefing_attendee (briefing_id, full_name, position, signature, signed_at) VALUES (?,?,?,?,?)")
    .run(b.id, fullName, str(fd, "position", 200), signature, nowKz());
  revalidatePath("/", "layout");
  return { ok: t(u.lang, "brSigned") };
}

export async function closeBriefingAction(_: FormState, fd: FormData): Promise<FormState> {
  const u = await requireUser();
  const b = getBriefing(u, Number(fd.get("id")));
  if (!b || !canEditBriefing(u, b)) return err(u, "noAccess");
  if (b.attendees === 0) return err(u, "brNeedAttendee");
  const signature = signatureFrom(fd);
  if (!signature) return err(u, "needSignature");
  getDb()
    .prepare("UPDATE briefing SET status='CLOSED', closed_at=?, conductor_signature=? WHERE id=? AND status='OPEN'")
    .run(nowKz(), signature, b.id);
  revalidatePath("/", "layout");
  return null;
}

export async function setRepeatMonthsAction(_: FormState, fd: FormData): Promise<FormState> {
  const u = await requireUser();
  if (!canManageLists(u)) return err(u, "noAccess");
  const n = Number(fd.get("months"));
  if (!Number.isInteger(n) || n < 1 || n > 36) return err(u, "required");
  setSetting("briefing_repeat_months", String(n));
  revalidatePath("/", "layout");
  return { ok: t(u.lang, "saved") };
}

// ---------- СИЗ ----------

const qtyFrom = (fd: FormData) => {
  const n = Number(fd.get("qty"));
  return Number.isInteger(n) && n > 0 && n <= 100000 ? n : null;
};

/** Новая позиция склада СИЗ, сразу с начальным остатком. */
export async function addPpeAction(_: FormState, fd: FormData): Promise<FormState> {
  const u = await requireUser();
  const org = getOrg(Number(fd.get("orgId")));
  const name = str(fd, "name", 200);
  const unit = str(fd, "unit", 20) || "шт";
  const min = Number(fd.get("minQty") || 0);
  const start = Number(fd.get("qty") || 0);
  if (!org || !org.active || !name) return err(u, "required");
  if (!Number.isInteger(min) || min < 0 || !Number.isInteger(start) || start < 0 || start > 100000) return err(u, "ppeBadQty");
  if (!canManagePpe(u, org)) return err(u, "noAccess");
  const db = getDb();
  db.transaction(() => {
    const res = db.prepare("INSERT INTO ppe (org_id, name, unit, min_qty) VALUES (?,?,?,?)").run(org.id, name, unit, min);
    if (start > 0)
      db.prepare("INSERT INTO ppe_move (ppe_id, kind, qty, note, user_id, created_at) VALUES (?,?,?,?,?,?)")
        .run(res.lastInsertRowid, "IN", start, "", u.id, nowKz());
  })();
  revalidatePath("/", "layout");
  return { ok: t(u.lang, "saved") };
}

export async function receivePpeAction(_: FormState, fd: FormData): Promise<FormState> {
  const u = await requireUser();
  const p = listPpe(u).find((x) => x.id === Number(fd.get("ppeId")));
  if (!p) return err(u, "noAccess");
  const qty = qtyFrom(fd);
  if (!qty) return err(u, "ppeBadQty");
  getDb()
    .prepare("INSERT INTO ppe_move (ppe_id, kind, qty, note, user_id, created_at) VALUES (?,?,?,?,?,?)")
    .run(p.id, "IN", qty, str(fd, "note", 300), u.id, nowKz());
  revalidatePath("/", "layout");
  return { ok: t(u.lang, "saved") };
}

/** Выдача СИЗ работнику под его подпись пальцем. Больше остатка выдать нельзя. */
export async function issuePpeAction(_: FormState, fd: FormData): Promise<FormState> {
  const u = await requireUser();
  const ppeId = Number(fd.get("ppeId"));
  if (!listPpe(u).some((x) => x.id === ppeId)) return err(u, "noAccess");
  const qty = qtyFrom(fd);
  const name = str(fd, "recipientName", 200);
  if (!qty) return err(u, "ppeBadQty");
  if (!name) return err(u, "required");
  const signature = signatureFrom(fd);
  if (!signature) return err(u, "needSignature");
  const db = getDb();
  const ok = db.transaction(() => {
    // Остаток пересчитывается внутри транзакции, чтобы две выдачи подряд не увели склад в минус.
    const stock = listPpe(u).find((x) => x.id === ppeId)?.stock ?? 0;
    if (qty > stock) return false;
    db.prepare(
      "INSERT INTO ppe_move (ppe_id, kind, qty, recipient_name, recipient_position, signature, note, user_id, created_at) VALUES (?,?,?,?,?,?,?,?,?)"
    ).run(ppeId, "OUT", qty, name, str(fd, "recipientPosition", 200), signature, str(fd, "note", 300), u.id, nowKz());
    return true;
  })();
  if (!ok) return err(u, "ppeNotEnough");
  revalidatePath("/", "layout");
  return { ok: t(u.lang, "ppeIssued") };
}

// ---------- Справочники ----------

export async function addOrgAction(_: FormState, fd: FormData): Promise<FormState> {
  const u = await requireUser();
  const name = str(fd, "name", 200);
  const kind = str(fd, "kind") as OrgKind;
  if (!name || !ORG_KINDS.includes(kind)) return err(u, "required");
  let parentId: number | null = null;
  if (kind !== "GROUP_COMPANY") {
    const parent = getOrg(Number(fd.get("parentId")));
    if (!parent || parent.kind !== "GROUP_COMPANY") return err(u, "required");
    parentId = parent.id;
  }
  if (!canCreateOrg(u, kind, parentId)) return err(u, "noAccess");
  getDb().prepare("INSERT INTO org (name, kind, parent_id, note) VALUES (?,?,?,?)").run(name, kind, parentId, str(fd, "note", 300));
  revalidatePath("/", "layout");
  return { ok: t(u.lang, "saved") };
}

export async function addCategoryAction(_: FormState, fd: FormData): Promise<FormState> {
  const u = await requireUser();
  if (!canManageLists(u)) return err(u, "noAccess");
  const nameRu = str(fd, "nameRu", 200);
  if (!nameRu) return err(u, "required");
  getDb().prepare("INSERT INTO category (name_ru, name_kk) VALUES (?,?)").run(nameRu, str(fd, "nameKk", 200));
  revalidatePath("/", "layout");
  return { ok: t(u.lang, "saved") };
}

export async function addUserAction(_: FormState, fd: FormData): Promise<FormState> {
  const u = await requireUser();
  const login = str(fd, "login", 100).toLowerCase();
  const name = str(fd, "name", 200);
  const password = String(fd.get("password") ?? "");
  const role = str(fd, "role") as Role;
  const org = getOrg(Number(fd.get("orgId")));
  const groupWide = fd.get("groupWide") === "1";
  if (!name || !org || !ROLES.includes(role)) return err(u, "required");
  if (!/^[a-z0-9._-]{2,}$/.test(login)) return err(u, "loginRule");
  if (!rolesForOrgKind(org.kind).includes(role)) return err(u, "roleMismatch");
  if (!canCreateUser(u, org, role, groupWide)) return err(u, "noAccess");
  if (password.length < 8) return err(u, "passwordShort");
  if (getDb().prepare("SELECT 1 FROM user WHERE login = ?").get(login)) return err(u, "loginTaken");
  getDb()
    .prepare("INSERT INTO user (login, password_hash, name, position, role, org_id, group_wide, lang) VALUES (?,?,?,?,?,?,?,?)")
    .run(login, await bcrypt.hash(password, 10), name, str(fd, "position", 200), role, org.id, groupWide ? 1 : 0, u.lang);
  revalidatePath("/", "layout");
  return { ok: t(u.lang, "saved") };
}

/** Включение и отключение записей справочников. Только администратор. */
export async function toggleActiveAction(fd: FormData) {
  const u = await requireUser();
  if (u.role !== "ADMIN") return;
  const table = str(fd, "table");
  const id = Number(fd.get("id"));
  if (!["org", "user", "category"].includes(table)) return;
  if (table === "user" && id === u.id) return;
  if (table === "org" && id === u.orgId) return;
  getDb().prepare(`UPDATE ${table} SET active = 1 - active WHERE id = ?`).run(id);
  revalidatePath("/", "layout");
}

// ---------- Профиль ----------

export async function setLangAction(fd: FormData) {
  const u = await requireUser();
  getDb().prepare("UPDATE user SET lang = ? WHERE id = ?").run(fd.get("lang") === "kk" ? "kk" : "ru", u.id);
  revalidatePath("/", "layout");
}

export async function saveSignatureAction(_: FormState, fd: FormData): Promise<FormState> {
  const u = await requireUser();
  const signature = signatureFrom(fd);
  if (!signature) return err(u, "needSignature");
  getDb().prepare("UPDATE user SET signature = ? WHERE id = ?").run(signature, u.id);
  revalidatePath("/", "layout");
  return { ok: t(u.lang, "saved") };
}

export async function removeSignatureAction() {
  const u = await requireUser();
  getDb().prepare("UPDATE user SET signature = NULL WHERE id = ?").run(u.id);
  revalidatePath("/", "layout");
}

export async function changePasswordAction(_: FormState, fd: FormData): Promise<FormState> {
  const u = await requireUser();
  const next = String(fd.get("next") ?? "");
  const row = getDb().prepare("SELECT password_hash FROM user WHERE id = ?").get(u.id) as { password_hash: string };
  if (!(await bcrypt.compare(String(fd.get("current") ?? ""), row.password_hash))) return err(u, "wrongPassword");
  if (next.length < 8) return err(u, "passwordShort");
  getDb().prepare("UPDATE user SET password_hash = ? WHERE id = ?").run(await bcrypt.hash(next, 10), u.id);
  return { ok: t(u.lang, "saved") };
}
