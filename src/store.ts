import Dexie, { type Table } from "dexie";
export type Source = {
  id: string;
  name: string;
  kind: "SQLite" | "Turso";
  url?: string;
  vault?: { salt: Uint8Array; iv: Uint8Array; data: ArrayBuffer };
  saved?: { key: CryptoKey; iv: Uint8Array; data: ArrayBuffer };
};
export type View = {
  syncId?: string;
  showTotals?: boolean;
  totalScope?: string;
  tabWidth?: number;
  dates?: Record<string, { format: string; initial: string; fixed?: string }>;
  computed?: { name: string; expression: string }[];
  totals?: Record<string, string>;
  range?: { field: string; preset: string; start?: string; end?: string };
  sorts?: { field: string; desc: boolean }[];
  colors?: Record<string, Record<string, string>>;
  name?: string;
  rules?: Group;
  cards?: CardConfig;
  panels?: Panel[];
  frozen?: string;
  height?: number;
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
export type Rule = {
  field: string;
  op: string;
  a: string;
  b?: string;
  off?: boolean;
};
export type Group = { any?: boolean; items: (Rule | Group)[] };
export type CardConfig = {
  title?: string;
  sub?: string;
  cover?: string;
  group?: string;
  fit?: string;
  ratio?: string;
  labels?: boolean;
  empty?: boolean;
  width?: number;
  color?: string;
  border?: boolean;
};
export type Series = {
  name?: string;
  metric: string;
  op: string;
  color?: string;
  rules?: Group;
};
export type Panel = {
  series?: Series[];
  seriesName?: string;
  calculation?: string;
  unit?: string;
  display?: string;
  decimals?: number;
  target?: number;
  threshold?: number;
  highlight?: string;
  comparison?: string;
  span?: number;
  id: string;
  title: string;
  kind: string;
  group: string;
  metric: string;
  op: string;
  period?: string;
  rules?: Group;
  scope?: string;
  color?: string;
  legend?: boolean;
  labels?: boolean;
  wide?: boolean;
  height?: number;
  limit?: number;
  sort?: string;
};
const db = new Dexie("freedb.workspace");
db.version(1).stores({ sources: "id", files: "id", prefs: "id" });
export const sources: Table<Source, string> = db.table("sources");
const supported = (s: Source) => s.kind === "SQLite" || s.kind === "Turso";
export const available = () => sources.filter(supported).toArray();
export const obsolete = () => sources.filter((s) => !supported(s)).toArray();
export const files: Table<
  { id: string; bytes: Uint8Array; rev: number },
  string
> = db.table("files");
export const prefs = db.table("prefs");
export function notifyConfig(id: string) {
  window.dispatchEvent(new CustomEvent("freedb:config", { detail: id }));
}
export const key = (id: string, table: string) => id + ":" + table;
export async function removeSource(id: string) {
  await db.transaction("rw", [sources, files, prefs], async () => {
    await sources.delete(id);
    await files.delete(id);
    await prefs.delete("tabs/" + id);
    await prefs.bulkDelete([
      "sync/" + id,
      "settings/" + id,
      "backup/" + id,
      "order/" + id,
    ]);
    await prefs
      .where("id")
      .startsWith(id + ":")
      .delete();
  });
}
export async function initialize() {
  await db.transaction("rw", [sources, prefs, files], async () => {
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
    // Only the retired built-in connection had this reserved ID. Revision 1
    // was created on first open; every successful write increments it.
    const old = await sources.get("demo");
    if (old?.kind === "SQLite" && (await prefs.get("initialized"))) {
      const file = await files.get(old.id);
      if (!file || file.rev === 1) {
        await removeSource(old.id);
        if ((await prefs.get("last"))?.idSource === old.id)
          await prefs.delete("last");
        const stars = await prefs.get("stars");
        if (stars)
          await prefs.put({
            ...stars,
            items: stars.items.filter(
              (s: string) => !s.startsWith(old.id + ":"),
            ),
          });
      } else {
        await sources.update(old.id, { name: "本地 SQLite（已修改）" });
      }
    }
    await prefs.delete("initialized");
  });
  return available();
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
      if (!p) return;
      for (const view of (p.views ?? (p.view ? [p.view] : [])) as View[]) {
        function adjust(g?: Group) {
          if (!g) return;
          g.items = g.items.filter(
            (r) => "items" in r || r.field !== column || !!rename,
          );
          for (const r of g.items)
            if ("items" in r) adjust(r);
            else if (r.field === column) r.field = rename!;
        }
        adjust(view.rules);
        if (view.range?.field === column)
          view.range = rename ? { ...view.range, field: rename } : undefined;
        if (rename)
          for (const f of view.computed || [])
            f.expression = f.expression.replaceAll(
              `{${column}}`,
              () => `{${rename}}`,
            );
        if (view.cards)
          for (const prop of ["title", "sub", "cover", "group"] as const)
            if (view.cards[prop] === column) view.cards[prop] = rename;
        for (const panel of view.panels || []) {
          adjust(panel.rules);
          for (const s of panel.series || []) {
            adjust(s.rules);
            if (s.metric === column) s.metric = rename || "";
          }
          if (panel.group === column) panel.group = rename || "";
          if (panel.metric === column) panel.metric = rename || "";
        }
        view.sorts = view.sorts
          ?.filter((s) => s.field !== column || rename)
          .map((s) => (s.field === column ? { ...s, field: rename! } : s));
        for (const prop of [
          "width",
          "options",
          "formats",
          "colors",
          "totals",
          "dates",
        ] as const) {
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
        for (const prop of [
          "sort",
          "filter",
          "chart",
          "metric",
          "frozen",
        ] as const)
          if (view[prop] === column) view[prop] = rename;
        if (rename)
          view.formula = view.formula?.replaceAll(
            `{${column}}`,
            () => `{${rename}}`,
          );
      }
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
const binding = (s: Source) =>
  new TextEncoder().encode(JSON.stringify([s.id, s.url]));
export async function seal(token: string, s: Source) {
  const key = await crypto.subtle.generateKey(
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: binding(s) },
    key,
    new TextEncoder().encode(token),
  );
  return { key, iv, data };
}
export async function restore(s: Source) {
  const { key, iv, data } = s.saved!;
  return new TextDecoder().decode(
    await crypto.subtle.decrypt(
      { name: "AES-GCM", iv, additionalData: binding(s) },
      key,
      data,
    ),
  );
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
