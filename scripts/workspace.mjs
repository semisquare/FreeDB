import assert from "node:assert/strict";
import { pick } from "./menus.mjs";

// Exercise the real first-run UI in a disposable Playwright context.
export async function openBlank(page) {
  const dialog = page.locator("dialog");
  await dialog.getByRole("heading", { name: "连接数据库" }).waitFor();
  assert.equal(await page.locator(".source").count(), 0);
  assert.equal(await page.locator("table").count(), 0);
  await dialog.getByRole("button", { name: "SQLite" }).click();
  await dialog.getByRole("button", { name: "新建数据库" }).click();
  await dialog.locator("[name=name]").fill("UI-Test");
  await dialog.locator("[name=table]").fill("T1");
  await dialog.getByRole("button", { name: "连接并打开" }).click();
  await page.locator('[data-pos="0:0"]').waitFor();
  assert.equal(await page.locator("tbody tr").count(), 1);
  await page.getByText("共 0 条记录").waitFor();
}

export async function exercisePaste(page, { columns = false } = {}) {
  await openBlank(page);
  if (columns)
    for (const [name, type] of [
      ["状态", "单选"],
      ["数值", "数字"],
    ]) {
      await page.getByRole("button", { name: "添加字段", exact: true }).click();
      await page.locator("dialog [name=name]").fill(name);
      await pick(page, "显示类型", type);
      await page.locator("dialog .primary").click();
      await page.locator("th").getByText(name, { exact: true }).waitFor();
    }
  const cell = page.locator('[data-pos="0:0"]');
  await cell.click();
  page.once("dialog", (d) => d.accept());
  await cell.evaluate((el, columns) => {
    const clipboardData = new DataTransfer();
    clipboardData.setData(
      "text/plain",
      Array.from({ length: 23 }, (_, i) =>
        columns
          ? [i, "", i % 2 ? "运输中" : "已完成", i * 100].join("\t")
          : String(i),
      ).join("\n"),
    );
    el.dispatchEvent(
      new ClipboardEvent("paste", { bubbles: true, clipboardData }),
    );
  }, columns);
  await page.getByText("共 23 条记录").waitFor();
  await page.getByRole("button", { name: "预览", exact: true }).click();
}
