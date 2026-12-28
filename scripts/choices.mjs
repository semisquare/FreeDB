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
  const field = (name) =>
    button(name).and(page.locator(".recordChoice .pickTrigger"));
  async function checkMenu() {
    const menu = page.locator(".typeSheet .pickMenu");
    await inBounds(menu);
    assert.equal(
      await menu.locator("input, .customChoice, .lucide-plus").count(),
      0,
    );
  }
  await page.goto(process.env.BASE_URL || "http://127.0.0.1:4173/");
  await exercisePaste(page, { columns: true });
  await button("编辑").tap();
  await cell(2).tap();
  await checkMenu();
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
  await checkMenu();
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
  await field("标签").tap();
  await checkMenu();
  await option("甲").tap();
  await option("丙").tap();
  await button("完成").tap();
  assert.equal((await field("标签").innerText()).trim(), "甲,丙");
  await field("标签").tap();
  await option("甲").tap();
  await button("完成").tap();
  await field("状态").tap();
  await checkMenu();
  await option("运输中").tap();
  assert.equal((await field("状态").innerText()).trim(), "运输中");
  await button("保存记录").tap();
  await page.getByText("共 24 条记录").waitFor();
  await page.reload();
  await cell(2).getByText(next).waitFor();
  assert.equal(await cell(4).getAttribute("title"), "甲,乙");
  await button("下一页").tap();
  await cell(4, 3).getByText("丙").waitFor();
  assert.equal(await cell(2, 3).getAttribute("title"), "运输中");
  await button("编辑").tap();
  await button("记录详情").nth(3).tap();
  await field("状态").tap();
  await checkMenu();
  await button("清空选择").tap();
  assert.equal((await field("状态").innerText()).trim(), "请选择");
  await field("状态").tap();
  await option("已完成").tap();
  await button("保存记录").tap();
  await cell(2, 3).getByText("已完成").waitFor();
  await cell(2, 4).tap();
  await option("已完成").tap();
  await cell(2, 4).getByText("已完成").waitFor();
  assert.deepEqual(errors, []);
  console.log("Mobile single and multiple choice editors passed");
} finally {
  await browser.close();
}
