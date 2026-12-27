import { useLayoutEffect, type RefObject } from "react";

type Anchor = RefObject<HTMLElement> | { x: number; y: number };

// Fixed menus use layout viewport coordinates, including during pinch zoom.
export function useMenuPosition(
  menu: RefObject<HTMLElement>,
  anchor?: Anchor,
  minimum = 180,
  maximumHeight = 320,
) {
  useLayoutEffect(() => {
    const el = menu.current;
    if (!el || !anchor) return;
    const vp = window.visualViewport;
    const trigger = "current" in anchor ? anchor.current : null;
    function position() {
      if (!el || !anchor) return;
      const x = (vp?.offsetLeft ?? 0) + 8,
        y = (vp?.offsetTop ?? 0) + 8;
      const width = Math.max(0, (vp?.width ?? innerWidth) - 16);
      const height = Math.max(0, (vp?.height ?? innerHeight) - 16);
      const right = x + width,
        bottom = y + height;
      const r = trigger?.getBoundingClientRect();
      const left = r?.left ?? ("x" in anchor ? anchor.x : x);
      const top = r?.top ?? ("y" in anchor ? anchor.y : y);
      const available = Math.min(maximumHeight, height);
      el.style.width = Math.min(width, Math.max(minimum, r?.width || 0)) + "px";
      let start = top;
      let limit = available;
      if (r) {
        const above = r.top - y - 5,
          below = bottom - r.bottom - 5;
        const up =
          above > below && below < Math.min(available, el.scrollHeight + 2);
        const room = up ? above : below;
        // On very short screens a usable scroll area takes priority.
        limit = Math.min(available, Math.max(100, room));
        start = up ? r.top - 5 : r.bottom + 5;
        el.style.maxHeight = limit + "px";
        if (up) start -= el.offsetHeight;
      } else el.style.maxHeight = limit + "px";
      el.style.left =
        Math.max(x, Math.min(left, right - el.offsetWidth)) + "px";
      el.style.top =
        Math.max(y, Math.min(start, bottom - el.offsetHeight)) + "px";
    }
    position();
    const observer = new ResizeObserver(position);
    observer.observe(el);
    if (trigger) observer.observe(trigger);
    const scroll = (event: Event) => {
      if (event.target !== el) position();
    };
    window.addEventListener("scroll", scroll, true);
    window.addEventListener("resize", position);
    vp?.addEventListener("resize", position);
    vp?.addEventListener("scroll", position);
    return () => {
      observer.disconnect();
      window.removeEventListener("scroll", scroll, true);
      window.removeEventListener("resize", position);
      vp?.removeEventListener("resize", position);
      vp?.removeEventListener("scroll", position);
    };
  }, [menu, anchor, minimum, maximumHeight]);
}
