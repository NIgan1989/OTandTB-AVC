"use server";

import bcrypt from "bcryptjs";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  endSession, loginAllowed, loginFailed, loginSucceeded, requireUser, startSession, type SessionUser,
} from "@/lib/auth";
import { getAct, getBriefing, getHotwork, getItem, getOrg, getPermit, getPermitParts, listPpe, PERMIT_TEXT_FIELDS } from "@/lib/data";
import { nowKz, q, setSetting, todayKz, tx, type Q } from "@/lib/db";
import { t, type Key } from "@/lib/i18n";
import {
  canAcknowledge, canCreateOrg, canCreateUser, canIssue, canIssueFor, canManageLists, canReject,
  canReportOn, canReview, canSubmitFix, responsibleCompanyId, rolesForOrgKind,
  canCancelHotwork, canCollectActSign, canMakeAct, canSubmitHotworkFor, HOTWORK_KINDS, type HotworkKind,
  canConductBriefing, canEditBriefing, canManagePpe, BRIEFING_NEEDS_REASON, BRIEFING_TYPES,
  ORG_KINDS, ROLES, type BriefingType, type OrgKind, type Role,
  canAddPermitMember, canAddPermitShift, canCancelPermit, canSignPermitStep, canWorkOnPermit, canWritePermitFor,
  PERMIT_FREE_STEPS, PERMIT_READY, PERMIT_STEPS, type PermitKind, type PermitStep,
} from "@/lib/rules";
import { isAcceptableImage, isAcceptableScheme, isAcceptableVideo, saveUpload } from "@/lib/storage";

export type FormState = { error?: string; ok?: string } | null;

const str = (fd: FormData, k: string, max = 4000) => String(fd.get(k) ?? "").trim().slice(0, max);
const err = (u: SessionUser, k: Key): FormState => ({ error: t(u.lang, k) });

