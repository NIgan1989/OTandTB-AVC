import { test } from "node:test";
import assert from "node:assert/strict";
import { docxText, rankClauses, splitClauses } from "../lib/clauses.ts";

const IOT = `Инструкция по охране труда при работе на высоте
1. Общие требования безопасности
1.1. К работе на высоте допускаются лица не моложе 18 лет, прошедшие медосмотр.
1.2. Работник обязан применять каску защитную с застёгнутым подбородочным ремнём
и страховочную привязь при работе на высоте более 1,8 м.
2. Требования безопасности во время работы
2.1 Запрещается работать с приставных лестниц без страховки.
2.2. Леса и подмости должны иметь ограждение высотой не менее 1,1 м.
Утверждено 12.03.2024 года.
12 человек ознакомлены.`;

test("текст делится на пункты по номерам, переносы строк склеиваются", () => {
  const c = splitClauses(IOT);
  assert.deepEqual(c.map((x) => x.num), ["1", "1.1", "1.2", "2", "2.1", "2.2"]);
  assert.match(c[2].text, /каску защитную .* страховочную привязь/);
  assert.equal(c[0].heading, true);
  assert.equal(c[1].heading, false);
  // Дата и «12 человек» не начинают новый пункт.
  assert.match(c[5].text, /12 человек/);
});

test("подбор: каска без ремня находит пункт про каску, номер находит пункт", () => {
  const list = splitClauses(IOT)
    .filter((c) => !c.heading)
    .map((c, i) => ({ id: i + 1, num: c.num, text: c.text, code: "ИОТ-05" }));
  const r = rankClauses("Рабочий без каски на лесах", list);
  assert.equal(r[0].clause.num, "1.2");
  assert.equal(rankClauses("ИОТ-05 п. 2.2", list)[0].clause.num, "2.2");
  assert.equal(rankClauses("", list).length, 0);
});

test("пункты 3.2.10 и 3.2.11 не путаются с датами", () => {
  const c = splitClauses("3.2.9. Девятый пункт.\n3.2.10. Десятый пункт.\n3.2.11 Одиннадцатый пункт.\n12.03.2024 подписано");
  assert.deepEqual(c.map((x) => x.num), ["3.2.9", "3.2.10", "3.2.11"]);
  assert.match(c[2].text, /12\.03\.2024 подписано/);
});

// Минимальный docx (zip без сжатия): у пунктов Word сам ставит номера, в тексте их нет.
function docx(files: Record<string, string>): Buffer {
  const parts: Buffer[] = [];
  const central: Buffer[] = [];
  let off = 0;
  for (const [name, body] of Object.entries(files)) {
    const n = Buffer.from(name), d = Buffer.from(body);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt32LE(d.length, 18); local.writeUInt32LE(d.length, 22); local.writeUInt16LE(n.length, 26);
    const cen = Buffer.alloc(46);
    cen.writeUInt32LE(0x02014b50, 0); cen.writeUInt32LE(d.length, 20); cen.writeUInt32LE(d.length, 24); cen.writeUInt16LE(n.length, 28); cen.writeUInt32LE(off, 42);
    parts.push(local, n, d); central.push(cen, n);
    off += 30 + n.length + d.length;
  }
  const cd = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(Object.keys(files).length, 8); end.writeUInt16LE(Object.keys(files).length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(off, 16);
  return Buffer.concat([...parts, cd, end]);
}

test("нумерация Word: общий шаблон продолжает счёт, «начать заново» сбрасывает", () => {
  const p = (num: string, t: string) => `<w:p><w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="${num}"/></w:numPr></w:pPr><w:r><w:t>${t}</w:t></w:r></w:p>`;
  const numbering = `<w:numbering><w:abstractNum w:abstractNumId="0"><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="decimal"/><w:lvlText w:val="%1."/></w:lvl></w:abstractNum>
    <w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num><w:num w:numId="2"><w:abstractNumId w:val="0"/></w:num>
    <w:num w:numId="3"><w:abstractNumId w:val="0"/><w:lvlOverride w:ilvl="0"><w:startOverride w:val="1"/></w:lvlOverride></w:num></w:numbering>`;
  const doc = `<w:document><w:body>${p("1", "Первый.")}${p("2", "Второй.")}${p("3", "Снова первый.")}</w:body></w:document>`;
  const text = docxText(docx({ "word/document.xml": doc, "word/numbering.xml": numbering }));
  assert.deepEqual(text.split("\n"), ["1. Первый.", "2. Второй.", "1. Снова первый."]);
});
