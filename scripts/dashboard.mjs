import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { exercisePaste } from "./workspace.mjs";
import { pick } from "./menus.mjs";
const browser = await chromium.launch({
  channel: process.env.BROWSER || "msedge",
});
const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.setDefaultTimeout(8000);
const btn = (name) => page.getByRole("button", { name, exact: true }).first();
try {
  await page.goto(process.env.BASE_URL || "http://127.0.0.1:4173/");
  await exercisePaste(page, { columns: true });
  await btn("字段").click();
  await btn("公式字段").click();
  await btn("添加公式字段").click();
  await page.locator('dialog input[placeholder="字段名称"]').fill("结果");
  await page.locator("dialog textarea").fill("ROUND({数值} / 100, 1)");
  await btn("应用").click();
  await page.locator("th").getByText("结果").waitFor();
  assert.equal(await page.locator(".totalsRow").count(), 0);
  await btn("汇总").click();
  await pick(page, "结果汇总", "求和");
  const total = async (s) =>
    page.locator(".totalsRow strong").getByText(s, { exact: true }).waitFor();
  await total("253");
  await pick(page, "统计范围", "当前页");
  await total("190");
  await pick(page, "统计范围", "勾选记录 (0)");
  await page.locator("tbody tr").nth(3).hover();
  await page.getByLabel("选择第 4 行").check();
  await total("3");
  await pick(page, "统计范围", "全部匹配记录");
  await total("253");
  await pick(page, "结果汇总", "中位数");
  await total("11");
  await pick(page, "结果汇总", "求和");
  await total("253");
  const transfer = async () => {
    await btn("管理视图").click();
    await page
      .locator("dialog summary")
      .getByText(/导入导出/)
      .click();
  };
  await transfer();
  const pending = page.waitForEvent("download");
  await btn("导出视图 JSON").click();
  const download = await pending;
  const config = JSON.parse(
    await (
      await download.createReadStream()
    )
      .toArray()
      .then((chunks) => Buffer.concat(chunks).toString()),
  );
  assert.deepEqual(Object.keys(config), ["version", "table", "views"]);
  page.on("dialog", (d) => d.accept());
  await btn("关闭").click();
  await page
    .locator(".branch")
    .getByText("T1", { exact: true })
    .click({ button: "right" });
  await btn("上传全部视图").click();
  await page
    .locator(".syncBox")
    .getByText(/上传完成/)
    .waitFor();
  await btn("关闭").click();
  await pick(page, "结果汇总", "平均值");
  await total("11");
  await page
    .locator(".branch")
    .getByText("T1", { exact: true })
    .click({ button: "right" });
  await btn("下载全部视图").click();
  await page
    .locator(".syncBox")
    .getByText(/下载完成/)
    .waitFor();
  await btn("关闭").click();
  await total("253");
  const v = config.views.find((v) => v.mode === "图表");
  const panel = {
    id: "test",
    title: "比率",
    kind: "指标",
    group: "状态",
    op: "求和",
    metric: "数值",
    series: [{ op: "记录数", metric: "" }],
    calculation: "A/B",
    target: 2000,
    threshold: 1000,
    highlight: "#cc1122",
  };
  v.panels = [
    panel,
    { ...panel, id: "second", title: "分布", kind: "柱状图", calculation: "" },
  ];
  config.views = [v];
  await transfer();
  await page.locator("dialog input[type=file]").setInputFiles({
    name: "config.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(config)),
  });
  await page.locator(".indicator h1").getByText("1,100").waitFor();
  assert.equal(await page.locator("progress").getAttribute("value"), "1100");
  assert.equal(
    await page.locator(".indicator h1").evaluate((el) => el.style.color),
    "rgb(204, 17, 34)",
  );
  await page.locator(".tile canvas").first().waitFor();
  await page.reload();
  await page.locator(".indicator h1").getByText("1,100").waitFor();
  assert.deepEqual(errors, []);
  console.log(
    "Computed columns, all-page totals, shared views, JSON, chart series and target KPI passed",
  );
} finally {
  await browser.close();
}
