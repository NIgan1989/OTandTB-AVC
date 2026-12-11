import { getUser } from "@/lib/auth";
import { getBriefing, getItem, getPermit } from "@/lib/data";
import { q } from "@/lib/db";
import { readUpload } from "@/lib/storage";

// Файлы отдаются только тем, кто вправе видеть саму запись: фото по нарушению, видео по инструктажу, схема к наряду-допуску.
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const u = await getUser();
  if (!u) return new Response(null, { status: 401 });
  const { id } = await params;
  let mime: string | null = null;
  const [photo] = await q<{ item_id: number; mime: string }>("SELECT item_id, mime FROM photo WHERE id = ?", [id]);
  if (photo) {
    if (await getItem(u, photo.item_id)) mime = photo.mime;
  } else {
    const [video] = await q<{ id: number; video_mime: string }>("SELECT id, video_mime FROM briefing WHERE video_id = ?", [id]);
    if (video && (await getBriefing(u, video.id))) mime = video.video_mime;
    else {
      const [scheme] = await q<{ id: number; scheme_mime: string }>("SELECT id, scheme_mime FROM permit WHERE scheme_id = ?", [id]);
      if (scheme && (await getPermit(u, scheme.id))) mime = scheme.scheme_mime;
    }
  }
  if (!mime) return new Response(null, { status: 404 });
  const data = await readUpload(id);
  if (!data) return new Response(null, { status: 404 });
  const headers: Record<string, string> = {
    "Content-Type": mime,
    "Cache-Control": "private, max-age=3600",
    "X-Content-Type-Options": "nosniff",
    "Accept-Ranges": "bytes",
  };
  // Видеоплееры, особенно на iPhone, запрашивают файл частями.
  const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get("range") ?? "");
  if (range && (range[1] || range[2])) {
    const size = data.length;
    const start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
    const end = range[1] && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
    if (start > end || start >= size) {
      return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } });
    }
    return new Response(new Uint8Array(data.subarray(start, end + 1)), {
      status: 206,
      headers: { ...headers, "Content-Range": `bytes ${start}-${end}/${size}` },
    });
  }
  return new Response(new Uint8Array(data), { headers });
}
