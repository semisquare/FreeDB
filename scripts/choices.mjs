import assert from "node:assert/strict";
import { chromium, webkit } from "playwright-core";
import { exercisePaste } from "./workspace.mjs";
import { inBounds, pick } from "./menus.mjs";

const browser =
  process.env.BROWSER === "webkit"
    ? await webkit.launch()
    : await chromium.launch({
        channel: process.env.BROWSER || "msedge",
      });
try {
  const page = await browser.newPage({
    viewport: { width: 375, height: 812 },
    hasTouch: true,
    isMobile: true,
  });
  page.setDefaultTimeout(20000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const button = (name) => page.getByRole("button", { name, exact: true });
  const option = (name) => page.getByRole("option", { name, exact: true });
  const cell = (x, y = 0) => page.locator(`[data-pos="${x}:${y}"]`);
  await page.goto(process.env.BASE_URL || "http://127.0.0.1:4173/");
  await exercisePaste(page, { columns: true });
  await button("编辑").tap();
  await cell(2).tap();
  await inBounds(page.locator(".typeSheet .pickMenu"));
  const next =
    (await cell(2).getAttribute("title")) === "运输中" ? "已完成" : "运输中";
  // Capture the first render after dismissal, before a later fetch can mask a stale cell.
  await cell(2).evaluate((td) => {
    const observer = new MutationObserver(() => {
      if (td.querySelector(".pickTrigger")) return;
      observer.disconnect();
      td.dataset.onClose = td.innerText.trim();
    });
    observer.observe(td, { childList: true });
  });
  await option(next).tap();
  await cell(2).getByText(next).waitFor();
  assert.equal(await cell(2).getAttribute("data-on-close"), next);
  await button("添加字段").tap();
  await page.locator("dialog [name=name]").fill("标签");
  await pick(page, "显示类型", "多选");
  await page.locator("dialog [name=options]").fill("甲，乙,丙");
  await page.locator("dialog .primary").tap();
  await cell(4).tap();
  await inBounds(page.locator(".typeSheet .pickMenu"));
  await option("甲").tap();
  await option("乙").tap();
  await button("完成").tap();
  await cell(4).getByText("乙").waitFor();
  assert.equal(await cell(4).getAttribute("title"), "甲,乙");
  await cell(4).tap();
  assert.equal(await option("乙").getAttribute("aria-selected"), "true");
  await option("甲").tap();
  await button("关闭选项").tap();
  assert.equal(await cell(4).getAttribute("title"), "甲,乙");
  await button("预览").tap();
  page.once("dialog", (d) => d.accept());
  await button("新增记录").tap();
  await page.getByRole("heading", { name: "新增记录" }).waitFor();
  await page.locator("dialog form input[type=text]").first().fill("触屏测试");
  const checks = page.getByRole("group", { name: "标签", exact: true });
  const check = (name) => checks.getByRole("checkbox", { name, exact: true });
  const status = page.getByRole("combobox", { name: "状态" });
  assert.equal(await page.locator("dialog[open]").count(), 1);
  await check("甲").tap();
  await check("丙").tap();
  await page.getByRole("heading", { name: "新增记录" }).tap();
  assert.equal(await check("丙").isChecked(), true);
  await check("甲").tap();
  await page.getByLabel("状态新建选项").fill("待出库");
  await button("添加状态选项").tap();
  assert.equal(await status.inputValue(), "待出库");
  await status.selectOption("运输中");
  assert.equal(await status.inputValue(), "运输中");
  assert.equal(
    await status.evaluate((el) => new FormData(el.form).get(el.name)),
    "运输中",
  );
  await button("保存记录").tap();
  await page.getByText("共 24 条记录").waitFor();
  await page.reload();
  await cell(2).getByText(next).waitFor();
  assert.equal(await cell(4).getAttribute("title"), "甲,乙");
  await button("下一页").tap();
  await cell(4, 3).getByText("丙").waitFor();
  assert.equal(await cell(2, 3).getAttribute("title"), "运输中");
  await button("编辑").tap();
  await cell(2, 4).tap();
  await option("已完成").tap();
  await cell(2, 4).getByText("已完成").waitFor();
  assert.deepEqual(errors, []);
  console.log("Mobile single and multiple choice editors passed");
} finally {
  await browser.close();
}
