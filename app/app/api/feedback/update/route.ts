import { revalidatePath } from "next/cache";
import { botAllowed, denied } from "@/lib/botauth";
import { nowKz, q } from "@/lib/db";
import { FEEDBACK_STATUSES, type FeedbackStatus } from "@/lib/rules";

// Бот отмечает ход работы по замечанию: ?id=&status=NEW|IN_WORK|DONE|DECLINED&reply=текст&pr=ссылка
export async function GET(req: Request) {
  if (!botAllowed(req)) return denied(req);
  const sp = new URL(req.url).searchParams;
  const id = Number(sp.get("id"));
  const status = sp.get("status") as FeedbackStatus | null;
  if (!Number.isInteger(id) || (status && !FEEDBACK_STATUSES.includes(status))) {
    return Response.json({ ok: false, error: "bad id or status" }, { status: 400 });
  }
  const reply = sp.get("reply");
  const pr = sp.get("pr");
  if (pr && !/^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/pull\/\d+$/.test(pr)) {
    return Response.json({ ok: false, error: "pr must be a GitHub pull request URL" }, { status: 400 });
  }
  const rows = await q(
    `UPDATE feedback SET status = COALESCE(?, status), reply = COALESCE(?, reply), pr_url = COALESCE(?, pr_url), updated_at = ?
     WHERE id = ? RETURNING id, status`,
    [status, reply === null ? null : reply.slice(0, 4000), pr, nowKz(), id]
  );
  if (!rows.length) return Response.json({ ok: false, error: "not found" }, { status: 404 });
  revalidatePath("/feedback");
  return Response.json({ ok: true, ...rows[0] }, { headers: { "Cache-Control": "no-store" } });
}
