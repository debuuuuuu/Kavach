"use client";

import { motion } from "framer-motion";
import type { LucideIcon } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";

export function KpiCard({ label, value, hint, icon: Icon, loading, testId, index = 0 }: { label: string; value: React.ReactNode; hint?: string; icon: LucideIcon; loading?: boolean; testId: string; index?: number }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, delay: index * 0.05 }}
      className="group rounded-lg border border-border bg-card p-4 transition-colors hover:border-slate-700"
      data-testid={testId}
    >
      <div className="flex items-center justify-between">
        <p className="text-xs font-medium text-muted-foreground">{label}</p>
        <Icon className="h-4 w-4 text-slate-600 transition-colors group-hover:text-sky-400" />
      </div>
      {loading ? <Skeleton className="mt-3 h-8 w-16" /> : <p className="tabular mt-2 text-[28px] font-semibold leading-tight text-slate-50" data-testid={`${testId}-value`}>{value}</p>}
      {hint && <p className="mt-1 text-[11px] text-slate-500">{hint}</p>}
    </motion.div>
  );
}