function signatureFrom(fd: FormData, name = "signature"): string | null {
  const s = String(fd.get(name) ?? "");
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

/** Следующий номер предписания. Вызывается внутри транзакции под блокировкой, чтобы номера не повторялись. */
async function nextNumber(query: Q): Promise<string> {
  await query("SELECT pg_advisory_xact_lock(7301)");
  const year = todayKz().slice(0, 4);
  const [row] = await query<{ n: number }>("SELECT COUNT(*)::int AS n FROM item WHERE number LIKE ?", [`П-${year}-%`]);
  return `П-${year}-${String(row.n + 1).padStart(4, "0")}`;
}

async function logEvent(query: Q, itemId: number, userId: number, type: string, comment = "", signature: string | null = null) {
  await query("INSERT INTO event (item_id, user_id, type, comment, signature, created_at) VALUES (?,?,?,?,?,?)", [
    itemId, userId, type, comment, signature, nowKz(),
  ]);
}

async function storePhotos(itemId: number, userId: number, kind: "BEFORE" | "AFTER", files: File[]) {
  for (const f of files) {
    const { id, mime } = await saveUpload(f);
    await q("INSERT INTO photo (id, item_id, kind, mime, user_id, created_at) VALUES (?,?,?,?,?,?)", [
      id, itemId, kind, mime, userId, nowKz(),
    ]);
  }
}

// ---------- Вход ----------

export async function loginAction(_: FormState, fd: FormData): Promise<FormState> {
  const login = str(fd, "login", 100).toLowerCase();
  const password = String(fd.get("password") ?? "");
  const lang = fd.get("lang") === "kk" ? "kk" : "ru";
  if (!loginAllowed(login)) return { error: t(lang, "tooMany") };
  const [row] = await q<{ id: number; password_hash: string }>(
    "SELECT u.id, u.password_hash FROM users u JOIN org o ON o.id = u.org_id WHERE u.login = ? AND u.active = 1 AND o.active = 1",
    [login]
  );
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
  const target = await getOrg(Number(fd.get("targetOrgId")));
  const categoryId = Number(fd.get("categoryId"));
  const place = str(fd, "place", 300);
  const description = str(fd, "description");
  const photos = imagesFrom(fd);
  const category = Number.isInteger(categoryId)
    ? (await q("SELECT id FROM category WHERE id = ? AND active = 1", [categoryId]))[0]
    : undefined;
  if (!target || !target.active || !category || !place || !description) return err(u, "required");
  if (!canReportOn(u, target)) return err(u, "noAccess");
  if (photos.length === 0) return err(u, "needPhoto");
  const companyId = responsibleCompanyId(u, target);
  if (!companyId) return err(u, "required");

  const issueNow = fd.get("issueNow") === "1" && canIssueFor(u, companyId);
  const term = issueNow ? dueFrom(fd) : null;
  if (issueNow && !term) return err(u, "needDue");
  const now = nowKz();
  const id = await tx(async (query) => {
    const [{ id: itemId }] = await query<{ id: number }>(
      `INSERT INTO item (number, status, reporter_id, company_id, target_org_id, category_id, place, description,
                         basis, measures, due, immediate, stop_work, created_at, issued_at, issued_by)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) RETURNING id`,
      [
        issueNow ? await nextNumber(query) : null,
        issueNow ? "ISSUED" : "REPORTED",
        u.id, companyId, target.id, categoryId, place, description,
        issueNow ? str(fd, "basis") : "",
        issueNow ? str(fd, "measures") : "",
        term?.due ?? null, term?.immediate ?? 0,
        issueNow && fd.get("stopWork") === "1" ? 1 : 0,
        now, issueNow ? now : null, issueNow ? u.id : null,
      ]
    );
    await logEvent(query, itemId, u.id, "REPORTED");
    if (issueNow) await logEvent(query, itemId, u.id, "ISSUED");
    return itemId;
  });
  await storePhotos(id, u.id, "BEFORE", photos);
  revalidatePath("/", "layout");
  redirect(`/items/${id}`);
}

export async function issueAction(_: FormState, fd: FormData): Promise<FormState> {
  const u = await requireUser();
  const it = await getItem(u, Number(fd.get("id")));
  if (!it || !canIssue(u, it)) return err(u, "noAccess");
  const term = dueFrom(fd);
  if (!term) return err(u, "needDue");
  await tx(async (query) => {
    const number = await nextNumber(query);
    const changed = await query(
      `UPDATE item SET status='ISSUED', number=?, basis=?, measures=?, due=?, immediate=?, stop_work=?, issued_at=?, issued_by=?
       WHERE id=? AND status='REPORTED' RETURNING id`,
      [number, str(fd, "basis"), str(fd, "measures"), term.due, term.immediate, fd.get("stopWork") === "1" ? 1 : 0, nowKz(), u.id, it.id]
    );
    if (changed.length) await logEvent(query, it.id, u.id, "ISSUED");
  });
  revalidatePath("/", "layout");
  return null;
}

export async function rejectAction(_: FormState, fd: FormData): Promise<FormState> {
  const u = await requireUser();
  const it = await getItem(u, Number(fd.get("id")));
  if (!it || !canReject(u, it)) return err(u, "noAccess");
  const comment = str(fd, "comment");
  if (!comment) return err(u, "required");
  await tx(async (query) => {
    const changed = await query("UPDATE item SET status='REJECTED', closed_at=? WHERE id=? AND status='REPORTED' RETURNING id", [nowKz(), it.id]);
    if (changed.length) await logEvent(query, it.id, u.id, "REJECTED", comment);
  });
  revalidatePath("/", "layout");
  return null;
}

export async function acknowledgeAction(_: FormState, fd: FormData): Promise<FormState> {
  const u = await requireUser();
  const it = await getItem(u, Number(fd.get("id")));
  if (!it || !canAcknowledge(u, it)) return err(u, "noAccess");
  const signature = signatureFrom(fd);
  if (!signature) return err(u, "needSignature");
  await tx(async (query) => {
    const changed = await query("UPDATE item SET status='IN_WORK' WHERE id=? AND status='ISSUED' RETURNING id", [it.id]);
    if (changed.length) await logEvent(query, it.id, u.id, "ACKNOWLEDGED", "", signature);
  });
  revalidatePath("/", "layout");
  return null;
}

export async function submitFixAction(_: FormState, fd: FormData): Promise<FormState> {
  const u = await requireUser();
  const it = await getItem(u, Number(fd.get("id")));
  if (!it || !canSubmitFix(u, it)) return err(u, "noAccess");
  const comment = str(fd, "comment");
  const photos = imagesFrom(fd);
  if (!comment) return err(u, "required");
  if (photos.length === 0) return err(u, "needPhoto");
  const changed = await tx(async (query) => {
    const rows = await query("UPDATE item SET status='ON_REVIEW' WHERE id=? AND status IN ('IN_WORK','RETURNED') RETURNING id", [it.id]);
    if (rows.length) await logEvent(query, it.id, u.id, "FIX_SUBMITTED", comment);
    return rows.length;
  });
  if (changed) await storePhotos(it.id, u.id, "AFTER", photos);
  revalidatePath("/", "layout");
  return null;
}

export async function reviewAction(_: FormState, fd: FormData): Promise<FormState> {
  const u = await requireUser();
  const it = await getItem(u, Number(fd.get("id")));
  if (!it || !canReview(u, it)) return err(u, "noAccess");
  const accept = fd.get("decision") === "accept";
  const comment = str(fd, "comment");
  const signature = signatureFrom(fd);
  if (accept && !signature) return err(u, "needSignature");
  if (!accept && !comment) return err(u, "returnNeedsComment");
  await tx(async (query) => {
    const changed = accept
      ? await query("UPDATE item SET status='CLOSED', closed_at=? WHERE id=? AND status='ON_REVIEW' RETURNING id", [nowKz(), it.id])
      : await query("UPDATE item SET status='RETURNED' WHERE id=? AND status='ON_REVIEW' RETURNING id", [it.id]);
    if (changed.length) await logEvent(query, it.id, u.id, accept ? "ACCEPTED" : "RETURNED", comment, accept ? signature : null);
  });
  revalidatePath("/", "layout");
  return null;
}

// ---------- Инструктажи ----------

export async function createBriefingAction(_: FormState, fd: FormData): Promise<FormState> {
  const u = await requireUser();
  const type = str(fd, "type") as BriefingType;
  const org = await getOrg(Number(fd.get("orgId")));
  const topic = str(fd, "topic");
  const reason = str(fd, "reason", 1000);
  const heldOn = str(fd, "heldOn");
  if (!BRIEFING_TYPES.includes(type) || !org || !org.active || !topic) return err(u, "required");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(heldOn) || heldOn > todayKz()) return err(u, "required");
  if (BRIEFING_NEEDS_REASON.includes(type) && !reason) return err(u, "brNeedReason");
  if (!canConductBriefing(u, org)) return err(u, "noAccess");
  const companyId = responsibleCompanyId(u, org);
  if (!companyId) return err(u, "required");
  const [{ id }] = await q<{ id: number }>(
    `INSERT INTO briefing (type, org_id, company_id, conductor_id, topic, reason, place, held_on, created_at)
     VALUES (?,?,?,?,?,?,?,?,?) RETURNING id`,
    [type, org.id, companyId, u.id, topic, reason, str(fd, "place", 300), heldOn, nowKz()]
  );
  revalidatePath("/", "layout");
  redirect(`/briefings/${id}`);
}

