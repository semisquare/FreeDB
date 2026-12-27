export const sqlTypes = {
  文本类: ["TEXT"],
  数值类: ["INTEGER", "REAL", "NUMERIC"],
  时间类: ["DATE", "DATETIME"],
  逻辑类: ["BOOLEAN"],
  二进制: ["BLOB"],
} as const;
const types = Object.values(sqlTypes).flat();
export type Field = {
  name: string;
  type: (typeof types)[number];
  required: boolean;
  primary: boolean;
  auto: boolean;
  initial: string;
};
export const field = (name = ""): Field => ({
  name,
  type: "TEXT",
  required: false,
  primary: false,
  auto: false,
  initial: "",
});
export type Change =
  | { action: "create"; table: string; fields: Field[] }
  | { action: "rename"; table: string; name: string }
  | { action: "drop"; table: string }
  | { action: "add"; table: string; field: Field }
  | { action: "renameColumn"; table: string; column: string; name: string }
  | { action: "dropColumn"; table: string; column: string };

function identifier(name: string) {
  if (!name.trim() || name.includes("\0"))
    throw Error("名称不能为空或包含空字符");
  return '"' + name.replaceAll('"', '""') + '"';
}
function column(f: Field) {
  if (!types.includes(f.type)) throw Error("不支持的字段类型");
  if (f.auto && (!f.primary || f.type !== "INTEGER"))
    throw Error("只有 INTEGER 主键可以自增");
  if (f.initial.includes("\0")) throw Error("默认值不能包含空字符");
  if (f.auto && f.initial) throw Error("自增主键无需默认值");
  let sql = identifier(f.name) + " " + f.type;
  if (f.primary) sql += " PRIMARY KEY";
  if (f.auto) sql += " AUTOINCREMENT";
  if (f.required || f.primary) sql += " NOT NULL";
  if (f.initial) sql += " DEFAULT '" + f.initial.replaceAll("'", "''") + "'";
  return sql;
}
export function statement(change: Change) {
  const t = identifier(change.table);
  if (change.action === "create" || change.action === "rename") {
    if (
      /^sqlite_/i.test(change.action === "create" ? change.table : change.name)
    )
      throw Error("sqlite_ 为系统保留前缀");
  }
  switch (change.action) {
    case "create": {
      const fields = change.fields;
      if (fields.filter((f) => f.primary).length !== 1)
        throw Error("请选择一个主键，以便编辑记录");
      if (
        new Set(fields.map((f) => f.name.toLowerCase())).size !== fields.length
      )
        throw Error("字段名不能重复");
      return `CREATE TABLE ${t} (\n  ${fields.map(column).join(",\n  ")}\n)`;
    }
    case "drop":
      return `DROP TABLE ${t}`;
    case "rename":
      return `ALTER TABLE ${t} RENAME TO ${identifier(change.name)}`;
    case "add":
      if (change.field.primary) throw Error("无法为已有表追加主键");
      if (change.field.required && !change.field.initial)
        throw Error("新增必填字段请填写默认值");
      return `ALTER TABLE ${t} ADD COLUMN ${column(change.field)}`;
    case "renameColumn":
      return `ALTER TABLE ${t} RENAME COLUMN ${identifier(change.column)} TO ${identifier(change.name)}`;
    case "dropColumn":
      return `ALTER TABLE ${t} DROP COLUMN ${identifier(change.column)}`;
  }
}
