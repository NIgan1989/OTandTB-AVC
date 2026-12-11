import { q } from "@/lib/db";

export const dynamic = "force-dynamic";

// Временная проверка скорости: регион функции, регион базы, время запуска и запросов.
export async function GET() {
  const t0 = Date.now();
  await q("SELECT 1");
  const init = Date.now() - t0;
  const rtt: number[] = [];
  for (let i = 0; i < 5; i++) {
    const s = Date.now();
    await q("SELECT 1");
    rtt.push(Date.now() - s);
  }
  const url = process.env.DATABASE_URL || process.env.POSTGRES_URL || "";
  let dbHost = "";
  try {
    dbHost = new URL(url).hostname.replace(/^[^.]+\./, "*.");
  } catch {}
  return Response.json({ fnRegion: process.env.VERCEL_REGION, dbHost, initMs: init, rttMs: rtt });
}
