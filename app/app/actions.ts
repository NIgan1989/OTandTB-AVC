"use server";

import bcrypt from "bcryptjs";
import { after } from "next/server";
import crypto from "node:crypto";
import { headers } from "next/headers";
import { appUrl, botUsername, broadcastNews, deliver, notifyHotwork, notifyItem, sendMessage, setWebhook, telegramEnabled } from "@/lib/telegram";
import type { NotifyEvent } from "@/lib/rules";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  endSession, getUser, loginAllowed, registerAllowed, revokeSessions, loginFailed, loginSucceeded, requireUser, startSession, type SessionUser,
} from "@/lib/auth";
import { markNewsRead } from "@/lib/data";
import { getAct, getBriefing, getDoc, getHotwork, getItem, getOrg, getPermit, getPermitParts, getPermitTemplate, getWorker, abvrDone, listCertTypes, listOrgs, listProfessions, listPpe, listWorkerRefs, listWorkers, listDocSections, PERMIT_TEXT_FIELDS, telegramUsers } from "@/lib/data";
import { ADMIN_EMAILS, attendanceEditDays, nowKz, q, setSetting, todayKz, tx, type Q } from "@/lib/db";
import { t, tk, type Key } from "@/lib/i18n";
import {
  canAcknowledge, canCreateOrg, canCreateUser, canIssue, canIssueFor, canManageLists, canReject,
  canReportOn, canReview, canSubmitFix, responsibleCompanyId, rolesForOrgKind,
  canCancelHotwork, canCollectActSign, canMakeAct, canSubmitHotworkFor, HOTWORK_KINDS, type HotworkKind,
  canConductBriefing, canEditBriefing, canManagePpe, BRIEFING_NEEDS_REASON, BRIEFING_TYPES,
  ORG_KINDS, ROLES, ITEM_SCOPES, type ItemScope, type BriefingType, type OrgKind, type Role,
  canManageWorkers, canMarkAttendance, certValidUntil, isIin, parseCsv, parseDate, canManageDocs,
  canAddPermitMember, canAddPermitShift, canCancelPermit, canSignPermitStep, canWorkOnPermit, canWritePermitFor,
  canWritePermit, canEditPermit, canReturnPermit, canAddAnnex, annexMissing, minCrew, needsAnnex, permitIssueBlockers, permitPaused,
  permitRoleConflict, requiredApprovers, AGREE_STEPS, ANNEX_KINDS, APPROVERS, CONTROL_HOURS, WORK_TYPES,
  PERMIT_FREE_STEPS, PERMIT_STEPS, type AnnexKind, type PermitStep,
  canUseFeedback, canReviewSignup, BASE_ROLE, PPE_WRITEOFF_REASONS, canPublishNews, canArchiveNews, NEWS_KINDS, type NewsKind,
} from "@/lib/rules";
import { KG_CATEGORIES, KG_TYPES } from "@/lib/korgau";
import { SECTIONS, sectionAllowed } from "@/lib/access";
import { addDays, isDay, repeatLastMarking, saveAttendance } from "@/lib/attendance";
import { pushToUser, removeSubscription, saveSubscription } from "@/lib/push";
import { extractDocMeta, type DocMeta } from "@/lib/docMeta";
import { fileText } from "@/lib/clauses";
import { attachClauses, getClauseHits, readDocText, setDocText, suggestClauses, type ClauseHit } from "@/lib/docClauses";
import { docMime, isAcceptableDoc, isAcceptableImage, isAcceptableScheme, isAcceptableVideo, saveDocFile, saveUpload } from "@/lib/storage";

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

/** Уведомление в Telegram уходит после ответа, чтобы не задерживать пользователя. */
function notifyLater(itemId: number, event: NotifyEvent, actorId: number, comment = "") {
  after(() => notifyItem(itemId, event, actorId, comment).catch((e) => console.warn("[notify]", e)));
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
  const login = String(fd.get("login") ?? "").trim().toLowerCase();
  const password = String(fd.get("password") ?? "");
  const lang = fd.get("lang") === "kk" ? "kk" : "ru";
  if (!login || !password) return { error: t(lang, "required") };
  if (login.length > EMAIL_MAX) return { error: t(lang, "badLogin") };
  if (!loginAllowed(login)) return { error: t(lang, "tooMany") };
  const [row] = await q<{ id: number; password_hash: string; active: number; pending: number; org_active: number }>(
    `SELECT u.id, u.password_hash, u.active, u.pending, o.active AS org_active
     FROM users u JOIN org o ON o.id = u.org_id WHERE u.login = ?`,
    [login]
  );
  // Хеш сравнивается и для несуществующего логина, чтобы время ответа не выдавало его наличие.
  const ok = await bcrypt.compare(password, row?.password_hash ?? "$2b$10$0000000000000000000000000000000000000000000000000000a");
  if (!row || !ok) {
    loginFailed(login);
    return { error: t(lang, "badLogin") };
  }
  loginSucceeded(login);
  // О состоянии учётной записи говорим только тому, кто знает пароль.
  if (row.pending) return { error: t(lang, "signupWaiting") };
  if (!row.active || !row.org_active) return { error: t(lang, "accountOff") };
  await q("UPDATE users SET last_login_at = ? WHERE id = ?", [nowKz(), row.id]);
  await startSession(row.id);
  const next = str(fd, "next", 300);
  redirect(next.startsWith("/") && !next.startsWith("//") ? next : "/");
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
/** Предел длины почты; длиннее не принимается нигде, а не обрезается. */
const EMAIL_MAX = 100;
const emailOk = (e: string) => e.length <= EMAIL_MAX && EMAIL_RE.test(e);

/** Компания группы, к которой относится организация: она сама или её родитель. */
const companyOf = (org: { id: number; kind: OrgKind; parentId: number | null }) =>
  org.kind === "GROUP_COMPANY" ? org.id : org.parentId;

/**
 * Регистрация. Пользователь указывает почту, организацию и нужную роль и сразу входит в систему
 * с базовыми правами сотрудника. Запрошенную роль выдаёт инженер ТБ его компании или администратор;
 * им приходит уведомление. Почты администраторов получают роль администратора сразу.
 */
export async function registerAction(_: FormState, fd: FormData): Promise<FormState> {
  const lang = fd.get("lang") === "kk" ? "kk" : "ru";
  const name = str(fd, "name", 200).replace(/\s+/g, " ");
  const position = str(fd, "position", 200);
  const phone = str(fd, "phone", 40);
  const email = String(fd.get("email") ?? "").trim().toLowerCase();
  const password = String(fd.get("password") ?? "");
  const isAdmin = ADMIN_EMAILS.includes(email);
  const role = (isAdmin ? "ADMIN" : str(fd, "role")) as Role;
  const org = await getOrg(Number(fd.get("orgId")));
  if (!name || !position || !phone || !email || !org || !org.active || !ROLES.includes(role)) {
    return { error: t(lang, "required") };
  }
  if (name.split(" ").length < 2) return { error: t(lang, "signupFullName") };
  if (!emailOk(email)) return { error: t(lang, "emailRule") };
  if (!/^\+?[\d\s()-]{10,}$/.test(phone)) return { error: t(lang, "signupPhone") };
  if ((role === "ADMIN") !== isAdmin || !rolesForOrgKind(org.kind).includes(role)) return { error: t(lang, "roleMismatch") };
  if (isAdmin && org.kind !== "GROUP_COMPANY") return { error: t(lang, "roleMismatch") };
  if (password.length < 8 || !/\d/.test(password) || !/\D/.test(password)) return { error: t(lang, "passwordRule") };
  if (password !== String(fd.get("password2") ?? "")) return { error: t(lang, "passwordMismatch") };
  if (fd.get("agree") !== "1") return { error: t(lang, "signupAgreeNeed") };
  const h = await headers();
  const ip = (h.get("x-forwarded-for") ?? "").split(",")[0].trim() || h.get("x-real-ip") || "local";
  if (!registerAllowed(ip)) return { error: t(lang, "tooMany") };
  if ((await q("SELECT 1 AS x FROM users WHERE login = ?", [email])).length) return { error: t(lang, "emailTaken") };
  const granted: Role = isAdmin ? "ADMIN" : BASE_ROLE;
  // Любую роль, кроме администратора по списку, подтверждает инженер ТБ; до этого видно только профиль.
  const requested = isAdmin ? null : role;
  const [created] = await q<{ id: number }>(
    `INSERT INTO users (login, password_hash, name, position, phone, role, requested_role, org_id, group_wide, lang, active, pending, created_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,1,0,?) RETURNING id`,
    [email, await bcrypt.hash(password, 10), name, position, phone, granted, requested, org.id, isAdmin ? 1 : 0, lang, nowKz()]
  );
  const company = companyOf(org);
  if (company && requested) after(() => notifySignup(company, name, org.name, requested).catch((e) => console.warn("[notify]", e)));
  await q("UPDATE users SET last_login_at = ? WHERE id = ?", [nowKz(), created.id]);
  await startSession(created.id);
  redirect("/");
}

/** Сообщить администраторам и ТБ компании о запросе роли: в Telegram и пушем. */
async function notifySignup(companyId: number, name: string, orgName: string, role: Role) {
  const users = (await telegramUsers()).filter((x) => canReviewSignup(x, companyId));
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const link = appUrl() ? `\n${appUrl()}/lists?tab=users` : "";
  for (const r of users) {
    const L = r.lang;
    await deliver(r, `<b>${t(L, "roleRequestNew")}</b>\n${esc(name)}\n${esc(orgName)} · ${tk(L, "role", role)}${link}`, {
      title: t(L, "roleRequestNew"),
      body: `${name}\n${orgName} · ${tk(L, "role", role)}`,
      url: "/lists?tab=users",
      tag: "signup",
    });
  }
}

/** Компания группы пользователя, если смотрящий вправе выдавать ему роли. */
async function reviewableUser(u: SessionUser, id: number) {
  const [row] = await q<{ org_id: number; role: Role }>("SELECT org_id, role FROM users WHERE id = ? AND removed = 0", [id]);
  const org = row && (await getOrg(row.org_id));
  const company = org && companyOf(org);
  if (!row || !company || !canReviewSignup(u, company)) return null;
  // Администратора меняет только администратор.
  if (row.role === "ADMIN" && u.role !== "ADMIN") return null;
  return { company, role: row.role };
}

/** Выдать роль (по запросу или по своему решению) либо отклонить запрос. */
export async function reviewSignupAction(_: FormState, fd: FormData): Promise<FormState> {
  const u = await requireUser();
  const id = Number(fd.get("id"));
  if (id === u.id) return err(u, "noAccess");
  const target = await reviewableUser(u, id);
  if (!target) return err(u, "noAccess");
  if (fd.get("decision") === "reject") {
    await q("UPDATE users SET requested_role = NULL WHERE id = ?", [id]);
    revalidatePath("/", "layout");
    return { ok: t(u.lang, "saved") };
  }
  const org = await getOrg(Number(fd.get("orgId")));
  const role = str(fd, "role") as Role;
  if (!org || !org.active || !ROLES.includes(role)) return err(u, "required");
  // Организацию можно поправить, но в пределах той же компании группы.
  if (companyOf(org) !== target.company) return err(u, "noAccess");
  if (!rolesForOrgKind(org.kind).includes(role)) return err(u, "roleMismatch");
  const wide = role === "ADMIN";
  if (!canCreateUser(u, org, role, wide)) return err(u, "noAccess");
  await q(
    "UPDATE users SET org_id = ?, role = ?, group_wide = CASE WHEN ? = 1 THEN 1 WHEN role = 'ADMIN' THEN 0 ELSE group_wide END, requested_role = NULL, pending = 0, active = 1 WHERE id = ?",
    [org.id, role, wide ? 1 : 0, id]
  );
  revalidatePath("/", "layout");
  return { ok: t(u.lang, "signupApproved") };
}

/**
 * Удалить пользователя: вход закрывается, из списков он пропадает, почта освобождается.
 * Всё, что он оформил (нарушения, подписи, записи журналов), остаётся с его именем.
 */
export async function deleteUserAction(_: FormState, fd: FormData): Promise<FormState> {
  const u = await requireUser();
  const id = Number(fd.get("id"));
  if (id === u.id || !(await reviewableUser(u, id))) return err(u, "noAccess");
  await q(
    "UPDATE users SET removed = 1, active = 0, requested_role = NULL, session_ver = session_ver + 1, login = login || '#' || id WHERE id = ?",
    [id]
  );
  revalidatePath("/", "layout");
  return { ok: t(u.lang, "userDeleted") };
}

export async function logoutAction() {
  await endSession();
  redirect("/login?out=1");
}

export async function logoutAllAction() {
  const u = await getUser();
  if (u) await revokeSessions(u.id);
  await endSession();
  redirect("/login?out=all");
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
  const clauses = issueNow ? await clausesFrom(fd) : [];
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
    if (issueNow) await attachClauses(query, itemId, clauses);
    await logEvent(query, itemId, u.id, "REPORTED");
    if (issueNow) await logEvent(query, itemId, u.id, "ISSUED");
    return itemId;
  });
  await storePhotos(id, u.id, "BEFORE", photos);
  notifyLater(id, issueNow ? "ISSUED" : "REPORTED", u.id);
  revalidatePath("/", "layout");
  redirect(`/items/${id}`);
}

/** Пункты инструкций, отмеченные в форме предписания. */
const clausesFrom = (fd: FormData) => getClauseHits(fd.getAll("clause").map(Number));

