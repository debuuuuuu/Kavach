# Kavach — Implementation Status

> **Last Updated:** 2026-12-07 (backend branch update; historical tracker below retained)
> **Repository:** `https://github.com/debuuuuuu/Kavach` (integration branch: `integration/docker-dev`)  
> **Maintainer:** Antigravity (Architecture, Integration, Verification, Status)

This file tracks **verified** implementation progress only. Do not mark any item as complete until code exists, passes checks, and has been verified end-to-end.

## Backend V1 branch update

Branch `backend-v1-commerce` now contains migrations `0002`–`0006`, membership/RBAC and invitations, catalog and policy versions, transactional message outbox, RFQ through human-approved PO services, append-only audit queries, durable hosted buyer/supplier runs, and 12 OAuth-protected MCP tools. The local Supabase PostgreSQL migrations were applied and the branch test suite passed **32 tests** on 2026-12-07, including live buyer-to-supplier order, hosted-agent recovery, and external-agent MCP-to-PostgreSQL transaction tests. MCP tests use the official Python client with a local signed test issuer. REST and MCP contracts are in `docs/api-contract.md`. The legacy status rows below describe the prior integration baseline; production deployment, external authorization-server setup, and Antigravity release review are still pending.

---

## 1. Current Phase

**Phase 0 — Repository Bootstrap & Architecture Alignment: COMPLETE**  
**Phase 1 - Core Schema, Auth, Registries & App Shell: IN PROGRESS**

---

## 2. Completed Setup Artifacts

| Artifact | Status | Notes |
| :--- | :--- | :--- |
| Git repository & branches | Done | `main`, `backend-codex`, `origin/frontend-emergent`; merged on `integration/docker-dev` |
| Project directory skeleton | Done | Established `backend/`, `frontend/`, `supabase/migrations/`, `docs/` |
| `.gitignore` | Done | Excludes `.env*` (except `.env.example`), Python, Node/Next.js, Supabase temp files |
| `.env.example` | Done | Documents backend, Supabase (host & `DOCKER_*` overrides), Gemini/Groq, MCP, and frontend public env vars |
| Docker & Supabase dev environment | Done & Verified | `backend/Dockerfile`, `frontend/Dockerfile`, `docker-compose.yml`, `docker-compose.prod.yml`, `supabase/config.jsonc`, `docs/docker-dev.md` |
| `docs/architecture.md` | Done | Modular monolith architecture, BYOA MCP model, security rules, ownership, risks |
| `docs/api-contract.md` | Done | v1 REST API & Streamable HTTP MCP tool contract |
| `IMPLEMENTATION_STATUS.md` | Done | Live implementation tracker |

---

## 3. Module & Feature Implementation Matrix

### Backend & Database (Owner: **Codex**)

| Module / Component | Path | Status | Notes |
| :--- | :--- | :--- | :--- |
| Supabase SQL migrations & indexes | `supabase/migrations/` | Verified on local Supabase | `0001_initial_schema.sql` applied via `npx supabase start`; 15 tables, constraints, indexes, RLS, and triggers verified by `test_postgres.py` |
| Core app, config, DB & security helpers | `backend/app/core/` | Verified in Docker + live DB | FastAPI, Pydantic settings, asyncpg pool, CORS, error envelope; `GET /api/v1/health` returned `200` (`SELECT 1`) against local Supabase |
| Identity & Trust Layer | `backend/app/modules/identity/` | Verified (live Supabase + API doubles) | `test_postgres_key_lifecycle_and_constraints` passed against local Supabase DB; live GoTrue signup, API-key creation & revocation verified against local Supabase; 9 HTTP tests pass with doubles |
| Business Registry & Discovery | `backend/app/modules/businesses/` | Verified (live Supabase + API doubles) | Live `POST /api/v1/businesses` and `GET /api/v1/businesses` verified against local Supabase; unit/isolation HTTP test passes with doubles |
| Agent Registry & Discovery | `backend/app/modules/agents/` | Verified (live Supabase + API doubles) | Live `POST /api/v1/agents` and `GET /api/v1/agents` verified against local Supabase; unit/isolation HTTP test passes with doubles |
| Communication Gateway | `backend/app/modules/gateway/` | Not Started | Structured commercial message exchange |
| Policy Engine | `backend/app/modules/policy/` | Not Started | Budget limits, round caps, mandatory human PO approval gate |
| Procurement (RFQ, Quotes, Negotiation, POs, Approvals) | `backend/app/modules/procurement/` | Not Started | Core procurement workflow + Buyer/Supplier AI agents |
| Audit Logs | `backend/app/modules/audit/` | Not Started | Append-only audit recording & query API |
| Centralized MCP Gateway (Streamable HTTP) | `backend/app/modules/mcp_gateway/` | Verified (live Supabase smoke + doubles; Claude/Cursor pending) | Canonical `/mcp/` and no-redirect `/mcp` alias; 5 official-client tests pass with persistence doubles, and `app.scripts.mcp_smoke` passed against live Dockerized backend + local Supabase DB |

