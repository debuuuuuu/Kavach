"use client";

import { useState } from "react";
import { Loader2, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/shared/states";
import { errorMessage, rfqsApi } from "@/lib/api";
import { validate, type FieldErrors } from "@/lib/forms";
import { RfqCreateSchema, type Rfq } from "@/lib/schemas";

type ItemDraft = { name: string; quantity: string; unit: string; notes: string };

const tomorrow9 = () => {
  const d = new Date(Date.now() + 86400_000);
  d.setHours(9, 0, 0, 0);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T09:00`;
};

export const DEMO_RFQ = {
  title: "Onions - 50 kg", category: "produce", budget: "2000", location: "Bengaluru",
  items: [{ name: "Red Onions", quantity: "50", unit: "kg", notes: "Grade A" }],
};

export function RfqForm({ onCreated, compact, idPrefix = "rfq" }: { onCreated: (rfq: Rfq) => void; compact?: boolean; idPrefix?: string }) {
  const [title, setTitle] = useState(DEMO_RFQ.title);
  const [category, setCategory] = useState(DEMO_RFQ.category);
  const [budget, setBudget] = useState(DEMO_RFQ.budget);
  const [deliveryBy, setDeliveryBy] = useState(tomorrow9);
  const [location, setLocation] = useState(DEMO_RFQ.location);
  const [items, setItems] = useState<ItemDraft[]>(DEMO_RFQ.items);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [pending, setPending] = useState(false);

  const setItem = (i: number, patch: Partial<ItemDraft>) => setItems((prev) => prev.map((it, j) => (j === i ? { ...it, ...patch } : it)));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const result = validate(RfqCreateSchema, {
      title, category, budget_limit: Number(budget) || 0, currency: "INR",
      delivery_by: deliveryBy ? new Date(deliveryBy).toISOString() : "", delivery_location: location,
      items: items.map((it) => ({ name: it.name, quantity: Number(it.quantity) || 0, unit: it.unit, notes: it.notes || null })),
      supplier_business_ids: [],
    });
    if (!result.success) return setErrors(result.errors);
    setErrors({});
    setPending(true);
    try {
      const rfq = await rfqsApi.create(result.data);
      toast.success("RFQ draft created", { description: `${rfq.title} · POST /rfqs` });
      onCreated(rfq);
    } catch (err) {
      toast.error("Could not create RFQ", { description: errorMessage(err) });
    } finally {
      setPending(false);
    }
  };

  const id = (s: string) => `${idPrefix}-${s}`;
  return (
    <form onSubmit={submit} className="flex flex-col gap-4" data-testid={id("form")} noValidate>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="Title" htmlFor={id("title")} error={errors.title} className="sm:col-span-2">
          <Input id={id("title")} value={title} onChange={(e) => setTitle(e.target.value)} data-testid={id("title-input")} />
        </Field>
        <Field label="Category" htmlFor={id("category")} error={errors.category}>
          <Input id={id("category")} value={category} onChange={(e) => setCategory(e.target.value)} data-testid={id("category-input")} />
        </Field>
        <Field label="Budget limit (₹)" htmlFor={id("budget")} error={errors.budget_limit}>
          <Input id={id("budget")} type="number" min={0} value={budget} onChange={(e) => setBudget(e.target.value)} className="tabular" data-testid={id("budget-input")} />
        </Field>
        <Field label="Deliver by" htmlFor={id("delivery")} error={errors.delivery_by}>
          <Input id={id("delivery")} type="datetime-local" value={deliveryBy} onChange={(e) => setDeliveryBy(e.target.value)} data-testid={id("delivery-input")} />
        </Field>
        <Field label="Delivery location" htmlFor={id("location")} error={errors.delivery_location}>
          <Input id={id("location")} value={location} onChange={(e) => setLocation(e.target.value)} data-testid={id("location-input")} />
        </Field>
      </div>

      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <p className="text-xs font-medium text-slate-300">Line items</p>
          {!compact && (
            <Button type="button" variant="ghost" size="sm" onClick={() => setItems((p) => [...p, { name: "", quantity: "", unit: "kg", notes: "" }])} data-testid={id("add-item-btn")}>
              <Plus /> Add item
            </Button>
          )}
        </div>
        {items.map((it, i) => (
          <div key={i} className="grid grid-cols-[1fr_80px_70px_auto] gap-2" data-testid={id(`item-row-${i}`)}>
            <Input placeholder="Item" value={it.name} onChange={(e) => setItem(i, { name: e.target.value })} aria-invalid={!!errors[`items.${i}.name`]} data-testid={id(`item-name-${i}`)} />
            <Input placeholder="Qty" type="number" value={it.quantity} onChange={(e) => setItem(i, { quantity: e.target.value })} className="tabular" aria-invalid={!!errors[`items.${i}.quantity`]} data-testid={id(`item-qty-${i}`)} />
            <Input placeholder="Unit" value={it.unit} onChange={(e) => setItem(i, { unit: e.target.value })} data-testid={id(`item-unit-${i}`)} />
            <Button type="button" variant="ghost" size="icon" disabled={items.length === 1} onClick={() => setItems((p) => p.filter((_, j) => j !== i))} data-testid={id(`remove-item-${i}`)} aria-label="Remove item">
              <Trash2 />
            </Button>
          </div>
        ))}
        {(errors.items || Object.keys(errors).some((k) => k.startsWith("items."))) && (
          <p className="text-[11px] text-red-300" data-testid={id("items-error")}>{errors.items ?? Object.entries(errors).find(([k]) => k.startsWith("items."))?.[1]}</p>
        )}
      </div>

      <Button type="submit" disabled={pending} className="self-start" data-testid={id("submit-btn")}>
        {pending && <Loader2 className="animate-spin" />} Create RFQ draft
      </Button>
    </form>
  );
}
