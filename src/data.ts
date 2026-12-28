import wasm from "sql.js/dist/sql-wasm.wasm?url";
import { files, type Source, type View, type Panel } from "./store";
import { statement, type Change } from "./schema";
import { quote, where, aggregate, statistic } from "./query";
import { relation } from "./formula";
import { rangeRule } from "./period";
export type Row = Record<string, any>;
export type Col = {
  name: string;
  type: string;
  pk: boolean;
  virtual?: boolean;
  notNull?: boolean;
  required?: boolean;
  initial?: string;
};
export type Mutation = { before: Row | null; changes: Row | null };
type Query = { sql: string; args: any[] };
export type Adapter = {
  configs: (table?: string) => Promise<Map<string, string>>;
  publish: (
    changes: Map<string, string>,
    before: Map<string, string>,
  ) => Promise<void>;
  copyTable: (table: string, to: string) => Promise<void>;
  clearTable: (table: string) => Promise<void>;
  tables: string[];
  alter?: (change: Change) => Promise<void>;
  columns: (t: string) => Promise<Col[]>;
  read: (
    t: string,
    c: Col[],
    v: View,
    page: number,
    search: string,
  ) => Promise<{ rows: Row[]; count: number }>;
  totals: (
    t: string,
    c: Col[],
    v: View,
    search: string,
    subset?: Row[],
  ) => Promise<Row>;
  summarize: (
    t: string,
    c: Col[],
    v: View,
    search: string,
    p: Panel,
    subset?: Row[],
    compare?: string,
  ) => Promise<Row[]>;
  save: (t: string, c: Col[], batch: Mutation[]) => Promise<void>;
  close: () => void;
};
const conflict = "记录已变化或没有操作权限，请刷新后重试";
export function endpoint(kind: string, url: string) {
  const u = new URL(url.trim().replace(/^libsql:/, "https:"));
  if (
    kind !== "Turso" ||
    u.protocol !== "https:" ||
    u.username ||
    u.password ||
    u.port ||
    u.pathname !== "/" ||
    u.search ||
    u.hash ||
    !/^[\w-]+(?:\.[\w-]+)*\.turso\.io$/.test(u.hostname)
  )
    throw Error("请输入 Turso 提供的数据库地址");
  return u.origin;
}
function mutation(
  table: string,
  cols: Col[],
  { before, changes }: Mutation,
): Query {
  const names = Object.keys(changes || {}),
    args = Object.values(changes || {});
  if (names.some((n) => !cols.some((c) => c.name === n && (!before || !c.pk))))
    throw Error("不能修改主键或未知字段");
  const t = quote(table);
  if (!before) {
    if (!names.length) throw Error("请输入内容");
    return {
      sql: `INSERT INTO ${t} (${names.map(quote)}) VALUES (${names.map(() => "?")})`,
      args,
    };
  }
  const pk = cols.filter((x) => x.pk).map((x) => x.name);
  if (
    !pk.length ||
    pk.some(
      (n) =>
        before[n] == null ||
        (typeof before[n] === "number" && !Number.isSafeInteger(before[n])),
    )
  )
    throw Error("无可靠主键");
  const match = [
    ...new Set([...pk, ...(changes ? names : cols.map((c) => c.name))]),
  ]
    .map((n) => {
      args.push(before[n]);
      return quote(n) + " IS ?";
    })
    .join(" AND ");
  const cmd = changes
    ? `UPDATE ${t} SET ${names.map((n) => quote(n) + "=?")}`
    : `DELETE FROM ${t}`;
  return { sql: cmd + " WHERE " + match, args };
}
export async function connect(
  s: Source,
  bytes?: Uint8Array,
  create?: { name: string; fields: string[] },
  authToken?: string,
): Promise<Adapter> {
  let run: (sql: string, args?: any[]) => Promise<Row[]>,
    write: (queries: Query[], ddl?: boolean) => Promise<void>,
    close: () => void;
  if (s.kind === "Turso") {
    if (!authToken) throw Error("请先解锁连接");
    const { createClient } = await import("@libsql/client/web");
    const client = createClient({
      url: endpoint(s.kind, s.url!),
      authToken,
      intMode: "number",
    });
    run = async (sql, args = []) =>
      (await client.execute({ sql, args })).rows as Row[];
    write = async (queries, ddl) => {
      if (ddl) {
        if (queries.length === 1) await client.execute(queries[0]);
        else await client.batch(queries, "write");
        return;
      }
      const tx = await client.transaction("write");
      try {
        const results = await tx.batch(queries);
        if (results.some((r) => r.rowsAffected !== 1)) throw Error(conflict);
        await tx.commit();
      } finally {
        tx.close();
      }
    };
    close = () => client.close();
  } else {
    const { default: init } = await import("sql.js");
    const SQL = await init({ locateFile: () => wasm });
    const file = await files.get(s.id);
    if (!file && !bytes && !create) throw Error("没有找到本地数据库");
    let db = new SQL.Database(file?.bytes || bytes),
      rev = file?.rev || 0;
    if (!file && !bytes && create) {
      db.run(
        `CREATE TABLE ${quote(create.name)} ("_id" INTEGER PRIMARY KEY AUTOINCREMENT,${create.fields.map((f) => quote(f) + " TEXT")})`,
      );
    }
    const persist = async (target = db) => {
      const snapshot = target.export();
      await files.db.transaction("rw", files, async () => {
        const prev = await files.get(s.id);
        if ((prev?.rev || 0) !== rev)
          throw Error("其他窗口已更新此文件，请重新打开连接");
        await files.put({ id: s.id, bytes: snapshot, rev: rev + 1 });
      });
      rev++;
    };
    const configure = () =>
      db.run("PRAGMA trusted_schema=OFF; PRAGMA foreign_keys=ON;");
    configure();
    write = async (queries, ddl) => {
      const copy = new SQL.Database(db.export());
      configure();
      try {
        copy.run("PRAGMA trusted_schema=OFF; PRAGMA foreign_keys=ON; BEGIN;");
        for (const { sql, args } of queries) {
          copy.run(sql, args);
          if (!ddl && copy.getRowsModified() !== 1) throw Error(conflict);
        }
        copy.run("COMMIT");
        await persist(copy);
        db.close();
        db = copy;
        configure();
      } finally {
        if (copy !== db) copy.close();
      }
    };
    run = async (sql, args = []) => {
      const stmt = db.prepare(sql);
      try {
        stmt.bind(args);
        const rows: Row[] = [];
        while (stmt.step()) {
          const row = (
            stmt as unknown as {
              getAsObject(p: null, opts: { useBigInt: true }): Row;
            }
          ).getAsObject(null, { useBigInt: true });
          for (const [n, x] of Object.entries(row))
            if (typeof x === "bigint") {
              if (!Number.isSafeInteger(Number(x)))
                throw Error(`字段 ${n} 超出安全整数范围`);
              row[n] = Number(x);
            }
          rows.push(row);
        }
        return rows;
      } finally {
        stmt.free();
      }
    };
    if (!file) {
      await run("SELECT name FROM sqlite_schema");
      await persist();
      configure();
    }
    close = () => db.close();
  }
  const tables = (
    await run(
      "SELECT name FROM sqlite_schema WHERE type='table' AND name NOT GLOB 'sqlite_*' AND sql NOT LIKE 'CREATE VIRTUAL TABLE%'",
    )
  )
    .map((r) => String(r.name))
    .filter((n) => n !== "_freedb_views_v1");
  const columns = async (t: string): Promise<Col[]> => {
    const fields = await run(`PRAGMA table_info(${quote(t)})`);
    const single = fields.filter((r) => r.pk).length === 1;
    return fields.map((r) => {
      const auto = single && r.pk && r.type?.toUpperCase() === "INTEGER";
      const def = String(r.dflt_value ?? "NULL").trim();
      return {
        name: r.name,
        type: r.type || "TEXT",
        pk: !!r.pk,
        notNull: !!(r.notnull || r.pk),
        required: !!(r.notnull || r.pk) && !auto && /^(\(*null\)*)$/i.test(def),
        initial: /^'(?:[^']|'')*'$/.test(def)
          ? def.slice(1, -1).replaceAll("''", "'")
          : /^[+-]?\d+(\.\d+)?$/.test(def)
            ? def
            : undefined,
      };
    });
  };
  return {
    tables,
    async configs(table) {
      const found = await run(
        `SELECT 1 FROM sqlite_schema WHERE type='table' AND name='_freedb_views_v1'`,
      );
      if (!found.length) return new Map();
      const rows = await run(
        `SELECT table_name,config FROM "_freedb_views_v1"` +
          (table ? " WHERE table_name=?" : ""),
        table ? [table] : [],
      );
      return new Map(rows.map((row) => [row.table_name, row.config]));
    },
    async publish(changes, before) {
      if (!changes.size) return;
      if (!before.size)
        await write(
          [
            {
              sql: `CREATE TABLE IF NOT EXISTS "_freedb_views_v1" (table_name TEXT PRIMARY KEY, config TEXT NOT NULL)`,
              args: [],
            },
          ],
          true,
        );
      // The data writer rolls back the entire batch if any comparison fails.
      await write(
        Array.from(changes, ([name, config]) =>
          before.has(name)
            ? {
                sql: `UPDATE "_freedb_views_v1" SET config=? WHERE table_name=? AND config=?`,
                args: [config, name, before.get(name)],
              }
            : {
                sql: `INSERT OR IGNORE INTO "_freedb_views_v1" (table_name,config) VALUES (?,?)`,
                args: [name, config],
              },
        ),
      );
    },
    close,
    columns,
    async clearTable(t) {
      if (!tables.includes(t)) throw Error("表已变更");
      await write([{ sql: `DELETE FROM ${quote(t)}`, args: [] }], true);
    },
    async copyTable(t, to) {
      if (
        !tables.includes(t) ||
        !to.trim() ||
        to.includes("\0") ||
        /^sqlite_/i.test(to)
      )
        throw Error("请检查表名");
      const cols = await columns(t);
      const defs = cols.map(
        (c) =>
          quote(c.name) +
          " " +
          (/INT/i.test(c.type)
            ? "INTEGER"
            : /TEXT|CHAR|CLOB/i.test(c.type)
              ? "TEXT"
              : /REAL|FLOA|DOUB/i.test(c.type)
                ? "REAL"
                : /BLOB/i.test(c.type)
                  ? "BLOB"
                  : "NUMERIC"),
      );
      const pk = cols.filter((c) => c.pk).map((c) => quote(c.name));
      if (pk.length) defs.push(`PRIMARY KEY (${pk.join()})`);
      const names = cols.map((c) => quote(c.name)).join();
      await write(
        [
          { sql: `CREATE TABLE ${quote(to)} (${defs.join()})`, args: [] },
          {
            sql: `INSERT INTO ${quote(to)} (${names}) SELECT ${names} FROM ${quote(t)}`,
            args: [],
          },
        ],
        true,
      );
      tables.push(to);
    },
    async alter(change) {
      if (change.action !== "create" && !tables.includes(change.table))
        throw Error("表已变更，请刷新");
      await write([{ sql: statement(change), args: [] }], true);
      if (change.action === "create") tables.push(change.table);
      if (change.action === "drop")
        tables.splice(tables.indexOf(change.table), 1);
      if (change.action === "rename")
        tables[tables.indexOf(change.table)] = change.name;
    },
    async read(t, c, v, page, search) {
      const size = v.size || 20,
        { sql, args } = where(c, search, v.rules, rangeRule(v));
      const from = ` FROM ${relation(t, c, v)}` + sql;
      const terms = (v.sorts || [])
        .filter((s) => c.some((x) => x.name === s.field))
        .map((s) => `${quote(s.field)} ${s.desc ? "DESC" : "ASC"}`);
      if (terms.length)
        for (const x of c)
          if (x.pk && !v.sorts?.some((s) => s.field === x.name))
            terms.push(quote(x.name));
      const order = terms.length ? " ORDER BY " + terms.join(", ") : "";
      const count = Number(
        (await run("SELECT count(*) AS n" + from, args))[0].n,
      );
      const rows = await run(`SELECT *${from}${order} LIMIT ? OFFSET ?`, [
        ...args,
        size,
        page * size,
      ]);
      return { count, rows };
    },
    async totals(t, c, v, search, subset) {
      const specs = Object.entries(v.totals || {}).filter(
        ([n, op]) =>
          op && c.some((x) => x.name === n) && !v.hidden?.includes(n),
      );
      if (!specs.length) return {};
      const full = v.totalScope === "全表";
      const { sql, args } = full
        ? { sql: "", args: [] }
        : where(c, search, v.rules, rangeRule(v));
      const base = v.computed?.length ? relation(t, c, v) : `main.${quote(t)}`;
      let source = `SELECT * FROM ${base}${sql}`;
      if (subset) {
        // Use the exact page snapshot, including rows without a primary key.
        const fields = specs.map(([n]) => n);
        args.length = 0;
        source = `SELECT ${fields.map((n) => `NULL AS ${quote(n)}`)} WHERE 0`;
        if (subset.length) {
          const values = subset.map((row) =>
            fields.map((n) =>
              row[n] instanceof Uint8Array ? "[BLOB]" : row[n],
            ),
          );
          args.push(JSON.stringify(values));
          source = `SELECT ${fields.map((n, i) => `json_extract(value,'$[${i}]') AS ${quote(n)}`)} FROM json_each(?)`;
        }
      }
      const expressions = specs.map(
        ([n, op], i) => `${statistic(op, n)} AS s${i}`,
      );
      const [summary] = await run(
        `WITH __matched AS (${source}) SELECT count(*) AS n,${expressions} FROM __matched`,
        args,
      );
      return Object.fromEntries(specs.map(([n], i) => [n, summary["s" + i]]));
    },
    async summarize(t, c, v, search, p, subset, compare) {
      const q = aggregate(t, c, v, search, p, subset, compare);
      return run(q.sql, q.args);
    },
    async save(t, c, batch) {
      if (batch.length)
        await write(
          batch.map((m) =>
            mutation(
              t,
              c.filter((x) => !x.virtual),
              m,
            ),
          ),
        );
    },
  };
}
