import { useState, useContext } from "react";
import { Choices, Tag, Picker } from "./Choices";
import { Cell, text } from "./fields";
import type { Col, Row } from "./data";
import type { CardConfig } from "./store";

export function CardSettings({
  names,
  config,
  apply,
}: {
  names: string[];
  config: CardConfig;
  apply: (cfg: CardConfig) => void;
}) {
  const [draft, set] = useState(config);
  const labels = ["标题", "副标题", "封面图片链接", "按字段分组"];
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        apply(draft);
      }}
    >
      {(["title", "sub", "cover", "group"] as const).map((k, i) => (
        <label key={k}>
          {labels[i]}
          <Picker
            label={labels[i]}
            value={draft[k] || ""}
            items={["", ...names]}
            format={(n) => n || (i ? "无" : "首个显示字段")}
            onChange={(v) => set({ ...draft, [k]: v })}
          />
        </label>
      ))}
      {draft.cover && (
        <>
          <p>将按需向图片所在网站请求 HTTPS 图片。</p>
          <label>
            封面比例
            <Picker
              label="封面比例"
              value={draft.ratio || "16/9"}
              items={["16/9", "4/3", "1/1"]}
              onChange={(ratio) => set({ ...draft, ratio })}
            />
          </label>
          <label>
            显示方式
            <Picker
              label="显示方式"
              value={draft.fit || "cover"}
              items={["cover", "contain"]}
              format={(s) => (s === "cover" ? "裁剪" : "完整显示")}
              onChange={(fit) => set({ ...draft, fit })}
            />
          </label>
        </>
      )}
      <label>
        最小卡宽 · {draft.width || 290}px
        <input
          type="range"
          min={210}
          max={500}
          step={10}
          value={draft.width || 290}
          onChange={(e) => set({ ...draft, width: +e.target.value })}
        />
      </label>
      <label>
        强调色
        <input
          type="color"
          value={draft.color || "#078873"}
          onChange={(e) => set({ ...draft, color: e.target.value })}
        />
      </label>
      {(["labels", "empty", "border"] as const).map((k, i) => (
        <label className="flag" key={k}>
          <input
            type="checkbox"
            checked={draft[k] !== false}
            onChange={(e) => set({ ...draft, [k]: e.target.checked })}
          />
          {["显示字段名", "显示空字段", "显示边框"][i]}
        </label>
      ))}
      <small>通过工具栏的「字段」调整显示项和顺序。</small>
      <button className="primary">保存卡片设置</button>
      <button type="button" onClick={() => set({})}>
        恢复默认
      </button>
    </form>
  );
}
export function Cards({
  cfg,
  rows,
  cols,
  type,
  open,
  group,
  move,
  board,
}: {
  cfg: CardConfig;
  rows: Row[];
  cols: Col[];
  type: (c: Col) => string;
  open: (r: Row) => void;
  group: string;
  move?: (r: Row, v: any) => void;
  board: boolean;
}) {
  const groups = new Map<any, Row[]>();
  const catalog = useContext(Choices);
  const display = (field: string, value: any) =>
    catalog[field] && !catalog[field].multiple && text(value) ? (
      <Tag field={field} value={text(value)} />
    ) : (
      text(value)
    );
  for (const r of rows) {
    const key = group ? r[group] : "";
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(r);
  }
  const title = cfg.title || cols[0]?.name;
  return (
    <div className={board ? "board" : "gallery"}>
      {Array.from(groups, ([value, list], j) => (
        <section
          key={j}
          onDragOver={(e) => {
            if (move) e.preventDefault();
          }}
          onDrop={(e) => {
            e.preventDefault();
            const i = e.dataTransfer.getData("application/x-row");
            if (i && move && rows[+i] && rows[+i][group] !== value)
              move(rows[+i], value);
          }}
        >
          {group && (
            <h3>
              {display(group, value) || "未填写"} <small>{list.length}</small>
            </h3>
          )}
          <div
            className="cards"
            style={{
              gridTemplateColumns: board
                ? `${cfg.width || 290}px`
                : `repeat(auto-fill,minmax(min(${cfg.width || 290}px,100%),1fr))`,
            }}
          >
            {list.map((r, i) => (
              <button
                key={i}
                style={{
                  borderWidth: cfg.border === false ? 0 : 1,
                  borderTop: `3px solid ${cfg.color || "var(--teal)"}`,
                }}
                draggable={!!move}
                onDragStart={(e) =>
                  e.dataTransfer.setData(
                    "application/x-row",
                    String(rows.indexOf(r)),
                  )
                }
                onClick={() => open(r)}
              >
                {cfg.cover && /^https:\/\//i.test(r[cfg.cover]) && (
                  <img
                    alt=""
                    loading="lazy"
                    referrerPolicy="no-referrer"
                    src={r[cfg.cover]}
                    style={{
                      width: "100%",
                      aspectRatio: cfg.ratio || "16/9",
                      objectFit: cfg.fit === "contain" ? "contain" : "cover",
                    }}
                  />
                )}
                <b>{display(title, r[title]) || "未命名"}</b>
                {cfg.sub && <small>{display(cfg.sub, r[cfg.sub])}</small>}
                {cols
                  .filter(
                    (c) =>
                      ![title, cfg.sub, cfg.cover].includes(c.name) &&
                      (cfg.empty !== false || text(r[c.name])),
                  )
                  .map((c) => (
                    <div key={c.name}>
                      {cfg.labels !== false && <small>{c.name}</small>}
                      <Cell type={type(c)} value={r[c.name]} name={c.name} />
                    </div>
                  ))}
              </button>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
