import type { Adapter } from "./data";
import { prefs, key } from "./store";
import { decode } from "./ViewTools";
import {
  initialViews,
  mergeViews,
  reconcile,
  equal,
  type Resolve,
  type Config,
  type LocalViews,
} from "./viewConfig";

export type Direction = "上传" | "下载" | "同步";
export const defaults = {
  auto: false,
  connect: true,
  edit: true,
  focus: true,
  views: true,
  stars: true,
  order: true,
  tabs: false,
};
export type Options = typeof defaults;
type Work = {
  stars?: string[];
  order?: string[];
  tabs?: { items: string[]; active: string };
};
type Baseline = {
  id: string;
  entries: [string, Config][];
  work?: Work;
  time?: number;
};
type Entry = LocalViews & { id: string; [k: string]: any };
const changed = "同步期间配置发生变化，请重试";
export const ordered = (names: string[], order: string[] = []) => [
  ...new Set([...order.filter((t) => names.includes(t)), ...names]),
];
function parseWork(raw: string | undefined, tables: string[]): Work {
  if (!raw) return {};
  const data = JSON.parse(raw);
  if (data.version !== 1) throw Error("不支持的工作区版本");
  function names(list: unknown) {
    if (!Array.isArray(list) || list.some((n) => typeof n !== "string"))
      throw Error("无效工作区表名");
    return [...new Set<string>(list)].filter((n) => tables.includes(n));
  }
  const work: Work = {};
  if (data.stars) work.stars = names(data.stars);
  if (data.order) work.order = ordered(tables, names(data.order));
  if (data.tabs) {
    const items = names(data.tabs.items);
    work.tabs = {
      items,
      active: items.includes(data.tabs.active)
        ? data.tabs.active
        : items.at(-1) || "",
    };
  }
  return work;
}
export async function restoreBackup(id: string) {
  await prefs.db.transaction("rw", prefs, async () => {
    const b = await prefs.get("backup/" + id);
    if (!b) throw Error("暂无本机备份");
    for (const [k, entry] of b.entries as [string, Entry | undefined][]) {
      if (k === "stars") {
        const other = ((await prefs.get("stars"))?.items || []).filter(
          (n: string) => !n.startsWith(id + ":"),
        );
        await prefs.put({
          id: k,
          items: [
            ...other,
            ...(entry?.items || []).filter((n: string) =>
              n.startsWith(id + ":"),
            ),
          ],
        });
      } else if (entry) await prefs.put(entry);
      else await prefs.delete(k);
    }
  });
}

