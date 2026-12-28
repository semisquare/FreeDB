import { useEffect, useRef, useState } from "react";
import { Upload, Download, RefreshCw, ArrowUp, ArrowDown } from "lucide-react";
import type { Adapter } from "./data";
import { prefs, notifyConfig } from "./store";
import {
  defaults,
  ordered,
  restoreBackup,
  synchronize,
  type Direction,
  type Options,
} from "./sync";
import type { Resolve } from "./viewConfig";

type Conflict = {
  label: string;
  both: boolean;
  pick: (choice: "local" | "remote" | "both" | "cancel") => void;
};
const message = (e: unknown) => (e instanceof Error ? e.message : "同步失败");
export function useSync(
  db: Adapter | undefined,
  id: string | undefined,
  blocked: boolean,
  applied: () => Promise<void>,
  toast: (s: string) => void,
) {
  const [options, setOptions] = useState<Options>(defaults);
  const [status, setStatus] = useState(""),
    [time, setTime] = useState<number>(),
    [backup, setBackup] = useState<number>();
  const [conflict, setConflict] = useState<Conflict>(),
    [running, setRunning] = useState(false);
  const [order, setOrder] = useState<string[]>([]);
  const lock = useRef(false),
    current = useRef(db),
    paused = useRef(blocked),
    ready = useRef(false);
  current.current = db;
  paused.current = blocked;
  const timer = useRef<number>();
  const latest = useRef<() => void>();
  const tables = ordered(db?.tables || [], order);
  async function refresh() {
    const [b, state, o] = await prefs.bulkGet([
      "backup/" + id,
      "sync/" + id,
      "order/" + id,
    ]);
    if (current.current !== db) return;
    setTime(state?.time);
    setBackup(b?.time);
    setOrder(o?.items || []);
  }
  function schedule(delay = 2400) {
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => latest.current?.(), delay);
  }
  useEffect(() => {
    ready.current = false;
    setOptions(defaults);
    setTime(undefined);
    setBackup(undefined);
    setOrder([]);
    setStatus("");
    if (!id || !db) return;
    let live = true;
    Promise.all([prefs.get("settings/" + id), refresh()])
      .then(([entry]) => {
        if (!live) return;
        const settings = { ...defaults, ...entry?.options };
        ready.current = true;
        setOptions(settings);
        if (settings.auto && settings.connect) schedule(700);
      })
      .catch((e) => setStatus(message(e)));
    return () => {
      live = false;
      clearTimeout(timer.current);
    };
  }, [db, id]);
  useEffect(() => {
    if (!options.auto || !id) return;
    const focus = () => {
      if (options.focus && document.visibilityState === "visible")
        schedule(700);
    };
    const dirty = (e: Event) => {
      if (options.edit && (e as CustomEvent).detail === id) schedule();
    };
    document.addEventListener("visibilitychange", focus);
    window.addEventListener("online", focus);
    window.addEventListener("freedb:config", dirty);
    return () => {
      document.removeEventListener("visibilitychange", focus);
      window.removeEventListener("online", focus);
      window.removeEventListener("freedb:config", dirty);
    };
  }, [options, id]);
  const editing = () => !!document.querySelector(".sheet[data-editing]");
  latest.current = () => {
    if (!options.auto || !ready.current) return;
    if (
      lock.current ||
      paused.current ||
      editing() ||
      document.querySelector("dialog[open]")
    ) {
      schedule();
      return;
    }
    void run("同步", undefined, true);
  };
  async function run(action: Direction | "恢复", table?: string, auto = false) {
    if (!db || !id || lock.current || !ready.current) return;
    if (editing()) {
      setStatus("请先提交或取消编辑");
      return;
    }
    const target = table
      ? `「${table}」的全部视图`
      : `当前数据库的配置（${tables.length} 张表）`;
    if (!auto) {
      const warning =
        action === "恢复"
          ? "用最近一次备份恢复本机配置？"
          : `确认${action}${target}？` +
            (action === "下载"
              ? "将替换本机对应设置。"
              : action === "上传"
                ? "将覆盖数据库中的对应设置。"
                : "将双向合并配置。") +
            "仅对可信数据库操作。配置可能包含筛选值、跨表公式和外部封面链接，不包含记录或连接凭证。";
      if (!confirm(warning)) return;
    }
    lock.current = true;
    setRunning(true);
    setStatus(`${action}中…`);
    const resolve: Resolve = (label, both) => {
      if (auto) throw Error(`配置冲突：${label}。请手动同步`);
      return new Promise((done, reject) =>
        setConflict({
          label,
          both,
          pick(choice) {
            setConflict(undefined);
            if (choice === "cancel") reject(Error("已取消同步"));
            else done(choice);
          },
        }),
      );
    };
    try {
      let result = "已恢复本机配置";
      if (action === "恢复") {
        await restoreBackup(id);
        await applied();
      } else {
        const summary = await synchronize(
          db,
          id,
          table,
          action,
          options,
          resolve,
          () =>
            current.current === db &&
            !editing() &&
            (!auto ||
              (!paused.current && !document.querySelector("dialog[open]"))),
        );
        if (current.current !== db) return;
        if (summary.updated) await applied();
        result = `${action}完成 · ${summary.processed} 张表，${summary.totalViews} 个视图${summary.workspace ? "，含工作区" : ""}${summary.protectedDefaults ? ` · 已跳过 ${summary.protectedDefaults} 项默认设置，请先同步` : ""}`;
      }
      setStatus(result);
      if (!auto) toast(result);
    } catch (e) {
      if (current.current === db) {
        setStatus(message(e));
        if (auto) toast("自动同步暂停：" + message(e));
      }
    } finally {
      lock.current = false;
      setRunning(false);
      setConflict(undefined);
      await refresh().catch((e) => setStatus(message(e)));
    }
  }
  async function toggle(k: keyof Options) {
    if (
      k === "auto" &&
      !options.auto &&
      !confirm(
        "允许自动双向同步？将写入当前数据库，其他数据库用户可读取共享设置。仅对可信数据库启用。",
      )
    )
      return;
    const next = { ...options, [k]: !options[k] };
    await prefs.put({ id: "settings/" + id, options: next });
    setOptions(next);
    if (!next.auto) clearTimeout(timer.current);
  }
  async function move(i: number, by: number) {
    const items = [...tables];
    items.splice(i + by, 0, ...items.splice(i, 1));
    await prefs.put({ id: "order/" + id, items });
    setOrder(items);
    notifyConfig(id!);
  }
  return {
    options,
    status,
    running,
    time,
    backup,
    conflict,
    tables,
    run,
    toggle,
    move,
  };
}
type Controller = ReturnType<typeof useSync>;
export function SyncTools({
  sync,
  table,
}: {
  sync: Controller;
  table?: string;
}) {
  const { running, options, time, status, backup, conflict, tables } = sync;
  const suffix = table ? "全部视图" : "全部配置";
  if (conflict)
    return (
      <div className="syncBox stack" role="alert">
        <b>配置冲突 · {conflict.label}</b>
        <small>双方都修改了这项设置，请选择要保留的版本。</small>
        <button onClick={() => conflict.pick("local")}>保留本机</button>
        <button onClick={() => conflict.pick("remote")}>使用远程</button>
        {conflict.both && (
          <button onClick={() => conflict.pick("both")}>保留两个</button>
        )}
        <button onClick={() => conflict.pick("cancel")}>取消同步</button>
      </div>
    );
  const checks = [
    ["auto", "自动双向同步"],
    ["connect", "连接时同步"],
    ["edit", "配置修改后同步"],
    ["focus", "返回页面或恢复联网时同步"],
    ["views", "视图与字段显示设置"],
    ["stars", "收藏夹"],
    ["order", "表格顺序"],
    ["tabs", "打开的表格标签"],
  ] as const;
  return (
    <div className="syncBox stack">
      <div className="syncButtons">
        {(["同步", "上传", "下载"] as const).map((action, i) => {
          const Icon = [RefreshCw, Upload, Download][i];
          return (
            <button
              key={action}
              className={i ? "outline" : "primary"}
              disabled={running}
              onClick={() => sync.run(action, table)}
            >
              <Icon />
              {action}
              {suffix}
            </button>
          );
        })}
      </div>
      <small role="status">
        {status || "仅配置 · 不含记录或连接凭证"}
        {time && ` · 最近操作 ${new Date(time).toLocaleString()}`}
      </small>
      {!table && (
        <details>
          <summary>
            同步设置 · 自动同步{options.auto ? "已开启" : "已关闭"}
          </summary>
          <fieldset className="stack" disabled={running}>
            <small>
              同步到当前数据库的 _freedb_views_v1。SQLite
              仅写入本地副本，跨设备需传递此副本。请只从可信来源载入。
            </small>
            {checks.map(([k, label], i) => (
              <div key={k}>
                {i === 4 && <p>数据库同步范围</p>}
                <label className="flag">
                  <input
                    type="checkbox"
                    checked={options[k]}
                    disabled={i > 0 && i < 4 && !options.auto}
                    onChange={() => sync.toggle(k)}
                  />
                  {label}
                </label>
              </div>
            ))}
            <details>
              <summary>调整表格顺序</summary>
              {tables.map((name, i) => (
                <div className="stat" key={name}>
                  <span>{name}</span>
                  <div className="spacer" />
                  <button
                    disabled={!i}
                    aria-label={`上移 ${name}`}
                    onClick={() => sync.move(i, -1)}
                  >
                    <ArrowUp />
                  </button>
                  <button
                    disabled={i === tables.length - 1}
                    aria-label={`下移 ${name}`}
                    onClick={() => sync.move(i, 1)}
                  >
                    <ArrowDown />
                  </button>
                </div>
              ))}
            </details>
            {backup && (
              <button onClick={() => sync.run("恢复")}>
                恢复同步前本机配置 · {new Date(backup).toLocaleString()}
              </button>
            )}
          </fieldset>
        </details>
      )}
    </div>
  );
}
