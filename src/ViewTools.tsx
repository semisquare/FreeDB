import { useState } from "react";
import type { Adapter, Col } from "./data";
import type { View } from "./store";
import { download } from "./main";
import { aggregate, statistic, where } from "./query";
import { relation } from "./formula";
import { periods, rangeRule } from "./period";

type Props = { db: Adapter; table: string; cols: Col[] };
function columns(cols: Col[], v: View) {
  return [
    ...cols,
    ...(v.computed || []).map(({ name }) => ({
      name,
      virtual: true,
      pk: false,
      type: "REAL",
    })),
  ];
}
export function FormulaEditor({
  db,
  table,
  cols,
  v,
  apply,
}: Props & { v: View; apply: (p: View) => void }) {
  const [items, set] = useState(v.computed || []),
    [error, fail] = useState("");
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        const patch = {
          computed: items,
          formula: String(new FormData(e.currentTarget).get("legacy") || ""),
        };
        try {
          await db.read(
            table,
            columns(cols, patch),
            { computed: items, size: 1 },
            0,
            "",
          );
          apply(patch);
        } catch (e) {
          fail(String(e));
        }
      }}
    >
      <small>
        当前视图的只读字段，可筛选、排序及汇总。只引用原表字段；支持四则运算、比较、IF、ABS、ROUND、COALESCE、YEAR、MONTH、DAY。
      </small>
      <small>{"IF({数量} > 0, ROUND({单价} * {数量}, 2), 0)"}</small>
      <details>
        <summary>跨表关联求和</summary>
        {'ROLLUP("明细","订单号",{编号},"数量")'}
        <p>可追加两个参数指定筛选字段及匹配文本。关联表须在当前数据库中。</p>
      </details>
      {items.map((item, i) => (
        <div className="stack" key={i}>
          <div className="stat">
            <input
              required
              placeholder="字段名称"
              value={item.name}
              onChange={(e) =>
                set(
                  items.map((x, j) =>
                    j === i ? { ...x, name: e.target.value } : x,
                  ),
                )
              }
            />
            <button
              type="button"
              onClick={() => set(items.filter((_, j) => j !== i))}
            >
              移除
            </button>
          </div>
          <textarea
            required
            placeholder="{单价} * {数量}"
            value={item.expression}
            onChange={(e) =>
              set(
                items.map((x, j) =>
                  j === i ? { ...x, expression: e.target.value } : x,
                ),
              )
            }
          />
        </div>
      ))}
      <button
        type="button"
        className="outline"
        onClick={() => set([...items, { name: "", expression: "" }])}
      >
        添加公式字段
      </button>
      {v.formula && (
        <label>
          旧版本地计算列
          <input name="legacy" defaultValue={v.formula} />
        </label>
      )}
      {error && <div className="error">{error}</div>}
      <button className="primary">应用</button>
    </form>
  );
}

