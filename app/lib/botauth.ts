import crypto from "node:crypto";

/**
 * Доступ бота-разработчика к замечаниям. Ключ приходит заголовком x-feedback-token (его подставляет
 * облачное окружение бота, сам бот ключа не видит) или, для ручной проверки, параметром ?token=.
 * Без FEEDBACK_TOKEN закрытый доступ выключен.
 */
export function botAllowed(req: Request): boolean {
  const want = process.env.FEEDBACK_TOKEN ?? "";
  const got = req.headers.get("x-feedback-token") ?? new URL(req.url).searchParams.get("token") ?? "";
  return want.length >= 24 && got.length === want.length && crypto.timingSafeEqual(Buffer.from(got), Buffer.from(want));
}

export const denied = () => new Response("forbidden", { status: 403 });
