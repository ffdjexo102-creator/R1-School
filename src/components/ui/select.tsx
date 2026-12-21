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
          "relative flex h-10 w-full items-center rounded-[var(--radius-element,8px)] border border-[var(--color-border-control)] bg-[var(--color-background-surface)] text-[length:var(--text-body-size,0.875rem)] text-[color:var(--color-text-primary)] transition-colors",
          "hover:border-[var(--color-border-emphasized)] hover:bg-[var(--color-overlay-hover)] focus-within:border-[var(--color-accent)] focus-within:shadow-[var(--shadow-inset-selected)]",
          size === "sm" && "h-8 rounded-[var(--radius-element,8px)] text-xs",
          size === "xs" && "h-7 rounded-[var(--radius-inner,4px)] text-[11.5px]",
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
          <span className={cn("truncate", muted && "text-[var(--color-text-disabled)]")}>
            {displayLabel}
          </span>
          <ChevronDown
            className={cn(
              "h-3.5 w-3.5 shrink-0 text-[var(--color-icon-secondary)] transition-transform duration-150",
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
                "r1-anim-menu r1-scroll-none z-[70] max-h-72 w-max max-w-[calc(100vw-16px)] overflow-y-auto overscroll-contain rounded-[var(--radius-container,12px)] border border-[var(--color-border-emphasized)] bg-[var(--color-background-popover)] p-1 text-[color:var(--color-text-primary)] shadow-[var(--shadow-high)]",
                "transition-[opacity,transform] duration-[var(--duration-fast,140ms)] ease-[var(--ease-standard)]",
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
                      "flex cursor-pointer items-center justify-between gap-3 rounded-[max(0px,calc(var(--radius-container,12px)-var(--spacing-1,0.25rem)))] px-2.5 py-2 text-start text-[length:var(--text-body-size,0.875rem)] transition-colors duration-100 motion-reduce:transition-none",
                      size === "xs" && "px-2 py-1.5 text-xs",
                      selected && "font-medium",
                      o.disabled && "pointer-events-none opacity-40",
                      activeIndex === i
                        ? "bg-[var(--color-overlay-hover)] text-[var(--color-text-primary)]"
                        : cn(
                            "text-[var(--color-text-primary)]",
                            selected
                              ? "bg-[var(--color-accent-muted)] text-[var(--color-text-accent)]"
                              : "hover:bg-[var(--color-overlay-hover)]"
                          )
                    )}
                  >
                    <span className="truncate">{o.label}</span>
                    {selected && <Check className="h-4 w-4 shrink-0 text-[var(--color-icon-accent)]" />}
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
