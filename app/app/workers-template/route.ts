import { getUser } from "@/lib/auth";
import { listCertTypes, listProfessions } from "@/lib/data";

// Шаблон для загрузки сотрудников: CSV с разделителем «;», открывается в Excel без настройки.
export async function GET() {
  const u = await getUser();
  if (!u) return new Response(null, { status: 401 });
  const types = await listCertTypes();
  const profs = await listProfessions();
  const esc = (s: string) => (/[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
  const head = ["ФИО", "ИИН", "Должность", "Телефон", "Профессии", "Организация", ...types.map((x) => `${x.nameRu} до`)];
  // Строка-пример: машинист автокрана со всеми обязательными для него документами.
  const crane = profs.find((p) => p.nameRu.startsWith("Машинист"));
  const sample = [
    "Иванов Иван Иванович (пример, удалите)", "", "Машинист автокрана", "+7 700 000 00 00", crane?.nameRu ?? "", "",
    ...types.map((x) => (x.forAll || crane?.certTypeIds.includes(x.id) ? (x.months ? "31.12.2027" : "бессрочно") : "")),
  ];
  const body = "﻿" + [head, sample].map((r) => r.map(esc).join(";")).join("\r\n") + "\r\n";
  return new Response(body, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="workers-template.csv"; filename*=UTF-8''${encodeURIComponent("шаблон-сотрудники.csv")}`,
    },
  });
}