/** Видео к инструктажу: файл или ссылка. Прикрепляет проводящий, пока запись открыта. */
export async function setBriefingVideoAction(_: FormState, fd: FormData): Promise<FormState> {
  const u = await requireUser();
  const b = await getBriefing(u, Number(fd.get("id")));
  if (!b || !canEditBriefing(u, b)) return err(u, "noAccess");
  const file = fd.get("video");
  const url = str(fd, "videoUrl", 500);
  if (file instanceof File && file.size > 0) {
    if (!isAcceptableVideo(file)) return err(u, "brVideoBad");
    const saved = await saveUpload(file);
    await q("UPDATE briefing SET video_id = ?, video_mime = ?, video_url = NULL WHERE id = ?", [saved.id, saved.mime, b.id]);
  } else if (/^https:\/\/[^\s<>"']+$/i.test(url)) {
    await q("UPDATE briefing SET video_id = NULL, video_mime = NULL, video_url = ? WHERE id = ?", [url, b.id]);
  } else {
    return err(u, "brVideoBad");
  }
  revalidatePath("/", "layout");
  return null;
}

/** Работник расписывается пальцем на устройстве проводящего инструктаж. */
export async function addAttendeeAction(_: FormState, fd: FormData): Promise<FormState> {
  const u = await requireUser();
  const b = await getBriefing(u, Number(fd.get("id")));
  if (!b || !canEditBriefing(u, b)) return err(u, "noAccess");
  const fullName = str(fd, "fullName", 200);
  if (!fullName) return err(u, "required");
  const signature = signatureFrom(fd);
  if (!signature) return err(u, "needSignature");
  await q("INSERT INTO briefing_attendee (briefing_id, full_name, position, signature, signed_at) VALUES (?,?,?,?,?)", [
    b.id, fullName, str(fd, "position", 200), signature, nowKz(),
  ]);
  revalidatePath("/", "layout");
  return { ok: t(u.lang, "brSigned") };
}

export async function closeBriefingAction(_: FormState, fd: FormData): Promise<FormState> {
  const u = await requireUser();
  const b = await getBriefing(u, Number(fd.get("id")));
  if (!b || !canEditBriefing(u, b)) return err(u, "noAccess");
  if (b.attendees === 0) return err(u, "brNeedAttendee");
  const signature = signatureFrom(fd);
  if (!signature) return err(u, "needSignature");
  await q("UPDATE briefing SET status='CLOSED', closed_at=?, conductor_signature=? WHERE id=? AND status='OPEN'", [nowKz(), signature, b.id]);
  revalidatePath("/", "layout");
  return null;
}

export async function setRepeatMonthsAction(_: FormState, fd: FormData): Promise<FormState> {
  const u = await requireUser();
  if (!canManageLists(u)) return err(u, "noAccess");
  const n = Number(fd.get("months"));
  if (!Number.isInteger(n) || n < 1 || n > 36) return err(u, "required");
  await setSetting("briefing_repeat_months", String(n));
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
  const org = await getOrg(Number(fd.get("orgId")));
  const name = str(fd, "name", 200);
  const unit = str(fd, "unit", 20) || "шт";
  const min = Number(fd.get("minQty") || 0);
  const start = Number(fd.get("qty") || 0);
  if (!org || !org.active || !name) return err(u, "required");
  if (!Number.isInteger(min) || min < 0 || min > 100000 || !Number.isInteger(start) || start < 0 || start > 100000) return err(u, "ppeBadQty");
  if (!canManagePpe(u, org)) return err(u, "noAccess");
  await tx(async (query) => {
    const [{ id }] = await query<{ id: number }>("INSERT INTO ppe (org_id, name, unit, min_qty) VALUES (?,?,?,?) RETURNING id", [org.id, name, unit, min]);
    if (start > 0)
      await query("INSERT INTO ppe_move (ppe_id, kind, qty, note, user_id, created_at) VALUES (?,?,?,?,?,?)", [id, "IN", start, "", u.id, nowKz()]);
  });
  revalidatePath("/", "layout");
  return { ok: t(u.lang, "saved") };
}

export async function receivePpeAction(_: FormState, fd: FormData): Promise<FormState> {
  const u = await requireUser();
  const p = (await listPpe(u)).find((x) => x.id === Number(fd.get("ppeId")));
  if (!p) return err(u, "noAccess");
  const qty = qtyFrom(fd);
  if (!qty) return err(u, "ppeBadQty");
  await q("INSERT INTO ppe_move (ppe_id, kind, qty, note, user_id, created_at) VALUES (?,?,?,?,?,?)", [
    p.id, "IN", qty, str(fd, "note", 300), u.id, nowKz(),
  ]);
  revalidatePath("/", "layout");
  return { ok: t(u.lang, "saved") };
}

/** Выдача СИЗ работнику под его подпись пальцем. Больше остатка выдать нельзя. */
export async function issuePpeAction(_: FormState, fd: FormData): Promise<FormState> {
  const u = await requireUser();
  const ppeId = Number(fd.get("ppeId"));
  const qty = qtyFrom(fd);
  const name = str(fd, "recipientName", 200);
  if (!qty) return err(u, "ppeBadQty");
  if (!name) return err(u, "required");
  const signature = signatureFrom(fd);
  if (!signature) return err(u, "needSignature");
  const result = await tx(async (query) => {
    // Блокировка и пересчёт остатка внутри транзакции, чтобы две выдачи подряд не увели склад в минус.
    await query("SELECT pg_advisory_xact_lock(7303)");
    const p = (await listPpe(u, query)).find((x) => x.id === ppeId);
    if (!p) return "noAccess" as const;
    if (qty > p.stock) return "ppeNotEnough" as const;
    await query(
      "INSERT INTO ppe_move (ppe_id, kind, qty, recipient_name, recipient_position, signature, note, user_id, created_at) VALUES (?,?,?,?,?,?,?,?,?)",
      [ppeId, "OUT", qty, name, str(fd, "recipientPosition", 200), signature, str(fd, "note", 300), u.id, nowKz()]
    );
    return null;
  });
  if (result) return err(u, result);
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
    const parent = await getOrg(Number(fd.get("parentId")));
    if (!parent || parent.kind !== "GROUP_COMPANY") return err(u, "required");
    parentId = parent.id;
  }
  if (!canCreateOrg(u, kind, parentId)) return err(u, "noAccess");
  await q("INSERT INTO org (name, kind, parent_id, note) VALUES (?,?,?,?)", [name, kind, parentId, str(fd, "note", 300)]);
  revalidatePath("/", "layout");
  return { ok: t(u.lang, "saved") };
}

