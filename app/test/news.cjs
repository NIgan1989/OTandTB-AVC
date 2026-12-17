// Новости и оповещения ТБ на главном экране.
// Запуск: приложение на BASE с чистой DATA_DIR, SEED_DEMO=1 и INSECURE_COOKIES=1, затем `node test/news.cjs`.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs");

const BASE = process.env.BASE || "http://localhost:3100";
const PASS = process.env.SEED_PASSWORD || "demo12345";
const SHOTS = process.env.SHOTS || "/tmp/news-shots";
fs.mkdirSync(SHOTS, { recursive: true });
const PHONE = { width: 390, height: 844 };

(async () => {
  const browser = await chromium.launch();
  async function session(login, viewport = { width: 1280, height: 900 }) {
    const page = await (await browser.newContext({ viewport, deviceScaleFactor: 2 })).newPage();
    await page.goto(BASE + "/login");
    await page.fill('input[name="login"]', login);
    await page.fill('input[name="password"]', PASS);
    await page.click("button.btn");
    await page.waitForURL(BASE + "/");
    return page;
  }

  // Подрядчик не публикует: формы для него нет.
  const sub = await session("sub", PHONE);
  assert.equal((await sub.goto(BASE + "/news/new")).status(), 404);
  await sub.goto(BASE + "/news");
  await sub.waitForSelector("text=Публикаций пока нет");

  // Инженер ТБ публикует оповещение с фото и новость.
  const tb = await session("tb", PHONE);
  await tb.goto(BASE + "/news/new");
  assert.equal(await tb.locator(".news-until").isVisible(), false, "срок показа только у оповещения");
  await tb.click("label.opt:has-text('Оповещение')");
  assert.equal(await tb.locator(".news-until").isVisible(), true);
  await tb.fill('input[name="title"]', "С 20.12 вход на площадку только в зимних СИЗ");
  await tb.fill('textarea[name="body"]', "Проверка на КПП. Без утеплённой каски и перчаток на площадку не пропускаем.");
  await tb.screenshot({ path: path.join(SHOTS, "form-phone.png") });
  await tb.locator(".btn.submit").click({ force: true });
  await tb.waitForURL(BASE + "/news");
  await tb.goto(BASE + "/news/new");
  await tb.fill('input[name="title"]', "Обновлена инструкция по работе на высоте");
  await tb.fill('textarea[name="body"]', "В базе инструкций новая редакция ИОТ-12. ".repeat(12));
  await tb.locator(".btn.submit").click({ force: true });
  await tb.waitForURL(BASE + "/news");
  await tb.waitForSelector("text=Обновлена инструкция по работе на высоте");
  // Свои публикации автор уже видел: на его главном экране их нет.
  await tb.goto(BASE + "/");
  assert.equal(await tb.locator(".news-alert").count(), 0);

  // Подрядчик видит оповещение вверху и карточку новостей.
  await sub.goto(BASE + "/");
  await sub.waitForSelector(".news-alert >> text=зимних СИЗ");
  await sub.waitForSelector(".news-digest >> text=работе на высоте");
  await sub.screenshot({ path: path.join(SHOTS, "home-phone.png") });
  // Закрыл оповещение: оно исчезает, новость остаётся.
  await sub.click(".news-alert button");
  await sub.waitForSelector(".news-alert", { state: "detached" });
  assert.equal(await sub.locator(".news-digest").count(), 1);

  // Лента: длинный текст свёрнут, метка «Новое», после просмотра прочитано.
  await sub.click(".news-digest a.link");
  await sub.waitForURL(BASE + "/news");
  await sub.waitForSelector(".news.unread");
  await sub.screenshot({ path: path.join(SHOTS, "feed-phone.png") });
  await sub.click(".news-more summary");
  await sub.waitForTimeout(3500);
  await sub.goto(BASE + "/");
  assert.equal(await sub.locator(".news-digest").count(), 0, "прочитанное уходит с главного экрана");

  // Компьютер: публикация в боковой панели со счётчиком непрочитанных.
  const ruk = await session("ruk");
  assert.match(await ruk.textContent('.side a[href="/news"]'), /2/);
  await ruk.screenshot({ path: path.join(SHOTS, "home-desktop.png") });
  await ruk.goto(BASE + "/news");
  await ruk.screenshot({ path: path.join(SHOTS, "feed-desktop.png") });
  assert.equal(await ruk.locator(".news-menu").count(), 0, "снять может только автор и администратор");

  // Ссылка на старую публикацию открывает ту страницу ленты, где она есть.
  for (let i = 1; i <= 10; i++) {
    await tb.goto(BASE + "/news/new");
    await tb.fill('input[name="title"]', `Новость ${i}`);
    await tb.locator(".btn.submit").click({ force: true });
    await tb.waitForURL(BASE + "/news");
  }
  const master = await session("master");
  const alertHref = await master.locator(".news-alert a").first().getAttribute("href");
  await master.goto(BASE + alertHref);
  await master.waitForSelector(".news:target >> text=зимних СИЗ");
  assert.match(await master.textContent(".pager"), /2 из 2/);

  // Вкладка «Новые» не тает сама при чтении: отмечают кнопкой.
  await ruk.goto(BASE + "/news?tab=unread");
  const before = await ruk.locator(".news").count();
  await ruk.waitForTimeout(3500);
  assert.equal(await ruk.locator(".news").count(), before);
  await ruk.click(".news-readall button");
  await ruk.waitForSelector(".news-readall button", { state: "detached" }).catch(() => {});
  await ruk.waitForFunction((n) => document.querySelectorAll(".news").length < n, before);

  // Автор снимает публикацию.
  await tb.goto(BASE + "/news");
  await tb.goto(BASE + "/news?p=2");
  const first = tb.locator(".news").first();
  await first.locator(".news-menu summary").click();
  await first.locator(".news-pop button").click();
  await tb.waitForSelector("text=Обновлена инструкция по работе на высоте", { state: "detached" });

  await browser.close();
  console.log("news ok");
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
