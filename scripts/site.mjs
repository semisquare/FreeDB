import { readdir } from "node:fs/promises";

// Vite copies public/ verbatim. Reject unexpected files before Pages upload.
const permitted = new Set([
  "index.html",
  "logo.svg",
  "manifest.webmanifest",
  "sw.js",
]);
const asset =
  /^assets\/(?:index|Chart|web|sql-wasm-browser|sql-wasm)-[\w-]+\.(?:css|js|wasm)$/;
for (const entry of await readdir("dist", {
  recursive: true,
  withFileTypes: true,
})) {
  const name = `${entry.parentPath ?? entry.path}/${entry.name}`
    .replaceAll("\\", "/")
    .replace(/^dist\//, "");
  if (name === "assets" && entry.isDirectory()) continue;
  if (!entry.isFile() || !(permitted.delete(name) || asset.test(name))) {
    throw new Error("Unexpected build output. Review dist/ before deployment.");
  }
}
if (permitted.size) throw new Error("Incomplete static site");
