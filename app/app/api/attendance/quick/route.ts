import { revalidatePath } from "next/cache";
import { getUser } from "@/lib/auth";
import { repeatLastMarking } from "@/lib/attendance";
import { getOrg } from "@/lib/data";
import { todayKz } from "@/lib/db";
import { t } from "@/lib/i18n";
import { canMarkAttendance } from "@/lib/rules";

// Кнопка «Как в прошлый раз» прямо в пуш-уведомлении: сервис-воркер отправляет запрос с куки сессии.
// Принимается только JSON с того же сайта, поэтому чужая страница не может отметить выход за пользователя.

export async function POST(req: Request) {
  const origin = req.headers.get("origin");
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  if (origin && host && new URL(origin).host !== host) return new Response("forbidden", { status: 403 });
  if (!(req.headers.get("content-type") ?? "").startsWith("application/json")) return new Response("bad request", { status: 400 });
  const u = await getUser();
  if (!u) return Response.json({ ok: false }, { status: 401 });
  const body = (await req.json().catch(() => ({}))) as { org?: unknown };
  const org = await getOrg(Number(body.org));
  if (!org || !canMarkAttendance(u, org)) return Response.json({ ok: false }, { status: 403 });
  const r = await repeatLastMarking(u.id, org.id, todayKz());
  if (r === "none") return Response.json({ ok: false, title: t(u.lang, "calNothingToRepeat") });
  // День уже отметили: прежнюю отметку не трогаем, открываем календарь.
  if (r === "done") return Response.json({ ok: false, title: t(u.lang, "calAlreadyMarked") });
  revalidatePath("/", "layout");
  return Response.json({ ok: true, title: t(u.lang, "calSaved").replace("{n}", String(r.n)), body: org.name });
}
