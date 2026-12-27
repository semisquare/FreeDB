import { useEffect, useRef } from "react";
import { init, use } from "echarts/core";
import { BarChart, PieChart } from "echarts/charts";
import {
  GridComponent,
  TooltipComponent,
  LegendComponent,
} from "echarts/components";
import { CanvasRenderer } from "echarts/renderers";
import type { Row } from "./data";
use([
  BarChart,
  PieChart,
  GridComponent,
  TooltipComponent,
  LegendComponent,
  CanvasRenderer,
]);
export default function Chart({
  rows,
  field,
  metric,
  pie,
}: {
  rows: Row[];
  field: string;
  metric: string;
  pie: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const chart = init(ref.current!);
    const groups = new Map<string, number>();
    for (const r of rows) {
      const k = String(r[field] ?? "空值");
      groups.set(
        k,
        (groups.get(k) || 0) + (metric ? Number(r[metric]) || 0 : 1),
      );
    }
    const data = Array.from(groups, ([name, value]) => ({ name, value }));
    chart.setOption({
      color: ["#109b83", "#658ae8", "#efad49", "#ae8bea", "#ef8182", "#50c2ce"],
      tooltip: { renderMode: "richText" },
      textStyle: { color: getComputedStyle(ref.current!).color },
      ...(pie
        ? {
            legend: { bottom: 0, textStyle: { color: "inherit" } },
            series: [{ type: "pie", radius: ["35%", "60%"], data }],
          }
        : {
            grid: { left: 56, right: 15, bottom: 80 },
            xAxis: {
              type: "category",
              data: data.map((d) => d.name),
              axisLabel: { rotate: 28 },
            },
            yAxis: { type: "value" },
            series: [
              {
                type: "bar",
                barMaxWidth: 72,
                itemStyle: { borderRadius: [6, 6, 0, 0] },
                data,
              },
            ],
          }),
    });
    const resize = new ResizeObserver(() => chart.resize());
    resize.observe(ref.current!);
    return () => {
      resize.disconnect();
      chart.dispose();
    };
  }, [rows, field, metric, pie]);
  return (
    <div style={{ height: "min(52dvh,480px)", minHeight: 250 }} ref={ref} />
  );
}