export async function synchronize(
  db: Adapter,
  id: string,
  table: string | undefined,
  direction: Direction,
  options: Options,
  resolve: Resolve,
  canApply: () => boolean,
) {
  const tables = [...db.tables];
  if (table && !tables.includes(table)) throw Error("请刷新数据表列表");
  const targets = table ? [table] : options.views ? tables : [];
  const baseKey = "sync/" + id,
    tabsKey = "tabs/" + id,
    orderKey = "order/" + id;
  const keys = [
    baseKey,
    ...targets.map((t) => key(id, t)),
    ...(!table ? ["stars", tabsKey, orderKey] : []),
  ];
  const before = await prefs.bulkGet(keys);
  const records = new Map<string, Entry | undefined>(
    keys.map((k, i) => [k, before[i]]),
  );
  const baseline: Baseline = before[0] || { id: baseKey, entries: [] };
  const bases = new Map(
    baseline.entries.filter(([name]) => tables.includes(name)),
  );
  const remote = await db.configs(table);
  const writes = new Map<string, string>();
  const updates = new Map<string, Entry>();
  let processed = 0,
    totalViews = 0,
    protectedDefaults = 0;
  for (const name of targets) {
    if (!canApply()) throw Error(changed);
    const k = key(id, name),
      raw = remote.get(name),
      entry = records.get(k);
    if (!raw && direction === "下载") continue;
    const cols = await db.columns(name);
    if (!cols.length) throw Error(`无法读取表结构：${name}`);
    const local = {
      views: initialViews(cols, entry),
      preferred: entry?.preferred,
    };
    const base = bases.get(name);
    const untouched =
      !base && !local.preferred && equal(local.views, initialViews(cols));
    let shared: Config | undefined;
    if (raw) {
      const data = JSON.parse(raw);
      if (data.table !== name) throw Error(`共享配置的表名不匹配：${name}`);
      shared = {
        views: initialViews(cols, { views: decode(raw, cols) }),
        preferred: data.preferred,
      };
      if (
        shared.preferred &&
        !shared.views.some((v) => v.name === shared!.preferred)
      )
        throw Error(`无效默认视图：${name}`);
    }
    let result: Config = local;
    if (shared && untouched && direction === "上传" && !equal(local, shared)) {
      protectedDefaults++;
      continue;
    }
    if (shared && (direction === "下载" || untouched)) result = shared;
    else if (shared && direction === "同步")
      result = await mergeViews(name, local, shared, base, resolve);
    const encoded = JSON.stringify({ version: 1, table: name, ...result });
    decode(encoded, cols);
    if (direction !== "下载" && !equal(shared, result))
      writes.set(name, encoded);
    if (!equal(local, result)) {
      updates.set(k, {
        id: k,
        ...result,
        active: result.views.some((x) => x.name === entry?.active)
          ? entry?.active
          : result.preferred || result.views[0].name,
      });
    }
    bases.set(name, result);
    processed++;
    totalViews += result.views.length;
  }
  // The empty key is reserved for connection-scoped settings, never credentials.
  const workBase = { ...baseline.work };
  let workspace = false;
  if (!table) {
    const shared = parseWork(remote.get(""), tables);
    const next = { ...shared };
    const allStars: string[] = records.get("stars")?.items || [];
    const stars = allStars
      .filter((n) => n.startsWith(id + ":"))
      .map((n) => n.slice(id.length + 1))
      .filter((n) => tables.includes(n));
    const tab = records.get(tabsKey);
    const local: Work = {
      stars,
      order: ordered(tables, records.get(orderKey)?.items),
      tabs: { items: tab?.items || [], active: tab?.active || "" },
    };
    async function field<K extends keyof Work>(prop: K, empty: boolean) {
      if (!options[prop]) return;
      const remoteValue = shared[prop],
        original = baseline.work?.[prop];
      if (direction === "下载" && !remoteValue) return;
      let result = local[prop];
      if (remoteValue) {
        if (
          direction === "上传" &&
          !original &&
          empty &&
          !equal(remoteValue, result)
        ) {
          protectedDefaults++;
          return;
        }
        if (direction === "下载" || (!original && empty)) result = remoteValue;
        else if (direction === "同步") {
          if (prop === "stars" && !original)
            result = [
              ...new Set([...stars, ...(shared.stars || [])]),
            ] as Work[K];
          else
            result = await reconcile(
              local[prop],
              remoteValue,
              original,
              { stars: "收藏夹", order: "表格顺序", tabs: "打开的标签" }[prop],
              resolve,
            );
        }
      }
      workspace = true;
      workBase[prop] = result;
      next[prop] = result;
      if (equal(local[prop], result)) return;
      if (prop === "stars")
        updates.set("stars", {
          id: "stars",
          items: [
            ...allStars.filter((n) => !n.startsWith(id + ":")),
            ...next.stars!.map((n) => key(id, n)),
          ],
        });
      if (prop === "order")
        updates.set(orderKey, { id: orderKey, items: next.order });
      if (prop === "tabs")
        updates.set(tabsKey, {
          id: tabsKey,
          ...next.tabs,
          closed: !next.tabs?.active,
        });
    }
    await field("stars", !stars.length);
    await field("order", !records.has(orderKey) || !records.get(orderKey));
    await field("tabs", !tab || tab.items?.length <= 1);
    if (direction !== "下载" && !equal(next, shared))
      writes.set("", JSON.stringify({ version: 1, ...next }));
  }
  if (!processed && !workspace)
    throw Error(
      protectedDefaults
        ? "本机仅有默认设置，已保护远程配置。请先下载或同步。"
        : direction === "下载"
          ? "数据库中暂无匹配的共享配置"
          : "请选择要同步的内容",
    );
  async function verify() {
    if (
      !canApply() ||
      !equal(tables, db.tables) ||
      !equal(before, await prefs.bulkGet(keys))
    )
      throw Error(changed);
  }
  await verify();
  if (updates.size || writes.size) {
    const entries = [...records].filter(
      ([k]) =>
        k === baseKey ||
        updates.has(k) ||
        targets.some((t) => writes.has(t) && key(id, t) === k),
    );
    await prefs.put({ id: "backup/" + id, time: Date.now(), entries });
    await db.publish(writes, remote);
  }
  const time = Date.now();
  await prefs.db.transaction("rw", prefs, async () => {
    await verify();
    await prefs.bulkPut([
      ...updates.values(),
      { id: baseKey, entries: [...bases], work: workBase, time },
    ]);
    for (const name of targets)
      if (updates.has(key(id, name)))
        await prefs.delete(key(id, name) + ":scroll");
  });
  return {
    time,
    updated: updates.size,
    uploaded: writes.size,
    processed,
    totalViews,
    workspace,
    protectedDefaults,
  };
}
