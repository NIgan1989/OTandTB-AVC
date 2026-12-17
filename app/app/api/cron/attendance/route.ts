import crypto from "node:crypto";
import { remindAttendance } from "@/lib/attendanceRemind";

// Утреннее напоминание отметить выход на работу. Вызывается планировщиком (vercel.json или cron на сервере)
// с заголовком Authorization: Bearer <CRON_SECRET>.

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET ?? "";
  const got = req.headers.get("authorization") ?? "";
  const want = `Bearer ${secret}`;
  if (!secret || got.length !== want.length || !crypto.timingSafeEqual(Buffer.from(got), Buffer.from(want))) {
    return new Response("forbidden", { status: 403 });
  }
  const force = new URL(req.url).searchParams.get("force") === "1";
  return Response.json(await remindAttendance(force));
}
