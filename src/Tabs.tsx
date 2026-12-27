import { useEffect, useRef, useState } from "react";
import { Ellipsis, Table2, X } from "lucide-react";

export default function Tabs({
  items,
  active,
  disabled,
  select,
  close,
}: {
  items: string[];
  active: string;
  disabled: boolean;
  select: (t: string) => void;
  close: (items: string[], next: string) => void;
}) {
  const [menu, setMenu] = useState<{ t: string; x: number; y: number }>();
  const box = useRef<HTMLDivElement>(null),
    bar = useRef<HTMLDivElement>(null);
  useEffect(() => {
    bar.current
      ?.querySelector(".here")
      ?.scrollIntoView({ block: "nearest", inline: "nearest" });
    setMenu(undefined);
  }, [active, disabled]);
  useEffect(() => {
    if (!menu) return;
    function outside(e: PointerEvent) {
      if (!box.current?.contains(e.target as Node)) setMenu(undefined);
    }
    function escape(e: KeyboardEvent) {
      if (e.key === "Escape") setMenu(undefined);
    }
    const hide = () => setMenu(undefined);
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    window.addEventListener("resize", hide);
    window.addEventListener("blur", hide);
    box.current?.querySelector("button")?.focus();
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
      window.removeEventListener("resize", hide);
      window.removeEventListener("blur", hide);
    };
  }, [menu]);
  function remove(t: string) {
    const kept = items.filter((n) => n !== t);
    done(
      kept,
      active === t ? (kept[items.indexOf(t)] ?? kept.at(-1) ?? "") : active,
    );
  }
  function done(kept: string[], next: string) {
    setMenu(undefined);
    if (!disabled) close(kept, next);
  }
  if (!items.length) return null;
  return (
    <>
      <div className="tabs" ref={bar} onScroll={() => setMenu(undefined)}>
        {items.map((t) => (
          <div
            key={t}
            className={active === t ? "here" : ""}
            onContextMenu={(e) => {
              e.preventDefault();
              if (!disabled) setMenu({ t, x: e.clientX, y: e.clientY });
            }}
          >
            <button
              disabled={disabled}
              aria-pressed={active === t}
              onClick={() => select(t)}
            >
              <Table2 />
              {t}
            </button>
            <button
              disabled={disabled}
              aria-label={"关闭标签 " + t}
              onClick={() => remove(t)}
            >
              <X />
            </button>
          </div>
        ))}
        <button
          aria-label="标签页菜单"
          disabled={disabled}
          onClick={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            setMenu({ t: active, x: r.left, y: r.bottom });
          }}
        >
          <Ellipsis />
        </button>
      </div>
      {menu && (
        <div
          ref={box}
          role="menu"
          className="tabmenu"
          style={{
            left: Math.max(4, Math.min(menu.x, innerWidth - 188)),
            top: Math.max(4, Math.min(menu.y, innerHeight - 165)),
          }}
        >
          <strong>{menu.t}</strong>
          <button role="menuitem" onClick={() => remove(menu.t)}>
            关闭标签页
          </button>
          <button
            role="menuitem"
            disabled={items.length < 2}
            onClick={() => done([menu.t], menu.t)}
          >
            关闭其他标签页
          </button>
          <button role="menuitem" onClick={() => done([], "")}>
            关闭全部标签页
          </button>
        </div>
      )}
    </>
  );
}
