# Kavach — API & MCP Contract (v1 Baseline)

> **Status:** Health, API-key management, business registry, agent registry, and the four read-only MCP tools below are implemented. The integration branch previously verified the migrated local Supabase stack and MCP smoke client. Membership discovery is covered by API tests; its PostgreSQL integration test requires a local migrated database and has not run in this branch's current environment. Claude Desktop (public HTTPS) and Cursor client compatibility, live authenticated frontend/backend UI flows, and the remaining procurement/policy/gateway/audit endpoints remain pending.
> **Base URL (REST):** `/api/v1`  
> **MCP Endpoint (Streamable HTTP):** `/mcp/` (canonical; `/mcp` is an authenticated alias without redirect)

---

## 1. Conventions & Authentication

### 1.1 Content Type & Error Envelope
- All REST request and response bodies use `application/json` (UTF-8).
- Timestamps use ISO-8601 UTC (`2026-12-06T12:00:00Z`).
- Currency amounts use decimal strings or numeric minor/major units explicitly paired with `currency` (default `"INR"`).
- Standard error response:

```json
{
  "error": {
    "code": "POLICY_APPROVAL_REQUIRED",
    "message": "Purchase order creation requires human approval.",
    "details": {}
  }
}
```

### 1.2 Authentication Modes
1. **Business User / Dashboard Session (`Authorization: Bearer <supabase_jwt>`; `X-Business-Id: <uuid>` for business-scoped operations):**
   - Used by the Next.js frontend for business owners/operators.
   - Backend verifies JWT signature/claims and verifies the user belongs to `X-Business-Id`.
   - `GET /me/businesses` and initial `POST /businesses` use the verified JWT without a selected business or `X-Business-Id`.
2. **Scoped Business API Key (`Authorization: Bearer kav_<prefix>_<secret>`):**
   - Used by external MCP-compatible agents (BYOA) and programmatic agent clients.
   - Backend extracts `<prefix>`, verifies the HMAC-SHA256 digest, checks that the key is unrevoked and either unexpired or configured without expiration, binds `business_id` from the key record, and enforces required permission scopes.

### 1.3 Permission Scopes
- `businesses:read`, `businesses:write`
- `agents:read`, `agents:write`
- `policies:read`, `policies:write`
- `rfqs:read`, `rfqs:write`
- `quotations:read`, `quotations:write`
- `negotiations:write`
- `approvals:read`, `approvals:decide`
- `orders:read`
- `audit:read`
- `mcp:invoke`

---

## 2. REST Endpoints (`/api/v1`)

### 2.1 Health
- `GET /health` — Public liveness/readiness check (`{ "status": "ok", "version": "0.1.0" }`).
  - Returns `503 DATABASE_UNAVAILABLE` when the PostgreSQL connection is unavailable.

### 2.2 Business Registry & Discovery (`businesses`)
- `GET /me/businesses` — List all business workspaces linked to the authenticated Supabase user.
  - Requires `Authorization: Bearer <supabase_jwt>`; no `X-Business-Id`, request body, or user ID is required. Business API keys cannot call this route.
  - The backend derives the user ID from the verified JWT and joins `business_memberships` to `businesses`; supplied business or user IDs do not change the result.
  - Returns `200` with all memberships, or `{ "items": [], "total": 0 }` when the user has none:
    ```json
    {
      "items": [{
        "id": "business-uuid",
        "name": "Example Restaurant",
        "category": "restaurant",
        "description": "Restaurant description",
        "location": "Pune, Maharashtra",
        "contact_email": "owner@example.com",
        "capabilities": ["food service"],
        "verification_status": "pending",
        "created_at": "2026-12-06T10:00:00Z"
      }],
      "total": 1
    }
    ```
- `POST /businesses` — Register a new business.
  - Body: `{ "name", "category", "description", "location", "contact_email", "capabilities": [] }`
  - Returns `201`: Business record (`id`, `name`, `category`, `location`, `verification_status`, `created_at`).
- `GET /businesses` — Discover businesses.
  - Query params: `q`, `category`, `location`, `capability`, `limit`, `offset`
  - Returns `200`: `{ "items": [...], "total": 0 }`