export async function addCategoryAction(_: FormState, fd: FormData): Promise<FormState> {
  const u = await requireUser();
  if (!canManageLists(u)) return err(u, "noAccess");
  const nameRu = str(fd, "nameRu", 200);
  if (!nameRu) return err(u, "required");
  await q("INSERT INTO category (name_ru, name_kk) VALUES (?,?)", [nameRu, str(fd, "nameKk", 200)]);
  revalidatePath("/", "layout");
  return { ok: t(u.lang, "saved") };
}

export async function addUserAction(_: FormState, fd: FormData): Promise<FormState> {
  const u = await requireUser();
  const login = str(fd, "login", 100).toLowerCase();
  const name = str(fd, "name", 200);
  const password = String(fd.get("password") ?? "");
  const role = str(fd, "role") as Role;
  const org = await getOrg(Number(fd.get("orgId")));
  const groupWide = fd.get("groupWide") === "1";
  if (!name || !org || !ROLES.includes(role)) return err(u, "required");
  if (!/^[a-z0-9._-]{2,}$/.test(login)) return err(u, "loginRule");
  if (!rolesForOrgKind(org.kind).includes(role)) return err(u, "roleMismatch");
  if (!canCreateUser(u, org, role, groupWide)) return err(u, "noAccess");
  if (password.length < 8) return err(u, "passwordShort");
  if ((await q("SELECT 1 AS x FROM users WHERE login = ?", [login])).length) return err(u, "loginTaken");
  await q("INSERT INTO users (login, password_hash, name, position, role, org_id, group_wide, lang) VALUES (?,?,?,?,?,?,?,?)", [
    login, await bcrypt.hash(password, 10), name, str(fd, "position", 200), role, org.id, groupWide ? 1 : 0, u.lang,
  ]);
  revalidatePath("/", "layout");
  return { ok: t(u.lang, "saved") };
}

