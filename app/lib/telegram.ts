import crypto from "node:crypto";
import { getSetting, setSetting, todayKz } from "./db";
import { itemForNotify, overdueItems, telegramUsers, type Item, type TgUser } from "./data";
import { fmtDate, type Lang } from "./i18n";
import { shouldNotify, shouldRemindOverdue, type NotifyEvent } from "./rules";

// Уведомления через бота Telegram. Без TELEGRAM_BOT_TOKEN всё молча отключено.
// Пользователь подключает бота сам в профиле: ссылка t.me/<бот>?start=<код> привязывает его чат к учётной записи.

const TOKEN = () => process.env.TELEGRAM_BOT_TOKEN?.trim() || "";
export const telegramEnabled = () => TOKEN() !== "";

/** Секрет, который Telegram присылает в заголовке вебхука. Выводится из токена, если не задан отдельно. */
export function webhookSecret(): string {
  if (process.env.TELEGRAM_WEBHOOK_SECRET) return process.env.TELEGRAM_WEBHOOK_SECRET;
  return crypto.createHash("sha256").update("webhook:" + TOKEN()).digest("hex").slice(0, 48);
}

async function api<T = unknown>(method: string, body: Record<string, unknown>): Promise<T | null> {
  if (!telegramEnabled()) return null;
  try {
    const base = (process.env.TELEGRAM_API_BASE || "https://api.telegram.org").replace(/\/$/, "");
    const res = await fetch(`${base}/bot${TOKEN()}/${method}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(8000),
    });
    const data = (await res.json()) as { ok: boolean; result?: T; description?: string };
    if (!data.ok) {
      console.warn(`[telegram] ${method}: ${data.description}`);
      return null;
    }
    return data.result ?? null;
  } catch (e) {
    console.warn(`[telegram] ${method}: ${(e as Error).message}`);
    return null;
  }
}

export async function sendMessage(chatId: string, html: string): Promise<boolean> {
  return (await api("sendMessage", { chat_id: chatId, text: html, parse_mode: "HTML", link_preview_options: { is_disabled: true } })) !== null;
}

let botName: string | null = null;
/** Имя бота для ссылки t.me. Берётся из TELEGRAM_BOT_USERNAME или у самого Telegram. */
export async function botUsername(): Promise<string | null> {
  if (process.env.TELEGRAM_BOT_USERNAME) return process.env.TELEGRAM_BOT_USERNAME.replace(/^@/, "");
  if (botName) return botName;
  const me = await api<{ username: string }>("getMe", {});
  botName = me?.username ?? null;
  return botName;
}

export async function setWebhook(url: string): Promise<boolean> {
  return (await api("setWebhook", { url, secret_token: webhookSecret(), allowed_updates: ["message"] })) !== null;
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export function appUrl(): string {
  const u = process.env.APP_URL || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "");
  return u.replace(/\/$/, "");
}

const HEAD: Record<NotifyEvent, Record<Lang, string>> = {
  REPORTED: { ru: "🔔 Новое сообщение о нарушении, нужно рассмотреть", kk: "🔔 Бұзушылық туралы жаңа хабарлама, қарау керек" },
  ISSUED: { ru: "⚠️ Вам выдано предписание. Ознакомьтесь и подпишите", kk: "⚠️ Сізге нұсқама берілді. Танысып, қол қойыңыз" },
  REJECTED: { ru: "↩️ Ваше сообщение о нарушении отклонено", kk: "↩️ Бұзушылық туралы хабарламаңыз қабылданбады" },
  FIX_SUBMITTED: { ru: "📋 Отчёт об устранении, нужно проверить", kk: "📋 Жою туралы есеп, тексеру керек" },
  RETURNED: { ru: "🔁 Предписание возвращено на доработку", kk: "🔁 Нұсқама пысықтауға қайтарылды" },
  ACCEPTED: { ru: "✅ Предписание закрыто", kk: "✅ Нұсқама жабылды" },
};

function itemLines(it: Item, lang: Lang): string[] {
  const cat = lang === "kk" && it.categoryKk ? it.categoryKk : it.categoryRu;
  const L = lang === "kk"
    ? { org: "Ұйым", place: "Орны", due: "Мерзімі", now: "дереу" }
    : { org: "Организация", place: "Место", due: "Срок", now: "немедленно" };
  const lines = [
    `<b>${esc(it.number ?? `№ ${it.id}`)}</b> · ${esc(cat)}`,
    esc(it.description.length > 300 ? it.description.slice(0, 300) + "…" : it.description),
    `${L.org}: ${esc(it.targetOrgName)}`,
    `${L.place}: ${esc(it.place)}`,
  ];
  if (it.due) lines.push(`${L.due}: ${it.immediate ? L.now : fmtDate(it.due)}`);
  const base = appUrl();
  if (base) lines.push(`${base}/items/${it.id}`);
  return lines;
}

/** Разослать уведомление о шаге по записи всем, кого он касается. Ошибки только пишутся в журнал. */
export async function notifyItem(itemId: number, event: NotifyEvent, actorId: number, comment = ""): Promise<void> {
  if (!telegramEnabled()) return;
  const it = await itemForNotify(itemId);
  if (!it) return;
  const users = (await telegramUsers()).filter((u) => shouldNotify(u, it, event, actorId));
  await Promise.all(
    users.map((u) => {
      const lines = [HEAD[event][u.lang], "", ...itemLines(it, u.lang)];
      if (comment) lines.splice(2, 0, `<i>${esc(comment.slice(0, 500))}</i>`, "");
      return sendMessage(u.chatId, lines.join("\n"));
    })
  );
}

export async function escalateAfterDays(): Promise<number> {
  const n = Number(await getSetting("overdue_escalate_days", "3"));
  return n >= 1 && n <= 60 ? n : 3;
}

const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);

/**
 * Ежедневная сводка просроченных предписаний: каждому получателю одно сообщение со списком.
 * Повторный запуск в тот же день ничего не шлёт.
 */
export async function remindOverdue(force = false): Promise<{ sent: number; items: number }> {
  const today = todayKz();
  if (!telegramEnabled()) return { sent: 0, items: 0 };
  if (!force && (await getSetting("overdue_reminded_on", "")) === today) return { sent: 0, items: 0 };
  await setSetting("overdue_reminded_on", today);
  const items = await overdueItems();
  if (items.length === 0) return { sent: 0, items: 0 };
  const escalate = await escalateAfterDays();
  const users = await telegramUsers();
  let sent = 0;
  for (const u of users) {
    const mine = items.filter((it) => shouldRemindOverdue(u, it, daysBetween(it.due!, today), escalate));
    if (mine.length === 0) continue;
    if (await sendMessage(u.chatId, overdueText(u, mine, today))) sent++;
  }
  return { sent, items: items.length };
}

function overdueText(u: TgUser, list: Item[], today: string): string {
  const head = u.lang === "kk" ? `⏰ Мерзімі өткен нұсқамалар: ${list.length}` : `⏰ Просроченные предписания: ${list.length}`;
  const base = appUrl();
  const rows = list.slice(0, 20).map((it) => {
    const d = daysBetween(it.due!, today);
    const late = u.lang === "kk" ? `${d} күн кешігу` : `просрочено на ${d} дн.`;
    const link = base ? ` ${base}/items/${it.id}` : "";
    return `• <b>${esc(it.number ?? `№ ${it.id}`)}</b> · ${esc(it.targetOrgName)} · ${late}${link}`;
  });
  if (list.length > 20) rows.push(u.lang === "kk" ? `…және тағы ${list.length - 20}` : `…и ещё ${list.length - 20}`);
  return [head, "", ...rows].join("\n");
}