### Frontend Pages (Owner: **Emergent**)

| Page | Route | Status | Notes |
| :--- | :--- | :--- | :--- |
| Next.js + Tailwind + shadcn/ui shell | `frontend/` | Verified (dev & prod build, typecheck, lint, browser QA) | Merged `bdd92f8` from `origin/frontend-emergent` and stabilized for hybrid demo (`NEXT_PUBLIC_USE_MOCKS=rfqs,quotations,approvals,purchase-orders,policies,audit-logs`). Local `@fontsource/*` fonts + `icon.svg` resolve offline/prod build (`next build` passed) and `favicon` 404. `yarn typecheck` and `yarn lint` pass cleanly. |
| 1. Dashboard | `/` | Hybrid verified (live health & business identity; mock KPIs/activity) | Verified at 1440px, 1366px, and 390px (mobile nav sheet). Shows live backend health (`API 0.1.0`), active business identity (`businessesApi.get`), `"Hybrid · Simulated procurement"` badge, simulated KPIs/approvals/activity, and quick RFQ validation/redirect. |
| 2. Business Network | `/network` | Live verified (Supabase/FastAPI) | Verified live demo business (`Kavach Demo Supplies 464e0723`), search/category/location filters, detail sheet (long-email wrapping fixed), and live profile `PATCH`. |
| 3. Agent Registry | `/agents` | Live verified (Supabase/FastAPI) | Fixed `limit=200` -> `100` backend constraint (`422` fix). Verified live supplier agent, role filters, detail sheet, live agent registration (`POST`), and activate/deactivate toggle (`PATCH`). |
| 4. Procurement | `/procurement` | Simulated verified (mock router) | Clearly marked with `Simulated mode` banner. Verified RFQ form validation/creation, supplier dispatch, comparison view, and PO tab with active demo `business_id` matching (`db.ts`/`router.ts`). |
| 5. Approvals | `/approvals` | Simulated verified (mock router) | Clearly marked with `Simulated mode` banner. Verified guardrail policy validation/save, status filters, and approval dialog flow. |
| 6. Agent Integrations | `/integrations` | Live verified (Supabase/FastAPI) | Verified live scoped API key list, disposable key creation, one-time reveal dialog, live revocation (`POST .../revoke`), MCP endpoint URL (`http://localhost:8000/mcp/`), and client configuration snippets. |
| 7. Activity and Audit | `/audit` | Simulated verified (mock router) | Clearly marked with `Simulated mode` banner. Verified audit table, action filter, JSON payload viewer dialog, and live CSV/JSON file exports. |

> Frontend status: `yarn typecheck`, `yarn lint`, production Docker build (`docker compose -f docker-compose.prod.yml --env-file .env.example build frontend`), warm route HTTP `200` checks across all 7 routes, and authenticated Playwright browser QA (desktop 1440px/1366px and mobile 390px; zero overflow, zero page/console errors, zero HTTP >= 400 responses) all passed. Procurement, policy, approval, and audit modules intentionally remain on the frontend mock router until backend endpoints are implemented.

### QA, Integration & Deployment (Owner: **Antigravity**)

