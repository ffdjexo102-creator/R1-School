import * as React from "react";
import { cn } from "@/lib/utils";

export interface InputProps
  extends React.InputHTMLAttributes<HTMLInputElement> {}

const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, type, ...props }, ref) => {
    return (
      <input
        type={type}
        className={cn(
          "flex h-10 w-full rounded-[var(--radius-element,8px)] border border-[var(--color-border-control)] bg-[var(--color-background-surface)] px-3 py-2 text-[length:var(--text-body-size,0.875rem)] text-[color:var(--color-text-primary)] placeholder:text-[color:var(--color-text-disabled)]",
          "transition-[border-color,box-shadow,background-color] duration-[var(--duration-fast,140ms)]",
          "hover:border-[var(--color-border-emphasized)] focus-visible:outline-none focus-visible:border-[var(--color-accent)] focus-visible:shadow-[var(--shadow-inset-selected)]",
          "disabled:cursor-not-allowed disabled:opacity-50",
          className
        )}
        ref={ref}
        {...props}
      />
    );
  }
);
Input.displayName = "Input";

export { Input };
