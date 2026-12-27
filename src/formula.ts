import type { Col } from "./data";
import type { View } from "./store";

export const quote = (s: string) => `"${s.replaceAll('"', '""')}"`;
const literal = (s: string) => `'${s.replaceAll("'", "''")}'`;
// Only emit SQL for recognized tokens. Identifiers and text never become operators.
export function expression(input: string, fields: string[], metric = false) {
  if (!input.trim() || input.length > 2048 || input.includes("\0"))
    throw Error("公式长度应为 1–2048");
  const tokens =
    input.match(
      /\{[^}]+\}|"(?:[^"]|"")*"|\d+(?:\.\d+)?|[a-zA-Z]+|>=|<=|!=|<>|\S/g,
    ) || [];
  let i = 0;
  const peek = () => tokens[i] || "";
  function take(t: string) {
    if (peek() !== t) throw Error(`公式缺少 ${t}`);
    i++;
  }
  function string() {
    const t = peek();
    i++;
    if (!/^"(?:[^"]|"")*"$/.test(t)) throw Error("请用双引号填写名称或文本");
    return t.slice(1, -1).replaceAll('""', '"');
  }
  function atom(): string {
    const t = peek();
    if (t.startsWith('"')) return literal(string());
    i++;
    if (t === "(") {
      const a = parse();
      take(")");
      return `(${a})`;
    }
    if (t === "-") return `(- ${atom()})`;
    if (/^\d/.test(t)) return t;
    if (t.startsWith("{") || (metric && /^[A-Z]$/.test(t))) {
      const n = t.length === 1 ? t : t.slice(1, -1);
      if (!fields.includes(n)) throw Error(`未知字段或指标：${n}`);
      return metric ? quote(n) : `src.${quote(n)}`;
    }
    const fn = t.toUpperCase();
    if (!/^[A-Z]+$/.test(fn)) throw Error("公式格式错误");
    take("(");
    if (fn === "ROLLUP" && !metric) {
      const table = quote(string());
      take(",");
      const key = quote(string());
      take(",");
      const local = parse();
      take(",");
      const value = quote(string());
      let condition = "";
      if (peek() === ",") {
        i++;
        const filter = quote(string());
        take(",");
        condition = ` AND rel.${filter}=${literal(string())}`;
      }
      take(")");
      return `(SELECT coalesce(sum(rel.${value}),0) FROM ${table} AS rel WHERE rel.${key}=${local}${condition})`;
    }
    const args = [parse()];
    while (peek() === ",") {
      i++;
      args.push(parse());
    }
    take(")");
    if (fn === "IF" && args.length === 3)
      return `(CASE WHEN ${args[0]} THEN ${args[1]} ELSE ${args[2]} END)`;
    if (
      (fn === "ROUND" && args.length <= 2) ||
      (fn === "ABS" && args.length === 1) ||
      (fn === "COALESCE" && args.length >= 2)
    )
      return `${fn}(${args.join(",")})`;
    const part = new Map([
      ["YEAR", "Y"],
      ["MONTH", "m"],
      ["DAY", "d"],
    ]).get(fn);
    if (part && args.length === 1)
      return `CAST(strftime('%${part}',${args[0]}) AS INTEGER)`;
    throw Error(`不支持的函数或参数数量：${fn}`);
  }
  const levels = [
    ["=", "!=", "<>", ">", "<", ">=", "<="],
    ["+", "-"],
    ["*", "/"],
  ];
  function parse(level = 0): string {
    if (level === levels.length) return atom();
    let left = parse(level + 1);
    while (levels[level].includes(peek())) {
      const op = tokens[i++],
        right = parse(level + 1);
      left =
        op === "/"
          ? `(1.0*${left}/nullif(${right},0))`
          : `(${left} ${op} ${right})`;
    }
    return left;
  }
  const sql = parse();
  if (i !== tokens.length) throw Error(`无法识别：${peek()}`);
  return sql;
}

export function relation(table: string, cols: Col[], v: View) {
  if (!v.computed?.length) return quote(table);
  const fields = cols.filter((c) => !c.virtual).map((c) => c.name);
  const seen = new Set(fields.map((n) => n.toLowerCase()));
  const extra = v.computed.map(({ name, expression: code }) => {
    if (!name.trim() || seen.has(name.toLowerCase()) || name.includes("\0"))
      throw Error("公式字段名为空或重复");
    seen.add(name.toLowerCase());
    return `${expression(code, fields)} AS ${quote(name)}`;
  });
  return `(SELECT src.*,${extra.join(",")} FROM main.${quote(table)} AS src)`;
}
