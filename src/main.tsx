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
  ShieldCheck,
  Trash2,
  Ellipsis,
  Cloud,
  DatabaseZap,
  FileUp,
  Check,
  Monitor,
  ChevronDown,
  Info,
  Download,
  LoaderCircle,
} from "lucide-react";
import { connect, endpoint, type Adapter } from "./data";
import {
  files,
  adjustView,
  initialize,
  key,
  prefs,
  removeSource,
  seal,
  sources,
  tokens,
  unlock,
  usage,
  type Source,
} from "./store";
import Grid from "./Grid";
import Tabs from "./Tabs";
import Structure from "./Structure";
import type { Change } from "./schema";
import "./style.css";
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
  const [list, setList] = useState<Source[]>([]),
    [current, setCurrent] = useState<Source>(),
    [db, setDb] = useState<Adapter>(),
    [table, setTable] = useState(""),
    [modal, setModal] = useState(""),
    [target, setTarget] = useState<Source>(),
    [kind, setKind] = useState<Source["kind"]>("Turso"),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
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
    [tabs, setTabs] = useState<string[]>([]);
  const toast = (message: string) => {
    setNotice(message);
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setNotice(""), 3200);
  };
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
    if (name === "存储与设置") usage().then(setStorage);
  };
  const close = () => {
    if (!busy) {
      setModal("");
      setError("");
    }
  };
  function choose(s: Source, t: string, opened = tabs) {
    if (t && !active.current?.tables.includes(t)) {
      toast("找不到此表，请刷新表列表");
      return;
    }
    setTable(t);
    setFold(false);
    setSide(false);
    setError("");
    const items = t && !opened.includes(t) ? [...opened, t] : opened;
    setTabs(items);
    prefs
      .put({
        id: "tabs/" + s.id,
        items,
        active: t,
        closed: !t && !!active.current?.tables.length,
      })
      .catch(() => toast("无法保存标签页"));
    prefs
      .put({ id: "last", idSource: s.id, table: t })
      .catch(() => toast("工作区保存失败"));
  }
  async function open(
    s: Source,
    t?: string,
    fresh = false,
    file?: Uint8Array,
    create?: { name: string; fields: string[] },
  ) {
    if (saving || busy) return;
    if (s.kind !== "SQLite" && !tokens.has(s.id)) {
      pendingTable.current = t;
      show("解锁连接", s);
      return;
    }
    setBusy(true);
    setError("");
    try {
      const a = await connect(s, file, create);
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
        setList(await sources.toArray());
      }
      active.current?.close();
      active.current = a;
      setCurrent(s);
      setDb(a);
      choose(s, next, opened);
      setRefresh((r) => r + 1);
      setModal("");
    } catch (e) {
      if (fresh) {
        tokens.delete(s.id);
        await files.delete(s.id);
      }
      if (modal === "解锁连接") tokens.delete(s.id);
      setError(describe(e));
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
        tokens.set(
          target.id,
          target.vault ? await unlock(target, val("pass")) : val("token"),
        );
        const last = await prefs.get("last");
        await open(
          target,
          pendingTable.current ||
            (last?.idSource === target.id ? last.table : undefined),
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
          const fields = val("fields")
            .split(/[,，]/)
            .map((x) => x.trim())
            .filter(Boolean);
          if (!fields.length || fields.length > 50 || !val("table"))
            throw Error("请提供表名及 1 到 50 个字段");
          await open(s, undefined, true, undefined, {
            name: val("table"),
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
        if (val("tables"))
          s.tables = val("tables")
            .split(/[,，]/)
            .map((t) => t.trim());
        if (val("pass")) {
          if (val("pass").length < 8) throw Error("本地密码至少 8 位");
          s.vault = await seal(val("token"), val("pass"));
        }
        tokens.set(s.id, val("token"));
        await open(s, undefined, true);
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
    prefs.put({ id: "stars", items });
  }
  async function clearCache() {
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
    tokens.delete(s.id);
    const items = stars.filter((k) => !k.startsWith(s.id + ":"));
    setStars(items);
    await prefs.put({ id: "stars", items });
    const l = await sources.toArray();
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
  async function changeSchema(change: Change) {
    if (!current || !db?.alter || saving || busy) return;
    setBusy(true);
    try {
      await db.alter(change);
      const id = current.id;
      let next = table,
        items = tabs;
      if (change.action === "create") next = change.table;
      if (change.action === "drop" || change.action === "rename") {
        const replacement = change.action === "drop" ? "" : change.name;
        items = tabs
          .map((n) => (n === table ? replacement : n))
          .filter(Boolean);
        next = replacement || items[tabs.indexOf(table)] || items.at(-1) || "";
        const changed = stars
          .map((k) =>
            k === key(id, table)
              ? replacement
                ? key(id, replacement)
                : ""
              : k,
          )
          .filter(Boolean);
        setStars(changed);
        prefs
          .put({ id: "stars", items: changed })
          .catch(() => toast("收藏更新失败"));
        await adjustView(id, table, replacement).catch(() =>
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
      choose(current, next, items);
      setRefresh((n) => n + 1);
      setModal("");
      toast("数据库结构已更新");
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
  const label = kind === "Turso" ? "Database URL" : "Project URL";
  const tokenLabel = (k: string) =>
    k === "Turso" ? "Auth Token" : "Publishable Key / anon key";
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
                  {s.kind === "Supabase" && (
                    <p className="hint">Data API 不支持表结构变更</p>
                  )}
                  {db?.tables.map((t) => (
                    <button
                      key={t}
                      disabled={busy || saving}
                      onClick={() => choose(s, t)}
                      className={t === table ? "active" : ""}
                    >
                      <Table2 />
                      {t}
                    </button>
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
          <button onClick={() => show("关于 FreeDB")}>
            <ShieldCheck />
            本地优先 <span className="tiny">v0.1.0</span>
          </button>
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
              {db.tables.length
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
          {current &&
            db &&
            (modal === "新建数据表" || modal === "管理表结构") && (
              <Structure
                db={db}
                table={table}
                source={current.name}
                create={modal === "新建数据表"}
                busy={busy}
                apply={changeSchema}
              />
            )}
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
                    {(["Turso", "Supabase", "SQLite"] as const).map((k, i) => (
                      <button
                        type="button"
                        key={k}
                        className={kind === k ? "active" : ""}
                        onClick={() => setKind(k)}
                      >
                        {[<DatabaseZap />, <Cloud />, <HardDrive />][i]}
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
                            <input required name="table" defaultValue="任务" />
                          </label>
                          <label>
                            文本字段（自动添加自增 id）
                            <input
                              required
                              name="fields"
                              defaultValue="任务名称,任务状态,截止日期"
                            />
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
                        {label}
                        <input
                          required
                          name="url"
                          placeholder={
                            kind === "Turso"
                              ? "libsql://example.turso.io"
                              : "https://example.supabase.co"
                          }
                        />
                      </label>
                      {kind === "Supabase" && (
                        <label>
                          表名（可选）
                          <input
                            name="tables"
                            placeholder="自动发现或用逗号分隔，仅支持公开授权表"
                          />
                        </label>
                      )}
                      <label>
                        {tokenLabel(kind)}
                        <input
                          name="token"
                          type="password"
                          required
                          autoComplete="new-password"
                        />
                      </label>
                      <label>
                        本地加密密码（可选）
                        <input
                          name="pass"
                          type="password"
                          autoComplete="new-password"
                          minLength={8}
                          placeholder="留空则仅在当前页面保留凭证"
                        />
                      </label>
                    </div>
                  )}
                </>
              ) : (
                target && (
                  <label>
                    {target.name} ·{" "}
                    {target.vault ? "本地加密密码" : tokenLabel(target.kind)}
                    <input
                      type="password"
                      autoFocus
                      required
                      name={target.vault ? "pass" : "token"}
                    />
                  </label>
                )
              )}
              <p>
                <LockKeyhole />{" "}
                连接配置仅保存在本机浏览器，云端请求直达数据库服务商。
              </p>
              <button disabled={busy} className="primary">
                {busy ? "正在连接…" : "连接并打开"}
              </button>
              {modal === "连接数据库" && !list.some((s) => s.id === "demo") && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    open(
                      { id: "demo", name: "电商示例库", kind: "SQLite" },
                      undefined,
                      true,
                    )
                  }
                >
                  创建本地示例库
                </button>
              )}
            </form>
          )}
          {modal === "管理连接" && target && (
            <div className="stack">
              <b>
                {target.name} · {target.kind}
              </b>
              <p>
                {target.url || "浏览器中的 SQLite 数据库，移除前请先下载副本。"}
              </p>
              {target.kind === "SQLite" && (
                <button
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
              {target.vault && (
                <button
                  className="outline"
                  onClick={async () => {
                    await sources.update(target.id, { vault: undefined });
                    setList(await sources.toArray());
                    close();
                    toast("已移除保存的凭证，刷新后需重新输入");
                  }}
                >
                  忘记加密凭证
                </button>
              )}
              <button className="danger" onClick={() => forget(target)}>
                <Trash2 />
                移除本地连接
              </button>
            </div>
          )}
          {modal === "存储与设置" && (
            <div className="stack">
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
              <button className="outline" onClick={() => setDark(!dark)}>
                {dark ? <Sun /> : <Moon />}切换到{dark ? "浅色" : "深色"}外观
              </button>
            </div>
          )}
          {modal === "关于 FreeDB" && (
            <>
              <p>
                <Info /> FreeDB 0.1 · 静态数据库工作区
              </p>
              <p>
                每个浏览器独立保存连接和视图。清除浏览器站点数据将删除本地数据库。请定期下载重要数据库。
              </p>
              <p>预览模式用于防止误操作。严格只读请使用数据库的只读凭证。</p>
            </>
          )}
          {error && <div className="error">{error}</div>}
        </Dialog>
      )}
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
if (import.meta.env.PROD && "serviceWorker" in navigator)
  navigator.serviceWorker.register("./sw.js");
