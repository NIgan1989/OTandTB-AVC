import crypto from "node:crypto";

/**
 * Доступ бота-разработчика к замечаниям. Ключ приходит заголовком x-feedback-token (его подставляет
 * облачное окружение бота, сам бот ключа не видит), заголовком Authorization: Bearer или, для ручной
 * проверки, параметром ?token=. Пробелы по краям и префикс «Bearer » отбрасываются: их легко
 * случайно оставить при вставке ключа в настройки. Без FEEDBACK_TOKEN закрытый доступ выключен.
 */
export type BotCheck = "ok" | "server-key-missing" | "no-key" | "wrong-key";

const clean = (v: string | null | undefined) => (v ?? "").trim().replace(/^bearer\s+/i, "").trim();

export function botCheck(req: Request): BotCheck {
  const want = clean(process.env.FEEDBACK_TOKEN);
  if (want.length < 24) return "server-key-missing";
  const got =
    clean(req.headers.get("x-feedback-token")) ||
    clean(req.headers.get("authorization")) ||
    clean(new URL(req.url).searchParams.get("token"));
  if (!got) return "no-key";
  const a = Buffer.from(got);
  const b = Buffer.from(want);
  return a.length === b.length && crypto.timingSafeEqual(a, b) ? "ok" : "wrong-key";
}

export const botAllowed = (req: Request) => botCheck(req) === "ok";

/** Отказ с причиной: сам ключ в ответ не попадает, только что именно не так. */
export const denied = (req: Request) => new Response(`forbidden: ${botCheck(req)}`, { status: 403 });
