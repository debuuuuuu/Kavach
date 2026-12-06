"use client";

import { motion } from "framer-motion";
import { BadgeCheck, MapPin } from "lucide-react";
import type { Business } from "@/lib/schemas";
import { humanize } from "@/lib/format";
import { StatusBadge } from "@/components/shared/status-badge";

export function BusinessCard({ business, onOpen, index, isMe }: { business: Business; onOpen: () => void; index: number; isMe?: boolean }) {
  return (
    <motion.button
      type="button"
      onClick={onOpen}
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25, delay: Math.min(index, 8) * 0.03 }}
      className="group flex h-full flex-col rounded-lg border border-border bg-card p-4 text-left transition-colors hover:border-slate-700 hover:bg-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      data-testid={`business-card-${business.id}`}
    >
      <div className="flex w-full items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-border bg-background text-xs font-semibold text-slate-300">
            {business.name.split(" ").map((w) => w[0]).slice(0, 2).join("")}
          </div>
          <div className="min-w-0">
            <p className="flex items-center gap-1.5 truncate text-sm font-medium text-slate-100">
              {business.name}
              {business.verification_status === "verified" && <BadgeCheck className="h-3.5 w-3.5 shrink-0 text-sky-400" aria-label="Verified" />}
            </p>
            <p className="flex items-center gap-1 text-xs text-slate-500"><MapPin className="h-3 w-3" />{business.location} · {humanize(business.category)}</p>
          </div>
        </div>
        {isMe ? <StatusBadge status="active" label="You" /> : <StatusBadge status={business.verification_status} />}
      </div>
      {business.description && <p className="mt-3 line-clamp-2 text-xs leading-relaxed text-slate-400">{business.description}</p>}
      <div className="mt-auto flex flex-wrap gap-1.5 pt-3">
        {business.capabilities.slice(0, 4).map((c) => (
          <span key={c} className="rounded border border-border bg-background/60 px-1.5 py-0.5 font-mono text-[10px] text-slate-400">{c}</span>
        ))}
      </div>
    </motion.button>
  );
}
