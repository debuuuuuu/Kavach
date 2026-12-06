# Kavach V1 backend contract

Base URL: `/api/v1`. JSON requests and responses. Standard error: `{"error":{"code":"...","message":"...","details":{}}}`. Mutating procurement and agent-run requests accept `Idempotency-Key` (up to 200 characters); callers should supply it for safe retries. IDs are UUIDs; amounts are nonnegative decimal values paired with ISO 4217 currency. List routes support pagination.

## Authentication and authorization

- Dashboard REST calls use a Supabase access token plus `X-Business-Id` for business-scoped routes. The server verifies the user against GoTrue and checks an active membership.
- Programmatic REST calls may use a `kav_` business API key with explicit scopes. Keys are hashed, can expire or be revoked, and are bound to one business.
- Remote MCP calls use **OAuth access tokens** issued for `MCP_PUBLIC_URL`. `kav_` keys and ordinary Supabase dashboard JWTs are rejected at `/mcp/`. Configure `MCP_OAUTH_ISSUER`, `MCP_OAUTH_JWKS_URL`, and `MCP_PUBLIC_URL`. The authorization server must support OAuth 2.1 authorization code with PKCE, resource indicators, and signed JWT access tokens containing `iss`, `aud`, `exp`, `iat`, `sub`, `business_id`, and space-delimited `scope`. External agents additionally carry `agent_id` and must be active `external_mcp` agents. Human subjects must have active local membership.
- MCP Protected Resource Metadata: `GET /.well-known/oauth-protected-resource/mcp`. Missing/invalid tokens receive `401` with `WWW-Authenticate: Bearer resource_metadata="..."`; insufficient scopes receive `403` with an authorization challenge. No OAuth issuer means MCP fails closed with `503`.
- Core scopes: `businesses:read/write`, `agents:read/write`, `catalog:read/write`, `policies:read/write`, `rfqs:read/write`, `quotations:read/write`, `negotiations:write`, `approvals:read/decide`, `orders:read`, `audit:read`, `mcp:invoke`. `approvals:decide` is only accepted from a verified human dashboard session.

## REST routes

| Routes | Purpose and authorization |
| --- | --- |
| `GET /health` | Database readiness. |
| `GET /me/businesses`; `POST /businesses`; `GET /businesses`; `GET/PATCH /businesses/{id}` | Membership discovery, registration, public discovery and profile editing. |
| `GET /businesses/{id}/memberships`; `PATCH /businesses/{id}/memberships/{member_id}`; `POST /businesses/{id}/memberships/{member_id}/revoke`; `GET/POST /businesses/{id}/invitations`; `POST /invitations/accept`; `POST /businesses/{id}/invitations/{invitation_id}/revoke` | Owner/admin invite and membership lifecycle, role changes, last-owner protection. Roles: owner, admin, procurement_manager, agent_manager, viewer. |
| `GET/POST /businesses/{id}/api-keys`; `POST /businesses/{id}/api-keys/{key_id}/revoke` | Owner/admin scoped REST credentials. |
| `GET/POST /agents`; `GET/PATCH /agents/{id}` | Agent registry and discovery. |
| `POST/GET /agents/{id}/configurations`; `POST /agents/{id}/runs`; `GET /agents/runs/{run_id}`; `POST /agents/runs/{run_id}/cancel` | Hosted agent configuration versions and durable runs. Runs are queued, running, completed, failed or cancelled. |
| `GET/POST /businesses/{id}/catalog`; `PATCH /businesses/{id}/catalog/{item_id}` | Supplier SKU, price, capacity, available quantity, MOQ and regions. |
| `GET /policies`; `GET /policies/versions/{version}`; `PUT /policies`; `POST /policies/evaluate` | Active/immutable policy versions and deterministic decisions. |
| `POST/GET /rfqs`; `GET/PATCH /rfqs/{id}`; `POST /rfqs/{id}/send`; `POST /rfqs/{id}/cancel` | Buyer draft, policy-checked dispatch, supplier inbound listing (`direction=inbound`), cancellation. |
| `POST/GET /rfqs/{id}/quotations`; `GET/PATCH /quotations/{id}`; `POST /quotations/{id}/withdraw`; `GET /rfqs/{id}/comparison` | Supplier quotes and deterministic ranking. Item totals must equal quote total. |
| `POST /quotations/{id}/negotiate`; `GET /quotations/{id}/negotiations` | Policy-bounded counter, accept, reject rounds. |
| `POST /quotations/{id}/request-approval`; `GET /approvals`; `POST /approvals/{id}/approve`; `POST /approvals/{id}/reject` | Human purchase decision. Approval creates the PO in the same database transaction. |
| `GET /purchase-orders`; `GET /purchase-orders/{id}`; `GET /audit-logs` | Tenant-scoped order and audit retrieval. |

OpenAPI at `/openapi.json` is the field-level REST schema. Versioned commercial payloads live in `backend/app/modules/gateway/schemas.py`; their envelope has message type, schema version, correlation ID, idempotency key, status and retry metadata. The outbox worker validates and acknowledges deliveries into the shared durable inbox; terminal failures go to dead letter.

## MCP tools

The Streamable HTTP endpoint is `/mcp/` (`/mcp` is an alias). Every tool also needs `mcp:invoke`.

| Tool | Additional scope |
| --- | --- |
| `discover_businesses`, `get_business_profile` | `businesses:read` |
| `discover_agents`, `get_agent_capabilities` | `agents:read` |
| `create_rfq`, `send_rfq` | `rfqs:write` |
| `list_rfqs` | `rfqs:read` |
| `submit_quotation` | `quotations:write` |
| `compare_quotations` | `quotations:read` |
| `negotiate_quotation` | `negotiations:write` |
| `request_po_approval` | `rfqs:write` |
| `get_audit_logs` | `audit:read` |

The transactional tools invoke the same domain services as REST and require a caller-generated `idempotency_key` for writes. They cannot approve a PO. See [MCP connection guide](MCP_CONNECTION.md) for token setup.
