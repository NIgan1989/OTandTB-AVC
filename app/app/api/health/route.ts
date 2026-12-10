import { q } from "@/lib/db";

export const dynamic = "force-dynamic";

// Проверка, что приложение запущено и база отвечает. Данных не раскрывает.
export async function GET() {
  try {
    await q("SELECT 1 AS ok FROM org LIMIT 1");
    return Response.json({ ok: true });
  } catch (e) {
    console.error("[health]", e);
    return Response.json({ ok: false }, { status: 503 });
  }
}
