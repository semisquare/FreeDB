import { useEffect, useRef, useState, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import {
  PanelLeft,
  Plus,
  Database,
  ChevronRight,
  Table2,
  Columns3,
  Star,
  Settings2,
  HardDrive,
  Sun,
  Moon,
  RefreshCw,
  Menu,
  X,
  LockKeyhole,
  Trash2,
  Ellipsis,
  Cloud,
  DatabaseZap,
  FileUp,
  Check,
  Monitor,
  ChevronDown,
  Download,
  LoaderCircle,
} from "lucide-react";
import { connect, endpoint, type Adapter } from "./data";
import {
  files,
  adjustView,
  type View,
  initialize,
  key,
  prefs,
  notifyConfig,
  removeSource,
  seal,
  sources,
  restore,
  unlock,
  usage,
  type Source,
} from "./store";
import Grid from "./Grid";
import { SyncTools, useSync } from "./SyncTools";
import { version } from "../package.json";
import { useUpdates } from "./updates";
import { field } from "./schema";
import { available, obsolete } from "./store";
import Tabs from "./Tabs";
import Structure from "./Structure";
import type { Change } from "./schema";
import "./style.css";
import "./workspace.css";
export function Dialog({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current!;
    d.showModal();
    return () => d.close();
  }, []);
  return (
    <dialog
      ref={ref}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <section>
        <header>
          <h2>{title}</h2>
          <button aria-label="关闭" onClick={close}>
            <X />
          </button>
        </header>
        {children}
      </section>
    </dialog>
  );
}
export function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob),
    a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
const describe = (e: unknown) =>
  e instanceof Error ? e.message : "操作失败，请检查网络及数据库权限";
const bytes = (n: number) =>
  n < 1024
    ? n + " B"
    : n < 1048576
      ? (n / 1024).toFixed(1) + " KB"
      : (n / 1048576).toFixed(2) + " MB";
