import { readdir, writeFile, readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
const assets = [
  "index.html",
  "manifest.webmanifest",
  "logo.svg",
  ...(await readdir("dist/assets")).map((n) => "assets/" + n),
];
const hash = createHash("sha256");
for (const name of assets) hash.update(await readFile("dist/" + name));
const worker = await readFile("scripts/worker.js", "utf8");
await writeFile(
  "dist/sw.js",
  `const version="${hash.update(worker).digest("hex").slice(0, 16)}";const assets=${JSON.stringify(assets)};\n${worker}`,
);
