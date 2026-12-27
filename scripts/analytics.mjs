import assert from "node:assert/strict";
import init from "sql.js";
import { createServer } from "vite";
const server = await createServer({
  server: { middlewareMode: true, hmr: false },
  appType: "custom",
  optimizeDeps: { noDiscovery: true },
});
try {
  const { aggregate } = await server.ssrLoadModule("/src/query.ts");
  const { expression } = await server.ssrLoadModule("/src/formula.ts");
  const { rangeRule } = await server.ssrLoadModule("/src/period.ts");
  const SQL = await init(),
    db = new SQL.Database();
  db.run(`CREATE TABLE t(id INTEGER PRIMARY KEY,d DATE,k TEXT,x REAL);
  INSERT INTO t VALUES (1,'2024-02-29','a',10),(2,'2024-02-29','b',3),(3,'2024-02-01','c',1),(4,'2023-02-28','a',6);
  CREATE TABLE related(k TEXT,x REAL,s TEXT);
  INSERT INTO related VALUES ('a',10,'yes'),('b',3,'no'),('b',4,'yes');`);
  const c = ["id", "d", "k", "x", "net", "linked", "m"].map((name, i) => ({
    name,
    pk: i === 0,
    virtual: i >= 4,
  }));
  const v = {
    computed: [
      { name: "net", expression: 'IF({k}="b",-ABS({x}),IF({k}="c",0,{x}))' },
      { name: "linked", expression: 'ROLLUP("related","k",{k},"x","s","yes")' },
      { name: "m", expression: "YEAR({d})*100+MONTH({d})" },
    ],
    range: {
      field: "d",
      preset: "自定义",
      start: "2024-02-01",
      end: "2024-02-29",
    },
  };
  function run(p, view = v, subset, compare) {
    const q = aggregate(
      "t",
      c,
      view,
      "",
      { kind: "指标", op: "求和", metric: "net", group: "d", ...p },
      subset,
      compare,
    );
    const s = db.prepare(q.sql);
    try {
      s.bind(q.args);
      const rows = [];
      while (s.step()) rows.push(s.getAsObject());
      return rows;
    } finally {
      s.free();
    }
  }
  const eq = (field, a) => ({ items: [{ field, op: "等于", a }] });
  assert.equal(run({})[0].value, 7);
  assert.equal(run({}, v, undefined, "同比")[0].value, 6);
  assert.equal(run({ metric: "linked" })[0].value, 14);
  assert.equal(run({ op: "绝对值求和" })[0].value, 13);
  assert.equal(run({ rules: eq("m", "202402") })[0].value, 7);
  assert.equal(run({}, v, [{ id: 2 }])[0].value, -3);
  const pair = {
    metric: "x",
    rules: eq("k", "a"),
    series: [{ metric: "x", op: "求和", rules: eq("k", "b") }],
  };
  assert.deepEqual(run({ ...pair, kind: "折线图", period: "按月" }), [
    { label: "2024-02", value: 10, A: 10, B: 3 },
  ]);
  assert.equal(run({ ...pair, calculation: "ROUND((A-B)/A,2)" })[0].value, 0.7);
  assert.equal(run({ ...pair, calculation: "B/A" }, v, [])[0].value, null);
  assert.equal(
    rangeRule(
      { range: { field: "d", preset: "本月" } },
      "环比",
      new Date(2024, 2, 31),
    ).items[0].b,
    "2024-02-29",
  );
  for (const x of [
    "{x};DROP TABLE t",
    "x",
    "1--",
    "random()",
    "{unknown}",
    "1 OR 2",
  ])
    assert.throws(() => expression(x, ["x"]));
  db.close();
  console.log(
    "Analytics: formulas, rollups, filtered series, zero division, periods and subsets passed",
  );
} finally {
  await server.close();
}
