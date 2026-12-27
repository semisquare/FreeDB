import { Plus, X } from "lucide-react";
import { useState } from "react";
import type { Group, Rule } from "./store";
import { operators, noValue } from "./query";
export function options(items: string[]) {
  return items.map((n) => (
    <option key={n} value={n}>
      {n}
    </option>
  ));
}
export const rule = (field: string): Rule => ({ field, op: "等于", a: "" });
export function summary(g?: Group): string {
  return (g?.items || [])
    .map((x) =>
      "items" in x
        ? `(${summary(x)})`
        : x.off
          ? ""
          : `${x.field} ${x.op} ${noValue(x.op) ? "" : x.a}${x.op === "介于" ? " ~ " + x.b : ""}`,
    )
    .filter(Boolean)
    .join(g?.any ? " 或 " : " 且 ");
}
export function Rules({
  names,
  g,
  set,
  depth = 0,
}: {
  names: string[];
  g: Group;
  set: (x: Group) => void;
  depth?: number;
}) {
  function patch(i: number, p: Partial<Rule> | Group) {
    set({ ...g, items: g.items.map((x, j) => (i === j ? { ...x, ...p } : x)) });
  }
  return (
    <div className="rules">
      <select
        aria-label="组合方式"
        value={g.any ? "or" : "and"}
        onChange={(e) => set({ ...g, any: e.target.value === "or" })}
      >
        <option value="and">满足全部条件 AND</option>
        <option value="or">满足任意条件 OR</option>
      </select>
      {g.items.map((x, i) => (
        <div key={i} className="clause">
          {"items" in x ? (
            <Rules
              names={names}
              g={x}
              set={(p) => patch(i, p)}
              depth={depth + 1}
            />
          ) : (
            <>
              <input
                type="checkbox"
                aria-label="启用条件"
                checked={!x.off}
                onChange={() => patch(i, { off: !x.off })}
              />
              <select
                aria-label="筛选字段"
                value={x.field}
                onChange={(e) => patch(i, { field: e.target.value })}
              >
                {options(names)}
              </select>
              <select
                aria-label="筛选方式"
                value={x.op}
                onChange={(e) => patch(i, { op: e.target.value })}
              >
                {options(operators)}
              </select>
              {!noValue(x.op) && (
                <input
                  required={!x.off}
                  placeholder={x.op.includes("属于") ? "逗号分隔" : "筛选值"}
                  value={x.a}
                  onChange={(e) => patch(i, { a: e.target.value })}
                />
              )}
              {x.op === "介于" && (
                <input
                  required={!x.off}
                  placeholder="上限"
                  value={x.b || ""}
                  onChange={(e) => patch(i, { b: e.target.value })}
                />
              )}
            </>
          )}
          <button
            className="icon"
            type="button"
            aria-label="移除条件"
            onClick={() =>
              set({ ...g, items: g.items.filter((_, j) => i !== j) })
            }
          >
            <X />
          </button>
        </div>
      ))}
      <div className="stat">
        <button
          type="button"
          onClick={() => set({ ...g, items: [...g.items, rule(names[0])] })}
        >
          <Plus />
          添加条件
        </button>
        {depth < 2 && (
          <button
            type="button"
            onClick={() =>
              set({ ...g, items: [...g.items, { items: [rule(names[0])] }] })
            }
          >
            <Plus />
            条件组
          </button>
        )}
      </div>
    </div>
  );
}
export function FilterEditor({
  names,
  initial,
  apply,
}: {
  names: string[];
  initial?: Group;
  apply: (g: Group) => void;
}) {
  const [g, set] = useState<Group>(
    initial?.items.length ? initial : { items: [rule(names[0])] },
  );
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        apply(g);
      }}
    >
      <Rules names={names} g={g} set={set} />
      <button className="primary">应用筛选</button>
      <button type="button" onClick={() => apply({ items: [] })}>
        清除全部
      </button>
    </form>
  );
}
