'use client';

import * as React from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

interface OptionData {
  value: string;
  label: string;
  disabled: boolean;
}

function parseOptions(children: React.ReactNode): OptionData[] {
  const list: OptionData[] = [];
  React.Children.forEach(children, (child) => {
    if (!React.isValidElement(child)) return;
    const type = child.type as unknown;
    if (typeof type !== "string" || type !== "option") return;
    const props = child.props as {
      value?: unknown;
      disabled?: boolean;
      children?: React.ReactNode;
    };
    const { value: v, disabled } = props;
    const label = React.Children.toArray(props.children).join("");
    list.push({ value: v === undefined || v === null ? label : String(v), label, disabled: Boolean(disabled) });
  });
  return list;
}

export interface SelectProps
  extends Omit<React.SelectHTMLAttributes<HTMLSelectElement>, "children" | "onChange" | "size"> {
  size?: "xs" | "sm" | "default";
  placeholder?: string;
  onChange?: (e: React.ChangeEvent<HTMLSelectElement>) => void;
  children?: React.ReactNode;
  /** Test hook — rendered on the wrapper element. */
  "data-testid"?: string;
}

interface MenuPosition {
  top: number;
  left: number;
  width: number;
}

const Select = React.forwardRef<HTMLDivElement, SelectProps>(
  (
    {
      className,
      size = "default",
      name,
      value,
      defaultValue,
      onChange,
      children,
      disabled,
      placeholder,
      id: idProp,
      title,
      "aria-label": ariaLabel,
      "data-testid": dataTestId,
    },
    ref
  ) => {
    const options = React.useMemo(() => parseOptions(children), [children]);

    const isControlled = value !== undefined;
    const [internalValue, setInternalValue] = React.useState<string>(() => {
      if (defaultValue !== undefined && defaultValue !== null) return String(defaultValue);
      if (placeholder === undefined && options[0]) return options[0].value;
      return "";
    });
    const currentValue = isControlled ? String(value ?? "") : internalValue;

    const [open, setOpen] = React.useState(false);
    const [activeIndex, setActiveIndex] = React.useState(-1);
    const [pos, setPos] = React.useState<MenuPosition | null>(null);

    const wrapperRef = React.useRef<HTMLDivElement>(null);
    const triggerRef = React.useRef<HTMLButtonElement>(null);
    const menuRef = React.useRef<HTMLDivElement>(null);
    const listboxId = React.useId();
    const triggerId = React.useId();

    const setMergedRef = React.useCallback(
      (node: HTMLDivElement | null) => {
        wrapperRef.current = node;
        if (typeof ref === "function") ref(node);
        else if (ref) (ref as React.MutableRefObject<HTMLDivElement | null>).current = node;
      },
      [ref],
    );

    const selectedIndex = options.findIndex((o) => o.value === currentValue);
    const muted = selectedIndex < 0 || options[selectedIndex].value === "";
    const displayLabel =
      selectedIndex >= 0
        ? options[selectedIndex].label
        : currentValue !== ""
          ? currentValue
          : placeholder;

    const close = () => {
      setOpen(false);
      setPos(null);
    };

    const scrollActiveIntoView = (index: number) => {
      const menu = menuRef.current;
      if (!menu) return;
      const el = menu.querySelector<HTMLElement>(`[data-index="${index}"]`);
      if (!el) return;
      const menuRect = menu.getBoundingClientRect();
      const elRect = el.getBoundingClientRect();
      if (elRect.top < menuRect.top) menu.scrollTop += elRect.top - menuRect.top;
      else if (elRect.bottom > menuRect.bottom) menu.scrollTop += elRect.bottom - menuRect.bottom;
    };

    const selectOption = (index: number) => {
      const o = options[index];
      if (!o || o.disabled) return;
      close();
      if (!isControlled) setInternalValue(o.value);
      if (onChange && o.value !== currentValue) {
        const e = {
          target: { value: o.value, name },
          currentTarget: { value: o.value, name },
        } as unknown as React.ChangeEvent<HTMLSelectElement>;
        onChange(e);
      }
    };

    const openMenu = () => {
      const trig = triggerRef.current;
      if (!trig || disabled) return;
      const rect = trig.getBoundingClientRect();
      const current = Math.max(0, options.findIndex((o) => o.value === currentValue));
      setActiveIndex(current);
      const isRtlInit =
        wrapperRef.current !== null &&
        window.getComputedStyle(wrapperRef.current).direction === "rtl";
      const approxLeft = isRtlInit ? rect.right - rect.width : rect.left;
      setPos({
        top: rect.bottom + 6,
        left: Math.max(8, Math.min(approxLeft, window.innerWidth - rect.width - 8)),
        width: rect.width,
      });
      setOpen(true);
      // Refine flip-up / exact portal width right after paint.
      requestAnimationFrame(() => {
        const menu = menuRef.current;
        if (!menu) return;
        const mw = menu.offsetWidth;
        const mh = menu.offsetHeight;
        const spaceBelow = window.innerHeight - rect.bottom;
        const spaceAbove = rect.top;
        const up = spaceBelow < mh + 8 && spaceAbove > spaceBelow;
        const top = up
          ? Math.max(8, rect.top - mh - 6)
          : Math.min(rect.bottom + 6, window.innerHeight - mh - 8);
        const effectiveW = Math.max(mw, rect.width);
        const isRtl =
          wrapperRef.current !== null &&
          window.getComputedStyle(wrapperRef.current).direction === "rtl";
        const desiredLeft = isRtl ? rect.right - effectiveW : rect.left;
        const left = Math.max(8, Math.min(desiredLeft, window.innerWidth - effectiveW - 8));
        setPos({ top, left, width: rect.width });
      });
    };

    const handleKeyDown = (e: React.KeyboardEvent) => {
      if (disabled) return;
      switch (e.key) {
        case "ArrowDown":
        case "ArrowUp": {
          e.preventDefault();
          if (!open) {
            openMenu();
            return;
          }
          const step = e.key === "ArrowDown" ? 1 : -1;
          let i = activeIndex;
          for (let n = 0; n < options.length; n++) {
            i = (i + step + options.length) % options.length;
            if (!options[i].disabled) {
              setActiveIndex(i);
              scrollActiveIntoView(i);
              return;
            }
          }
          break;
        }
        case "Home":
        case "End": {
          e.preventDefault();
          if (!open) {
            openMenu();
            return;
          }
          const first = options.findIndex((o) => !o.disabled);
          const last = options.map((o) => !o.disabled).lastIndexOf(true);
          const target = e.key === "Home" ? first : last;
          if (target >= 0) {
            setActiveIndex(target);
            scrollActiveIntoView(target);
          }
          break;
        }
        case "Enter":
        case " ": {
          e.preventDefault();
          if (!open) {
            openMenu();
            return;
          }
          if (activeIndex >= 0) selectOption(activeIndex);
          break;
        }
        case "Escape":
          if (open) {
            e.preventDefault();
            close();
            triggerRef.current?.focus();
          }
          break;
        case "Tab":
          if (open) close();
          break;
      }
    };

    // Close on outside pointer press, page scroll, or window resize.
    React.useEffect(() => {
      if (!open) return;
      const onPointerDown = (e: PointerEvent) => {
        const t = e.target as Node;
        if (wrapperRef.current?.contains(t) || menuRef.current?.contains(t)) return;
        close();
      };
      const onScroll = (e: Event) => {
        if (menuRef.current?.contains(e.target as Node)) return;
        close();
      };
      const onResize = () => close();
      document.addEventListener("pointerdown", onPointerDown);
      document.addEventListener("scroll", onScroll, true);
      window.addEventListener("resize", onResize);
      return () => {
        document.removeEventListener("pointerdown", onPointerDown);
        document.removeEventListener("scroll", onScroll, true);
        window.removeEventListener("resize", onResize);
      };
    }, [open]);

    return (
      <div
        ref={setMergedRef}
        data-testid={dataTestId}
        className={cn(
          "relative flex h-10 w-full items-center rounded-lg border border-input bg-card text-sm text-foreground transition-colors",
          "hover:border-slate-300 hover:bg-accent/40 focus-within:border-transparent focus-within:ring-2 focus-within:ring-ring/50 dark:hover:border-slate-700",
          size === "sm" && "h-8 rounded-lg text-xs",
          size === "xs" && "h-7 rounded-md text-[11.5px]",
          disabled && "pointer-events-none opacity-50",
          className
        )}
      >
        {name ? <input type="hidden" name={name} value={currentValue} /> : null}
        <button
          ref={triggerRef}
          id={idProp ?? triggerId}
          type="button"
          role="combobox"
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-controls={open ? listboxId : undefined}
          aria-label={ariaLabel}
          aria-disabled={disabled || undefined}
          title={title}
          disabled={disabled}
          onClick={() => (open ? close() : openMenu())}
          onKeyDown={handleKeyDown}
          className={cn(
            "flex h-full w-full min-w-0 items-center justify-between gap-2 rounded-lg text-start focus:outline-none",
            size === "xs" ? "px-2" : "px-3",
          )}
        >
          <span className={cn("truncate", muted && "text-slate-400 dark:text-slate-500")}>
            {displayLabel}
          </span>
          <ChevronDown
            className={cn(
              "h-3.5 w-3.5 shrink-0 text-slate-400 transition-transform duration-150",
              open && "rotate-180"
            )}
            aria-hidden="true"
          />
        </button>

        {open &&
          typeof document !== "undefined" &&
          createPortal(
            <div
              ref={menuRef}
              id={listboxId}
              role="listbox"
              aria-labelledby={idProp ?? triggerId}
              aria-activedescendant={activeIndex >= 0 ? `${listboxId}-opt-${activeIndex}` : undefined}
              style={{
                position: "fixed",
                zIndex: 70,
                top: pos ? pos.top : 0,
                left: pos ? pos.left : 0,
                minWidth: pos ? pos.width : 0,
                visibility: pos ? "visible" : "hidden",
              }}
              className={cn(
                "r1-scroll-none z-[70] max-h-72 w-max max-w-[calc(100vw-16px)] overflow-y-auto overscroll-contain rounded-xl border border-border/80 bg-popover/95 p-1 text-popover-foreground shadow-2xl backdrop-blur-md",
                "transition-[opacity,transform] duration-150 ease-out",
                pos ? "translate-y-0 scale-100 opacity-100" : "translate-y-1 scale-[0.98] opacity-0"
              )}
            >
              {options.map((o, i) => {
                const selected = o.value === currentValue;
                return (
                  <div
                    key={`${o.value}-${i}`}
                    id={`${listboxId}-opt-${i}`}
                    data-index={i}
                    role="option"
                    aria-selected={selected}
                    aria-disabled={o.disabled || undefined}
                    onMouseMove={() => setActiveIndex(i)}
                    onClick={() => selectOption(i)}
                    className={cn(
                      "flex cursor-pointer items-center justify-between gap-3 rounded-lg px-2.5 py-2 text-start text-sm transition-colors duration-100",
                      size === "xs" && "px-2 py-1.5 text-xs",
                      selected && "font-medium",
                      o.disabled && "pointer-events-none opacity-40",
                      activeIndex === i
                        ? "bg-accent text-accent-foreground"
                        : cn(
                            "text-popover-foreground",
                            selected
                              ? "bg-accent/50"
                              : "hover:bg-accent/40"
                          )
                    )}
                  >
                    <span className="truncate">{o.label}</span>
                    {selected && <Check className="h-4 w-4 shrink-0 text-primary" />}
                  </div>
                );
              })}
            </div>,
            document.body
          )}
      </div>
    );
  }
);
Select.displayName = "Select";

export { Select };