export function decode(raw: string, cols: Col[]) {
  if (raw.length > 1000000) throw Error("配置过大");
  const data = JSON.parse(raw);
  const views: View[] = data.views;
  if (
    data.version !== 1 ||
    !Array.isArray(views) ||
    !views.length ||
    views.length > 100 ||
    new Set(views.map((v) => v.name)).size !== views.length
  )
    throw Error("视图配置格式错误");
  for (const v of views) {
    const strings = (values: unknown[]) => {
      if (values.some((x) => x !== undefined && typeof x !== "string"))
        throw Error("配置中存在无效文本");
    };
    const numbers = (values: unknown[]) => {
      if (values.some((x) => x !== undefined && !Number.isFinite(x)))
        throw Error("配置中存在无效数值");
    };
    for (const arr of [v.computed, v.sorts, v.panels])
      if (arr !== undefined && !Array.isArray(arr))
        throw Error("视图列表格式错误");
    strings([
      v.mode,
      v.name,
      v.formula,
      v.cards?.title,
      v.cards?.group,
      v.cards?.cover,
      v.cards?.sub,
      v.range?.field,
      v.range?.start,
      v.range?.end,
    ]);
    numbers([v.height, v.tabWidth, ...Object.values(v.width || {})]);
    if (v.tabWidth != null && (v.tabWidth < 80 || v.tabWidth > 360))
      throw Error("视图宽度超出范围");
    if (
      v.totalScope &&
      !["全部匹配记录", "全表", "当前页", "勾选记录"].includes(v.totalScope)
    )
      throw Error("无效统计范围");
    for (const d of Object.values(v.dates || {})) {
      strings([d.format, d.initial, d.fixed]);
      if (!["无", "今天", "昨天", "明天", "指定日期"].includes(d.initial))
        throw Error("无效默认日期");
    }
    if (v.range && !periods.includes(v.range.preset))
      throw Error("无效日期范围");
    if (
      typeof v.name !== "string" ||
      !v.name.trim() ||
      !["表格", "图表", "卡片", "看板"].includes(v.mode || "表格") ||
      (v.size !== undefined &&
        (!Number.isInteger(v.size) || v.size < 1 || v.size > 5000))
    )
      throw Error("无效视图");
    for (const arr of [v.order, v.hidden])
      if (
        arr &&
        (!Array.isArray(arr) || arr.some((n) => typeof n !== "string"))
      )
        throw Error("无效字段列表");
    for (const obj of [v.formats, v.options, v.totals])
      if (obj && Object.values(obj).some((x) => typeof x !== "string"))
        throw Error("字段设置格式错误");
    const all = columns(cols, v);
    relation("check", all, v);
    where(all, "", v.rules, rangeRule(v));
    for (const s of v.sorts || [])
      if (!all.some((c) => c.name === s.field)) throw Error("排序字段不存在");
    for (const [n, op] of Object.entries(v.totals || {}))
      if (op) statistic(op, n);
    for (const p of v.panels || []) {
      strings([
        p.calculation,
        p.seriesName,
        p.unit,
        p.color,
        p.comparison,
        p.display,
        p.kind,
        p.period,
        p.sort,
        p.scope,
      ]);
      numbers([p.decimals, p.target, p.threshold, p.span, p.height, p.limit]);
      if (p.series && !Array.isArray(p.series)) throw Error("无效指标");
      for (const s of p.series || [])
        strings([s.metric, s.name, s.color, s.op]);
      if (
        typeof p.title !== "string" ||
        typeof p.id !== "string" ||
        typeof p.group !== "string" ||
        typeof p.metric !== "string"
      )
        throw Error("图表配置错误");
      aggregate("check", all, v, "", p);
    }
  }
  return views;
}

export function ViewTransfer({
  db,
  table,
  cols,
  views,
  apply,
  toast,
}: Props & {
  views: View[];
  apply: (items: View[]) => void;
  toast: (s: string) => void;
}) {
  const [error, fail] = useState(""),
    [busy, set] = useState(false);
  const raw = JSON.stringify({ version: 1, table, views }, null, 2);
  async function run(action: () => Promise<void>) {
    set(true);
    fail("");
    try {
      await action();
    } catch (e) {
      fail(String(e));
    } finally {
      set(false);
    }
  }
  function load(text: string) {
    const next = decode(text, cols);
    if (
      confirm(
        `用 ${next.length} 个视图替换「${table}」的本地配置？仅加载可信来源，配置可能包含外部封面链接及跨表公式。`,
      )
    )
      apply(next);
  }
  return (
    <details>
      <summary>迁移与同步 · 本表全部视图</summary>
      <fieldset className="stack" disabled={busy}>
        <button
          onClick={() =>
            download(
              new Blob([raw], { type: "application/json" }),
              table + ".views.json",
            )
          }
        >
          导出视图 JSON
        </button>
        <label>
          导入 JSON
          <input
            type="file"
            accept=".json"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file)
                void run(async () => {
                  if (file.size > 4000000) throw Error("配置过大");
                  load(await file.text());
                });
            }}
          />
        </label>
        <small>
          手动同步。上传会创建 _freedb_views_v1
          并覆盖本表共享配置。数据库用户可以读取筛选值等设置。不含连接凭证或数据行。
        </small>
        <button
          onClick={() =>
            run(async () => {
              if (!confirm("确认写入数据库并覆盖此表的共享视图配置？")) return;
              decode(raw, cols);
              await db.publish(table, raw);
              toast("共享视图已更新");
            })
          }
        >
          上传到数据库
        </button>
        <button onClick={() => run(async () => load(await db.pull(table)))}>
          从数据库载入
        </button>
      </fieldset>
      {error && <div className="error">{error}</div>}
    </details>
  );
}
