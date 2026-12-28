import {
  createContext,
  useContext,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { useMenuPosition } from "./menu";
import { Check, ChevronDown, ArrowUp, ArrowDown, Plus, X } from "lucide-react";

type Catalog = {
  items: string[];
  colors?: Record<string, string>;
  multiple: boolean;
};
export function splitChoices(value: string) {
  return value
    .split(/[,，]/)
    .map((s) => s.trim())
    .filter(Boolean);
}
export const Choices = createContext<Record<string, Catalog>>({});
const tones = new Map(
  Object.entries({
    已完成: "green",
    运输中: "blue",
    待付款: "gold",
    已取消: "gray",
    处理中: "purple",
    已签收: "green",
    未发货: "gold",
  }),
);
const palette = ["purple", "blue", "green", "gold", "pink", "cyan", "gray"];
const tone = (s: string) =>
  tones.get(s) || palette[(s.charCodeAt(s.length - 1) || 0) % 6];
export function Tag({ field, value }: { field: string; value: string }) {
  const colors = useContext(Choices)[field]?.colors;
  const color =
    colors && Object.hasOwn(colors, value) ? colors[value] : tone(value);
  return (
    <span className={"pill " + color}>
      <i />
      {value}
    </span>
  );
}

type Props = {
  label: string;
  field?: string;
  value: string;
  items?: readonly string[];
  separators?: readonly string[];
  format?: (value: string) => React.ReactNode;
  unavailable?: (value: string) => boolean;
  onChange: (s: string) => void;
  disabled?: boolean;
  inline?: boolean;
  cancel?: () => void;
  filter?: boolean;
};
export function TypePicker({
  groups,
  ...props
}: Pick<Props, "label" | "value" | "onChange"> & {
  groups: Record<string, readonly string[]>;
}) {
  const lists = Object.values(groups);
  return (
    <Picker
      {...props}
      items={lists.flat()}
      separators={lists.slice(1).map((items) => items[0])}
    />
  );
}

export function Picker({
  label,
  field,
  value,
  items,
  separators,
  format,
  unavailable,
  onChange,
  disabled,
  inline,
  cancel,
  filter,
}: Props) {
  const catalog = useContext(Choices);
  const config = field ? catalog[field] : undefined;
  const multiple = config?.multiple;
  const recordField = !!field && !inline && !filter;
  const [pending, setPending] = useState(() => splitChoices(value));
  // A record has its own Save/Cancel boundary. Keep the submitted value
  // and visible selection in sync even when the menu loses focus.
  const selected = recordField && multiple ? splitChoices(value) : pending;
  function setSelected(next: string[]) {
    if (recordField) onChange(next.join(","));
    else setPending(next);
  }
  const options = items || config?.items || [];
  const choices = multiple ? [...new Set([...options, ...selected])] : options;
  const isSelected = (s: string) =>
    multiple ? selected.includes(s) : s === value;
  const shouldShowSheet = () =>
    !!(separators || (field && inline)) &&
    matchMedia("(any-pointer: coarse), (max-width: 600px)").matches;
  const [open, setOpen] = useState(!!inline);
  const [sheet, setSheet] = useState(() => !!inline && shouldShowSheet());
  const panel = useRef<HTMLDialogElement>(null);
  const [draft, setDraft] = useState("");
  const trigger = useRef<HTMLButtonElement>(null),
    menu = useRef<HTMLDivElement>(null);
  const [host, setHost] = useState<Element>();
  useMenuPosition(
    menu,
    host && open && !sheet ? trigger : undefined,
    field ? 202 : 136,
  );
  useLayoutEffect(() => {
    setHost(trigger.current!.closest("dialog") || document.body);
  }, []);
  function close() {
    panel.current?.close();
    setOpen(false);
    cancel?.();
  }
  function choose(s: string) {
    onChange(s);
    setDraft("");
    if (!inline) {
      panel.current?.close();
      setOpen(false);
      trigger.current?.focus({ preventScroll: true });
    }
  }
  function addChoice() {
    if (!multiple) return choose(draft.trim());
    setSelected([...new Set([...selected, ...splitChoices(draft)])]);
    setDraft("");
  }
  useLayoutEffect(() => {
    if (!open || !host) return;
    const el = menu.current!,
      anchor = trigger.current!;
    if (sheet || recordField) {
      // Touch browsers may leave the text input focused after tapping a button.
      anchor.focus({ preventScroll: true });
    }
    if (sheet) panel.current!.showModal();
    const active =
      el.querySelector<HTMLElement>("[aria-selected=true]:enabled") ||
      el.querySelector<HTMLElement>("button:enabled") ||
      (sheet || recordField ? null : el.querySelector<HTMLElement>("input"));
    active?.focus({ preventScroll: true });
    if (active)
      el.scrollTop = Math.max(0, active.offsetTop - el.clientHeight / 2);
    if (sheet) return; // The modal handles outside clicks and focus containment.
    const outside = (e: Event) => {
      if (!el.contains(e.target as Node) && !anchor.contains(e.target as Node))
        close();
    };
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("focusin", outside, true);
    return () => {
      document.removeEventListener("pointerdown", outside, true);
      document.removeEventListener("focusin", outside, true);
    };
  }, [open, host, sheet, recordField]);
  const display = (s: string) =>
    field ? (
      s ? (
        <Tag field={field} value={s} />
      ) : (
        <small>请选择</small>
      )
    ) : (
      <span className="pickText">{format ? format(s) : s}</span>
    );
  function show() {
    setSheet(shouldShowSheet());
    if (multiple && !recordField) setPending(splitChoices(value));
    setDraft("");
    setOpen(true);
  }
  function popup(content: React.ReactElement) {
    if (!sheet) return content;
    return (
      <dialog
        className="typeSheet"
        aria-label={label}
        ref={panel}
        onCancel={(e) => {
          e.preventDefault();
          e.stopPropagation();
          close();
        }}
        onClick={(e) => {
          e.stopPropagation();
          if (e.target === e.currentTarget) close();
        }}
      >
        <header>
          <strong>{label}</strong>
          <button
            type="button"
            aria-label={field ? "关闭选项" : "关闭类型选择"}
            onClick={close}
          >
            <X />
          </button>
        </header>
        {content}
      </dialog>
    );
  }
  return (
    <>
      <button
        ref={trigger}
        aria-label={label}
        aria-haspopup="listbox"
        aria-expanded={open}
        data-value={value}
        type="button"
        disabled={disabled}
        className="pickTrigger"
        onClick={() => (open ? close() : show())}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            show();
          }
        }}
      >
        {display(value)}
        <ChevronDown />
      </button>
      {host &&
        open &&
        createPortal(
          popup(
            <div
              className="pickMenu"
              ref={menu}
              onClick={(e) => e.stopPropagation()}
              onPointerDown={(e) => e.stopPropagation()}
              onDoubleClick={(e) => e.stopPropagation()}
              onKeyDown={(e) => {
                e.stopPropagation();
                if (e.key === "Escape") {
                  e.preventDefault();
                  trigger.current?.focus();
                  close();
                }
                if (
                  ["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key) &&
                  !(e.target instanceof HTMLInputElement)
                ) {
                  e.preventDefault();
                  const elements = Array.from(
                    menu.current!.querySelectorAll<HTMLElement>(
                      "button:not(:disabled),input",
                    ),
                  );
                  elements[
                    e.key === "Home"
                      ? 0
                      : e.key === "End"
                        ? elements.length - 1
                        : (elements.indexOf(
                            document.activeElement as HTMLElement,
                          ) +
                            (e.key === "ArrowDown" ? 1 : -1) +
                            elements.length) %
                          elements.length
                  ]?.focus();
                }
              }}
            >
              <div
                role="listbox"
                aria-label={label}
                aria-multiselectable={multiple || undefined}
              >
                {choices.map((s) => (
                  <button
                    key={s}
                    type="button"
                    role="option"
                    className={
                      separators?.includes(s) ? "groupStart" : undefined
                    }
                    disabled={unavailable?.(s)}
                    aria-selected={isSelected(s)}
                    onClick={() => {
                      if (!multiple) return choose(s);
                      setSelected(
                        isSelected(s)
                          ? selected.filter((x) => x !== s)
                          : [...selected, s],
                      );
                    }}
                  >
                    {display(s)}
                    {isSelected(s) && <Check />}
                  </button>
                ))}
              </div>
              {field && (
                <>
                  {(multiple ? selected.length > 0 : value) && !filter && (
                    <button
                      type="button"
                      onClick={() => (multiple ? setSelected([]) : choose(""))}
                    >
                      清空选择
                    </button>
                  )}
                  <div className="customChoice">
                    <input
                      aria-label={filter ? "自定义筛选值" : "新建选项"}
                      placeholder={filter ? "输入其他值" : "新建选项"}
                      value={draft}
                      onChange={(e) => setDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                          e.preventDefault();
                          if (draft.trim()) addChoice();
                        }
                      }}
                    />
                    <button
                      type="button"
                      aria-label="使用输入值"
                      disabled={!draft.trim()}
                      onClick={addChoice}
                    >
                      <Plus />
                    </button>
                  </div>
                  {multiple && (
                    <button
                      type="button"
                      className="primary"
                      onClick={() =>
                        recordField ? close() : choose(selected.join(","))
                      }
                    >
                      完成
                    </button>
                  )}
                </>
              )}
            </div>,
          ),
          host,
        )}
    </>
  );
}
export function RecordChoice({
  field,
  name,
  defaultValue,
  disabled,
}: {
  field: string;
  name: string;
  defaultValue: string;
  disabled: boolean;
}) {
  const [value, set] = useState(defaultValue);
  const catalog = useContext(Choices)[field];
  // Keep the same controls mounted across rotation and keyboard resizes.
  const [native] = useState(
    () =>
      matchMedia("(any-pointer: coarse), (max-width: 600px)").matches ||
      ("standalone" in navigator && navigator.maxTouchPoints > 0),
  );
  const [added, setAdded] = useState<string[]>([]);
  const custom = useRef<HTMLInputElement>(null);
  if (native && catalog) {
    const { multiple, items } = catalog;
    const selected = multiple ? splitChoices(value) : [value];
    const initial = multiple ? splitChoices(defaultValue) : [defaultValue];
    const options = [
      ...new Set([...initial, ...items, ...added].filter(Boolean)),
    ];
    function add() {
      const input = custom.current!;
      const text = input.value.trim();
      if (!text) return;
      const values = multiple ? splitChoices(text) : [text];
      setAdded([...added, ...values]);
      set(multiple ? [...new Set([...selected, ...values])].join(",") : text);
      input.value = "";
      input.blur();
    }
    return (
      <>
        {multiple ? (
          <div className="recordChecks" role="group" aria-label={field}>
            {/* An empty selection must still submit a value when editing. */}
            <input type="hidden" name={name} value="" disabled={disabled} />
            {options.map((s) => (
              <label key={s}>
                <input
                  type="checkbox"
                  name={name}
                  value={s}
                  disabled={disabled}
                  checked={selected.includes(s)}
                  onChange={(e) =>
                    set(
                      (e.target.checked
                        ? [...selected, s]
                        : selected.filter((x) => x !== s)
                      ).join(","),
                    )
                  }
                />
                {s}
              </label>
            ))}
          </div>
        ) : (
          <select
            className="outline"
            name={name}
            aria-label={field}
            disabled={disabled}
            value={value}
            onChange={(e) => set(e.target.value)}
          >
            <option value="">请选择</option>
            {options.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        )}
        {!disabled && (
          <div className="recordCustom">
            <input
              ref={custom}
              aria-label={`${field}新建选项`}
              placeholder="新建选项"
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  add();
                }
              }}
            />
            <button type="button" aria-label={`添加${field}选项`} onClick={add}>
              <Plus />
            </button>
          </div>
        )}
      </>
    );
  }
  return (
    <>
      <input type="hidden" name={name} value={value} disabled={disabled} />
      <Picker
        field={field}
        label={field}
        value={value}
        disabled={disabled}
        onChange={set}
      />
    </>
  );
}
export function OptionEditor({
  items,
  colors,
}: {
  items: string[];
  colors?: Record<string, string>;
}) {
  const [rows, set] = useState(() =>
    items.map((name) => ({ name, color: colors?.[name] || tone(name) })),
  );
  function reorder(i: number, j: number) {
    const next = [...rows];
    next.splice(j, 0, ...next.splice(i, 1));
    set(next);
  }
  return (
    <div className="optionEditor">
      选项与颜色
      <small>修改选项不会改写已有记录。本页已有值也会显示在菜单中。</small>
      {rows.map(({ name, color }, i) => (
        <div key={i} className="choiceRow">
          <Picker
            label={"选项颜色 " + (i + 1)}
            items={palette}
            format={(p) => (
              <span className={"pill " + p}>
                {["紫", "蓝", "绿", "橙", "粉", "青", "灰"][palette.indexOf(p)]}
              </span>
            )}
            value={color}
            onChange={(color) =>
              set(rows.map((r, j) => (j === i ? { ...r, color } : r)))
            }
          />
          <input
            required
            aria-label={"选项名称 " + (i + 1)}
            pattern="[^,，]+"
            value={name}
            onChange={(e) =>
              set(
                rows.map((r, j) =>
                  j === i ? { ...r, name: e.target.value } : r,
                ),
              )
            }
          />
          <button
            type="button"
            aria-label="上移选项"
            disabled={!i}
            onClick={() => reorder(i, i - 1)}
          >
            <ArrowUp />
          </button>
          <button
            type="button"
            aria-label="下移选项"
            disabled={i === rows.length - 1}
            onClick={() => reorder(i, i + 1)}
          >
            <ArrowDown />
          </button>
          <button
            type="button"
            aria-label="删除选项"
            onClick={() => set(rows.filter((_, j) => i !== j))}
          >
            <X />
          </button>
        </div>
      ))}
      <button
        type="button"
        onClick={() =>
          set([
            ...rows,
            { name: "", color: palette[rows.length % palette.length] },
          ])
        }
      >
        <Plus />
        添加选项
      </button>
      <input
        type="hidden"
        name="options"
        value={rows.map((r) => r.name.trim()).join(",")}
      />
      <input
        type="hidden"
        name="colors"
        value={JSON.stringify(
          Object.fromEntries(rows.map((r) => [r.name.trim(), r.color])),
        )}
      />
    </div>
  );
}