/** Включение и отключение записей справочников. Только администратор. */
export async function toggleActiveAction(fd: FormData) {
  const u = await requireUser();
  if (u.role !== "ADMIN") return;
  const table = { org: "org", user: "users", category: "category" }[str(fd, "table")];
  const id = Number(fd.get("id"));
  if (!table || !Number.isInteger(id)) return;
  if (table === "users" && id === u.id) return;
  if (table === "org" && id === u.orgId) return;
  await q(`UPDATE ${table} SET active = 1 - active WHERE id = ?`, [id]);
  revalidatePath("/", "layout");
}

// ---------- Профиль ----------

export async function setLangAction(fd: FormData) {
  const u = await requireUser();
  await q("UPDATE users SET lang = ? WHERE id = ?", [fd.get("lang") === "kk" ? "kk" : "ru", u.id]);
  revalidatePath("/", "layout");
}

export async function saveSignatureAction(_: FormState, fd: FormData): Promise<FormState> {
  const u = await requireUser();
  const signature = signatureFrom(fd);
  if (!signature) return err(u, "needSignature");
  await q("UPDATE users SET signature = ? WHERE id = ?", [signature, u.id]);
  revalidatePath("/", "layout");
  return { ok: t(u.lang, "saved") };
}

export async function removeSignatureAction() {
  const u = await requireUser();
  await q("UPDATE users SET signature = NULL WHERE id = ?", [u.id]);
  revalidatePath("/", "layout");
}

export async function changePasswordAction(_: FormState, fd: FormData): Promise<FormState> {
  const u = await requireUser();
  const next = String(fd.get("next") ?? "");
  const [row] = await q<{ password_hash: string }>("SELECT password_hash FROM users WHERE id = ?", [u.id]);
  if (!(await bcrypt.compare(String(fd.get("current") ?? ""), row.password_hash))) return err(u, "wrongPassword");
  if (next.length < 8) return err(u, "passwordShort");
  await q("UPDATE users SET password_hash = ? WHERE id = ?", [await bcrypt.hash(next, 10), u.id]);
  return { ok: t(u.lang, "saved") };
}

// ---------- Акт о нарушении ----------

export async function createActAction(_: FormState, fd: FormData): Promise<FormState> {
  const u = await requireUser();
  const it = await getItem(u, Number(fd.get("id")));
  if (!it || !canMakeAct(u, it)) return err(u, "noAccess");
  const actDate = str(fd, "actDate");
  const actTime = str(fd, "actTime");
  const name = str(fd, "violatorName", 200);
  const position = str(fd, "violatorPosition", 200);
  const body = str(fd, "body");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(actDate) || actDate > todayKz() || !/^\d{2}:\d{2}$/.test(actTime) || !name || !body) {
    return err(u, "required");
  }
  const signature = signatureFrom(fd);
  if (!signature) return err(u, "needSignature");
  const violator = [name, position, it.targetOrgName].filter(Boolean).join(", ");
  const created = await tx(async (query) => {
    const rows = await query(
      `INSERT INTO act (item_id, author_id, act_date, act_time, violator, body, author_signature, created_at)
       VALUES (?,?,?,?,?,?,?,?) ON CONFLICT (item_id) DO NOTHING RETURNING id`,
      [it.id, u.id, actDate, actTime, violator, body, signature, nowKz()]
    );
    if (rows.length) await logEvent(query, it.id, u.id, "ACT_CREATED");
    return rows.length > 0;
  });
  if (!created) return err(u, "actExists");
  revalidatePath("/", "layout");
  return null;
}