- `GET /businesses/{business_id}` — Retrieve business profile.
- `PATCH /businesses/{business_id}` — Update own business profile (tenant-scoped).

### 2.3 Identity & Scoped API Keys (`identity`)
- `POST /businesses/{business_id}/api-keys` — Create a scoped API key (user session only).
  - Body: `{ "name", "scopes": ["mcp:invoke", "rfqs:read", ...], "expires_in_days": 30 }`
  - Returns `201`: `{ "id", "name", "prefix", "scopes", "expires_at", "plaintext_key" }` *(plaintext shown once only)*.
- `GET /businesses/{business_id}/api-keys` — List API keys (never returns plaintext or hash; returns `id`, `name`, `prefix`, `scopes`, `expires_at`, `revoked_at`, `last_used_at`).
- `POST /businesses/{business_id}/api-keys/{key_id}/revoke` — Revoke an API key immediately.
  - Returns `204` for an owned key, including a retry after successful revocation. An unknown key or a key that belongs to a different business returns `404` once membership in the requested business has been verified.

All three key-management endpoints require a dashboard session and verified membership in the business in the path. An omitted or `null` `expires_in_days` creates a key without expiration. The creation response uses `Cache-Control: no-store`.

### 2.4 Agent Registry & Discovery (`agents`)
- `POST /agents` — Register an agent as a discoverable business representative.
  - Body: `{ "name", "role": "buyer" | "supplier" | "hybrid", "hosting_mode": "hosted" | "external_mcp", "description", "categories": [], "capabilities": [], "endpoint_url": null }`
  - Returns `201`: Agent record (`id`, `business_id`, `name`, `role`, `hosting_mode`, `status`, `created_at`).
- `GET /agents` — Discover agents across the network.
  - Query params: `business_id`, `role`, `category`, `capability`, `status`, `q`
- `GET /agents/{agent_id}` — Retrieve agent details.
- `PATCH /agents/{agent_id}` — Update/activate/deactivate own agent.

### 2.5 Policy Engine (`policy`)
- `GET /policies` — Retrieve active policy configuration for the authenticated business.
- `PUT /policies` — Update business policy rules (human operator only).
  - Body:
    ```json
    {
      "max_auto_rfq_budget": 10000,
      "max_auto_negotiation_budget": 2000,
      "max_negotiation_rounds": 3,
      "require_human_po_approval": true,
      "require_human_payment_approval": true,
      "allowed_categories": ["produce", "groceries"]
    }
    ```

### 2.6 Procurement — RFQs (`procurement`)
- `POST /rfqs` — Create a draft RFQ (or AI-assisted structured RFQ from natural language prompt).
  - Body:
    ```json
    {
      "title": "Onions - 50 kg",
      "category": "produce",
      "budget_limit": 2000,
      "currency": "INR",
      "delivery_by": "2026-12-07T09:00:00Z",
      "delivery_location": "Bengaluru",
      "items": [
        { "name": "Red Onions", "quantity": 50, "unit": "kg", "notes": "Grade A" }
      ],
      "supplier_business_ids": []
    }
    ```
- `GET /rfqs` — List RFQs owned by or sent to the authenticated business (`direction=outbound|inbound`).
- `GET /rfqs/{rfq_id}` — Get RFQ details, recipients, and current state.
- `POST /rfqs/{rfq_id}/send` — Dispatch RFQ via Communication Gateway to selected/discovered suppliers (runs Policy Engine check).
  - Body: `{ "supplier_business_ids": ["..."] }`

### 2.7 Procurement — Quotations & Comparison (`procurement`)
- `POST /rfqs/{rfq_id}/quotations` — Submit a supplier quotation for an RFQ (authenticated as supplier business).
  - Body:
    ```json
    {
      "supplier_agent_id": "...",
      "total_price": 2150,
      "currency": "INR",
      "available_quantity": 50,
      "delivery_eta": "2026-12-07T08:00:00Z",
      "valid_until": "2026-12-06T22:00:00Z",
      "terms": "Cash on delivery or UPI upon inspection",
      "items": [
        { "name": "Red Onions", "quantity": 50, "unit": "kg", "unit_price": 43 }
      ]
    }
    ```
