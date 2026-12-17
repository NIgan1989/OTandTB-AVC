// Сквозная проверка полного цикла в браузере.
// Запуск: собрать приложение, поднять его на BASE (по умолчанию http://localhost:3100)
// с чистой папкой DATA_DIR, SEED_DEMO=1 и INSECURE_COOKIES=1, затем `node test/e2e.cjs`.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs");

const BASE = process.env.BASE || "http://localhost:3100";
const PASS = process.env.SEED_PASSWORD || "demo12345";
const SHOTS = process.env.SHOTS || "/tmp/ot-shots";

(async () => {
  fs.mkdirSync(SHOTS, { recursive: true });
  const browser = await chromium.launch();
  const photo = path.join(SHOTS, "photo.png");

  async function session(login, viewport = { width: 390, height: 844 }) {
    const ctx = await browser.newContext({ viewport });
    const page = await ctx.newPage();
    await page.goto(BASE + "/login");
    await page.fill('input[name="login"]', login);
    await page.fill('input[name="password"]', PASS);
    await page.click("button.btn");
    await page.waitForURL(BASE + "/");
    return page;
  }
  async function sign(page, last = false) {
    const canvas = last ? page.locator(".sigpad canvas").last() : page.locator(".sigpad canvas").first();
    await canvas.scrollIntoViewIfNeeded();
    await page.waitForTimeout(400); // окно выезжает с анимацией, ждём, пока поле подписи встанет на место
    const box = await canvas.boundingBox();
    await page.mouse.move(box.x + 30, box.y + 90);
    await page.mouse.down();
    await page.mouse.move(box.x + 90, box.y + 40, { steps: 5 });
    await page.mouse.move(box.x + 150, box.y + 120, { steps: 5 });
    await page.mouse.move(box.x + 230, box.y + 60, { steps: 5 });
    await page.mouse.up();
  }
  const addPhoto = (page) => page.locator('input[type="file"][accept="image/*"]:not([capture])').setInputFiles(photo);

  // Вход с неверным паролем не пускает
  {
    const p = await (await browser.newContext()).newPage();
    await p.goto(BASE + "/");
    assert.match(p.url(), /\/login/);
    await p.fill('input[name="login"]', "tb");
    await p.fill('input[name="password"]', "wrong-password");
    await p.click("button.btn");
    await p.waitForSelector(".msg.err");
    await p.screenshot({ path: photo });
  }

  // 1. Инженер ПТО сообщает о нарушении
  const pto = await session("pto");
  await pto.goto(BASE + "/items/new");
  await pto.screenshot({ path: path.join(SHOTS, "1-new.png"), fullPage: true });
  await pto.click("button.btn"); // пустая форма не уходит
  await addPhoto(pto);
  await pto.waitForSelector(".thumb img");
  await pto.selectOption('select[name="categoryId"]', { label: "Работы на высоте" });
  await pto.selectOption('select[name="targetOrgId"]', { label: "ТОО «ГидТек»" });
  await pto.fill('input[name="place"]', "Установка ЛК-6У, отм. +12");
  await pto.fill('textarea[name="description"]', "Работник без страховочной привязи на лесах");
  await pto.click("button.btn.wide");
  await pto.waitForURL(/\/items\/\d+$/);
  const url = pto.url();
  assert.match(await pto.textContent("main"), /На рассмотрении ТБ/);
  assert.equal(await pto.locator(".sigpad").count(), 0);
  assert.equal((await pto.goto(BASE + "/lists")).status(), 404);

  // 2. Субподрядчик не видит сообщение до выдачи предписания
  const sub = await session("sub");
  assert.equal((await sub.goto(url)).status(), 404);
  await sub.goto(BASE + "/items");
  assert.match(await sub.textContent("main"), /Нарушений пока нет/);

  // 3. Инженер ТБ выдаёт предписание
  const tb = await session("tb");
  await tb.goto(url);
  await tb.fill('textarea[name="basis"]', "Правила обеспечения промышленной безопасности, п. 12");
  await tb.fill('textarea[name="measures"]', "Обеспечить привязями, провести внеплановый инструктаж");
  await tb.locator("section", { hasText: "Выдать предписание" }).locator("button.btn.wide").first().click();
  await tb.waitForSelector(".msg.err"); // без срока не выдаётся
  await tb.locator(".chip", { hasText: "3 дн." }).click();
  await tb.locator("section", { hasText: "Выдать предписание" }).locator("button.btn.wide").first().click();
  await tb.waitForSelector("text=Выдано, ждёт ознакомления");
  assert.match(await tb.textContent("h1"), /П-\d{4}-0001/);

  // 4. Субподрядчик знакомится под подпись и отчитывается
  await sub.goto(url);
  await sub.locator("text=Ознакомлен, принять в работу").click();
  await sub.waitForSelector(".msg.err"); // без подписи нельзя
  await sign(sub);
  await sub.screenshot({ path: path.join(SHOTS, "2-sign.png"), fullPage: true });
  await sub.locator("text=Ознакомлен, принять в работу").click();
  await sub.waitForSelector("text=Отчёт об устранении");
  await addPhoto(sub);
  await sub.waitForSelector(".thumb img");
  await sub.fill('textarea[name="comment"]', "Привязи выданы, инструктаж проведён");
  await sub.locator("text=Отправить на проверку").click();
  await sub.waitForSelector(".pill:has-text('На проверке')");

  // 5. ТБ возвращает, субподрядчик дорабатывает, ТБ принимает
  await tb.goto(url);
  await tb.locator("text=Вернуть на доработку").click();
  await tb.waitForSelector(".msg.err"); // возврат требует комментария
  await tb.fill('textarea[name="comment"]', "Нет фото журнала инструктажа");
  await tb.locator("button", { hasText: "Вернуть на доработку" }).click();
  await tb.waitForSelector(".pill:has-text('Возвращено на доработку')");
  await sub.goto(url);
  await addPhoto(sub);
  await sub.waitForSelector(".thumb img");
  await sub.fill('textarea[name="comment"]', "Добавлено фото журнала");
  await sub.locator("text=Отправить на проверку").click();
  await sub.waitForSelector(".pill:has-text('На проверке')");
  await tb.goto(url);
  await sign(tb);
  await tb.locator("button", { hasText: "Принять и закрыть" }).click();
  await tb.waitForSelector(".pill:has-text('Закрыто')");
  assert.equal(await tb.locator(".timeline li").count(), 7);
  assert.equal(await tb.locator(".timeline .sigimg").count(), 2);
  await tb.screenshot({ path: path.join(SHOTS, "3-closed.png"), fullPage: true });

  // 6. Чужие не получают ни запись, ни фото, ни выгрузку
  const src = await tb.locator(".gallery img").first().getAttribute("src");
  const anon = await browser.newContext();
  assert.equal((await anon.request.get(BASE + src)).status(), 401);
  assert.equal((await anon.request.get(BASE + "/export", { maxRedirects: 0 })).status(), 401);
  const mech = await session("mech");
  assert.equal((await mech.request.get(BASE + src)).status(), 404);
  assert.equal((await mech.goto(url)).status(), 404);
  assert.equal((await sub.request.get(BASE + "/export")).status(), 403);
  assert.equal((await sub.request.get(BASE + src)).status(), 200);
  const csv = await (await tb.request.get(BASE + "/export")).text();
  assert.match(csv, /П-\d{4}-0001/);

  // 7. Справочники: ТБ добавляет субподрядчика, он появляется в форме
  await tb.goto(BASE + "/lists");
  const orgCard = tb.locator("section", { hasText: "Организации" }).first();
  // Форма добавления открывается всплывающим окном и закрывается сама после сохранения
  await orgCard.locator("button.add-btn").click();
  const orgDlg = tb.locator("dialog[open]");
  await orgDlg.locator('input[name="name"]').fill("ТОО «Проверка»");
  await orgDlg.locator("button.submit").click();
  await tb.waitForSelector(".toast:has-text('Сохранено')");
  await tb.waitForFunction(() => !document.querySelector("dialog[open]"));
  // Справочник разбит на вкладки и страницы: новая организация находится поиском
  await tb.goto(BASE + "/lists?q=" + encodeURIComponent("Проверка"));
  await tb.waitForSelector("td:has-text('ТОО «Проверка»')");
  await tb.goto(BASE + "/lists?tab=users");
  // На телефоне таблица показана карточками: заголовок столбца стоит подписью у каждой ячейки
  await tb.waitForSelector("td[data-label='Электронная почта']");
  await pto.goto(BASE + "/items/new");
  assert.ok(await pto.locator("option", { hasText: "ТОО «Проверка»" }).count());

  // 8. Казахский язык и сводка на компьютере
  const ruk = await session("ruk", { width: 1280, height: 800 });
  await ruk.goto(BASE + "/profile");
  await ruk.locator("button", { hasText: "Қазақша" }).click();
  await ruk.waitForSelector("text=Менің қолым");
  await ruk.goto(BASE + "/");
  // Сводки больше нет: сотрудник группы начинает со «Кіріс» (входящие на решение), таблица по организациям во вкладке.
  assert.match(await ruk.textContent("main h1"), /Кіріс/);
  await ruk.goto(BASE + "/?tab=orgs");
  assert.match(await ruk.textContent("main"), /ТОО «ГидТек»/);
  await ruk.screenshot({ path: path.join(SHOTS, "4-dashboard-kk.png"), fullPage: true });
  await tb.goto(BASE + "/");
  await tb.screenshot({ path: path.join(SHOTS, "5-home-mobile.png"), fullPage: true });

  // 9. Инструктаж: ТБ подрядчика проводит, работники расписываются, запись попадает в журнал
  const subtb = await session("subtb");
  await subtb.goto(BASE + "/briefings/new");
  await subtb.locator("label.opt", { hasText: "Целевой" }).click();
  await subtb.fill('textarea[name="topic"]', "ИОТ при работах на высоте");
  await subtb.click("button.btn.wide");
  await subtb.waitForSelector(".msg.err"); // целевой требует вид работ
  await subtb.fill('textarea[name="reason"]', "Монтаж лесов по наряду-допуску");
  await subtb.click("button.btn.wide");
  await subtb.waitForURL(/\/briefings\/\d+$/);
  const brUrl = subtb.url();
  // Видео к инструктажу: сначала ссылка, затем файл; чужая организация файл не получает
  await subtb.click('button[class*="btn"]:has-text("видео")'); // форма видео открывается всплывающим окном
  const vForm0 = subtb.locator("#m-video form");
  await vForm0.locator('input[name="videoUrl"]').fill("javascript:alert(1)");
  await vForm0.locator("button.btn").click();
  await subtb.waitForSelector(".msg.err");
  await vForm0.locator('input[name="videoUrl"]').fill("https://example.com/video");
  await vForm0.locator("button.btn").click();
  await subtb.waitForSelector('a[href="https://example.com/video"]');
  await subtb.waitForFunction(() => !document.querySelector("dialog[open]"));
  await subtb.locator("button", { hasText: "Заменить видео" }).click();
  await subtb.locator('input[name="video"]').setInputFiles({ name: "clip.mp4", mimeType: "video/mp4", buffer: Buffer.alloc(5000, 7) });
  await subtb.locator("form", { has: subtb.locator('input[name="videoUrl"]') }).locator("button.btn").click();
  await subtb.waitForSelector("video.video");
  const vSrc = await subtb.locator("video.video").getAttribute("src");
  const part = await subtb.request.get(BASE + vSrc, { headers: { Range: "bytes=0-99" } });
  assert.equal(part.status(), 206);
  assert.equal((await part.body()).length, 100);
  assert.equal((await mech.request.get(BASE + vSrc)).status(), 404);
  for (const name of ["Работник Первый", "Работник Второй"]) {
    await subtb.fill('input[name="fullName"]', name);
    await sign(subtb);
    await subtb.locator("button", { hasText: "Подписать" }).click();
    await subtb.waitForSelector(`td:has-text("${name}")`);
  }
  await sign(subtb, true);
  await subtb.locator("button", { hasText: "Завершить и внести в журнал" }).click();
  await subtb.waitForSelector(".pill:has-text('Проведён')");
  assert.equal(await subtb.locator('input[name="fullName"]').count(), 0);
  await subtb.screenshot({ path: path.join(SHOTS, "6-briefing.png"), fullPage: true });
  assert.equal((await tb.goto(brUrl)).status(), 200);
  assert.equal((await mech.goto(brUrl)).status(), 404);
  assert.equal((await pto.goto(BASE + "/briefings")).status(), 404);

  // 10. СИЗ: подстраницы Склад / Выдать / Журнал / Приход; позиция с остатком, выдача под подпись, больше остатка выдать нельзя
  // Всё делается на списке склада: «Добавить» и «Выдать» открывают всплывающие окна
  await subtb.goto(BASE + "/ppe/receive");
  await subtb.waitForURL(/\/ppe(\?|$)/);
  const addForm = subtb.locator("#m-ppe-add form");
  await subtb.waitForSelector("#m-ppe-add[open]");
  await addForm.locator('input[name="name"]').fill("Каска защитная");
  await addForm.locator('input[name="qty"]').fill("10");
  await addForm.locator('input[name="minQty"]').fill("8");
  await addForm.locator("button.submit").click();
  await subtb.waitForSelector(".stock-list li:has-text('Каска защитная')");
  await subtb.waitForFunction(() => !document.querySelector("dialog[open]"));
  await subtb.locator(".stock-list li", { hasText: "Каска защитная" }).locator("button", { hasText: "Выдать" }).click();
  const issueForm = subtb.locator("#m-ppe-issue form");
  assert.notEqual(await issueForm.locator("select").inputValue(), "");
  await issueForm.locator('input[name="qty"]').fill("50");
  await issueForm.locator('input[name="recipientName"]').fill("Работник Первый");
  await sign(subtb);
  await issueForm.locator("button.submit").click();
  await subtb.waitForSelector("text=На складе меньше, чем вы выдаёте");
  await issueForm.locator('input[name="qty"]').fill("3");
  await issueForm.locator("button.submit").click();
  await subtb.waitForFunction(() => !document.querySelector("dialog[open]"));
  await subtb.goto(BASE + "/ppe/journal");
  await subtb.waitForSelector(".stock-list li:has-text('Работник Первый')");
  await subtb.goto(BASE + "/ppe");
  const row = await subtb.locator("tr", { hasText: "Каска защитная" }).first().textContent();
  assert.match(row, /10\s*3\s*—\s*—\s*7/);
  assert.match(row, /Мало/);
  await subtb.screenshot({ path: path.join(SHOTS, "7-ppe.png"), fullPage: true });
  // Списание с причиной, передача субподрядчику на срок и возврат: остаток сходится
  await subtb.goto(BASE + "/ppe/writeoff");
  await subtb.click('main button:has-text("Списать")');
  const wo = subtb.locator("#m-ppe-writeoff");
  await wo.locator('select[name="ppeId"]').selectOption({ index: 1 });
  await wo.locator('input[name="qty"]').fill("1");
  await wo.locator('label.opt:has(input[value="DISPOSAL"])').click();
  await wo.locator("button.submit").click();
  await subtb.waitForSelector(".stock-list li:has-text('Утилизация')");
  await subtb.goto(BASE + "/ppe/lend");
  await subtb.click('main button:has-text("Передать")');
  const ln = subtb.locator("#m-ppe-lend");
  await ln.locator('select[name="ppeId"]').selectOption({ index: 1 });
  await ln.locator('input[name="qty"]').fill("2");
  await ln.locator('select[name="toOrgId"]').selectOption({ label: "ИП «Гара»" });
  await ln.locator('input[name="recipientName"]').fill("Мастер участка");
  await ln.locator('input[name="dateTo"]').fill("2099-12-31");
  await ln.locator('textarea[name="note"]').fill("Каски на время ремонта");
  await ln.locator("button.submit").click();
  await subtb.waitForSelector(".stock-list li:has-text('Мастер участка')");
  let ppeRow = await subtb.goto(BASE + "/ppe").then(() => subtb.locator("tr", { hasText: "Каска защитная" }).first().textContent());
  assert.match(ppeRow, /10\s*3\s*2\s*1\s*4/);
  await subtb.goto(BASE + "/ppe/lend");
  await subtb.click(".stock-list a.sl-link");
  await subtb.click('.qa button:has-text("Вернуть")');
  await subtb.click("#m-lend-return button.submit");
  await subtb.waitForSelector(".mini-list :text('+2')");
  ppeRow = await subtb.goto(BASE + "/ppe").then(() => subtb.locator("tr", { hasText: "Каска защитная" }).first().textContent());
  assert.match(ppeRow, /10\s*3\s*—\s*1\s*6/);
  // Правка выдачи и удаление списания: остаток возвращается как было
  await subtb.goto(BASE + "/ppe/journal");
  await subtb.locator('a[href^="/ppe/move/"]').first().click();
  await subtb.waitForURL(/\/ppe\/move\/\d+/);
  await subtb.click('.qa button:has-text("Изменить")');
  await subtb.fill('#m-move-edit input[name="qty"]', "2");
  await subtb.click("#m-move-edit button.submit");
  await subtb.waitForSelector(".toast");
  await subtb.waitForFunction(() => !document.querySelector("dialog[open]"));
  await subtb.waitForSelector(".kv-list :text('2 шт')");
  await subtb.goto(BASE + "/ppe/writeoff");
  await subtb.locator('.stock-list a[href^="/ppe/move/"]').first().click();
  await subtb.waitForURL(/\/ppe\/move\/\d+/);
  await subtb.click('.qa button:has-text("Удалить")');
  await subtb.click("#m-move-del button.btn.danger");
  await subtb.waitForURL(/removed=1/);
  ppeRow = await subtb.goto(BASE + "/ppe").then(() => subtb.locator("tr", { hasText: "Каска защитная" }).first().textContent());
  assert.match(ppeRow, /10\s*2\s*—\s*—\s*8/);
  await tb.goto(BASE + "/ppe");
  assert.match(await tb.textContent("main"), /Каска защитная/);
  await mech.goto(BASE + "/ppe");
  assert.doesNotMatch(await mech.textContent("main"), /Каска защитная/);
  for (const sub of ["", "/issue", "/journal", "/receive"])
    assert.equal((await pto.goto(BASE + "/ppe" + sub)).status(), 404);

  // 11. Акт о нарушении: составляет ТБ, работник и представитель расписываются, чужие не видят
  await tb.goto(url + "/act");
  await tb.fill('input[name="violatorName"]', "Сидоров Пётр");
  await tb.fill('input[name="violatorPosition"]', "монтажник");
  await sign(tb);
  await tb.click("button.btn.wide");
  await tb.waitForSelector(".paper");
  const paper = await tb.textContent(".paper");
  assert.match(paper, /Товарищество с ограниченной ответственностью «AVC Production»/);
  assert.match(paper, /Сидоров Пётр, монтажник, ТОО «ГидТек»/);
  const vForm = tb.locator("form", { has: tb.locator('textarea[name="explanation"]') });
  await vForm.locator("textarea").fill("Снял привязь на время перехода");
  await vForm.locator("canvas").scrollIntoViewIfNeeded();
  await sign(tb);
  await vForm.locator("button.btn.wide").click();
  await tb.waitForSelector(".paper:has-text('Снял привязь')");
  await sub.goto(url + "/act");
  const rForm = sub.locator("form", { has: sub.locator('input[name="repName"]') });
  assert.ok(await rForm.locator('input[name="repName"]').inputValue());
  await sign(sub);
  await rForm.locator("button.btn.wide").click();
  await sub.waitForSelector(".paper .signrow >> nth=2 >> img");
  assert.equal(await sub.locator("canvas").count(), 0);
  await tb.goto(url + "/act");
  assert.equal(await tb.locator(".paper img").count(), 3);
  await tb.screenshot({ path: path.join(SHOTS, "8-act.png"), fullPage: true });
  assert.equal((await mech.goto(url + "/act")).status(), 404);

  // 12. Заявки на огневые: субподрядчик подаёт, ТБ видит сводку, другие организации не видят
  await sub.goto(BASE + "/hotworks?tab=new");
  await sub.fill('input[name="place"]', "Р-н УПВ, а/д № 15");
  await sub.fill('input[name="responsible"]', "Исайкин");
  await sub.locator("form", { has: sub.locator('input[name="place"]') }).locator("button.btn.wide").click();
  await sub.waitForSelector(".hw-card:has-text('Исайкин')");
  await tb.goto(BASE + "/hotworks");
  const hot = await tb.textContent(".paper");
  assert.match(hot, /Сведения о месте проведения огневых и газоопасных работ/);
  assert.match(hot, /О\.Р\..*ТОО «ГидТек».*08\.00.*Исайкин/s);
  await tb.screenshot({ path: path.join(SHOTS, "9-hotworks.png"), fullPage: true });
  await mech.goto(BASE + "/hotworks");
  assert.doesNotMatch(await mech.textContent(".paper"), /Исайкин/);
  assert.equal((await pto.goto(BASE + "/hotworks")).status(), 404);
  await tb.locator(".hw-card .hw-cancel").click();
  await tb.waitForSelector("text=На эту дату заявок нет");

  // 13. Линейный руководитель подрядчика: видит предписания своей организации и свой профиль с коллегами
  const submaster = await session("submaster");
  assert.equal((await submaster.goto(url)).status(), 200);
  // Подрядчик начинает со своих предписаний; на телефоне остальные разделы в «⋯» наверху, профиль в нижней панели
  await submaster.goto(BASE + "/");
  assert.match(await submaster.textContent("main h1"), /Мои предписания/);
  await submaster.click(".mtop-end button.mtop-ib");
  await submaster.click('.sheet a[href="/hotworks"]');
  await submaster.waitForURL(BASE + "/hotworks");
  assert.equal(await submaster.locator(".sheet").count(), 0);
  await submaster.click('.tabbar a[href="/profile"]');
  await submaster.waitForURL(BASE + "/profile");
  const prof = await submaster.textContent("main");
  assert.match(prof, /Линейный руководитель\s*ТОО «ГидТек»/);
  assert.match(prof, /Сотрудники моей организации/);
  assert.match(prof, /ТБ подрядчика \(пример\)/);
  await submaster.screenshot({ path: path.join(SHOTS, "10-profile.png"), fullPage: true });
  assert.equal((await submaster.goto(BASE + "/lists")).status(), 404);
  await pto.goto(BASE + "/profile");
  assert.doesNotMatch(await pto.textContent("main"), /Сотрудники моей организации/);

  // 14. Реестр инструкций: ТБ только загружает файл, карточка и пункты заполняются из текста
  const pdf = path.join(SHOTS, "ipb.pdf");
  {
    const p = await (await browser.newContext()).newPage();
    await p.setContent(`<meta charset="utf-8"><body style="font:14px Arial;margin:40px">
      <p>УТВЕРЖДАЮ</p><p>Главный инженер ТОО «AVC Production»</p><p>«01» марта 2025 г.</p>
      <p>ИПБ-007-2025</p><p>ИНСТРУКЦИЯ О МЕРАХ ПОЖАРНОЙ БЕЗОПАСНОСТИ</p><p>НА УСТАНОВКАХ</p>
      <p>Редакция 2</p><p>Срок пересмотра: 01.01.2026</p>
      <p>1. Общие требования пожарной безопасности</p>
      <p>1.1. Курение разрешается только в специально отведённых местах, обозначенных знаком «Место для курения».</p>
      <p>1.2. Огнетушители размещаются на пожарных щитах и проверяются ежеквартально.</p>
      <p>2.1. Огневые работы ведутся только по наряду-допуску. Пожарная безопасность прежде всего.</p></body>`);
    await p.pdf({ path: pdf });
    await p.close();
  }
  const tbDesk = await session("tb", { width: 1440, height: 900 });
  await tbDesk.goto(BASE + "/docs");
  await tbDesk.waitForSelector("text=В базе пока нет документов");
  await tbDesk.screenshot({ path: path.join(SHOTS, "11-docs-empty.png"), fullPage: true });
  await tbDesk.goto(BASE + "/docs/new");
  await tbDesk.screenshot({ path: path.join(SHOTS, "12-doc-new.png"), fullPage: true });
  await tbDesk.click("button.btn.wide"); // без файла и ссылки не сохраняется
  await tbDesk.waitForSelector("text=Приложите файл документа");
  await tbDesk.setInputFiles('input[name="file"]', pdf);
  await tbDesk.click("button.btn.wide");
  await tbDesk.waitForURL(/\/docs\/\d+\?added=1$/);
  const docUrl = tbDesk.url().replace(/\?.*$/, "");
  const added = await tbDesk.textContent("main");
  assert.match(added, /Карточка заполнена из файла/);
  assert.match(added, /ИПБ-007-2025/);
  assert.match(added, /Инструкция о мерах пожарной безопасности на установках/);
  assert.match(added, /ТОО «AVC Production»/);
  assert.match(added, /Пожарная безопасность/);
  assert.match(added, /Пора пересмотреть/);
  assert.ok((await tbDesk.locator(".clist li").count()) >= 3);
  const fileHref = await tbDesk.getAttribute("a.doc-open", "href");
  const fileRes = await tbDesk.request.get(BASE + fileHref);
  assert.equal(fileRes.status(), 200);
  assert.equal(fileRes.headers()["content-type"], "application/pdf");
  // Новая редакция: прежний файл в истории
  await tbDesk.goto(docUrl + "/edit");
  await tbDesk.fill('input[name="edition"]', "ред. 3");
  await tbDesk.fill('input[name="reviewOn"]', "2029-01-01");
  await tbDesk.setInputFiles('input[name="file"]', pdf);
  await tbDesk.locator(".form-actions .btn.submit").click();
  await tbDesk.waitForURL(/\/docs\/\d+(\?|$)/);
  await tbDesk.waitForSelector(".toast:has-text('Прежняя редакция перенесена в историю')");
  await tbDesk.reload();
  assert.match(await tbDesk.textContent(".timeline"), /Редакция 2/);
  assert.doesNotMatch(await tbDesk.textContent("main"), /Пора пересмотреть/);
  await tbDesk.screenshot({ path: path.join(SHOTS, "13-doc.png"), fullPage: true });
  // Второй документ ссылкой, в другом разделе
  await tbDesk.goto(BASE + "/docs/new");
  await tbDesk.locator(".chip", { hasText: "Охрана труда" }).click();
  await tbDesk.click("details:has(input[name=link]) > summary");
  await tbDesk.fill('input[name="title"]', "ИОТ-015-2024 Инструкция по охране труда при работах на высоте");
  await tbDesk.fill('input[name="link"]', "https://example.com/iot-015.pdf");
  await tbDesk.click("button.btn.wide");
  await tbDesk.waitForURL(/\/docs\/\d+\?added=1$/);
  await tbDesk.goto(BASE + "/docs");
  assert.equal(await tbDesk.locator(".list li").count(), 2);
  await tbDesk.screenshot({ path: path.join(SHOTS, "14-docs.png"), fullPage: true });
  await tbDesk.goto(BASE + "/docs?q=огнетушит");
  assert.equal(await tbDesk.locator(".list li").count(), 1);
  // Пункты инструкций подтягиваются в предписание по описанию нарушения
  await tbDesk.goto(BASE + "/items/new");
  await tbDesk.selectOption('select[name="categoryId"]', { label: "Пожарная безопасность" });
  await tbDesk.fill('textarea[name="description"]', "Курение рабочих возле резервуара");
  await tbDesk.waitForSelector(".cpick-row");
  assert.match(await tbDesk.textContent(".cpick-row"), /п\. 1\.1 · ИПБ-007-2025/);
  await tbDesk.locator(".cpick-row").first().click();
  assert.match(await tbDesk.textContent(".cpick-card"), /ИПБ-007-2025 п\. 1\.1/);
  assert.match(await tbDesk.inputValue('textarea[name="measures"]'), /ИПБ-007-2025 п\. 1\.1/);
  await tbDesk.locator(".basis-pick select").selectOption("ИОТ-015-2024 «Инструкция по охране труда при работах на высоте»");
  assert.match(await tbDesk.inputValue('textarea[name="basis"]'), /ИОТ-015-2024/);
  // Читают все, пополняет только ТБ
  await pto.goto(docUrl);
  assert.match(await pto.textContent("main"), /ИПБ-007-2025/);
  assert.equal(await pto.locator("details").count(), 0);
  assert.ok((await pto.locator(".clist li").count()) >= 3);
  assert.equal((await pto.goto(BASE + "/docs/new")).status(), 404);
  await submaster.goto(BASE + "/docs");
  assert.equal(await submaster.locator(".list li").count(), 2);
  await submaster.screenshot({ path: path.join(SHOTS, "15-docs-phone.png"), fullPage: true });

  await browser.close();
  console.log("e2e ok");
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
