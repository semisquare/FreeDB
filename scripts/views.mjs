import assert from "node:assert/strict";
import { exercisePaste } from "./workspace.mjs";
import { readdirSync, readFileSync } from "node:fs";
import { pick, inBounds, checkDialogMenus } from "./menus.mjs";
import { chromium } from "playwright-core";
// Native select popups are outside the page's viewport and cannot be measured.
const src = new URL("../src/", import.meta.url);
for (const file of readdirSync(src, { recursive: true }).filter((f) =>
  f.endsWith(".tsx"),
)) {
  const source = readFileSync(new URL(file.replaceAll("\\", "/"), src), "utf8");
  // Only mobile record forms use an OS picker; scripts/choices.mjs checks
  // its submitted value. All other dropdowns must remain viewport-aware.
  const selects = [...source.matchAll(/<select\b/g)];
  if (file === "Choices.tsx") {
    assert.equal(selects.length, 1);
    assert.ok(selects[0].index > source.indexOf("export function RecordChoice("));
    assert.ok(selects[0].index < source.indexOf("export function OptionEditor("));
    continue;
  }
  assert.equal(
    selects.length,
    0,
    `${file}: use Picker for viewport-aware dropdowns`,
  );
}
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
const cell = page.locator('[data-pos="2:0"]');
const wait = () => page.getByText("共 23 条记录").waitFor();
try {
  await page.goto(process.env.BASE_URL || "http://127.0.0.1:4173/");
  await exercisePaste(page, { columns: true });
  await button("编辑").click();
  const fill = button("填充模式");
  const menu = page.locator(".pickMenu");
  await fill.click();
  for (const [width, height] of [
    [1280, 750],
    [375, 667],
    [640, 320],
    [320, 480],
    [1024, 600],
  ]) {
    await page.setViewportSize({ width, height });
    await page.evaluate(
      () =>
        new Promise((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(resolve)),
        ),
    );
    await inBounds(menu);
    const r = await menu.boundingBox();
    assert.ok(r.y + r.height <= (await fill.boundingBox()).y);
  }
  await page.keyboard.press("End");
  await page.keyboard.press("Enter");
  assert.equal(await fill.getAttribute("data-value"), "按年");
  await pick(page, "填充模式", "自动");
  await page.setViewportSize({ width: 640, height: 320 });
  await page.locator('[data-pos="2:0"]').click({ button: "right" });
  await inBounds(page.locator(".tabmenu"));
  await page.keyboard.press("Escape");
  await button("标签页菜单").click();
  await inBounds(page.locator(".tabmenu"));
  await page.keyboard.press("Escape");
  await pick(page, "每页条数", "20 条 / 页");
  await button("筛选").click();
  await pick(page, "筛选方式", "最近 90 天");
  await checkDialogMenus(page);
  await button("关闭").click();
  await page.setViewportSize({ width: 375, height: 620 });
  await button("卡片").click();
  await button("卡片设置").click();
  await pick(page, "封面图片链接", "名称");
  await checkDialogMenus(page);
  await button("关闭").click();
  await button("图表").click();
  await button("添加图表").click();
  await pick(page, "统计方式", "求和");
  await checkDialogMenus(page);
  await button("关闭").click();
  await button("表格").click();
  await page.setViewportSize({ width: 1280, height: 750 });
  await cell.dblclick();
  await option("已完成").locator(".pill.green").waitFor();
  await option("运输中").click();
  await cell.locator(".blue").waitFor();
  await button("撤销").click();
  await cell.locator(".green").waitFor();
  await page.locator("th").getByText("状态").click();
  await checkDialogMenus(page);
  await pick(page, "选项颜色 1", "粉");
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
  await pick(page, "排序字段", "状态");
  await button("添加排序条件").click();
  await pick(page, "排序字段", "数值", 1);
  await pick(page, "排序方向", "降序", 1);
  await page
    .locator(".ruleOrder span")
    .last()
    .dragTo(page.locator(".ordered").first());
  assert.equal(await fields.first().getAttribute("data-value"), "数值");
  await page.getByLabel("上移规则").last().click();
  await button("应用排序").click();
  await page.locator("dialog").waitFor({ state: "hidden" });
  await page.locator("th .sortRank").last().waitFor();
  await page.locator('[data-pos="3:0"]').filter({ hasText: /^2200$/ }).waitFor();
  await page.reload();
  await wait();
  const actual = await page
    .locator("tbody tr")
    .evaluateAll((rows) =>
      rows.map((row) => [
        row.cells[3].innerText,
        Number(row.cells[4].innerText),
      ]),
    );
  assert.equal(actual.length, 23);
  assert.deepEqual(
    actual,
    [...actual].sort(([x, a], [y, b]) => (x === y ? b - a : x < y ? -1 : 1)),
  );
  await button("筛选").click();
  await pick(page, "筛选字段", "状态");
  assert.ok(await button("应用筛选").isDisabled());
  await button("筛选值").click();
  await option("已完成").locator(".pink").waitFor();
  await option("已完成").click();
  await button("添加条件").click();
  await pick(page, "筛选字段", "数值", 1);
  await pick(page, "筛选方式", "大于", 1);
  await page.getByPlaceholder("筛选值").fill("1000");
  await page.getByLabel("上移规则").last().click();
  await button("应用筛选").click();
  const filtered = actual.filter(([x, a]) => x === "已完成" && a > 1000);
  await page.getByText(`共 ${filtered.length} 条记录`).waitFor();
  await page.reload();
  await page.getByText(`共 ${filtered.length} 条记录`).waitFor();
  await button("筛选").click();
  assert.equal(
    await page.getByLabel("筛选字段").first().getAttribute("data-value"),
    "数值",
  );
  assert.deepEqual(errors, []);
  console.log(
    "Fill, pagination, context and dialog menu bounds, color picker, multi-column ordering and filter persistence passed",
  );
} catch (e) {
  console.log(errors, (await page.locator("body").innerText()).slice(-420));
  throw e;
} finally {
  await browser.close();
}
