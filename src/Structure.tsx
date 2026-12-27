import { useEffect, useState } from "react";
import { Plus, Trash2, KeyRound } from "lucide-react";
import { field, statement, types, type Field, type Change } from "./schema";
import type { Adapter, Col } from "./data";

const labels = {
  create: "创建表",
  rename: "重命名表",
  drop: "删除表",
  add: "添加字段",
  renameColumn: "重命名字段",
  dropColumn: "删除字段",
};
export default function Structure({
  source,
  db,
  table,
  create,
  busy,
  apply,
}: {
  source: string;
  db: Adapter;
  table: string;
  create: boolean;
  busy: boolean;
  apply: (change: Change) => Promise<void>;
}) {
  const [action, setAction] = useState<Change["action"]>(
    create ? "create" : "add",
  );
  const [fields, setFields] = useState<Field[]>(
    create
      ? [
          { ...field("id"), type: "INTEGER", primary: true, auto: true },
          field("名称"),
        ]
      : [field()],
  );
  const [name, setName] = useState(""),
    [cols, setCols] = useState<Col[]>([]),
    [column, setColumn] = useState(""),
    [confirmation, setConfirmation] = useState(""),
    [error, setError] = useState("");
  useEffect(() => {
    if (!create)
      db.columns(table)
        .then((c) => {
          setCols(c);
          setColumn(c.find((x) => !x.pk)?.name || c[0]?.name || "");
        })
        .catch((e) => setError(e.message));
  }, []);
  const trimmed = name.trim();
  const change: Change =
    action === "create"
      ? {
          action,
          table: trimmed,
          fields: fields.map((f) => ({ ...f, name: f.name.trim() })),
        }
      : action === "add"
        ? {
            action,
            table,
            field: { ...fields[0], name: fields[0].name.trim() },
          }
        : { action, table, column, name: trimmed };
  const danger = action === "drop" || action === "dropColumn";
  const confirmName = action === "drop" ? table : column;
  let sql = "",
    message = "";
  try {
    sql = statement(change);
  } catch (e) {
    message = (e as Error).message;
  }
  function update(i: number, patch: Partial<Field>) {
    setFields(
      fields.map((f, j) =>
        i === j
          ? { ...f, ...patch }
          : patch.primary
            ? { ...f, primary: false, auto: false }
            : f,
      ),
    );
  }
  return (
    <form
      className="structure"
      onSubmit={async (e) => {
        e.preventDefault();
        if (busy || !sql || (danger && confirmation !== confirmName)) return;
        setError("");
        try {
          await apply(change);
        } catch (e) {
          setError((e as Error).message);
        }
      }}
    >
      <b>
        {source}
        {!create && " / " + table}
      </b>
      <fieldset disabled={busy}>
        {!create && (
          <>
            <details>
              <summary>当前表结构 · {cols.length} 个字段</summary>
              {cols.map((c) => (
                <div className="stat" key={c.name}>
                  <span>
                    {c.pk && <KeyRound />} {c.name}
                  </span>
                  <code>{c.type}</code>
                </div>
              ))}
            </details>
            <label>
              操作
              <select
                aria-label="操作"
                value={action}
                onChange={(e) => {
                  setAction(e.target.value as Change["action"]);
                  setName("");
                  setConfirmation("");
                  setError("");
                }}
              >
                {(
                  [
                    "add",
                    "renameColumn",
                    "dropColumn",
                    "rename",
                    "drop",
                  ] as const
                ).map((k) => (
                  <option value={k} key={k}>
                    {labels[k]}
                  </option>
                ))}
              </select>
            </label>
          </>
        )}
        {(action === "renameColumn" || action === "dropColumn") && (
          <label>
            选择字段
            <select
              value={column}
              onChange={(e) => {
                setColumn(e.target.value);
                setConfirmation("");
              }}
            >
              {cols.map((c) => (
                <option key={c.name} disabled={c.pk && action === "dropColumn"}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
        )}
        {(create || action === "rename" || action === "renameColumn") && (
          <label>
            {create ? "表名" : action === "rename" ? "新表名" : "新字段名"}
            <input
              required
              autoFocus
              placeholder={create ? "例如：项目计划" : "请输入新名称"}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
        )}
        {(create || action === "add") &&
          fields.map((f, i) => (
            <div className="definition" key={i}>
              <div className="stat">
                <input
                  aria-label={`字段名 ${i + 1}`}
                  required
                  placeholder="字段名"
                  value={f.name}
                  onChange={(e) => update(i, { name: e.target.value })}
                />
                <select
                  aria-label={`字段类型 ${i + 1}`}
                  value={f.type}
                  onChange={(e) =>
                    update(i, {
                      type: e.target.value as Field["type"],
                      auto: e.target.value === "INTEGER" && f.auto,
                    })
                  }
                >
                  {types.map((t) => (
                    <option key={t}>{t}</option>
                  ))}
                </select>
                {create && (
                  <button
                    type="button"
                    aria-label={`移除字段 ${i + 1}`}
                    disabled={fields.length === 1}
                    onClick={() => setFields(fields.filter((_, j) => i !== j))}
                  >
                    <Trash2 />
                  </button>
                )}
              </div>
              <div className="flags">
                {create && (
                  <label>
                    <input
                      type="radio"
                      name="primary"
                      checked={f.primary}
                      onChange={() => update(i, { primary: true })}
                    />
                    主键
                  </label>
                )}
                {f.primary && f.type === "INTEGER" && (
                  <label>
                    <input
                      type="checkbox"
                      checked={f.auto}
                      onChange={(e) =>
                        update(i, { auto: e.target.checked, initial: "" })
                      }
                    />
                    自增
                  </label>
                )}
                <label>
                  <input
                    type="checkbox"
                    checked={f.required || f.primary}
                    disabled={f.primary}
                    onChange={(e) => update(i, { required: e.target.checked })}
                  />
                  非空
                </label>
                {!f.auto && (
                  <input
                    placeholder="默认值（可选）"
                    aria-label={`默认值 ${i + 1}`}
                    value={f.initial}
                    onChange={(e) => update(i, { initial: e.target.value })}
                  />
                )}
              </div>
            </div>
          ))}
        {create && (
          <button
            type="button"
            className="outline"
            onClick={() => setFields([...fields, field()])}
          >
            <Plus />
            添加字段
          </button>
        )}
        {sql ? <pre>{sql};</pre> : <small>{message}</small>}
        {danger ? (
          <label className="warning">
            此操作会永久删除
            {action === "drop"
              ? "整张表及其记录，可能影响关联表"
              : "该字段及其数据"}
            。请先备份并输入「{confirmName}」确认。
            <input
              required
              value={confirmation}
              aria-label="确认删除"
              onChange={(e) => setConfirmation(e.target.value)}
            />
          </label>
        ) : (
          <small>提交后将直接修改此数据库的表结构。</small>
        )}
        {error && (
          <div className="error" role="alert">
            {error}
          </div>
        )}
        <button
          className={danger ? "danger" : "primary"}
          disabled={
            !sql ||
            (danger && confirmation !== confirmName) ||
            (action === "dropColumn" &&
              cols.some((c) => c.name === column && c.pk))
          }
        >
          {busy ? "正在执行…" : labels[action]}
        </button>
      </fieldset>
    </form>
  );
}
