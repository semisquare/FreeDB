import {
  CalendarDays,
  Hash,
  CircleChevronDown,
  CaseSensitive,
  UserRound,
  Braces,
  Wallet,
  Clock3,
} from "lucide-react";
import type { Col, Row } from "./data";
export function format(c: Col) {
  if (c.name === "订单金额" || c.name === "单价") return "货币";
  if (/姓名/.test(c.name)) return "使用者";
  if (/状态|等级/.test(c.name)) return "单选";
  if (/timestamp|datetime/i.test(c.type)) return "时间戳";
  if (/date/i.test(c.type)) return "日期";
  if (/int|float|real|double|decimal|numeric|number/i.test(c.type))
    return "数字";
  return "文本";
}
export const icons: Record<string, typeof Hash> = {
  文本: CaseSensitive,
  数字: Hash,
  货币: Wallet,
  单选: CircleChevronDown,
  使用者: UserRound,
  日期: CalendarDays,
  时间戳: Clock3,
  JSON: Braces,
};
const tones: Record<string, string> = {
  已完成: "green",
  运输中: "blue",
  待付款: "gold",
  已取消: "gray",
  处理中: "purple",
  已签收: "green",
  未发货: "gold",
};
export function text(v: any): string {
  return v == null
    ? ""
    : typeof v === "object"
      ? v instanceof Uint8Array
        ? "[BLOB]"
        : JSON.stringify(v)
      : String(v);
}
export function Cell({
  value: v,
  type,
  name,
}: {
  value: any;
  type: string;
  name: string;
}) {
  const s = text(v),
    tone = ["purple", "blue", "green", "gold", "pink", "cyan"][
      (s.charCodeAt(s.length - 1) || 0) % 6
    ];
  if (v == null) return <span className="dim">NULL</span>;
  if (type === "单选" && s)
    return (
      <span className={"pill " + (tones[s] || tone)}>
        <i />
        {s}
      </span>
    );
  if (type === "使用者" && s)
    return (
      <span className="person">
        <b className={tone}>{s[0]}</b>
        {s}
      </span>
    );
  if (type === "货币" && Number.isFinite(Number(v)))
    return (
      <span className="money">
        ¥{" "}
        {Number(v).toLocaleString("en-US", {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        })}
      </span>
    );
  if (name === "订单编号") return <span className="code">{s}</span>;
  return <>{s}</>;
}
export function convert(s: string, c: Col, type: string) {
  if (type === "JSON" || /json/i.test(c.type))
    return JSON.stringify(JSON.parse(s));
  if (type === "数字" || type === "货币" || format(c) === "数字") {
    if (!s.trim()) return null;
    const n = Number(s);
    if (
      !Number.isFinite(n) ||
      (/int/i.test(c.type) && !Number.isSafeInteger(n))
    )
      throw Error("请输入有效数字，整数需在安全范围内");
    return n;
  }
  return s;
}
// Only arithmetic and named fields, never JavaScript.
export function calculate(input: string, row: Row) {
  const s = input.trim();
  let pos = 0;
  const peek = () => {
    while (s[pos] === " ") pos++;
    return s[pos];
  };
  function atom(): number {
    const ch = peek();
    if (ch === "-") {
      pos++;
      return -atom();
    }
    if (ch === "(") {
      pos++;
      const v = sum();
      if (peek() !== ")") throw Error();
      pos++;
      return v;
    }
    const m = /^(?:\{([^}]+)\}|(\d+(?:\.\d+)?))/.exec(s.slice(pos));
    if (!m) throw Error();
    pos += m[0].length;
    return Number(m[1] ? row[m[1]] : m[2]);
  }
  function product() {
    let v = atom();
    while (peek() === "*" || peek() === "/") {
      const op = s[pos++],
        b = atom();
      v = op === "*" ? v * b : v / b;
    }
    return v;
  }
  function sum() {
    let v = product();
    while (peek() === "+" || peek() === "-") {
      const op = s[pos++],
        b = product();
      v = op === "+" ? v + b : v - b;
    }
    return v;
  }
  try {
    const v = sum();
    return pos === s.length && Number.isFinite(v) ? +v.toFixed(6) : "—";
  } catch {
    return "—";
  }
}
