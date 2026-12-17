// Замечания по платформе: страница для ТБ и закрытый доступ для бота.
// Запуск: приложение на BASE с чистой DATA_DIR, INSECURE_COOKIES=1 и FEEDBACK_TOKEN=test-feedback-token-0123456789,
// затем `node test/feedback.cjs`.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const path = require("node:path");
const os = require("node:os");

const BASE = process.env.BASE || "http://localhost:3100";
const PASS = process.env.SEED_PASSWORD || "demo12345";
const TOKEN = "test-feedback-token-0123456789";

(async () => {
  const browser = await chromium.launch();
  const shot = path.join(os.tmpdir(), "fb-shot.png");
  async function session(login) {
    const page = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
    await page.goto(BASE + "/login");
    await page.fill('input[name="login"]', login);
    await page.fill('input[name="password"]', PASS);
    await page.click("button.btn");
    await page.waitForURL(BASE + "/");
    return page;
  }
  const tb = await session("tb");
  await tb.screenshot({ path: shot });
  await tb.click('.side a[href="/feedback"]');
  await tb.waitForURL(BASE + "/feedback");
  await tb.waitForSelector("text=Замечаний пока нет");
  await tb.locator(".tabs-actions > button").click();
  await tb.fill('input[name="page"]', "Нарушения");
  await tb.fill('textarea[name="description"]', "Фильтр по статусу сбрасывается при возврате назад");
  await tb.locator('input[type="file"][accept="image/*"]:not([capture])').first().setInputFiles(shot);
  await tb.waitForSelector(".thumb img");
  await tb.click("text=Отправить замечание");
  await tb.waitForSelector(".toast");
  await tb.waitForFunction(() => !document.querySelector("dialog[open]"));
  await tb.reload();
  await tb.waitForSelector(".fb .gallery img");
  assert.match(await tb.textContent("main"), /Фильтр по статусу сбрасывается/);

  // Раздел открыт всем, но чужие замечания и скриншоты не видны; владелец (admin) видит все
  const pto = await session("pto");
  assert.equal((await pto.goto(BASE + "/feedback")).status(), 200);
  assert.ok((await pto.locator('a[href="/feedback"]').count()) > 0);
  await pto.waitForSelector("text=Замечаний пока нет");
  assert.doesNotMatch(await pto.textContent("main"), /Фильтр по статусу сбрасывается/);
  const shotSrc = await tb.locator(".fb .gallery img").first().getAttribute("src");
  assert.equal((await pto.goto(BASE + shotSrc)).status(), 404);
  const owner = await session("admin");
  await owner.goto(BASE + "/feedback");
  assert.match(await owner.textContent("main"), /Фильтр по статусу сбрасывается/);
  assert.equal((await owner.goto(BASE + shotSrc)).status(), 200);

  // Бот: без ключа нельзя, с ключом видит замечание, скриншот и может ответить
  assert.equal((await fetch(BASE + "/api/feedback")).status, 403);
  assert.equal((await fetch(BASE + "/api/feedback?token=wrong")).status, 403);
  const list = await (await fetch(`${BASE}/api/feedback?token=${TOKEN}`)).json();
  const viaHeader = await fetch(`${BASE}/api/feedback`, { headers: { "x-feedback-token": TOKEN } });
  assert.equal(viaHeader.status, 200, "ключ заголовком тоже принимается");
  const sloppy = await fetch(`${BASE}/api/feedback`, { headers: { "x-feedback-token": `Bearer ${TOKEN} ` } });
  assert.equal(sloppy.status, 200, "лишние Bearer и пробел не мешают");
  const viaAuth = await fetch(`${BASE}/api/feedback`, { headers: { authorization: `Bearer ${TOKEN}` } });
  assert.equal(viaAuth.status, 200, "Authorization: Bearer тоже принимается");
  assert.equal(await (await fetch(BASE + "/api/feedback")).text(), "forbidden: no-key");
  assert.equal(await (await fetch(BASE + "/api/feedback?token=wrong")).text(), "forbidden: wrong-key");
  assert.equal(list.length, 1);
  assert.equal(list[0].status, "NEW");
  assert.equal(list[0].page, "Нарушения");
  assert.equal(list[0].shots.length, 1);
  const img = await (await fetch(`${BASE}${list[0].shots[0]}?token=${TOKEN}`)).text();
  const [mime, b64] = img.split("\n");
  assert.equal(mime, "image/jpeg");
  assert.ok(Buffer.from(b64, "base64").length > 1000);
  assert.equal((await fetch(`${BASE}${list[0].shots[0]}`)).status, 403);

  const bad = await fetch(`${BASE}/api/feedback/update?token=${TOKEN}&id=${list[0].id}&pr=https://evil.example/x`);
  assert.equal(bad.status, 400);
  const pr = "https://github.com/NIgan1989/OTandTB-AVC/pull/99";
  const reply = encodeURIComponent("Исправлено: фильтр сохраняется в адресе страницы");
  const upd = await (await fetch(`${BASE}/api/feedback/update?token=${TOKEN}&id=${list[0].id}&status=DONE&reply=${reply}&pr=${encodeURIComponent(pr)}`)).json();
  assert.equal(upd.ok, true);
  assert.equal((await (await fetch(`${BASE}/api/feedback?token=${TOKEN}`)).json()).length, 0, "сделанное не попадает в очередь");
  await tb.reload();
  await tb.waitForSelector("text=Ответ разработчика");
  await tb.waitForSelector(`a[href="${pr}"]`);
  await tb.waitForSelector(".pill:has-text('Сделано')");
  await tb.screenshot({ path: path.join(process.env.SHOTS || os.tmpdir(), "feedback.png"), fullPage: true });

  await browser.close();
  console.log("feedback ok");
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
