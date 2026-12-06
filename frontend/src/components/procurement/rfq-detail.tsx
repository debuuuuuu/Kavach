"use client";

import { useState } from "react";
import { Bot, Loader2, MapPin, Send, Timer, Wallet } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState, ErrorState, ListSkeleton } from "@/components/shared/states";
import { StatusBadge } from "@/components/shared/status-badge";
import { NegotiateDialog } from "./negotiate-dialog";
import { NegotiationTimeline } from "./negotiation-timeline";
import { QuotationComparison } from "./quotation-comparison";
import { SendRfqDialog } from "./send-rfq-dialog";
import { SubmitQuotationDialog } from "./submit-quotation-dialog";
import { useAuth } from "@/components/auth/auth-provider";
import { agentsApi, errorMessage, quotationsApi, rfqsApi } from "@/lib/api";
import { isMocked } from "@/lib/config";
import { useApi } from "@/lib/hooks/use-api";
import { formatDateTime, formatMoney, humanize } from "@/lib/format";
import type { ComparisonRow, Rfq } from "@/lib/schemas";

function Meta({ icon: Icon, label, value }: { icon: typeof Wallet; label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-center gap-2.5">
      <Icon className="h-4 w-4 text-slate-500" />
      <div><p className="text-[11px] text-slate-500">{label}</p><p className="tabular text-sm text-slate-100">{value}</p></div>
    </div>
  );
}