| Workstream | Path | Status | Notes |
| :--- | :--- | :--- | :--- |
| Docker development & production builds | `docker-compose.yml`, `docker-compose.prod.yml`, `backend/Dockerfile`, `frontend/Dockerfile` | Verified (dev & prod frontend build) | Dev stack runs healthy (`backend:8000`, `frontend:3000`); `docker compose -f docker-compose.prod.yml --env-file .env.example build frontend` succeeded (`next build` in `42.77s`, static export with local `@fontsource/*` fonts and offline `prod-deps`). |
| Backend unit & PostgreSQL integration tests | `backend/tests/` | Passed (`19 passed` in `4.11s`) | Executed inside `kavach-backend-dev`: 17 tests using persistence doubles (12 in `test_api.py` + 5 in `test_mcp_client.py`) and 2 live PostgreSQL integration tests (`test_postgres.py`) against migrated local Supabase (unchanged since no `backend/` code changed). |
| Frontend static & browser QA | `frontend/`, Playwright QA suite | Passed (`typecheck`, `lint`, `build`, all 7 pages) | `yarn typecheck`, `yarn lint` (`✔ No ESLint warnings or errors`), prod `next build`, all 7 routes HTTP `200`, and authenticated Chrome/Playwright walkthrough across all 7 pages passed with 0 overflow, 0 console/page errors, and 0 HTTP >= 400 errors. |
| External MCP client verification (BYOA) | `backend/tests/test_mcp_client.py`, `backend/app/scripts/mcp_smoke.py` | Official Python MCP SDK verified; HTTP `/mcp` & `/mcp/` verified | `app.scripts.mcp_smoke` passed on both `/mcp/` and `/mcp` with a real scoped business key against local Supabase; unauthenticated `POST /mcp` and `POST /mcp/` both return `401` without redirect; Claude Desktop (HTTPS) and Cursor client checks remain pending. |

---

## 4. MVP Acceptance Criteria Checklist (4 / 10 Verified Live via Backend/MCP/UI; 6 Simulated in Frontend Demo)

- [x] 1. Business registration *(verified via live backend & authenticated UI `/network` against local Supabase)*
- [x] 2. Agent registration *(verified via live backend & authenticated UI `/agents` against local Supabase)*
- [x] 3. Business and agent discovery *(verified via REST, MCP `discover_businesses` / `discover_agents`, and authenticated UI against local Supabase)*
- [x] 4. External MCP-compatible agent connection *(verified via official Python MCP SDK `app.scripts.mcp_smoke` on `/mcp/` & `/mcp` and live API key management in UI `/integrations`; Claude Desktop / Cursor client tests pending)*
- [ ] 5. RFQ creation and sending *(backend pending; simulated UI flow verified)*
- [ ] 6. Supplier quotation submission *(backend pending; simulated UI flow verified)*
- [ ] 7. Quotation comparison *(backend pending; simulated UI flow verified)*
- [ ] 8. Policy-controlled negotiation *(backend pending; simulated UI flow verified)*
- [ ] 9. Human approval *(backend pending; simulated UI flow verified)*
- [ ] 10. Purchase-order creation and audit record *(backend pending; simulated UI flow verified)*

---

## 5. Immediate Next Tasks

### Next Backend Tasks (Codex)
1. Implement Policy Engine (`backend/app/modules/policy/`) and Communication Gateway (`backend/app/modules/gateway/`).
2. Implement Procurement workflow routes & agents (`backend/app/modules/procurement/`: RFQs, quotations, comparison, policy-bounded negotiation, human approvals, purchase orders) and Audit Log query routes (`backend/app/modules/audit/`).
3. Expand MCP Gateway tools for RFQ/quotation/negotiation/approval workflows per `docs/api-contract.md`.

### Next Frontend Tasks (Emergent / Integration)
1. *(Done)* Configured ESLint (`yarn lint`), resolved `next/font/google` (`Newsreader`) via `@fontsource/*`, configured hybrid demo mocks + Supabase Auth session QA, and verified production `next build` + responsive browser QA.
2. *(Done)* Added `SessionDialog` (Supabase email/password sign-in/up + Session JWT input + workspace switch + sign-out), `AuthRequiredNotice`, and auth-gated live queries (`useSession` + `enabled`) so unauthenticated browser loads produce zero `401` console errors.
3. Flip `NEXT_PUBLIC_USE_MOCKS=false` module-by-module once Codex ships backend endpoints for RFQs, quotations, approvals, purchase orders, policies, and audit logs.
4. Validate Claude Desktop (over HTTPS with `MCP_PUBLIC_URL`) and Cursor MCP client configurations documented in `docs/MCP_CONNECTION.md`.
