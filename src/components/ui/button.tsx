import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  [
    "inline-flex items-center justify-center gap-2 whitespace-nowrap font-medium",
    "rounded-[var(--radius-element,8px)] text-[length:var(--text-label-size,0.875rem)] leading-[var(--text-label-leading,1.4286)]",
    "transition-[background-color,border-color,color,box-shadow,transform] duration-[var(--duration-fast,140ms)] ease-[var(--ease-standard,ease)] motion-reduce:transition-none",
    "focus-visible:outline-[var(--focus-outline-width,2px)] focus-visible:outline-solid focus-visible:outline-[var(--focus-outline-color,var(--color-accent))] focus-visible:outline-offset-[var(--focus-outline-offset,2px)]",
    "active:scale-[0.985] disabled:pointer-events-none disabled:opacity-45",
  ].join(" "),
  {
    variants: {
      variant: {
        default:
          "bg-[var(--color-accent)] text-[color:var(--color-on-accent)] hover:bg-[var(--color-accent-hover)] shadow-[var(--shadow-low)]",
        secondary:
          "bg-[var(--color-background-surface)] text-[color:var(--color-text-primary)] border border-[var(--color-border-emphasized)] hover:bg-[var(--color-overlay-hover)] shadow-[var(--shadow-low)]",
        outline:
          "border border-[var(--color-border-control)] bg-transparent text-[color:var(--color-text-primary)] hover:bg-[var(--color-overlay-hover)] hover:border-[var(--color-border-emphasized)]",
        ghost:
          "bg-transparent text-[color:var(--color-text-secondary)] hover:bg-[var(--color-overlay-hover)] hover:text-[color:var(--color-text-primary)]",
        ai:
          "bg-[var(--color-info)] text-[color:var(--color-on-info)] hover:brightness-110 shadow-[var(--shadow-low)]",
        destructive:
          "bg-[var(--color-error)] text-[color:var(--color-on-error)] hover:brightness-110 shadow-[var(--shadow-low)]",
        success:
          "bg-[var(--color-success)] text-[color:var(--color-on-success)] hover:brightness-110 shadow-[var(--shadow-low)]",
      },
      size: {
        default: "h-9 px-3.5 py-2",
        sm: "h-8 px-3 text-xs",
        lg: "h-11 px-5 text-sm",
        icon: "h-9 w-9 p-0",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, ...props }, ref) => {
    return (
      <button
        className={cn(buttonVariants({ variant, size, className }))}
        ref={ref}
        {...props}
      />
    );
  }
);
Button.displayName = "Button";

export { Button, buttonVariants };
