import { botAllowed, denied } from "@/lib/botauth";
import { listFeedback } from "@/lib/data";
import { FEEDBACK_STATUSES, type FeedbackStatus } from "@/lib/rules";

// Замечания для бота-разработчика. По умолчанию только новые и взятые в работу.
// ?status=ALL отдаёт все. Скриншоты: /api/feedback/shot/<id>?token=... (base64).
export async function GET(req: Request) {
  if (!botAllowed(req)) return denied(req);
  const want = new URL(req.url).searchParams.get("status") ?? "";
  const statuses: FeedbackStatus[] | undefined =
    want === "ALL" ? undefined : FEEDBACK_STATUSES.includes(want as FeedbackStatus) ? [want as FeedbackStatus] : ["NEW", "IN_WORK"];
  const list = await listFeedback(statuses);
  return Response.json(
    list.map((f) => ({
      id: f.id,
      status: f.status,
      author: f.authorName,
      role: f.authorRole,
      org: f.orgName,
      page: f.page,
      description: f.description,
      reply: f.reply,
      prUrl: f.prUrl,
      createdAt: f.createdAt,
      shots: f.files.map((x) => `/api/feedback/shot/${x.id}`),
    })),
    { headers: { "Cache-Control": "no-store" } }
  );
}
