// Хранилище файлов. По умолчанию это папка на сервере приложения; позже сюда же
// подключается ночная копия в Nextcloud. В облаке без постоянного диска (STORAGE=db)
// файлы лежат в базе данных. Остальной код от способа хранения не зависит.
import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { DATA_DIR, q } from "./db";

const ALLOWED = new Set(["image/jpeg", "image/png", "image/webp"]);
const MAX_BYTES = 12 * 1024 * 1024;
const IN_DB = process.env.STORAGE === "db" || (!!process.env.VERCEL && process.env.STORAGE !== "disk");

const fileFor = (id: string) => path.join(DATA_DIR, "uploads", id);

export function isAcceptableImage(f: File): boolean {
  return f.size > 0 && f.size <= MAX_BYTES && ALLOWED.has(f.type);
}

/** Скан удостоверения: фото или PDF. */
export function isAcceptableDoc(f: File): boolean {
  return f.size > 0 && f.size <= MAX_BYTES && (ALLOWED.has(f.type) || f.type === "application/pdf");
}

const VIDEO = new Set(["video/mp4", "video/webm", "video/quicktime"]);
export const MAX_VIDEO_BYTES = 20 * 1024 * 1024;

export function isAcceptableVideo(f: File): boolean {
  return f.size > 0 && f.size <= MAX_VIDEO_BYTES && VIDEO.has(f.type);
}

const SCHEME = new Set(["image/jpeg", "image/png", "image/webp", "application/pdf"]);

/** Схема к наряду-допуску: фото, скан или PDF. */
export function isAcceptableScheme(f: File): boolean {
  return f.size > 0 && f.size <= MAX_BYTES && SCHEME.has(f.type);
}

export async function saveUpload(f: File): Promise<{ id: string; mime: string }> {
  const id = crypto.randomUUID();
  const data = Buffer.from(await f.arrayBuffer());
  if (IN_DB) {
    await q("INSERT INTO upload (id, data) VALUES (?, ?)", [id, data]);
  } else {
    await fs.mkdir(path.dirname(fileFor(id)), { recursive: true });
    await fs.writeFile(fileFor(id), data);
  }
  return { id, mime: f.type };
}

export async function readUpload(id: string): Promise<Buffer | null> {
  if (!/^[0-9a-f-]{36}$/.test(id)) return null;
  try {
    if (IN_DB) {
      const r = await q<{ data: Uint8Array }>("SELECT data FROM upload WHERE id = ?", [id]);
      return r[0] ? Buffer.from(r[0].data) : null;
    }
    return await fs.readFile(fileFor(id));
  } catch {
    return null;
  }
}

// Документы базы инструкций: PDF, Word, Excel, картинки (сканы).
export const DOC_MIME: Record<string, string> = {
  pdf: "application/pdf",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
};
export const MAX_DOC_BYTES = 20 * 1024 * 1024;

/** Тип файла определяется по расширению: телефоны и Windows часто присылают пустой или общий тип. */
export function docMime(f: File): string | null {
  if (f.size <= 0 || f.size > MAX_DOC_BYTES) return null;
  const ext = f.name.split(".").pop()?.toLowerCase() ?? "";
  return DOC_MIME[ext] ?? null;
}

export async function saveDocFile(f: File, mime: string): Promise<{ id: string; mime: string; name: string; size: number }> {
  const saved = await saveUpload(f);
  return { id: saved.id, mime, name: f.name.slice(0, 200), size: f.size };
}
