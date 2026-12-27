import type { Col } from "./data";
import type { Group, Panel, Rule, View } from "./store";
import { expression, quote, relation } from "./formula";
import { rangeRule } from "./period";
export { quote };
export const operators = [
  "等于",
  "不等于",
  "包含",
  "不包含",
  "开头是",
  "结尾是",
  "大于",
  "小于",
  "大于等于",
  "小于等于",
  "介于",
  "属于",
  "不属于",
  "为空",
  "不为空",
  "是 NULL",
  "非 NULL",
  "今天",
  "昨天",
  "本周",
  "本月",
  "今年",
  "最近 7 天",
  "最近 30 天",
  "最近 90 天",
];
export const noValue = (op: string) => operators.indexOf(op) >= 13;
export function where(
  cols: Col[],
  search: string,
  ...groups: (Group | undefined)[]
) {
  const args: (number | string)[] = [];
  const bind = (x: number | string) => {
    args.push(x);
    return "?";
  };
  const leaf = ({ field, op, a, b, off }: Rule) => {
    if (typeof a !== "string" || (b !== undefined && typeof b !== "string"))
      throw Error("无效筛选值");
    if (off) return "";
    if (!cols.some((c) => c.name === field))
      throw Error(`字段 ${field} 已不存在，请更新筛选条件`);
    const f = quote(field);
    const numeric = cols.some((c) => c.name === field && c.virtual);
    const param = (s: string) =>
      bind(
        numeric && s.trim() !== "" && Number.isFinite(Number(s))
          ? Number(s)
          : s,
      );
    switch (op) {
      case "日期范围":
        return `date(${f}) BETWEEN ${bind(a)} AND ${bind(b || "")}`;
      case "为空":
        return `(${f} IS NULL OR ${f}='')`;
      case "不为空":
        return `(${f} IS NOT NULL AND ${f}<>'')`;
      case "是 NULL":
        return `${f} IS NULL`;
      case "非 NULL":
        return `${f} IS NOT NULL`;
      case "包含":
      case "不包含":
        return `instr(lower(${f}),lower(${bind(a)}))${op === "包含" ? ">" : "="}0`;
      case "开头是":
        return `instr(lower(${f}),lower(${bind(a)}))=1`;
      case "结尾是":
        return `substr(${f},-length(${bind(a)}))=${bind(a)}`;
      case "属于":
      case "不属于":
        return `${f} ${op === "属于" ? "" : "NOT"} IN (${a
          .split(/[,，]/)
          .map((x) => param(x.trim()))
          .join()})`;
      case "介于":
        return `${f} BETWEEN ${param(a)} AND ${param(b || "")}`;
    }
    if (noValue(op)) {
      const d = new Date(),
        end = new Date();
      if (op === "本周") d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
      if (op === "本月") d.setDate(1);
      if (op === "今年") d.setMonth(0, 1);
      if (op === "昨天") {
        d.setDate(d.getDate() - 1);
        end.setDate(end.getDate() - 1);
      }
      if (op.startsWith("最近"))
        d.setDate(d.getDate() + 1 - Number(op.split(" ")[1]));
      const iso = (date: Date) =>
        new Date(date.getTime() - date.getTimezoneOffset() * 60000)
          .toISOString()
          .slice(0, 10);
      return `date(${f}) BETWEEN ${bind(iso(d))} AND ${bind(iso(end))}`;
    }
    const sign = new Map([
      ["等于", "="],
      ["不等于", "<>"],
      ["大于", ">"],
      ["小于", "<"],
      ["大于等于", ">="],
      ["小于等于", "<="],
    ]).get(op);
    if (!sign) throw Error("未知运算符");
    if (!sign) throw Error("无效比较");
    return `${f}${sign}${param(a)}`;
  };
  function build(g?: Group): string {
    const terms =
      g?.items
        .map((r) => ("items" in r ? build(r) : leaf(r)))
        .filter(Boolean) || [];
    return terms.length
      ? "(" + terms.join(g?.any ? " OR " : " AND ") + ")"
      : "";
  }
  const clauses = groups.map(build).filter(Boolean);
  if (search)
    clauses.push(
      "(" +
        cols
          .map(
            (c) =>
              `instr(lower(cast(${quote(c.name)} as text)),lower(${bind(search)}))>0`,
          )
          .join(" OR ") +
        ")",
    );
  return { sql: clauses.length ? " WHERE " + clauses.join(" AND ") : "", args };
}
export const aggregates = [
  "记录数",
  "去重计数",
  "求和",
  "平均值",
  "最大值",
  "最小值",
  "非空计数",
  "绝对值求和",
];
export function statistic(op: string, field: string) {
  const m = quote(field);
  switch (op) {
    case "空值计数":
      return `count(*)-count(nullif(${m},''))`;
    case "填写率":
      return `1.0*count(nullif(${m},''))/nullif(count(*),0)`;
    case "已勾选":
      return `count(case when ${m}=1 then 1 end)`;
    case "未勾选":
      return `count(*)-count(case when ${m}=1 then 1 end)`;
    case "勾选比例":
      return `avg(case when ${m}=1 then 1.0 else 0 end)`;
    case "最早日期":
      return `min(date(${m}))`;
    case "最晚日期":
      return `max(date(${m}))`;
    case "日期跨度":
      return `max(julianday(date(${m})))-min(julianday(date(${m})))`;
    case "中位数":
      return `(SELECT avg(val) FROM (SELECT ${m} AS val,row_number() OVER (ORDER BY ${m}) AS pos,count(*) OVER () AS cnt FROM __matched WHERE ${m} IS NOT NULL AND ${m}<>'' ) WHERE pos BETWEEN (cnt+1)/2 AND (cnt+2)/2)`;
  }
  const sql = [
    `count(*)`,
    `count(distinct ${m})`,
    `sum(${m})`,
    `avg(${m})`,
    `max(${m})`,
    `min(${m})`,
    `count(nullif(${m},''))`,
    `sum(abs(${m}))`,
  ][aggregates.indexOf(op)];
  if (!sql) throw Error("未知统计方式");
  return sql;
}
export function aggregate(
  t: string,
  c: Col[],
  v: View,
  search: string,
  p: Panel,
  subset?: Record<string, any>[],
  compare = "",
) {
  let { sql, args } = where(
    c,
    p.scope === "全表" ? "" : search,
    p.scope === "全表" ? undefined : v.rules,
    rangeRule(v, compare),
    p.series?.length ? undefined : p.rules,
  );
  if (subset) {
    const keys = c.filter((x) => x.pk).map((x) => x.name);
    if (!keys.length || subset.some((r) => keys.some((k) => r[k] == null)))
      throw Error("按记录统计需要非空主键");
    const rows = subset.map(
      (r) =>
        "(" +
        keys
          .map((k) => {
            args.push(r[k]);
            return `${quote(k)} IS ?`;
          })
          .join(" AND ") +
        ")",
    );
    sql += (sql ? " AND " : " WHERE ") + `(${rows.join(" OR ") || "0"})`;
  }
  const kpi = p.kind === "指标";
  if (!kpi && !c.some((x) => x.name === p.group)) throw Error("请选择分组字段");
  const f = quote(p.group);
  const period = new Map([
    ["按天", "%Y-%m-%d"],
    ["按月", "%Y-%m"],
    ["按年", "%Y"],
    ["按周", "%Y-%W"],
  ]).get(p.period || "");
  const g = kpi ? `'合计'` : period ? `strftime('${period}',${f})` : f;
  const list = [p, ...(p.series || [])],
    bindings: (number | string)[] = [];
  if (list.length > 26) throw Error("最多 26 个指标");
  const letters = list.map((_, i) => String.fromCharCode(65 + i));
  const columns = list.map((s, i) => {
    if (s.op !== "记录数" && !c.some((x) => x.name === s.metric))
      throw Error("请选择统计字段");
    const filter = where(c, "", list.length > 1 ? s.rules : undefined);
    bindings.push(...filter.args);
    let term =
      statistic(s.op, s.metric) +
      (filter.sql ? ` FILTER (${filter.sql.trim()})` : "");
    if (["求和", "绝对值求和"].includes(s.op)) term = `coalesce(${term},0)`;
    return `${term} AS ${letters[i]}`;
  });
  const calc = p.calculation?.trim()
    ? expression(p.calculation, letters, true)
    : "A";
  const inner = `SELECT ${g} AS label,${columns.join(",")} FROM ${relation(t, c, v)}${sql}${kpi ? "" : " GROUP BY 1"}`;
  const order =
    p.sort === "降序" ? "2 DESC" : p.sort === "升序" ? "2 ASC" : "1";
  return {
    sql: `SELECT label,${calc} AS value,${letters.join(",")} FROM (${inner})${kpi ? "" : ` ORDER BY ${order} LIMIT ?`}`,
    args: [
      ...bindings,
      ...args,
      ...(kpi ? [] : [Math.min(500, Math.max(1, p.limit || 50))]),
    ],
  };
}
