import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import init from "sql.js";
import { pick } from "./menus.mjs";
const SQL = await init(),
  db = new SQL.Database();
db.run(
  `CREATE TABLE T(_id INTEGER PRIMARY KEY,日期 DATE NOT NULL,名称 TEXT NOT NULL UNIQUE,数值 REAL NOT NULL,状态 TEXT NOT NULL DEFAULT '待付款')`,
);
const browser = await chromium.launch({
  channel: process.env.BROWSER || "msedge",
});
const page = await browser.newPage({ viewport: { width: 960, height: 780 } });
page.setDefaultTimeout(5000);
const btn = (name) => page.getByRole("button", { name, exact: true }).first();
const cell = (x, y = 0) => page.locator(`[data-pos="${x}:${y}"]`);
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
async function enter(x, y, s, key = "Enter") {
  await cell(x, y).dblclick();
  const input = cell(x, y).locator("input");
  await input.fill(s);
  await input.press(key);
}
try {
  await page.goto(process.env.BASE_URL || "http://127.0.0.1:4173/");
  await btn("SQLite").click();
  await page
    .locator("dialog input[type=file]")
    .setInputFiles({
      name: "test.sqlite",
      mimeType: "application/octet-stream",
      buffer: Buffer.from(db.export()),
    });
  await btn("连接并打开").click();
  await btn("编辑").click();
  await cell(0).click();
  await page.getByLabel("输入日期").fill("2025-02-29");
  await btn("确定").click();
  await page.getByText(/请输入有效日期/).waitFor();
  await page.getByLabel("输入日期").fill("12/27");
  await btn("确定").click();
  await enter(1, 0, "sample");
  await btn("提交草稿").click();
  await page.getByText("请填写「数值」").waitFor();
  await page.getByText("共 0 条记录").waitFor();
  await enter(2, 0, "12.5", "Control+Enter");
  await page.getByText("共 1 条记录").waitFor();
  assert.match(await cell(0).innerText(), /-12-27/);
  assert.equal(await cell(3).innerText(), "待付款");
  await page.locator("th").getByText("日期").click();
  await pick(page, "新增默认日期", "今天");
  await pick(page, "日期显示", "MM-DD");
  await btn("保存设置").click();
  await enter(1, 1, "sample");
  await enter(2, 1, "13");
  await btn("提交草稿").click();
  await page.getByText(/UNIQUE/).waitFor();
  assert.equal(await cell(2, 1).innerText(), "13");
  await enter(1, 1, "next");
  await btn("提交草稿").click();
  await page.getByText("共 2 条记录").waitFor();
  assert.equal(await cell(0).innerText(), "12-27");
  await btn("新增记录").click();
  await page.locator("dialog button.outline").first().click();
  await btn("昨天").click();
  await btn("关闭").click();
  const nav = page.locator(".viewBar nav");
  const bounds = await btn("表格").boundingBox();
  await page.mouse.move(bounds.x + bounds.width - 3, bounds.y + 15);
  await page.mouse.down();
  await page.mouse.move(bounds.x + 172, bounds.y + 15, { steps: 10 });
  await page.mouse.up();
  assert.ok((await btn("表格").boundingBox()).width > 165);
  const dest = await btn("看板").boundingBox();
  await page.mouse.move(bounds.x + 25, bounds.y + 15);
  await page.mouse.down();
  await page.mouse.move(dest.x + dest.width - 8, dest.y + 15, { steps: 14 });
  await page.mouse.up();
  await page.waitForFunction(
    () => document.querySelector(".viewBar nav button")?.innerText === "卡片",
  );
  await page.reload();
  await page.getByText("共 2 条记录").waitFor();
  assert.equal((await nav.locator("button").allInnerTexts())[2], "表格");
  await page.setViewportSize({ width: 360, height: 700 });
  await btn("向右滚动视图").click();
  await page.waitForFunction(
    () => document.querySelector(".viewBar nav").scrollLeft > 0,
  );
  assert.deepEqual(errors, []);
  console.log(
    "Multi-field inserts, failed draft recovery, dates, view order and width passed",
  );
} catch (e) {
  console.log((await page.locator("body").innerText()).slice(-450), errors);
  throw e;
} finally {
  await browser.close();
}
