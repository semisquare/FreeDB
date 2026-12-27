import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright-core";
import { openBlank } from "./workspace.mjs";

// Serve consecutive releases under a Pages-style subpath without modifying dist.
const html = await readFile("dist/index.html", "utf8");
const worker = await readFile("dist/sw.js", "utf8");
const [, build, version] = html.match(
  /name="freedb-build" content="([a-f0-9]{16}):([^"]+)"/,
);
let release = 0;
const ids = ["1111111111111111", "2222222222222222", build];
const versions = ["0.0.1", "0.0.2", version];
const mime = {
  js: "text/javascript",
  css: "text/css",
  wasm: "application/wasm",
  svg: "image/svg+xml",
  webmanifest: "application/manifest+json",
  html: "text/html",
};
const server = createServer(async (req, res) => {
  const path = new URL(req.url, "http://localhost").pathname;
  if (!/^\/FreeDB\/(?:assets\/)?[\w.-]*$/.test(path)) {
    res.writeHead(404).end();
    return;
  }
  const file = path.slice(8) || "index.html";
  try {
    const data =
      file === "index.html"
        ? html.replace(
            `${build}:${version}`,
            `${ids[release]}:${versions[release]}`,
          )
        : file === "sw.js"
          ? worker.replace(build, ids[release])
          : await readFile("dist/" + file);
    res
      .writeHead(200, {
        "content-type":
          mime[file.split(".").pop()] || "application/octet-stream",
        "cache-control": "public,max-age=86400",
      })
      .end(data);
  } catch {
    res.writeHead(404).end();
  }
});
const browser = await chromium.launch({
  channel: process.env.BROWSER || "msedge",
});
try {
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const url = `http://127.0.0.1:${server.address().port}/FreeDB/`;
  const context = await browser.newContext();
  context.on("console", (msg) => {
    if (msg.type() === "error") console.error(msg.text());
  });
  const page = await context.newPage();
  page.setDefaultTimeout(12000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const button = (name) =>
    page.getByRole("button", { name, exact: true }).first();
  const marker = (p) =>
    p.locator("meta[name=freedb-build]").getAttribute("content");
  const watchUpdate = () =>
    page.evaluate(() => {
      window.updated = new Promise((resolve) =>
        navigator.serviceWorker.addEventListener(
          "controllerchange",
          () => resolve(true),
          { once: true },
        ),
      );
    });
  const installed = async () => {
    await page.evaluate(() =>
      Promise.race([
        window.updated,
        new Promise((_, reject) =>
          setTimeout(() => reject(Error("Activation timeout")), 12000),
        ),
      ]),
    );
    await page.waitForFunction(
      () => navigator.serviceWorker.controller?.state === "activated",
    );
    assert.ok(
      (await page.evaluate(() => caches.keys())).some((n) =>
        n.endsWith(ids[release]),
      ),
    );
  };
  await page.goto(url);
  await openBlank(page);
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  await watchUpdate();
  await page.locator('[data-pos="0:0"]').dblclick();
  const editor = page.locator("td input:not([type=checkbox])");
  await editor.fill("keep-this");
  release = 1;
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await page.getByText("发现新版本 v0.0.2").waitFor();
  await installed();
  await button("刷新更新").click();
  assert.equal(await editor.inputValue(), "keep-this");
  await editor.press("Control+Enter");
  await page.getByText("keep-this").waitFor();
  await button("稍后").click();
  await button("设置").click();
  await button("检查更新").click();
  await button("刷新更新至 v0.0.2").click();
  await page.waitForFunction(
    (id) =>
      document.querySelector("meta[name=freedb-build]").content.startsWith(id),
    ids[1],
  );
  await page.getByText("keep-this").waitFor();
  await button("设置").click();
  await page.getByText("已是最新版本").waitFor();
  await button("关闭").click();
  await watchUpdate();
  release = 2;
  const other = await context.newPage();
  await other.goto(url);
  assert.equal(await marker(other), `${build}:${version}`);
  await installed();
  assert.equal(await marker(page), `${ids[1]}:0.0.2`);
  await page.bringToFront();
  await page.getByText("发现新版本 v" + version).waitFor();
  assert.deepEqual(
    await page.evaluate(() => caches.keys()),
    ids.slice(1).map((id) => "freedb-shell-" + url + "-" + id),
  );
  await context.setOffline(true);
  await page.reload();
  assert.equal(await marker(page), `${build}:${version}`);
  await page.getByText("keep-this").waitFor();
  await button("设置").click();
  await button("检查更新").click();
  await page.getByText("当前离线，联网后将自动检查").waitFor();
  assert.deepEqual(errors, []);
  console.log(
    "Updates passed: startup, reconnect, unsaved edit, manual refresh, multi-tab, offline fallback and local data",
  );
} finally {
  await browser.close();
  server.close();
}
