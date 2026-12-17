import crypto from "node:crypto";
import { getSetting, setSetting, todayKz } from "./db";
import { itemForNotify, overdueItems, telegramUsers, type Hotwork, type Item, type TgUser } from "./data";
import { allowedBy, listRules } from "./access";
import { pushToUser, type PushMessage } from "./push";
import { fmtDate, type Lang } from "./i18n";
import { shouldNotify, shouldRemindOverdue, type NotifyEvent } from "./rules";

// Уведомления через бота Telegram и пуш-уведомления. Без TELEGRAM_BOT_TOKEN Telegram молча отключён, пуши работают всегда.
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

/** Отправить пользователю сообщение всеми способами, которые он включил: в Telegram и пушем на устройства. */
export async function deliver(u: TgUser, html: string | string[], push: PushMessage): Promise<boolean> {
  let tg = false;
  if (u.chatId && telegramEnabled()) {
    tg = true;
    for (const part of Array.isArray(html) ? html : [html]) tg = (await sendMessage(u.chatId, part)) && tg;
  }
  const pushed = u.push ? (await pushToUser(u.id, push)) > 0 : false;
  return tg || pushed;
}

/** Короткий текст уведомления по записи для пуша: номер, категория, организация и срок. */
function itemPush(it: Item, lang: Lang, head: string, comment: string): PushMessage {
  const cat = lang === "kk" && it.categoryKk ? it.categoryKk : it.categoryRu;
  const due = it.due ? ` · ${lang === "kk" ? "мерзімі" : "срок"} ${it.immediate ? (lang === "kk" ? "дереу" : "немедленно") : fmtDate(it.due)}` : "";
  const text = comment || it.description;
  return {
    title: head.replace(/^\S+\s/u, ""),
    body: `${it.number ?? `№ ${it.id}`} · ${cat} · ${it.targetOrgName}${due}\n${text.length > 140 ? text.slice(0, 140) + "…" : text}`,
    url: `/items/${it.id}`,
    tag: `item-${it.id}`,
  };
}

/** Разослать уведомление о шаге по записи всем, кого он касается. Ошибки только пишутся в журнал. */
export async function notifyItem(itemId: number, event: NotifyEvent, actorId: number, comment = ""): Promise<void> {
  const it = await itemForNotify(itemId);
  if (!it) return;
  const users = (await telegramUsers()).filter((u) => shouldNotify(u, it, event, actorId));
  await Promise.all(
    users.map((u) => {
      const lines = [HEAD[event][u.lang], "", ...itemLines(it, u.lang)];
      if (comment) lines.splice(2, 0, `<i>${esc(comment.slice(0, 500))}</i>`, "");
      return deliver(u, lines.join("\n"), itemPush(it, u.lang, HEAD[event][u.lang], comment));
    })
  );
}

export async function escalateAfterDays(): Promise<number> {
  const n = Number(await getSetting("overdue_escalate_days", "3"));
  return n >= 1 && n <= 60 ? n : 3;
}

const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);

/**
 * Ежедневная сводка просроченных предписаний: каждому получателю одно сообщение со списком
 * (или несколько, если список не помещается в лимит Telegram). Кому сводка уже дошла сегодня,
 * повторно не шлётся; кому не дошла, получит её при следующем запуске.
 */
export async function remindOverdue(force = false): Promise<{ sent: number; failed: number; items: number }> {
  const today = todayKz();
  const saved = JSON.parse(await getSetting("overdue_reminded", "{}")) as { date?: string; users?: number[] };
  const done = new Set(!force && saved.date === today ? saved.users ?? [] : []);
  const items = await overdueItems();
  if (items.length === 0) return { sent: 0, failed: 0, items: 0 };
  const escalate = await escalateAfterDays();
  const users = await telegramUsers();
  let sent = 0;
  let failed = 0;
  for (const u of users) {
    if (done.has(u.id)) continue;
    const mine = items.filter((it) => shouldRemindOverdue(u, it, daysBetween(it.due!, today), escalate));
    if (mine.length === 0) continue;
    const kk = u.lang === "kk";
    const ok = await deliver(u, overdueMessages(u, mine, today), {
      title: kk ? `Мерзімі өткен нұсқамалар: ${mine.length}` : `Просроченные предписания: ${mine.length}`,
      body: mine.slice(0, 3).map((it) => `${it.number ?? `№ ${it.id}`} · ${it.targetOrgName}`).join("\n") + (mine.length > 3 ? "\n…" : ""),
      url: "/?tab=overdue",
      tag: "overdue",
    });
    if (ok) {
      sent++;
      done.add(u.id);
    } else failed++;
  }
  await setSetting("overdue_reminded", JSON.stringify({ date: today, users: [...done] }));
  return { sent, failed, items: items.length };
}

/** Telegram принимает до 4096 знаков в сообщении; длинный список делится на части с запасом. */
const LIMIT = 3800;