function App() {
  const updates = useUpdates();
  const [list, setList] = useState<Source[]>([]),
    [current, setCurrent] = useState<Source>(),
    [db, setDb] = useState<Adapter>(),
    [table, setTable] = useState(""),
    [modal, setModal] = useState(""),
    [target, setTarget] = useState<Source>(),
    [kind, setKind] = useState<Source["kind"]>("Turso"),
    [error, setError] = useState(""),
    [operation, setBusy] = useState(false),
    [saving, setSaving] = useState(false),
    [refresh, setRefresh] = useState(0),
    [notice, setNotice] = useState(""),
    [stars, setStars] = useState<string[]>([]),
    [dark, setDark] = useState(localStorage.getItem("freedb-theme") === "dark"),
    [side, setSide] = useState(false),
    [fold, setFold] = useState(false),
    [storage, setStorage] = useState({ bytes: 0, config: 0 });
  const active = useRef<Adapter>(),
    timer = useRef<number>(),
    pendingTable = useRef<string>();
  const [blank, setBlank] = useState(false),
    [actionTable, setActionTable] = useState(""),
    [newSheet, setNewSheet] = useState(false),
    [advanced, setAdvanced] = useState(false),
    [oldCount, setOldCount] = useState(0),
    [tabs, setTabs] = useState<string[]>([]);
  const toast = (message: string) => {
    setNotice(message);
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setNotice(""), 3200);
  };
  const sync = useSync(
    db,
    current?.id,
    operation || saving || !!modal,
    async () => {
      if (!current || db !== active.current) return;
      const [starred, opened] = await prefs.bulkGet([
        "stars",
        "tabs/" + current.id,
      ]);
      if (db !== active.current) return;
      setStars(starred?.items || []);
      if (opened) {
        const items = opened.items.filter((n: string) =>
          db?.tables.includes(n),
        );
        const next = items.includes(opened.active)
          ? opened.active
          : items.at(-1) || "";
        if (next !== table || JSON.stringify(items) !== JSON.stringify(tabs))
          choose(current, next, items);
      }
      setRefresh((n) => n + 1);
    },
    toast,
  );
  const busy = operation || sync.running;
  function refreshApp() {
    if (busy || saving || updates.checking) return;
    if (document.querySelector(".sheet[data-editing]")) {
      toast("请先保存或取消单元格编辑");
      return;
    }
    if (!navigator.onLine) {
      toast("请联网后再更新");
      return;
    }
    location.reload();
  }
  useEffect(() => {
    document.documentElement.classList.toggle("dark", dark);
    localStorage.setItem("freedb-theme", dark ? "dark" : "light");
  }, [dark]);
  useEffect(() => {
    (async () => {
      const l = await initialize(),
        last = await prefs.get("last");
      setList(l);
      setStars((await prefs.get("stars"))?.items || []);
      const s = l.find((x) => x.id === last?.idSource) || l[0];
      if (s) await open(s, last?.table);
      else setModal("连接数据库");
    })().catch((e) => setError(describe(e)));
  }, []);
  const show = (name: string, s?: Source) => {
    setTarget(s);
    setModal(name);
    setError("");
    setSide(false);
    setAdvanced(false);
    if (name === "存储与设置") {
      usage().then(setStorage);
      obsolete().then((rows) => setOldCount(rows.length));
    }
  };
  const close = () => {
    if (!busy) {
      setModal("");
      setError("");
    }
  };
  const [closingTabs, setClosingTabs] = useState(false);
  function choose(s: Source, t: string, opened = tabs) {
    if (t && !active.current?.tables.includes(t)) {
      toast("找不到此表，请刷新表列表");
      return;
    }
    setTable(t);
    if (t !== table || s.id !== current?.id) setNewSheet(false);
    setFold(false);
    setSide(false);
    setError("");
    const items = t && !opened.includes(t) ? [...opened, t] : opened;
    setTabs(items);
    const closing = !t && !!active.current?.tables.length;
    setClosingTabs(closing);
    prefs
      .bulkPut([
        {
          id: "tabs/" + s.id,
          items,
          active: t,
          closed: closing,
        },
        { id: "last", idSource: s.id, table: t },
      ])
      .then(() => {
        if (sync.options.tabs && s.id === current?.id) notifyConfig(s.id);
      })
      .catch(() => toast("工作区保存失败"))
      .finally(() => {
        if (closing) setClosingTabs(false);
      });
  }
  async function open(
    s: Source,
    t?: string,
    fresh = false,
    file?: Uint8Array,
    create?: { name: string; fields: string[] },
    credential?: string,
  ) {
    if (saving || busy) return;
    if (s.kind !== "SQLite" && !credential && !s.saved) {
      pendingTable.current = t;
      show("解锁连接", s);
      return;
    }
    setBusy(true);
    setError("");
    let candidate: Adapter | undefined;
    try {
      if (s.saved && !credential) {
        try {
          credential = await restore(s);
        } catch {
          pendingTable.current = t;
          show("解锁连接", s);
          setError("无法读取本机凭证，请重新输入 Token");
          return;
        }
      }
      const a = (candidate = await connect(s, file, create, credential));
      const saved = await prefs.get("tabs/" + s.id);
      const opened: string[] =
        saved?.items.filter((n: string) => a.tables.includes(n)) || [];
      const requested = t ?? saved?.active;
      const next =
        requested && a.tables.includes(requested)
          ? requested
          : requested === "" && saved?.closed
            ? ""
            : (opened.at(-1) ?? a.tables[0] ?? "");
      if (next && s.kind !== "SQLite") await a.columns(next);
      if (fresh) {
        await sources.put(s);
        setList(await available());
      }
      active.current?.close();
      active.current = a;
      candidate = undefined;
      setCurrent(s);
      setDb(a);
      choose(s, next, opened);
      setNewSheet(!!create);
      setRefresh((r) => r + 1);
      setModal("");
    } catch (e) {
      candidate?.close();
      if (fresh && s.kind === "SQLite") {
        await files.delete(s.id);
      }
      setError(
        credential ? describe(e).replaceAll(credential, "••••••") : describe(e),
      );
    } finally {
      setBusy(false);
    }
  }
  async function submit(f: FormData) {
    setBusy(true);
    setError("");
    try {
      const val = (k: string) => String(f.get(k) || "").trim();
      if (modal === "解锁连接" && target) {
        const token = target.vault
          ? await unlock(target, val("pass"))
          : val("token");
        if (!token) throw Error("请输入 Token");
        const updated = {
          ...target,
          vault: undefined,
          saved: await seal(token, target),
        };
        const last = await prefs.get("last");
        await open(
          updated,
          pendingTable.current ||
            (last?.idSource === target.id ? last.table : undefined),
          true,
          undefined,
          undefined,
          token,
        );
        return;
      }
      const s: Source = {
        id: crypto.randomUUID(),
        name: val("name") || kind,
        kind,
      };
      if (kind === "SQLite") {
        if (blank) {
          const fields = ["名称", "备注"];
          await open(s, undefined, true, undefined, {
            name: val("table") || "未命名表格",
            fields,
          });
          return;
        }
        const file = f.get("file") as File;
        if (!file?.size || file.size > 50 * 1024 * 1024)
          throw Error("请选择不超过 50 MB 的 SQLite 数据库");
        await open(
          s,
          undefined,
          true,
          new Uint8Array(await file.arrayBuffer()),
        );
      } else {
        s.url = endpoint(kind, val("url"));
        if (!val("token")) throw Error("请输入 Token");
        s.saved = await seal(val("token"), s);
        await open(s, undefined, true, undefined, undefined, val("token"));
      }
    } catch (e) {
      setError(describe(e));
    } finally {
      setBusy(false);
    }
  }
  const starKey = current && key(current.id, table);
  function toggleStar() {
    if (!starKey) return;
    const items = stars.includes(starKey)
      ? stars.filter((i) => i !== starKey)
      : [...stars, starKey];
    setStars(items);
    prefs.put({ id: "stars", items }).then(() => notifyConfig(current!.id));
  }
  async function clearCache() {
    setNewSheet(false);
    if ("caches" in window)
      for (const name of await caches.keys())
        if (
          name.startsWith(
            "freedb-shell-" + new URL("./", location.href).href + "-",
          )
        )
          await caches.delete(name);
    setRefresh((x) => x + 1);
    close();
    toast("已释放查询缓存并清除离线资源");
  }
  async function forget(s: Source) {
    if (
      !confirm(
        `确认移除「${s.name}」及本地配置${s.kind === "SQLite" ? "和本地数据库副本（含全部修改）" : ""}？此操作无法撤销。`,
      )
    )
      return;
    await removeSource(s.id);
    const items = stars.filter((k) => !k.startsWith(s.id + ":"));
    setStars(items);
    await prefs.put({ id: "stars", items });
    const l = await available();
    setList(l);
    close();
    if (current?.id === s.id) {
      active.current?.close();
      active.current = undefined;
      setDb(undefined);
      setCurrent(undefined);
      if (l.length) await open(l[0]);
    }
  }
  async function changeSchema(change: Change, patch?: View) {
    if (!current || !db?.alter || saving || busy) return;
    setBusy(true);
    try {
      await db.alter(change);
      const id = current.id;
      let next = table,
        items = tabs;
      if (change.action === "create") next = change.table;
      if (change.action === "drop" || change.action === "rename") {
        const old = change.table;
        const replacement = change.action === "drop" ? "" : change.name;
        items = tabs.map((n) => (n === old ? replacement : n)).filter(Boolean);
        next =
          old !== table
            ? table
            : replacement || items[tabs.indexOf(old)] || items.at(-1) || "";
        const changed = stars
          .map((k) =>
            k === key(id, old) ? (replacement ? key(id, replacement) : "") : k,
          )
          .filter(Boolean);
        setStars(changed);
        prefs
          .put({ id: "stars", items: changed })
          .catch(() => toast("收藏更新失败"));
        await adjustView(id, old, replacement).catch(() =>
          toast("本地视图更新失败"),
        );
      }
      if (change.action === "renameColumn" || change.action === "dropColumn") {
        await adjustView(
          id,
          table,
          undefined,
          change.column,
          change.action === "renameColumn" ? change.name : undefined,
        ).catch(() => toast("本地视图更新失败"));
      }
      if (
        patch &&
        (change.action === "add" || change.action === "renameColumn")
      ) {
        const entry = await prefs.get(key(id, table));
        const view: View | undefined = entry?.views?.find(
          (x: View) => x.name === entry.active,
        );
        if (view) {
          const n = change.action === "add" ? change.field.name : change.name;
          view.width = { ...view.width, [n]: patch.width![n] };
          view.formats = { ...view.formats, [n]: patch.formats![n] };
          view.options = { ...view.options, [n]: patch.options![n] };
          view.colors = { ...view.colors, [n]: patch.colors?.[n] || {} };
          if (patch.dates?.[n])
            view.dates = { ...view.dates, [n]: patch.dates[n] };
          await prefs.put(entry).catch(() => toast("显示格式保存失败"));
        }
      }
      choose(current, next, items);
      setNewSheet(change.action === "create" || !!patch);
      setRefresh((n) => n + 1);
      setModal("");
      toast("数据库结构已更新");
      notifyConfig(id);
    } finally {
      setBusy(false);
    }
  }
  const sourceIcon = (s: Source) =>
    s.kind === "SQLite" ? (
      <Database className="teal" />
    ) : (
      <Cloud className="teal" />
    );
  let suggested = "未命名表格";
  for (let i = 2; db?.tables.includes(suggested); i++)
    suggested = "未命名表格 " + i;
  return (
    <div className={"app " + (side ? "side" : "")}>
      <div className="veil" onClick={() => setSide(false)} />
      <aside>
        <header className="brand">
          <img src="./logo.svg" width="32" />
          FreeDB
          <button
            className="icon"
            aria-label="收起侧栏"
            onClick={() => setSide(!side)}
          >
            <PanelLeft />
          </button>
        </header>
        <button
          className="primary connect"
          disabled={busy || saving}
          onClick={() => show("连接数据库")}
        >
          <Plus />
          连接数据库
        </button>
        <div className="tree">
          <h4>
            数据库 <span>{list.length}</span>
          </h4>
          {list.map((s) => (
            <div key={s.id}>
              <div className="source">
                <button
                  disabled={busy || saving}
                  onClick={() =>
                    current?.id === s.id ? setFold(!fold) : open(s)
                  }
                >
                  {current?.id === s.id && !fold ? (
                    <ChevronDown />
                  ) : (
                    <ChevronRight />
                  )}
                  {sourceIcon(s)}
                  <strong>{s.name}</strong>
                </button>
                <button
                  className="icon"
                  aria-label={"管理 " + s.name}
                  title="管理连接和同步配置"
                  onClick={() => show("管理连接", s)}
                  disabled={busy || saving}
                >
                  <Ellipsis />
                </button>
              </div>
              {current?.id === s.id && !fold && (
                <div className="branch">
                  {db?.alter && (
                    <button
                      className="teal"
                      disabled={busy || saving}
                      onClick={() => show("新建数据表")}
                    >
                      <Plus />
                      新建数据表
                    </button>
                  )}
                  {sync.tables.map((t) => (
                    <div className="tableLink" key={t}>
                      <button
                        title={`${t} · 右键管理与同步`}
                        disabled={busy || saving}
                        onClick={() => choose(s, t)}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          if (!busy && !saving) {
                            setActionTable(t);
                            show("表格操作");
                          }
                        }}
                        className={t === table ? "active" : ""}
                      >
                        <Table2 />
                        {t}
                      </button>
                      <button
                        className="icon"
                        disabled={busy || saving}
                        aria-label={`表格操作 ${t}`}
                        title="管理表格和同步视图"
                        onClick={() => {
                          setActionTable(t);
                          show("表格操作");
                        }}
                      >
                        <Ellipsis />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
          <h4 className="fav">
            收藏夹 <span>{stars.length}</span>
          </h4>
          {stars.length ? (
            stars.map((k) => {
              const s = list.find((x) => k.startsWith(x.id + ":")),
                t = k.slice(k.indexOf(":") + 1);
              return (
                s && (
                  <button
                    key={k}
                    disabled={saving || busy}
                    title={s.name}
                    onClick={() =>
                      s.id === current?.id ? choose(s, t) : open(s, t)
                    }
                  >
                    <Star className="goldstar" />
                    {t}
                  </button>
                )
              );
            })
          ) : (
            <p className="hint">点击表名旁的 ☆ 收藏表格</p>
          )}
        </div>
        <div className="bottom">
          <button onClick={() => show("存储与设置")} disabled={saving}>
            <Settings2 />
            存储与设置
          </button>
          <div className="tiny" style={{ padding: "6px 11px" }}>
            v{version}
          </div>
        </div>
      </aside>
      <main>
        <header className="top">
          <button
            className="icon opener"
            aria-label="数据库列表"
            onClick={() => setSide(!side)}
          >
            <Menu />
          </button>
          <Database />
          <button
            className="crumb"
            onClick={() => current && show("管理连接", current)}
            disabled={saving}
          >
            {current?.name || "FreeDB"}
          </button>
          {current && table && (
            <>
              <ChevronRight />
              <strong>{table}</strong>
            </>
          )}
          <div className="spacer" />
          {current && table && db?.alter && (
            <button
              className="outline structureBtn"
              disabled={saving || busy}
              onClick={() => show("管理表结构")}
            >
              <Columns3 />
              表结构
            </button>
          )}
          {db && (
            <span className="connected">
              <i />
              {current?.kind} 已连接
            </span>
          )}
          <button
            className="icon"
            aria-label="刷新数据"
            disabled={saving || busy}
            onClick={() => current && open(current, table)}
          >
            <RefreshCw className={busy ? "spin" : ""} />
          </button>
          <button
            className="icon"
            aria-label="切换主题"
            onClick={() => setDark(!dark)}
          >
            {dark ? <Sun /> : <Moon />}
          </button>
          <button
            className="icon"
            aria-label="设置"
            disabled={saving}
            onClick={() => show("存储与设置")}
          >
            <Settings2 />
          </button>
        </header>
        {updates.show && !modal && (
          <div className="updateNotice" role="status">
            <span>发现新版本 v{updates.version}</span>
            <button
              type="button"
              className="primary"
              disabled={busy || saving || updates.checking}
              onPointerDown={(e) => e.preventDefault()}
              onClick={refreshApp}
            >
              刷新更新
            </button>
            <button type="button" onClick={updates.later}>
              稍后
            </button>
          </div>
        )}
        {current && db && (
          <Tabs
            key={current.id}
            items={tabs}
            active={table}
            disabled={saving || busy}
            select={(t) => choose(current, t)}
            close={(items, next) => choose(current, next, items)}
          />
        )}
        {error && !modal && <div className="error">{error}</div>}
        {current && db && !table ? (
          <div className="empty noTable">
            <h2>
              {closingTabs
                ? "正在保存标签页…"
                : db.tables.length
                  ? "没有打开的标签页"
                  : "已连接，暂无可显示的普通表"}
            </h2>
            <p>
              {db.tables.length
                ? "从数据库列表选择一张表重新打开。"
                : "可以新建数据表，或刷新查看最新表列表。"}
            </p>
            {db.alter && (
              <button
                className="primary"
                disabled={busy}
                onClick={() => show("新建数据表")}
              >
                <Plus />
                新建数据表
              </button>
            )}
            {!!db.tables.length && (
              <button
                className="outline"
                onClick={() => choose(current, db.tables[0])}
              >
                打开 {db.tables[0]}
              </button>
            )}
            <button
              className="outline"
              disabled={busy}
              onClick={() => open(current)}
            >
              <RefreshCw className={busy ? "spin" : ""} />
              刷新表列表
            </button>
          </div>
        ) : current && db ? (
          <Grid
            key={JSON.stringify([current.id, table, refresh])}
            {...{ table, db, saving, setSaving, toggleStar, toast }}
            id={current.id}
            initialEdit={newSheet}
            schema={changeSchema}
            starred={stars.includes(starKey!)}
          />
        ) : (
          <div className="empty">
            {busy ? (
              <LoaderCircle className="spin" />
            ) : (
              <button className="primary" onClick={() => show("连接数据库")}>
                <Plus />
                连接数据库
              </button>
            )}
          </div>
        )}
      </main>
      {notice && (
        <div role="status" className="toast">
          {notice}
        </div>
      )}
      {modal && (
        <Dialog title={modal} close={close}>
          {modal === "表格操作" && current && db && (
            <div className="stack">
              <b>
                {current.name} / {actionTable}
              </b>
              <button
                disabled={busy}
                onClick={() => {
                  choose(current, actionTable);
                  close();
                }}
              >
                打开表格
              </button>
              <button
                disabled={busy}
                onClick={() => {
                  const k = key(current.id, actionTable),
                    items = stars.includes(k)
                      ? stars.filter((n) => n !== k)
                      : [...stars, k];
                  setStars(items);
                  prefs
                    .put({ id: "stars", items })
                    .then(() => notifyConfig(current.id));
                  close();
                }}
              >
                {stars.includes(key(current.id, actionTable))
                  ? "取消收藏"
                  : "添加到收藏"}
              </button>
              <SyncTools sync={sync} table={actionTable} />
              <button
                disabled={busy}
                onClick={async () => {
                  const name = prompt(
                    "复制所有记录、字段及主键；不复制索引、默认值、外键和其他约束。新表名称：",
                    actionTable + " 副本",
                  )?.trim();
                  if (!name) return;
                  try {
                    setBusy(true);
                    await db.copyTable(actionTable, name);
                    choose(current, name);
                    setModal("");
                    toast("表格已复制");
                  } catch (e) {
                    setError(describe(e));
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                复制表格
              </button>
              <button
                disabled={busy}
                onClick={() => {
                  const name = prompt("新表名", actionTable)?.trim();
                  if (name && name !== actionTable)
                    changeSchema({
                      action: "rename",
                      table: actionTable,
                      name,
                    }).catch((e) => setError(describe(e)));
                }}
              >
                重命名
              </button>
              <button
                disabled={busy}
                onClick={() => {
                  choose(current, actionTable);
                  show("管理表结构");
                }}
              >
                高级设置
              </button>
              <button
                disabled={busy}
                className="danger"
                onClick={async () => {
                  if (
                    prompt(
                      `永久清空「${actionTable}」所有记录，可能影响关联表。输入表名确认：`,
                    ) !== actionTable
                  )
                    return;
                  try {
                    setBusy(true);
                    await db.clearTable(actionTable);
                    choose(current, actionTable);
                    setRefresh((n) => n + 1);
                    setModal("");
                    toast("已清空记录");
                  } catch (e) {
                    setError(describe(e));
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                清空记录
              </button>
              <button
                disabled={busy}
                className="danger"
                onClick={() => {
                  if (
                    prompt(
                      `永久删除「${actionTable}」及全部记录，可能影响关联表。输入表名确认：`,
                    ) === actionTable
                  )
                    changeSchema({ action: "drop", table: actionTable }).catch(
                      (e) => setError(describe(e)),
                    );
                }}
              >
                删除表格
              </button>
            </div>
          )}
          {current &&
            db &&
            (modal === "新建数据表" || modal === "管理表结构") &&
            (modal === "新建数据表" && !advanced ? (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const name =
                    String(new FormData(e.currentTarget).get("name")).trim() ||
                    suggested;
                  try {
                    await changeSchema({
                      action: "create",
                      table: name,
                      fields: [
                        {
                          ...field("_id"),
                          primary: true,
                          auto: true,
                          type: "INTEGER",
                        },
                        field("名称"),
                        field("备注"),
                      ],
                    });
                  } catch (e) {
                    setError(describe(e));
                  }
                }}
              >
                <label>
                  表名
                  <input
                    autoFocus
                    onFocus={(e) => e.target.select()}
                    name="name"
                    defaultValue={suggested}
                  />
                </label>
                <p>先从「名称」和「备注」两列开始，之后可在表头随时增改。</p>
                <button className="primary" disabled={busy}>
                  创建表
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setAdvanced(true);
                    setError("");
                  }}
                >
                  高级设置
                </button>
              </form>
            ) : (
              <Structure
                db={db}
                table={table}
                source={current.name}
                create={modal === "新建数据表"}
                busy={busy}
                apply={changeSchema}
              />
            ))}
          {(modal === "连接数据库" || modal === "解锁连接") && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                submit(new FormData(e.currentTarget));
              }}
              autoComplete="off"
            >
              {modal === "连接数据库" ? (
                <>
                  <div className="providers">
                    {(["Turso", "SQLite"] as const).map((k, i) => (
                      <button
                        type="button"
                        key={k}
                        className={kind === k ? "active" : ""}
                        onClick={() => setKind(k)}
                      >
                        {[<DatabaseZap />, <HardDrive />][i]}
                        {k}
                      </button>
                    ))}
                  </div>
                  <label>
                    连接名称
                    <input name="name" placeholder={kind} maxLength={60} />
                  </label>
                  {kind === "SQLite" ? (
                    <>
                      <div className="providers">
                        <button
                          type="button"
                          className={!blank ? "active" : ""}
                          onClick={() => setBlank(false)}
                        >
                          导入文件
                        </button>
                        <button
                          type="button"
                          className={blank ? "active" : ""}
                          onClick={() => setBlank(true)}
                        >
                          新建数据库
                        </button>
                      </div>
                      {blank ? (
                        <>
                          <label>
                            表名
                            <input name="table" defaultValue="未命名表格" />
                          </label>
                        </>
                      ) : (
                        <label>
                          <FileUp /> 导入已有数据库（本地副本，最多 50 MB）
                          <input
                            type="file"
                            name="file"
                            required
                            accept=".db,.sqlite,.sqlite3"
                          />
                        </label>
                      )}
                    </>
                  ) : (
                    <div key={kind} className="stack">
                      <label>
                        Database URL
                        <input
                          required
                          name="url"
                          placeholder="libsql://example.turso.io"
                        />
                      </label>
                      <label>
                        Auth Token
                        <input
                          name="token"
                          type="password"
                          required
                          autoComplete="new-password"
                        />
                      </label>
                    </div>
                  )}
                </>
              ) : (
                target && (
                  <label>
                    {target.name} ·{" "}
                    {target.vault ? "本地加密密码" : "Auth Token"}
                    <input
                      type="password"
                      autoFocus
                      required
                      name={target.vault ? "pass" : "token"}
                      autoComplete="new-password"
                    />
                  </label>
                )
              )}
              {(modal === "解锁连接" || kind === "Turso") && (
                <p>
                  连接成功后将加密保存
                  Token。本浏览器以后会自动连接，请仅在私人设备使用。
                </p>
              )}
              <p>
                <LockKeyhole />{" "}
                连接配置仅保存在本机浏览器，云端请求直达数据库服务商。
              </p>
              <button disabled={busy} className="primary">
                {busy ? "正在连接…" : "连接并打开"}
              </button>
            </form>
          )}
          {modal === "管理连接" && target && (
            <div className="stack">
              <b>
                {target.name} · {target.kind}
              </b>
              {target.id === current?.id && db ? (
                <SyncTools sync={sync} />
              ) : (
                <small>先打开此连接即可同步全部配置。</small>
              )}
              <p>
                {target.url || "浏览器中的 SQLite 数据库，移除前请先下载副本。"}
              </p>
              {target.kind === "SQLite" && (
                <button
                  disabled={busy}
                  className="outline"
                  onClick={async () => {
                    const f = await files.get(target.id);
                    if (f)
                      download(new Blob([f.bytes]), target.name + ".sqlite");
                  }}
                >
                  <Download />
                  下载数据库
                </button>
              )}
              {target.kind === "Turso" && (
                <button
                  disabled={busy}
                  className="outline"
                  onClick={() => {
                    pendingTable.current = undefined;
                    show("解锁连接", {
                      ...target,
                      vault: undefined,
                      saved: undefined,
                    });
                  }}
                >
                  更换 Token
                </button>
              )}
              {(target.vault || target.saved) && (
                <button
                  disabled={busy}
                  className="outline"
                  onClick={async () => {
                    await sources.update(target.id, {
                      vault: undefined,
                      saved: undefined,
                    });
                    if (current?.id === target.id) {
                      active.current?.close();
                      active.current = undefined;
                      setCurrent(undefined);
                      setDb(undefined);
                    }
                    setList(await available());
                    close();
                    toast("已移除保存的凭证，下次连接需重新输入");
                  }}
                >
                  忘记加密凭证
                </button>
              )}
              <button
                disabled={busy}
                className="danger"
                onClick={() => forget(target)}
              >
                <Trash2 />
                移除本地连接
              </button>
            </div>
          )}
          {modal === "存储与设置" && (
            <div className="stack">
              <div className="stat">
                <b>FreeDB v{version}</b>
                <button
                  className="outline"
                  disabled={updates.checking || busy || saving}
                  onClick={updates.check}
                >
                  <RefreshCw className={updates.checking ? "spin" : ""} />
                  {updates.checking ? "检查中…" : "检查更新"}
                </button>
              </div>
              {updates.version && (
                <button
                  className="primary"
                  disabled={busy || saving || updates.checking}
                  onClick={refreshApp}
                >
                  刷新更新至 v{updates.version}
                </button>
              )}
              {!updates.checking && updates.message && (
                <small role="status">{updates.message}</small>
              )}
              <div className="stat">
                <Monitor />
                本机浏览器 · 独立存储
              </div>
              <div className="stat">
                本地数据库<b>{bytes(storage.bytes)}</b>
              </div>
              <div className="stat">
                连接及工作区配置（估算）<b>{bytes(storage.config)}</b>
              </div>
              <div className="stat">
                云端查询结果<b>仅当前页内存</b>
              </div>
              <p>
                切换表格时自动释放上一页数据。清理会重新加载当前表，移除离线资源，保留连接、视图和本地数据库。重新联网打开可恢复离线资源。
              </p>
              <button className="outline" onClick={clearCache}>
                <Trash2 />
                清理缓存
              </button>
              {!!oldCount && (
                <button
                  className="outline"
                  onClick={async () => {
                    if (
                      !confirm(
                        "移除已停用数据源的本地连接、凭证和视图？云端数据不会改变。",
                      )
                    )
                      return;
                    for (const s of await obsolete()) await removeSource(s.id);
                    setOldCount(0);
                    setStorage(await usage());
                  }}
                >
                  清理已停用连接（{oldCount}）
                </button>
              )}
              <button className="outline" onClick={() => setDark(!dark)}>
                {dark ? <Sun /> : <Moon />}切换到{dark ? "浅色" : "深色"}外观
              </button>
            </div>
          )}
          {error && <div className="error">{error}</div>}
        </Dialog>
      )}
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
