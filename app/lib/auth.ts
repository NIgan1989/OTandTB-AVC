import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { DATA_DIR, q } from "./db";
import type { Actor, OrgKind, Role } from "./rules";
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

export async function startSession(userId: number) {
  const payload = `${userId}.${Math.floor(Date.now() / 1000) + MAX_AGE}`;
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

export async function getUser(): Promise<SessionUser | null> {
  const raw = (await cookies()).get(COOKIE)?.value;
  if (!raw) return null;
  const [id, exp, mac] = raw.split(".");
  if (!id || !exp || !mac) return null;
  const expected = sign(`${id}.${exp}`);
  if (mac.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(mac), Buffer.from(expected))) return null;
  if (Number(exp) < Date.now() / 1000) return null;
  const [row] = await q(
    `SELECT u.id, u.login, u.name, u.position, u.role, u.org_id, u.lang, u.group_wide, u.signature, u.tg_chat_id,
            o.name AS org_name, o.kind AS org_kind, o.parent_id AS org_parent_id
     FROM users u JOIN org o ON o.id = u.org_id
     WHERE u.id = ? AND u.active = 1 AND o.active = 1`,
    [Number(id)]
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
  };
}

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
