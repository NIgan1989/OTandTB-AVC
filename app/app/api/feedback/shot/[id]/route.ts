import { botAllowed, denied } from "@/lib/botauth";
import { q } from "@/lib/db";
import { readUpload } from "@/lib/storage";

// Скриншот к замечанию для бота: текстом в base64 (первая строка — тип файла), чтобы его можно было
// получить инструментом, который читает только текст.
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!botAllowed(req)) return denied(req);
  const { id } = await params;
  const [row] = await q<{ mime: string }>("SELECT mime FROM feedback_file WHERE id = ?", [id]);
  const data = row ? await readUpload(id) : null;
  if (!row || !data) return new Response("not found", { status: 404 });
  return new Response(`${row.mime}\n${data.toString("base64")}`, {
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
  });
}
