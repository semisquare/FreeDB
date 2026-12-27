import {
  CalendarDays,
  Hash,
  CircleChevronDown,
  CaseSensitive,
  UserRound,
  Braces,
  Wallet,
  Clock3,
  Percent,
  Star,
  SquareCheck,
  ListChecks,
  Link,
  Mail,
  AlignLeft,
  ChartNoAxesColumn,
} from "lucide-react";
import type { Col, Row } from "./data";
import { Tag } from "./Choices";
export function format(c: Col) {
  if (/bool/i.test(c.type)) return "复选框";
  if (/(金额|单价)$/.test(c.name)) return "货币";
  if (/姓名/.test(c.name)) return "使用者";
  if (/状态|等级/.test(c.name)) return "单选";
  if (/timestamp|datetime/i.test(c.type)) return "时间戳";
  if (/date/i.test(c.type)) return "日期";
  if (/int|float|real|double|decimal|numeric|number/i.test(c.type))
    return "数字";
  return "文本";
}
const groups = {
  文本类: { 文本: CaseSensitive, 长文本: AlignLeft },
  数值类: {
    数字: Hash,
    货币: Wallet,
    百分比: Percent,
    进度: ChartNoAxesColumn,
    评分: Star,
  },
  选择类: { 单选: CircleChevronDown, 多选: ListChecks, 复选框: SquareCheck },
  时间类: { 日期: CalendarDays, 时间戳: Clock3 },
  人员与联系: { 使用者: UserRound, 邮箱: Mail, 链接: Link },
  结构化数据: { JSON: Braces },
};
export const displayTypes = Object.fromEntries(
  Object.entries(groups).map(([label, entries]) => [
    label,
    Object.keys(entries),
  ]),
);
export const icons: Record<string, typeof Hash> = Object.fromEntries(
  Object.values(groups).flatMap((group) => Object.entries(group)),
);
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
  if (type === "复选框")
    return (
      <input
        aria-label={name}
        type="checkbox"
        checked={!!Number(v)}
        readOnly
        style={{ pointerEvents: "none" }}
      />
    );
  if (type === "进度")
    return (
      <progress
        max={100}
        value={Number(v)}
        style={{ width: "75%", accentColor: "var(--teal)" }}
      />
    );
  if (type === "评分")
    return (
      <span style={{ color: "#e49b17" }}>
        {"★".repeat(Math.min(5, Math.max(0, Number(v))))}
      </span>
    );
  if (type === "百分比") return <>{s}%</>;
  if (type === "多选")
    return (
      <>
        {s.split(/[,，]/).map((x, i) => (
          <span key={i} className={"pill " + tone}>
            {x}
          </span>
        ))}
      </>
    );
  if (type === "单选" && s) return <Tag field={name} value={s} />;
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
  if (name.endsWith("编号")) return <span className="code">{s}</span>;
  return <>{s}</>;
}
export function convert(s: string, c: Col, type: string) {
  if (type === "复选框") {
    if (!/^(0|1|true|false|是|否)$/i.test(s))
      throw Error("复选框仅接受 0、1、是或否");
    return +/^(1|true|是)$/i.test(s);
  }
  if (
    type === "日期" &&
    s &&
    (!/^\d{4}-\d\d-\d\d$/.test(s) ||
      isNaN(Date.parse(s)) ||
      new Date(s).toISOString().slice(0, 10) !== s)
  )
    throw Error("请输入有效日期 YYYY-MM-DD");
  if (type === "日期" && !s) {
    if (c.notNull) throw Error("日期不能为空");
    return null;
  }
  if (type === "时间戳" && s && isNaN(Date.parse(s)))
    throw Error("请输入有效时间");
  if (type === "JSON" || /json/i.test(c.type))
    return JSON.stringify(JSON.parse(s));
  if (
    ["数字", "货币", "百分比", "进度", "评分"].includes(type) ||
    format(c) === "数字"
  ) {
    if (!s.trim()) return null;
    const n = Number(s);
    if (type === "评分" && (!Number.isInteger(n) || n < 0 || n > 5))
      throw Error("评分范围 0–5");
    if (type === "进度" && (n < 0 || n > 100)) throw Error("进度范围 0–100");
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
