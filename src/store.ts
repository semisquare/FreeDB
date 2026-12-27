import Dexie, { type Table } from "dexie";
export type Source = {
  id: string;
  name: string;
  kind: "SQLite" | "Turso" | "Supabase";
  url?: string;
  tables?: string[];
  vault?: { salt: Uint8Array; iv: Uint8Array; data: ArrayBuffer };
};
export type View = {
  order?: string[];
  width?: Record<string, number>;
  formats?: Record<string, string>;
  options?: Record<string, string>;
  hidden?: string[];
  sort?: string;
  desc?: boolean;
  mode?: string;
  chart?: string;
  metric?: string;
  formula?: string;
  filter?: string;
  value?: string;
  size?: number;
};
const db = new Dexie("freedb.workspace");
db.version(1).stores({ sources: "id", files: "id", prefs: "id" });
export const sources: Table<Source, string> = db.table("sources");
export const files: Table<
  { id: string; bytes: Uint8Array; rev: number },
  string
> = db.table("files");
export const prefs = db.table("prefs");
export const key = (id: string, table: string) => id + ":" + table;
export async function removeSource(id: string) {
  await db.transaction("rw", [sources, files, prefs], async () => {
    await sources.delete(id);
    await files.delete(id);
    await prefs.delete("tabs/" + id);
    await prefs
      .where("id")
      .startsWith(id + ":")
      .delete();
  });
}
export async function initialize() {
  await db.transaction("rw", [sources, prefs], async () => {
    const legacy = await prefs.get("tabs");
    if (legacy) {
      const last = await prefs.get("last");
      for (const id of await sources.toCollection().primaryKeys()) {
        const items = legacy.items
          .filter((k: string) => k.startsWith(id + ":"))
          .map((k: string) => k.slice(id.length + 1));
        if (items.length)
          await prefs.put({
            id: "tabs/" + id,
            items,
            active: last?.idSource === id ? last.table : items.at(-1),
          });
      }
      await prefs.delete("tabs");
    }
    if (!(await prefs.get("initialized"))) {
      await sources.put({ id: "demo", name: "电商示例库", kind: "SQLite" });
      await prefs.put({ id: "initialized" });
    }
  });
  return sources.toArray();
}
export async function adjustView(
  id: string,
  table: string,
  next?: string,
  column?: string,
  rename?: string,
) {
  const old = key(id, table);
  await db.transaction("rw", prefs, async () => {
    if (column) {
      const p = await prefs.get(old);
      if (!p?.view) return;
      const view: View = p.view;
      for (const prop of ["width", "options", "formats"] as const) {
        const obj = view[prop];
        if (!obj || !Object.hasOwn(obj, column)) continue;
        view[prop] = Object.fromEntries(
          Object.entries(obj)
            .filter(([name]) => name !== column || rename)
            .map(([name, value]) => [name === column ? rename : name, value]),
        );
      }
      for (const prop of ["order", "hidden"] as const)
        view[prop] = view[prop]
          ?.filter((n) => n !== column || rename)
          .map((n) => (n === column ? rename! : n));
      for (const prop of ["sort", "filter", "chart", "metric"] as const)
        if (view[prop] === column) view[prop] = rename;
      if (rename)
        view.formula = view.formula?.replaceAll(
          `{${column}}`,
          () => `{${rename}}`,
        );
      await prefs.put(p);
    } else {
      for (const suffix of ["", ":scroll"]) {
        const p = await prefs.get(old + suffix);
        await prefs.delete(old + suffix);
        if (p && next) await prefs.put({ ...p, id: key(id, next) + suffix });
      }
    }
  });
}
export const tokens = new Map<string, string>();
async function derive(pass: string, salt: Uint8Array) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(pass),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt, hash: "SHA-256", iterations: 600000 },
    key,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}
export async function seal(token: string, pass: string) {
  const salt = crypto.getRandomValues(new Uint8Array(16)),
    iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    await derive(pass, salt),
    new TextEncoder().encode(token),
  );
  return { salt, iv, data };
}
export async function unlock(source: Source, pass: string) {
  const { iv, salt, data } = source.vault!;
  try {
    return new TextDecoder().decode(
      await crypto.subtle.decrypt(
        { name: "AES-GCM", iv },
        await derive(pass, salt),
        data,
      ),
    );
  } catch {
    throw Error("本地密码不正确或凭证已损坏");
  }
}
export async function usage() {
  let bytes = 0;
  await files.each((f) => {
    bytes += f.bytes.byteLength;
  });
  const config = new Blob([
    JSON.stringify([await sources.toArray(), await prefs.toArray()]),
  ]).size;
  return { bytes, config };
}
