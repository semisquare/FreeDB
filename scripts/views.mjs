import assert from "node:assert/strict";
import { chromium } from "playwright-core";
const browser = await chromium.launch({
  channel: process.env.BROWSER || "msedge",
});
const page = await browser.newPage({ viewport: { width: 1280, height: 750 } });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.setDefaultTimeout(6000);
const button = (name) =>
  page.getByRole("button", { name, exact: true }).first();
const option = (name) => page.getByRole("option", { name, exact: true });
const cell = page.locator('[data-pos="3:0"]');
const wait = () => page.getByText("共 128 条记录").waitFor();
try {
  await page.goto(process.env.BASE_URL || "http://127.0.0.1:4173/");
  await wait();
  await button("编辑").click();
  await cell.dblclick();
  await option("已完成").locator(".pill.green").waitFor();
  await option("运输中").click();
  await cell.locator(".blue").waitFor();
  await button("撤销").click();
  await cell.locator(".green").waitFor();
  await page.locator("th").getByText("订单状态").click();
  await page.getByLabel("选项颜色 1", { exact: true }).selectOption("pink");
  await button("保存设置").click();
  await cell.locator(".pink").waitFor();
  await button("每页条数").click();
  const box = await page.locator(".pickMenu").boundingBox();
  assert.ok(
    box.x >= 0 &&
      box.x + box.width <= 1280 &&
      box.y >= 0 &&
      box.y + box.height <= (await button("每页条数").boundingBox()).y,
  );
  await option("200 条 / 页").click();
  await page.getByText("1 / 1", { exact: true }).waitFor();
  await button("排序").click();
  const fields = page.getByLabel("排序字段");
  await fields.first().selectOption("订单状态");
  await button("添加排序条件").click();
  await fields.last().selectOption("订单金额");
  await page.getByLabel("排序方向").last().selectOption("1");
  await page
    .locator(".ruleOrder span")
    .last()
    .dragTo(page.locator(".ordered").first());
  assert.equal(await fields.first().inputValue(), "订单金额");
  await page.getByLabel("上移规则").last().click();
  await button("应用排序").click();
  await page.locator("th .sortRank").last().waitFor();
  await page.reload();
  await wait();
  const actual = await page
    .locator("tbody tr")
    .evaluateAll((rows) =>
      rows.map((row) => [
        row.cells[4].innerText,
        Number(row.cells[5].innerText.replace(/[¥, ]/g, "")),
      ]),
    );
  assert.equal(actual.length, 128);
  assert.deepEqual(
    actual,
    [...actual].sort(([x, a], [y, b]) => (x === y ? b - a : x < y ? -1 : 1)),
  );
  await button("筛选").click();
  await page.getByLabel("筛选字段").first().selectOption("订单状态");
  assert.ok(await button("应用筛选").isDisabled());
  await button("筛选值").click();
  await option("已完成").locator(".pink").waitFor();
  await option("已完成").click();
  await button("添加条件").click();
  await page.getByLabel("筛选字段").last().selectOption("订单金额");
  await page.getByLabel("筛选方式").last().selectOption("大于");
  await page.getByPlaceholder("筛选值").fill("1000");
  await page.getByLabel("上移规则").last().click();
  await button("应用筛选").click();
  const filtered = actual.filter(([x, a]) => x === "已完成" && a > 1000);
  await page.getByText(`共 ${filtered.length} 条记录`).waitFor();
  await page.reload();
  await page.getByText(`共 ${filtered.length} 条记录`).waitFor();
  await button("筛选").click();
  assert.equal(
    await page.getByLabel("筛选字段").first().inputValue(),
    "订单金额",
  );
  assert.deepEqual(errors, []);
  console.log(
    "Color picker, pagination bounds, multi-column ordering and filter persistence passed",
  );
} catch (e) {
  console.log(errors, (await page.locator("body").innerText()).slice(-420));
  throw e;
} finally {
  await browser.close();
}