export function overdueMessages(u: { lang: Lang }, list: Item[], today: string): string[] {
  const head = u.lang === "kk" ? `⏰ Мерзімі өткен нұсқамалар: ${list.length}` : `⏰ Просроченные предписания: ${list.length}`;
  const base = appUrl();
  const rows = list.map((it) => {
    const d = daysBetween(it.due!, today);
    const late = u.lang === "kk" ? `${d} күн кешігу` : `просрочено на ${d} дн.`;
    const org = it.targetOrgName.length > 80 ? it.targetOrgName.slice(0, 80) + "…" : it.targetOrgName;
    const link = base ? `\n${base}/items/${it.id}` : "";
    return `• <b>${esc(it.number ?? `№ ${it.id}`)}</b> · ${esc(org)} · ${late}${link}`;
  });
  const out: string[] = [];
  let cur = head + "\n";
  for (const r of rows) {
    if (cur.length + r.length + 1 > LIMIT) {
      out.push(cur.trimEnd());
      cur = "";
    }
    cur += "\n" + r;
  }
  out.push(cur.trimEnd());
  return out;
}

const NEWS_HEAD: Record<"NEWS" | "ALERT", Record<Lang, string>> = {
  NEWS: { ru: "📰 Новость", kk: "📰 Жаңалық" },
  ALERT: { ru: "📣 Оповещение от инженера ТБ", kk: "📣 ҚТ инженерінің хабарландыруы" },
};

/** Рассылка публикации всем, кто подключил бота, кроме автора. */
export async function broadcastNews(n: { id: number; kind: "NEWS" | "ALERT"; title: string; body: string; authorId: number }): Promise<number> {
  const users = (await telegramUsers()).filter((u) => u.id !== n.authorId);
  const base = appUrl();
  const body = n.body.length > 900 ? n.body.slice(0, 900) + "…" : n.body;
  const sent = await Promise.all(
    users.map((u) => {
      const lines = [NEWS_HEAD[n.kind][u.lang], "", `<b>${esc(n.title)}</b>`];
      if (body) lines.push(esc(body));
      if (base) lines.push("", `${base}/news?id=${n.id}#n${n.id}`);
      return deliver(u, lines.join("\n"), {
        title: `${NEWS_HEAD[n.kind][u.lang].replace(/^\S+\s/u, "")}: ${n.title}`.slice(0, 120),
        body: body.slice(0, 200),
        url: `/news?id=${n.id}#n${n.id}`,
        tag: `news-${n.id}`,
      });
    })
  );
  return sent.filter(Boolean).length;
}

// ---------- Заявки на огневые и газоопасные работы → пожарная служба ----------

const HOT_HEAD = {
  NEW: { ru: "🔥 Новая заявка", kk: "🔥 Жаңа өтінім" },
  CANCEL: { ru: "✖️ Заявка отменена", kk: "✖️ Өтінім жойылды" },
} as const;
const HOT_KIND = { FIRE: { ru: "Огневые работы", kk: "Отты жұмыстар" }, GAS: { ru: "Газоопасные работы", kk: "Газ қаупі бар жұмыстар" } } as const;

/**
 * Пожарная служба получает каждую новую заявку (и её отмену) в Telegram и пушем: ей нужно выехать на место,
 * взять анализ воздуха и проверить готовность рабочего места. Кому ТБ закрыл раздел «Заявки», не пишем.
 */
export async function notifyHotwork(h: Hotwork, event: "NEW" | "CANCEL"): Promise<void> {
  // Пожарной службе — все заявки, газоспасательной — газоопасные.
  const fire = (await telegramUsers()).filter((u) => u.role === "FIRE" || (u.role === "GAS_RESCUE" && h.kind === "GAS"));
  if (!fire.length) return;
  const rules = await listRules();
  const base = appUrl();
  const path = `/hotworks?date=${h.workDate}`;
  await Promise.all(
    fire
      .filter((u) => allowedBy(rules, u, "hotworks"))
      .map((u) => {
        const L = u.lang;
        const when = `${fmtDate(h.workDate)}, ${h.timeFrom}`;
        const lines = [
          `<b>${HOT_HEAD[event][L]}</b>`, "",
          `${HOT_KIND[h.kind][L]} · ${when}`,
          `${L === "kk" ? "Орны" : "Место"}: ${esc(h.place)}`,
          `${L === "kk" ? "Ұйым" : "Организация"}: ${esc(h.orgName)}`,
          `${L === "kk" ? "Жауапты" : "Ответственный"}: ${esc(h.responsible)}`,
        ];
        if (base) lines.push(base + path);
        return deliver(u, lines.join("\n"), {
          title: `${HOT_HEAD[event][L].replace(/^\S+\s/u, "")} · ${HOT_KIND[h.kind][L]}`,
          body: `${when} · ${h.place}\n${h.orgName} · ${h.responsible}`,
          url: path,
          tag: `hotwork-${h.id}`,
        });
      })
  );
}
