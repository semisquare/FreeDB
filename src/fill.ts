export type Point = { x: number; y: number };
export type Range = { a: Point; b: Point };
export function bounds({ a, b }: Range) {
  return {
    left: Math.min(a.x, b.x),
    right: Math.max(a.x, b.x),
    top: Math.min(a.y, b.y),
    bottom: Math.max(a.y, b.y),
  };
}
export function contains(r: Range, p: Point) {
  const { left, right, top, bottom } = bounds(r);
  return left <= p.x && p.x <= right && top <= p.y && p.y <= bottom;
}
export function cells(r: Range, apply: (p: Point) => void) {
  const { left, right, top, bottom } = bounds(r);
  for (let y = top; y <= bottom; y++)
    for (let x = left; x <= right; x++) apply({ x, y });
}
export const patterns = [
  "自动",
  "复制",
  "递增",
  "按天",
  "工作日",
  "按周",
  "按月",
  "按年",
];
export function series(values: string[], i: number, pattern: string) {
  const first = values[0],
    copy = values[((i % values.length) + values.length) % values.length];
  if (pattern === "复制" || values.some((s) => !s.trim())) return copy;
  const date = /^\d{4}-\d{2}-\d{2}$/;
  if (values.every((s) => date.test(s) && Number.isFinite(Date.parse(s)))) {
    const d = new Date(first);
    if (pattern === "按月" || pattern === "按年") {
      const day = d.getUTCDate();
      d.setUTCDate(1);
      d.setUTCMonth(d.getUTCMonth() + i * (pattern === "按年" ? 12 : 1));
      const end = new Date(d);
      end.setUTCMonth(d.getUTCMonth() + 1, 0);
      d.setUTCDate(Math.min(day, end.getUTCDate()));
    } else if (pattern === "工作日") {
      let steps = Math.abs(i);
      while (steps) {
        d.setUTCDate(d.getUTCDate() + Math.sign(i));
        if (d.getUTCDay() % 6) steps--;
      }
    } else {
      const delta =
        pattern === "按周"
          ? 7
          : pattern === "自动" && values.length > 1
            ? (Date.parse(values[1]) - Date.parse(first)) / 86400000
            : 1;
      if (
        pattern === "自动" &&
        !values.every(
          (s, j) => Date.parse(s) === Date.parse(first) + j * delta * 86400000,
        )
      )
        return copy;
      d.setUTCDate(d.getUTCDate() + i * delta);
    }
    return d.toISOString().slice(0, 10);
  }
  if (pattern.startsWith("按") || pattern === "工作日")
    throw Error("请选择日期字段");
  if (values.length < 2 && pattern === "自动") return copy;
  const matches = values.map((x) => /^(.*?)(\d+)$/.exec(x));
  const numbered =
    matches.every((m) => m && m[1] === matches[0]?.[1]) &&
    (!Number.isFinite(+first) || /^0\d/.test(first));
  const nums = numbered ? matches.map((m) => +m![2]) : values.map(Number);
  if (!nums.every(Number.isFinite)) return copy;
  const step = nums.length > 1 ? nums[1] - nums[0] : 1;
  if (!nums.every((n, k) => Math.abs(nums[0] + k * step - n) < 1e-9))
    return copy;
  const n = +(nums[0] + step * i).toFixed(12);
  if (!Number.isSafeInteger(Math.trunc(n))) throw Error("序列超出安全范围");
  return numbered
    ? matches[0]![1] + String(n).padStart(matches[0]![2].length, "0")
    : String(n);
}
export function parseTSV(raw: string) {
  const result: string[][] = [[]];
  let s = "",
    quoted = false;
  const input = raw.replace(/\r\n?/g, "\n").replace(/\n$/, "");
  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (ch === '"' && (quoted || !s)) {
      if (quoted && input[i + 1] === '"') {
        s += '"';
        i++;
      } else quoted = !quoted;
    } else if (!quoted && (ch === "\t" || ch === "\n")) {
      result.at(-1)!.push(s);
      s = "";
      if (ch === "\n") result.push([]);
    } else s += ch;
  }
  if (quoted) throw Error("剪贴板格式错误");
  result.at(-1)!.push(s);
  return result;
}
