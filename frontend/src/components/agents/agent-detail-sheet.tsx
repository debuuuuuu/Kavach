"use client";

import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/shared/status-badge";
import { CopyButton, Mono } from "@/components/shared/copy";
import { formatDate, humanize } from "@/lib/format";
import type { Agent } from "@/lib/schemas";

export function AgentDetailSheet({ agent, businessName, isMine, onClose, onToggle }: { agent: Agent | null; businessName?: string; isMine: boolean; onClose: () => void; onToggle: (a: Agent) => void }) {
  return (
    <Sheet open={!!agent} onOpenChange={(o) => !o && onClose()}>
      <SheetContent data-testid="agent-detail-sheet">
        {agent && (
          <div className="flex h-full flex-col overflow-y-auto p-6 scrollbar-thin">
            <SheetTitle className="text-lg font-semibold">{agent.name}</SheetTitle>
            <SheetDescription className="mt-1 text-sm text-muted-foreground">{agent.description || "No description"}</SheetDescription>
            <div className="mt-4 flex flex-wrap gap-2">
              <StatusBadge status={agent.status} />
              <StatusBadge status="sent" label={humanize(agent.role)} />
              <StatusBadge status="draft" label={agent.hosting_mode === "hosted" ? "Hosted" : "External MCP"} />
            </div>
            <dl className="mt-6 grid grid-cols-2 gap-4 text-sm">
              <div><dt className="text-xs text-slate-500">Business</dt><dd className="mt-1">{businessName ?? "—"}</dd></div>
              <div><dt className="text-xs text-slate-500">Registered</dt><dd className="mt-1">{formatDate(agent.created_at)}</dd></div>
              <div className="col-span-2"><dt className="text-xs text-slate-500">Agent ID</dt><dd className="mt-1 flex items-center gap-2"><Mono>{agent.id}</Mono><CopyButton value={agent.id} testId="copy-agent-id-btn" /></dd></div>
              {agent.endpoint_url && <div className="col-span-2"><dt className="text-xs text-slate-500">Endpoint</dt><dd className="mt-1"><Mono className="text-sky-200">{agent.endpoint_url}</Mono></dd></div>}
            </dl>
            {[{ label: "Categories", items: agent.categories }, { label: "Capabilities", items: agent.capabilities }].map((g) => (
              <div key={g.label} className="mt-6">
                <p className="text-xs font-medium text-slate-300">{g.label}</p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {g.items.length ? g.items.map((c) => <span key={c} className="rounded border border-border bg-background px-2 py-0.5 font-mono text-[11px] text-slate-300">{c}</span>) : <span className="text-xs text-slate-500">None</span>}
                </div>
              </div>
            ))}
            {isMine && (
              <div className="mt-auto border-t border-border pt-4">
                <Button variant={agent.status === "active" ? "destructive" : "success"} onClick={() => onToggle(agent)} data-testid="agent-detail-toggle-btn">
                  {agent.status === "active" ? "Deactivate agent" : "Activate agent"}
                </Button>
              </div>
            )}
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}
