import { getUser } from "@/lib/auth";
import { getBriefing, getItem } from "@/lib/data";
import { q } from "@/lib/db";
import { readUpload } from "@/lib/storage";

// Файлы отдаются только тем, кто вправе видеть саму запись: фото по нарушению, видео по инструктажу.
// Документы базы инструкций видят все вошедшие пользователи.
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const u = await getUser();
  if (!u) return new Response(null, { status: 401 });
  const { id } = await params;
  let mime: string | null = null;
  let fileName: string | null = null;
  const [photo] = await q<{ item_id: number; mime: string }>("SELECT item_id, mime FROM photo WHERE id = ?", [id]);
  if (photo) {
    if (await getItem(u, photo.item_id)) mime = photo.mime;
  } else {
    const [video] = await q<{ id: number; video_mime: string }>("SELECT id, video_mime FROM briefing WHERE video_id = ?", [id]);
    if (video) {
      if (await getBriefing(u, video.id)) mime = video.video_mime;
    } else {
      // Документ базы инструкций или его прежняя редакция: база открыта всем пользователям платформы.
      const [doc] = await q<{ file_mime: string; file_name: string }>(
        `SELECT file_mime, file_name FROM doc WHERE file_id = ?
         UNION ALL SELECT file_mime, file_name FROM doc_version WHERE file_id = ?`,
        [id, id]
      );
      if (doc) {
        mime = doc.file_mime;
        fileName = doc.file_name;
      }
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
  if (fileName) {
    // PDF и картинки открываются в браузере, Word и Excel скачиваются с исходным именем.
    const inline = mime === "application/pdf" || mime.startsWith("image/");
    headers["Content-Disposition"] = `${inline ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(fileName)}`;
  }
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
