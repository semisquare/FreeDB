import assert from "node:assert/strict";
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
  const ready = () => page.getByText("共 128 条记录").waitFor();
  await page.goto(base);
  await ready();
  await btn("编辑").click();
  await page.getByText("无线降噪耳机", { exact: true }).first().dblclick();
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
  await page.getByText("共 129 条记录").waitFor();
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
  await btn("客户信息").click();
  await page.getByText("共 20 条记录").waitFor();
  await page.reload();
  await page.getByText("共 20 条记录").waitFor();
  await btn("连接数据库").click();
  await btn("SQLite").click();
  await btn("新建数据库").click();
  await btn("连接并打开").click();
  await page.getByRole("heading", { name: "任务" }).waitFor();
  await btn("编辑").click();
  await btn("新增记录").click();
  await page.getByLabel("任务名称", { exact: true }).fill("第一条");
  await btn("保存记录").click();
  await page.getByText("第一条").waitFor();
  // Mock only the provider origin. No test tokens leave this browser.
  await page.route("https://example.supabase.co/**", (route) => {
    const root = new URL(route.request().url()).pathname === "/rest/v1/";
    return route.fulfill({
      headers: {
        "access-control-allow-origin": "*",
        "content-range": "0-0/1",
        "access-control-expose-headers": "Content-Range",
      },
      json: root
        ? {
            definitions: {
              tasks: {
                properties: {
                  id: {
                    format: "integer",
                    description: "Note: This is a Primary Key.<pk/>",
                  },
                  title: { format: "text" },
                },
              },
            },
          }
        : [{ id: 1, title: "模拟云端记录" }],
    });
  });
  await btn("连接数据库").click();
  await btn("Supabase").click();
  await page.locator("[name=url]").fill("https://example.supabase.co");
  await page.locator("[name=token]").fill("sb_publishable_test");
  await page.locator("[name=pass]").fill("local-test-only");
  await btn("连接并打开").click();
  await page.getByText("模拟云端记录").waitFor();
  await page.reload();
  await page.locator("[name=pass]").fill("local-test-only");
  await btn("连接并打开").click();
  await page.getByText("模拟云端记录").waitFor();
  let emptyTurso = true;
  await page.route("https://mock.turso.io/**", (route) => {
    const requests = route.request().postDataJSON()?.requests || [];
    const results = requests.map(({ type, stmt }) => {
      if (type === "close") return { type: "ok", response: { type: "close" } };
      const sql = stmt.sql;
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
  emptyTurso = false;
  await btn("刷新表列表").click();
  await page
    .getByText("Turso 模拟记录")
    .waitFor()
    .catch(async (e) => {
      console.log(await page.locator(".error").allTextContents());
      throw e;
    });
  const phone = await browser.newPage({
    viewport: { width: 375, height: 812 },
    hasTouch: true,
    isMobile: true,
  });
  phone.setDefaultTimeout(8000);
  await phone.goto(base);
  await phone.getByText("共 128 条记录").waitFor();
  await phone.locator("td").nth(1).tap();
  await phone.getByRole("heading", { name: "记录详情" }).waitFor();
  await phone.getByLabel("关闭", { exact: true }).tap();
  await phone.getByLabel("数据库列表").tap();
  await phone.getByText("商品目录").tap();
  await phone.getByText("共 12 条记录").waitFor();
  assert.deepEqual(errors, []);
  console.log(
    "SQLite CRUD + creation, restore, search, charts, cards, responsive layouts, offline, cleanup, mocked Supabase and Turso, vault unlock and mobile touch passed",
  );
} finally {
  await browser.close();
}
