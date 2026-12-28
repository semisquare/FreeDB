import { useRef, useLayoutEffect, useState, type PointerEvent } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Ellipsis,
  Plus,
  Table2,
  PanelsTopLeft,
  Kanban,
  ChartNoAxesCombined,
  List,
} from "lucide-react";
import { Picker } from "./Choices";
import type { View } from "./store";

export function ViewBar({
  views,
  index,
  select,
  manage,
  add,
  change,
}: {
  views: View[];
  index: number;
  select: (i: number) => void;
  manage: (i: number) => void;
  add: () => void;
  change: (items: View[], active: number) => void;
}) {
  const rail = useRef<HTMLElement>(null),
    ignore = useRef(false);
  const [edges, set] = useState([false, false]);
  const [line, mark] = useState<number>();
  useLayoutEffect(() => {
    const el = rail.current!;
    const measure = () =>
      set([
        el.scrollLeft > 1,
        el.scrollLeft + el.clientWidth < el.scrollWidth - 1,
      ]);
    const wheel = (e: WheelEvent) => {
      if (
        e.ctrlKey ||
        Math.abs(e.deltaX) > Math.abs(e.deltaY) ||
        el.scrollWidth <= el.clientWidth
      )
        return;
      e.preventDefault();
      el.scrollLeft += e.deltaY;
    };
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    el.addEventListener("scroll", measure);
    el.addEventListener("wheel", wheel, { passive: false });
    el.children[index]?.scrollIntoView({ block: "nearest", inline: "nearest" });
    measure();
    return () => {
      observer.disconnect();
      el.removeEventListener("scroll", measure);
      el.removeEventListener("wheel", wheel);
    };
  }, [index, views]);
  function resize(i: number, tabWidth?: number) {
    change(
      views.map((v, j) => (j === i ? { ...v, tabWidth } : v)),
      index,
    );
  }
  function start(e: PointerEvent<HTMLButtonElement>, i: number) {
    if (e.button !== 0 || !e.isPrimary) return;
    const el = e.currentTarget,
      nav = rail.current!,
      touch = e.pointerType === "touch",
      sizing = e.clientX >= el.getBoundingClientRect().right - 9;
    const origin = e.clientX,
      width = el.offsetWidth,
      scroll = nav.scrollLeft;
    let drag = false,
      pan = false,
      x = origin,
      to = i,
      frame = 0;
    ignore.current = false;
    function destination() {
      to = Array.from(nav.children).findIndex((child) => {
        const r = child.getBoundingClientRect();
        return x < r.left + r.width / 2;
      });
      if (to < 0) to = views.length;
    }
    function track() {
      const box = nav.getBoundingClientRect();
      if (x < box.left + 24) nav.scrollLeft -= 7;
      if (x > box.right - 24) nav.scrollLeft += 7;
      destination();
      mark(to);
      frame = requestAnimationFrame(track);
    }
    function begin() {
      drag = true;
      ignore.current = true;
      track();
    }
    const timer = touch && !sizing ? window.setTimeout(begin, 420) : undefined;
    el.setPointerCapture(e.pointerId);
    el.onpointermove = (m) => {
      x = m.clientX;
      const dx = x - origin;
      if (sizing) {
        el.style.width = Math.min(360, Math.max(80, width + dx)) + "px";
        return;
      }
      if (!drag && Math.abs(dx) > 5) {
        clearTimeout(timer);
        if (touch) {
          pan = true;
          ignore.current = true;
        } else begin();
      }
      if (pan) nav.scrollLeft = scroll - dx;
    };
    let aborted = false;
    el.onpointercancel = () => {
      aborted = true;
    };
    el.onlostpointercapture = () => {
      clearTimeout(timer);
      cancelAnimationFrame(frame);
      mark(undefined);
      el.onpointermove = null;
      el.onlostpointercapture = null;
      if (aborted) {
        el.style.width = views[i].tabWidth ? `${views[i].tabWidth}px` : "";
        return;
      }
      if (sizing) {
        if (Math.abs(x - origin) > 1) resize(i, el.offsetWidth);
        return;
      }
      if (!drag) return;
      destination();
      const items = [...views];
      items.splice(to > i ? to - 1 : to, 0, ...items.splice(i, 1));
      change(items, items.indexOf(views[index]));
    };
  }
  return (
    <div className="viewBar">
      <button
        aria-label="向左滚动视图"
        title="向左滚动视图"
        disabled={!edges[0]}
        onClick={() =>
          rail.current?.scrollBy({ left: -240, behavior: "smooth" })
        }
      >
        <ChevronLeft />
      </button>
      <nav ref={rail} aria-label="视图">
        {views.map((v, i) => {
          const Icon =
            (
              {
                表格: Table2,
                卡片: PanelsTopLeft,
                看板: Kanban,
                图表: ChartNoAxesCombined,
              } as Record<string, typeof Table2>
            )[v.mode || "表格"] || Table2;
          return (
            <button
              key={v.name}
              aria-label={v.name}
              title={v.name}
              style={{ width: v.tabWidth }}
              className={[
                i === index ? "chosen" : "",
                line === i ? "insertLeft" : "",
                i === views.length - 1 && line === views.length
                  ? "insertRight"
                  : "",
              ].join(" ")}
              onPointerDown={(e) => start(e, i)}
              onClick={(e) => {
                if (
                  !e.detail ||
                  (!ignore.current &&
                    !(e.target as HTMLElement).classList.contains("viewSize") &&
                    e.clientX <
                      e.currentTarget.getBoundingClientRect().right - 6)
                )
                  select(i);
              }}
              onDoubleClick={(e) => {
                if (
                  e.clientX >=
                  e.currentTarget.getBoundingClientRect().right - 9
                )
                  resize(i);
                else manage(i);
              }}
              onContextMenu={(e) => {
                e.preventDefault();
                if (e.button === 2 || !ignore.current) manage(i);
              }}
            >
              <Icon />
              <span>{v.name}</span>
              <i className="viewSize" title="拖动调宽 · 双击自适应" />
            </button>
          );
        })}
      </nav>
      <button
        aria-label="向右滚动视图"
        title="向右滚动视图"
        disabled={!edges[1]}
        onClick={() =>
          rail.current?.scrollBy({ left: 240, behavior: "smooth" })
        }
      >
        <ChevronRight />
      </button>
      <button aria-label="新建视图" title="新建视图" onClick={add}>
        <Plus />
      </button>
      <div className="viewList" title="全部视图">
        <List />
        <Picker
          label="全部视图"
          items={views.map((v) => v.name!)}
          value={views[index]?.name || ""}
          onChange={(name) => select(views.findIndex((v) => v.name === name))}
        />
      </div>
      <button
        aria-label="管理视图"
        title="管理当前视图"
        onClick={() => manage(index)}
      >
        <Ellipsis />
      </button>
    </div>
  );
}
