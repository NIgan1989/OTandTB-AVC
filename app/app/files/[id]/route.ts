import { getUser } from "@/lib/auth";
import { getBriefing, getItem, getWorker } from "@/lib/data";
import { q } from "@/lib/db";
import { readUpload } from "@/lib/storage";
import { canUseFeedback } from "@/lib/rules";

// Файлы отдаются только тем, кто вправе видеть саму запись: фото по нарушению, видео по инструктажу.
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
    else if (!video) {
      // Скан удостоверения видят те, кто вправе вести карточку сотрудника.
      const [doc] = await q<{ worker_id: number; file_mime: string }>("SELECT worker_id, file_mime FROM worker_cert WHERE file_id = ?", [id]);
      if (doc && (await getWorker(u, doc.worker_id))) mime = doc.file_mime;
      if (!doc) {
        const [card] = await q<{ worker_id: number; scan_mime: string }>("SELECT worker_id, scan_mime FROM korgau WHERE scan_id = ?", [id]);
        if (card && (await getWorker(u, card.worker_id))) mime = card.scan_mime;
      }
    }
  }
  if (!mime && canUseFeedback(u)) {
    // Скриншоты к замечаниям по проекту видят все, кто работает с замечаниями.
    const [shot] = await q<{ mime: string }>("SELECT mime FROM feedback_file WHERE id = ?", [id]);
    if (shot) mime = shot.mime;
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
