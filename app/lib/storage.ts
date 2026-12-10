// Хранилище файлов. Сейчас это папка на сервере приложения; позже сюда же
// подключается ночная копия в Nextcloud, остальной код менять не придётся.
import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { DATA_DIR } from "./db";

const ALLOWED = new Set(["image/jpeg", "image/png", "image/webp"]);
const MAX_BYTES = 12 * 1024 * 1024;

const fileFor = (id: string) => path.join(DATA_DIR, "uploads", id);

export function isAcceptableImage(f: File): boolean {
  return f.size > 0 && f.size <= MAX_BYTES && ALLOWED.has(f.type);
}

export async function saveUpload(f: File): Promise<{ id: string; mime: string }> {
  const id = crypto.randomUUID();
  await fs.mkdir(path.dirname(fileFor(id)), { recursive: true });
  await fs.writeFile(fileFor(id), Buffer.from(await f.arrayBuffer()));
  return { id, mime: f.type };
}

export async function readUpload(id: string): Promise<Buffer | null> {
  if (!/^[0-9a-f-]{36}$/.test(id)) return null;
  try {
    return await fs.readFile(fileFor(id));
  } catch {
    return null;
  }
}
