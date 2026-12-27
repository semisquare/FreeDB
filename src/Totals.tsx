import type { Col, Row } from "./data";
import type { View } from "./store";
import { Picker } from "./Choices";
import { Copy } from "lucide-react";

const common = ["记录数", "非空计数", "空值计数", "去重计数", "填写率"];
function options(type: string) {
  if (type === "日期" || type === "时间戳")
    return ["最早日期", "最晚日期", "日期跨度", ...common];
  if (type === "复选框") return ["已勾选", "未勾选", "勾选比例", ...common];
  if (["数字", "货币", "百分比", "进度", "评分"].includes(type))
    return [
      "求和",
      "平均值",
      "最大值",
      "最小值",
      "中位数",
      "绝对值求和",
      ...common,
    ];
  return common;
}
function show(value: unknown, op: string, type: string) {
  if (value == null) return "—";
  if (typeof value !== "number") return String(value);
  if (op === "日期跨度") return value + " 天";
  if (["填写率", "勾选比例"].includes(op))
    return value.toLocaleString("zh-CN", {
      style: "percent",
      maximumFractionDigits: 2,
    });
  if (type === "货币" && !common.includes(op))
    return value.toLocaleString("zh-CN", {
      style: "currency",
      currency: "CNY",
    });
  return value.toLocaleString("zh-CN", { maximumFractionDigits: 6 });
}
export function Totals({
  cols,
  v,
  type,
  totals,
  update,
  toast,
  selected,
}: {
  cols: Col[];
  v: View;
  type: (c: Col) => string;
  totals?: Row;
  update: (v: View) => void;
  toast: (s: string) => void;
  selected: number;
}) {
  const scope = v.totalScope || "全部匹配记录";
  return (
    <tr className="totalsRow" onKeyDown={(e) => e.stopPropagation()}>
      <th title={`统计范围：${scope}`}>
        <Picker
          label="统计范围"
          value={scope}
          items={[
            "全部匹配记录",
            "全表",
            "当前页",
            "勾选记录",
            "清除全部汇总设置",
          ]}
          format={(s) => (s === "勾选记录" ? `${s} (${selected})` : s)}
          onChange={(totalScope) => {
            if (totalScope === "清除全部汇总设置") {
              if (confirm("清除当前视图的全部汇总设置？"))
                update({ totals: {} });
            } else update({ totalScope });
          }}
        />
        <span aria-hidden>∑</span>
      </th>
      {cols.map((c) => {
        const name = c.name,
          op = v.totals?.[name] || "",
          result = totals ? show(totals[name], op, type(c)) : "…";
        return (
          <th
            key={name}
            className={`${op ? "configured" : ""} ${v.frozen === name ? "frozen" : ""}`}
            title={op ? `${scope} · ${op} ${result}` : "设置汇总"}
          >
            <Picker
              label={`${name}汇总`}
              value={op}
              items={["", ...options(type(c))]}
              format={(s) => s || "不统计"}
              onChange={(item) =>
                update({ totals: { ...v.totals, [name]: item } })
              }
            />
            <span aria-hidden>
              {op ? (
                <>
                  {op}
                  <strong>{result}</strong>
                </>
              ) : (
                "＋ 设置汇总"
              )}
            </span>
            {op && totals?.[name] != null && (
              <button
                type="button"
                className="copyTotal"
                aria-label={`复制${name}汇总`}
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(String(totals[name]));
                    toast("已复制汇总结果");
                  } catch {
                    toast("浏览器未允许复制");
                  }
                }}
              >
                <Copy />
              </button>
            )}
          </th>
        );
      })}
      <th colSpan={v.formula ? 2 : 1} />
    </tr>
  );
}
