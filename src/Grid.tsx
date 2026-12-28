import {
  lazy,
  useMemo,
  Suspense,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import {
  Star,
  Eye,
  Pencil,
  Plus,
  Search,
  ListFilter,
  ArrowUpDown,
  Columns3,
  Download,
  ChevronLeft,
  ChevronRight,
  ArrowDown,
  ArrowUp,
  Trash2,
  Check,
  SquareFunction,
  Sigma,
  Settings2,
  X,
} from "lucide-react";
import { Dialog, download } from "./main";
import { prefs, key, type View } from "./store";
import type { Adapter, Col, Row, Mutation } from "./data";
import { field, type Change, type Field } from "./schema";
import { convert, displayTypes, format, text } from "./fields";
import { FilterEditor, summary, SortEditor } from "./Filters";
import {
  Choices,
  Picker,
  RecordChoice,
  splitChoices,
  OptionEditor,
  TypePicker,
} from "./Choices";
import { Cards, CardSettings } from "./Cards";
import Sheet from "./Sheet";
import { ViewBar } from "./ViewBar";
import { DateControl, DateSettings, defaultValue } from "./Calendar";
const pendingRows = new WeakMap<Adapter, Map<string, Row>>();
import { FormulaEditor, ViewTransfer } from "./ViewTools";
const Dashboard = lazy(() => import("./Chart"));
import { initialViews, modes } from "./viewConfig";
import { notifyConfig } from "./store";
type Props = {
  db: Adapter;
  id: string;
  table: string;
  starred: boolean;
  toggleStar: () => void;
  saving: boolean;
  setSaving: (b: boolean) => void;
  toast: (m: string) => void;
  initialEdit: boolean;
  schema: (c: Change, patch?: View) => Promise<void>;
};
const msg = (e: unknown) => (e instanceof Error ? e.message : "操作失败");
function reverse(batch: Mutation[]) {
  return batch.map(({ before, changes }) => ({
    before: { ...before, ...changes },
    changes: Object.fromEntries(
      Object.keys(changes!).map((n) => [n, before![n]]),
    ),
  }));
}
function physical(t: string): Field["type"] {
  if (["数字", "货币", "进度", "百分比"].includes(t)) return "REAL";
  if (t === "复选框") return "BOOLEAN";
  if (t === "评分") return "INTEGER";
  if (t === "日期") return "DATE";
  if (t === "时间戳") return "DATETIME";
  return "TEXT";
}
export default function Grid({
  db,
  table,
  id,
  starred,
  toggleStar,
  saving,
  setSaving,
  toast,
  initialEdit,
  schema,
}: Props) {
  const k = key(id, table);
  const drafts = useMemo(() => {
    if (!pendingRows.has(db)) pendingRows.set(db, new Map());
    return pendingRows.get(db)!;
  }, [db]);
  const [newRow, setNewRow] = useState<Row>(drafts.get(table) || {});
  function changeDraft(values: Row) {
    if (Object.keys(values).length) drafts.set(table, values);
    else drafts.delete(table);
    setNewRow(values);
  }
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (drafts.size) {
        e.preventDefault();
        e.returnValue = true;
      }
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [drafts]);
  useEffect(
    () => () => {
      if (drafts.has(table))
        toast("新增草稿暂存在当前连接，返回原表可继续编辑");
    },
    [table],
  );
  const [bar, setBar] = useState<HTMLDivElement | null>(null);
  const [newMode, setNewMode] = useState(modes[0]);
  const [physicalCols, setCols] = useState<Col[]>([]),
    [totals, setTotals] = useState<Row>(),
    [views, setViews] = useState<View[]>([]),
    [index, setIndex] = useState(0),
    [rows, setRows] = useState<Row[]>([]),
    [count, setCount] = useState(0),
    [page, setPage] = useState(0),
    [q, setQ] = useState(""),
    [search, setSearch] = useState(""),
    [edit, setEdit] = useState(initialEdit),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [modal, setModal] = useState(""),
    [row, setRow] = useState<Row>(),
    [col, setCol] = useState<Col>(),
    [revision, setRevision] = useState(0),
    [selected, setSelected] = useState<number[]>([]),
    [saveError, setSaveError] = useState(""),
    [target, setTarget] = useState(0),
    [choice, setChoice] = useState("文本");
  const lock = useRef(false),
    scroll = useRef<HTMLDivElement>(null),
    position = useRef<{ x: number; y: number }>(),
    timer = useRef<number>(),
    past = useRef<Mutation[][]>([]),
    future = useRef<Mutation[][]>([]),
    drag = useRef(""),
    preferred = useRef<string>();
  const v = views[index] || {},
    mode = v.mode || "表格",
    size = v.size || 20,
    pages = Math.max(1, Math.ceil(count / size));
  const cols = useMemo(
    () => [
      ...physicalCols,
      ...(v.computed || []).map(({ name }) => ({
        name,
        virtual: true,
        pk: false,
        type: "REAL",
      })),
    ],
    [physicalCols, v.computed],
  ) as Col[];
  const writable = cols.some((c) => c.pk),
    type = (c: Col) => v.formats?.[c.name] || format(c);
  const names = cols.map((c) => c.name);
  const sorted = [
    ...(v.order || []).filter((n) => names.includes(n)),
    ...names.filter((n) => !v.order?.includes(n)),
  ].map((n) => cols.find((c) => c.name === n)!);
  const shown = sorted.filter((c) => !v.hidden?.includes(c.name));
  const group =
    cols.find((c) => type(c) === "单选")?.name || shown[0]?.name || "";
  const writeableGroup = v.cards?.group || (mode === "看板" ? group : "");
  const list = (c: Col) => [
    ...new Set(
      [
        ...splitChoices(v.options?.[c.name] || ""),
        ...rows.flatMap((r) =>
          type(c) === "多选"
            ? splitChoices(text(r[c.name]))
            : [text(r[c.name])],
        ),
      ].filter(Boolean),
    ),
  ];
  useEffect(() => {
    let alive = true;
    Promise.all([db.columns(table), prefs.get(k), prefs.get(k + ":scroll")])
      .then(([c, p, pos]) => {
        if (!alive) return;
        if (!c.length) throw Error("无法读取字段");
        const legacy = p?.view || {};
        const initial = initialViews(c, p);
        preferred.current = p?.preferred;
        const i = initial.findIndex(
          (x) => x.name === (p?.preferred || p?.active || legacy.mode),
        );
        if (pos && (!pos.view || pos.view === initial[i]?.name)) {
          setPage(pos.page);
          position.current = pos;
        }
        setIndex(Math.max(0, i));
        setViews(initial);
        setCols(c);
      })
      .catch((e) => {
        if (alive) {
          setError(msg(e));
          setLoading(false);
        }
      });
    return () => {
      alive = false;
      clearTimeout(timer.current);
    };
  }, []);
  const pendingView = useRef<Promise<unknown>>();
  function persist(items: View[], i: number) {
    setViews(items);
    setIndex(i);
    pendingView.current = prefs
      .put({
        id: k,
        views: items,
        active: items[i].name,
        preferred: preferred.current,
      })
      .then(() => notifyConfig(id))
      .catch(() => toast("保存视图失败，请检查本机空间"));
    return pendingView.current;
  }
  function update(part: View) {
    if (["rules", "size", "sorts", "range", "computed"].some((n) => n in part))
      setPage(0);
    return persist(
      views.map((x, i) => (i === index ? { ...x, ...part } : x)),
      index,
    );
  }
  function choose(items: View[], i: number) {
    if (saving) return;
    if (drafts.has(table) && items[i]?.name !== v.name)
      toast("新增草稿已保留，切回表格编辑模式可继续填写");
    setQ("");
    setSearch("");
    setPage(0);
    setSelected([]);
    setModal("");
    if (scroll.current) scroll.current.scrollTo(0, 0);
    persist(items, i);
  }
  useEffect(() => {
    if (q.trim() === search) return;
    const t = setTimeout(() => {
      setSearch(q.trim());
      setPage(0);
    }, 250);
    return () => clearTimeout(t);
  }, [q, search]);
  useEffect(() => {
    if (!cols.length) return;
    let live = true;
    setLoading(true);
    setError("");
    setSelected([]);
    clearTimeout(timer.current);
    if (!search && !position.current)
      prefs.put({ id: k + ":scroll", view: v.name, page, x: 0, y: 0 });
    // Do not report the new result count before its view settings are durable.
    Promise.all([db.read(table, cols, v, page, search), pendingView.current])
      .then(([r]) => {
        if (!live) return;
        setRows(r.rows);
        setCount(r.count);
        setLoading(false);
        if (page && page * size >= r.count)
          setPage(Math.max(0, Math.ceil(r.count / size) - 1));
        const pos = position.current;
        position.current = undefined;
        requestAnimationFrame(() => {
          if (live) scroll.current?.scrollTo(pos?.x || 0, pos?.y || 0);
        });
      })
      .catch((e) => {
        if (live) {
          setError(msg(e));
          setRows([]);
          setCount(0);
          setLoading(false);
        }
      });
    return () => {
      live = false;
    };
  }, [cols, index, page, size, search, v.rules, v.sorts, v.range, revision]);
  useEffect(() => {
    setTotals(undefined);
    if (!cols.length || loading || error || mode !== "表格" || !v.showTotals)
      return;
    let live = true;
    const subset =
      v.totalScope === "当前页"
        ? rows
        : v.totalScope === "勾选记录"
          ? rows.filter((_, i) => selected.includes(i))
          : undefined;
    db.totals(table, cols, v, search, subset)
      .then((data) => {
        if (live) setTotals(data);
      })
      .catch((e) => {
        if (live) {
          setTotals({});
          toast(msg(e));
        }
      });
    return () => {
      live = false;
    };
  }, [
    cols,
    loading,
    error,
    rows,
    v.showTotals,
    v.totals,
    v.totalScope,
    v.hidden,
    mode,
    search,
    v.totalScope === "勾选记录" ? selected : null,
  ]);
  function open(m: string, c?: Col, r?: Row) {
    if (saving) return;
    setModal(m);
    setCol(c);
    setRow(r);
    setSaveError("");
    setChoice(c ? type(c) : "文本");
    if (m === "新建视图") setNewMode(modes[0]);
  }
  const close = () => {
    if (!saving) setModal("");
  };
  async function save(batch: Mutation[], history = "") {
    if (lock.current || !writable || !edit || loading || !batch.length)
      return false;
    lock.current = true;
    setSaving(true);
    setSaveError("");
    try {
      await db.save(table, cols, batch);
      // The editor closes before the page query returns. Show the confirmed
      // change immediately, only if the same row is still on screen.
      const { before, changes } = batch[0];
      if (batch.length === 1 && before && changes) {
        setRows((current) =>
          current.map((r) => (r === before ? { ...r, ...changes } : r)),
        );
      }
      if (history === "undo") {
        future.current.push(past.current.pop()!);
      } else if (history === "redo") {
        past.current.push(future.current.pop()!);
      } else {
        future.current = [];
        if (batch.every((m) => m.before && m.changes)) {
          past.current.push(
            batch.map(({ before, changes }) => ({
              changes,
              before: Object.fromEntries(
                cols
                  .filter((c) => c.pk || Object.hasOwn(changes!, c.name))
                  .map((c) => [c.name, before![c.name]]),
              ),
            })),
          );
          if (past.current.length > 50) past.current.shift();
        } else past.current = [];
      }
      if (scroll.current)
        position.current = {
          x: scroll.current.scrollLeft,
          y: scroll.current.scrollTop,
        };
      setModal("");
      setRevision((n) => n + 1);
      toast(
        history
          ? history === "undo"
            ? "已撤销"
            : "已重做"
          : batch[0].changes
            ? "更改已保存"
            : "记录已删除",
      );
      return true;
    } catch (e) {
      if (modal) setSaveError(msg(e));
      else toast(msg(e));
      return false;
    } finally {
      lock.current = false;
      setSaving(false);
    }
  }
  function undo(redo: boolean) {
    const batch = (redo ? future : past).current.at(-1);
    if (batch) void save(redo ? batch : reverse(batch), redo ? "redo" : "undo");
  }
  function record(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget),
      entries = [];
    try {
      for (const [i, c] of cols.entries()) {
        const name = String(i);
        const s =
          type(c) === "多选" && f.has(name)
            ? f.getAll(name).filter(Boolean).join(",")
            : f.get(name);
        if (!row && c.required && !s) throw Error(`请填写「${c.name}」`);
        if (typeof s !== "string" || (row ? s === text(row[c.name]) : !s))
          continue;
        entries.push([
          c.name,
          !s && type(c) === "日期" && !c.notNull
            ? null
            : convert(s, c, type(c)),
        ]);
      }
      if (!entries.length) throw Error("请填写或修改记录");
      save([{ before: row || null, changes: Object.fromEntries(entries) }]);
    } catch (e) {
      setSaveError(msg(e));
    }
  }
  function exportPage() {
    const csv = [
      shown.map((c) => c.name),
      ...rows
        .filter((_, i) => !selected.length || selected.includes(i))
        .map((r) => shown.map((c) => text(r[c.name]))),
    ]
      .map((values) =>
        values
          .map(
            (s) =>
              `"${(/^\s*[=+@-]/.test(s) ? "'" : "") + s.replaceAll('"', '""')}"`,
          )
          .join(","),
      )
      .join("\r\n");
    download(
      new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" }),
      table + ".csv",
    );
  }
  function reorder(a: string, b: string) {
    const order = sorted.map((x) => x.name),
      i = order.indexOf(a),
      j = order.indexOf(b);
    if (i < 0 || j < 0) return;
    order.splice(j, 0, ...order.splice(i, 1));
    update({ order });
  }
  function viewSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget),
      name = String(f.get("name")).trim(),
      m = newMode;
    if (
      !name ||
      views.some(
        (x, i) => x.name === name && (modal === "新建视图" || i !== target),
      )
    ) {
      setSaveError("视图名称不能为空或重复");
      return;
    }
    if (modal === "新建视图") {
      const base = {
        computed: v.computed,
        dates: v.dates,
        formats: v.formats,
        options: v.options,
        colors: v.colors,
        hidden: v.hidden,
        rules: f.has("inherit") ? v.rules : undefined,
        sorts: f.has("inherit") ? v.sorts : undefined,
      };
      choose(
        [...views, { ...base, name, mode: m, syncId: crypto.randomUUID() }],
        views.length,
      );
    } else {
      if (preferred.current === views[target].name) preferred.current = name;
      choose(
        views.map((x, i) => (i === target ? { ...x, name } : x)),
        target,
      );
    }
  }
  async function configure(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget),
      name = String(f.get("name")).trim();
    if (!name) {
      setSaveError("请输入字段名称");
      return;
    }
    const values = String(f.get("options") || "").split(",");
    if (
      choice === "单选" &&
      values.length > 1 &&
      (values.includes("") || new Set(values).size !== values.length)
    ) {
      setSaveError("选项名不能为空或重复");
      return;
    }
    const dates = { ...v.dates };
    if (choice === "日期")
      dates[name] = {
        format: String(f.get("dateFormat")),
        initial: String(f.get("dateInitial")),
        fixed: String(f.get("fixed") || ""),
      };
    else delete dates[name];
    const patch = {
      dates,
      colors: {
        ...v.colors,
        [name]: JSON.parse(String(f.get("colors") || "{}")),
      },
      formats: { ...v.formats, [name]: choice },
      options: { ...v.options, [name]: String(f.get("options") || "") },
      width: { ...v.width, [name]: Number(f.get("width")) },
    };
    try {
      if (!col || col.name !== name) {
        if (!edit) throw Error("请先切换到编辑模式");
        if (names.includes(name)) throw Error("已存在同名字段");
        const change: Change = col
          ? { action: "renameColumn", column: col.name, table, name }
          : {
              action: "add",
              table,
              field: { ...field(name), type: physical(choice) },
            };
        await persist(views, index);
        await schema(change, patch);
      } else await update(patch);
      close();
    } catch (e) {
      setSaveError(msg(e));
    }
  }
  const board = mode === "看板",
    cards = mode === "卡片" || board;
  const filter = summary(v.rules);
  return (
    <Choices.Provider
      value={Object.fromEntries(
        cols
          .filter((c) => ["单选", "多选"].includes(type(c)))
          .map((c) => [
            c.name,
            {
              items: list(c),
              colors: v.colors?.[c.name],
              multiple: type(c) === "多选",
            },
          ]),
      )}
    >
      <div className="heading">
        <h1>{table}</h1>
        <button className="icon" aria-label="收藏" onClick={toggleStar}>
          <Star className={starred ? "goldstar" : ""} />
        </button>
        <div className="spacer" />
        <div className="switch">
          {["预览", "编辑"].map((x, i) => (
            <button
              key={x}
              disabled={saving || (!!i && !writable)}
              title={i && !writable ? "缺少可靠主键，仅预览" : x}
              className={edit === !!i ? "on" : ""}
              onClick={() => setEdit(!!i)}
            >
              {i ? <Pencil /> : <Eye />}
              {x}
            </button>
          ))}
        </div>
        <button
          className="primary add"
          disabled={saving || !writable}
          aria-label="新增记录"
          onClick={() => {
            if (edit || confirm("切换到编辑模式并新增记录？")) {
              setEdit(true);
              open("新增记录");
            }
          }}
        >
          <Plus />
          <span>新增记录</span>
        </button>
      </div>
      <ViewBar
        {...{ views, index }}
        select={(i) => choose(views, i)}
        change={persist}
        manage={(i) => {
          setTarget(i);
          open("管理视图");
        }}
        add={() => open("新建视图")}
      />
      <div className="toolbar">
        <label className="search">
          <Search />
          <input
            type="search"
            placeholder="搜索记录…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </label>
        <div className="spacer" />
        {cards && (
          <button
            className="tool"
            aria-label="卡片设置"
            onClick={() => open("卡片设置")}
          >
            <Settings2 />
            <span>卡片设置</span>
          </button>
        )}
        {["筛选", "排序", "汇总", "字段"].map((x, i) =>
          (mode === "图表" && i === 1) ||
          (i === 2 && mode !== "表格") ? null : (
            <button
              key={x}
              className={
                "tool " +
                ((i === 0 && filter) ||
                (i === 1 && v.sorts?.length) ||
                (i === 2 && v.showTotals)
                  ? "teal"
                  : "")
              }
              aria-label={x}
              aria-pressed={i === 2 ? !!v.showTotals : undefined}
              title={x}
              onClick={() =>
                i === 2 ? update({ showTotals: !v.showTotals }) : open(x)
              }
            >
              {[ListFilter, ArrowUpDown, Sigma, Columns3].map((Icon, j) =>
                i === j ? <Icon key={j} /> : null,
              )}
              <span>{x}</span>
            </button>
          ),
        )}
        {mode !== "图表" && (
          <button
            className="tool"
            disabled={!rows.length}
            title="导出本页或选中行 CSV"
            aria-label="导出 CSV"
            onClick={exportPage}
          >
            <Download />
          </button>
        )}
      </div>
      {filter && (
        <div className="filterline">
          {v.rules?.items.map((item, i) => {
            const label = summary({ items: [item] });
            return (
              label && (
                <span key={i} style={{ display: "flex", alignItems: "center" }}>
                  {!!summary({ items: v.rules!.items.slice(0, i) }) &&
                    (v.rules?.any ? "或" : "且")}
                  <button onClick={() => open("筛选")}>{label}</button>
                  <button
                    aria-label={"移除 " + label}
                    onClick={() =>
                      update({
                        rules: {
                          ...v.rules,
                          items: v.rules!.items.filter((_, j) => j !== i),
                        },
                      })
                    }
                  >
                    <X />
                  </button>
                </span>
              )
            );
          })}
          <button
            aria-label="清除筛选"
            onClick={() => update({ rules: undefined })}
          >
            清除全部
          </button>
        </div>
      )}
      {error && (
        <div role="alert" className="error">
          {error}
        </div>
      )}
      <div
        className={"viewport " + (loading ? "loading" : "")}
        ref={scroll}
        onScroll={(e) => {
          if (search || q || loading) return;
          const { scrollLeft: x, scrollTop: y } = e.currentTarget;
          clearTimeout(timer.current);
          timer.current = window.setTimeout(
            () => prefs.put({ id: k + ":scroll", view: v.name, page, x, y }),
            200,
          );
        }}
      >
        {mode === "表格" && cols.length > 0 && (
          <Sheet
            newRow={newRow}
            changeDraft={changeDraft}
            all={cols}
            totals={totals}
            key={index + ":" + search}
            {...{
              bar,
              rows,
              v,
              page,
              selected,
              setSelected,
              type,
              update,
              open,
              save,
              toast,
              undo,
            }}
            cols={shown}
            edit={edit && writable}
            last={page === pages - 1 && !error}
            busy={saving || loading}
            back={!!past.current.length}
            forward={!!future.current.length}
          />
        )}
        {cards && (
          <Cards
            cfg={v.cards || {}}
            {...{ board, rows, type }}
            cols={shown}
            group={writeableGroup}
            open={(r) => open(edit ? "编辑记录" : "记录详情", undefined, r)}
            move={
              board &&
              edit &&
              cols.some((c) => c.name === writeableGroup && !c.pk && !c.virtual)
                ? (r, val) =>
                    save([{ before: r, changes: { [writeableGroup]: val } }])
                : undefined
            }
          />
        )}
        {mode === "图表" && cols.length > 0 && (
          <Suspense fallback="正在加载图表…">
            <Dashboard
              source={{
                db,
                table,
                cols,
                v,
                search,
                revision,
                rows,
                selected,
                setSelected,
              }}
              group={v.chart || group}
              update={update}
            />
          </Suspense>
        )}
        {!loading && !rows.length && mode !== "图表" && (
          <div className="empty">暂无匹配记录</div>
        )}
      </div>
      <div ref={setBar} className="selectionbar" />
      <footer>
        <span>
          {selected.length
            ? `已选 ${selected.length} 条`
            : `共 ${count} 条记录`}
        </span>
        <span className="saved">
          {saving
            ? "保存中…"
            : loading
              ? "加载中…"
              : edit
                ? drafts.has(table)
                  ? "新增草稿 · Ctrl+Enter 提交"
                  : "已有行自动保存 · 新行确认提交"
                : "只读预览"}
        </span>
        <div className="spacer" />
        {(mode !== "图表" ||
          v.panels?.some(
            (p) => p.scope === "当前页" || p.scope === "勾选记录",
          )) && (
          <>
            <Picker
              label="每页条数"
              format={(s) => s + " 条 / 页"}
              value={String(size)}
              items={["10", "20", "50", "100", "200"]}
              onChange={(n) => update({ size: +n })}
            />
            <button
              disabled={!page || saving}
              aria-label="上一页"
              onClick={() => setPage(page - 1)}
            >
              <ChevronLeft />
            </button>
            <span>
              {page + 1} / {pages}
            </span>
            <button
              disabled={page >= pages - 1 || saving}
              aria-label="下一页"
              onClick={() => setPage(page + 1)}
            >
              <ChevronRight />
            </button>
          </>
        )}
      </footer>
      {modal && (
        <Dialog title={modal} close={close}>
          {modal === "筛选" && (
            <FilterEditor
              names={names}
              initial={v.rules}
              apply={(rules) => {
                update({ rules });
                close();
              }}
            />
          )}
          {modal === "卡片设置" && (
            <CardSettings
              names={names}
              config={v.cards || {}}
              apply={(cards) => {
                update({ cards });
                close();
              }}
            />
          )}
          {(modal === "新建视图" || modal === "管理视图") && (
            <form onSubmit={viewSubmit}>
              <label>
                视图名称
                <input
                  name="name"
                  required
                  defaultValue={modal === "管理视图" ? views[target]?.name : ""}
                  autoFocus
                />
              </label>
              {modal === "新建视图" ? (
                <>
                  <label>
                    视图类型
                    <Picker
                      label="视图类型"
                      items={modes}
                      value={newMode}
                      onChange={setNewMode}
                    />
                  </label>
                  <label className="flag">
                    <input type="checkbox" name="inherit" />
                    沿用当前筛选和排序
                  </label>
                  <button className="primary">创建视图</button>
                </>
              ) : (
                <>
                  <button className="primary">重命名</button>
                  <div className="moveViews">
                    {["移到最前", "向左移动", "向右移动", "移到最后"].map(
                      (title, i) => {
                        const dest = [
                          0,
                          target - 1,
                          target + 1,
                          views.length - 1,
                        ][i];
                        return (
                          <button
                            type="button"
                            key={title}
                            disabled={
                              dest === target ||
                              dest < 0 ||
                              dest >= views.length
                            }
                            onClick={() => {
                              const items = [...views];
                              items.splice(dest, 0, ...items.splice(target, 1));
                              persist(items, items.indexOf(v));
                              close();
                            }}
                          >
                            {title}
                          </button>
                        );
                      },
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      choose(
                        [
                          ...views,
                          {
                            ...structuredClone(views[target]),
                            syncId: crypto.randomUUID(),
                            name:
                              views[target].name +
                              " 副本 " +
                              Date.now().toString().slice(-4),
                          },
                        ],
                        views.length,
                      )
                    }
                  >
                    复制视图
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      preferred.current =
                        preferred.current === views[target].name
                          ? undefined
                          : views[target].name;
                      choose(views, target);
                    }}
                  >
                    {preferred.current === views[target].name
                      ? "取消默认"
                      : "设为默认视图"}
                  </button>
                  <button
                    type="button"
                    disabled={views.length === 1}
                    className="danger"
                    onClick={() => {
                      if (confirm("仅删除本地视图，保留数据库记录？")) {
                        if (preferred.current === views[target].name)
                          preferred.current = undefined;
                        choose(
                          views.filter((_, i) => i !== target),
                          0,
                        );
                      }
                    }}
                  >
                    删除视图
                  </button>
                </>
              )}
            </form>
          )}
          {modal === "管理视图" && (
            <ViewTransfer
              {...{ table, views }}
              cols={physicalCols}
              apply={(items) => {
                preferred.current = undefined;
                choose(items, 0);
              }}
            />
          )}
          {modal === "排序" && (
            <SortEditor
              names={names}
              initial={v.sorts}
              apply={async (sorts) => {
                await update({ sorts });
                close();
              }}
            />
          )}
          {modal === "字段" && (
            <div className="stack">
              {sorted.map((c, i) => (
                <div
                  className="stat"
                  key={c.name}
                  draggable
                  onDragStart={() => (drag.current = c.name)}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => reorder(drag.current, c.name)}
                >
                  <input
                    type="checkbox"
                    checked={shown.includes(c)}
                    disabled={shown.length === 1 && shown.includes(c)}
                    onChange={() =>
                      update({
                        hidden: shown.includes(c)
                          ? [...(v.hidden || []), c.name]
                          : (v.hidden || []).filter((n) => n !== c.name),
                      })
                    }
                  />
                  <button onClick={() => open("字段设置", c)}>{c.name}</button>
                  <div className="spacer" />
                  <button
                    disabled={!i}
                    onClick={() => reorder(c.name, sorted[i - 1].name)}
                  >
                    <ArrowUp />
                  </button>
                  <button
                    disabled={i === sorted.length - 1}
                    onClick={() => reorder(c.name, sorted[i + 1].name)}
                  >
                    <ArrowDown />
                  </button>
                </div>
              ))}
              <button className="outline" onClick={() => open("添加字段")}>
                <Plus />
                添加字段
              </button>
              <button className="outline" onClick={() => open("公式")}>
                <SquareFunction />
                公式字段
              </button>
              <label>
                行高
                <input
                  type="range"
                  min="49"
                  max="110"
                  value={v.height || 49}
                  onChange={(e) => update({ height: +e.target.value })}
                />
              </label>
            </div>
          )}
          {modal === "公式" && (
            <FormulaEditor
              {...{ db, table, v }}
              cols={physicalCols}
              apply={(part) => {
                update(part);
                close();
              }}
            />
          )}
          {(modal === "字段设置" || modal === "添加字段") && (
            <form onSubmit={configure}>
              {!edit && <p>切换至编辑模式后可增删或重命名字段。</p>}
              <label>
                字段名称
                <input
                  required
                  name="name"
                  autoFocus
                  defaultValue={col?.name}
                  readOnly={!edit || col?.virtual}
                />
              </label>
              <label>
                显示类型
                <TypePicker
                  label="显示类型"
                  value={choice}
                  groups={displayTypes}
                  onChange={setChoice}
                />
              </label>
              {choice === "日期" && (
                <DateSettings config={col ? v.dates?.[col.name] : undefined} />
              )}
              {choice === "单选" && (
                <OptionEditor
                  items={col ? list(col) : []}
                  colors={col ? v.colors?.[col.name] : undefined}
                />
              )}
              {choice === "多选" && (
                <label>
                  选项（逗号分隔）
                  <input
                    name="options"
                    defaultValue={col ? v.options?.[col.name] || "" : ""}
                  />
                </label>
              )}
              <label>
                列宽
                <input
                  name="width"
                  type="number"
                  min={94}
                  max={640}
                  required
                  defaultValue={col ? v.width?.[col.name] || 156 : 156}
                />
              </label>
              <button className="primary" disabled={saving || (!edit && !col)}>
                {col ? "保存设置" : "添加字段"}
              </button>
              {col && (
                <>
                  <div className="stat">
                    {["升序", "降序"].map((x, i) => (
                      <button
                        type="button"
                        key={x}
                        onClick={() => {
                          const sorts = [...(v.sorts || [])];
                          const rank = sorts.findIndex(
                            (s) => s.field === col.name,
                          );
                          sorts[rank < 0 ? sorts.length : rank] = {
                            field: col.name,
                            desc: !!i,
                          };
                          update({ sorts });
                          close();
                        }}
                      >
                        {x}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => {
                        update({
                          frozen: v.frozen === col.name ? undefined : col.name,
                        });
                        close();
                      }}
                    >
                      {v.frozen === col.name ? "取消冻结" : "冻结"}
                    </button>
                    <button
                      type="button"
                      disabled={shown.length < 2}
                      onClick={() => {
                        update({ hidden: [...(v.hidden || []), col.name] });
                        close();
                      }}
                    >
                      隐藏
                    </button>
                  </div>
                  {col.virtual && (
                    <button type="button" onClick={() => open("公式")}>
                      编辑公式
                    </button>
                  )}
                  {edit && !col.pk && !col.virtual && (
                    <button
                      type="button"
                      className="danger"
                      onClick={() => {
                        if (
                          prompt(
                            `永久删除「${col.name}」及其数据，请输入字段名确认`,
                          ) === col.name
                        )
                          schema({
                            action: "dropColumn",
                            table,
                            column: col.name,
                          }).catch((e) => setSaveError(msg(e)));
                      }}
                    >
                      删除字段
                    </button>
                  )}
                </>
              )}
            </form>
          )}
          {(row || modal === "新增记录") && (
            <form onSubmit={record}>
              {cols.map((c, i) => {
                if (c.virtual || (c.pk && c.name === "_id" && !c.required))
                  return null;
                const t = type(c),
                  s = text(row ? row[c.name] : defaultValue(v, c)),
                  props = {
                    name: String(i),
                    defaultValue: s,
                    disabled:
                      !edit ||
                      (!!row && (c.pk || row[c.name] instanceof Uint8Array)),
                  };
                const caption =
                  c.name + (c.required ? " *" : "") + (c.pk ? " · 主键" : "");
                if (t === "单选" || t === "多选")
                  return (
                    <div className="recordChoice" key={c.name}>
                      {caption}
                      <RecordChoice field={c.name} {...props} />
                    </div>
                  );
                return (
                  <label key={c.name}>
                    {caption}
                    {t === "长文本" ? (
                      <textarea {...props} />
                    ) : t === "日期" ? (
                      <DateControl {...props} required={c.notNull} />
                    ) : (
                      <input {...props} type="text" />
                    )}
                  </label>
                );
              })}
              {edit && (
                <>
                  <button disabled={saving} className="primary">
                    <Check />
                    保存记录
                  </button>
                  {row && (
                    <button
                      type="button"
                      className="danger"
                      disabled={saving}
                      onClick={() => {
                        if (confirm("确定从数据库中删除这条记录？"))
                          save([{ before: row, changes: null }]);
                      }}
                    >
                      <Trash2 />
                      删除记录
                    </button>
                  )}
                </>
              )}
            </form>
          )}
          {saveError && <div className="error">{saveError}</div>}
        </Dialog>
      )}
    </Choices.Provider>
  );
}
