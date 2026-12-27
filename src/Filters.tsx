import { Plus, X, GripVertical, ArrowUp, ArrowDown } from "lucide-react";
import { useState, useContext, useRef, type ReactNode } from "react";
import type { Group, Rule, View } from "./store";
import { Choices, Picker } from "./Choices";
import { operators, noValue } from "./query";
export function options(items: string[]) {
  return items.map((n) => (
    <option key={n} value={n}>
      {n}
    </option>
  ));
}
export const rule = (field: string): Rule => ({ field, op: "等于", a: "" });
export function incomplete(g?: Group): boolean {
  return !!g?.items.some((r) =>
    "items" in r
      ? incomplete(r)
      : !r.off && !noValue(r.op) && (!r.a || (r.op === "介于" && !r.b)),
  );
}
function Ordered<T>({
  items,
  set,
  children,
}: {
  items: T[];
  set: (items: T[]) => void;
  children: (item: T, i: number) => ReactNode;
}) {
  const drag = useRef<number>();
  function move(i: number, j: number) {
    const next = [...items];
    next.splice(j, 0, ...next.splice(i, 1));
    set(next);
  }
  return (
    <>
      {items.map((item, i) => (
        <div
          className="ordered"
          key={i}
          onDragOver={(e) => {
            if (drag.current != null) {
              e.preventDefault();
              e.stopPropagation();
            }
          }}
          onDrop={(e) => {
            if (drag.current != null) {
              e.preventDefault();
              e.stopPropagation();
              move(drag.current, i);
              drag.current = undefined;
            }
          }}
        >
          <div className="ruleOrder">
            <span
              draggable
              title="拖动调整顺序"
              onDragStart={(e) => {
                drag.current = i;
                e.dataTransfer.setData("text/plain", String(i));
              }}
              onDragEnd={() => (drag.current = undefined)}
            >
              <GripVertical />
              {i + 1}
            </span>
            <button
              type="button"
              disabled={!i}
              aria-label="上移规则"
              onClick={() => move(i, i - 1)}
            >
              <ArrowUp />
            </button>
            <button
              type="button"
              disabled={i === items.length - 1}
              aria-label="下移规则"
              onClick={() => move(i, i + 1)}
            >
              <ArrowDown />
            </button>
            <button
              type="button"
              aria-label="移除规则"
              onClick={() => set(items.filter((_, j) => j !== i))}
            >
              <X />
            </button>
          </div>
          {children(item, i)}
        </div>
      ))}
    </>
  );
}
type Sorts = NonNullable<View["sorts"]>;
export function SortEditor({
  names,
  initial,
  apply,
}: {
  names: string[];
  initial?: Sorts;
  apply: (s: Sorts) => void;
}) {
  const [items, set] = useState<Sorts>(
    initial?.length ? initial : [{ field: names[0], desc: false }],
  );
  const free = names.filter((n) => !items.some((x) => x.field === n));
  function patch(i: number, p: Partial<Sorts[number]>) {
    set(items.map((r, j) => (j === i ? { ...r, ...p } : r)));
  }
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        apply(items);
      }}
    >
      <small>从上到下排序，上一列相同时按下一列排序。</small>
      <Ordered items={items} set={set}>
        {(x, i) => (
          <div className="clause">
            <select
              aria-label="排序字段"
              value={x.field}
              onChange={(e) => patch(i, { field: e.target.value })}
            >
              {options(names.filter((n) => n === x.field || free.includes(n)))}
            </select>
            <select
              aria-label="排序方向"
              value={x.desc ? "1" : "0"}
              onChange={(e) => patch(i, { desc: e.target.value === "1" })}
            >
              <option value="0">升序</option>
              <option value="1">降序</option>
            </select>
          </div>
        )}
      </Ordered>
      <button
        type="button"
        disabled={!free.length}
        onClick={() => set([...items, { field: free[0], desc: false }])}
      >
        <Plus />
        添加排序条件
      </button>
      <button className="primary">应用排序</button>
      <button type="button" onClick={() => apply([])}>
        清除排序
      </button>
    </form>
  );
}
export function summary(g?: Group): string {
  return (g?.items || [])
    .map((x) =>
      "items" in x
        ? summary(x)
          ? `(${summary(x)})`
          : ""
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
  const catalog = useContext(Choices);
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
      <Ordered items={g.items} set={(items) => set({ ...g, items })}>
        {(x, i) => (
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
                  onChange={(e) =>
                    patch(i, { field: e.target.value, a: "", b: "" })
                  }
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
                {catalog[x.field] && ["等于", "不等于"].includes(x.op) ? (
                  <>
                    <Picker
                      field={x.field}
                      label="筛选值"
                      value={x.a}
                      filter
                      onChange={(a) => patch(i, { a })}
                    />
                    {!x.off && !x.a && <small>请选择筛选值</small>}
                  </>
                ) : (
                  !noValue(x.op) && (
                    <input
                      required={!x.off}
                      placeholder={
                        x.op.includes("属于") ? "逗号分隔" : "筛选值"
                      }
                      value={x.a}
                      onChange={(e) => patch(i, { a: e.target.value })}
                    />
                  )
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
          </div>
        )}
      </Ordered>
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
        if (incomplete(g)) return;
        apply(g);
      }}
    >
      <Rules names={names} g={g} set={set} />
      <button className="primary" disabled={incomplete(g)}>
        应用筛选
      </button>
      <button type="button" onClick={() => apply({ items: [] })}>
        清除全部
      </button>
    </form>
  );
}
