import { getUser } from "@/lib/auth";
import { getItem } from "@/lib/data";
import { getDb } from "@/lib/db";
import { readUpload } from "@/lib/storage";

// Фото отдаются только тем, кто вправе видеть саму запись.
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const u = await getUser();
  if (!u) return new Response(null, { status: 401 });
  const { id } = await params;
  const photo = getDb().prepare("SELECT item_id, mime FROM photo WHERE id = ?").get(id) as
    | { item_id: number; mime: string }
    | undefined;
  if (!photo || !getItem(u, photo.item_id)) return new Response(null, { status: 404 });
  const data = await readUpload(id);
  if (!data) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(data), {
    headers: {
      "Content-Type": photo.mime,
      "Cache-Control": "private, max-age=3600",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
