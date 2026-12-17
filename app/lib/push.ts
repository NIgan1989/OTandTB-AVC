import { generateVAPIDKeys, sendNotification, WebPushError } from "web-push";
import { getSetting, nowKz, q } from "./db";

// Пуш-уведомления в браузер и на телефон (Web Push). Ключи VAPID берутся из VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY,
// а если их нет, создаются один раз и хранятся в настройках: настраивать ничего не нужно.

export interface PushMessage {
  title: string;
  body: string;
  /** Страница, которая откроется по нажатию на уведомление. */
  url: string;
  /** Уведомление с тем же tag заменяет прежнее, а не копится. */
  tag?: string;
  /** Кнопки в уведомлении (Android и компьютер; iPhone их не показывает). */
  actions?: { action: string; title: string }[];
  /** Что передать странице или сервис-воркеру при нажатии кнопки. */
  data?: Record<string, unknown>;
}

interface Keys { publicKey: string; privateKey: string }
let cached: Keys | null = null;

async function keys(): Promise<Keys> {
  if (cached) return cached;
  const env = { publicKey: process.env.VAPID_PUBLIC_KEY?.trim() ?? "", privateKey: process.env.VAPID_PRIVATE_KEY?.trim() ?? "" };
  if (env.publicKey && env.privateKey) return (cached = env);
  const saved = await getSetting("vapid_keys", "");
  if (saved) return (cached = JSON.parse(saved) as Keys);
  // Одновременный первый запуск на двух серверах: побеждает первая запись, вторая её перечитывает.
  const fresh = generateVAPIDKeys();
  await q("INSERT INTO setting (key, value) VALUES (?, ?) ON CONFLICT (key) DO NOTHING", ["vapid_keys", JSON.stringify(fresh)]);
  return (cached = JSON.parse(await getSetting("vapid_keys", JSON.stringify(fresh))) as Keys);
}

export async function vapidPublicKey(): Promise<string> {
  return (await keys()).publicKey;
}

function subject(): string {
  const u = process.env.APP_URL || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "");
  return u.startsWith("https://") ? u.replace(/\/$/, "") : "mailto:noreply@otandtb.kz";
}

export async function saveSubscription(userId: number, sub: { endpoint: string; p256dh: string; auth: string }): Promise<void> {
  await q(
    `INSERT INTO push_sub (user_id, endpoint, p256dh, auth, created_at) VALUES (?,?,?,?,?)
     ON CONFLICT (endpoint) DO UPDATE SET user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth`,
    [userId, sub.endpoint, sub.p256dh, sub.auth, nowKz()]
  );
}

export async function removeSubscription(userId: number, endpoint: string): Promise<void> {
  await q("DELETE FROM push_sub WHERE user_id = ? AND endpoint = ?", [userId, endpoint]);
}

/** Пользователи, у которых включены пуш-уведомления хотя бы на одном устройстве. */
export async function pushUserIds(): Promise<Set<number>> {
  const rows = await q<{ user_id: number }>("SELECT DISTINCT user_id FROM push_sub");
  return new Set(rows.map((r) => r.user_id));
}

/**
 * Отправить уведомление на все устройства пользователя. Устройства, которые служба пушей
 * больше не принимает (приложение удалено, разрешение снято), сразу забываются.
 */
export async function pushToUser(userId: number, msg: PushMessage): Promise<number> {
  const subs = await q<{ id: number; endpoint: string; p256dh: string; auth: string }>(
    "SELECT id, endpoint, p256dh, auth FROM push_sub WHERE user_id = ?", [userId]
  );
  if (subs.length === 0) return 0;
  const k = await keys();
  const payload = JSON.stringify(msg);
  let sent = 0;
  await Promise.all(
    subs.map(async (s) => {
      try {
        await sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, {
          vapidDetails: { subject: subject(), publicKey: k.publicKey, privateKey: k.privateKey },
          TTL: 24 * 3600,
          urgency: "high",
          timeout: 8000,
        });
        sent++;
      } catch (e) {
        const code = e instanceof WebPushError ? e.statusCode : 0;
        if (code === 404 || code === 410 || code === 403) await q("DELETE FROM push_sub WHERE id = ?", [s.id]);
        else console.warn(`[push] ${code || ""} ${(e as Error).message}`);
      }
    })
  );
  return sent;
}
