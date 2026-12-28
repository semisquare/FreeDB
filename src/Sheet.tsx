import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from "react";
import { createPortal } from "react-dom";
import {
  ArrowUp,
  ArrowDown,
  ChevronDown,
  ChevronRight,
  Plus,
  Check,
  X,
  SquareFunction,
  Move,
  Undo2,
  Redo2,
} from "lucide-react";
import { Cell, calculate, convert, icons, text } from "./fields";
import {
  bounds,
  contains,
  cells,
  patterns,
  series,
  parseTSV,
  type Point,
  type Range,
} from "./fill";
import type { Col, Row, Mutation } from "./data";
import type { View } from "./store";
import { useMenuPosition } from "./menu";
import { Picker } from "./Choices";
import { Totals } from "./Totals";
import { Calendar, dateLabel, defaultValue } from "./Calendar";
type Props = {
  newRow: Row;
  changeDraft: (values: Row) => void;
  all: Col[];
  totals?: Row;
  bar: HTMLDivElement | null;
  rows: Row[];
  cols: Col[];
  v: View;
  edit: boolean;
  busy: boolean;
  page: number;
  last: boolean;
  selected: number[];
  setSelected: (n: number[]) => void;
  type: (c: Col) => string;
  update: (p: View) => void;
  open: (s: string, c?: Col, r?: Row) => void;
  save: (m: Mutation[]) => Promise<boolean>;
  toast: (s: string) => void;
  undo: (redo: boolean) => void;
  back: boolean;
  forward: boolean;
};
type Write = Point & { s: string | null };
const point = (p: Point): Range => ({ a: p, b: p });
const key = ({ x, y }: Point) => `${x}:${y}`;
export default function Sheet({
  newRow,
  changeDraft,
  all,
  totals,
  bar,
  rows,
  cols,
  v,
  edit,
  busy,
  page,
  last,
  selected,
  setSelected,
  type,
  update,
  open,
  save,
  toast,
  undo,
  back,
  forward,
}: Props) {
  const [range, select] = useState<Range>(),
    [others, extra] = useState<Range[]>([]),
    [preview, mark] = useState<Range>(),
    [pattern, setPattern] = useState("自动"),
    [input, setInput] = useState<Point>(),
    [draft, setDraft] = useState(""),
    [popup, menu] = useState<Point>(),
    [cut, setCut] = useState<Range>();
  const root = useRef<HTMLTableElement>(null),
    drag = useRef(""),
    cancel = useRef(false),
    pending = useRef(false);
  const context = useRef<HTMLDivElement>(null);
  useMenuPosition(context, popup);
  const total = rows.length,
    blank = edit && last,
    limit = total + (blank ? 1 : 0);
  const width = (c: Col) => v.width?.[c.name] || 156;
  const staged = useRef(newRow);
  staged.current = newRow;
  const hasDraft = !!Object.keys(newRow).length;
  const value = ({ x, y }: Point) => {
    const c = cols[x];
    if (!c || y !== total || !blank) return rows[y]?.[c?.name];
    return Object.hasOwn(newRow, c.name) ? newRow[c.name] : defaultValue(v, c);
  };
  function stage(p: Point, s: string) {
    const c = cols[p.x];
    if (!c || c.virtual) return;
    staged.current = { ...staged.current, [c.name]: s };
    changeDraft(staged.current);
  }
  async function submitDraft() {
    if (!blank || busy || pending.current) return;
    const values = staged.current;
    const changes: Row = Object.create(null);
    try {
      for (const c of all) {
        if (c.virtual) continue;
        const explicit = Object.hasOwn(values, c.name);
        const s = explicit
          ? values[c.name]
          : v.dates?.[c.name] && type(c) === "日期"
            ? defaultValue(v, c)
            : undefined;
        if (c.required && !String(s ?? "").trim())
          throw Error(
            `请填写「${c.name}」${cols.includes(c) ? "" : "（请在字段中取消隐藏）"}`,
          );
        if (s == null || (s === "" && c.initial != null)) continue;
        if (explicit || s !== "")
          changes[c.name] = s === "" ? null : convert(s, c, type(c));
      }
      if (!Object.keys(changes).length) throw Error("请填写新增记录");
      pending.current = true;
      if (await save([{ before: null, changes }])) {
        changeDraft({});
        setInput(undefined);
        select(undefined);
      }
    } catch (e) {
      toast((e as Error).message);
    } finally {
      pending.current = false;
    }
  }
  const lock = (p: Point) =>
    !cols[p.x] ||
    !!cols[p.x].virtual ||
    (!!rows[p.y] && cols[p.x].pk) ||
    value(p) instanceof Uint8Array;
  const rect = range && bounds(range);
  const chosen = [...others, ...(range ? [range] : [])];
  const picks = new Map<string, Point>();
  chosen.forEach((r) => cells(r, (p) => picks.set(key(p), p)));
  const nums = [...picks.values()]
    .map(value)
    .filter((x) => x != null && String(x).trim() && Number.isFinite(Number(x)))
    .map(Number);
  const sum = nums.reduce((a, b) => a + b, 0);
  const renderNum = (n: number) =>
    n.toLocaleString("zh-CN", { maximumFractionDigits: 6 });
  useEffect(() => {
    setInput(undefined);
    select(undefined);
    extra([]);
    setCut(undefined);
    menu(undefined);
  }, [page, edit, cols.map((c) => c.name).join("\0"), v.rules, v.sorts]);
  useEffect(() => {
    if (range && (!limit || bounds(range).bottom >= limit)) {
      select(undefined);
      extra([]);
    }
  }, [limit]);
  useEffect(() => {
    setCut(undefined);
  }, [rows]);
  useEffect(() => {
    if (!popup) return;
    const hide = () => menu(undefined);
    window.addEventListener("click", hide);
    window.addEventListener("blur", hide);
    return () => {
      window.removeEventListener("click", hide);
      window.removeEventListener("blur", hide);
    };
  }, [popup]);
  function focus(p: Point, extend = false) {
    if (!limit) return;
    const target = {
      x: Math.max(0, Math.min(cols.length - 1, p.x)),
      y: Math.max(0, Math.min(limit - 1, p.y)),
    };
    select({ a: extend && range ? range.a : target, b: target });
    extra([]);
    const el = root.current?.querySelector<HTMLElement>(
      `[data-pos="${key(target)}"]`,
    );
    el?.focus({ preventScroll: true });
    el?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }
  async function write(changes: Write[], reason = "编辑") {
    if (!edit || busy || pending.current) return false;
    const updates = new Map<number, Mutation>();
    let overwrite = 0;
    try {
      const unique = new Map(changes.map((p) => [key(p), p]));
      if (unique.size > 5000) throw Error("每次最多操作 5000 个单元格");
      for (const p of unique.values()) {
        const { x, y, s } = p,
          c = cols[x],
          r = rows[y];
        if (!c || y < 0 || (!r && !blank))
          throw Error("超出本页范围，请调整每页条数或在最后一页追加");
        if (lock(p)) throw Error(`「${c.name}」是主键或只读字段，无法覆盖`);
        if (r && s === text(value(p)) && s !== null) continue;
        if (!r && !s) continue;
        const next = s === null ? null : convert(s, c, type(c));
        if (r && r[c.name] != null && r[c.name] !== "") overwrite++;
        if (!updates.has(y))
          updates.set(y, { before: r || null, changes: Object.create(null) });
        updates.get(y)!.changes![c.name] = next;
      }
      if (!updates.size) return true;
      if (updates.has(total) && updates.size === 1) {
        const values = { ...newRow, ...updates.get(total)!.changes };
        changeDraft(values);
        return true;
      }
      if (updates.has(total) && hasDraft)
        throw Error("请先提交或取消新增草稿，再批量追加");
      for (const item of updates.values()) {
        if (!item.before && item.changes)
          for (const c of all) {
            if (
              !c.virtual &&
              type(c) === "日期" &&
              v.dates?.[c.name] &&
              !Object.hasOwn(item.changes, c.name)
            ) {
              const d = defaultValue(v, c);
              if (d) item.changes[c.name] = d;
            }
          }
      }
      const adds = [...updates.values()].filter((m) => !m.before).length;
      if (
        (unique.size > 100 ||
          (unique.size > 20 && overwrite) ||
          adds > 1 ||
          reason === "移动" ||
          (reason === "粘贴" && overwrite > 1)) &&
        !confirm(
          `${reason}涉及 ${updates.size} 行，覆盖 ${overwrite} 个非空单元格，新增 ${adds} 条记录。确认写入？`,
        )
      )
        return false;
      pending.current = true;
      return await save([...updates.values()]);
    } catch (e) {
      toast((e as Error).message);
      return false;
    } finally {
      pending.current = false;
    }
  }
  function start(p: Point, initial?: string) {
    if (busy || !cols[p.x] || p.y >= limit) return;
    const c = cols[p.x],
      r = rows[p.y];
    if (!edit || lock(p)) {
      if (r) open(edit ? "编辑记录" : "记录详情", undefined, r);
      return;
    }
    if (type(c) === "复选框") {
      void write([{ ...p, s: Number(value(p)) ? "0" : "1" }]);
      return;
    }
    cancel.current = false;
    setInput(p);
    setDraft(
      type(c) === "单选" || type(c) === "多选"
        ? text(value(p))
        : initial ?? text(value(p)),
    );
  }
  async function commit(p: Point, s: string, dx = 0, dy = 0) {
    if (cancel.current) return;
    cancel.current = true;
    if (p.y === total && blank) {
      stage(p, s);
      setInput(undefined);
      if (dx || dy)
        requestAnimationFrame(() => focus({ x: p.x + (dx || dy), y: p.y }));
      return;
    }
    const ok = s === text(value(p)) || (await write([{ ...p, s }]));
    if (ok) {
      setInput(undefined);
      if (dx || dy)
        requestAnimationFrame(() => focus({ x: p.x + dx, y: p.y + dy }));
    } else cancel.current = false;
  }
  function fill(r: Range, to: Range, horizontal: boolean, mode = pattern) {
    const { left, right, top, bottom } = bounds(r);
    const updates: Write[] = [];
    try {
      cells(to, (p) => {
        if (contains(r, p)) return;
        const seq: string[] = [];
        for (
          let i = horizontal ? left : top;
          i <= (horizontal ? right : bottom);
          i++
        )
          seq.push(text(value(horizontal ? { ...p, x: i } : { ...p, y: i })));
        updates.push({
          ...p,
          s: series(seq, horizontal ? p.x - left : p.y - top, mode),
        });
      });
      if (updates.length)
        void write(updates, "填充").then((ok) => {
          if (ok) select(to);
        });
    } catch (e) {
      toast((e as Error).message);
    }
  }
  function matrix(target: Point, values: string[][], src?: Range) {
    const edits: Write[] = [];
    if (src) cells(src, (p) => edits.push({ ...p, s: null }));
    values.forEach((line, i) =>
      line.forEach((s, j) =>
        edits.push({ x: target.x + j, y: target.y + i, s }),
      ),
    );
    void write(edits, src ? "移动" : "粘贴").then((ok) => {
      if (ok) {
        setCut(undefined);
        select({
          a: target,
          b: {
            x: target.x + values[0].length - 1,
            y: target.y + values.length - 1,
          },
        });
      }
    });
  }
  function block(r: Range) {
    const b = bounds(r),
      out: string[][] = [];
    for (let y = b.top; y <= b.bottom; y++) {
      const row: string[] = [];
      for (let x = b.left; x <= b.right; x++) row.push(text(value({ x, y })));
      out.push(row);
    }
    return out;
  }
  function dragCells(
    e: PointerEvent<HTMLElement>,
    p: Point,
    kind: "select" | "fill" | "move" | "extend",
  ) {
    if (e.button !== 0 || input || busy) return;
    e.stopPropagation();
    if (e.pointerType === "mouse") e.preventDefault();
    const el = e.currentTarget,
      viewport = root.current!.closest(".viewport")!;
    el.setPointerCapture(e.pointerId);
    let dest: Range | undefined,
      horizontal = false,
      moved = false;
    const anchor = (e.shiftKey || kind === "extend") && range ? range.a : p;
    if (kind === "select" || kind === "extend") {
      extra(e.ctrlKey || e.metaKey ? chosen : []);
      select({ a: anchor, b: p });
      el.focus({ preventScroll: true });
    }
    const b = rect;
    let frame = 0,
      cx = e.clientX,
      cy = e.clientY;
    const tick = () => {
      const box = viewport.getBoundingClientRect();
      if (cx < box.left + 44) viewport.scrollLeft -= 12;
      if (cx > box.right - 20) viewport.scrollLeft += 12;
      if (cy < box.top + 40) viewport.scrollTop -= 12;
      if (cy > box.bottom - 20) viewport.scrollTop += 12;
      const cell = document
        .elementFromPoint(
          Math.max(box.left + 56, Math.min(box.right - 12, cx)),
          Math.max(box.top + 44, Math.min(box.bottom - 12, cy)),
        )
        ?.closest<HTMLElement>("td[data-pos]");
      if (cell) {
        const [x, y] = cell.dataset.pos!.split(":").map(Number);
        if (kind === "select" || kind === "extend")
          select({ a: anchor, b: { x, y } });
        else if (b && range) {
          if (kind === "move") {
            dest = {
              a: { x, y },
              b: { x: x + b.right - b.left, y: y + b.bottom - b.top },
            };
          } else {
            const dx = Math.max(b.left - x, x - b.right, 0),
              dy = Math.max(b.top - y, y - b.bottom, 0);
            horizontal = dx > dy;
            dest = horizontal
              ? {
                  a: { x: Math.min(x, b.left), y: b.top },
                  b: { x: Math.max(x, b.right), y: b.bottom },
                }
              : {
                  a: { x: b.left, y: Math.min(y, b.top) },
                  b: { x: b.right, y: Math.max(y, b.bottom) },
                };
          }
          mark(dest);
        }
      }
      frame = requestAnimationFrame(tick);
    };
    el.onpointermove = (m) => {
      cx = m.clientX;
      cy = m.clientY;
      if (!moved && Math.hypot(cx - e.clientX, cy - e.clientY) > 3) {
        moved = true;
        tick();
      }
    };
    const stop = () => {
      cancelAnimationFrame(frame);
      el.onpointermove = null;
      el.onpointerup = null;
      el.onlostpointercapture = null;
      mark(undefined);
    };
    el.onlostpointercapture = stop;
    el.onpointerup = (m) => {
      stop();
      if (!dest || !range) return;
      if (kind === "fill")
        fill(range, dest, horizontal, m.ctrlKey ? "复制" : pattern);
      if (kind === "move")
        matrix(
          dest.a,
          block(range),
          m.ctrlKey || m.metaKey ? undefined : range,
        );
    };
  }
  function copyText() {
    return range
      ? block(range)
          .map((line) =>
            line
              .map((s) =>
                /[\t"\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s,
              )
              .join("\t"),
          )
          .join("\n")
      : "";
  }
  function paste(raw: string) {
    if (!rect || !edit) return;
    try {
      const data = parseTSV(raw);
      if (!cut && data.length === 1 && data[0].length === 1 && picks.size > 1)
        void write(
          [...picks.values()].map((p) => ({ ...p, s: data[0][0] })),
          "粘贴",
        );
      else
        matrix(
          { x: rect.left, y: rect.top },
          data,
          cut && JSON.stringify(block(cut)) === JSON.stringify(data)
            ? cut
            : undefined,
        );
    } catch (e) {
      toast((e as Error).message);
    }
  }
  const clear = () =>
    void write(
      [...picks.values()].map((p) => ({ ...p, s: null })),
      "清空",
    );
  function keyboard(e: KeyboardEvent) {
    if (
      e.key === "Enter" &&
      (e.ctrlKey || e.metaKey) &&
      blank &&
      !input &&
      hasDraft
    ) {
      e.preventDefault();
      void submitDraft();
      return;
    }
    if (input || !range || e.nativeEvent.isComposing) return;
    const ctrl = e.ctrlKey || e.metaKey,
      k = e.key.toLowerCase(),
      p = range.b;
    if (ctrl) {
      if (["z", "y", "d", "r", "a", "f", "h"].includes(k)) e.preventDefault();
      if (k === "h" && edit) {
        const needle = prompt("在当前选区内查找");
        if (!needle) return;
        const replacement = prompt("替换为");
        if (replacement == null) return;
        const hits = [...picks.values()].filter((p) =>
          text(value(p)).includes(needle),
        );
        if (!hits.length) toast("当前选区内未找到匹配项");
        else if (confirm(`替换 ${hits.length} 个单元格中的内容？`))
          void write(
            hits.map((p) => ({
              ...p,
              s: text(value(p)).replaceAll(needle, () => replacement),
            })),
            "替换",
          );
      }
      if (k === "z" || k === "y") undo(k === "y" || e.shiftKey);
      if (k === "a")
        select({
          a: { x: 0, y: 0 },
          b: { x: cols.length - 1, y: Math.max(0, total - 1) },
        });
      if (k === "f")
        document.querySelector<HTMLInputElement>("input[type=search]")?.focus();
      if (rect && edit && (k === "d" || k === "r"))
        fill(
          {
            a: { x: rect.left, y: rect.top },
            b: {
              x: k === "d" ? rect.right : rect.left,
              y: k === "r" ? rect.bottom : rect.top,
            },
          },
          range,
          k === "r",
          "复制",
        );
      if (!k.startsWith("arrow")) return;
    }
    if (k === "escape") {
      select(undefined);
      extra([]);
      menu(undefined);
      setCut(undefined);
      return;
    }
    if (k === "delete" || k === "backspace") {
      e.preventDefault();
      clear();
      return;
    }
    const delta: Record<string, number[]> = {
      arrowleft: [-1, 0],
      arrowright: [1, 0],
      arrowup: [0, -1],
      arrowdown: [0, 1],
      tab: [e.shiftKey ? -1 : 1, 0],
      enter: [0, e.shiftKey ? -1 : 1],
    };
    if (delta[k]) {
      e.preventDefault();
      const [dx, dy] = delta[k];
      focus(
        {
          x: p.x + dx * (ctrl ? cols.length : 1),
          y: p.y + dy * (ctrl ? limit : 1),
        },
        e.shiftKey && k.startsWith("arrow"),
      );
    } else if (k === "f2" || (e.key.length === 1 && !e.altKey)) {
      e.preventDefault();
      start(p, k === "f2" ? undefined : e.key);
    }
  }
  const detail = (r: Row) => open(edit ? "编辑记录" : "记录详情", undefined, r);
  return (
    <>
      <table
        className={v.showTotals ? "sheet withTotals" : "sheet"}
        data-editing={input || hasDraft ? "true" : undefined}
        ref={root}
        onKeyDown={keyboard}
        onCopy={(e) => {
          if (!input && range) {
            e.preventDefault();
            e.clipboardData.setData("text/plain", copyText());
            setCut(undefined);
          }
        }}
        onCut={(e) => {
          if (edit && !input && range) {
            e.preventDefault();
            e.clipboardData.setData("text/plain", copyText());
            setCut(range);
          }
        }}
        onPaste={(e) => {
          if (!input && edit) {
            e.preventDefault();
            paste(e.clipboardData.getData("text/plain"));
          }
        }}
        style={{
          width:
            108 +
            cols.reduce((n, c) => n + width(c), 0) +
            (v.formula ? 150 : 0),
        }}
      >
        <colgroup>
          <col style={{ width: 54 }} />
          {cols.map((c) => (
            <col key={c.name} style={{ width: width(c) }} />
          ))}
          {v.formula && <col style={{ width: 150 }} />}
          <col style={{ width: 54 }} />
        </colgroup>
        <thead>
          <tr>
            <th>
              <input
                aria-label="全选本页"
                type="checkbox"
                checked={!!total && selected.length === total}
                onChange={(e) =>
                  setSelected(e.target.checked ? rows.map((_, i) => i) : [])
                }
              />
            </th>
            {cols.map((c, x) => {
              const n = c.name,
                Icon = icons[type(c)] || icons.文本;
              const settings = () => open("字段设置", c);
              const rank = v.sorts?.findIndex((s) => s.field === n) ?? -1;
              return (
                <th
                  className={n === v.frozen ? "frozen" : ""}
                  key={n}
                  draggable
                  onDragStart={() => (drag.current = n)}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    const order = cols.map((c) => c.name),
                      from = order.indexOf(drag.current);
                    if (from >= 0) {
                      order.splice(x, 0, ...order.splice(from, 1));
                      update({ order });
                    }
                  }}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    settings();
                  }}
                >
                  <button
                    onClick={(e) => {
                      if (e.shiftKey && total) {
                        select({ a: { x, y: 0 }, b: { x, y: total - 1 } });
                        return;
                      }
                      settings();
                    }}
                  >
                    <Icon />
                    <strong>{n}</strong>
                    {rank >= 0 ? (
                      <small className="sortRank">
                        {v.sorts![rank].desc ? <ArrowDown /> : <ArrowUp />}
                        {rank + 1}
                      </small>
                    ) : (
                      <ChevronDown />
                    )}
                  </button>
                  <span
                    className="resize"
                    draggable
                    onDragStart={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                    }}
                    onDoubleClick={() =>
                      update({
                        width: {
                          ...v.width,
                          [n]: Math.min(
                            560,
                            Math.max(
                              115,
                              n.length * 16 + 70,
                              ...rows.map((r) => text(r[n]).length * 14 + 46),
                            ),
                          ),
                        },
                      })
                    }
                    onPointerDown={(e) => {
                      const h = e.currentTarget,
                        x = e.clientX,
                        w = width(c);
                      h.setPointerCapture(e.pointerId);
                      h.onpointermove = (p) =>
                        update({
                          width: {
                            ...v.width,
                            [n]: Math.max(94, Math.min(640, w + p.clientX - x)),
                          },
                        });
                      h.onlostpointercapture = () => (h.onpointermove = null);
                    }}
                  />
                </th>
              );
            })}
            {v.formula && (
              <th>
                <button onClick={() => open("公式")}>
                  <SquareFunction />
                  公式
                </button>
              </th>
            )}
            <th>
              <button
                title="添加字段"
                aria-label="添加字段"
                onClick={() => open("添加字段")}
              >
                <Plus />
              </button>
            </th>
          </tr>
          {v.showTotals && (
            <Totals
              {...{ cols, v, totals, type, update, toast }}
              selected={selected.length}
            />
          )}
        </thead>
        <tbody>
          {Array.from({ length: limit }, (_, y) => {
            const r = rows[y];
            return (
              <tr
                key={y}
                className={selected.includes(y) ? "selected" : ""}
                style={{ height: v.height }}
              >
                <td>
                  {r ? (
                    <label className="rownum">
                      <span>{page * (v.size || 20) + y + 1}</span>
                      <input
                        type="checkbox"
                        aria-label={"选择第 " + (y + 1) + " 行"}
                        checked={selected.includes(y)}
                        onChange={(e) =>
                          setSelected(
                            e.target.checked
                              ? [...selected, y]
                              : selected.filter((i) => i !== y),
                          )
                        }
                      />
                    </label>
                  ) : hasDraft || input?.y === total ? (
                    <div className="rowActions">
                      <button
                        disabled={busy}
                        aria-label="提交新增行"
                        title="提交新增行 (Ctrl+Enter)"
                        onClick={() => submitDraft()}
                      >
                        <Check />
                      </button>
                      <button
                        disabled={busy}
                        aria-label="取消新增行"
                        title="取消新增行"
                        onClick={() => {
                          cancel.current = true;
                          setInput(undefined);
                          changeDraft({});
                        }}
                      >
                        <X />
                      </button>
                    </div>
                  ) : (
                    <Plus />
                  )}
                </td>
                {cols.map((c, x) => {
                  const p = { x, y },
                    n = c.name,
                    t = type(c),
                    s = text(value(p)),
                    hit = range && contains(range, p),
                    corner = rect && x === rect.right && y === rect.bottom;
                  const active = input && key(input) === key(p);
                  return (
                    <td
                      key={n}
                      data-pos={key(p)}
                      tabIndex={0}
                      title={s}
                      className={[
                        n === v.frozen ? "frozen" : "",
                        picks.has(key(p)) ? "picked" : "",
                        preview && contains(preview, p) ? "ghost" : "",
                        hit && y === rect!.top ? "north" : "",
                        hit && x === rect!.left ? "west" : "",
                        hit && x === rect!.right ? "east" : "",
                        hit && y === rect!.bottom ? "south" : "",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                      onPointerDown={(e) => {
                        // A touch may turn into a pan. Select only on a completed tap.
                        if (!active && e.pointerType !== "touch")
                          dragCells(e, p, "select");
                      }}
                      onDoubleClick={() => {
                        if (!active) start(p);
                      }}
                      onClick={(e) => {
                        if (
                          t === "日期" &&
                          !active &&
                          edit &&
                          !lock(p) &&
                          !e.shiftKey &&
                          !e.ctrlKey &&
                          !e.metaKey &&
                          (!rect ||
                            (rect.left === rect.right &&
                              rect.top === rect.bottom))
                        ) {
                          start(p);
                          return;
                        }
                        if (
                          ((e.nativeEvent as globalThis.PointerEvent)
                            .pointerType === "touch" ||
                            matchMedia("(pointer: coarse)").matches) &&
                          !active &&
                          !busy &&
                          e.target === e.currentTarget
                        ) {
                          select({ a: p, b: p });
                          extra([]);
                          if (!edit && r) detail(r);
                          else if (
                            edit &&
                            !lock(p) &&
                            (t === "单选" || t === "多选")
                          )
                            start(p);
                        }
                      }}
                      onContextMenu={(e) => {
                        if (active) return;
                        e.preventDefault();
                        if (!hit) focus(p);
                        menu({ x: e.clientX, y: e.clientY });
                      }}
                    >
                      {active ? (
                        t === "日期" ? (
                          <Calendar
                            value={draft}
                            required={c.notNull}
                            cancel={() => setInput(undefined)}
                            onChange={(s) => commit(p, s)}
                          />
                        ) : t === "单选" || t === "多选" ? (
                          <Picker
                            inline
                            field={n}
                            label={n}
                            value={draft}
                            onChange={(s) => commit(p, s)}
                            cancel={() => setInput(undefined)}
                          />
                        ) : (
                          <input
                            type="text"
                            autoFocus
                            value={draft}
                            onFocus={(e) => {
                              if (draft === s) e.target.select();
                            }}
                            onChange={(e) => setDraft(e.target.value)}
                            onBlur={() => commit(p, draft)}
                            onKeyDown={(e) => {
                              if (e.nativeEvent.isComposing) return;
                              if (e.key === "Escape") {
                                cancel.current = true;
                                setInput(undefined);
                                focus(p);
                              }
                              if (["Enter", "Tab"].includes(e.key)) {
                                e.preventDefault();
                                if (
                                  !r &&
                                  (e.ctrlKey || e.metaKey) &&
                                  e.key === "Enter"
                                ) {
                                  cancel.current = true;
                                  stage(p, draft);
                                  setInput(undefined);
                                  void submitDraft();
                                  return;
                                }
                                const d = e.shiftKey ? -1 : 1;
                                commit(
                                  p,
                                  draft,
                                  e.key === "Tab" ? d : 0,
                                  e.key === "Enter" ? d : 0,
                                );
                              }
                            }}
                          />
                        )
                      ) : r ? (
                        <Cell
                          value={
                            t === "日期" && s
                              ? dateLabel(s, v.dates?.[n]?.format)
                              : r[n]
                          }
                          name={n}
                          type={t}
                        />
                      ) : s ? (
                        <Cell
                          value={
                            t === "日期"
                              ? dateLabel(s, v.dates?.[n]?.format)
                              : s
                          }
                          name={n}
                          type={t}
                        />
                      ) : c.required ? (
                        <small className="missing">* 必填</small>
                      ) : x === 0 ? (
                        <small>输入新记录…</small>
                      ) : null}
                      {corner && !input && edit && r && (
                        <span
                          className="fillDot"
                          title="拖拽填充 · 双击填到本页末尾"
                          onPointerDown={(e) => dragCells(e, p, "fill")}
                          onClick={(e) => e.stopPropagation()}
                          onDoubleClick={(e) => {
                            e.stopPropagation();
                            fill(
                              range!,
                              {
                                a: { x: rect.left, y: rect.top },
                                b: { x: rect.right, y: total - 1 },
                              },
                              false,
                            );
                          }}
                        />
                      )}
                      {hit &&
                        !input &&
                        edit &&
                        r &&
                        x === rect!.left &&
                        y === rect!.top && (
                          <span
                            className="moveHandle"
                            title="拖动选区 · Ctrl 拖动复制"
                            onPointerDown={(e) => dragCells(e, p, "move")}
                            onDoubleClick={(e) => e.stopPropagation()}
                          >
                            <Move />
                          </span>
                        )}
                    </td>
                  );
                })}
                {v.formula && <td>{r && calculate(v.formula, r)}</td>}
                <td>
                  <button
                    aria-label={r ? "记录详情" : "表单新增"}
                    onClick={() => (r ? detail(r) : open("新增记录"))}
                  >
                    <ChevronRight />
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {bar &&
        createPortal(
          <>
            {edit && (
              <div className="sheetbar">
                {blank && (hasDraft || input?.y === total) && (
                  <>
                    <button
                      className="primary"
                      disabled={busy}
                      onClick={() => submitDraft()}
                    >
                      提交草稿
                    </button>
                    <button
                      disabled={busy}
                      onClick={() => {
                        cancel.current = true;
                        setInput(undefined);
                        changeDraft({});
                      }}
                    >
                      取消草稿
                    </button>
                  </>
                )}
                <button
                  aria-label="撤销"
                  disabled={busy || !back}
                  onClick={() => undo(false)}
                >
                  <Undo2 />
                </button>
                <button
                  aria-label="重做"
                  disabled={busy || !forward}
                  onClick={() => undo(true)}
                >
                  <Redo2 />
                </button>
                填充
                <Picker
                  label="填充模式"
                  value={pattern}
                  items={patterns}
                  onChange={setPattern}
                />
                <small>拖动右下角填充 · Ctrl 拖动复制</small>
                {range && (
                  <button className="tapEdit" onClick={() => start(range.b)}>
                    编辑格
                  </button>
                )}
              </div>
            )}
            {picks.size > 0 && (
              <div className="summary">
                选中 {picks.size} 格{" "}
                {nums.length > 0 &&
                  ` · 求和 ${renderNum(sum)} · 平均 ${renderNum(sum / nums.length)} · 最小 ${renderNum(Math.min(...nums))} · 最大 ${renderNum(Math.max(...nums))}`}
              </div>
            )}
          </>,
          bar,
        )}
      {popup && rect && range && (
        <div ref={context} className="tabmenu">
          <button
            onClick={() =>
              navigator.clipboard
                .writeText(copyText())
                .catch(() => toast("请使用 Ctrl+C"))
            }
          >
            复制
          </button>
          {edit && (
            <>
              <button
                onClick={() =>
                  navigator.clipboard
                    .readText()
                    .then(paste)
                    .catch(() => toast("请使用 Ctrl+V"))
                }
              >
                粘贴
              </button>
              <button onClick={() => start(range.a)}>编辑单元格</button>
              <button onClick={clear}>清空为 NULL</button>
              <button
                onClick={() =>
                  fill(
                    {
                      a: { x: rect.left, y: rect.top },
                      b: { x: rect.right, y: rect.top },
                    },
                    range,
                    false,
                  )
                }
              >
                向下填充
              </button>
              <button
                onClick={() =>
                  fill(
                    {
                      a: { x: rect.left, y: rect.top },
                      b: { x: rect.left, y: rect.bottom },
                    },
                    range,
                    true,
                  )
                }
              >
                向右填充
              </button>
            </>
          )}
          <button
            onClick={() =>
              update({
                rules: {
                  items: [
                    ...(v.rules?.any ? [v.rules] : v.rules?.items || []),
                    {
                      field: cols[range.a.x].name,
                      op: value(range.a) == null ? "是 NULL" : "等于",
                      a: text(value(range.a)),
                    },
                  ],
                },
              })
            }
          >
            按当前值筛选
          </button>
        </div>
      )}
    </>
  );
}
