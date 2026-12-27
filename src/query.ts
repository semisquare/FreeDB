import type { Col } from "./data";
import type { Group, Panel, Rule, View } from "./store";
export const quote = (s: string) => `"${s.replaceAll('"', '""')}"`;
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
    if (off) return "";
    if (!cols.some((c) => c.name === field))
      throw Error(`字段 ${field} 已不存在，请更新筛选条件`);
    const f = quote(field);
    switch (op) {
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
          .map((x) => bind(x.trim()))
          .join()})`;
      case "介于":
        return `${f} BETWEEN ${bind(a)} AND ${bind(b || "")}`;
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
    return `${f}${sign}${bind(a)}`;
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
];
export function aggregate(
  t: string,
  c: Col[],
  v: View,
  search: string,
  p: Panel,
  subset?: Record<string, any>[],
) {
  let { sql, args } = where(
    c,
    p.scope === "全表" ? "" : search,
    p.scope === "全表" ? undefined : v.rules,
    p.rules,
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
  if (p.op !== "记录数" && !c.some((x) => x.name === p.metric))
    throw Error("请选择统计字段");
  const f = quote(p.group),
    m = quote(p.metric);
  const period = new Map([
    ["按天", "%Y-%m-%d"],
    ["按月", "%Y-%m"],
    ["按年", "%Y"],
    ["按周", "%Y-%W"],
  ]).get(p.period || "");
  const g = kpi ? `'合计'` : period ? `strftime('${period}',${f})` : f;
  const agg = [
    "count(*)",
    `count(distinct ${m})`,
    `sum(${m})`,
    `avg(${m})`,
    `max(${m})`,
    `min(${m})`,
  ][aggregates.indexOf(p.op)];
  if (!agg) throw Error("无效统计方式");
  const order =
    p.sort === "降序" ? "2 DESC" : p.sort === "升序" ? "2 ASC" : "1";
  return {
    sql: `SELECT ${g} AS label, ${agg} AS value FROM ${quote(t)}${sql}${kpi ? "" : ` GROUP BY 1 ORDER BY ${order} LIMIT ?`}`,
    args: kpi ? args : [...args, Math.min(500, Math.max(1, p.limit || 50))],
  };
}
