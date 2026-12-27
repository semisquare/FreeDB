import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronLeft, ChevronRight, CalendarDays } from "lucide-react";
import { useMenuPosition } from "./menu";
import { Picker } from "./Choices";
import type { View } from "./store";
import type { Col } from "./data";
const pad = (n: number) => String(n).padStart(2, "0");
const iso = (d: Date) =>
  `${String(d.getFullYear()).padStart(4, "0")}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export function today(offset = 0) {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return iso(d);
}
export function parseDate(s: string) {
  const m = /^(?:(\d{4})[-/.])?(\d{1,2})[-/.](\d{1,2})$/.exec(s.trim());
  if (!m) return "";
  const value = `${m[1] || new Date().getFullYear()}-${pad(+m[2])}-${pad(+m[3])}`;
  return !isNaN(Date.parse(value)) &&
    new Date(value).toISOString().slice(0, 10) === value
    ? value
    : "";
}
export function defaultValue(v: View, c: Col) {
  const d = v.dates?.[c.name];
  if (!d || d.initial === "无") return c.initial;
  if (d.initial === "指定日期") return d.fixed;
  return today(["昨天", "今天", "明天"].indexOf(d.initial) - 1);
}
export function dateLabel(value: string, format?: string) {
  if (!/^\d{4}-\d\d-\d\d$/.test(value)) return value;
  const [y, m, d] = value.split("-");
  switch (format) {
    case "YYYY/MM/DD":
      return value.replaceAll("-", "/");
    case "MM-DD":
      return `${m}-${d}`;
    case "中文日期":
      return `${y}年${m}月${d}日`;
    case "日期 + 星期":
      return `${m}-${d} 周${"日一二三四五六"[new Date(value).getUTCDay()]}`;
    case "相对日期":
      return (
        ["前天", "昨天", "今天", "明天"][
          [today(-2), today(-1), today(), today(1)].indexOf(value)
        ] || value
      );
    default:
      return value;
  }
}

type Props = {
  value: string;
  onChange: (s: string) => void;
  cancel: () => void;
  required?: boolean;
};
export function Calendar({ value, onChange, cancel, required }: Props) {
  const anchor = useRef<HTMLSpanElement>(null),
    panel = useRef<HTMLDivElement>(null);
  const [host, setHost] = useState<Element>(),
    [input, setInput] = useState(value),
    [mode, setMode] = useState("天"),
    [error, fail] = useState("");
  const [date, set] = useState(
    new Date((parseDate(value) || today()) + "T12:00:00"),
  );
  const y = date.getFullYear(),
    m = date.getMonth();
  useLayoutEffect(
    () => setHost(anchor.current!.closest("dialog") || document.body),
    [],
  );
  useMenuPosition(panel, host ? anchor : undefined, 312, 410);
  useEffect(() => {
    const outside = (e: Event) => {
      if (
        !panel.current?.contains(e.target as Node) &&
        !anchor.current?.contains(e.target as Node)
      )
        cancel();
    };
    document.addEventListener("pointerdown", outside, true);
    return () => document.removeEventListener("pointerdown", outside, true);
  }, [cancel]);
  function apply() {
    const s = parseDate(input);
    if (s || (!input && !required)) onChange(s);
    else fail("请输入有效日期，例如 2026-12-27 或 12/27");
  }
  function move(year: number, month: number) {
    const next = new Date(year, month, 1, 12);
    if (next.getFullYear() >= 100 && next.getFullYear() <= 9999) set(next);
  }
  const offset = (new Date(y, m, 1).getDay() + 6) % 7;
  const size = mode === "天" ? 42 : 12;
  const yearStart = Math.floor(y / 12) * 12;
  return (
    <span ref={anchor} className="dateAnchor">
      {value || "选择日期"}
      {host &&
        createPortal(
          <div
            className="calendar"
            ref={panel}
            role="dialog"
            aria-label="选择日期"
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === "Escape") {
                e.preventDefault();
                cancel();
              }
            }}
            onClick={(e) => {
              e.stopPropagation();
              e.preventDefault();
            }}
            onDoubleClick={(e) => e.stopPropagation()}
          >
            <div className="dateHead">
              <input
                aria-label="输入日期"
                autoFocus={!matchMedia("(pointer:coarse)").matches}
                value={input}
                placeholder="YYYY-MM-DD 或 MM/DD"
                onFocus={(e) => e.target.select()}
                onChange={(e) => {
                  setInput(e.target.value);
                  fail("");
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    apply();
                  }
                }}
              />
              <button type="button" className="primary" onClick={apply}>
                确定
              </button>
            </div>
            {error && <small className="error">{error}</small>}
            <div className="dateHead">
              {["昨天", "今天", "明天"].map((s, i) => (
                <button
                  type="button"
                  key={s}
                  onClick={() => onChange(today(i - 1))}
                >
                  {s}
                </button>
              ))}
              {!required && (
                <button type="button" onClick={() => onChange("")}>
                  清空日期
                </button>
              )}
            </div>
            <div className="dateHead">
              <button
                type="button"
                aria-label="上一期"
                onClick={() =>
                  move(y, m - (mode === "天" ? 1 : mode === "月" ? 12 : 144))
                }
              >
                <ChevronLeft />
              </button>
              <button
                type="button"
                onClick={() => setMode(mode === "年" ? "天" : "年")}
              >
                {y}年
              </button>
              <button
                type="button"
                onClick={() => setMode(mode === "月" ? "天" : "月")}
              >
                {m + 1}月
              </button>
              <button
                type="button"
                aria-label="下一期"
                onClick={() =>
                  move(y, m + (mode === "天" ? 1 : mode === "月" ? 12 : 144))
                }
              >
                <ChevronRight />
              </button>
            </div>
            <div className={"dateGrid " + (mode === "天" ? "days" : "")}>
              {mode === "天" &&
                Array.from("一二三四五六日", (s) => <small key={s}>{s}</small>)}
              {Array.from({ length: size }, (_, i) => {
                if (mode !== "天")
                  return (
                    <button
                      key={i}
                      type="button"
                      onClick={() => {
                        move(
                          mode === "年" ? yearStart + i : y,
                          mode === "月" ? i : m,
                        );
                        setMode(mode === "年" ? "月" : "天");
                      }}
                    >
                      {mode === "年" ? yearStart + i : `${i + 1}月`}
                    </button>
                  );
                const d = new Date(y, m, 1 - offset + i, 12),
                  s = iso(d);
                return (
                  <button
                    key={s}
                    type="button"
                    aria-label={s}
                    aria-pressed={s === value}
                    className={[
                      d.getMonth() !== m ? "other" : "",
                      s === today() ? "today" : "",
                    ].join(" ")}
                    onClick={() => onChange(s)}
                  >
                    {d.getDate()}
                  </button>
                );
              })}
            </div>
          </div>,
          host,
        )}
    </span>
  );
}
export function DateControl({
  name,
  defaultValue,
  disabled,
  required,
}: {
  name: string;
  defaultValue: string;
  disabled?: boolean;
  required?: boolean;
}) {
  const [s, set] = useState(defaultValue),
    [open, toggle] = useState(false);
  return (
    <>
      <input type="hidden" name={name} value={s} disabled={disabled} />
      {open ? (
        <Calendar
          value={s}
          required={required}
          onChange={(value) => {
            set(value);
            toggle(false);
          }}
          cancel={() => toggle(false)}
        />
      ) : (
        <button
          type="button"
          disabled={disabled}
          className="outline"
          onClick={() => toggle(true)}
        >
          <CalendarDays />
          {s || "选择日期"}
        </button>
      )}
    </>
  );
}
export function DateSettings({
  config,
}: {
  config?: NonNullable<View["dates"]>[string];
}) {
  const [initial, set] = useState(config?.initial || "无"),
    [format, change] = useState(config?.format || "YYYY-MM-DD");
  return (
    <>
      <input name="dateInitial" type="hidden" value={initial} />
      <input name="dateFormat" type="hidden" value={format} />
      <label>
        新增默认日期
        <Picker
          label="新增默认日期"
          items={["无", "今天", "昨天", "明天", "指定日期"]}
          value={initial}
          onChange={set}
        />
      </label>
      {initial === "指定日期" && (
        <DateControl
          name="fixed"
          defaultValue={config?.fixed || today()}
          required
        />
      )}
      <label>
        日期显示
        <Picker
          label="日期显示"
          value={format}
          items={[
            "YYYY-MM-DD",
            "YYYY/MM/DD",
            "MM-DD",
            "中文日期",
            "日期 + 星期",
            "相对日期",
          ]}
          onChange={change}
        />
      </label>
    </>
  );
}
