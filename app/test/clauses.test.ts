import { test } from "node:test";
import assert from "node:assert/strict";
import { rankClauses, splitClauses } from "../lib/clauses.ts";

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
