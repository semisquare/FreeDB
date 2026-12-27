import {
  lazy,
  Suspense,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import {
  Table2,
  Star,
  Eye,
  Pencil,
  Plus,
  ChartNoAxesCombined,
  PanelsTopLeft,
  Search,
  ListFilter,
  ArrowUpDown,
  Columns3,
  Download,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  ArrowDown,
  ArrowUp,
  Trash2,
  Check,
  Rows3,
  SquareFunction,
  GripVertical,
} from "lucide-react";
import { Dialog, download } from "./main";
import { prefs, key, type View } from "./store";
import type { Adapter, Col, Row } from "./data";
import { calculate, Cell, convert, format, icons, text } from "./fields";
const Chart = lazy(() => import("./Chart"));
type Props = {
  db: Adapter;
  id: string;
  table: string;
  starred: boolean;
  toggleStar: () => void;
  saving: boolean;
  setSaving: (v: boolean) => void;
  toast: (v: string) => void;
};
const status = "已完成,运输中,待付款,处理中,已取消";
const modes = ["表格", "卡片", "图表"];
export default function Grid({
  db,
  id,
  table,
  starred,
  toggleStar,
  saving,
  setSaving,
  toast,
}: Props) {
  const k = key(id, table);
  const [cols, setCols] = useState<Col[]>([]),
    [v, setView] = useState<View>({}),
    [rows, setRows] = useState<Row[]>([]),
    [count, setCount] = useState(0),
    [page, setPage] = useState(0),
    [q, setQ] = useState(""),
    [search, setSearch] = useState(""),
    [edit, setEdit] = useState(false),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [modal, setModal] = useState(""),
    [row, setRow] = useState<Row | null>(null),
    [field, setField] = useState<Col>(),
    [revision, setRevision] = useState(0),
    [selected, setSelected] = useState<number[]>([]),
    [saveError, setSaveError] = useState(""),
    [inline, setInline] = useState(""),
    [draft, setDraft] = useState(""),
    [pie, setPie] = useState(false);
  const drag = useRef(""),
    lock = useRef(false),
    scroll = useRef<HTMLDivElement>(null),
    restore = useRef<{ x: number; y: number }>(),
    scrollTimer = useRef<number>();
  const size = v.size || 20,
    mode = v.mode || "表格",
    pages = Math.max(1, Math.ceil(count / size)),
    writable = cols.some((c) => c.pk);
  const type = (c: Col) => v.formats?.[c.name] || format(c);
  const names = cols.map((c) => c.name);
  const all = [
    ...(v.order || []).filter((n) => names.includes(n)),
    ...names.filter((n) => !v.order?.includes(n)),
  ].map((n) => cols.find((c) => c.name === n)!);
  const shown = all.filter((c) => !v.hidden?.includes(c.name));
  const values = (c: Col) => [
    ...new Set(
      [
        ...(v.options?.[c.name] || (c.name === "订单状态" ? status : "")).split(
          /[,，]/,
        ),
        ...rows.map((r) => text(r[c.name])),
      ].filter(Boolean),
    ),
  ];
  useEffect(() => {
    let alive = true;
    Promise.all([db.columns(table), prefs.get(k), prefs.get(k + ":scroll")])
      .then(([c, p, pos]) => {
        if (!alive) return;
        if (!c.length) throw Error("无法获取列信息，请检查表结构与权限");
        const view = p?.view || {};
        if (!c.some((x) => x.name === view.sort)) delete view.sort;
        if (!c.some((x) => x.name === view.filter)) delete view.filter;
        if (c.every((x) => view.hidden?.includes(x.name))) view.hidden = [];
        if (pos) {
          setPage(pos.page);
          restore.current = pos;
        }
        setView(view);
        setCols(c);
      })
      .catch((e) => {
        if (alive) {
          setLoading(false);
          setError(e.message);
        }
      });
    return () => {
      alive = false;
    };
  }, []);
  function update(part: View) {
    const view = { ...v, ...part };
    setView(view);
    prefs.put({ id: k, view }).catch(() => toast("本地配置保存失败"));
    if (["size", "sort", "filter", "value", "desc"].some((n) => n in part))
      setPage(0);
  }
  useEffect(() => {
    if (q.trim() === search) return;
    const t = setTimeout(() => {
      setSearch(q.trim());
      setPage(0);
    }, 240);
    return () => clearTimeout(t);
  }, [q, search]);
  useEffect(() => {
    if (!cols.length) return;
    let live = true;
    clearTimeout(scrollTimer.current);
    if (!search && !restore.current) {
      const position = {
        id: k + ":scroll",
        page,
        x: scroll.current?.scrollLeft || 0,
        y: 0,
      };
      prefs.put(position).catch(() => toast("滚动位置保存失败"));
    }
    setLoading(true);
    setError("");
    setSelected([]);
    setInline("");
    db.read(table, cols, v, page, search)
      .then((r) => {
        if (!live) return;
        setCount(r.count);
        setRows(r.rows);
        setLoading(false);
        if (page && page * size >= r.count)
          setPage(Math.max(0, Math.ceil(r.count / size) - 1));
        const pos = restore.current;
        restore.current = undefined;
        if (pos)
          requestAnimationFrame(() => scroll.current?.scrollTo(pos.x, pos.y));
        else if (scroll.current) scroll.current.scrollTop = 0;
      })
      .catch((e) => {
        if (live) {
          setError(e.message);
          setRows([]);
          setCount(0);
          setLoading(false);
        }
      });
    return () => {
      live = false;
    };
  }, [cols, page, size, search, v.filter, v.value, v.sort, v.desc, revision]);
  function show(m: string, c?: Col, r: Row | null = null) {
    setField(c);
    setRow(r);
    setSaveError("");
    setModal(m);
  }
  const close = () => {
    if (!saving) setModal("");
  };
  const move = (a: string, b: string) => {
    const order = all.map((x) => x.name),
      i = order.indexOf(a),
      j = order.indexOf(b);
    if (i < 0 || j < 0) return;
    order.splice(i, 1);
    order.splice(j, 0, a);
    update({ order });
  };
  async function save(before: Row | null, changes: Row | null) {
    if (!edit || lock.current) return;
    lock.current = true;
    setSaving(true);
    setSaveError("");
    try {
      await db.save(table, cols, before, changes);
      if (scroll.current)
        restore.current = {
          x: scroll.current.scrollLeft,
          y: scroll.current.scrollTop,
        };
      setInline("");
      setModal("");
      setRevision((i) => i + 1);
      toast(changes ? "更改已保存" : "记录已删除");
    } catch (e) {
      const msg = e instanceof Error ? e.message : "写入失败";
      if (modal) setSaveError(msg);
      else toast(msg);
    } finally {
      lock.current = false;
      setSaving(false);
    }
  }
  const parse = (s: string, c: Col) => {
    const value = convert(s, c, type(c));
    return db && c.type === "jsonb" && typeof value === "string"
      ? JSON.parse(value)
      : value;
  };
  function commit(c: Col, r: Row, s: string) {
    if (s === text(r[c.name])) {
      setInline("");
      return;
    }
    try {
      save(r, { [c.name]: parse(s, c) });
    } catch (e) {
      toast((e as Error).message);
    }
  }
  function saveRecord(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget),
      entries = [];
    try {
      for (const [i, c] of cols.entries()) {
        const s = f.get(String(i));
        if (typeof s !== "string" || (row ? s === text(row[c.name]) : !s))
          continue;
        entries.push([c.name, parse(s, c)]);
      }
      if (!entries.length) throw Error("请填写或修改记录");
      save(row, Object.fromEntries(entries));
    } catch (e) {
      setSaveError((e as Error).message);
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
              `"${(/^[\s]*[=+@-]/.test(s) ? "'" : "") + s.replaceAll('"', '""')}"`,
          )
          .join(","),
      )
      .join("\r\n");
    download(
      new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" }),
      table + ".csv",
    );
  }
  const numberFields = cols.filter((c) => ["货币", "数字"].includes(type(c)));
  const group =
    v.chart || cols.find((c) => type(c) === "单选")?.name || cols[0]?.name;
  const controls = (items: string[]) =>
    items.map((n) => (
      <option key={n} value={n}>
        {n}
      </option>
    ));
  const width = (c: Col) =>
    v.width?.[c.name] ||
    (
      {
        商品名称: 172,
        订单编号: 136,
        客户姓名: 136,
        订单状态: 130,
        订单金额: 144,
        下单日期: 150,
        支付方式: 135,
      } as Record<string, number>
    )[c.name] ||
    156;
  const immutable = (c: Col, r: Row) =>
    c.pk ||
    r[c.name] instanceof Uint8Array ||
    typeof r[c.name] === "boolean" ||
    (typeof r[c.name] === "object" && r[c.name] != null);
  return (
    <>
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
              onClick={() => {
                setEdit(!!i);
                setInline("");
              }}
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
              show("新增记录");
            }
          }}
        >
          <Plus />
          <span>新增记录</span>
        </button>
      </div>
      <div className="toolbar">
        <nav>
          {modes.map((m, i) => (
            <button
              key={m}
              aria-label={m}
              className={mode === m ? "chosen" : ""}
              onClick={() => update({ mode: m })}
            >
              {[<Table2 />, <PanelsTopLeft />, <ChartNoAxesCombined />][i]}
              <span>{m}</span>
            </button>
          ))}
        </nav>
        <div className="spacer" />
        {mode !== "图表" && (
          <label className="search">
            <Search />
            <input
              type="search"
              placeholder="搜索记录…"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </label>
        )}
        {["筛选", "排序", "字段"].map((x, i) => (
          <button
            key={x}
            className={
              "tool " +
              ((i === 0 && v.value) || (i === 1 && v.sort) ? "teal" : "")
            }
            aria-label={x}
            onClick={() => show(x)}
          >
            {[<ListFilter />, <ArrowUpDown />, <Columns3 />][i]}
            <span>{x}</span>
          </button>
        ))}
        <button
          className="tool"
          disabled={!rows.length}
          title="导出本页或选中行 CSV"
          aria-label="导出 CSV"
          onClick={exportPage}
        >
          <Download />
        </button>
      </div>
      {v.filter && v.value && (
        <button
          className="filter"
          onClick={() => update({ filter: "", value: "" })}
        >
          {v.filter} = {v.value}　×
        </button>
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
          clearTimeout(scrollTimer.current);
          scrollTimer.current = window.setTimeout(
            () => prefs.put({ id: k + ":scroll", page, x, y }),
            200,
          );
        }}
      >
        {mode === "表格" && (
          <table
            style={{
              width:
                54 +
                shown.reduce((a, c) => a + width(c), 0) +
                (v.formula ? 150 : 0) +
                46,
            }}
          >
            <colgroup>
              <col style={{ width: 54 }} />
              {shown.map((c) => (
                <col key={c.name} style={{ width: width(c) }} />
              ))}
              {v.formula && <col style={{ width: 150 }} />}
              <col style={{ width: 46 }} />
            </colgroup>
            <thead>
              <tr>
                <th>
                  <input
                    type="checkbox"
                    aria-label="全选本页"
                    checked={!!rows.length && selected.length === rows.length}
                    onChange={(e) =>
                      setSelected(e.target.checked ? rows.map((_, i) => i) : [])
                    }
                  />
                </th>
                {shown.map((c) => {
                  const n = c.name,
                    Icon = icons[type(c)];
                  return (
                    <th
                      key={n}
                      draggable
                      onDragStart={() => (drag.current = n)}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={() => move(drag.current, n)}
                    >
                      <button onClick={() => show("字段格式", c)}>
                        <Icon />
                        <strong>{n}</strong>
                        {v.sort === n ? (
                          v.desc ? (
                            <ArrowDown />
                          ) : (
                            <ArrowUp />
                          )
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
                        onPointerDown={(e) => {
                          e.currentTarget.setPointerCapture(e.pointerId);
                          const x = e.clientX,
                            w = width(c),
                            handle = e.currentTarget;
                          handle.onpointermove = (p) =>
                            update({
                              width: {
                                ...v.width,
                                [n]: Math.max(
                                  94,
                                  Math.min(600, w + p.clientX - x),
                                ),
                              },
                            });
                          handle.onlostpointercapture = () =>
                            (handle.onpointermove = null);
                        }}
                      />
                    </th>
                  );
                })}
                {v.formula && (
                  <th>
                    <button onClick={() => show("公式")}>
                      <SquareFunction />
                      公式
                    </button>
                  </th>
                )}
                <th>
                  <button aria-label="本地公式" onClick={() => show("公式")}>
                    <Plus />
                  </button>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={i} className={selected.includes(i) ? "selected" : ""}>
                  <td>
                    <input
                      aria-label={"选择第 " + (i + 1) + " 行"}
                      type="checkbox"
                      checked={selected.includes(i)}
                      onChange={(e) =>
                        setSelected(
                          e.target.checked
                            ? [...selected, i]
                            : selected.filter((j) => j !== i),
                        )
                      }
                    />
                  </td>
                  {shown.map((c) => {
                    const n = c.name,
                      cell = i + ":" + n,
                      s = text(r[n]),
                      t = type(c);
                    function start() {
                      if (!edit || immutable(c, r)) {
                        show(edit ? "编辑记录" : "记录详情", undefined, r);
                        return;
                      }
                      setInline(cell);
                      setDraft(s);
                    }
                    return (
                      <td
                        key={n}
                        title={s}
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" && e.target === e.currentTarget)
                            start();
                        }}
                        onDoubleClick={start}
                        onClick={() => {
                          if (matchMedia("(pointer: coarse)").matches)
                            show(edit ? "编辑记录" : "记录详情", undefined, r);
                        }}
                      >
                        {inline === cell && edit ? (
                          t === "单选" ? (
                            <select
                              autoFocus
                              value={draft}
                              onChange={(e) => commit(c, r, e.target.value)}
                              onBlur={() => setInline("")}
                            >
                              {controls(values(c))}
                            </select>
                          ) : (
                            <input
                              autoFocus
                              value={draft}
                              onFocus={(e) => e.target.select()}
                              onChange={(e) => setDraft(e.target.value)}
                              onBlur={() => commit(c, r, draft)}
                              onKeyDown={(e) => {
                                if (e.key === "Enter") e.currentTarget.blur();
                                if (e.key === "Escape") setInline("");
                              }}
                            />
                          )
                        ) : (
                          <Cell name={n} type={t} value={r[n]} />
                        )}
                      </td>
                    );
                  })}
                  {v.formula && <td>{calculate(v.formula, r)}</td>}
                  <td>
                    <button
                      aria-label="记录详情"
                      onClick={() =>
                        show(edit ? "编辑记录" : "记录详情", undefined, r)
                      }
                    >
                      <ChevronRight />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {mode === "卡片" && (
          <div className="cards">
            {rows.map((r, i) => (
              <button
                key={i}
                onClick={() =>
                  show(edit ? "编辑记录" : "记录详情", undefined, r)
                }
              >
                {shown.map((c) => (
                  <div key={c.name}>
                    <small>{c.name}</small>
                    <Cell name={c.name} type={type(c)} value={r[c.name]} />
                  </div>
                ))}
              </button>
            ))}
          </div>
        )}
        {mode === "图表" && cols.length > 0 && (
          <div className="charts">
            <div className="chartbar">
              <b>当前页 · {rows.length} 条记录</b>
              <select
                value={group}
                onChange={(e) => update({ chart: e.target.value })}
              >
                {controls(names)}
              </select>
              <select
                value={v.metric || ""}
                onChange={(e) => update({ metric: e.target.value })}
              >
                <option value="">记录数</option>
                {numberFields.map((c) => (
                  <option key={c.name} value={c.name}>
                    {c.name}求和
                  </option>
                ))}
              </select>
              <button className="outline" onClick={() => setPie(!pie)}>
                {pie ? "切换柱状图" : "切换环形图"}
              </button>
            </div>
            <Suspense fallback="加载图表…">
              <Chart
                rows={rows}
                field={group}
                metric={v.metric || ""}
                pie={pie}
              />
            </Suspense>
          </div>
        )}
        {!loading && !rows.length && <div className="empty">暂无匹配记录</div>}
      </div>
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
                ? "双击编辑 · 自动保存"
                : "只读预览"}
        </span>
        <div className="spacer" />
        <select
          aria-label="每页条数"
          value={size}
          onChange={(e) => update({ size: +e.target.value })}
        >
          {[10, 20, 50, 100, 200].map((n) => (
            <option value={n} key={n}>
              {n} 条 / 页
            </option>
          ))}
        </select>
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
      </footer>
      {modal && (
        <Dialog title={modal} close={close}>
          {modal === "字段" && (
            <div className="stack">
              {all.map((c, i) => (
                <div className="stat" key={c.name}>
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
                  <button onClick={() => show("字段格式", c)}>{c.name}</button>
                  <div className="spacer" />
                  <button
                    disabled={!i}
                    onClick={() => move(c.name, all[i - 1].name)}
                  >
                    <ArrowUp />
                  </button>
                  <button
                    disabled={i === all.length - 1}
                    onClick={() => move(c.name, all[i + 1].name)}
                  >
                    <ArrowDown />
                  </button>
                </div>
              ))}
              <button className="outline" onClick={() => show("公式")}>
                <SquareFunction />
                本地公式
              </button>
            </div>
          )}
          {modal === "公式" && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                update({
                  formula: String(
                    new FormData(e.currentTarget).get("formula"),
                  ).trim(),
                });
                close();
              }}
            >
              <label>
                本地计算列
                <input
                  maxLength={200}
                  name="formula"
                  defaultValue={v.formula}
                  placeholder={
                    "{" + (numberFields[0]?.name || "字段") + "} * 0.9"
                  }
                />
              </label>
              <p>
                用 {"{字段名}"} 引用数值，支持 + − * /
                和括号。留空移除，不写入数据库。
              </p>
              <button className="primary">应用</button>
            </form>
          )}
          {modal === "字段格式" && field && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const f = new FormData(e.currentTarget),
                  n = field.name;
                update({
                  formats: { ...v.formats, [n]: String(f.get("format")) },
                  options: { ...v.options, [n]: String(f.get("options")) },
                  width: { ...v.width, [n]: Number(f.get("width")) },
                });
                close();
              }}
            >
              <b>
                {field.name} · {field.type} {field.pk ? "主键" : ""}
              </b>
              <label>
                显示格式
                <select name="format" defaultValue={type(field)}>
                  {controls(Object.keys(icons))}
                </select>
              </label>
              <label>
                单选选项（逗号分隔）
                <input
                  name="options"
                  defaultValue={
                    v.options?.[field.name] ||
                    (field.name === "订单状态" ? status : "")
                  }
                />
              </label>
              <label>
                列宽
                <input
                  type="number"
                  name="width"
                  min={94}
                  max={600}
                  defaultValue={width(field)}
                  required
                />
              </label>
              <button className="primary">保存本地格式</button>
            </form>
          )}
          {(modal === "筛选" || modal === "排序") && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const f = new FormData(e.currentTarget),
                  n = String(f.get("name"));
                update(
                  modal === "筛选"
                    ? { filter: n, value: String(f.get("value")) }
                    : { sort: n, desc: f.get("direction") === "desc" },
                );
                close();
              }}
            >
              <label>
                字段
                <select
                  name="name"
                  defaultValue={modal === "筛选" ? v.filter : v.sort}
                >
                  {controls(names)}
                </select>
              </label>
              {modal === "筛选" ? (
                <label>
                  等于
                  <input name="value" defaultValue={v.value} required />
                </label>
              ) : (
                <select name="direction" defaultValue={v.desc ? "desc" : "asc"}>
                  <option value="asc">升序</option>
                  <option value="desc">降序</option>
                </select>
              )}
              <button className="primary">应用</button>
              <button
                type="button"
                onClick={() => {
                  update(
                    modal === "筛选"
                      ? { filter: "", value: "" }
                      : { sort: "", desc: false },
                  );
                  close();
                }}
              >
                清除{modal}
              </button>
            </form>
          )}
          {(row || modal === "新增记录") && (
            <form onSubmit={saveRecord}>
              {cols.map((c, i) => {
                const t = type(c),
                  s = text(row?.[c.name]),
                  props = {
                    name: String(i),
                    defaultValue: s,
                    disabled: !edit || (!!row && immutable(c, row)),
                  };
                return (
                  <label key={c.name}>
                    {c.name}
                    {c.pk ? " · 主键" : ""}
                    {t === "单选" ? (
                      <select {...props}>
                        <option value="">请选择</option>
                        {controls(values(c))}
                      </select>
                    ) : (
                      <input
                        {...props}
                        type={t === "日期" ? "date" : "text"}
                        placeholder={
                          t === "时间戳" ? "YYYY-MM-DD HH:mm:ss" : ""
                        }
                      />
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
                          save(row, null);
                      }}
                    >
                      <Trash2 />
                      删除记录
                    </button>
                  )}
                </>
              )}
              {saveError && <div className="error">{saveError}</div>}
            </form>
          )}
        </Dialog>
      )}
    </>
  );
}
