import assert from "node:assert/strict";
import { exercisePaste } from "./workspace.mjs";
import { pick, inBounds } from "./menus.mjs";
import { chromium } from "playwright-core";
const browser = await chromium.launch({
  channel: process.env.BROWSER || "msedge",
});
const base = process.env.BASE_URL || "http://127.0.0.1:4173/";
const errors = [];
try {
  const page = await browser.newPage({
    viewport: { width: 1366, height: 768 },
  });
  page.setDefaultTimeout(8000);
  page.on("pageerror", (e) => errors.push(e.message));
  const btn = (name) => page.getByRole("button", { name, exact: true }).first();
  const ready = () => page.getByText("共 23 条记录").waitFor();
  await page.goto(base);
  await exercisePaste(page);
  await btn("编辑").click();
  await page.locator('[data-pos="0:0"]').dblclick();
  const input = page.locator("td input:not([type=checkbox])");
  await input.fill("持久化测试");
  await input.press("Enter");
  await page.getByText("更改已保存").waitFor();
  await page.reload();
  await ready();
  await page.getByText("持久化测试").waitFor();
  await page.getByText("只读预览").waitFor();
  await btn("编辑").click();
  await btn("新增记录").click();
  await page.locator("dialog input").first().fill("TEST-123");
  await btn("保存记录").click();
  await page.getByText("共 24 条记录").waitFor();
  await page.locator("input[type=search]").fill("TEST-123");
  await page.getByText("TEST-123").waitFor();
  await btn("记录详情").click();
  page.once("dialog", (d) => d.accept());
  await btn("删除记录").click();
  await page.getByText("暂无匹配记录").waitFor();
  await page.locator("input[type=search]").fill("");
  await ready();
  await btn("图表").click();
  await page.locator("canvas").first().waitFor();
  await btn("卡片").click();
  await page.locator(".cards button").first().click();
  await btn("关闭").click();
  await btn("表格").click();
  for (const width of [320, 375, 430, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 760 });
    assert.ok(
      await page.evaluate(
        () =>
          document.documentElement.scrollWidth <= innerWidth &&
          document.querySelector("footer").getBoundingClientRect().bottom <=
            innerHeight + 1,
      ),
      "overflow " + width,
    );
  }
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await page.context().setOffline(true);
  await page.reload();
  await ready();
  await page.context().setOffline(false);
  await btn("设置").click();
  await btn("清理缓存").click();
  await ready();
  await page.getByText("持久化测试").waitFor();
  await btn("新建数据表").click();
  await page.getByLabel("表名", { exact: true }).fill("T2");
  await btn("创建表").click();
  await page.getByRole("heading", { name: "T2" }).waitFor();
  await page.reload();
  await page.getByRole("heading", { name: "T2" }).waitFor();
  await btn("连接数据库").click();
  await btn("SQLite").click();
  await btn("新建数据库").click();
  await btn("连接并打开").click();
  await page.getByRole("heading", { name: "未命名表格" }).waitFor();
  await btn("编辑").click();
  await btn("新增记录").click();
  await page.getByLabel("名称", { exact: true }).fill("第一条");
  await btn("保存记录").click();
  await page.getByText("第一条").waitFor();
  const tabs = page.locator(".tabs > div");
  assert.equal(await tabs.count(), 1);
  await btn("新建数据表").click();
  await btn("高级设置").click();
  await page.getByLabel("表名", { exact: true }).fill('测试 "表"');
  await page.getByLabel("字段名 2").fill("姓名");
  await btn("创建表").click();
  await page.getByRole("heading", { name: '测试 "表"' }).waitFor();
  await btn("表结构").click();
  await page.getByLabel("字段名 1").fill("金额");
  await pick(page, "字段类型 1", "REAL");
  await page
    .locator("dialog")
    .getByRole("button", { name: "添加字段" })
    .click();
  await page.locator("th").getByText("金额").waitFor();
  await btn("表结构").click();
  await pick(page, "操作", "重命名字段");
  await pick(page, "选择字段", "金额");
  await page.getByLabel("新字段名").fill("价格");
  await btn("重命名字段").click();
  await page.locator("th").getByText("价格").waitFor();
  await btn("表结构").click();
  await pick(page, "操作", "删除字段");
  await pick(page, "选择字段", "价格");
  assert.equal(await btn("删除字段").isDisabled(), true);
  await page.getByLabel("确认删除").fill("价格");
  await btn("删除字段").click();
  await page.locator("dialog").waitFor({ state: "hidden" });
  await btn("表结构").click();
  await pick(page, "操作", "重命名表");
  await page.getByLabel("新表名").fill("已改名");
  await btn("重命名表").click();
  await page.getByRole("heading", { name: "已改名" }).waitFor();
  await page.reload();
  await page.getByRole("heading", { name: "已改名" }).waitFor();
  await page.locator("th").getByText("姓名").waitFor();
  assert.equal(await page.locator("th").getByText("价格").count(), 0);
  await btn("UI-Test").click();
  await page.getByRole("heading", { name: "T2" }).waitFor();
  assert.equal(await tabs.count(), 2);
  assert.equal(await tabs.getByText("已改名").count(), 0);
  await tabs.first().click({ button: "right" });
  await page.getByRole("menuitem", { name: "关闭其他标签页" }).click();
  await ready();
  assert.equal(await tabs.count(), 1);
  await btn("T2").click();
  await tabs.last().click({ button: "right" });
  await page.getByRole("menuitem", { name: "关闭标签页" }).click();
  await ready();
  await btn("标签页菜单").click();
  await page.getByRole("menuitem", { name: "关闭全部标签页" }).click();
  await page.getByText("没有打开的标签页").waitFor();
  await page.reload();
  await page.getByText("没有打开的标签页").waitFor();
  await btn("SQLite").click();
  await page.getByRole("heading", { name: "已改名" }).waitFor();
  assert.equal(await tabs.count(), 2);
  await btn("表结构").click();
  await pick(page, "操作", "删除表");
  await page.getByLabel("确认删除").fill("已改名");
  await btn("删除表").click();
  await page.getByText("第一条").waitFor();
  assert.equal(await tabs.count(), 1);
  // Mock only the provider origin. No test tokens leave this browser.
  let emptyTurso = true,
    createdSQL = "";
  await page.route("https://mock.turso.io/**", (route) => {
    if (route.request().headers().authorization !== "Bearer fake-db-token")
      return route.fulfill({
        status: 401,
        headers: { "access-control-allow-origin": "*" },
        body: "Invalid token",
      });
    const requests = route.request().postDataJSON()?.requests || [];
    const results = requests.map(({ type, stmt }) => {
      if (type === "close") return { type: "ok", response: { type: "close" } };
      const sql = stmt.sql;
      if (sql.startsWith("CREATE TABLE")) {
        createdSQL = sql;
        emptyTurso = false;
        return {
          type: "ok",
          response: {
            type: "execute",
            result: {
              cols: [],
              rows: [],
              affected_row_count: 0,
              last_insert_rowid: null,
            },
          },
        };
      }
      const row = sql.includes("sqlite_schema")
        ? { name: "tasks" }
        : sql.includes("PRAGMA")
          ? { name: "title", type: "TEXT", pk: 1 }
          : sql.includes("count(*)")
            ? { n: 1 }
            : { title: "Turso 模拟记录" };
      const result = {
        cols: Object.keys(row).map((name) => ({ name })),
        rows: [
          Object.values(row).map((v) => ({
            type: typeof v === "number" ? "integer" : "text",
            value: String(v),
          })),
        ],
        affected_row_count: 0,
        last_insert_rowid: null,
      };
      if (emptyTurso && sql.includes("sqlite_schema")) result.rows = [];
      return { type: "ok", response: { type: "execute", result } };
    });
    return route.fulfill({
      headers: { "access-control-allow-origin": "*" },
      json: { baton: null, results },
    });
  });
  await btn("连接数据库").click();
  await btn("Turso").click();
  await page.locator("[name=url]").fill("libsql://mock.turso.io");
  await page.locator("[name=token]").fill("fake-db-token");
  await btn("连接并打开").click();
  await page.getByText("已连接，暂无可显示的普通表").waitFor();
  await page
    .locator("main")
    .getByRole("button", { name: "新建数据表" })
    .click();
  await page.getByLabel("表名", { exact: true }).fill("tasks");
  await btn("创建表").click();
  await page.getByRole("heading", { name: "tasks" }).waitFor();
  assert.match(
    createdSQL,
    /CREATE TABLE "tasks"[\s\S]*"_id" INTEGER PRIMARY KEY AUTOINCREMENT[\s\S]*"名称" TEXT/,
  );
  await page.reload();
  assert.equal(await page.locator("[name=pass]").count(), 0);
  await page
    .getByText("Turso 模拟记录")
    .waitFor()
    .catch(async (e) => {
      console.log(await page.locator(".error").allTextContents());
      throw e;
    });
  assert.equal(
    await page.evaluate(async () => {
      const db = await new Promise((resolve) => {
        const req = indexedDB.open("freedb.workspace");
        req.onsuccess = () => resolve(req.result);
      });
      const rows = await new Promise((resolve) => {
        const req = db.transaction("sources").objectStore("sources").getAll();
        req.onsuccess = () => resolve(req.result);
      });
      db.close();
      const s = rows.find((r) => r.kind === "Turso");
      return (
        s.saved.key.extractable === false &&
        s.saved.data instanceof ArrayBuffer &&
        !JSON.stringify(s).includes("fake-db-token")
      );
    }),
    true,
  );
  await page
    .locator(".source")
    .filter({ hasText: "Turso" })
    .locator(".icon")
    .click();
  await btn("更换 Token").click();
  assert.equal(await page.locator("[name=token]").inputValue(), "");
  await page.locator("[name=token]").fill("invalid-token");
  await btn("连接并打开").click();
  await page.locator("dialog .error").waitFor();
  await page.reload();
  await page.getByText("Turso 模拟记录").waitFor();
  // Simulate a pre-0.2.1 connection protected by a local password.
  await page.evaluate(async () => {
    const encode = (s) => new TextEncoder().encode(s);
    const salt = crypto.getRandomValues(new Uint8Array(16)),
      iv = crypto.getRandomValues(new Uint8Array(12));
    const pass = await crypto.subtle.importKey(
      "raw",
      encode("local-test-only"),
      "PBKDF2",
      false,
      ["deriveKey"],
    );
    const k = await crypto.subtle.deriveKey(
      { name: "PBKDF2", salt, hash: "SHA-256", iterations: 600000 },
      pass,
      { name: "AES-GCM", length: 256 },
      false,
      ["encrypt"],
    );
    const data = await crypto.subtle.encrypt(
      { name: "AES-GCM", iv },
      k,
      encode("fake-db-token"),
    );
    const db = await new Promise((resolve) => {
      const req = indexedDB.open("freedb.workspace");
      req.onsuccess = () => resolve(req.result);
    });
    await new Promise((resolve, reject) => {
      const tx = db.transaction("sources", "readwrite"),
        store = tx.objectStore("sources"),
        req = store.getAll();
      req.onsuccess = () => {
        const source = req.result.find((s) => s.kind === "Turso");
        delete source.saved;
        store.put({ ...source, vault: { iv, salt, data } });
      };
      tx.oncomplete = resolve;
      tx.onabort = reject;
    });
    db.close();
  });
  await page.reload();
  await page.locator("[name=pass]").fill("local-test-only");
  await btn("连接并打开").click();
  await page.getByText("Turso 模拟记录").waitFor();
  await page.reload();
  await page.getByText("Turso 模拟记录").waitFor();
  await page
    .locator(".source")
    .filter({ hasText: "Turso" })
    .locator(".icon")
    .click();
  await btn("忘记加密凭证").click();
  await page.reload();
  await page.locator("[name=token]").waitFor();
  const phone = await browser.newPage({
    viewport: { width: 375, height: 812 },
    hasTouch: true,
    isMobile: true,
  });
  phone.setDefaultTimeout(8000);
  phone.on("pageerror", (e) => errors.push(e.message));
  await phone.goto(base);
  await exercisePaste(phone);
  await phone.getByRole("button", { name: "编辑", exact: true }).tap();
  const firstCell = phone.locator('[data-pos="0:0"]');
  const box = await firstCell.boundingBox();
  const touch = await phone.context().newCDPSession(phone);
  for (let i = 0; i <= 6; i++) {
    await touch.send("Input.dispatchTouchEvent", {
      type: i === 0 ? "touchStart" : i === 6 ? "touchEnd" : "touchMove",
      touchPoints:
        i === 6 ? [] : [{ x: box.x + box.width - 10 - i * 18, y: box.y + 20 }],
    });
  }
  assert.equal(await phone.locator("td.picked").count(), 0);
  await firstCell.tap();
  await phone.locator("td.picked").waitFor();
  await phone.getByLabel("添加字段", { exact: true }).tap();
  await phone.locator("dialog [name=name]").fill("截止日");
  const display = phone.getByRole("button", { name: "显示类型" });
  for (const [width, height] of [
    [320, 480],
    [667, 320],
  ]) {
    await phone.setViewportSize({ width, height });
    await display.tap();
    await inBounds(phone.locator(".typeSheet .pickMenu"));
    await phone.getByRole("option", { name: "JSON", exact: true }).tap();
    await display.tap();
    await phone.getByLabel("关闭类型选择").tap();
    assert.equal(await display.getAttribute("data-value"), "JSON");
    assert.equal(
      await phone.locator("dialog [name=name]").inputValue(),
      "截止日",
    );
  }
  await phone.setViewportSize({ width: 375, height: 812 });
  await display.tap();
  await inBounds(phone.locator(".typeSheet .pickMenu"));
  assert.deepEqual(await phone.getByRole("option").allTextContents(), [
    "文本",
    "长文本",
    "数字",
    "货币",
    "百分比",
    "进度",
    "评分",
    "单选",
    "多选",
    "复选框",
    "日期",
    "时间戳",
    "使用者",
    "邮箱",
    "链接",
    "JSON",
  ]);
  await phone.getByRole("option", { name: "日期", exact: true }).tap();
  await phone.locator("dialog .primary").tap();
  await phone.locator("th").getByText("截止日").tap();
  assert.equal(await display.getAttribute("data-value"), "日期");
  await phone.getByLabel("关闭", { exact: true }).tap();
  await phone.getByRole("button", { name: "表结构" }).tap();
  await phone.getByLabel("字段名 1").fill("价格");
  await phone.getByLabel("字段类型 1").tap();
  await inBounds(phone.locator(".typeSheet .pickMenu"));
  await phone.getByRole("option", { name: "REAL" }).tap();
  assert.match(await phone.locator("dialog pre").innerText(), /"价格" REAL/);
  await phone.getByLabel("关闭", { exact: true }).tap();
  await firstCell.scrollIntoViewIfNeeded();
  await phone.getByLabel("填充模式").tap();
  await inBounds(phone.locator(".pickMenu"));
  await phone.getByRole("option", { name: "工作日", exact: true }).tap();
  assert.equal(
    await phone.getByLabel("填充模式").getAttribute("data-value"),
    "工作日",
  );
  await phone.getByRole("button", { name: "预览", exact: true }).tap();
  await phone.getByLabel("每页条数").tap();
  const bounds = await phone.locator(".pickMenu").boundingBox();
  assert.ok(
    bounds.x >= 0 &&
      bounds.x + bounds.width <= 375 &&
      bounds.y >= 0 &&
      bounds.y + bounds.height <= 812,
  );
  await phone.getByRole("option", { name: "10 条 / 页", exact: true }).tap();
  await phone.getByText("1 / 3", { exact: true }).waitFor();
  await phone.locator("td").nth(1).tap();
  await phone.getByRole("heading", { name: "记录详情" }).waitFor();
  await phone.getByLabel("关闭", { exact: true }).tap();
  await phone.getByLabel("数据库列表").tap();
  await phone.locator(".branch").getByText("T1").tap();
  await phone.getByText("共 23 条记录").waitFor();
  assert.deepEqual(errors, []);
  console.log(
    "SQLite CRUD + schema changes, isolated tabs and close menu, restore, search, charts, cards, responsive layouts, offline, cleanup, mocked Turso creation, vault unlock and mobile touch passed",
  );
} finally {
  await browser.close();
}