export function RfqDetail({ rfqId, onChanged }: { rfqId: string; onChanged: () => void }) {
  const { activeBusiness } = useAuth();
  const me = activeBusiness?.id ?? "";
  const [version, setVersion] = useState(0);
  const livePoll = isMocked("/rfqs") ? undefined : 8000;
  const rfq = useApi(() => rfqsApi.get(rfqId), [rfqId, version], { pollIntervalMs: livePoll });
  const isOutbound = rfq.data?.business_id === me;
  const hasRecipients = (rfq.data?.recipients.length ?? 0) > 0 && rfq.data?.status !== "draft";
  const comparison = useApi(
    () => (isOutbound && hasRecipients ? quotationsApi.comparison(rfqId) : Promise.resolve(null)),
    [rfqId, version, isOutbound, hasRecipients],
    { pollIntervalMs: livePoll },
  );

  const [sendOpen, setSendOpen] = useState(false);
  const [quoteOpen, setQuoteOpen] = useState(false);
  const [negotiating, setNegotiating] = useState<ComparisonRow | null>(null);
  const [historyFor, setHistoryFor] = useState<ComparisonRow | null>(null);
  const [approvalBusy, setApprovalBusy] = useState<string | null>(null);
  const [autoBusy, setAutoBusy] = useState(false);

  const refresh = () => {
    setVersion((v) => v + 1);
    onChanged();
  };

  const requestApproval = async (row: ComparisonRow) => {
    setApprovalBusy(row.quotation_id);
    try {
      const a = await quotationsApi.requestApproval(row.quotation_id);
      toast.success("Sent for human approval", { description: `${row.supplier_name} · ${formatMoney(a.amount)}` });
      refresh();
    } catch (e) {
      toast.error("Could not request approval", { description: errorMessage(e) });
    } finally {
      setApprovalBusy(null);
    }
  };

  const autoNegotiate = async () => {
    setAutoBusy(true);
    try {
      if (isMocked("/rfqs")) {
        const res = await rfqsApi.autoNegotiate(rfqId);
        toast.success(`Buyer agent: ${humanize(res.outcome)}`, { description: `${res.rounds.length} rounds · final ${formatMoney(res.final_price)}` });
        setHistoryFor(comparison.data?.rows.find((row) => row.quotation_id === res.quotation_id) ?? null);
        refresh();
        return;
      }

      const mine = await agentsApi.list({ business_id: me, role: "buyer", status: "active" });
      const hostedBuyer = mine.items.find((a) => a.hosting_mode === "hosted");
      if (!hostedBuyer) {
        toast.info("No active hosted buyer agent", {
          description: "Register and configure a hosted buyer agent in Agent Registry, or use Negotiate below.",
        });
        return;
      }
      const run = await agentsApi.run(hostedBuyer.id, {
        prompt: `Review quotations for "${rfq.data?.title ?? "RFQ"}" within policy limits.`,
        rfq_id: rfqId,
      });
      toast.success("Hosted buyer agent started", { description: `${hostedBuyer.name} run queued (${run.status}).` });
      refresh();
    } catch (e) {
      toast.error("Agent run could not start", { description: errorMessage(e) });
    } finally {
      setAutoBusy(false);
    }
  };

  if (rfq.loading && !rfq.data) return <Card><ListSkeleton rows={6} /></Card>;
  if (rfq.error || !rfq.data) return <Card><ErrorState message={rfq.error ?? "RFQ not found"} onRetry={rfq.refetch} /></Card>;
  const r: Rfq = rfq.data;
  const canQuote = !isOutbound && r.recipients.some((x) => x.business_id === me && x.status !== "quoted");

  return (
    <div className="flex flex-col gap-4" data-testid="rfq-detail">
      <Card>
        <CardHeader className="flex-col gap-3 sm:flex-row sm:items-start">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <CardTitle className="text-base" data-testid="rfq-detail-title">{r.title}</CardTitle>
              <StatusBadge status={r.status} testId="rfq-detail-status" />
              <StatusBadge status="draft" label={isOutbound ? "Outbound" : "Inbound"} />
            </div>
            <CardDescription>{humanize(r.category)} · created {formatDateTime(r.created_at)}</CardDescription>
          </div>
          <div className="flex flex-wrap gap-2 sm:ml-auto">
            {isOutbound && (r.status === "draft" || r.status === "sent") && (
              <Button size="sm" onClick={() => setSendOpen(true)} data-testid="rfq-send-btn"><Send /> {r.status === "draft" ? "Send to suppliers" : "Resend"}</Button>
            )}
            {isOutbound && !!comparison.data?.rows.length && ["quoted", "negotiating"].includes(r.status) && (
              <Button size="sm" variant="secondary" onClick={autoNegotiate} disabled={autoBusy} data-testid="rfq-auto-negotiate-btn">{autoBusy ? <Loader2 className="animate-spin" /> : <Bot />} Auto-negotiate</Button>
            )}
            {canQuote && <Button size="sm" onClick={() => setQuoteOpen(true)} data-testid="rfq-submit-quote-btn">Submit quotation</Button>}
          </div>
        </CardHeader>
        <CardContent className="flex flex-col gap-5">
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <Meta icon={Wallet} label="Budget limit" value={formatMoney(r.budget_limit, r.currency)} />
            <Meta icon={Timer} label="Deliver by" value={formatDateTime(r.delivery_by)} />
            <Meta icon={MapPin} label="Location" value={r.delivery_location} />
            <Meta icon={Send} label="Recipients" value={r.recipients.length} />
          </div>
          <div className="rounded-md border border-border">
            <Table>
              <TableHeader><TableRow><TableHead>Item</TableHead><TableHead className="text-right">Qty</TableHead><TableHead>Unit</TableHead><TableHead>Notes</TableHead></TableRow></TableHeader>
              <TableBody>
                {r.items.map((it, i) => (
                  <TableRow key={i}><TableCell className="text-slate-100">{it.name}</TableCell><TableCell className="tabular text-right">{it.quantity}</TableCell><TableCell className="text-slate-400">{it.unit}</TableCell><TableCell className="text-xs text-slate-500">{it.notes ?? "—"}</TableCell></TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          {r.recipients.length > 0 && (
            <div className="flex flex-wrap gap-2" data-testid="rfq-recipients">
              {r.recipients.map((x) => (
                <span key={x.business_id} className="flex items-center gap-2 rounded-md border border-border bg-background/40 px-2.5 py-1 text-xs text-slate-300">
                  {x.business_name ?? "Verified supplier"} {x.status && <StatusBadge status={x.status} />}
                </span>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {isOutbound && (
        <Card data-testid="comparison-card">
          <CardHeader>
            <div>
              <CardTitle>Quotation comparison</CardTitle>
              <CardDescription>Ranked by budget compliance, unit price, availability and delivery ETA</CardDescription>
            </div>
          </CardHeader>
          <CardContent>
            {!hasRecipients ? (
              <EmptyState title="Not dispatched yet" description="Send this RFQ to suppliers to start collecting quotations." testId="comparison-not-sent" />
            ) : comparison.loading && !comparison.data ? <ListSkeleton rows={3} /> : comparison.error ? <ErrorState message={comparison.error} onRetry={comparison.refetch} /> : !comparison.data?.rows.length ? (
              <EmptyState title="Waiting for quotations" description="Supplier agents have not responded yet." testId="comparison-empty" />
            ) : (
              <QuotationComparison comparison={comparison.data} selectedQuoteId={historyFor?.quotation_id ?? null} onNegotiate={setNegotiating} onHistory={setHistoryFor} onRequestApproval={requestApproval} approvalBusy={approvalBusy} locked={["pending_approval", "awarded", "closed", "cancelled"].includes(r.status)} />
            )}
          </CardContent>
        </Card>
      )}

      {historyFor && (
        <Card data-testid="negotiation-history-card">
          <CardHeader>
            <div>
              <CardTitle>Negotiation rounds · {historyFor.supplier_name}</CardTitle>
              <CardDescription>Policy-bounded offers and counteroffers</CardDescription>
            </div>
            <Button variant="ghost" size="sm" onClick={() => setHistoryFor(null)} data-testid="close-history-btn">Close</Button>
          </CardHeader>
          <CardContent><NegotiationTimeline quotationId={historyFor.quotation_id} version={version} /></CardContent>
        </Card>
      )}

      <SendRfqDialog rfq={r} open={sendOpen} onOpenChange={setSendOpen} onSent={() => { setSendOpen(false); refresh(); }} />
      <SubmitQuotationDialog rfq={r} open={quoteOpen} onOpenChange={setQuoteOpen} onDone={() => { setQuoteOpen(false); refresh(); }} />
      <NegotiateDialog row={negotiating} budget={r.budget_limit} onClose={() => setNegotiating(null)} onDone={() => { setHistoryFor(negotiating); setNegotiating(null); refresh(); }} />
    </div>
  );
}
