import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badgeVariants = cva(
  [
    "inline-flex items-center gap-1.5 rounded-[var(--radius-full,9999px)] px-2.5 py-0.5",
    "text-[length:var(--text-supporting-size,0.75rem)] font-medium leading-[1.3]",
    "transition-colors focus-visible:outline-2 focus-visible:outline-[var(--color-accent)] focus-visible:outline-offset-2",
  ].join(" "),
  {
    variants: {
      variant: {
        default:
          "border border-transparent bg-[var(--color-accent-muted)] text-[color:var(--color-text-accent)]",
        secondary:
          "border border-[var(--color-border)] bg-[var(--color-background-muted)] text-[color:var(--color-text-secondary)]",
        destructive:
          "border border-transparent bg-[var(--color-error-muted)] text-[color:var(--color-on-error-muted)]",
        success:
          "border border-transparent bg-[var(--color-success-muted)] text-[color:var(--color-on-success-muted)]",
        warning:
          "border border-transparent bg-[var(--color-warning-muted)] text-[color:var(--color-on-warning-muted)]",
        ai:
          "border border-transparent bg-[var(--color-info-muted)] text-[color:var(--color-on-info-muted)]",
        outline:
          "border border-[var(--color-border-emphasized)] bg-transparent text-[color:var(--color-text-primary)] rounded-[var(--radius-inner,4px)]",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof badgeVariants> {}

function Badge({ className, variant, ...props }: BadgeProps) {
  return (
    <div className={cn(badgeVariants({ variant }), className)} {...props} />
  );
}

export { Badge, badgeVariants };
