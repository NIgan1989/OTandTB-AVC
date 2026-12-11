import crypto from "node:crypto";

/**
 * Доступ разработчика-бота к замечаниям. Ключ передаётся параметром ?token=, потому что бот открывает
 * адреса простым запросом без заголовков. Без FEEDBACK_TOKEN закрытый доступ выключен.
 */
export function botAllowed(req: Request): boolean {
  const want = process.env.FEEDBACK_TOKEN ?? "";
  const got = new URL(req.url).searchParams.get("token") ?? "";
  return want.length >= 24 && got.length === want.length && crypto.timingSafeEqual(Buffer.from(got), Buffer.from(want));
}

export const denied = () => new Response("forbidden", { status: 403 });
