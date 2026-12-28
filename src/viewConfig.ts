import type { View } from "./store";
import type { Col } from "./data";

export const modes = ["表格", "卡片", "看板", "图表"];
export type LocalViews = {
  views?: View[];
  view?: View;
  active?: string;
  preferred?: string;
};
export type Config = { views: View[]; preferred?: string };

// Stable IDs make a rename distinguishable from a deletion and a new view.
export function initialViews(c: Col[], p?: LocalViews): View[] {
  const legacy = p?.view || {};
  const views = structuredClone(
    p?.views ||
      modes.map((mode) => ({
        ...legacy,
        mode,
        name: mode,
        rules:
          legacy.filter && legacy.value
            ? { items: [{ op: "等于", field: legacy.filter, a: legacy.value }] }
            : undefined,
      })),
  ) as View[];
  for (const view of views) {
    view.syncId ??= "name:" + view.name;
    if (!view.hidden && c.length > 1)
      view.hidden = c
        .filter((x) => x.pk && !x.required && x.name === "_id")
        .map((x) => x.name);
    if (c.every((x) => view.hidden?.includes(x.name))) view.hidden = [];
    view.sorts = (
      view.sorts ?? (view.sort ? [{ field: view.sort, desc: !!view.desc }] : [])
    ).filter(
      (s) =>
        c.some((x) => x.name === s.field) ||
        view.computed?.some((x) => x.name === s.field),
    );
    delete view.sort;
    delete view.desc;
  }
  return views;
}
export function equal(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (
    !a ||
    !b ||
    typeof a !== "object" ||
    typeof b !== "object" ||
    Array.isArray(a) !== Array.isArray(b)
  )
    return false;
  const left = a as Record<string, unknown>,
    right = b as Record<string, unknown>;
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].every((k) =>
    equal(left[k], right[k]),
  );
}
export type Resolve = (
  what: string,
  both: boolean,
) => Promise<"local" | "remote" | "both">;
export async function reconcile<T>(
  local: T,
  remote: T,
  base: T | undefined,
  label: string,
  resolve: Resolve,
) {
  if (equal(local, remote) || equal(remote, base)) return local;
  if (equal(local, base)) return remote;
  return (await resolve(label, false)) === "local" ? local : remote;
}
export async function mergeViews(
  table: string,
  local: Config,
  remote: Config,
  base: Config | undefined,
  resolve: Resolve,
): Promise<Config> {
  if (equal(local, remote) || equal(remote, base)) return local;
  if (equal(local, base)) return remote;
  const map = (c?: Config) => new Map(c?.views.map((v) => [v.syncId!, v]));
  const l = map(local),
    r = map(remote),
    b = map(base);
  const keep = new Map<string, View>();
  const copies: View[] = [];
  for (const id of new Set([...l.keys(), ...r.keys()])) {
    const a = l.get(id),
      z = r.get(id),
      old = b.get(id);
    let picked = a;
    if (equal(a, old)) picked = z;
    else if (!equal(z, old) && !equal(a, z)) {
      const result = await resolve(
        `${table} / ${a?.name || z?.name}${!a ? "（本机已删除）" : !z ? "（远程已删除）" : ""}`,
        !!a && !!z,
      );
      if (result === "remote") picked = z;
      if (result === "both" && z)
        copies.push({ ...z, syncId: crypto.randomUUID() });
    }
    if (picked) keep.set(id, { ...picked });
  }
  if (!keep.size) throw Error(`${table} 合并后没有视图，请选择上传或下载`);
  const common = (m: Map<string, View>) =>
    [...m.keys()].filter(
      (id) => l.has(id) && r.has(id) && b.has(id) && keep.has(id),
    );
  const first = await reconcile(
    common(l),
    common(r),
    common(b),
    table + " / 视图顺序",
    resolve,
  );
  const order =
    equal(first, common(r)) && !equal(first, common(l))
      ? [...r.keys(), ...l.keys()]
      : [...l.keys(), ...r.keys()];
  const views = [...new Set(order)]
    .filter((k) => keep.has(k))
    .map((k) => keep.get(k)!);
  const used = new Set<string>();
  for (const view of [...views, ...copies]) {
    if (used.has(view.name!) || copies.includes(view)) {
      const name = view.name;
      for (let i = 1; ; i++)
        if (!used.has(`${name} 副本 ${i}`)) {
          view.name = `${name} 副本 ${i}`;
          break;
        }
    }
    used.add(view.name!);
  }
  const preferred = await reconcile(
    local.preferred,
    remote.preferred,
    base?.preferred,
    table + " / 默认视图",
    resolve,
  );
  return {
    views: [...views, ...copies],
    preferred: preferred && used.has(preferred) ? preferred : undefined,
  };
}