export async function issueAction(_: FormState, fd: FormData): Promise<FormState> {
  const u = await requireUser();
  const it = await getItem(u, Number(fd.get("id")));
  if (!it || !canIssue(u, it)) return err(u, "noAccess");
  const term = dueFrom(fd);
  if (!term) return err(u, "needDue");
  const clauses = await clausesFrom(fd);
  const done = await tx(async (query) => {
    const number = await nextNumber(query);
    const changed = await query(
      `UPDATE item SET status='ISSUED', number=?, basis=?, measures=?, due=?, immediate=?, stop_work=?, issued_at=?, issued_by=?
       WHERE id=? AND status='REPORTED' RETURNING id`,
      [number, str(fd, "basis"), str(fd, "measures"), term.due, term.immediate, fd.get("stopWork") === "1" ? 1 : 0, nowKz(), u.id, it.id]
    );
    if (changed.length) {
      await attachClauses(query, it.id, clauses);
      await logEvent(query, it.id, u.id, "ISSUED");
    }
    return changed.length > 0;
  });
  if (done) notifyLater(it.id, "ISSUED", u.id);
  revalidatePath("/", "layout");
  return null;
}

export async function rejectAction(_: FormState, fd: FormData): Promise<FormState> {
  const u = await requireUser();
  const it = await getItem(u, Number(fd.get("id")));
  if (!it || !canReject(u, it)) return err(u, "noAccess");
  const comment = str(fd, "comment");
  if (!comment) return err(u, "required");
  const done = await tx(async (query) => {
    const changed = await query("UPDATE item SET status='REJECTED', closed_at=? WHERE id=? AND status='REPORTED' RETURNING id", [nowKz(), it.id]);
    if (changed.length) await logEvent(query, it.id, u.id, "REJECTED", comment);
    return changed.length > 0;
  });
  if (done) notifyLater(it.id, "REJECTED", u.id, comment);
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
  if (changed) {
    await storePhotos(it.id, u.id, "AFTER", photos);
    notifyLater(it.id, "FIX_SUBMITTED", u.id, comment);
  }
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
  const done = await tx(async (query) => {
    const changed = accept
      ? await query("UPDATE item SET status='CLOSED', closed_at=? WHERE id=? AND status='ON_REVIEW' RETURNING id", [nowKz(), it.id])
      : await query("UPDATE item SET status='RETURNED' WHERE id=? AND status='ON_REVIEW' RETURNING id", [it.id]);
    if (changed.length) await logEvent(query, it.id, u.id, accept ? "ACCEPTED" : "RETURNED", comment, accept ? signature : null);
    return changed.length > 0;
  });
  if (done) notifyLater(it.id, accept ? "ACCEPTED" : "RETURNED", u.id, comment);
  revalidatePath("/", "layout");
  return null;
}

// ---------- Инструктажи ----------

export async function createBriefingAction(_: FormState, fd: FormData): Promise<FormState> {
  const u = await requireUser();
  if (!(await sectionAllowed(u, "briefings"))) return err(u, "noAccess");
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
  if (!(await sectionAllowed(u, "briefings"))) return err(u, "noAccess");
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
  if (!(await sectionAllowed(u, "briefings"))) return err(u, "noAccess");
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
  if (!(await sectionAllowed(u, "briefings"))) return err(u, "noAccess");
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
  if (!(await sectionAllowed(u, "ppe"))) return err(u, "noAccess");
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
  if (!(await sectionAllowed(u, "ppe"))) return err(u, "noAccess");
  const qty = qtyFrom(fd);
  if (!qty) return err(u, "ppeBadQty");
  const ppeId = Number(fd.get("ppeId"));
  // Та же блокировка, что у удаления и пересчёта: приход не проскочит в уже удаляемую позицию.
  const result = await tx(async (query) => {
    await query("SELECT pg_advisory_xact_lock(7303)");
    const p = (await listPpe(u, query)).find((x) => x.id === ppeId);
    if (!p) return "noAccess" as const;
    await query("INSERT INTO ppe_move (ppe_id, kind, qty, note, user_id, created_at) VALUES (?,?,?,?,?,?)", [
      p.id, "IN", qty, str(fd, "note", 300), u.id, nowKz(),
    ]);
    return null;
  });
  if (result) return err(u, result);
  revalidatePath("/", "layout");
  return { ok: t(u.lang, "saved") };
}

/**
 * Сотрудник-получатель СИЗ: выбранный в форме или найденный в базе по ФИО.
 * Так выдача попадает в карточку сотрудника.
 */
async function ppeWorker(u: SessionUser, fd: FormData, name: string): Promise<number | null> {
  const refs = await listWorkerRefs(u);
  const chosen = Number(fd.get("workerId"));
  if (chosen && refs.some((w) => w.id === chosen)) return chosen;
  const norm = (x: string) => x.trim().toLowerCase().replace(/\s+/g, " ");
  const same = refs.filter((w) => norm(w.fullName) === norm(name));
  return same.length === 1 ? same[0].id : null;
}

/** Выдача СИЗ работнику под его подпись пальцем. Больше остатка выдать нельзя. */
export async function issuePpeAction(_: FormState, fd: FormData): Promise<FormState> {
  const u = await requireUser();
  if (!(await sectionAllowed(u, "ppe"))) return err(u, "noAccess");
  const ppeId = Number(fd.get("ppeId"));
  const qty = qtyFrom(fd);
  const name = str(fd, "recipientName", 200);
  if (!qty) return err(u, "ppeBadQty");
  if (!name) return err(u, "required");
  const signature = signatureFrom(fd);
  if (!signature) return err(u, "needSignature");
  const workerId = await ppeWorker(u, fd, name);
  const result = await tx(async (query) => {
    // Блокировка и пересчёт остатка внутри транзакции, чтобы две выдачи подряд не увели склад в минус.
    await query("SELECT pg_advisory_xact_lock(7303)");
    const p = (await listPpe(u, query)).find((x) => x.id === ppeId);
    if (!p) return "noAccess" as const;
    if (qty > p.stock) return "ppeNotEnough" as const;
    await query(
      "INSERT INTO ppe_move (ppe_id, kind, qty, recipient_name, recipient_position, signature, note, worker_id, user_id, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)",
      [ppeId, "OUT", qty, name, str(fd, "recipientPosition", 200), signature, str(fd, "note", 300), workerId, u.id, nowKz()]
    );
    return null;
  });
  if (result) return err(u, result);
  revalidatePath("/", "layout");
  return { ok: t(u.lang, "ppeIssued") };
}

/** Правка позиции склада: наименование, единица, минимальный остаток. */
export async function updatePpeAction(_: FormState, fd: FormData): Promise<FormState> {
  const u = await requireUser();
  if (!(await sectionAllowed(u, "ppe"))) return err(u, "noAccess");
  const p = (await listPpe(u)).find((x) => x.id === Number(fd.get("id")));
  if (!p) return err(u, "noAccess");
  const name = str(fd, "name", 200);
  const unit = str(fd, "unit", 20) || "шт";
  const min = Number(fd.get("minQty") || 0);
  if (!name) return err(u, "required");
  if (!Number.isInteger(min) || min < 0 || min > 100000) return err(u, "ppeBadQty");
  // Необязательный пересчёт в той же форме: если указан фактический остаток, разница уходит в журнал.
  const rawActual = String(fd.get("actual") ?? "").trim();
  const actual = Number(rawActual);
  if (rawActual !== "" && (!Number.isInteger(actual) || actual < 0 || actual > 1000000)) return err(u, "ppeBadQty");
  const note = str(fd, "note", 300);
  let recounted = false;
  await tx(async (query) => {
    await query("SELECT pg_advisory_xact_lock(7303)");
    await query("UPDATE ppe SET name = ?, unit = ?, min_qty = ? WHERE id = ?", [name, unit, min, p.id]);
    if (rawActual === "") return;
    const cur = (await listPpe(u, query)).find((x) => x.id === p.id);
    const diff = cur ? actual - cur.stock : 0;
    if (!diff) return;
    await query("INSERT INTO ppe_move (ppe_id, kind, qty, reason, note, user_id, created_at) VALUES (?,?,?,?,?,?,?)", [
      p.id, diff > 0 ? "IN" : "WRITEOFF", Math.abs(diff), "RECOUNT", note, u.id, nowKz(),
    ]);
    recounted = true;
  });
  revalidatePath("/", "layout");
  const to = backTo(fd, recounted ? "saved=recount" : undefined);
  if (to) redirect(to);
  return { ok: t(u.lang, "saved") };
}

/** Пересчёт: фактический остаток после инвентаризации. Разница уходит в приход или списание с причиной «пересчёт». */
export async function recountPpeAction(_: FormState, fd: FormData): Promise<FormState> {
  const u = await requireUser();
  if (!(await sectionAllowed(u, "ppe"))) return err(u, "noAccess");
  const id = Number(fd.get("id"));
  const actual = Number(fd.get("actual"));
  if (String(fd.get("actual") ?? "") === "" || !Number.isInteger(actual) || actual < 0 || actual > 1000000) return err(u, "ppeBadQty");
  const note = str(fd, "note", 300);
  const result = await tx(async (query) => {
    await query("SELECT pg_advisory_xact_lock(7303)");
    const p = (await listPpe(u, query)).find((x) => x.id === id);
    if (!p) return "noAccess" as const;
    const diff = actual - p.stock;
    if (diff === 0) return "ppeSameStock" as const;
    await query("INSERT INTO ppe_move (ppe_id, kind, qty, reason, note, user_id, created_at) VALUES (?,?,?,?,?,?,?)", [
      id, diff > 0 ? "IN" : "WRITEOFF", Math.abs(diff), "RECOUNT", note, u.id, nowKz(),
    ]);
    return null;
  });
  if (result) return err(u, result);
  revalidatePath("/", "layout");
  const to = backTo(fd, "saved=recount");
  if (to) redirect(to);
  return { ok: t(u.lang, "saved") };
}

/**
 * Удаление позиции со склада. История остаётся в журналах.
 * Пока что-то у субподрядчиков, удалять нельзя. Остаток списывается с причиной «удаление позиции».
 */
export async function deletePpeAction(_: FormState, fd: FormData): Promise<FormState> {
  const u = await requireUser();
  if (!(await sectionAllowed(u, "ppe"))) return err(u, "noAccess");
  const id = Number(fd.get("id"));
  const result = await tx(async (query) => {
    await query("SELECT pg_advisory_xact_lock(7303)");
    const p = (await listPpe(u, query)).find((x) => x.id === id);
    if (!p) return "noAccess" as const;
    if (p.lent > 0) return "ppeLentOut" as const;
    if (p.stock > 0)
      await query("INSERT INTO ppe_move (ppe_id, kind, qty, reason, note, user_id, created_at) VALUES (?,?,?,?,?,?,?)", [
        id, "WRITEOFF", p.stock, "DELETE", str(fd, "note", 300), u.id, nowKz(),
      ]);
    await query("UPDATE ppe SET active = 0 WHERE id = ?", [id]);
    return null;
  });
  if (result) return err(u, result);
  revalidatePath("/", "layout");
  redirect("/ppe?deleted=1");
}

/** Списание: износ, истёк срок, брак, утилизация. Больше остатка списать нельзя. */
export async function writeOffPpeAction(_: FormState, fd: FormData): Promise<FormState> {
  const u = await requireUser();
  if (!(await sectionAllowed(u, "ppe"))) return err(u, "noAccess");
  const ppeId = Number(fd.get("ppeId"));
  const qty = qtyFrom(fd);
  const reason = String(fd.get("reason") ?? "");
  if (!qty) return err(u, "ppeBadQty");
  if (!(PPE_WRITEOFF_REASONS as readonly string[]).includes(reason)) return err(u, "ppeNeedReason");
  const note = str(fd, "note", 500);
  if (reason === "OTHER" && !note) return err(u, "ppeNeedNote");
  const result = await tx(async (query) => {
    await query("SELECT pg_advisory_xact_lock(7303)");
    const p = (await listPpe(u, query)).find((x) => x.id === ppeId);
    if (!p) return "noAccess" as const;
    if (qty > p.stock) return "ppeNotEnough" as const;
    await query("INSERT INTO ppe_move (ppe_id, kind, qty, reason, doc_no, note, user_id, created_at) VALUES (?,?,?,?,?,?,?,?)", [
      ppeId, "WRITEOFF", qty, reason, str(fd, "docNo", 100), note, u.id, nowKz(),
    ]);
    return null;
  });
  if (result) return err(u, result);
  revalidatePath("/", "layout");
  return { ok: t(u.lang, "ppeWrittenOff") };
}

