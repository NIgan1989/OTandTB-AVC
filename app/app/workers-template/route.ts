import writeXlsxFile, { type Row } from "write-excel-file/node";
import { getUser } from "@/lib/auth";
import { listCertTypes, listProfessions } from "@/lib/data";

const BRAND = "#8E1638";
const SOFT = "#F6E8EC";

// Шаблон для загрузки сотрудников: настоящий файл Excel с листом «Сотрудники» (заголовок, пример)
// и листом «Как заполнить» с пояснением к каждой колонке. Старый формат CSV можно получить с ?csv=1.
export async function GET(req: Request) {
  const u = await getUser();
  if (!u) return new Response(null, { status: 401 });
  const types = await listCertTypes();
  const profs = await listProfessions();
  const crane = profs.find((p) => p.nameRu.startsWith("Машинист"));
  const head = ["ФИО", "ИИН", "Должность", "Телефон", "Профессии", "Организация", ...types.map((x) => `${x.nameRu} до`)];
  const sample = [
    "Иванов Иван Иванович (пример, удалите)", "900101300123", "Машинист автокрана", "+7 700 000 00 00", crane?.nameRu ?? "", "",
    ...types.map((x) => (x.forAll || crane?.certTypeIds.includes(x.id) ? (x.months ? "31.12.2027" : "бессрочно") : "")),
  ];

  if (new URL(req.url).searchParams.get("csv") === "1") {
    const esc = (s: string) => (/[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
    const body = "﻿" + [head, sample].map((r) => r.map(esc).join(";")).join("\r\n") + "\r\n";
    return new Response(body, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="workers-template.csv"; filename*=UTF-8''${encodeURIComponent("шаблон-сотрудники.csv")}`,
      },
    });
  }

  const headRow: Row = head.map((h, i) => ({
    value: i === 0 ? "ФИО *" : h,
    fontWeight: "bold",
    textColor: "#FFFFFF",
    backgroundColor: BRAND,
    wrap: true,
    alignVertical: "center",
    height: 36,
  }));
  // ИИН хранится текстом, иначе Excel теряет ведущий ноль.
  const sampleRow: Row = sample.map((v) => ({ value: v, type: String, textColor: "#62635F", backgroundColor: SOFT }));
  const people: Row[] = [headRow, sampleRow];

  const help: [string, string, string][] = [
    ["ФИО *", "Обязательно. Фамилия, имя, отчество полностью", "Иванов Иван Иванович"],
    ["ИИН", "12 цифр. По ИИН сотрудник находится при повторной загрузке, дублей не будет", "900101300123"],
    ["Должность", "Как в штатном расписании", "Монтажник"],
    ["Телефон", "Любой формат", "+7 700 000 00 00"],
    ["Профессии", "Через запятую, как в справочнике платформы. От профессии зависит, какие удостоверения обязательны", profs.slice(0, 3).map((p) => p.nameRu).join(", ")],
    ["Организация", "Можно оставить пустым: тогда возьмётся организация, выбранная при загрузке", "ТОО «ГидТек»"],
    ...types.map((x): [string, string, string] => [
      `${x.nameRu} до`,
      x.months ? "Дата окончания срока действия документа, ДД.ММ.ГГГГ" : "Дата окончания или слово «бессрочно»",
      x.months ? "31.12.2027" : "бессрочно",
    ]),
  ];
  const tips: Row[] = [
    [{ value: "Как заполнить шаблон", fontWeight: "bold", fontSize: 14, textColor: BRAND, columnSpan: 3 }, null, null],
    [{ value: "1. Заполните лист «Сотрудники»: одна строка — один человек. Строку-пример удалите.", columnSpan: 3, wrap: true }, null, null],
    [{ value: "2. Не меняйте названия колонок. Пустые колонки можно оставить пустыми или удалить.", columnSpan: 3, wrap: true }, null, null],
    [{ value: "3. Сохраните файл и загрузите его на странице «Сотрудники → Загрузить из Excel».", columnSpan: 3, wrap: true }, null, null],
    [{ value: "4. Повторная загрузка того же файла не создаёт дублей: данные сотрудников обновятся.", columnSpan: 3, wrap: true }, null, null],
    [null, null, null],
    ["Колонка", "Что указать", "Пример"].map((v) => ({ value: v, fontWeight: "bold" as const, textColor: "#FFFFFF", backgroundColor: BRAND })),
    ...help.map(([a, b, c]) => [{ value: a, fontWeight: "bold" as const }, { value: b, wrap: true }, { value: c, textColor: "#62635F" }]),
    [null, null, null],
    [{ value: "Профессии в справочнике:", fontWeight: "bold", columnSpan: 3 }, null, null],
    ...profs.map((p) => [{ value: p.nameRu, columnSpan: 3 }, null, null] as Row),
  ];

  const buf = await writeXlsxFile([
    {
      sheet: "Сотрудники",
      data: people,
      columns: [{ width: 38 }, { width: 15 }, { width: 24 }, { width: 18 }, { width: 28 }, { width: 24 }, ...types.map(() => ({ width: 16 }))],
      stickyRowsCount: 1,
    },
    { sheet: "Как заполнить", data: tips, columns: [{ width: 30 }, { width: 70 }, { width: 30 }] },
  ]).toBuffer();
  return new Response(new Uint8Array(buf), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="workers-template.xlsx"; filename*=UTF-8''${encodeURIComponent("шаблон-сотрудники.xlsx")}`,
      "Cache-Control": "no-store",
    },
  });
}