- `GET /rfqs/{rfq_id}/quotations` — List quotations for an RFQ (buyer sees all received; supplier sees own).
- `GET /rfqs/{rfq_id}/comparison` — Structured comparison matrix ranking quotations by budget compliance, unit price, availability, and delivery ETA.

### 2.8 Procurement — Policy-Controlled Negotiation (`procurement`)
- `POST /quotations/{quotation_id}/negotiate` — Submit a negotiation counteroffer or response round (validated by Policy Engine against `max_auto_negotiation_budget` and `max_negotiation_rounds`).
  - Body: `{ "proposed_price": 1950, "message": "Can confirm 50 kg order immediately at ₹1,950.", "action": "counter" | "accept" | "reject" }`
- `POST /rfqs/{rfq_id}/auto-negotiate` — Trigger Buyer Agent to negotiate selected quotation(s) within policy bounds.
- `GET /quotations/{quotation_id}/negotiations` — Retrieve negotiation round history.

### 2.9 Human Approvals (`procurement` + `policy`)
- `POST /quotations/{quotation_id}/request-approval` — Submit agreed quotation for human approval (creates pending approval record).
- `GET /approvals` — List approval requests for the authenticated business (`status=pending|approved|rejected`).
- `POST /approvals/{approval_id}/approve` — Human operator approves purchase; atomically triggers Purchase Order creation and audit log entry.
  - Body: `{ "comment": "Approved within ₹2,000 budget" }`
- `POST /approvals/{approval_id}/reject` — Human operator rejects purchase with reason; logs audit entry.
  - Body: `{ "reason": "Delivery window too late" }`

### 2.10 Purchase Orders (`procurement`)
- `GET /purchase-orders` — List Purchase Orders for the authenticated business (as buyer or supplier).
- `GET /purchase-orders/{po_id}` — Retrieve full Purchase Order record (linked RFQ, quotation, approval ID, and audit reference).

### 2.11 Audit Logs (`audit`)
- `GET /audit-logs` — Query business-scoped audit events.
  - Query params: `action`, `resource_type`, `actor_type`, `from`, `to`, `limit`, `offset`

---

## 3. Centralized Remote MCP Server Contract (`/mcp/`)

- **Transport:** MCP **Streamable HTTP** via Official Python MCP SDK.
- **Authentication:** Mandatory `Authorization: Bearer kav_<prefix>_<secret>` header. Unauthenticated requests return `401 Unauthorized`.
- **Lifecycle:** Authentication is required on initialization, initialized notification, tool listing, and tool calls. The server uses the official Python MCP SDK's stateless Streamable HTTP transport.
- **Scope & Policy Enforcement:** Every MCP tool execution binds `business_id` from the verified API key, enforces required scopes, validates inputs as untrusted data, and writes an `audit_logs` record.

### Initial MCP Tools (MVP)

| Tool Name | Required Scope | Description |
| :--- | :--- | :--- |
| `discover_businesses` | `mcp:invoke` + `businesses:read` | Search businesses by category, location, capability, or name (implemented) |
| `discover_agents` | `mcp:invoke` + `agents:read` | Search active agents by role, category, or capability (implemented) |
| `get_business_profile` | `mcp:invoke` + `businesses:read` | Get a business profile by ID (implemented) |
| `get_agent_capabilities` | `mcp:invoke` + `agents:read` | Get registered capabilities and owning business for an agent (implemented) |
| `create_rfq` | `rfqs:write` | Create a structured RFQ for the authenticated business |
| `send_rfq` | `rfqs:write` | Dispatch an RFQ to target supplier businesses (policy-checked) |
| `list_rfqs` | `rfqs:read` | List outbound or inbound RFQs for the authenticated business |
| `submit_quotation` | `quotations:write` | Submit a quotation on behalf of a supplier business for an inbound RFQ |
| `compare_quotations` | `quotations:read` | Return ranked quotation comparison for an RFQ |
| `negotiate_quotation` | `negotiations:write` | Propose a policy-bounded counteroffer or acceptance on a quotation |
| `request_po_approval` | `orders:read` | Queue an agreed quotation for mandatory human approval (never bypasses human gate) |
| `get_audit_logs` | `audit:read` | Query recent audit trail entries for the authenticated business |
