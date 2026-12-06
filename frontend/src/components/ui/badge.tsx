import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium leading-4 whitespace-nowrap",
  {
    variants: {
      tone: {
        neutral: "border-slate-700/60 bg-slate-800/60 text-slate-300",
        success: "border-emerald-500/20 bg-emerald-500/10 text-emerald-300",
        info: "border-sky-500/20 bg-sky-500/10 text-sky-300",
        warning: "border-amber-500/20 bg-amber-500/10 text-amber-300",
        danger: "border-red-500/20 bg-red-500/10 text-red-300",
        violet: "border-indigo-400/20 bg-indigo-400/10 text-indigo-300",
      },
    },
    defaultVariants: { tone: "neutral" },
  },
);

export type BadgeTone = NonNullable<VariantProps<typeof badgeVariants>["tone"]>;

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement>, VariantProps<typeof badgeVariants> {}

export function Badge({ className, tone, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ tone }), className)} {...props} />;
}
