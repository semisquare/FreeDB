import assert from "node:assert/strict";

export async function inBounds(menu) {
  await menu.waitFor();
  const result = await menu.evaluate((el) => {
    const r = el.getBoundingClientRect(),
      vp = window.visualViewport;
    for (const y of [r.top + 10, r.bottom - 10]) {
      if (!el.contains(document.elementFromPoint(r.left + r.width / 2, y)))
        throw Error("Menu clipped or covered: " + el.innerText.slice(0, 60));
    }
    return {
      left: r.left - vp.offsetLeft,
      top: r.top - vp.offsetTop,
      right: vp.offsetLeft + vp.width - r.right,
      bottom: vp.offsetTop + vp.height - r.bottom,
      width: r.width,
      height: r.height,
      overflow: el.scrollWidth - el.clientWidth,
    };
  });
  assert.ok(
    Math.min(result.left, result.top, result.right, result.bottom) >= 6 &&
      result.height >= 32 &&
      result.width > 0 &&
      result.overflow <= 1,
    JSON.stringify(result),
  );
}
export async function checkDialogMenus(page) {
  const controls = page.locator("dialog .pickTrigger:enabled");
  assert.ok(await controls.count());
  for (const control of await controls.all()) {
    await control.click();
    await inBounds(page.locator(".pickMenu"));
    await page.keyboard.press("Escape");
    await page.locator(".pickMenu").waitFor({ state: "hidden" });
    assert.ok(await control.isVisible());
  }
}
export async function pick(page, label, value, index = 0) {
  const trigger = page
    .getByRole("button", { name: label, exact: true })
    .and(page.locator(".pickTrigger"))
    .nth(index);
  await trigger.click();
  await inBounds(page.locator(".pickMenu"));
  await page.getByRole("option", { name: value, exact: true }).click();
  await page.locator(".pickMenu").waitFor({ state: "hidden" });
}
