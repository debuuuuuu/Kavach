# Kavach — Frontend

Next.js App Router frontend for the Kavach Open Agentic Commerce Network. Owned by **Emergent**. See `docs/architecture.md` and `docs/api-contract.md` for how the system fits together.

## Stack

Next.js 15 (App Router) · TypeScript · Tailwind CSS · shadcn/ui (Radix primitives) · Lucide React · Framer Motion · Zod · Sonner (toasts).

### Visual theme ("tactile paper")

Light warm paper background, white cards, ink-black pill buttons, neon lime (`#DFFF3A`) and coral accents, candy status pills, Newsreader serif display headlines, Plus Jakarta Sans UI, JetBrains Mono for IDs/keys. Tokens live in `src/app/globals.css` (CSS variables) and `tailwind.config.ts`. Note: the Tailwind `slate`, `sky`, `emerald`, `amber`, `red` and `indigo` scales are **remapped** in `tailwind.config.ts` to the light palette (`text-slate-100` = strongest ink, `bg-slate-900` = paper), so prefer the semantic names (`ink`, `paper`, `lime`, `coral`, `zinc-*`) in new code.

## Getting started

```bash
cd frontend
yarn install
cp .env.example .env.local   # adjust values
yarn dev                      # http://localhost:3000
yarn typecheck                # tsc --noEmit
yarn build                    # production build
```

### Environment variables

| Variable | Purpose |
| :-- | :-- |
| `NEXT_PUBLIC_API_BASE_URL` | REST base URL, e.g. `http://localhost:8000/api/v1` |
| `NEXT_PUBLIC_MCP_ENDPOINT` | Streamable HTTP MCP URL shown on the Integrations page |
| `NEXT_PUBLIC_USE_MOCKS` | `true` = every endpoint mocked · `false` = every endpoint live · comma list (e.g. `rfqs,quotations,approvals,purchase-orders,api-keys`) = only those resources mocked |
| `NEXT_PUBLIC_BUSINESS_ID` | Business sent as `X-Business-Id` (fallback: the mock business) |

If `NEXT_PUBLIC_API_BASE_URL` is empty, everything is mocked. Never put secrets in `NEXT_PUBLIC_*` variables.

## Pages

| Route | Page | Endpoints used |
| :-- | :-- | :-- |
| `/` | Dashboard: KPIs, quick RFQ launch, active RFQs, pending approvals, recent audit | `GET /rfqs`, `GET /approvals`, `GET /agents`, `GET /purchase-orders`, `GET /audit-logs`, `POST /rfqs` |
| `/network` | Business Network: your profile + edit, discovery search/filters, register, detail sheet | `GET/POST /businesses`, `GET/PATCH /businesses/{id}`, `GET /agents?business_id=` |
| `/agents` | Agent Registry: filters, register hosted/external MCP agent, activate/deactivate, detail | `GET/POST /agents`, `GET/PATCH /agents/{id}` |
| `/procurement` | RFQ workspace: outbound/inbound, create, send, quotation comparison, negotiate, auto-negotiate, rounds, request approval, submit quotation (inbound), purchase orders | `/rfqs*`, `/quotations/*`, `GET /purchase-orders` |
| `/approvals` | Approval queue, policy guardrail summary, negotiation history, approve/reject, policy editor | `GET /approvals`, `POST /approvals/{id}/approve|reject`, `GET/PUT /policies`, `GET /quotations/{id}/negotiations` |
| `/integrations` | MCP endpoint, scoped API keys (create, one-time reveal, revoke), Claude/Python/TypeScript/cURL snippets, MCP tool list | `GET/POST /businesses/{id}/api-keys`, `POST …/revoke` |
| `/audit` | Filterable, paginated audit log, payload viewer, CSV/JSON export (client-side) | `GET /audit-logs` |

## Structure

