import { getUser } from "@/lib/auth";
import { listItems } from "@/lib/data";
import { todayKz } from "@/lib/db";
import { fmtDate, t, tk } from "@/lib/i18n";
import { canExport } from "@/lib/rules";

// Выгрузка для отчётов. Файл скачивает сотрудник группы; внешнего доступа к платформе нет.
export async function GET() {
  const u = await getUser();
  if (!u) return new Response(null, { status: 401 });
  if (!canExport(u)) return new Response(null, { status: 403 });
  const L = u.lang;
  // Значения, которые Excel может принять за формулу, обезвреживаются апострофом.
  const cell = (v: unknown) => {
    let s = String(v ?? "");
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    return `"${s.replace(/"/g, '""')}"`;
  };
  const head = ["number", "status", "company", "org", "category", "place", "description", "basis", "measures", "due", "overdue", "stopWork", "reporter", "created", "issuedBy", "closed"] as const;
  const title: Record<(typeof head)[number], string> = {
    number: t(L, "number"), status: t(L, "status"), company: t(L, "company"), org: t(L, "whoViolated"),
    category: t(L, "category"), place: t(L, "place"), description: t(L, "description"), basis: t(L, "basis"),
    measures: t(L, "measures"), due: t(L, "due"), overdue: t(L, "overdue"), stopWork: t(L, "stopWork"),
    reporter: t(L, "reporter"), created: t(L, "created"), issuedBy: t(L, "issuedBy"), closed: t(L, "closed"),
  };
  const lines = [head.map((h) => cell(title[h])).join(";")];
  for (const i of await listItems(u)) {
    lines.push(
      [
        i.number ?? `№ ${i.id}`, tk(L, "st", i.status), i.companyName, i.targetOrgName,
        L === "kk" && i.categoryKk ? i.categoryKk : i.categoryRu, i.place, i.description, i.basis, i.measures,
        i.immediate ? t(L, "immediately") : fmtDate(i.due), i.overdue ? t(L, "yes") : t(L, "no"),
        i.stopWork ? t(L, "yes") : t(L, "no"), i.reporterName, fmtDate(i.createdAt), i.issuedByName ?? "", fmtDate(i.closedAt),
      ].map(cell).join(";")
    );
  }
  return new Response("﻿" + lines.join("\r\n"), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="tb-${todayKz()}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
