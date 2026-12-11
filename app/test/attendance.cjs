// Проверка календаря выхода, загрузки сотрудников из шаблона Excel, отчётов и доступа к разделам.
// Запуск: собрать приложение, поднять его на BASE (по умолчанию http://localhost:3100)
// с чистой папкой DATA_DIR, SEED_DEMO=1 и INSECURE_COOKIES=1, затем `node test/attendance.cjs`.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs");

const BASE = process.env.BASE || "http://localhost:3100";
const PASS = process.env.SEED_PASSWORD || "demo12345";
const SHOTS = process.env.SHOTS || "/tmp/ot-shots";
const PHONE = { width: 390, height: 844 };
const DESK = { width: 1440, height: 900 };

(async () => {
  fs.mkdirSync(SHOTS, { recursive: true });
  const browser = await chromium.launch();
  async function session(login, viewport = PHONE) {
    const ctx = await browser.newContext({ viewport, acceptDownloads: true });
    const page = await ctx.newPage();
    await page.goto(BASE + "/login");
    await page.fill('input[name="login"]', login);
    await page.fill('input[name="password"]', PASS);
    await page.click("button.btn");
    await page.waitForURL(BASE + "/");
    return page;
  }
  const shot = (page, name) => page.screenshot({ path: path.join(SHOTS, name + ".png"), fullPage: true });

  // 1. Руководитель подрядчика скачивает шаблон, дописывает людей и загружает.
  const sub = await session("sub");
  await sub.goto(BASE + "/workers/import");
  await shot(sub, "import-phone");
  const [dl] = await Promise.all([sub.waitForEvent("download"), sub.click('a[href="/workers-template"]')]);
  const tpl = path.join(SHOTS, "template.xlsx");
  await dl.saveAs(tpl);
  const readXlsx = require("read-excel-file/node");
  const rows = await (readXlsx.readSheet || readXlsx.default)(fs.readFileSync(tpl));
  assert.match(String(rows[0][0]), /ФИО/);
  // Дописываем 12 человек через CSV с теми же колонками, что в шаблоне.
  const csv = ["ФИО;ИИН;Должность"];
  for (let i = 1; i <= 12; i++) csv.push(`Работник Тестовый ${String(i).padStart(2, "0")};;Монтажник`);
  const csvPath = path.join(SHOTS, "people.csv");
  fs.writeFileSync(csvPath, "﻿" + csv.join("\r\n"));
  await sub.selectOption('select[name="orgId"]', { label: "ТОО «ГидТек»" });
  await sub.setInputFiles('input[name="file"]', csvPath);
  await sub.click("button.submit");
  await sub.waitForSelector(".msg");
  assert.ok(await sub.locator(".msg.ok").count(), await sub.locator(".msg").innerText());
  // Шаблон тоже принимается обратно (строка-пример пропускается).
  await sub.setInputFiles('input[name="file"]', tpl);
  await sub.click("button.submit");
  await sub.waitForSelector(".msg");

  // 2. Отметка вышедших.
  await sub.goto(BASE + "/calendar/mark");
  await sub.waitForSelector(".pick");
  assert.equal(await sub.locator(".pick").count(), 10, "список по 10 строк");
  await sub.click("text=Отметить всех");
  await sub.locator(".pick").nth(0).click();
  await shot(sub, "mark-phone");
  await sub.click(".savebar button.btn");
  await sub.waitForSelector("text=Открыть календарь");
  const saved = await sub.locator(".savebar-n b").innerText();
  assert.ok(Number(saved) >= 11, "отмечено " + saved);
  await sub.goto(BASE + "/calendar");
  await sub.waitForSelector(".cal-day.on .v");
  assert.equal(await sub.locator(".cal-day.on .v").innerText(), saved);
  await shot(sub, "calendar-phone");
  await sub.click(".cal-org");
  await sub.waitForSelector(".cal-names li");
  await shot(sub, "calendar-names-phone");
  // Отчёты подрядчику по умолчанию закрыты.
  assert.equal((await sub.goto(BASE + "/reports")).status(), 404);

  // 3. Рядовой сотрудник видит календарь с числами, но не фамилии.
  const pto = await session("pto");
  await pto.goto(BASE + "/calendar");
  await pto.waitForSelector(".cal-org");
  assert.equal(await pto.locator("a.cal-org").count(), 0, "сотрудник не открывает список фамилий");

  // 4. Инженер ТБ: отчёты и выгрузка.
  const tb = await session("tb", DESK);
  await tb.goto(BASE + "/calendar");
  await shot(tb, "calendar-desktop");
  await tb.goto(BASE + "/reports");
  await tb.waitForSelector(".rp-table");
  await shot(tb, "reports-desktop");
  const [xl] = await Promise.all([tb.waitForEvent("download"), tb.click('.rp-head a[download]')]);
  const rp = path.join(SHOTS, "report.xlsx");
  await xl.saveAs(rp);
  assert.ok(fs.statSync(rp).size > 2000);
  for (const tab of ["items", "briefings", "ppe", "hot", "permits", "workers"]) {
    const r = await tb.goto(`${BASE}/reports?tab=${tab}`);
    assert.equal(r.status(), 200, tab);
  }

  // 5. Доступ: ТБ закрывает СИЗ подрядчику и открывает ему отчёты.
  await tb.goto(BASE + "/access?tab=roles");
  await shot(tb, "access-roles-desktop");
  await tb.goto(BASE + "/access");
  await tb.click("text=ТОО «ГидТек»");
  await tb.waitForSelector(".acc-sections");
  await tb.check('input[name="s_ppe"][value="off"]', { force: true });
  await tb.check('input[name="s_reports"][value="on"]', { force: true });
  await shot(tb, "access-edit-desktop");
  await tb.click("button.submit");
  await tb.waitForSelector(".msg.ok");
  assert.equal((await sub.goto(BASE + "/ppe")).status(), 404, "СИЗ закрыт");
  assert.equal((await sub.goto(BASE + "/reports")).status(), 200, "отчёты открыты");
  await sub.goto(BASE + "/reports");
  await shot(sub, "reports-phone");
  // Пользователю можно вернуть раздел вопреки организации.
  const tbp = await session("tb");
  await tbp.goto(BASE + "/access?tab=users");
  await shot(tbp, "access-users-phone");
  await tbp.locator(".acc-row b", { hasText: /^Руководитель подрядчика/ }).click();
  await tbp.waitForSelector(".acc-sections");
  await shot(tbp, "access-edit-phone");
  await tbp.check('input[name="s_ppe"][value="on"]', { force: true });
  await tbp.click("button.submit");
  await tbp.waitForSelector(".msg.ok");
  assert.equal((await sub.goto(BASE + "/ppe")).status(), 200, "СИЗ открыт пользователю");
  assert.equal((await sub.request.get(BASE + "/workers-template")).status(), 200);
  await sub.goto(BASE + "/");
  await shot(sub, "home-phone");

  await browser.close();
  console.log("attendance: ok");
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