/** Передача СИЗ субподрядчику во временное пользование: кому, сколько, на какой срок, для чего. */
export async function lendPpeAction(_: FormState, fd: FormData): Promise<FormState> {
  const u = await requireUser();
  if (!(await sectionAllowed(u, "ppe"))) return err(u, "noAccess");
  const ppeId = Number(fd.get("ppeId"));
  const qty = qtyFrom(fd);
  const name = str(fd, "recipientName", 200);
  const from = String(fd.get("dateFrom") ?? "");
  const to = String(fd.get("dateTo") ?? "");
  const note = str(fd, "note", 1000);
  if (!qty) return err(u, "ppeBadQty");
  if (!name || !note) return err(u, "required");
  if (!isDay(from) || !isDay(to)) return err(u, "ppeNeedPeriod");
  if (to < from) return err(u, "ppeBadPeriod");
  const toOrg = await getOrg(Number(fd.get("toOrgId")));
  if (!toOrg || !toOrg.active) return err(u, "required");
  const signature = signatureFrom(fd);
  const workerId = await ppeWorker(u, fd, name);
  const result = await tx(async (query) => {
    await query("SELECT pg_advisory_xact_lock(7303)");
    const p = (await listPpe(u, query)).find((x) => x.id === ppeId);
    if (!p) return "noAccess" as const;
    if (p.orgId === toOrg.id) return "ppeSameOrg" as const;
    if (qty > p.stock) return "ppeNotEnough" as const;
    await query(
      `INSERT INTO ppe_move (ppe_id, kind, qty, recipient_name, recipient_position, signature, note, to_org_id, date_from, date_to, worker_id, user_id, created_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      [ppeId, "LEND", qty, name, str(fd, "recipientPosition", 200), signature, note, toOrg.id, from, to, workerId, u.id, nowKz()]
    );
    return null;
  });
  if (result) return err(u, result);
  revalidatePath("/", "layout");
  return { ok: t(u.lang, "ppeLent") };
}

/** Возврат переданного: можно частями, но не больше, чем осталось у субподрядчика. */
export async function returnPpeAction(_: FormState, fd: FormData): Promise<FormState> {
  const u = await requireUser();
  if (!(await sectionAllowed(u, "ppe"))) return err(u, "noAccess");
  const lendId = Number(fd.get("lendId"));
  const qty = qtyFrom(fd);
  if (!qty) return err(u, "ppeBadQty");
  const result = await tx(async (query) => {
    await query("SELECT pg_advisory_xact_lock(7303)");
    const [m] = await query<{ ppe_id: number; qty: number; back: number }>(
      `SELECT m.ppe_id, m.qty, COALESCE((SELECT SUM(r.qty) FROM ppe_move r WHERE r.lend_id = m.id AND r.kind = 'RETURN' AND r.removed = 0), 0)::int AS back
       FROM ppe_move m WHERE m.id = ? AND m.kind = 'LEND' AND m.removed = 0`,
      [lendId]
    );
    if (!m || !(await listPpe(u, query, true)).some((x) => x.id === m.ppe_id)) return "noAccess" as const;
    if (qty > m.qty - m.back) return "ppeReturnTooMuch" as const;
    await query("INSERT INTO ppe_move (ppe_id, kind, qty, note, lend_id, user_id, created_at) VALUES (?,?,?,?,?,?,?)", [
      m.ppe_id, "RETURN", qty, str(fd, "note", 300), lendId, u.id, nowKz(),
    ]);
    return null;
  });
  if (result) return err(u, result);
  revalidatePath("/", "layout");
  return { ok: t(u.lang, "ppeReturned") };
}

// ---------- СИЗ: правка и удаление записей журналов ----------

type MoveRow = { id: number; ppe_id: number; kind: string; qty: number; lend_id: number | null; reason: string; recipient_name: string; worker_id: number | null };

/** Знак движения для остатка: приход и возврат прибавляют, остальное вычитает. */
const moveSign = (kind: string) => (kind === "IN" || kind === "RETURN" ? 1 : -1);

/** Запись журнала СИЗ под блокировкой склада, если пользователь ведёт этот склад. */
async function lockedMove(u: SessionUser, query: Q, id: number) {
  await query("SELECT pg_advisory_xact_lock(7303)");
  const [m] = await query<MoveRow>("SELECT id, ppe_id, kind, qty, lend_id, reason, recipient_name, worker_id FROM ppe_move WHERE id = ? AND removed = 0", [id]);
  if (!m) return null;
  const p = (await listPpe(u, query, true)).find((x) => x.id === m.ppe_id);
  if (!p) return null;
  const returned = async (lendId: number, except = 0) =>
    (await query<{ n: number }>(
      "SELECT COALESCE(SUM(qty), 0)::int AS n FROM ppe_move WHERE lend_id = ? AND kind = 'RETURN' AND removed = 0 AND id <> ?",
      [lendId, except]
    ))[0].n;
  return { m, p, returned };
}

/** Правка записи журнала: количество и подробности. Остаток пересчитывается сам и не уходит в минус. */
export async function editPpeMoveAction(_: FormState, fd: FormData): Promise<FormState> {
  const u = await requireUser();
  if (!(await sectionAllowed(u, "ppe"))) return err(u, "noAccess");
  const id = Number(fd.get("id"));
  const qty = qtyFrom(fd);
  if (!qty) return err(u, "ppeBadQty");
  const note = str(fd, "note", 1000);
  const name = str(fd, "recipientName", 200);
  const position = str(fd, "recipientPosition", 200);
  const reason = String(fd.get("reason") ?? "");
  const from = String(fd.get("dateFrom") ?? "");
  const to = String(fd.get("dateTo") ?? "");
  const toOrg = fd.has("toOrgId") ? await getOrg(Number(fd.get("toOrgId"))) : undefined;
  const picked = fd.has("recipientName") ? await ppeWorker(u, fd, name) : null;
  const result = await tx(async (query) => {
    const found = await lockedMove(u, query, id);
    if (!found) return "noAccess" as const;
    const { m, p, returned } = found;
    // Получатель не менялся: привязка к сотруднику остаётся прежней, даже если он уже уволен.
    const norm = (x: string) => x.trim().toLowerCase().replace(/\s+/g, " ");
    const workerId = norm(m.recipient_name) === norm(name) && !Number(fd.get("workerId")) ? m.worker_id : picked;
    if (m.reason === "RECOUNT" || m.reason === "DELETE") return "ppeMoveLocked" as const;
    if (p.stock + moveSign(m.kind) * (qty - m.qty) < 0) return "ppeNotEnough" as const;
    const now = nowKz();
    switch (m.kind) {
      case "IN":
        await query("UPDATE ppe_move SET qty = ?, note = ?, edited_by = ?, edited_at = ? WHERE id = ?", [qty, note, u.id, now, id]);
        break;
      case "OUT":
        if (!name) return "required" as const;
        await query("UPDATE ppe_move SET qty = ?, recipient_name = ?, recipient_position = ?, worker_id = ?, note = ?, edited_by = ?, edited_at = ? WHERE id = ?",
          [qty, name, position, workerId, note, u.id, now, id]);
        break;
      case "WRITEOFF":
        if (!(PPE_WRITEOFF_REASONS as readonly string[]).includes(reason)) return "ppeNeedReason" as const;
        if (reason === "OTHER" && !note) return "ppeNeedNote" as const;
        await query("UPDATE ppe_move SET qty = ?, reason = ?, doc_no = ?, note = ?, edited_by = ?, edited_at = ? WHERE id = ?",
          [qty, reason, str(fd, "docNo", 100), note, u.id, now, id]);
        break;
      case "LEND": {
        if (!name || !note) return "required" as const;
        if (!isDay(from) || !isDay(to)) return "ppeNeedPeriod" as const;
        if (to < from) return "ppeBadPeriod" as const;
        if (!toOrg || !toOrg.active) return "required" as const;
        if (toOrg.id === p.orgId) return "ppeSameOrg" as const;
        if (qty < (await returned(m.id))) return "ppeLendBelowReturned" as const;
        await query(
          `UPDATE ppe_move SET qty = ?, to_org_id = ?, recipient_name = ?, recipient_position = ?, worker_id = ?, date_from = ?, date_to = ?, note = ?,
             edited_by = ?, edited_at = ? WHERE id = ?`,
          [qty, toOrg.id, name, position, workerId, from, to, note, u.id, now, id]
        );
        break;
      }
      case "RETURN": {
        const [lend] = await query<{ qty: number }>("SELECT qty FROM ppe_move WHERE id = ?", [m.lend_id]);
        if (!lend || qty > lend.qty - (await returned(m.lend_id!, m.id))) return "ppeReturnTooMuch" as const;
        await query("UPDATE ppe_move SET qty = ?, note = ?, edited_by = ?, edited_at = ? WHERE id = ?", [qty, note, u.id, now, id]);
        break;
      }
    }
    return null;
  });
  if (result) return err(u, result);
  revalidatePath("/", "layout");
  return { ok: t(u.lang, "saved") };
}

/**
 * Удаление записи журнала: остаток становится таким, будто записи не было.
 * Запись помечается удалённой (кто и когда), а не стирается. С передачей удаляются и её возвраты.
 */
export async function removePpeMoveAction(_: FormState, fd: FormData): Promise<FormState> {
  const u = await requireUser();
  if (!(await sectionAllowed(u, "ppe"))) return err(u, "noAccess");
  const id = Number(fd.get("id"));
  let back = "/ppe/journal";
  const result = await tx(async (query) => {
    const found = await lockedMove(u, query, id);
    if (!found) return "noAccess" as const;
    const { m, p, returned } = found;
    if (p.active) back = `/ppe/${p.id}?removed=1`;
    const backQty = m.kind === "LEND" ? await returned(m.id) : 0;
    // Удаление прихода или возврата уменьшает остаток: проверяем, что он не уйдёт в минус.
    if (p.stock - moveSign(m.kind) * m.qty - backQty < 0) return "ppeRemoveNegative" as const;
    const now = nowKz();
    await query("UPDATE ppe_move SET removed = 1, removed_by = ?, removed_at = ? WHERE id = ? OR (lend_id = ? AND kind = 'RETURN' AND removed = 0)",
      [u.id, now, id, m.kind === "LEND" ? id : -1]);
    return null;
  });
  if (result) return err(u, result);
  revalidatePath("/", "layout");
  redirect(back);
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
  await q("INSERT INTO org (name, kind, parent_id, note, project) VALUES (?,?,?,?,?)",
    [name, kind, parentId, str(fd, "note", 300), str(fd, "project", 200)]);
  revalidatePath("/", "layout");
  return { ok: t(u.lang, "saved") };
}

/** Проект организации меняется прямо в таблице справочника. */
export async function setOrgProjectAction(id: number, project: string): Promise<FormState> {
  const u = await requireUser();
  const o = await getOrg(Number(id));
  if (!o) return err(u, "required");
  const allowed = o.kind === "GROUP_COMPANY" ? u.role === "ADMIN" || (canManageLists(u) && u.groupWide) : canCreateOrg(u, o.kind, o.parentId);
  if (!allowed) return err(u, "noAccess");
  await q("UPDATE org SET project = ? WHERE id = ?", [String(project ?? "").trim().slice(0, 200), o.id]);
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
  const login = String(fd.get("login") ?? "").trim().toLowerCase();
  const name = str(fd, "name", 200);
  const password = String(fd.get("password") ?? "");
  const role = str(fd, "role") as Role;
  const org = await getOrg(Number(fd.get("orgId")));
  const groupWide = fd.get("groupWide") === "1";
  if (!name || !org || !ROLES.includes(role)) return err(u, "required");
  if (!emailOk(login)) return err(u, "emailRule");
  if (!rolesForOrgKind(org.kind).includes(role)) return err(u, "roleMismatch");
  if (!canCreateUser(u, org, role, groupWide)) return err(u, "noAccess");
  if (password.length < 8) return err(u, "passwordShort");
  if ((await q("SELECT 1 AS x FROM users WHERE login = ?", [login])).length) return err(u, "emailTaken");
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
  const table = { org: "org", user: "users", category: "category", certType: "cert_type", profession: "profession", docSection: "doc_section" }[str(fd, "table")];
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

/** Смена почты для входа. Нужен текущий пароль. */
export async function changeEmailAction(_: FormState, fd: FormData): Promise<FormState> {
  const u = await requireUser();
  const email = String(fd.get("email") ?? "").trim().toLowerCase();
  const [row] = await q<{ password_hash: string }>("SELECT password_hash FROM users WHERE id = ?", [u.id]);
  if (!(await bcrypt.compare(String(fd.get("current") ?? ""), row.password_hash))) return err(u, "wrongPassword");
  if (!emailOk(email)) return err(u, "emailRule");
  if ((await q("SELECT 1 AS x FROM users WHERE login = ? AND id <> ?", [email, u.id])).length) return err(u, "emailTaken");
  await q("UPDATE users SET login = ? WHERE id = ?", [email, u.id]);
  revalidatePath("/", "layout");
  return { ok: t(u.lang, "emailSaved") };
}

export async function changePasswordAction(_: FormState, fd: FormData): Promise<FormState> {
  const u = await requireUser();
  const next = String(fd.get("next") ?? "");
  const [row] = await q<{ password_hash: string }>("SELECT password_hash FROM users WHERE id = ?", [u.id]);
  if (!(await bcrypt.compare(String(fd.get("current") ?? ""), row.password_hash))) return err(u, "wrongPassword");
  if (next.length < 8) return err(u, "passwordShort");
  if (!/\d/.test(next) || !/\D/.test(next)) return err(u, "passwordRule");
  if (String(fd.get("next2") ?? next) !== next) return err(u, "passwordMismatch");
  // Новый пароль завершает все прочие сессии; на этом устройстве сессия выдаётся заново.
  await q("UPDATE users SET password_hash = ?, session_ver = session_ver + 1 WHERE id = ?", [await bcrypt.hash(next, 10), u.id]);
  await startSession(u.id);
  return { ok: t(u.lang, "passwordChanged") };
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
  if (!(await sectionAllowed(u, "hotworks"))) return err(u, "noAccess");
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
  const [{ id }] = await q<{ id: number }>(
    "INSERT INTO hotwork (work_date, kind, org_id, company_id, place, time_from, responsible, created_by, created_at) VALUES (?,?,?,?,?,?,?,?,?) RETURNING id",
    [workDate, kind, org.id, companyId, place, timeFrom, responsible, u.id, nowKz()]
  );
  const hot = { id, workDate, kind, orgId: org.id, orgName: org.name, companyId, place, timeFrom, responsible, createdBy: u.id, createdByName: u.name };
  after(() => notifyHotwork(hot, "NEW").catch((e) => console.warn("[notify hotwork]", e)));
  revalidatePath("/", "layout");
  // Показываем сводку на дату заявки, чтобы подавший сразу увидел свою строку.
  redirect(`/hotworks?date=${workDate}`);
}

export async function cancelHotworkAction(_: FormState, fd: FormData): Promise<FormState> {
  const u = await requireUser();
  if (!(await sectionAllowed(u, "hotworks"))) return err(u, "noAccess");
  const h = await getHotwork(u, Number(fd.get("id")));
  if (!h || !canCancelHotwork(u, h)) return err(u, "noAccess");
  await q("UPDATE hotwork SET cancelled = 1 WHERE id = ?", [h.id]);
  after(() => notifyHotwork(h, "CANCEL").catch((e) => console.warn("[notify hotwork]", e)));
  revalidatePath("/", "layout");
  return null;
}

// ---------- Telegram ----------

/** Привязка чата: пользователь уходит в бота по ссылке с одноразовым кодом, бот запоминает его чат. */
export async function connectTelegramAction(_: FormState): Promise<FormState> {
  const u = await requireUser();
  if (!telegramEnabled()) return err(u, "tgOff");
  const name = await botUsername();
  if (!name) return err(u, "tgOff");
  const code = crypto.randomBytes(12).toString("hex");
  await q("UPDATE users SET tg_link_code = ? WHERE id = ?", [code, u.id]);
  redirect(`https://t.me/${name}?start=${code}`);
}

export async function disconnectTelegramAction(_: FormState): Promise<FormState> {
  const u = await requireUser();
  await q("UPDATE users SET tg_chat_id = NULL, tg_link_code = NULL WHERE id = ?", [u.id]);
  revalidatePath("/", "layout");
  return null;
}

export async function testTelegramAction(_: FormState): Promise<FormState> {
  const u = await requireUser();
  const [row] = await q<{ tg_chat_id: string | null }>("SELECT tg_chat_id FROM users WHERE id = ?", [u.id]);
  if (!row?.tg_chat_id) return err(u, "tgOff");
  const ok = await sendMessage(row.tg_chat_id, t(u.lang, "tgTestText"));
  return ok ? { ok: t(u.lang, "tgTestSent") } : err(u, "tgFailed");
}

/** Администратор один раз подключает бота к сайту: Telegram начинает присылать сообщения на /api/telegram. */
export async function setupTelegramAction(_: FormState): Promise<FormState> {
  const u = await requireUser();
  if (u.role !== "ADMIN") return err(u, "noAccess");
  if (!telegramEnabled()) return err(u, "tgOff");
  const h = await headers();
  const base = appUrl() || `https://${h.get("x-forwarded-host") ?? h.get("host")}`;
  const ok = await setWebhook(`${base}/api/telegram`);
  return ok ? { ok: t(u.lang, "tgSetupOk") } : err(u, "tgFailed");
}

/** Все числовые настройки сервиса одной формой (Справочники → Настройки). */
export async function saveSettingsAction(_: FormState, fd: FormData): Promise<FormState> {
  const u = await requireUser();
  if (!canManageLists(u)) return err(u, "noAccess");
  const fields: [string, string, number, number][] = [
    ["months", "briefing_repeat_months", 1, 36],
    ["certSoon", "cert_soon_days", 1, 180],
    ["editDays", "attendance_edit_days", 0, 60],
    ["days", "overdue_escalate_days", 1, 60],
  ];
  const values = fields.map(([name, , min, max]) => {
    const n = Number(fd.get(name));
    return str(fd, name) !== "" && Number.isInteger(n) && n >= min && n <= max ? n : null;
  });
  if (values.some((v) => v === null)) return err(u, "settingsRange");
  for (const [i, [, key]] of fields.entries()) await setSetting(key, String(values[i]));
  await setSetting("attendance_remind", fd.get("remind") === "1" ? "1" : "0");
  revalidatePath("/", "layout");
  return { ok: t(u.lang, "saved") };
}

export async function setEscalationAction(_: FormState, fd: FormData): Promise<FormState> {
  const u = await requireUser();
  if (!canManageLists(u)) return err(u, "noAccess");
  const n = Number(fd.get("days"));
  if (!Number.isInteger(n) || n < 1 || n > 60) return err(u, "required");
  await setSetting("overdue_escalate_days", String(n));
  revalidatePath("/", "layout");
  return { ok: t(u.lang, "saved") };
}
// ---------- Реестр сотрудников ----------

const KINDS = ["MED", "TRAINING", "PERMIT"];

async function professionIdsFrom(fd: FormData): Promise<number[]> {
  const known = new Set((await listProfessions()).map((p) => p.id));
  return [...new Set(fd.getAll("professions").map(Number))].filter((id) => known.has(id));
}

async function setProfessions(query: Q, workerId: number, ids: number[]) {
  await query("DELETE FROM worker_profession WHERE worker_id = ?", [workerId]);
  for (const id of ids) await query("INSERT INTO worker_profession (worker_id, profession_id) VALUES (?,?)", [workerId, id]);
}

/** Тот же человек в организации: по ИИН, а если его нет, по ФИО без учёта регистра. */
async function findWorker(query: Q, orgId: number, iin: string, name: string): Promise<number | null> {
  if (iin) {
    const r = await query<{ id: number }>("SELECT id FROM worker WHERE org_id = ? AND iin = ? AND removed = 0", [orgId, iin]);
    if (r[0]) return r[0].id;
  }
  // Запись без ИИН с тем же ФИО считается тем же человеком, если такая запись одна.
  // Записи с другим известным ИИН — это другие люди.
  const r = await query<{ id: number }>(
    `SELECT id FROM worker WHERE org_id = ? AND removed = 0 AND lower(full_name) = lower(?) ${iin ? "AND iin = ''" : ""}`,
    [orgId, name]
  );
  return r.length === 1 || (!iin && r.length > 0) ? r[0].id : null;
}

export async function createWorkerAction(_: FormState, fd: FormData): Promise<FormState> {
  const u = await requireUser();
  if (!(await sectionAllowed(u, "workers"))) return err(u, "noAccess");
  const org = await getOrg(Number(fd.get("orgId")));
  const name = str(fd, "fullName", 200);
  const iin = str(fd, "iin", 20).replace(/\s/g, "");
  if (!org || !org.active || !name) return err(u, "required");
  if (!canManageWorkers(u, org)) return err(u, "noAccess");
  if (iin && !isIin(iin)) return err(u, "wkBadIin");
  const profs = await professionIdsFrom(fd);
  const id = await tx(async (query) => {
    await query("SELECT pg_advisory_xact_lock(7304)");
    if (await findWorker(query, org.id, iin, name)) return null;
    const [{ id }] = await query<{ id: number }>(
      "INSERT INTO worker (org_id, full_name, iin, position, phone, note, created_by, created_at) VALUES (?,?,?,?,?,?,?,?) RETURNING id",
      [org.id, name, iin, str(fd, "position", 200), str(fd, "phone", 40), str(fd, "note", 500), u.id, nowKz()]
    );
    await setProfessions(query, id, profs);
    return id;
  });
  if (!id) return err(u, "wkExists");
  revalidatePath("/", "layout");
  redirect(`/workers/${id}`);
}

/**
 * Отдельный экран правки после сохранения возвращает на карточку, откуда его открыли.
 * Принимается только путь внутри приложения, поэтому поле нельзя использовать для перехода на чужой сайт.
 */
function backTo(fd: FormData, mark = "saved=1"): string | null {
  const b = String(fd.get("back") ?? "");
  if (!/^\/[A-Za-z0-9]/.test(b) || b.includes("\\") || b.length > 300) return null;
  return b + (b.includes("?") ? "&" : "?") + mark;
}

export async function updateWorkerAction(_: FormState, fd: FormData): Promise<FormState> {
  const u = await requireUser();
  if (!(await sectionAllowed(u, "workers"))) return err(u, "noAccess");
  const w = await getWorker(u, Number(fd.get("id")));
  if (!w) return err(u, "noAccess");
  const name = str(fd, "fullName", 200);
  const iin = str(fd, "iin", 20).replace(/\s/g, "");
  if (!name) return err(u, "required");
  if (iin && !isIin(iin)) return err(u, "wkBadIin");
  const profs = await professionIdsFrom(fd);
  const extra = await certIdsFrom(fd);
  const clash = await tx(async (query) => {
    await query("SELECT pg_advisory_xact_lock(7304)");
    const other = await findWorker(query, w.orgId, iin, name);
    if (other && other !== w.id) return true;
    await query("UPDATE worker SET full_name = ?, iin = ?, position = ?, phone = ?, note = ? WHERE id = ?", [
      name, iin, str(fd, "position", 200), str(fd, "phone", 40), str(fd, "note", 500), w.id,
    ]);
    await setProfessions(query, w.id, profs);
    // Документы, обязательные лично сотруднику: поле есть только на экране правки.
    if (fd.get("withCerts") === "1") {
      // Заменяем только то, что видно на экране (действующие виды, не обязательные всем): назначения
      // по отключённым видам сохраняются и вернутся вместе с видом.
      await query("DELETE FROM worker_req WHERE worker_id = ? AND cert_type_id IN (SELECT id FROM cert_type WHERE active = 1 AND for_all = 0)", [w.id]);
      for (const c of extra) await query("INSERT INTO worker_req (worker_id, cert_type_id) VALUES (?,?) ON CONFLICT DO NOTHING", [w.id, c]);
    }
    return false;
  });
  if (clash) return err(u, "wkExists");
  revalidatePath("/", "layout");
  const to = backTo(fd);
  if (to) redirect(to);
  return { ok: t(u.lang, "saved") };
}

/** Уволен или вернулся: запись не удаляется, чтобы сохранилась история документов. */
export async function toggleWorkerAction(fd: FormData) {
  const u = await requireUser();
  if (!(await sectionAllowed(u, "workers"))) return;
  const w = await getWorker(u, Number(fd.get("id")));
  if (!w) return;
  await q("UPDATE worker SET active = 1 - active WHERE id = ?", [w.id]);
  revalidatePath("/", "layout");
}

/**
 * Удалить сотрудника из базы организации. Удаляют те же, кто ведёт список: руководители и ТБ подрядчика
 * и ТБ компании группы над ним. Прошлые отметки выхода, выдача СИЗ и карты «Қорғау» остаются в журналах.
 */
export async function deleteWorkerAction(_: FormState, fd: FormData): Promise<FormState> {
  const u = await requireUser();
  if (!(await sectionAllowed(u, "workers"))) return err(u, "noAccess");
  const w = await getWorker(u, Number(fd.get("id")));
  if (!w) return err(u, "noAccess");
  await q("UPDATE worker SET removed = 1, active = 0 WHERE id = ?", [w.id]);
  revalidatePath("/", "layout");
  redirect(`/workers?deleted=${encodeURIComponent(w.fullName.slice(0, 80))}`);
}

export async function addCertAction(_: FormState, fd: FormData): Promise<FormState> {
  const u = await requireUser();
  if (!(await sectionAllowed(u, "workers"))) return err(u, "noAccess");
  const w = await getWorker(u, Number(fd.get("workerId")));
  if (!w) return err(u, "noAccess");
  const type = (await listCertTypes()).find((x) => x.id === Number(fd.get("typeId")));
  if (!type) return err(u, "required");
  const issued = str(fd, "issuedOn") ? parseDate(str(fd, "issuedOn")) : null;
  let until = str(fd, "validUntil") ? parseDate(str(fd, "validUntil")) : null;
  if ((str(fd, "issuedOn") && !issued) || (str(fd, "validUntil") && !until)) return err(u, "wkBadDate");
  if (!until && issued) until = certValidUntil(issued, type.months);
  // Без срока документ бессрочный; для документов со сроком нужна хотя бы одна дата.
  if (!until && type.months > 0) return err(u, "wkNeedDate");
  if (issued && until && until < issued) return err(u, "wkBadDate");
  const file = fd.get("file");
  let stored: { id: string; mime: string } | null = null;
  if (file instanceof File && file.size > 0) {
    if (!isAcceptableDoc(file)) return err(u, "wkBadFile");
    stored = await saveUpload(file);
  }
  await q(
    "INSERT INTO worker_cert (worker_id, cert_type_id, number, issued_on, valid_until, file_id, file_mime, user_id, created_at) VALUES (?,?,?,?,?,?,?,?,?)",
    [w.id, type.id, str(fd, "number", 100), issued, until, stored?.id ?? null, stored?.mime ?? null, u.id, nowKz()]
  );
  revalidatePath("/", "layout");
  const to = backTo(fd, "saved=doc");
  if (to) redirect(to);
  return { ok: t(u.lang, "saved") };
}

/** Ошибочно внесённый документ скрывается, но остаётся в базе. */
export async function removeCertAction(fd: FormData) {
  const u = await requireUser();
  if (!(await sectionAllowed(u, "workers"))) return;
  const [c] = await q<{ worker_id: number }>("SELECT worker_id FROM worker_cert WHERE id = ?", [Number(fd.get("id"))]);
  if (!c || !(await getWorker(u, c.worker_id))) return;
  await q("UPDATE worker_cert SET removed = 1 WHERE id = ?", [Number(fd.get("id"))]);
  revalidatePath("/", "layout");
}

const norm = (s: string) => s.toLowerCase().replace(/ё/g, "е").replace(/[^a-zа-яәғқңөұүһі0-9]+/g, " ").trim();

/**
 * Загрузка списка из Excel (.xlsx) или CSV. Первая строка — заголовки.
 * Колонки: ФИО (обязательно), ИИН, Должность, Телефон, Профессии (через запятую),
 * Организация (если список на несколько организаций) и по колонке «<вид документа> до» на каждый вид.
 * Уже внесённые сотрудники (по ИИН или ФИО) обновляются, новые добавляются.
 */
export async function importWorkersAction(_: FormState, fd: FormData): Promise<FormState> {
  const u = await requireUser();
  if (!(await sectionAllowed(u, "workers"))) return err(u, "noAccess");
  const L = u.lang;
  const file = fd.get("file");
  if (!(file instanceof File) || file.size === 0) return err(u, "required");
  if (file.size > 5 * 1024 * 1024) return err(u, "wkBadFile");
  const defOrg = await getOrg(Number(fd.get("orgId")));
  const orgs = (await listOrgs()).filter((o) => canManageWorkers(u, o));
  if (defOrg && !orgs.some((o) => o.id === defOrg.id)) return err(u, "noAccess");

  let rows: unknown[][];
  try {
    const buf = Buffer.from(await file.arrayBuffer());
    if (/\.xlsx$/i.test(file.name) || buf.subarray(0, 2).toString() === "PK") {
      const { readSheet } = await import("read-excel-file/node");
      rows = (await readSheet(buf)) as unknown[][];
    } else {
      rows = parseCsv(buf.toString("utf8"));
    }
  } catch {
    return err(u, "wkBadFile");
  }
  // Заголовок ищется в первых пяти строках: над таблицей бывает название документа.
  const headIdx = rows.slice(0, 5).findIndex((r) => r.some((c) => /фио|аты/i.test(String(c ?? ""))));
  if (headIdx < 0) return err(u, "wkNoHeader");
  const head = rows[headIdx].map((c) => norm(String(c ?? "")));
  const col = (...names: string[]) => head.findIndex((h) => names.some((n) => h === n || h.startsWith(n)));
  const cName = col("фио", "аты");
  const cIin = col("иин", "жсн");
  const cPos = col("должность", "лауазым");
  const cPhone = col("телефон");
  const cProf = col("профессии", "профессия", "кәсіп");
  const cOrg = col("организация", "ұйым");
  const types = await listCertTypes();
  const profs = await listProfessions();
  // Колонка документа: название вида (как в справочнике), можно с «до» на конце.
  const typeCols = types
    .map((ct) => ({ ct, i: head.findIndex((h) => h.replace(/ до$/, "") === norm(ct.nameRu) || (ct.nameKk && h.replace(/ дейін$/, "") === norm(ct.nameKk))) }))
    .filter((x) => x.i >= 0);

  let added = 0, updated = 0, certs = 0;
  const bad: string[] = [];
  const cell = (r: unknown[], i: number) => (i < 0 ? "" : String(r[i] ?? "").trim());
  for (let n = headIdx + 1; n < rows.length; n++) {
    const r = rows[n];
    const line = String(n + 1);
    const name = cell(r, cName).replace(/\s+/g, " ").slice(0, 200);
    if (!name || /\(пример/i.test(name)) continue;
    const iinRaw = cell(r, cIin).replace(/\D/g, "");
    const iin = iinRaw.length === 11 ? "0" + iinRaw : iinRaw; // Excel теряет ведущий ноль
    if (iin && !isIin(iin)) { bad.push(`${line}: ${t(L, "wkBadIin")}`); continue; }
    let org = defOrg;
    const orgName = cell(r, cOrg);
    if (orgName) {
      // Сначала точное совпадение названия, затем сокращённое, но только если оно указывает на одну организацию.
      const bare = (x: string) => norm(x).replace(/^(тоо|ип|ао) /, "");
      const exact = orgs.filter((o) => norm(o.name) === norm(orgName) || bare(o.name) === bare(orgName));
      const loose = orgs.filter((o) => bare(o.name).includes(bare(orgName)) || bare(orgName).includes(bare(o.name)));
      org = exact.length === 1 ? exact[0] : exact.length === 0 && loose.length === 1 ? loose[0] : undefined;
    }
    if (!org) { bad.push(`${line}: ${t(L, "wkNoOrg")}${orgName ? ` «${orgName}»` : ""}`); continue; }
    const profIds = cell(r, cProf).split(/[,;\n]/).map((x) => norm(x)).filter(Boolean)
      .map((x) => profs.find((p) => norm(p.nameRu) === x || norm(p.nameKk) === x)?.id)
      .filter((x): x is number => !!x);
    const dates: { typeId: number; until: string | null; months: number }[] = [];
    for (const { ct, i } of typeCols) {
      const raw = r[i];
      if (raw === null || raw === undefined || String(raw).trim() === "") continue;
      const until = /бессроч|мерзімсіз/i.test(String(raw)) ? null : parseDate(raw);
      if (until === null && !/бессроч|мерзімсіз/i.test(String(raw))) { bad.push(`${line}: ${t(L, "wkBadDate")} (${ct.nameRu})`); continue; }
      dates.push({ typeId: ct.id, until, months: ct.months });
    }
    const target = org;
    await tx(async (query) => {
      await query("SELECT pg_advisory_xact_lock(7304)");
      let id = await findWorker(query, target.id, iin, name);
      if (id) {
        await query(
          `UPDATE worker SET iin = COALESCE(NULLIF(?, ''), iin), position = COALESCE(NULLIF(?, ''), position),
           phone = COALESCE(NULLIF(?, ''), phone), active = 1 WHERE id = ?`,
          [iin, cell(r, cPos).slice(0, 200), cell(r, cPhone).slice(0, 40), id]
        );
        updated++;
      } else {
        [{ id }] = await query<{ id: number }>(
          "INSERT INTO worker (org_id, full_name, iin, position, phone, created_by, created_at) VALUES (?,?,?,?,?,?,?) RETURNING id",
          [target.id, name, iin, cell(r, cPos).slice(0, 200), cell(r, cPhone).slice(0, 40), u.id, nowKz()]
        );
        added++;
      }
      for (const p of profIds)
        await query("INSERT INTO worker_profession (worker_id, profession_id) VALUES (?,?) ON CONFLICT DO NOTHING", [id, p]);
      for (const d of dates) {
        // Тот же срок повторно не вносится, чтобы повторная загрузка файла не плодила записи.
        const same = await query(
          "SELECT 1 AS x FROM worker_cert WHERE worker_id = ? AND cert_type_id = ? AND removed = 0 AND valid_until IS NOT DISTINCT FROM ?",
          [id, d.typeId, d.until]
        );
        if (same.length) continue;
        await query(
          "INSERT INTO worker_cert (worker_id, cert_type_id, valid_until, user_id, created_at) VALUES (?,?,?,?,?)",
          [id, d.typeId, d.until, u.id, nowKz()]
        );
        certs++;
      }
    });
  }
  revalidatePath("/", "layout");
  const msg = `${t(L, "wkImported")}: ${t(L, "wkAdded")} ${added}, ${t(L, "wkUpdated")} ${updated}, ${t(L, "wkDocs")} ${certs}.`;
  if (bad.length) return { error: `${msg} ${t(L, "wkSkipped")}: ${bad.slice(0, 15).join("; ")}${bad.length > 15 ? "…" : ""}` };
  if (added + updated === 0) return err(u, "wkNoRows");
  return { ok: msg };
}

// Справочники документов и профессий ведут те же, кто ведёт остальные справочники.

export async function addCertTypeAction(_: FormState, fd: FormData): Promise<FormState> {
  const u = await requireUser();
  if (!canManageLists(u)) return err(u, "noAccess");
  const nameRu = str(fd, "nameRu", 200);
  const kind = str(fd, "kind");
  const months = Number(fd.get("months") || 0);
  if (!nameRu || !KINDS.includes(kind)) return err(u, "required");
  if (!Number.isInteger(months) || months < 0 || months > 240) return err(u, "wkBadMonths");
  await q("INSERT INTO cert_type (name_ru, name_kk, kind, months, for_all) VALUES (?,?,?,?,?)", [
    nameRu, str(fd, "nameKk", 200), kind, months, fd.get("forAll") === "1" ? 1 : 0,
  ]);
  revalidatePath("/", "layout");
  return { ok: t(u.lang, "saved") };
}

export async function updateCertTypeAction(_: FormState, fd: FormData): Promise<FormState> {
  const u = await requireUser();
  if (!canManageLists(u)) return err(u, "noAccess");
  const months = Number(fd.get("months") || 0);
  if (!Number.isInteger(months) || months < 0 || months > 240) return err(u, "wkBadMonths");
  const id = Number(fd.get("id"));
  const profs = fd.get("withProfs") === "1" ? await professionIdsFrom(fd) : null;
  const mine = fd.get("withWorkers") === "1" ? (await listWorkers(u)).map((w) => w.id) : null;
  const picked = [...new Set(fd.getAll("workers").map(Number))].filter((w) => mine?.includes(w));
  await tx(async (query) => {
    await query("UPDATE cert_type SET months = ?, for_all = ? WHERE id = ?", [months, fd.get("forAll") === "1" ? 1 : 0, id]);
    // Каким профессиям нужен документ: задаётся здесь же, чтобы не ходить во вкладку «Профессии».
    if (profs) {
      // Отключённые профессии в окне не показаны, поэтому их назначения не трогаем.
      await query("DELETE FROM profession_cert WHERE cert_type_id = ? AND profession_id IN (SELECT id FROM profession WHERE active = 1)", [id]);
      for (const p of profs) await query("INSERT INTO profession_cert (profession_id, cert_type_id) VALUES (?,?) ON CONFLICT DO NOTHING", [p, id]);
    }
    // Конкретные сотрудники по ФИО: меняем назначения только у тех, кого пользователь вправе вести.
    if (mine) {
      await query("DELETE FROM worker_req WHERE cert_type_id = ? AND worker_id = ANY(?::int[])", [id, mine]);
      for (const w of picked) await query("INSERT INTO worker_req (worker_id, cert_type_id) VALUES (?,?) ON CONFLICT DO NOTHING", [w, id]);
    }
  });
  revalidatePath("/", "layout");
  return { ok: t(u.lang, "saved") };
}

async function certIdsFrom(fd: FormData): Promise<number[]> {
  const known = new Set((await listCertTypes()).map((c) => c.id));
  return [...new Set(fd.getAll("certs").map(Number))].filter((id) => known.has(id));
}

export async function addProfessionAction(_: FormState, fd: FormData): Promise<FormState> {
  const u = await requireUser();
  if (!canManageLists(u)) return err(u, "noAccess");
  const nameRu = str(fd, "nameRu", 200);
  if (!nameRu) return err(u, "required");
  const certs = await certIdsFrom(fd);
  await tx(async (query) => {
    const [{ id }] = await query<{ id: number }>("INSERT INTO profession (name_ru, name_kk, paramedic) VALUES (?,?,?) RETURNING id", [
      nameRu, str(fd, "nameKk", 200), fd.get("paramedic") === "1" ? 1 : 0,
    ]);
    for (const c of certs) await query("INSERT INTO profession_cert (profession_id, cert_type_id) VALUES (?,?)", [id, c]);
  });
  revalidatePath("/", "layout");
  return { ok: t(u.lang, "saved") };
}

export async function updateProfessionAction(_: FormState, fd: FormData): Promise<FormState> {
  const u = await requireUser();
  if (!canManageLists(u)) return err(u, "noAccess");
  const id = Number(fd.get("id"));
  if (!(await listProfessions(true)).some((p) => p.id === id)) return err(u, "required");
  const certs = await certIdsFrom(fd);
  await tx(async (query) => {
    await query("UPDATE profession SET paramedic = ? WHERE id = ?", [fd.get("paramedic") === "1" ? 1 : 0, id]);
    await query("DELETE FROM profession_cert WHERE profession_id = ?", [id]);
    for (const c of certs) await query("INSERT INTO profession_cert (profession_id, cert_type_id) VALUES (?,?)", [id, c]);
  });
  revalidatePath("/", "layout");
  return { ok: t(u.lang, "saved") };
}

// ---------- Карты «Қорғау» ----------

const ynFrom = (fd: FormData, k: string) => (fd.get(k) === "Y" ? "Y" : fd.get(k) === "N" ? "N" : "");
const idxFrom = (fd: FormData, k: string, max: number) =>
  [...new Set(fd.getAll(k).map(Number))].filter((n) => Number.isInteger(n) && n >= 0 && n < max).sort((a, b) => a - b).join(",");

/** Новая карта в личное дело: заполненная в системе, или скан бумажной карты, или и то и другое. */
export async function createKorgauAction(_: FormState, fd: FormData): Promise<FormState> {
  const u = await requireUser();
  if (!(await sectionAllowed(u, "workers"))) return err(u, "noAccess");
  const w = await getWorker(u, Number(fd.get("workerId")));
  if (!w) return err(u, "noAccess");
  const date = str(fd, "date");
  const time = str(fd, "time") || "00:00";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) return err(u, "wkBadDate");
  const description = str(fd, "description");
  const scan = fd.get("scan");
  const hasScan = scan instanceof File && scan.size > 0;
  if (!description && !hasScan) return err(u, "kgNeedText");
  let stored: { id: string; mime: string } | null = null;
  if (hasScan) {
    if (!isAcceptableDoc(scan)) return err(u, "wkBadFile");
    stored = await saveUpload(scan);
  }
  const [{ id }] = await q<{ id: number }>(
    `INSERT INTO korgau (worker_id, types, observed_at, place, observed_org, categories, description, consequences, measures,
       encourage, discussed, reported, reported_to, fixed, scan_id, scan_mime, user_id, created_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) RETURNING id`,
    [
      w.id, idxFrom(fd, "types", KG_TYPES.length), `${date} ${time}`, str(fd, "place", 300), str(fd, "observedOrg", 300),
      idxFrom(fd, "categories", KG_CATEGORIES.length), description, str(fd, "consequences"), str(fd, "measures"),
      str(fd, "encourage"), ynFrom(fd, "discussed"), ynFrom(fd, "reported"), str(fd, "reportedTo", 500), ynFrom(fd, "fixed"),
      stored?.id ?? null, stored?.mime ?? null, u.id, nowKz(),
    ]
  );
  revalidatePath("/", "layout");
  redirect(`/workers/${w.id}/korgau/${id}`);
}

/** Раздел ответственного лица ПБ, ОТиООС и регистрация в ЭБД заполняются после подачи карты. */
export async function reviewKorgauAction(_: FormState, fd: FormData): Promise<FormState> {
  const u = await requireUser();
  if (!(await sectionAllowed(u, "workers"))) return err(u, "noAccess");
  const [k] = await q<{ worker_id: number }>("SELECT worker_id FROM korgau WHERE id = ? AND removed = 0", [Number(fd.get("id"))]);
  if (!k || !(await getWorker(u, k.worker_id))) return err(u, "noAccess");
  const respDate = str(fd, "respDate");
  if (respDate && !/^\d{4}-\d{2}-\d{2}$/.test(respDate)) return err(u, "wkBadDate");
  await q("UPDATE korgau SET corrective = ?, resp_name = ?, resp_date = ?, potential = ?, ebd_number = ? WHERE id = ?", [
    str(fd, "corrective"), str(fd, "respName", 200), respDate, ynFrom(fd, "potential"), str(fd, "ebdNumber", 100), Number(fd.get("id")),
  ]);
  revalidatePath("/", "layout");
  return { ok: t(u.lang, "saved") };
}

export async function removeKorgauAction(fd: FormData) {
  const u = await requireUser();
  if (!(await sectionAllowed(u, "workers"))) return;
  const [k] = await q<{ worker_id: number }>("SELECT worker_id FROM korgau WHERE id = ?", [Number(fd.get("id"))]);
  if (!k || !(await getWorker(u, k.worker_id))) return;
  await q("UPDATE korgau SET removed = 1 WHERE id = ?", [Number(fd.get("id"))]);
  revalidatePath("/", "layout");
  redirect(`/workers/${k.worker_id}`);
}

// ---------- Замечания по проекту ----------

export async function addFeedbackAction(_: FormState, fd: FormData): Promise<FormState> {
  const u = await requireUser();
  if (!canUseFeedback(u)) return err(u, "noAccess");
  const description = str(fd, "description");
  const page = str(fd, "page", 200);
  if (!description) return err(u, "required");
  const shots = imagesFrom(fd);
  const now = nowKz();
  const [{ id }] = await q<{ id: number }>(
    "INSERT INTO feedback (user_id, page, description, created_at, updated_at) VALUES (?,?,?,?,?) RETURNING id",
    [u.id, page, description, now, now]
  );
  for (const f of shots) {
    const saved = await saveUpload(f);
    await q("INSERT INTO feedback_file (id, feedback_id, mime) VALUES (?,?,?)", [saved.id, id, saved.mime]);
  }
  revalidatePath("/feedback");
  return { ok: t(u.lang, "fbSent") };
}

// ---------- База инструкций заказчика ----------

const dateOrNull = (fd: FormData, k: string) => {
  const v = str(fd, k, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null;
};

/** Файл или ссылка из формы документа. Пустой результат значит, что новых файла и ссылки нет. */
async function docSourceFrom(fd: FormData): Promise<
  { kind: "none" } | { kind: "bad" } | { kind: "file"; id: string; mime: string; name: string; size: number } | { kind: "link"; url: string }
> {
  const f = fd.get("file");
  if (f instanceof File && f.size > 0) {
    const mime = docMime(f);
    if (!mime) return { kind: "bad" };
    return { kind: "file", ...(await saveDocFile(f, mime)) };
  }
  const url = str(fd, "link", 500);
  if (!url) return { kind: "none" };
  return /^https:\/\/[^\s<>"']+$/i.test(url) ? { kind: "link", url } : { kind: "bad" };
}

async function sectionFrom(fd: FormData): Promise<number | null> {
  const id = Number(fd.get("sectionId"));
  if (!Number.isInteger(id)) return null;
  const [r] = await q<{ id: number }>("SELECT id FROM doc_section WHERE id = ? AND active = 1", [id]);
  return r?.id ?? null;
}

/** Раздел реестра по содержанию документа: ищется по названию раздела. */
function sectionForKind(kind: DocMeta["kind"], sections: { id: number; nameRu: string }[]): number | null {
  const want = kind === "fire" ? /пожар/i : kind === "prom" ? /промышл/i : /охран|труд/i;
  return (sections.find((s) => want.test(s.nameRu)) ?? sections[0])?.id ?? null;
}

/**
 * Добавление документов в реестр: инженер ТБ только прикладывает файлы (можно несколько сразу).
 * Номер, название, кем утверждён, редакция, даты, раздел, ключевые слова и пункты
 * читаются из текста файла. Без файла документ добавляется ссылкой с названием.
 */
export async function createDocAction(_: FormState, fd: FormData): Promise<FormState> {
  const u = await requireUser();
  if (!canManageDocs(u)) return err(u, "noAccess");
  const files = fd.getAll("file").filter((f): f is File => f instanceof File && f.size > 0).slice(0, 20);
  const link = str(fd, "link", 500);
  if (files.length === 0 && !link) return err(u, "docNeedFile");
  const mimes = files.map((f) => docMime(f));
  if (mimes.some((m) => !m)) return err(u, "docFileBad");
  if (files.length === 0 && !/^https:\/\/[^\s<>"']+$/i.test(link)) return err(u, "docFileBad");
  const chosen = fd.get("sectionId") === "auto" ? null : await sectionFrom(fd);
  const sections = await listDocSections();
  const insert = async (m: DocMeta, file: { id: string; mime: string; name: string; size: number } | null, url: string | null) => {
    const [{ id }] = await q<{ id: number }>(
      `INSERT INTO doc (section_id, code, title, issuer, edition, effective_on, review_on, summary, link,
                        file_id, file_mime, file_name, file_size, created_by, created_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) RETURNING id`,
      [
        chosen ?? sectionForKind(m.kind, sections), m.code.slice(0, 100), m.title.slice(0, 300), m.issuer.slice(0, 200),
        m.edition.slice(0, 100), m.effectiveOn, m.reviewOn, m.summary.slice(0, 2000), url,
        file?.id ?? null, file?.mime ?? null, file?.name ?? null, file?.size ?? null, u.id, nowKz(),
      ]
    );
    return id;
  };
  const ids: number[] = [];
  for (let i = 0; i < files.length; i++) {
    const f = files[i];
    const mime = mimes[i]!;
    const text = await fileText(Buffer.from(await f.arrayBuffer()), mime);
    const saved = await saveDocFile(f, mime);
    const id = await insert(extractDocMeta(text, f.name), saved, null);
    if (text.trim()) await setDocText(id, text);
    else await q("UPDATE doc SET text_state = 'none' WHERE id = ?", [id]);
    ids.push(id);
  }
  if (files.length === 0) {
    const title = str(fd, "title", 300);
    if (!title) return err(u, "required");
    const id = await insert(extractDocMeta(title, title), null, link);
    await q("UPDATE doc SET text_state = 'none' WHERE id = ?", [id]);
    ids.push(id);
  }
  revalidatePath("/", "layout");
  redirect(ids.length === 1 ? `/docs/${ids[0]}?added=1` : `/docs?added=${ids.length}`);
}

/**
 * Правка карточки документа. Если приложен новый файл или ссылка, прежняя редакция
 * уходит в историю и остаётся доступной для открытия.
 */
export async function updateDocAction(_: FormState, fd: FormData): Promise<FormState> {
  const u = await requireUser();
  if (!canManageDocs(u)) return err(u, "noAccess");
  const d = await getDoc(Number(fd.get("id")));
  if (!d) return err(u, "noAccess");
  const sectionId = await sectionFrom(fd);
  const title = str(fd, "title", 300);
  if (!sectionId || !title) return err(u, "required");
  const src = await docSourceFrom(fd);
  if (src.kind === "bad") return err(u, "docFileBad");
  const now = nowKz();
  await tx(async (tq) => {
    if (src.kind !== "none") {
      // Текущая редакция читается под блокировкой строки, чтобы при одновременной замене
      // двумя инженерами ни один файл не пропал из истории.
      await tq(
        `INSERT INTO doc_version (doc_id, edition, effective_on, link, file_id, file_mime, file_name, file_size, replaced_by, replaced_at)
         SELECT id, edition, effective_on, link, file_id, file_mime, file_name, file_size, ?, ? FROM doc WHERE id = ? FOR UPDATE`,
        [u.id, now, d.id]
      );
      await tq("UPDATE doc SET link = ?, file_id = ?, file_mime = ?, file_name = ?, file_size = ? WHERE id = ?", [
        src.kind === "link" ? src.url : null,
        src.kind === "file" ? src.id : null, src.kind === "file" ? src.mime : null,
        src.kind === "file" ? src.name : null, src.kind === "file" ? src.size : null,
        d.id,
      ]);
    }
    await tq(
      `UPDATE doc SET section_id = ?, code = ?, title = ?, issuer = ?, edition = ?, effective_on = ?, review_on = ?,
                      summary = ?, updated_by = ?, updated_at = ? WHERE id = ?`,
      [
        sectionId, str(fd, "code", 100), title, str(fd, "issuer", 200), str(fd, "edition", 100),
        dateOrNull(fd, "effectiveOn"), dateOrNull(fd, "reviewOn"), str(fd, "summary", 2000), u.id, now, d.id,
      ]
    );
  });
  // Новая редакция: пункты собираются заново из нового файла.
  if (src.kind !== "none") await refreshDocText(d.id, fd, src.kind === "file" ? src : null);
  revalidatePath("/", "layout");
  const to = backTo(fd, src.kind === "none" ? "saved=1" : "saved=edition");
  if (to) redirect(to);
  return { ok: t(u.lang, src.kind === "none" ? "saved" : "docNewEditionSaved") };
}

const MAX_BODY = 400_000;

/** Пункты документа: из вставленного текста, а если его нет, из файла (PDF, Word). */
async function refreshDocText(docId: number, fd: FormData, file: { id: string; mime: string } | null) {
  const pasted = String(fd.get("body") ?? "").slice(0, MAX_BODY);
  const text = pasted.trim() ? pasted : await readDocText(file?.id ?? null, file?.mime ?? null);
  if (text.trim()) {
    await setDocText(docId, text);
  } else {
    await q("DELETE FROM doc_clause WHERE doc_id = ?", [docId]);
    await q("UPDATE doc SET body = '', text_state = 'none' WHERE id = ?", [docId]);
  }
}

/** Инженер ТБ правит или вставляет текст инструкции: пункты собираются заново. */
export async function setDocBodyAction(_: FormState, fd: FormData): Promise<FormState> {
  const u = await requireUser();
  if (!canManageDocs(u)) return err(u, "noAccess");
  const d = await getDoc(Number(fd.get("id")));
  if (!d) return err(u, "noAccess");
  const text = String(fd.get("body") ?? "").slice(0, MAX_BODY);
  const n = text.trim() ? await setDocText(d.id, text) : 0;
  if (!text.trim()) {
    await q("DELETE FROM doc_clause WHERE doc_id = ?", [d.id]);
    await q("UPDATE doc SET body = '', text_state = 'none' WHERE id = ?", [d.id]);
  }
  await q("UPDATE doc SET updated_by = ?, updated_at = ? WHERE id = ?", [u.id, nowKz(), d.id]);
  revalidatePath("/", "layout");
  return n > 0 ? { ok: t(u.lang, "clausesSaved").replace("{n}", String(n)) } : err(u, "clausesNone");
}

/** Повторно прочитать пункты из приложенного файла (например, после правки текста вручную). */
export async function rereadDocAction(_: FormState, fd: FormData): Promise<FormState> {
  const u = await requireUser();
  if (!canManageDocs(u)) return err(u, "noAccess");
  const d = await getDoc(Number(fd.get("id")));
  if (!d) return err(u, "noAccess");
  const text = await readDocText(d.fileId, d.fileMime);
  if (!text.trim()) return err(u, "clausesNone");
  const n = await setDocText(d.id, text);
  revalidatePath("/", "layout");
  return n > 0 ? { ok: t(u.lang, "clausesSaved").replace("{n}", String(n)) } : err(u, "clausesNone");
}

/** Подбор пунктов инструкций для формы предписания (вызывается из браузера по мере ввода). */
export async function searchClausesAction(query: string): Promise<ClauseHit[]> {
  await requireUser();
  return suggestClauses(String(query ?? "").slice(0, 2000), 6);
}

/** Документ, утративший силу, уходит в архив; из архива его можно вернуть. */
export async function toggleDocArchiveAction(_: FormState, fd: FormData): Promise<FormState> {
  const u = await requireUser();
  if (!canManageDocs(u)) return err(u, "noAccess");
  const d = await getDoc(Number(fd.get("id")));
  if (!d) return err(u, "noAccess");
  await q("UPDATE doc SET archived = 1 - archived, updated_by = ?, updated_at = ? WHERE id = ?", [u.id, nowKz(), d.id]);
  revalidatePath("/", "layout");
  return null;
}

export async function addDocSectionAction(_: FormState, fd: FormData): Promise<FormState> {
  const u = await requireUser();
  if (!canManageDocs(u)) return err(u, "noAccess");
  const nameRu = str(fd, "nameRu", 200);
  if (!nameRu) return err(u, "required");
  await q("INSERT INTO doc_section (name_ru, name_kk) VALUES (?,?)", [nameRu, str(fd, "nameKk", 200)]);
  revalidatePath("/", "layout");
  return { ok: t(u.lang, "saved") };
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

/** Виды работ, согласования и АБВР из формы наряда. */
function permitExtraFrom(fd: FormData) {
  const types = WORK_TYPES.filter((k) => fd.get(`type_${k}`) === "on");
  const picked = APPROVERS.filter((k) => fd.get(`appr_${k}`) === "on");
  const approvals = [...new Set([...requiredApprovers(types), ...picked])].slice(0, AGREE_STEPS.length);
  const control = (CONTROL_HOURS as readonly string[]).includes(str(fd, "control")) ? str(fd, "control") : "4";
  const pick = (prefix: string) => fd.getAll(prefix).map((x) => String(x).slice(0, 300)).filter(Boolean).slice(0, 80);
  return {
    types, approvals, control,
    hose: types.includes("GAS") && fd.get("hose") === "on",
    abvr: {
      risks: pick("risk"), measures: pick("measure"),
      otherRisks: str(fd, "otherRisks", 2000), otherMeasures: str(fd, "otherMeasures", 2000),
    },
  };
}

/** Оформление и исправление наряда (до выдачи). Исправление снимает подписи п. 4, 7, 8: их ставят заново по новому тексту. */
export async function createPermitAction(_: FormState, fd: FormData): Promise<FormState> {
  const u = await requireUser();
  if (!(await sectionAllowed(u, "permits"))) return err(u, "noAccess");
  const editId = Number(fd.get("editId") || 0);
  const old = editId ? await getPermit(u, editId) : null;
  if (editId) {
    if (!old) return err(u, "noAccess");
    const parts = await getPermitParts(old.id);
    if (!canEditPermit(u, old, new Set(parts.sign.keys()))) return err(u, "permStepNotNow");
  }
  const org = await getOrg(Number(fd.get("orgId")));
  if (!org || !org.active) return err(u, "required");
  if (!canWritePermitFor(u, org)) return err(u, "noAccess");
  const people = {
    producerName: str(fd, "producerName", 200), producerInfo: str(fd, "producerInfo", 400),
    admitterName: str(fd, "admitterName", 200), admitterPosition: str(fd, "admitterPosition", 200),
    managerName: str(fd, "managerName", 200), managerPosition: str(fd, "managerPosition", 200),
    issuerName: str(fd, "issuerName", 200), issuerPosition: str(fd, "issuerPosition", 200),
  };
  const extra = permitExtraFrom(fd);
  const data: Record<string, unknown> = {};
  for (const k of PERMIT_TEXT_FIELDS) data[k] = str(fd, k, 6000);
  if (!people.producerName || !people.admitterName || !people.managerName || !people.issuerName || !data.place) {
    return err(u, "required");
  }
  if (extra.types.length === 0) return err(u, "permTypesRequired");
  const conflict = permitRoleConflict({
    producer: people.producerName, issuer: people.issuerName, admitter: people.admitterName, manager: people.managerName,
  });
  if (conflict) return err(u, conflict === "producer" ? "permRoleProducer" : "permRoleThree");
  Object.assign(data, extra);
  const scheme = schemeFrom(fd);
  if (scheme === "bad") return err(u, "permSchemeBad");
  const stored = scheme ? await saveUpload(scheme) : null;
  const companyId = responsibleCompanyId(u, org);
  if (!companyId) return err(u, "noAccess");
  const now = nowKz();
  if (fd.get("saveTemplate") === "on") {
    await storePermitTemplate(u, fd, org.id, people, data);
  }
  if (old) {
    // Наряд могли выдать или допустить, пока его исправляли: проверяем это под блокировкой строки и ничего не меняем.
    const done = await tx(async (query) => {
      const [cur] = await query<{ status: string }>("SELECT status FROM permit WHERE id = ? FOR UPDATE", [old.id]);
      const [iss] = await query("SELECT 1 FROM permit_sign WHERE permit_id = ? AND step = 'ISSUER'", [old.id]);
      if (cur?.status !== "DRAFT" || iss) return false;
      await query(
        `UPDATE permit SET org_id = ?, company_id = ?, producer_name = ?, producer_info = ?, admitter_name = ?, admitter_position = ?,
           manager_name = ?, manager_position = ?, issuer_name = ?, issuer_position = ?, data = ?,
           scheme_id = COALESCE(?, scheme_id), scheme_mime = COALESCE(?, scheme_mime)
         WHERE id = ?`,
        [org.id, companyId, people.producerName, people.producerInfo, people.admitterName, people.admitterPosition,
          people.managerName, people.managerPosition, people.issuerName, people.issuerPosition, JSON.stringify(data),
          stored?.id ?? null, stored?.mime ?? null, old.id]
      );
      await query("DELETE FROM permit_sign WHERE permit_id = ?", [old.id]);
      return true;
    });
    if (!done) return err(u, "permStepNotNow");
    redirect(`/permits/${old.id}`);
  }
  const id = await tx(async (query) => {
    const number = await nextPermitNumber(query);
    const [row] = await query<{ id: number }>(
      `INSERT INTO permit (kind, number, org_id, company_id, producer_name, producer_info, admitter_name, admitter_position,
         manager_name, manager_position, issuer_name, issuer_position, data, scheme_id, scheme_mime, created_by, created_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) RETURNING id`,
      ["REPAIR", number, org.id, companyId, people.producerName, people.producerInfo, people.admitterName, people.admitterPosition,
        people.managerName, people.managerPosition, people.issuerName, people.issuerPosition, JSON.stringify(data),
        stored?.id ?? null, stored?.mime ?? null, u.id, now]
    );
    return row.id;
  });
  redirect(`/permits/${id}`);
}

type PermitPeople = {
  producerName: string; producerInfo: string; admitterName: string; admitterPosition: string;
  managerName: string; managerPosition: string; issuerName: string; issuerPosition: string;
};

/** Сохраняет форму наряда как шаблон: новый или поверх своего, выбранного при оформлении. */
async function storePermitTemplate(u: SessionUser, fd: FormData, orgId: number, people: PermitPeople, data: Record<string, unknown>) {
  const place = String(data.place ?? "").split("\n")[0].slice(0, 80);
  const name = str(fd, "templateName", 120) || place || t(u.lang, "permTplDefault");
  const now = nowKz();
  const vals = [orgId, people.producerName, people.producerInfo, people.admitterName, people.admitterPosition,
    people.managerName, people.managerPosition, people.issuerName, people.issuerPosition, JSON.stringify(data)];
  const tplId = Number(fd.get("tplId") || 0);
  const own = tplId ? await getPermitTemplate(u, tplId) : null;
  if (own && own.ownerId === u.id && fd.get("templateMode") !== "new") {
    await q(
      `UPDATE permit_template SET name = ?, org_id = ?, producer_name = ?, producer_info = ?, admitter_name = ?, admitter_position = ?,
         manager_name = ?, manager_position = ?, issuer_name = ?, issuer_position = ?, data = ?, updated_at = ? WHERE id = ?`,
      [name, ...vals, now, own.id]
    );
    return;
  }
  await q(
    `INSERT INTO permit_template (name, org_id, producer_name, producer_info, admitter_name, admitter_position,
       manager_name, manager_position, issuer_name, issuer_position, data, owner_id, created_at, updated_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    [name, ...vals, u.id, now, now]
  );
}

/** Сохраняет готовый наряд как шаблон, чтобы следующий оформить, поправив только нужные пункты. */
export async function savePermitAsTemplateAction(_: FormState, fd: FormData): Promise<FormState> {
  const u = await requireUser();
  if (!(await sectionAllowed(u, "permits")) || !canWritePermit(u)) return err(u, "noAccess");
  const p = await getPermit(u, Number(fd.get("id")));
  if (!p || p.legacy) return err(u, "noAccess");
  const data: Record<string, unknown> = { ...p.data, ...p.extra };
  delete data.returned;
  await storePermitTemplate(u, fd, p.orgId, p, data);
  revalidatePath("/permits");
  return { ok: t(u.lang, "permTplSaved") };
}

/** Удалить шаблон может его автор или администратор. */
export async function deletePermitTemplateAction(_: FormState, fd: FormData): Promise<FormState> {
  const u = await requireUser();
  if (!(await sectionAllowed(u, "permits"))) return err(u, "noAccess");
  const tpl = await getPermitTemplate(u, Number(fd.get("id")));
  if (!tpl || (tpl.ownerId !== u.id && u.role !== "ADMIN")) return err(u, "noAccess");
  await q("DELETE FROM permit_template WHERE id = ?", [tpl.id]);
  revalidatePath("/permits");
  return { ok: t(u.lang, "permTplDeleted") };
}

async function permitForWork(u: SessionUser, fd: FormData) {
  const p = await getPermit(u, Number(fd.get("id")));
  return p && canWorkOnPermit(u, p) ? p : null;
}

/** Даты (ГГГГ-ММ-ДД), за которые в Приложении Д уже есть записи каждого вида. */
function annexDays(annex: Awaited<ReturnType<typeof getPermitParts>>["annex"], day: string): Set<AnnexKind> {
  return new Set(annex.filter((a) => a.at.slice(0, 10) === day).map((a) => a.kind));
}

export async function signPermitAction(_: FormState, fd: FormData): Promise<FormState> {
  const u = await requireUser();
  if (!(await sectionAllowed(u, "permits"))) return err(u, "noAccess");
  const p = await permitForWork(u, fd);
  if (!p) return err(u, "noAccess");
  const step = str(fd, "step") as PermitStep;
  if (!PERMIT_STEPS.includes(step)) return err(u, "noAccess");
  const parts = await getPermitParts(p.id);
  const signed = new Set(parts.sign.keys());
  const minMembers = p.legacy ? 1 : minCrew(p.extra.types, p.extra.hose);
  if (!canSignPermitStep(step, p.status, signed, parts.members.length, minMembers)) {
    return err(u, step === "START" && parts.members.length < minMembers ? "permCrewShort" : "permStepNotNow");
  }
  if (!p.legacy && AGREE_STEPS.includes(step) && AGREE_STEPS.indexOf(step) >= p.extra.approvals.length) return err(u, "permStepNotNow");
  if (step === "ISSUER" && !p.legacy) {
    const blockers = permitIssueBlockers({ hasScheme: Boolean(p.schemeId), abvrDone: abvrDone(p.extra.abvr), approvals: p.extra.approvals, signed });
    if (blockers.length) return err(u, "permIssueBlocked");
  }
  if (step === "START" && !p.legacy && fd.get("briefed") !== "on") return err(u, "permBriefConfirm");
  const at = step === "START" || step === "HANDOVER" ? dtFrom(fd, "at") : null;
  if ((step === "START" || step === "HANDOVER") && !at) return err(u, "required");
  if (step === "START" && !p.legacy && needsAnnex(p.extra.types) && annexMissing(annexDays(parts.annex, at!.slice(0, 10)), false).length) {
    return err(u, "permAnnexMissing");
  }
  const signature = signatureFrom(fd);
  if (!signature) return err(u, "needSignature");
  // Участники наряда указаны один раз при оформлении и подставляются в подписи без перепечатывания.
  let fullName = "", position = "";
  if (PERMIT_FREE_STEPS.includes(step)) {
    fullName = str(fd, "fullName", 200);
    position = str(fd, "position", 200);
  } else if (step === "MANAGER") {
    [fullName, position] = [p.managerName, p.managerPosition];
  } else if (step === "ISSUER") {
    [fullName, position] = [p.issuerName, p.issuerPosition];
  } else if (step === "ACCEPT" && fd.get("by") === "issuer") {
    // При отсутствии допускающего наряд закрывают производитель работ и выдавший наряд (п. 4.4.18).
    [fullName, position] = [p.issuerName, p.issuerPosition];
  } else if (step === "ADMIT" || step === "ACCEPT") {
    [fullName, position] = [p.admitterName, p.admitterPosition];
  } else {
    [fullName, position] = [p.producerName, p.producerInfo];
  }
  if (!fullName) return err(u, "required");
  const note = step === "MEASURES" ? str(fd, "note", 500)
    : AGREE_STEPS.includes(step) && !p.legacy ? p.extra.approvals[AGREE_STEPS.indexOf(step)] : "";
  const now = nowKz();
  const ok = await tx(async (query) => {
    // Та же блокировка, что при исправлении и возврате: подпись не ляжет на наряд, который в этот момент меняют.
    const [cur] = await query<{ status: string }>("SELECT status FROM permit WHERE id = ? FOR UPDATE", [p.id]);
    if (cur?.status !== p.status) return false;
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

/** Вернуть наряд на доработку с причиной (п. 6.7): подписи снимаются, оформивший исправляет и собирает их заново. */
export async function returnPermitAction(_: FormState, fd: FormData): Promise<FormState> {
  const u = await requireUser();
  if (!(await sectionAllowed(u, "permits"))) return err(u, "noAccess");
  const p = await permitForWork(u, fd);
  if (!p) return err(u, "noAccess");
  const parts = await getPermitParts(p.id);
  // Прежние наряды (до новых правил) выдаются при оформлении, их нельзя вернуть: выдать заново было бы нечем.
  if (p.legacy || !canReturnPermit(u, p, new Set(parts.sign.keys()))) return err(u, "permStepNotNow");
  const reason = str(fd, "reason", 1000);
  if (!reason) return err(u, "permReturnReason");
  const [row] = await q<{ data: string }>("SELECT data FROM permit WHERE id = ?", [p.id]);
  let data: Record<string, unknown> = {};
  try { data = JSON.parse(row?.data ?? "{}"); } catch { /* пусто */ }
  data.returned = { reason, by: u.name, at: nowKz() };
  // Записи Приложения Д относятся к прежней редакции наряда: после исправления их вносят заново.
  const done = await tx(async (query) => {
    const [cur] = await query<{ status: string }>("SELECT status FROM permit WHERE id = ? FOR UPDATE", [p.id]);
    if (cur?.status !== "DRAFT") return false;
    await query("UPDATE permit SET data = ? WHERE id = ?", [JSON.stringify(data), p.id]);
    await query("DELETE FROM permit_sign WHERE permit_id = ?", [p.id]);
    await query("DELETE FROM permit_annex WHERE permit_id = ?", [p.id]);
    return true;
  });
  if (!done) return err(u, "permStepNotNow");
  revalidatePath(`/permits/${p.id}`);
  return { ok: t(u.lang, "permReturned") };
}

export async function addPermitMemberAction(_: FormState, fd: FormData): Promise<FormState> {
  const u = await requireUser();
  if (!(await sectionAllowed(u, "permits"))) return err(u, "noAccess");
  const p = await permitForWork(u, fd);
  if (!p) return err(u, "noAccess");
  const parts = await getPermitParts(p.id);
  if (!canAddPermitMember(p.status, new Set(parts.sign.keys()))) return err(u, "permStepNotNow");
  const workAt = dtFrom(fd, "workAt");
  const fullName = str(fd, "fullName", 200);
  const worker = signatureFrom(fd, "signature");
  const admitter = signatureFrom(fd, "admitterSignature");
  if (!workAt || !fullName) return err(u, "required");
  // Производитель работ руководит бригадой и в её состав исполнителей не вписывается (п. 4.2.6).
  if (fullName.toLowerCase() === p.producerName.trim().toLowerCase()) return err(u, "permMemberIsProducer");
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
  if (!(await sectionAllowed(u, "permits"))) return err(u, "noAccess");
  const p = await permitForWork(u, fd);
  if (!p) return err(u, "noAccess");
  const parts = await getPermitParts(p.id);
  if (!canAddPermitShift(p.status, new Set(parts.sign.keys()))) return err(u, "permStepNotNow");
  const last = parts.shifts.at(-1)?.shiftAt ?? p.startedAt;
  if (permitPaused(last, todayKz())) return err(u, "permPaused");
  const at = dtFrom(fd, "shiftAt");
  const crew = Number(fd.get("crew"));
  const names = [str(fd, "outName", 200), str(fd, "inName", 200), str(fd, "admitName", 200)];
  const sigs = [signatureFrom(fd, "outSignature"), signatureFrom(fd, "inSignature"), signatureFrom(fd, "admitSignature")];
  if (!at || !Number.isInteger(crew) || crew < 1 || crew > 500 || names.some((n) => !n)) return err(u, "required");
  if (!p.legacy && needsAnnex(p.extra.types) && annexMissing(annexDays(parts.annex, at.slice(0, 10)), true).length) {
    return err(u, "permAnnexMissingShift");
  }
  if (sigs.some((x) => !x)) return err(u, "needSignature");
  await q(
    `INSERT INTO permit_shift (permit_id, shift_at, out_name, out_signature, crew, in_name, in_signature, admit_name, admit_signature, created_at)
     VALUES (?,?,?,?,?,?,?,?,?,?)`,
    [p.id, at, names[0], sigs[0], crew, names[1], sigs[1], names[2], sigs[2], nowKz()]
  );
  revalidatePath(`/permits/${p.id}`);
  return { ok: t(u.lang, "permShiftAdded") };
}

/** Запись в Приложение к наряду (Приложение Д). Подписывает тот, кто указан в записи, на этом устройстве. */
export async function addPermitAnnexAction(_: FormState, fd: FormData): Promise<FormState> {
  const u = await requireUser();
  if (!(await sectionAllowed(u, "permits"))) return err(u, "noAccess");
  const p = await getPermit(u, Number(fd.get("id")));
  if (!p || !canWritePermit(u) || p.status === "CANCELLED") return err(u, "noAccess");
  const kind = str(fd, "kind") as AnnexKind;
  if (!ANNEX_KINDS.includes(kind) || p.legacy || !needsAnnex(p.extra.types)) return err(u, "noAccess");
  const parts = await getPermitParts(p.id);
  if (!canAddAnnex(kind, p.status, new Set(parts.sign.keys()))) return err(u, "permStepNotNow");
  const at = dtFrom(fd, "at");
  if (!at) return err(u, "required");
  const fields: Record<AnnexKind, string[]> = {
    AIR: ["place", "components", "limit", "result", "name"],
    EXTEND: ["position", "name"],
    WARN: ["position", "name"],
    CONTROL: ["name"],
    FIRE: ["name", "position"],
  };
  const data: Record<string, string> = {};
  for (const k of fields[kind]) data[k] = str(fd, k, 300);
  if (!data.name || (kind === "AIR" && (!data.place || !data.result))) return err(u, "required");
  const sig = signatureFrom(fd);
  const sig2 = kind === "AIR" || kind === "FIRE" ? signatureFrom(fd, "signature2") : null;
  if (!sig || ((kind === "AIR" || kind === "FIRE") && !sig2)) return err(u, "needSignature");
  await q(
    "INSERT INTO permit_annex (permit_id, kind, at, data, signature, signature2, created_by, created_at) VALUES (?,?,?,?,?,?,?,?)",
    [p.id, kind, at, JSON.stringify(data), sig, sig2, u.id, nowKz()]
  );
  revalidatePath(`/permits/${p.id}`);
  return { ok: t(u.lang, "permAnnexSaved") };
}

export async function uploadPermitSchemeAction(_: FormState, fd: FormData): Promise<FormState> {
  const u = await requireUser();
  if (!(await sectionAllowed(u, "permits"))) return err(u, "noAccess");
  const p = await getPermit(u, Number(fd.get("id")));
  if (!p || !canWritePermit(u) || p.status === "CANCELLED") return err(u, "noAccess");
  const which = str(fd, "which") || "SCHEME";
  const parts = await getPermitParts(p.id);
  const signed = new Set(parts.sign.keys());
  // Схема и матрица изоляции подписываются вместе с п. 6, после выдачи их не меняют; скан — когда наряд подписан на бумаге.
  if (which === "SCAN" ? !signed.has("ISSUER") : !p.legacy && (signed.has("ISSUER") || p.status !== "DRAFT")) return err(u, "permStepNotNow");
  if (!["SCHEME", "ISOLATION", "SCAN"].includes(which)) return err(u, "noAccess");
  const scheme = schemeFrom(fd);
  if (!scheme) return err(u, "required");
  if (scheme === "bad") return err(u, "permSchemeBad");
  const stored = await saveUpload(scheme);
  if (which === "SCHEME") {
    await q("UPDATE permit SET scheme_id = ?, scheme_mime = ? WHERE id = ?", [stored.id, stored.mime, p.id]);
  } else {
    await q("INSERT INTO permit_file (id, permit_id, kind, mime, created_by, created_at) VALUES (?,?,?,?,?,?)",
      [stored.id, p.id, which, stored.mime, u.id, nowKz()]);
  }
  revalidatePath(`/permits/${p.id}`);
  return { ok: t(u.lang, which === "SCHEME" ? "permSchemeSaved" : "permFileSaved") };
}

export async function cancelPermitAction(_: FormState, fd: FormData): Promise<FormState> {
  const u = await requireUser();
  if (!(await sectionAllowed(u, "permits"))) return err(u, "noAccess");
  const p = await getPermit(u, Number(fd.get("id")));
  if (!p || !canCancelPermit(u, p)) return err(u, "noAccess");
  await q("UPDATE permit SET status = 'CANCELLED', cancelled_at = ? WHERE id = ? AND status IN ('DRAFT','OPEN')", [nowKz(), p.id]);
  revalidatePath(`/permits/${p.id}`);
  return { ok: t(u.lang, "permCancelled") };
}

// ---------- Выход на работу ----------

/** Сохраняет список вышедших на работу за день: отмеченные добавляются, снятые убираются. */
export async function saveAttendanceAction(_: FormState, fd: FormData): Promise<FormState> {
  const u = await requireUser();
  const org = await getOrg(Number(fd.get("orgId")));
  if (!org || !canMarkAttendance(u, org)) return err(u, "noAccess");
  const day = str(fd, "day", 10);
  const today = todayKz();
  if (!isDay(day) || day > today) return err(u, "calBadDay");
  if (!canManageLists(u) && day < addDays(today, -(await attendanceEditDays()))) return err(u, "calTooOld");
  const ids = [...new Set(fd.getAll("w").map(Number).filter((n) => Number.isInteger(n) && n > 0))];
  const n = (await saveAttendance(u.id, org.id, day, ids)) ?? 0;
  revalidatePath("/", "layout");
  return { ok: t(u.lang, "calSaved").replace("{n}", String(n)) };
}

/** Одно нажатие на «Задачах»: сегодня вышли те же, что в прошлый раз. */
export async function quickAttendanceAction(_: FormState, fd: FormData): Promise<FormState> {
  const u = await requireUser();
  const org = await getOrg(Number(fd.get("orgId")));
  if (!org || !canMarkAttendance(u, org)) return err(u, "noAccess");
  const r = await repeatLastMarking(u.id, org.id, todayKz());
  revalidatePath("/", "layout");
  if (r === "none") return err(u, "calNothingToRepeat");
  if (r === "done") return err(u, "calAlreadyMarked");
  redirect(`/?marked=${r.n}&org=${org.id}`);
}

// ---------- Пуш-уведомления ----------

export async function savePushAction(sub: { endpoint: string; p256dh: string; auth: string }): Promise<boolean> {
  const u = await requireUser();
  const ok = (v: unknown, max: number) => typeof v === "string" && v.length > 0 && v.length <= max;
  if (!ok(sub?.endpoint, 1000) || !sub.endpoint.startsWith("https://") || !ok(sub.p256dh, 200) || !ok(sub.auth, 100)) return false;
  await saveSubscription(u.id, sub);
  return true;
}

export async function removePushAction(endpoint: string): Promise<void> {
  const u = await requireUser();
  if (typeof endpoint === "string") await removeSubscription(u.id, endpoint);
}

export async function testPushAction(): Promise<number> {
  const u = await requireUser();
  return pushToUser(u.id, { title: t(u.lang, "pushTestTitle"), body: t(u.lang, "pushTestBody"), url: "/profile", tag: "test" });
}

// ---------- Доступ к разделам ----------

/**
 * Инженер ТБ открывает или закрывает разделы организации или пользователю своей компании.
 * Значение «role» убирает правило, и снова действует настройка роли.
 */
export async function setAccessAction(_: FormState, fd: FormData): Promise<FormState> {
  const u = await requireUser();
  if (!canManageLists(u)) return err(u, "noAccess");
  const kind = str(fd, "kind") === "USER" ? "USER" : "ORG";
  const id = Number(fd.get("id"));
  let companyId: number | null = null;
  if (kind === "ORG") {
    const org = await getOrg(id);
    if (!org) return err(u, "noAccess");
    companyId = org.kind === "GROUP_COMPANY" ? org.id : org.parentId;
  } else {
    const [row] = await q<{ org_id: number; role: string }>("SELECT org_id, role FROM users WHERE id = ? AND removed = 0", [id]);
    if (!row || row.role === "ADMIN" || id === u.id) return err(u, "noAccess");
    const org = await getOrg(row.org_id);
    companyId = org ? (org.kind === "GROUP_COMPANY" ? org.id : org.parentId) : null;
  }
  if (companyId === null || !canReviewSignup(u, companyId)) return err(u, "noAccess");
  const scope = u.role === "ADMIN" || u.groupWide ? null : u.orgId;
  await tx(async (query) => {
    for (const s of SECTIONS) {
      const v = str(fd, `s_${s}`);
      if (v === "on" || v === "off") {
        await query(
          `INSERT INTO access_rule (kind, subject_id, section, allowed, scope_company_id, set_by, set_at) VALUES (?,?,?,?,?,?,?)
           ON CONFLICT (kind, subject_id, section) DO UPDATE SET allowed = excluded.allowed, scope_company_id = excluded.scope_company_id,
           set_by = excluded.set_by, set_at = excluded.set_at`,
          [kind, id, s, v === "on" ? 1 : 0, scope, u.id, nowKz()]
        );
      } else if (v === "role") {
        await query("DELETE FROM access_rule WHERE kind = ? AND subject_id = ? AND section = ?", [kind, id, s]);
      }
    }
    // Видимость нарушений: номер варианта из ITEM_SCOPES в поле allowed.
    const sc = str(fd, "items_scope");
    const idx = ITEM_SCOPES.indexOf(sc as ItemScope);
    if (idx >= 0) {
      await query(
        `INSERT INTO access_rule (kind, subject_id, section, allowed, scope_company_id, set_by, set_at) VALUES (?,?,'items_scope',?,?,?,?)
         ON CONFLICT (kind, subject_id, section) DO UPDATE SET allowed = excluded.allowed, set_by = excluded.set_by, set_at = excluded.set_at`,
        [kind, id, idx, scope, u.id, nowKz()]
      );
    } else if (sc === "role") {
      await query("DELETE FROM access_rule WHERE kind = ? AND subject_id = ? AND section = 'items_scope'", [kind, id]);
    }
  });
  revalidatePath("/", "layout");
  return { ok: t(u.lang, "saved") };
}

// ---------- Новости и оповещения ----------

export async function publishNewsAction(_: FormState, fd: FormData): Promise<FormState> {
  const u = await requireUser();
  if (!canPublishNews(u)) return err(u, "noAccess");
  const kind = str(fd, "kind") as NewsKind;
  const title = str(fd, "title", 200);
  const body = str(fd, "body", 5000);
  if (!NEWS_KINDS.includes(kind) || !title) return err(u, "required");
  const until = dateOrNull(fd, "showUntil");
  if (until && until < todayKz()) return err(u, "newsBadUntil");
  const photos = imagesFrom(fd);
  const [{ id }] = await q<{ id: number }>(
    "INSERT INTO news (user_id, kind, title, body, show_until, created_at) VALUES (?,?,?,?,?,?) RETURNING id",
    [u.id, kind, title, body, kind === "ALERT" ? until : null, nowKz()]
  );
  for (const f of photos) {
    const saved = await saveUpload(f);
    await q("INSERT INTO news_file (id, news_id, mime) VALUES (?,?,?)", [saved.id, id, saved.mime]);
  }
  // Автор свою публикацию уже видел.
  await markNewsRead(u.id, [id]);
  if (fd.get("telegram") === "1") {
    after(() => broadcastNews({ id, kind, title, body, authorId: u.id }).catch((e) => console.warn("[notify]", e)));
  }
  revalidatePath("/", "layout");
  redirect("/news");
}

/** Отметить публикации прочитанными: кнопка «×» на оповещении и «Прочитано» в ленте. */
export async function readNewsAction(fd: FormData): Promise<void> {
  const u = await requireUser();
  const ids = fd.getAll("id").map(Number).filter((n) => Number.isInteger(n) && n > 0).slice(0, 200);
  await markNewsRead(u.id, ids);
  revalidatePath("/", "layout");
}

export async function archiveNewsAction(fd: FormData): Promise<void> {
  const u = await requireUser();
  const id = Number(fd.get("id"));
  const [n] = await q<{ user_id: number }>("SELECT user_id FROM news WHERE id = ?", [id]);
  if (!n || !canArchiveNews(u, n.user_id)) return;
  await q("UPDATE news SET archived = 1 WHERE id = ?", [id]);
  revalidatePath("/", "layout");
}