```text
src/
├── app/                      # Routes (thin server components that render views)
├── components/
│   ├── ui/                   # shadcn/ui primitives (button, dialog, select, table, …)
│   ├── layout/               # App shell, sidebar, topbar, nav config
│   ├── shared/               # PageHeader, StatusBadge, KpiCard, states, filters, copy/code
│   └── <domain>/             # dashboard, network, agents, procurement, approvals, integrations, audit
└── lib/
    ├── api/client.ts         # Central fetch client: auth headers, error envelope, Zod response validation
    ├── api/endpoints.ts      # One typed function per contract endpoint (businessesApi, rfqsApi, …)
    ├── schemas/              # Zod schemas + inferred TS types per domain
    ├── mocks/                # MOCK ONLY: in-memory fixtures (db.ts) and contract router (router.ts)
    ├── hooks/                # useApi / useMutation / useDebounced
    ├── config.ts             # Env parsing + per-resource mock switch
    ├── session.ts            # Bearer token + X-Business-Id source
    ├── forms.ts              # Zod → field error helper
    ├── format.ts             # INR, date and label formatting
    └── mcp.ts                # Contract MCP tool list + client snippets
```

### Rules followed

- UI components never call `fetch`; they call `lib/api` functions only.
- Every request body is validated with Zod before sending; every response is validated against its schema (mismatches raise `INVALID_RESPONSE`).
- Errors follow the contract envelope `{ error: { code, message, details } }` and surface as `ApiError`.
- Mock code lives only in `lib/mocks` and is loaded lazily by the client when a resource is mocked. It implements **only** the routes in `docs/api-contract.md`; unknown routes return 404.
- No backend endpoints were invented. The audit export is done client-side from `GET /audit-logs`.

## Contract assumptions (need backend confirmation)

The contract does not fully specify these response shapes, so the frontend schemas assume them. They are tolerant (`nullish` / extra string values) and should be confirmed in `docs/api-contract.md`:

1. All list endpoints return `{ items, total }` (contract states this for `GET /businesses` only). `GET …/api-keys` also accepts a bare array.
2. `Rfq`: `id, business_id, status, recipients[{business_id, business_name?, status?}], quotation_count?, created_at` plus the create body fields.
3. `Quotation`: `id, rfq_id, supplier_business_id, supplier_business_name?, status, created_at` plus the submit body fields.
4. `GET /rfqs/{id}/comparison` → `{ rfq_id, budget_limit, currency, recommended_quotation_id, rows[{ quotation_id, supplier_business_id, supplier_name, rank, total_price, unit_price, within_budget, budget_delta, available_quantity, fulfils_quantity, delivery_eta, meets_deadline, score }] }`.
5. `POST /quotations/{id}/negotiate` returns the created negotiation round; rounds are `{ id, quotation_id, round_number, actor_type, actor_name?, action, proposed_price?, message?, policy_decision?, created_at }`.
6. `POST /rfqs/{id}/auto-negotiate` → `{ quotation_id, outcome, final_price, rounds[] }`.
7. `Approval`: `{ id, quotation_id, rfq_id?, rfq_title?, supplier_business_name?, amount, currency, status, policy_checks[{rule, passed, detail?}], requested_by?, requested_at, decided_at?, decided_by?, comment?, reason?, purchase_order_id? }`. Approve/reject return the updated approval.
8. `PurchaseOrder`: `{ id, po_number?, rfq_id, quotation_id, approval_id, buyer_business_id, supplier_business_id, supplier_business_name?, total_amount, currency, status, audit_log_id?, created_at }`.
9. `AuditLog`: `{ id, business_id, actor_type, actor_id?, actor_name?, action, resource_type, resource_id?, outcome?, metadata, created_at }`.
10. Agent `status` is `active | inactive`.

## Not yet implemented

- Sign-in (Supabase JWT). `lib/session.ts` reads `{ accessToken, businessId }` from `localStorage["kavach.session"]`; a login flow will populate it.
- Switching between several businesses for one user.
