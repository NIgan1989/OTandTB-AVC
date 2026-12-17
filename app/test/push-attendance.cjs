// Проверка: отметка выхода «как в прошлый раз» на «Задачах», заполнение по прошлому дню, увольнение и удаление сотрудника,
// карточка пуш-уведомлений и утреннее напоминание. Сервер как для attendance.cjs, плюс CRON_SECRET=x.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const BASE = "http://localhost:3100", PASS = process.env.SEED_PASSWORD || "demo12345", SHOTS = process.env.SHOTS || "/tmp/ot-shots";
const PHONE = { width: 390, height: 844 }, DESK = { width: 1440, height: 900 };
(async () => {
  fs.mkdirSync(SHOTS, { recursive: true });
  const browser = await chromium.launch();
  async function session(login, viewport = PHONE) {
    const ctx = await browser.newContext({ viewport, deviceScaleFactor: 2 });
    await ctx.grantPermissions(["notifications"], { origin: BASE });
    // В безголовом браузере уведомления всегда запрещены; для снимка показываем экран как на телефоне до выбора.
    await ctx.addInitScript(() => Object.defineProperty(Notification, "permission", { get: () => "default" }));
    const page = await ctx.newPage();
    page.on("pageerror", (e) => console.log("PAGEERR", e.message));
    await page.goto(BASE + "/login");
    await page.fill('input[name="login"]', login);
    await page.fill('input[name="password"]', PASS);
    await page.click("button.btn");
    await page.waitForURL(BASE + "/");
    return page;
  }
  const shot = (p, n, full = false) => p.screenshot({ path: `${SHOTS}/${n}.png`, fullPage: full });
  const sub = await session("sub");
  // база из 12 человек
  const csv = ["ФИО;ИИН;Должность"]; for (let i = 1; i <= 12; i++) csv.push(`Работник Тестовый ${String(i).padStart(2, "0")};;Монтажник`);
  fs.writeFileSync(SHOTS + "/people.csv", "\ufeff" + csv.join("\r\n"));
  await sub.goto(BASE + "/workers/import");
  await sub.selectOption('select[name="orgId"]', { label: "ТОО «ГидТек»" });
  await sub.setInputFiles('input[name="file"]', SHOTS + "/people.csv");
  await sub.click("button.submit"); await sub.waitForSelector(".msg");
  // вчера вышли 11
  const y = new Date(Date.now() + 5 * 3600e3 - 86400e3).toISOString().slice(0, 10);
  await sub.goto(`${BASE}/calendar/mark?d=${y}`); await sub.waitForSelector(".pick");
  const orgSel = await sub.locator('select').count();
  await sub.click("text=Отметить всех"); await sub.locator(".pick").nth(0).click();
  await sub.click(".savebar button.btn"); await sub.waitForSelector(".savebar a.btn");
  // Задачи
  await sub.goto(BASE + "/"); await sub.waitForSelector(".quick-mark");
  await shot(sub, "home-phone");
  const btnText = await sub.locator(".quick-mark button.btn").first().innerText();
  console.log("quick:", btnText);
  // Отметка сегодня заполнена по вчера
  await sub.goto(BASE + "/calendar/mark"); await sub.waitForSelector(".prefill-note");
  await shot(sub, "mark-prefill-phone");
  // Одно нажатие
  await sub.goto(BASE + "/"); await sub.locator(".quick-mark button.btn").first().click();
  await sub.waitForSelector(".ok-banner"); console.log("banner:", await sub.locator(".ok-banner").innerText());
  await shot(sub, "home-done-phone");
  // Уволить и удалить
  await sub.goto(BASE + "/workers?q=Тестовый"); await sub.locator(".wk-row").first().click();
  await sub.waitForURL(/workers\/\d+/);
  await sub.locator(".qa-btn", { hasText: "Изменить" }).click(); await sub.waitForURL(/workers\/\d+\/edit/);
  await sub.locator("text=Отметить как уволенного").click(); await sub.waitForTimeout(800);
  await sub.goto(BASE + "/workers?f=gone"); await sub.waitForSelector(".wk-row");
  await shot(sub, "gone-phone");
  await sub.locator(".wk-row").first().click(); await sub.waitForURL(/workers\/\d+/);
  await sub.locator(".qa-btn", { hasText: "Изменить" }).click(); await sub.waitForURL(/workers\/\d+\/edit/);
  await sub.locator("summary", { hasText: "Удалить из базы" }).click();
  await shot(sub, "delete-phone", true);
  await sub.click("text=Да, удалить"); await sub.waitForURL(/deleted=/);
  console.log("deleted:", await sub.locator(".msg.ok").first().innerText());
  await sub.goto(BASE + "/workers?f=gone"); await shot(sub, "gone-empty-phone");
  // Профиль: пуш
  await sub.goto(BASE + "/profile"); await sub.waitForSelector(".push-card"); await sub.waitForTimeout(2500);
  console.log("push card before:", (await sub.locator(".push-card").innerText()).replace(/\n/g, " | "));
  console.log("support:", await sub.evaluate(() => [("serviceWorker" in navigator), ("PushManager" in window), ("Notification" in window), Notification.permission]));
  await shot(sub, "profile-push-phone");
  if (await sub.locator(".push-card .btn").count()) await sub.locator(".push-card .btn").click(); await sub.waitForTimeout(4000);
  console.log("push card:", (await sub.locator(".push-card").innerText()).replace(/\n/g, " | "));
  console.log("sw:", await sub.evaluate(async () => !!(await navigator.serviceWorker.getRegistration("/"))));
  // Компьютер
  const d = await session("sub", DESK);
  await d.waitForTimeout(500); await shot(d, "home-desktop");
  const r = await fetch(BASE + "/api/cron/attendance?force=1", { headers: { authorization: "Bearer x" } });
  console.log("cron:", r.status, await r.text());
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