/** Подпись в акте: нарушитель (с объяснением) или представитель организации. Подписывают пальцем на экране. */
export async function signActAction(_: FormState, fd: FormData): Promise<FormState> {
  const u = await requireUser();
  const it = await getItem(u, Number(fd.get("id")));
  if (!it || !canCollectActSign(u, it)) return err(u, "noAccess");
  const act = await getAct(it.id);
  if (!act) return err(u, "noAccess");
  const signature = signatureFrom(fd);
  if (!signature) return err(u, "needSignature");
  const now = nowKz();
  let changed: unknown[];
  if (fd.get("who") === "violator") {
    changed = await q(
      "UPDATE act SET explanation = ?, violator_signature = ?, violator_signed_at = ? WHERE id = ? AND violator_signature IS NULL RETURNING id",
      [str(fd, "explanation", 2000), signature, now, act.id]
    );
  } else {
    const repName = [str(fd, "repName", 200), str(fd, "repPosition", 200)].filter(Boolean).join(", ");
    if (!repName) return err(u, "required");
    changed = await q(
      "UPDATE act SET rep_name = ?, rep_signature = ?, rep_signed_at = ? WHERE id = ? AND rep_signature IS NULL RETURNING id",
      [repName, signature, now, act.id]
    );
  }
  if (!changed.length) return err(u, "actSignedAlready");
  revalidatePath("/", "layout");
  return { ok: t(u.lang, "actSignOk") };
}

// ---------- Заявки на огневые и газоопасные работы ----------

export async function addHotworkAction(_: FormState, fd: FormData): Promise<FormState> {
  const u = await requireUser();
  const org = await getOrg(Number(fd.get("orgId")));
  const kind = str(fd, "kind") as HotworkKind;
  const workDate = str(fd, "workDate");
  const timeFrom = str(fd, "timeFrom");
  const place = str(fd, "place", 300);
  const responsible = str(fd, "responsible", 200);
  if (!org || !org.active || !HOTWORK_KINDS.includes(kind) || !place || !responsible) return err(u, "required");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(workDate) || !/^\d{2}:\d{2}$/.test(timeFrom)) return err(u, "required");
  if (workDate < todayKz()) return err(u, "hotPast");
  if (!canSubmitHotworkFor(u, org)) return err(u, "noAccess");
  const companyId = org.kind === "GROUP_COMPANY" ? org.id : org.parentId;
  if (!companyId) return err(u, "required");
  await q(
    "INSERT INTO hotwork (work_date, kind, org_id, company_id, place, time_from, responsible, created_by, created_at) VALUES (?,?,?,?,?,?,?,?,?)",
    [workDate, kind, org.id, companyId, place, timeFrom, responsible, u.id, nowKz()]
  );
  revalidatePath("/", "layout");
  // Показываем сводку на дату заявки, чтобы подавший сразу увидел свою строку.
  redirect(`/hotworks?date=${workDate}`);
}

export async function cancelHotworkAction(_: FormState, fd: FormData): Promise<FormState> {
  const u = await requireUser();
  const h = await getHotwork(u, Number(fd.get("id")));
  if (!h || !canCancelHotwork(u, h)) return err(u, "noAccess");
  await q("UPDATE hotwork SET cancelled = 1 WHERE id = ?", [h.id]);
  revalidatePath("/", "layout");
  return null;
}

// ---------- Наряды-допуски ----------

const DT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;
const dtFrom = (fd: FormData, k: string) => {
  const v = str(fd, k, 20);
  return DT.test(v) ? v.replace("T", " ") : null;
};

/** Единый сквозной номер наряда для всех видов: НД-год-порядковый. Под блокировкой, чтобы номера не повторялись. */
async function nextPermitNumber(query: Q): Promise<string> {
  await query("SELECT pg_advisory_xact_lock(7304)");
  const year = todayKz().slice(0, 4);
  const [row] = await query<{ n: number }>("SELECT COUNT(*)::int AS n FROM permit WHERE number LIKE ?", [`НД-${year}-%`]);
  return `НД-${year}-${String(row.n + 1).padStart(4, "0")}`;
}

function schemeFrom(fd: FormData): File | null | "bad" {
  const f = fd.get("scheme");
  if (!(f instanceof File) || f.size === 0) return null;
  return isAcceptableScheme(f) ? f : "bad";
}

