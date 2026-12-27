import assert from "node:assert/strict";
import { exercisePaste } from "./workspace.mjs";
import { pick } from "./menus.mjs";
import { chromium } from "playwright-core";
const browser = await chromium.launch({
  channel: process.env.BROWSER || "msedge",
});
const page = await browser.newPage({ viewport: { width: 1440, height: 920 } });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.setDefaultTimeout(5000);
const btn = (name) => page.getByRole("button", { name, exact: true }).first();
const cell = (x, y) => page.locator(`[data-pos="${x}:${y}"]`);
const drag = async (a, b) => {
  const src = await a.boundingBox(),
    dest = await b.boundingBox();
  await page.mouse.move(src.x + src.width / 2, src.y + src.height / 2);
  await page.mouse.down();
  await page.mouse.move(dest.x + dest.width / 2, dest.y + dest.height / 2, {
    steps: 12,
  });
  await page.mouse.up();
};
const value = async (x, y, t) =>
  page.waitForFunction(
    ({ x, y, t }) =>
      document.querySelector(`[data-pos="${x}:${y}"]`)?.innerText.trim() === t,
    { x, y, t },
  );
try {
  await page.goto(process.env.BASE_URL || "http://127.0.0.1:4173/");
  await exercisePaste(page, { columns: true });
  await btn("新建数据表").click();
  await btn("创建表").click();
  await cell(0, 0).dblclick();
  const editor = page.locator("td input:not([type=checkbox])");
  await editor.fill("A001");
  await editor.press("Control+Enter");
  await value(0, 0, "A001");
  page.once("dialog", (d) => d.accept());
  await cell(0, 1).click();
  await cell(0, 1).evaluate((el) => {
    const clipboardData = new DataTransfer();
    clipboardData.setData("text/plain", "A002\t20\nA003\t30\nA004\t40");
    el.dispatchEvent(
      new ClipboardEvent("paste", { bubbles: true, clipboardData }),
    );
  });
  await value(0, 3, "A004");
  await cell(0, 0).click();
  await drag(page.locator(".fillDot"), cell(0, 3));
  await value(0, 3, "A001");
  await btn("撤销").click();
  await value(0, 3, "A004");
  await btn("重做").click();
  await value(0, 3, "A001");
  await btn("撤销").click();
  await value(0, 3, "A004");
  await cell(0, 1).dblclick();
  await editor.fill("A003");
  await editor.press("Enter");
  await value(0, 1, "A003");
  await drag(cell(0, 0), cell(0, 1));
  await drag(page.locator(".fillDot"), cell(0, 3));
  await value(0, 3, "A007");
  await btn("添加字段").click();
  await page.locator("[name=name]").fill("单价");
  await pick(page, "显示类型", "货币");
  await page.locator("dialog .primary").click();
  await page.locator("th").getByText("单价").waitFor();
  await btn("新建视图").click();
  await page.locator("[name=name]").fill("订单卡片");
  await pick(page, "视图类型", "卡片");
  await btn("创建视图").click();
  await btn("卡片设置").click();
  await pick(page, "标题", "备注");
  await btn("保存卡片设置").click();
  await btn("筛选").click();
  await pick(page, "筛选字段", "名称");
  await pick(page, "筛选方式", "属于");
  await page.getByPlaceholder("逗号分隔").fill("A003,A007");
  await btn("应用筛选").click();
  await page.getByText("共 2 条记录").waitFor();
  await page.reload();
  await page.getByText("共 2 条记录").waitFor();
  await btn("表格").click();
  await page.getByText("共 4 条记录").waitFor();
  await btn("T1").click();
  await btn("图表").click();
  await btn("添加图表").click();
  await pick(page, "类型", "指标");
  await btn("保存图表").click();
  await page.locator(".tile h1").getByText("23").waitFor();
  for (const [scope, count] of [
    ["当前页", "20"],
    ["勾选记录", "1"],
  ]) {
    await page.locator('.tile [aria-label="编辑图表"]').last().click();
    await pick(page, "统计范围", scope);
    await btn("保存图表").click();
    if (scope === "勾选记录") {
      await page.locator(".dashboard summary").click();
      await page.locator(".dashboard details input").first().check();
    }
    await page.locator(".tile h1").getByText(count, { exact: true }).waitFor();
  }
  await btn("表格").click();
  await btn("编辑").click();
  await cell(3, 0).click();
  await cell(3, 0).evaluate((el) => {
    const clipboardData = new DataTransfer();
    clipboardData.setData("text/plain", "456\n错误");
    el.dispatchEvent(
      new ClipboardEvent("paste", { bubbles: true, clipboardData }),
    );
  });
  await page.getByText("请输入有效数字，整数需在安全范围内").waitFor();
  await value(3, 0, "0");
  await page.locator(".branch").getByText("T1").click({ button: "right" });
  page.once("dialog", (d) => d.accept("临时副本"));
  await btn("复制表格").click();
  await page.getByRole("heading", { name: "临时副本" }).waitFor();
  await page.getByText("共 23 条记录").waitFor();
  await page
    .locator(".branch")
    .getByText("临时副本")
    .click({ button: "right" });
  page.once("dialog", (d) => d.accept("临时副本"));
  await btn("清空记录").click();
  await page.getByText("共 0 条记录").waitFor();
  await page.locator("td[data-pos]").first().waitFor({ state: "detached" });
  await btn("编辑").click();
  await btn("字段").click();
  await page
    .locator("dialog .stat")
    .filter({ hasText: "_id" })
    .locator("input")
    .check();
  await btn("关闭").click();
  await cell(0, 0).click();
  page.once("dialog", (d) => d.accept());
  await cell(0, 0).evaluate((el) => {
    const clipboardData = new DataTransfer();
    clipboardData.setData("text/plain", "1\n1");
    el.dispatchEvent(
      new ClipboardEvent("paste", { bubbles: true, clipboardData }),
    );
  });
  await page.getByText(/UNIQUE constraint failed/).waitFor();
  await page.reload();
  await page.getByRole("heading", { name: "临时副本" }).waitFor();
  await page.getByText("只读预览", { exact: true }).waitFor();
  await page.getByText("共 0 条记录").waitFor();
  await page.locator(".branch").getByText("T1").click();
  await page.getByText("共 23 条记录").waitFor();
  assert.deepEqual(errors, []);
  console.log(
    "Sheet fill, paste, undo, redo, quick add field, custom cards, filters, restore and all-page KPI passed",
  );
} catch (e) {
  console.log(errors, (await page.locator("body").innerText()).slice(-700));
  throw e;
} finally {
  await browser.close();
}
