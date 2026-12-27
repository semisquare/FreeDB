import { useState } from "react";
import type { Panel, Series, View } from "./store";
import { Rules, incomplete } from "./Filters";
import { aggregates } from "./query";
import { expression } from "./formula";
import { periods, rangeRule } from "./period";
import { Picker } from "./Choices";

export function RangeBar({
  v,
  names,
  update,
}: {
  v: View;
  names: string[];
  update: (v: View) => void;
}) {
  const [range, set] = useState(
    v.range || {
      preset: "全部",
      field: names.find((n) => /日期|date/i.test(n)) || names[0],
    },
  );
  function change(p: Partial<typeof range>) {
    const next = { ...range, ...p };
    set(next);
    if (
      next.preset !== "自定义" ||
      (next.start && next.end && next.start <= next.end)
    )
      update({ range: next });
  }
  return (
    <div className="rangeBar">
      日期范围
      <Picker
        label="日期字段"
        items={names}
        value={range.field}
        onChange={(field) => change({ field })}
      />
      <Picker
        label="全局日期范围"
        items={periods}
        value={range.preset}
        onChange={(preset) => change({ preset })}
      />
      {range.preset === "自定义" && (
        <>
          <input
            aria-label="开始日期"
            type="date"
            value={range.start || ""}
            onChange={(e) => change({ start: e.target.value })}
          />
          至
          <input
            aria-label="结束日期"
            type="date"
            value={range.end || ""}
            onChange={(e) => change({ end: e.target.value })}
          />
          {(!range.start || !range.end || range.start > range.end) && (
            <small>日期不完整，仍按原范围统计</small>
          )}
        </>
      )}
    </div>
  );
}
export const multi = [
  "折线图",
  "面积图",
  "柱状图",
  "条形图",
  "散点图",
  "汇总表",
];
export function invalidSeries(p: Panel, names: string[]) {
  const series = p.series || [];
  if (
    series.some(
      (s) =>
        incomplete(s.rules) || (s.op !== "记录数" && !names.includes(s.metric)),
    )
  )
    return "请补全指标和筛选条件";
  if (p.calculation?.trim()) {
    try {
      expression(
        p.calculation,
        Array.from({ length: series.length + 1 }, (_, i) =>
          String.fromCharCode(65 + i),
        ),
        true,
      );
    } catch (e) {
      return String(e);
    }
  } else if (series.length && !multi.includes(p.kind))
    return "此类型需要填写计算公式，例如 A - B";
  return "";
}
export function Indicators({
  p,
  names,
  change,
}: {
  p: Panel;
  names: string[];
  change: (part: Partial<Panel>) => void;
}) {
  const series = p.series || [];
  function patch(i: number, s: Partial<Series>) {
    change({ series: series.map((x, j) => (i === j ? { ...x, ...s } : x)) });
  }
  return (
    <>
      <details open={!!series.length || !!p.calculation}>
        <summary>多指标与计算 · {1 + series.length} 个指标</summary>
        <div className="stack">
          <label>
            A · 上方指标名称
            <input
              value={p.seriesName || ""}
              placeholder="自动命名"
              onChange={(e) => change({ seriesName: e.target.value })}
            />
          </label>
          {series.map((s, i) => (
            <fieldset className="stack" key={i}>
              <legend>指标 {String.fromCharCode(66 + i)}</legend>
              <div className="stat">
                <input
                  placeholder="指标名称"
                  value={s.name || ""}
                  onChange={(e) => patch(i, { name: e.target.value })}
                />
                <input
                  type="color"
                  aria-label="系列颜色"
                  value={s.color || "#658ae8"}
                  onChange={(e) => patch(i, { color: e.target.value })}
                />
                <button
                  type="button"
                  onClick={() =>
                    change({ series: series.filter((_, j) => j !== i) })
                  }
                >
                  移除
                </button>
              </div>
              <Picker
                label="指标统计"
                items={aggregates}
                value={s.op}
                onChange={(op) => patch(i, { op })}
              />
              {s.op !== "记录数" && (
                <Picker
                  label="指标字段"
                  items={names}
                  value={s.metric}
                  onChange={(metric) => patch(i, { metric })}
                />
              )}
              <Rules
                names={names}
                g={s.rules || { items: [] }}
                set={(rules) => patch(i, { rules })}
              />
            </fieldset>
          ))}
          <button
            type="button"
            className="outline"
            disabled={series.length >= 25}
            onClick={() =>
              change({
                series: [
                  ...series,
                  {
                    metric: p.metric || names[0],
                    op: p.op,
                    color: ["#658ae8", "#efad49", "#e46775"][series.length % 3],
                  },
                ],
              })
            }
          >
            添加指标
          </button>
          <label>
            计算公式
            <input
              placeholder="例如 (A - B) / A"
              value={p.calculation || ""}
              onChange={(e) => change({ calculation: e.target.value })}
            />
          </label>
          <small>
            填写后仅显示计算结果。除数为零时留空。多指标时上方筛选只作用于 A。
          </small>
        </div>
      </details>
      {p.kind === "指标" && (
        <details>
          <summary>指标格式、目标与比较</summary>
          <div className="stack">
            <label>
              显示格式
              <Picker
                label="显示格式"
                items={["数字", "货币", "百分比"]}
                value={p.display || "数字"}
                onChange={(display) => change({ display })}
              />
            </label>
            <label>
              单位
              <input
                value={p.unit || ""}
                onChange={(e) => change({ unit: e.target.value })}
              />
            </label>
            {(["decimals", "target", "threshold"] as const).map((key, i) => (
              <label key={key}>
                {["小数位数", "目标值（正数）", "高亮阈值（大于等于）"][i]}
                <input
                  type="number"
                  step={i ? "any" : 1}
                  min={i === 0 ? 0 : i === 1 ? 0.000001 : undefined}
                  max={i ? undefined : 10}
                  value={p[key] ?? ""}
                  onChange={(e) =>
                    change({
                      [key]:
                        e.target.value === ""
                          ? undefined
                          : Number(e.target.value),
                    })
                  }
                />
              </label>
            ))}
            <label>
              高亮颜色
              <input
                type="color"
                value={p.highlight || "#da5151"}
                onChange={(e) => change({ highlight: e.target.value })}
              />
            </label>
            <label>
              同期比较
              <Picker
                label="同期比较"
                items={["关闭", "同比", "环比", "上一周期"]}
                value={p.comparison || "关闭"}
                onChange={(comparison) =>
                  change({
                    comparison: comparison === "关闭" ? undefined : comparison,
                  })
                }
              />
            </label>
            <small>
              比较需设置全局日期范围，适用于全部匹配记录和全表。上一周期取紧邻的等长天数。
            </small>
          </div>
        </details>
      )}
      {!p.wide && (
        <label>
          面板宽度
          <Picker
            label="面板宽度"
            items={["2", "3", "4"]}
            value={String(p.span || 3)}
            format={(s) => ["三分之一", "二分之一", "三分之二"][+s - 2]}
            onChange={(s) => change({ span: +s })}
          />
        </label>
      )}
    </>
  );
}
function format(x: number | null, p: Panel) {
  if (x == null || !Number.isFinite(Number(x))) return "—";
  const style =
    p.display === "货币"
      ? "currency"
      : p.display === "百分比"
        ? "percent"
        : "decimal";
  const digits = Math.min(
    10,
    Math.max(0, p.decimals ?? (style === "decimal" ? 3 : 2)),
  );
  return (
    Number(x).toLocaleString("zh-CN", {
      style,
      currency: "CNY",
      minimumFractionDigits:
        p.decimals === undefined && style === "decimal" ? 0 : digits,
      maximumFractionDigits: digits,
    }) + (p.unit || "")
  );
}
export function Indicator({
  p,
  v,
  value,
  previous,
}: {
  p: Panel;
  v: View;
  value: number | null;
  previous?: number | null;
}) {
  const color =
    value != null && p.threshold != null && value >= p.threshold
      ? p.highlight || "#da5151"
      : p.color;
  const period = p.comparison && rangeRule(v, p.comparison)?.items[0];
  return (
    <div className="indicator">
      <h1 style={{ color }}>{format(value, p)}</h1>
      {p.comparison && (
        <small>
          {p.comparison}{" "}
          {period &&
          typeof period === "object" &&
          "a" in period &&
          !["当前页", "勾选记录"].includes(p.scope || "") ? (
            <span title={`${period.a} — ${period.b}`}>
              {format(previous ?? null, p)} ·{" "}
              {previous && value != null
                ? ((value - previous) / Math.abs(previous)).toLocaleString(
                    "zh-CN",
                    {
                      style: "percent",
                      signDisplay: "always",
                      maximumFractionDigits: 2,
                    },
                  )
                : "—"}
            </span>
          ) : (
            "请选择日期范围和跨页统计"
          )}
        </small>
      )}
      {p.target != null && p.target > 0 && value != null && (
        <>
          <progress
            style={{ accentColor: color }}
            max={p.target}
            value={Math.max(0, value)}
          />
          <small>
            目标 {format(p.target, p)} · {((value / p.target) * 100).toFixed(1)}
            %
          </small>
        </>
      )}
    </div>
  );
}
