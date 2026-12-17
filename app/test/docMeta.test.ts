import { test } from "node:test";
import assert from "node:assert/strict";
import { dateIn, extractDocMeta, titleFromFile } from "../lib/docMeta.ts";

const IOT = `ТОО «AVC Production»
УТВЕРЖДАЮ
Генеральный директор ТОО «AVC Production»
____________ А. Б. Сериков
«12» марта 2024 г.
ИОТ-015-2024
ИНСТРУКЦИЯ ПО БЕЗОПАСНОСТИ И ОХРАНЕ ТРУДА
ДЛЯ МОНТАЖНИКА ПРИ РАБОТЕ НА ВЫСОТЕ
Редакция 3
Срок пересмотра: 12.03.2027
1. Общие требования безопасности
1.1. К работе на высоте допускаются лица не моложе 18 лет.
1.2. Монтажник применяет каску и страховочную привязь. Привязь закрепляется за анкер.
2.1. Каска застёгивается. Анкер проверяется. Каска, привязь, анкер.`;

test("карточка из текста инструкции", () => {
  const m = extractDocMeta(IOT, "iot.pdf");
  assert.equal(m.code, "ИОТ-015-2024");
  assert.equal(m.title, "Инструкция по безопасности и охране труда для монтажника при работе на высоте");
  assert.equal(m.issuer, "ТОО «AVC Production»");
  assert.equal(m.edition, "Редакция 3");
  assert.equal(m.effectiveOn, "2024-03-12");
  assert.equal(m.reviewOn, "2027-03-12");
  assert.equal(m.kind, "ot");
});

test("пожарная инструкция, номер через №, название из файла", () => {
  const m = extractDocMeta("Инструкция о мерах пожарной безопасности\nИПБ № 7\nвводится в действие с 01.02.2025\nПожар. Огнетушитель. Пожарный щит. Пожарная безопасность.", "x.pdf");
  assert.equal(m.code, "ИПБ-7");
  assert.equal(m.kind, "fire");
  assert.equal(m.effectiveOn, "2025-02-01");
  assert.equal(titleFromFile("ИОТ_08_электросварщик.docx"), "ИОТ 08 электросварщик");
  assert.equal(extractDocMeta("", "ИОТ-08 Электросварщик.pdf").code, "ИОТ-08");
  assert.equal(dateIn("от 5 декабря 2026 года"), "2026-12-05");
});
