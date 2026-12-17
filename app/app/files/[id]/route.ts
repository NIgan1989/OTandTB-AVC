import { getUser } from "@/lib/auth";
import { getBriefing, getItem, getPermit, getWorker } from "@/lib/data";
import { q } from "@/lib/db";
import { readUpload } from "@/lib/storage";
import { canSeeAllFeedback, canUseFeedback } from "@/lib/rules";

// Файлы отдаются только тем, кто вправе видеть саму запись: фото по нарушению, видео по инструктажу, схема к наряду-допуску.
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
    if (video && (await getBriefing(u, video.id))) mime = video.video_mime;
    else if (!video) {
      // Скан удостоверения видят те, кто вправе вести карточку сотрудника.
      const [doc] = await q<{ worker_id: number; file_mime: string }>("SELECT worker_id, file_mime FROM worker_cert WHERE file_id = ?", [id]);
      if (doc && (await getWorker(u, doc.worker_id, true))) mime = doc.file_mime;
      if (!doc) {
        const [card] = await q<{ worker_id: number; scan_mime: string }>("SELECT worker_id, scan_mime FROM korgau WHERE scan_id = ?", [id]);
        if (card && (await getWorker(u, card.worker_id, true))) mime = card.scan_mime;
        if (!card) {
          // Документ базы инструкций или его прежняя редакция: база открыта всем пользователям платформы.
          const [kb] = await q<{ file_mime: string; file_name: string }>(
            `SELECT file_mime, file_name FROM doc WHERE file_id = ?
             UNION ALL SELECT file_mime, file_name FROM doc_version WHERE file_id = ?`,
            [id, id]
          );
          if (kb) {
            mime = kb.file_mime;
            fileName = kb.file_name;
          } else {
            const [scheme] = await q<{ id: number; scheme_mime: string }>("SELECT id, scheme_mime FROM permit WHERE scheme_id = ?", [id]);
            if (scheme && (await getPermit(u, scheme.id))) mime = scheme.scheme_mime;
            if (!scheme) {
              // Матрица изоляции и скан наряда видны тем, кто видит сам наряд.
              const [pf] = await q<{ permit_id: number; mime: string }>("SELECT permit_id, mime FROM permit_file WHERE id = ?", [id]);
              if (pf && (await getPermit(u, pf.permit_id))) mime = pf.mime;
            }
          }
        }
      }
    }
  }
  if (!mime && canUseFeedback(u)) {
    // Скриншот к замечанию видит его автор и владелец платформы.
    const [shot] = await q<{ mime: string; user_id: number }>(
      "SELECT ff.mime, f.user_id FROM feedback_file ff JOIN feedback f ON f.id = ff.feedback_id WHERE ff.id = ?",
      [id]
    );
    if (shot && (shot.user_id === u.id || canSeeAllFeedback(u))) mime = shot.mime;
  }
  if (!mime) {
    // Фото к новости или оповещению видят все участники, пока публикация не снята.
    const [nf] = await q<{ mime: string }>(
      "SELECT f.mime FROM news_file f JOIN news n ON n.id = f.news_id WHERE f.id = ? AND n.archived = 0",
      [id]
    );
    if (nf) mime = nf.mime;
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
