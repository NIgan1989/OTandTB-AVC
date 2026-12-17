import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { DATA_DIR, q } from "./db";
import { ITEM_SCOPES, type Actor, type OrgKind, type Role } from "./rules";
import type { Lang } from "./i18n";

const COOKIE = "ot_session";
const MAX_AGE = 60 * 60 * 24 * 14;

export interface SessionUser extends Actor {
  login: string;
  name: string;
  position: string;
  orgName: string;
  lang: Lang;
  signature: string | null;
  telegram: boolean;
  /** Роль, которую пользователь запросил при регистрации и которую ещё не выдал ТБ. */
  requestedRole: Role | null;
}

let cachedSecret: string | undefined;
function secret(): string {
  if (process.env.SESSION_SECRET) return process.env.SESSION_SECRET;
  // В облаке без постоянного диска ключ обязан прийти из настроек, иначе сессии будут сбрасываться.
  if (process.env.VERCEL) throw new Error("SESSION_SECRET is not set");
  if (cachedSecret) return cachedSecret;
  const file = path.join(DATA_DIR, "session.secret");
  fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(file)) fs.writeFileSync(file, crypto.randomBytes(32).toString("hex"), { mode: 0o600 });
  cachedSecret = fs.readFileSync(file, "utf8").trim();
  return cachedSecret;
}

function sign(payload: string): string {
  return crypto.createHmac("sha256", secret()).update(payload).digest("hex");
}

/**
 * Сессия в подписанной cookie: id пользователя, номер сессии и срок.
 * Номер сессии хранится у пользователя в базе: «выйти на всех устройствах» и смена пароля
 * увеличивают его, и все выданные раньше cookie перестают действовать.
 */
export async function startSession(userId: number) {
  const [row] = await q<{ session_ver: number }>("SELECT session_ver FROM users WHERE id = ?", [userId]);
  const payload = `${userId}.${row?.session_ver ?? 0}.${Math.floor(Date.now() / 1000) + MAX_AGE}`;
  (await cookies()).set(COOKIE, `${payload}.${sign(payload)}`, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production" && process.env.INSECURE_COOKIES !== "1",
    path: "/",
    maxAge: MAX_AGE,
  });
}

export async function endSession() {
  (await cookies()).delete(COOKIE);
}

/** Завершить все сессии пользователя на всех устройствах. */
export async function revokeSessions(userId: number) {
  await q("UPDATE users SET session_ver = session_ver + 1 WHERE id = ?", [userId]);
}

// Внутри одного запроса пользователь читается из базы один раз (макет и страница спрашивают оба).
export const getUser = cache(async (): Promise<SessionUser | null> => {
  const raw = (await cookies()).get(COOKIE)?.value;
  if (!raw) return null;
  const [id, ver, exp, mac] = raw.split(".");
  if (!id || !ver || !exp || !mac) return null;
  const expected = sign(`${id}.${ver}.${exp}`);
  if (mac.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(mac), Buffer.from(expected))) return null;
  if (Number(exp) < Date.now() / 1000) return null;
  const [row] = await q(
    `SELECT u.id, u.login, u.name, u.position, u.role, u.org_id, u.lang, u.group_wide, u.signature, u.tg_chat_id, u.requested_role,
            o.name AS org_name, o.kind AS org_kind, o.parent_id AS org_parent_id,
            COALESCE(
              (SELECT r.allowed FROM access_rule r WHERE r.kind = 'USER' AND r.subject_id = u.id AND r.section = 'items_scope'),
              (SELECT r.allowed FROM access_rule r WHERE r.kind = 'ORG' AND r.subject_id = u.org_id AND r.section = 'items_scope')
            ) AS item_scope
     FROM users u JOIN org o ON o.id = u.org_id
     WHERE u.id = ? AND u.session_ver = ? AND u.active = 1 AND u.pending = 0 AND o.active = 1`,
    [Number(id), Number(ver)]
  );
  if (!row) return null;
  return {
    id: row.id as number,
    login: row.login as string,
    name: row.name as string,
    position: row.position as string,
    role: row.role as Role,
    orgId: row.org_id as number,
    orgKind: row.org_kind as OrgKind,
    orgParentId: (row.org_parent_id as number | null) ?? null,
    orgName: row.org_name as string,
    groupWide: !!row.group_wide,
    lang: row.lang === "kk" ? "kk" : "ru",
    signature: (row.signature as string | null) ?? null,
    telegram: !!row.tg_chat_id,
    requestedRole: (row.requested_role as Role | null) ?? null,
    // Видимость нарушений хранится в правилах доступа номером варианта (0 — только свои … 3 — все).
    itemScope: row.item_scope == null ? null : ITEM_SCOPES[Number(row.item_scope)] ?? null,
  };
});

export async function requireUser(): Promise<SessionUser> {
  const u = await getUser();
  if (!u) redirect("/login");
  return u;
}

// Простая защита от перебора паролей: не более 8 попыток на логин за 10 минут.
const attempts = new Map<string, { n: number; until: number }>();
export function loginAllowed(login: string): boolean {
  const a = attempts.get(login);
  return !a || a.until < Date.now() || a.n < 8;
}
export function loginFailed(login: string) {
  const a = attempts.get(login);
  if (!a || a.until < Date.now()) attempts.set(login, { n: 1, until: Date.now() + 10 * 60 * 1000 });
  else a.n++;
}
export function loginSucceeded(login: string) {
  attempts.delete(login);
}

// Не более 5 заявок на регистрацию с одного адреса за час.
const regs = new Map<string, { n: number; until: number }>();
export function registerAllowed(ip: string): boolean {
  const a = regs.get(ip);
  if (!a || a.until < Date.now()) {
    regs.set(ip, { n: 1, until: Date.now() + 60 * 60 * 1000 });
    return true;
  }
  return ++a.n <= 5;
}
