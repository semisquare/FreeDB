import type { Group, View } from "./store";
export const periods = [
  "全部",
  "今天",
  "本周",
  "本月",
  "今年",
  "最近 7 天",
  "最近 30 天",
  "最近 90 天",
  "自定义",
];
const day = 86400000;
const iso = (d: Date) => d.toISOString().slice(0, 10);
// UTC arithmetic on local calendar dates avoids daylight-saving offsets.
function shift(d: Date, months: number) {
  const y = d.getUTCFullYear(),
    m = d.getUTCMonth() + months;
  return new Date(
    Date.UTC(
      y,
      m,
      Math.min(d.getUTCDate(), new Date(Date.UTC(y, m + 1, 0)).getUTCDate()),
    ),
  );
}
export function rangeRule(
  v: View,
  compare = "",
  now = new Date(),
): Group | undefined {
  const range = v.range;
  if (!range || !range.field || range.preset === "全部") return;
  const { field, preset } = range;
  let end = new Date(
      Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()),
    ),
    start = new Date(end);
  if (preset === "自定义") {
    start = new Date(range.start || "");
    end = new Date(range.end || "");
    if (!(start <= end)) throw Error("请选择有效的起止日期");
  } else if (preset === "今年") start.setUTCMonth(0, 1);
  else if (preset === "本月") start.setUTCDate(1);
  else if (preset === "本周")
    start.setUTCDate(start.getUTCDate() - ((start.getUTCDay() + 6) % 7));
  else if (preset.startsWith("最近"))
    start.setUTCDate(start.getUTCDate() + 1 - Number(preset.split(" ")[1]));
  if (compare) {
    const months =
      compare === "同比"
        ? 12
        : compare === "环比"
          ? preset === "今年"
            ? 12
            : preset === "本月"
              ? 1
              : 0
          : 0;
    if (months) {
      start = shift(start, -months);
      end = shift(end, -months);
    } else {
      const offset =
        compare === "环比" && preset === "本周" ? 7 * day : +end - +start + day;
      start = new Date(+start - offset);
      end = new Date(+end - offset);
    }
  }
  return { items: [{ field, op: "日期范围", a: iso(start), b: iso(end) }] };
}
