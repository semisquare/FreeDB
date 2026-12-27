import { useState, useEffect, useRef } from "react";
import { init, use, type ECharts } from "echarts/core";
import {
  BarChart,
  LineChart,
  PieChart,
  ScatterChart,
  RadarChart,
  FunnelChart,
} from "echarts/charts";
import {
  GridComponent,
  LegendComponent,
  TooltipComponent,
  RadarComponent,
} from "echarts/components";
import { CanvasRenderer } from "echarts/renderers";
import {
  Copy,
  Download,
  GripVertical,
  Maximize2,
  Plus,
  Settings2,
  Trash2,
} from "lucide-react";
import { Dialog } from "./main";
import { Rules, options, incomplete } from "./Filters";
import { aggregates } from "./query";
import type { Adapter, Col, Row } from "./data";
import type { Panel, View } from "./store";
use([
  CanvasRenderer,
  BarChart,
  PieChart,
  LineChart,
  ScatterChart,
  RadarChart,
  FunnelChart,
  GridComponent,
  LegendComponent,
  TooltipComponent,
  RadarComponent,
]);
type Source = {
  db: Adapter;
  table: string;
  cols: Col[];
  v: View;
  search: string;
  revision: number;
  rows: Row[];
  selected: number[];
  setSelected: (items: number[]) => void;
};
const kinds = [
  "柱状图",
  "条形图",
  "折线图",
  "面积图",
  "饼图",
  "环形图",
  "散点图",
  "雷达图",
  "漏斗图",
  "指标",
  "汇总表",
];
function Tile({
  p,
  source,
  edit,
  remove,
  duplicate,
  resize,
}: {
  p: Panel;
  source: Source;
  edit: () => void;
  remove: () => void;
  duplicate: () => void;
  resize: (h: number) => void;
}) {
  const [values, set] = useState<Row[]>([]),
    [error, fail] = useState(""),
    [full, expand] = useState(false);
  const ref = useRef<HTMLDivElement>(null),
    instance = useRef<ECharts>();
  const { db, table, cols, v, search, revision } = source;
  const subset =
    p.scope === "当前页"
      ? source.rows
      : p.scope === "勾选记录"
        ? source.rows.filter((_, i) => source.selected.includes(i))
        : undefined;
  const signature = JSON.stringify([
    subset?.map((row) => cols.filter((c) => c.pk).map((c) => row[c.name])),
    v.rules,
    search,
    revision,
    p.group,
    p.op,
    p.metric,
    p.rules,
    p.period,
    p.sort,
    p.limit,
    p.scope,
    p.kind,
  ]);
  useEffect(() => {
    let live = true;
    fail("");
    set([]);
    db.summarize(table, cols, v, search, p, subset)
      .then((rows) => {
        if (live) set(rows);
      })
      .catch((e) => {
        if (live) fail(e.message);
      });
    return () => {
      live = false;
    };
  }, [signature]);
  useEffect(() => {
    if (!ref.current || !values.length) return;
    const el = ref.current,
      chart = (instance.current = init(el));
    const data = values.map((r) => ({
      name: String(r.label ?? "空值"),
      value: Number(r.value) || 0,
    }));
    const names = data.map((x) => x.name),
      horizontal = p.kind === "条形图",
      pie = ["环形图", "饼图"].includes(p.kind);
    const color = getComputedStyle(el).color;
    const label = { show: !!p.labels, color };
    const category = {
      type: "category",
      data: names,
      axisLabel: { color, hideOverlap: true, width: 98, overflow: "truncate" },
    };
    const axis = { type: "value", axisLabel: { color } };
    const line = ["折线图", "面积图"].includes(p.kind);
    chart.setOption({
      color: [
        p.color || "#129c84",
        "#658ae8",
        "#efad49",
        "#a18be2",
        "#f17b83",
        "#46bfcf",
        "#bac664",
      ],
      tooltip: { renderMode: "richText" },
      textStyle: { color },
      legend: {
        show: p.legend !== false,
        bottom: 0,
        type: "scroll",
        textStyle: { color },
      },
      ...(pie || p.kind === "漏斗图"
        ? {
            series: [
              {
                type: pie ? "pie" : "funnel",
                radius: p.kind === "环形图" ? ["42%", "68%"] : "68%",
                data,
                label,
              },
            ],
          }
        : p.kind === "雷达图"
          ? {
              radar: {
                indicator: names.map((name) => ({
                  name,
                  max: Math.max(1, ...data.map((x) => x.value)),
                })),
              },
              series: [
                {
                  type: "radar",
                  data: [{ value: data.map((x) => x.value), name: p.title }],
                  label,
                },
              ],
            }
          : {
              grid: {
                left: 12,
                right: 26,
                top: 24,
                bottom: 42,
                containLabel: true,
              },
              xAxis: horizontal ? axis : category,
              yAxis: horizontal ? category : axis,
              series: [
                {
                  name: p.op === "记录数" ? p.op : p.metric + " · " + p.op,
                  type: line ? "line" : p.kind === "散点图" ? "scatter" : "bar",
                  barMaxWidth: 62,
                  areaStyle: p.kind === "面积图" ? {} : undefined,
                  smooth: line,
                  itemStyle: { borderRadius: 5 },
                  data,
                  label,
                },
              ],
            }),
    });
    const obs = new ResizeObserver(() => chart.resize());
    obs.observe(el);
    return () => {
      obs.disconnect();
      chart.dispose();
      instance.current = undefined;
    };
  }, [values, p, full]);
  useEffect(() => {
    if (!full) return;
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape") expand(false);
    };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [full]);
  return (
    <article
      className={"tile " + (full ? "expanded" : "")}
      style={{ height: full ? "auto" : p.height || 350 }}
    >
      <header>
        <GripVertical />
        <strong>{p.title}</strong>
        <div className="spacer" />
        <button title="编辑图表" aria-label="编辑图表" onClick={edit}>
          <Settings2 />
        </button>
        <button title="复制图表" onClick={duplicate}>
          <Copy />
        </button>
        <button title="全屏" onClick={() => expand(!full)}>
          <Maximize2 />
        </button>
        {!["汇总表", "指标"].includes(p.kind) && (
          <button
            title="导出 PNG"
            disabled={!values.length}
            onClick={() => {
              const a = document.createElement("a");
              a.href = instance.current!.getDataURL({
                pixelRatio: 2,
                backgroundColor: getComputedStyle(document.body.parentElement!)
                  .backgroundColor,
              });
              a.download = p.title + ".png";
              a.click();
            }}
          >
            <Download />
          </button>
        )}
        <button title="删除图表" onClick={remove}>
          <Trash2 />
        </button>
      </header>
      <small>
        {p.scope || "全部匹配记录"}
        {p.rules?.items.length ? " · 独立筛选" : ""} ·{" "}
        {p.kind !== "指标" ? `${p.group} · 最多 ${p.limit || 50} 组 · ` : ""}
        {p.metric} {p.op}
      </small>
      {error ? (
        <div className="error">{error}</div>
      ) : !values.length ? (
        <div className="empty">暂无数据</div>
      ) : p.kind === "指标" ? (
        <h1 style={{ margin: "auto", fontSize: 40, color: p.color }}>
          {values[0].value?.toLocaleString() ?? "—"}
        </h1>
      ) : p.kind === "汇总表" ? (
        <div style={{ overflow: "auto" }}>
          {values.map((r, i) => (
            <p className="stat" key={i}>
              {r.label ?? "空值"}
              <b>{r.value}</b>
            </p>
          ))}
        </div>
      ) : (
        <div ref={ref} style={{ flex: 1, minHeight: 0 }} />
      )}
      {!full && (
        <span
          className="tileResize"
          draggable={false}
          onPointerDown={(e) => {
            e.preventDefault();
            const y = e.clientY,
              h = p.height || 350,
              el = e.currentTarget;
            el.setPointerCapture(e.pointerId);
            el.onpointermove = (m) => {
              el.parentElement!.style.height =
                Math.min(800, Math.max(245, h + m.clientY - y)) + "px";
            };
            el.onlostpointercapture = () => {
              el.onpointermove = null;
              resize(el.parentElement!.offsetHeight);
            };
          }}
        />
      )}
    </article>
  );
}
export default function Dashboard({
  source,
  group,
  update,
}: {
  source: Source;
  group: string;
  update: (part: View) => void;
}) {
  const { v, cols } = source,
    names = cols.map((c) => c.name);
  const [draft, set] = useState<Panel>(),
    drag = useRef("");
  const basic: Panel = {
    id: "initial",
    title: group + "分布",
    kind: "柱状图",
    group,
    op: v.metric ? "求和" : "记录数",
    metric: v.metric || "",
    color: "#129c84",
  };
  const panels = v.panels || [basic];
  function change(p: Partial<Panel>) {
    set({ ...draft!, ...p });
  }
  function put(p: Panel) {
    update({
      panels: panels.some((x) => x.id === p.id)
        ? panels.map((x) => (x.id === p.id ? p : x))
        : [...panels, p],
    });
  }
  return (
    <div className="dashboard">
      <div className="stat">
        <small>拖动图表排序 · 拖动右下角调整高度</small>
        <button
          className="outline"
          onClick={() =>
            set({ ...basic, id: crypto.randomUUID(), title: "新图表" })
          }
        >
          <Plus />
          添加图表
        </button>
      </div>
      {panels.some((p) => p.scope === "勾选记录") && (
        <details style={{ marginBottom: 14 }}>
          <summary>勾选本页记录（已选 {source.selected.length} 条）</summary>
          <div style={{ maxHeight: 190, overflow: "auto" }}>
            {source.rows.map((r, i) => (
              <label
                key={i}
                className="stat"
                style={{ justifyContent: "start", gap: 8 }}
              >
                <input
                  type="checkbox"
                  checked={source.selected.includes(i)}
                  onChange={(e) =>
                    source.setSelected(
                      e.target.checked
                        ? [...source.selected, i]
                        : source.selected.filter((n) => n !== i),
                    )
                  }
                />
                {names
                  .filter((n) => !v.hidden?.includes(n))
                  .slice(0, 4)
                  .map((n) => String(r[n] ?? "—"))
                  .join(" · ")}
              </label>
            ))}
          </div>
        </details>
      )}
      <div className="tiles">
        {panels.map((p, i) => (
          <div
            key={p.id}
            className={p.wide ? "wide" : ""}
            draggable
            onDragStart={() => (drag.current = p.id)}
            onDragEnd={() => (drag.current = "")}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              const list = [...panels],
                j = list.findIndex((x) => x.id === drag.current);
              if (j >= 0) {
                list.splice(i, 0, ...list.splice(j, 1));
                update({ panels: list });
              }
            }}
          >
            <Tile
              p={p}
              source={source}
              edit={() => set(p)}
              resize={(height) => put({ ...p, height })}
              duplicate={() =>
                put({ ...p, id: crypto.randomUUID(), title: p.title + " 副本" })
              }
              remove={() => {
                if (confirm("删除这张图表？"))
                  update({ panels: panels.filter((x) => x !== p) });
              }}
            />
          </div>
        ))}
      </div>
      {draft && (
        <Dialog title="图表设置" close={() => set(undefined)}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (incomplete(draft.rules)) return;
              put(draft);
              set(undefined);
            }}
          >
            <label>
              图表名称
              <input
                required
                value={draft.title}
                onChange={(e) => change({ title: e.target.value })}
              />
            </label>
            <label>
              类型
              <select
                value={draft.kind}
                onChange={(e) => change({ kind: e.target.value })}
              >
                {options(kinds)}
              </select>
            </label>
            {draft.kind !== "指标" && (
              <>
                <label>
                  分组字段
                  <select
                    value={draft.group}
                    onChange={(e) => change({ group: e.target.value })}
                  >
                    {options(names)}
                  </select>
                </label>
                <label>
                  日期粒度
                  <select
                    value={draft.period || "原值"}
                    onChange={(e) => change({ period: e.target.value })}
                  >
                    {options(["原值", "按天", "按周", "按月", "按年"])}
                  </select>
                </label>
                <label>
                  排序
                  <select
                    value={draft.sort || "按分组"}
                    onChange={(e) => change({ sort: e.target.value })}
                  >
                    {options(["按分组", "降序", "升序"])}
                  </select>
                </label>
                <label>
                  分组上限
                  <input
                    type="number"
                    min={1}
                    max={500}
                    required
                    value={draft.limit ?? 50}
                    onChange={(e) => change({ limit: +e.target.value })}
                  />
                </label>
              </>
            )}
            <label>
              统计方式
              <select
                value={draft.op}
                onChange={(e) =>
                  change({
                    op: e.target.value,
                    metric: e.target.value === "记录数" ? "" : draft.metric,
                  })
                }
              >
                {options(aggregates)}
              </select>
            </label>
            {draft.op !== "记录数" && (
              <label>
                统计字段
                <select
                  required
                  value={draft.metric}
                  onChange={(e) => change({ metric: e.target.value })}
                >
                  <option value="">选择字段</option>
                  {options(names)}
                </select>
              </label>
            )}
            <label>
              统计范围
              <select
                value={draft.scope || "全部匹配记录"}
                onChange={(e) => change({ scope: e.target.value })}
              >
                {options([
                  "全部匹配记录",
                  "全表",
                  ...(cols.some((c) => c.pk) ? ["当前页", "勾选记录"] : []),
                ])}
              </select>
            </label>
            <small>“全表”忽略视图搜索及筛选。以下条件仅作用于本图。</small>
            <Rules
              names={names}
              g={draft.rules || { items: [] }}
              set={(rules) => change({ rules })}
            />
            <div className="stat">
              <input
                type="color"
                aria-label="主色"
                value={draft.color || "#129c84"}
                onChange={(e) => change({ color: e.target.value })}
              />
              <label className="flag">
                <input
                  type="checkbox"
                  checked={draft.legend !== false}
                  onChange={(e) => change({ legend: e.target.checked })}
                />
                图例
              </label>
              <label className="flag">
                <input
                  type="checkbox"
                  checked={!!draft.labels}
                  onChange={(e) => change({ labels: e.target.checked })}
                />
                数值
              </label>
              <label className="flag">
                <input
                  type="checkbox"
                  checked={!!draft.wide}
                  onChange={(e) => change({ wide: e.target.checked })}
                />
                整行
              </label>
            </div>
            <button className="primary" disabled={incomplete(draft.rules)}>
              保存图表
            </button>
          </form>
        </Dialog>
      )}
    </div>
  );
}
