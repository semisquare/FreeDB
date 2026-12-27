import wasm from "sql.js/dist/sql-wasm.wasm?url";
import { files, tokens, type Source, type View } from "./store";
import { seed } from "./sample";
import { statement, type Change } from "./schema";
export type Row = Record<string, any>;
export type Col = { name: string; type: string; pk: boolean };
export type Adapter = {
  alter?: (change: Change) => Promise<void>;
  tables: string[];
  columns: (table: string) => Promise<Col[]>;
  read: (
    table: string,
    c: Col[],
    v: View,
    page: number,
    search: string,
  ) => Promise<{ rows: Row[]; count: number }>;
  save: (
    table: string,
    c: Col[],
    before: Row | null,
    changes: Row | null,
  ) => Promise<void>;
  close: () => void;
};
const quote = (id: string) => `"${id.replaceAll('"', '""')}"`;
const conflict = "记录已变化或没有操作权限，请刷新后重试";
const ident = /^[\p{L}_][\p{L}_\d]*$/u;
export function endpoint(kind: string, url: string) {
  const u = new URL(url.trim().replace(/^libsql:/, "https:"));
  if (
    u.protocol !== "https:" ||
    u.username ||
    u.password ||
    u.port ||
    u.pathname !== "/" ||
    u.search ||
    u.hash ||
    !(
      kind === "Turso"
        ? /^[\w-]+(?:\.[\w-]+)*\.turso\.io$/
        : /^[a-z0-9-]+\.supabase\.co$/
    ).test(u.hostname)
  )
    throw Error("请输入服务商提供的项目根地址");
  return u.origin;
}
export async function connect(
  s: Source,
  bytes?: Uint8Array,
  create?: { name: string; fields: string[] },
): Promise<Adapter> {
  const token = tokens.get(s.id);
  if (s.kind !== "SQLite" && !token) throw Error("请先解锁连接");
  if (s.kind === "Supabase") {
    const { createClient } = await import("@supabase/supabase-js");
    const url = endpoint(s.kind, s.url!);
    if (
      !/^sb_publishable_/.test(token!) &&
      (!token!.startsWith("ey") ||
        JSON.parse(
          atob(token!.split(".")[1].replaceAll("-", "+").replaceAll("_", "/")),
        ).role !== "anon")
    )
      throw Error("仅支持 Publishable Key 或 anon key");
    const api = createClient(url, token!, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    });
    const res = await fetch(url + "/rest/v1/", {
      headers: { apikey: token!, Accept: "application/openapi+json" },
      redirect: "error",
    });
    const defs = res.ok ? (await res.json()).definitions || {} : {};
    const tables = (s.tables?.length ? s.tables : Object.keys(defs)).filter(
      (x: string) => ident.test(x),
    );
    if (!tables.length)
      throw Error("未发现开放的表，请手动填写表名并检查 Data API 权限");
    return {
      tables,
      close() {},
      async columns(t) {
        const props = defs[t]?.properties;
        const { error, data } = await api.from(t).select("*").limit(1);
        if (error) throw Error(error.message);
        return Object.keys(props || data?.[0] || {}).map((name) => ({
          name,
          type: props?.[name]?.format || typeof data?.[0]?.[name],
          pk: /<pk\/>/.test(props?.[name]?.description || ""),
        }));
      },
      async read(t, c, v, page, search) {
        const size = v.size || 20;
        let q = api.from(t).select("*", { count: "exact" });
        if (v.filter && v.value && ident.test(v.filter))
          q = q.eq(v.filter, v.value);
        if (search) {
          const text = c.filter(
            (x) => /text|char|string/.test(x.type) && ident.test(x.name),
          );
          if (!text.length) throw Error("当前表没有可搜索的文本列");
          q = q.or(
            text
              .map(
                (x) =>
                  `${x.name}.ilike."%${search.replace(/["\\]/g, "\\$&")}%"`,
              )
              .join(","),
          );
        }
        const order = v.sort || c.find((x) => x.pk)?.name;
        if (order && ident.test(order))
          q = q.order(order, { ascending: !v.desc });
        const { data, count, error } = await q.range(
          page * size,
          (page + 1) * size - 1,
        );
        if (error) throw Error(error.message);
        return { rows: data || [], count: count || 0 };
      },
      async save(t, c, b, a) {
        if (!b) {
          const { error } = await api.from(t).insert(a!);
          if (error) throw Error(error.message);
          return;
        }
        const keys = c.filter((x) => x.pk);
        if (
          !keys.length ||
          keys.some(
            (x) =>
              !ident.test(x.name) ||
              b[x.name] == null ||
              (typeof b[x.name] === "number" &&
                !Number.isSafeInteger(b[x.name])),
          )
        )
          throw Error("缺少可验证主键");
        let query = a ? api.from(t).update(a) : api.from(t).delete();
        for (const k of new Set([
          ...keys.map((x) => x.name),
          ...Object.keys(a || {}),
        ])) {
          if (!ident.test(k)) throw Error("不支持此字段名");
          query = b[k] == null ? query.is(k, null) : query.eq(k, b[k]);
        }
        const { error, data } = await query.select();
        if (error) throw Error(error.message);
        if (data?.length !== 1) throw Error(conflict);
      },
    };
  }
  let run: (
      sql: string,
      args?: any[],
      write?: boolean | "schema",
    ) => Promise<Row[]>,
    close: () => void;
  if (s.kind === "Turso") {
    const { createClient } = await import("@libsql/client/web");
    const client = createClient({
      url: endpoint(s.kind, s.url!),
      authToken: token,
      intMode: "number",
    });
    run = async (sql, args = [], write) => {
      const result = await client.execute({ sql, args });
      if (write === true && result.rowsAffected !== 1) throw Error(conflict);
      return result.rows as Row[];
    };
    close = () => client.close();
  } else {
    const { default: init } = await import("sql.js");
    const SQL = await init({ locateFile: () => wasm });
    const file = await files.get(s.id);
    if (!file && !bytes && !create && s.id !== "demo")
      throw Error("没有找到本地数据库");
    let db = new SQL.Database(file?.bytes || bytes);
    if (!file && !bytes) {
      if (create) {
        const columns = create.fields.map((f) => quote(f) + " TEXT");
        db.run(
          `CREATE TABLE ${quote(create.name)} (id INTEGER PRIMARY KEY,${columns.join(",")})`,
        );
      } else seed(db);
    }
    let rev = file?.rev || 0;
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
    run = async (sql, args = [], write) => {
      if (write) {
        const copy = new SQL.Database(db.export());
        configure();
        try {
          copy.run("PRAGMA trusted_schema=OFF; PRAGMA foreign_keys=ON;");
          copy.run(sql, args);
          if (write === true && copy.getRowsModified() !== 1)
            throw Error(conflict);
          await persist(copy);
          db.close();
          db = copy;
          configure();
          return [];
        } finally {
          if (db !== copy) copy.close();
        }
      }
      const stmt = db.prepare(sql);
      try {
        stmt.bind(args);
        const rows: Row[] = [];
        while (stmt.step()) {
          // sql.js supports useBigInt but its DefinitelyTyped declarations omit the second argument.
          const row = (
            stmt as unknown as {
              getAsObject(p: null, options: { useBigInt: true }): Row;
            }
          ).getAsObject(null, { useBigInt: true });
          for (const [name, value] of Object.entries(row)) {
            if (typeof value === "bigint") {
              if (!Number.isSafeInteger(Number(value)))
                throw Error(
                  `字段 ${name} 包含超出安全范围的整数，已停止读取以免精度丢失`,
                );
              row[name] = Number(value);
            }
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
  ).map((r) => String(r.name));
  return {
    tables,
    close,
    async alter(change) {
      if (change.action !== "create" && !tables.includes(change.table))
        throw Error("表已变更，请刷新");
      await run(statement(change), [], "schema");
      if (change.action === "create") tables.push(change.table);
      if (change.action === "drop")
        tables.splice(tables.indexOf(change.table), 1);
      if (change.action === "rename")
        tables[tables.indexOf(change.table)] = change.name;
    },
    async columns(t) {
      return (await run(`PRAGMA table_info(${quote(t)})`)).map((r) => ({
        name: r.name,
        type: r.type || "TEXT",
        pk: !!r.pk,
      }));
    },
    async read(t, c, v, page, search) {
      const size = v.size || 20,
        args: any[] = [],
        terms: string[] = [];
      if (search) {
        terms.push(
          "(" +
            c
              .map(
                (x) =>
                  `instr(lower(cast(${quote(x.name)} as text)),lower(?))>0`,
              )
              .join(" OR ") +
            ")",
        );
        args.push(...c.map(() => search));
      }
      if (v.filter && v.value) {
        terms.push(`${quote(v.filter)}=?`);
        args.push(v.value);
      }
      const from =
        ` FROM ${quote(t)}` +
        (terms.length ? " WHERE " + terms.join(" AND ") : "");
      const order = v.sort
        ? ` ORDER BY ${quote(v.sort)} ${v.desc ? "DESC" : "ASC"}`
        : "";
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
    async save(t, c, b, a) {
      const names = Object.keys(a || {});
      if (names.some((n) => !c.some((x) => x.name === n)))
        throw Error("未知字段");
      const args = Object.values(a || {});
      if (!b) {
        await run(
          `INSERT INTO ${quote(t)} (${names.map(quote)}) VALUES (${names.map(() => "?")})`,
          args,
          true,
        );
        return;
      }
      const pk = c.filter((x) => x.pk);
      if (
        !pk.length ||
        pk.some(
          (x) =>
            b[x.name] == null ||
            (typeof b[x.name] === "number" && !Number.isSafeInteger(b[x.name])),
        )
      )
        throw Error("无可靠主键");
      const where = [...new Set([...pk.map((x) => x.name), ...names])]
        .map((n) => {
          args.push(b[n]);
          return quote(n) + " IS ?";
        })
        .join(" AND ");
      const action = a
        ? `UPDATE ${quote(t)} SET ${names.map((n) => quote(n) + "=?")}`
        : `DELETE FROM ${quote(t)}`;
      await run(`${action} WHERE ${where}`, args, true);
    },
  };
}