export async function createPermitAction(_: FormState, fd: FormData): Promise<FormState> {
  const u = await requireUser();
  const kind = str(fd, "kind") as PermitKind;
  if (!PERMIT_READY.includes(kind)) return err(u, "permTemplateMissing");
  const org = await getOrg(Number(fd.get("orgId")));
  if (!org || !org.active) return err(u, "required");
  if (!canWritePermitFor(u, org)) return err(u, "noAccess");
  const people = {
    producerName: str(fd, "producerName", 200), producerInfo: str(fd, "producerInfo", 400),
    admitterName: str(fd, "admitterName", 200), admitterPosition: str(fd, "admitterPosition", 200),
    managerName: str(fd, "managerName", 200), managerPosition: str(fd, "managerPosition", 200),
    issuerName: str(fd, "issuerName", 200), issuerPosition: str(fd, "issuerPosition", 200),
  };
  const data: Record<string, string> = {};
  for (const k of PERMIT_TEXT_FIELDS) data[k] = str(fd, k, 6000);
  if (!people.producerName || !people.admitterName || !people.managerName || !people.issuerName || !data.place) {
    return err(u, "required");
  }
  const signature = signatureFrom(fd);
  if (!signature) return err(u, "needSignature");
  const scheme = schemeFrom(fd);
  if (scheme === "bad") return err(u, "permSchemeBad");
  const stored = scheme ? await saveUpload(scheme) : null;
  const companyId = responsibleCompanyId(u, org);
  if (!companyId) return err(u, "noAccess");
  const now = nowKz();
  const id = await tx(async (query) => {
    const number = await nextPermitNumber(query);
    const [row] = await query<{ id: number }>(
      `INSERT INTO permit (kind, number, org_id, company_id, producer_name, producer_info, admitter_name, admitter_position,
         manager_name, manager_position, issuer_name, issuer_position, data, scheme_id, scheme_mime, created_by, created_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) RETURNING id`,
      [kind, number, org.id, companyId, people.producerName, people.producerInfo, people.admitterName, people.admitterPosition,
        people.managerName, people.managerPosition, people.issuerName, people.issuerPosition, JSON.stringify(data),
        stored?.id ?? null, stored?.mime ?? null, u.id, now]
    );
    await query(
      "INSERT INTO permit_sign (permit_id, step, full_name, position, signature, user_id, signed_at) VALUES (?,?,?,?,?,?,?)",
      [row.id, "ISSUER", people.issuerName, people.issuerPosition, signature, u.id, now]
    );
    return row.id;
  });
  redirect(`/permits/${id}`);
}

async function permitForWork(u: SessionUser, fd: FormData) {
  const p = await getPermit(u, Number(fd.get("id")));
  return p && canWorkOnPermit(u, p) ? p : null;
}

export async function signPermitAction(_: FormState, fd: FormData): Promise<FormState> {
  const u = await requireUser();
  const p = await permitForWork(u, fd);
  if (!p) return err(u, "noAccess");
  const step = str(fd, "step") as PermitStep;
  if (!PERMIT_STEPS.includes(step)) return err(u, "noAccess");
  const parts = await getPermitParts(p.id);
  if (!canSignPermitStep(step, p.status, new Set(parts.sign.keys()), parts.members.length)) return err(u, "permStepNotNow");
  const signature = signatureFrom(fd);
  if (!signature) return err(u, "needSignature");
  // Участники наряда указаны один раз при оформлении и подставляются в подписи без перепечатывания.
  let fullName = "", position = "";
  if (PERMIT_FREE_STEPS.includes(step)) {
    fullName = str(fd, "fullName", 200);
    position = str(fd, "position", 200);
  } else if (step === "MANAGER") {
    [fullName, position] = [p.managerName, p.managerPosition];
  } else if (step === "ADMIT" || step === "ACCEPT") {
    [fullName, position] = [p.admitterName, p.admitterPosition];
  } else {
    [fullName, position] = [p.producerName, p.producerInfo];
  }
  if (!fullName) return err(u, "required");
  const note = step === "MEASURES" ? str(fd, "note", 500) : "";
  const at = step === "START" || step === "HANDOVER" ? dtFrom(fd, "at") : null;
  if ((step === "START" || step === "HANDOVER") && !at) return err(u, "required");
  const now = nowKz();
  const ok = await tx(async (query) => {
    const ins = await query(
      `INSERT INTO permit_sign (permit_id, step, full_name, position, note, signature, user_id, signed_at)
       VALUES (?,?,?,?,?,?,?,?) ON CONFLICT (permit_id, step) DO NOTHING RETURNING id`,
      [p.id, step, fullName, position, note, signature, u.id, now]
    );
    if (!ins.length) return false;
    if (step === "ADMIT") await query("UPDATE permit SET status = 'OPEN', opened_at = ? WHERE id = ? AND status = 'DRAFT'", [now, p.id]);
    if (step === "START") await query("UPDATE permit SET started_at = ? WHERE id = ?", [at, p.id]);
    if (step === "HANDOVER") await query("UPDATE permit SET finished_at = ? WHERE id = ?", [at, p.id]);
    if (step === "ACCEPT") await query("UPDATE permit SET status = 'CLOSED', closed_at = ? WHERE id = ? AND status = 'OPEN'", [now, p.id]);
    return true;
  });
  if (!ok) return err(u, "actSignedAlready");
  revalidatePath(`/permits/${p.id}`);
  return { ok: t(u.lang, "actSignOk") };
}

