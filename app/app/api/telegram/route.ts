import crypto from "node:crypto";
import { q } from "@/lib/db";
import { sendMessage, telegramEnabled, webhookSecret } from "@/lib/telegram";

// Вебхук бота. Telegram присылает сюда сообщения пользователей; нужен только /start <код> для привязки чата.

function sameSecret(a: string, b: string): boolean {
  return a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
}

export async function POST(req: Request) {
  if (!telegramEnabled()) return new Response("off", { status: 404 });
  if (!sameSecret(req.headers.get("x-telegram-bot-api-secret-token") ?? "", webhookSecret())) {
    return new Response("forbidden", { status: 403 });
  }
  const update = (await req.json().catch(() => null)) as {
    message?: { chat?: { id?: number; type?: string }; text?: string };
  } | null;
  const chat = update?.message?.chat;
  const text = update?.message?.text?.trim() ?? "";
  if (!chat?.id || chat.type !== "private") return Response.json({ ok: true });
  const chatId = String(chat.id);

  const code = /^\/start\s+([a-f0-9]{24})$/.exec(text)?.[1];
  if (code) {
    const [u] = await q<{ id: number; name: string; lang: string }>(
      "UPDATE users SET tg_chat_id = ?, tg_link_code = NULL WHERE tg_link_code = ? AND active = 1 RETURNING id, name, lang",
      [chatId, code]
    );
    if (u) {
      // Один чат может быть привязан только к одной учётной записи.
      await q("UPDATE users SET tg_chat_id = NULL WHERE tg_chat_id = ? AND id <> ?", [chatId, u.id]);
      await sendMessage(
        chatId,
        u.lang === "kk"
          ? `✅ Қосылды: <b>${u.name}</b>. Нұсқамалар мен мерзімі өткен жазбалар туралы хабарламалар осында келеді.`
          : `✅ Подключено: <b>${u.name}</b>. Сюда будут приходить уведомления о предписаниях и просрочках.`
      );
      return Response.json({ ok: true });
    }
  }
  await sendMessage(
    chatId,
    "Чтобы получать уведомления, откройте сайт, зайдите в «Профиль» и нажмите «Подключить Telegram».\n" +
      "Хабарламалар алу үшін сайттағы «Профиль» бөлімінде «Telegram қосу» түймесін басыңыз."
  );
  return Response.json({ ok: true });
}
