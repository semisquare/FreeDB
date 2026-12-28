import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import init from "sql.js";
import { createServer } from "vite";
const server = await createServer({
  server: { middlewareMode: true, hmr: false },
  appType: "custom",
  optimizeDeps: { noDiscovery: true },
});
try {
  const { mergeViews } = await server.ssrLoadModule("/src/viewConfig.ts");
  const base = {
    views: [
      { syncId: "1", name: "One" },
      { syncId: "2", name: "Two" },
    ],
  };
  const local = structuredClone(base),
    remote = structuredClone(base);
  const unexpected = async () => assert.fail("unexpected conflict");
  local.views[0].name = "First";
  remote.views[1].height = 65;
  const merged = await mergeViews("test", local, remote, base, unexpected);
  assert.equal(merged.views[0].name, "First");
  assert.equal(merged.views[1].height, 65);
  local.views.pop();
  assert.equal(
    (await mergeViews("test", local, base, base, unexpected)).views.length,
    1,
  );
  let count = 0;
  await mergeViews("test", local, remote, base, async (_, both) => {
    assert.equal(both, false);
    count++;
    return "local";
  });
  assert.equal(count, 1);
  remote.views[0].height = 80;
  const both = await mergeViews(
    "test",
    { views: [...local.views, base.views[1]] },
    remote,
    base,
    async () => "both",
  );
  assert.equal(both.views.length, 3);
  assert.equal(new Set(both.views.map((v) => v.syncId)).size, 3);
} finally {
  await server.close();
}
const SQL = await init(),
  db = new SQL.Database();
db.run(
  "CREATE TABLE First(_id INTEGER PRIMARY KEY,name TEXT); CREATE TABLE Second(_id INTEGER PRIMARY KEY,title TEXT); INSERT INTO Second VALUES(1,'unchanged')",
);
const browser = await chromium.launch({
  channel: process.env.BROWSER || "msedge",
});
const url = process.env.BASE_URL || "http://127.0.0.1:4173/";
const errors = [];
const btn = (page, name) =>
  page.getByRole("button", { name, exact: true }).first();
async function open(bytes) {
  const p = await browser.newPage({ viewport: { width: 1440, height: 980 } });
  p.setDefaultTimeout(7500);
  p.on("dialog", (d) => d.accept());
  p.on("pageerror", (e) => errors.push(e.message));
  await p.goto(url);
  await btn(p, "SQLite").click();
  await p
    .locator("dialog input[type=file]")
    .setInputFiles({
      name: "test.sqlite",
      mimeType: "application/octet-stream",
      buffer: Buffer.from(bytes),
    });
  await p.locator("dialog [name=name]").fill("Sample");
  await btn(p, "连接并打开").click();
  await btn(p, "表格").waitFor();
  return p;
}
async function sync(p, action) {
  await btn(p, "管理 Sample").click();
  await btn(p, action + "全部配置").click();
  await p
    .locator(".syncBox small")
    .first()
    .getByText(new RegExp(action + "完成 · 2 张表"))
    .waitFor();
  await btn(p, "关闭").click();
}
async function rename(p, name) {
  await btn(p, "管理视图").click();
  await p.locator("dialog [name=name]").fill(name);
  await btn(p, "重命名").click();
  await btn(p, name).waitFor();
}
async function snapshot(p) {
  await btn(p, "管理 Sample").click();
  const pending = p.waitForEvent("download");
  await btn(p, "下载数据库").click();
  const bytes = Buffer.concat(
    await (await (await pending).createReadStream()).toArray(),
  );
  await btn(p, "关闭").click();
  return bytes;
}
try {
  const p = await open(db.export());
  await rename(p, "My sheet");
  await btn(p, "收藏").click();
  await btn(p, "管理视图").click();
  await btn(p, "设为默认视图").click();
  await sync(p, "上传");
  const bytes = await snapshot(p),
    copy = new SQL.Database(bytes);
  assert.equal(
    copy.exec("SELECT title FROM Second")[0].values[0][0],
    "unchanged",
  );
  const configs = new Map(
    copy.exec("SELECT * FROM _freedb_views_v1")[0].values,
  );
  assert.equal(JSON.parse(configs.get("First")).preferred, "My sheet");
  assert.equal(JSON.parse(configs.get("Second")).views.length, 4);
  assert.deepEqual(JSON.parse(configs.get("")).stars, ["First"]);
  assert.equal(JSON.parse(configs.get("")).tabs, undefined);
  const q = await open(bytes);
  await btn(q, "表格操作 First").click();
  await btn(q, "上传全部视图").click();
  await q
    .locator(".syncBox")
    .getByText(/已保护远程配置/)
    .waitFor();
  await btn(q, "关闭").click();
  await btn(q, "表格").waitFor();
  await sync(q, "同步");
  await btn(q, "My sheet").waitFor();
  await q.locator(".goldstar").first().waitFor();
  await rename(q, "only local");
  await sync(q, "下载");
  await btn(q, "My sheet").waitFor();
  await btn(q, "管理 Sample").click();
  await q.locator(".syncBox summary").first().click();
  await q.getByRole("button", { name: /恢复同步前本机配置/ }).click();
  await q.getByText("已恢复本机配置", { exact: false }).first().waitFor();
  await btn(q, "关闭").click();
  await btn(q, "only local").waitFor();
  await btn(q, "管理 Sample").click();
  await q.locator(".syncBox summary").first().click();
  await q.getByLabel("自动双向同步").check();
  await btn(q, "关闭").click();
  await rename(q, "Auto");
  await q.evaluate(async () => {
    const db = await new Promise((resolve) => {
      const r = indexedDB.open("freedb.workspace");
      r.onsuccess = () => resolve(r.result);
    });
    const end = Date.now() + 8500;
    while (Date.now() < end) {
      const entries = await new Promise((resolve) => {
        const r = db.transaction("prefs").objectStore("prefs").getAll();
        r.onsuccess = () => resolve(r.result);
      });
      if (
        entries.find((v) => v.id.startsWith("sync/"))?.entries?.[0][1]
          .preferred === "Auto"
      ) {
        db.close();
        return;
      }
      await new Promise((r) => setTimeout(r, 150));
    }
    throw Error("Automatic sync timeout");
  });
  const auto = new SQL.Database(await snapshot(q));
  assert.equal(
    JSON.parse(
      auto.exec(
        "SELECT config FROM _freedb_views_v1 WHERE table_name='First'",
      )[0].values[0][0],
    ).preferred,
    "Auto",
  );
  assert.deepEqual(errors, []);
  console.log(
    "Sync passed: merges, deletion conflicts, unopened tables, favorites, defaults, backup, fresh device and automatic upload",
  );
} catch (e) {
  for (const context of browser.contexts())
    for (const p of context.pages())
      console.log(
        (
          await p
            .locator("body")
            .innerText({ timeout: 500 })
            .catch(() => p.url())
        ).slice(-450),
      );
  throw e;
} finally {
  await browser.close();
}