export async function addPermitMemberAction(_: FormState, fd: FormData): Promise<FormState> {
  const u = await requireUser();
  const p = await permitForWork(u, fd);
  if (!p) return err(u, "noAccess");
  const parts = await getPermitParts(p.id);
  if (!canAddPermitMember(p.status, new Set(parts.sign.keys()))) return err(u, "permStepNotNow");
  const workAt = dtFrom(fd, "workAt");
  const fullName = str(fd, "fullName", 200);
  const worker = signatureFrom(fd, "signature");
  const admitter = signatureFrom(fd, "admitterSignature");
  if (!workAt || !fullName) return err(u, "required");
  if (!worker || !admitter) return err(u, "needSignature");
  await q(
    `INSERT INTO permit_member (permit_id, work_at, full_name, profession, signature, admitter_signature, signed_at)
     VALUES (?,?,?,?,?,?,?)`,
    [p.id, workAt, fullName, str(fd, "profession", 200), worker, admitter, nowKz()]
  );
  revalidatePath(`/permits/${p.id}`);
  return { ok: t(u.lang, "brSigned") };
}

export async function addPermitShiftAction(_: FormState, fd: FormData): Promise<FormState> {
  const u = await requireUser();
  const p = await permitForWork(u, fd);
  if (!p) return err(u, "noAccess");
  const parts = await getPermitParts(p.id);
  if (!canAddPermitShift(p.status, new Set(parts.sign.keys()))) return err(u, "permStepNotNow");
  const at = dtFrom(fd, "shiftAt");
  const crew = Number(fd.get("crew"));
  const names = [str(fd, "outName", 200), str(fd, "inName", 200), str(fd, "admitName", 200)];
  const sigs = [signatureFrom(fd, "outSignature"), signatureFrom(fd, "inSignature"), signatureFrom(fd, "admitSignature")];
  if (!at || !Number.isInteger(crew) || crew < 1 || crew > 500 || names.some((n) => !n)) return err(u, "required");
  if (sigs.some((x) => !x)) return err(u, "needSignature");
  await q(
    `INSERT INTO permit_shift (permit_id, shift_at, out_name, out_signature, crew, in_name, in_signature, admit_name, admit_signature, created_at)
     VALUES (?,?,?,?,?,?,?,?,?,?)`,
    [p.id, at, names[0], sigs[0], crew, names[1], sigs[1], names[2], sigs[2], nowKz()]
  );
  revalidatePath(`/permits/${p.id}`);
  return { ok: t(u.lang, "permShiftAdded") };
}

export async function uploadPermitSchemeAction(_: FormState, fd: FormData): Promise<FormState> {
  const u = await requireUser();
  const p = await permitForWork(u, fd);
  if (!p) return err(u, "noAccess");
  const scheme = schemeFrom(fd);
  if (!scheme) return err(u, "required");
  if (scheme === "bad") return err(u, "permSchemeBad");
  const stored = await saveUpload(scheme);
  await q("UPDATE permit SET scheme_id = ?, scheme_mime = ? WHERE id = ?", [stored.id, stored.mime, p.id]);
  revalidatePath(`/permits/${p.id}`);
  return { ok: t(u.lang, "permSchemeSaved") };
}

export async function cancelPermitAction(_: FormState, fd: FormData): Promise<FormState> {
  const u = await requireUser();
  const p = await getPermit(u, Number(fd.get("id")));
  if (!p || !canCancelPermit(u, p)) return err(u, "noAccess");
  await q("UPDATE permit SET status = 'CANCELLED', cancelled_at = ? WHERE id = ? AND status IN ('DRAFT','OPEN')", [nowKz(), p.id]);
  revalidatePath(`/permits/${p.id}`);
  return { ok: t(u.lang, "permCancelled") };
}
