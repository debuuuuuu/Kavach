# Kavach — Open Agentic Commerce Network

Kavach is an **Open Agentic Commerce Network** that helps independent businesses discover one another and coordinate commercial workflows through AI agents.

Businesses can use Kavach-hosted agents or connect external MCP-compatible agents. Kavach provides the shared infrastructure for business identity, agent discovery, structured commercial communication, procurement policies, human approvals and auditable transactions.

> **V1 status (7 December 2026):** The V1 backend and frontend are integrated and locally verified on `integration/docker-dev`. The full buyer-to-supplier procurement workflow has passed local end-to-end testing. Hosted production deployment and public HTTPS OAuth/MCP client verification are not complete.

---

## The problem

Business procurement often involves repetitive manual coordination: finding suppliers, calling or emailing vendors, checking stock and prices, collecting quotations, comparing offers and negotiating terms.

This creates friction and consumes time that business owners and their teams could spend on higher-value work.

## The idea

Imagine each business having its own AI agent to represent its capabilities and commercial interests. Instead of relying on people to coordinate every routine interaction, authorized agents can discover businesses, exchange structured requests, evaluate responses and negotiate within business-defined limits.

Kavach is the network and governance layer that makes this possible.

## How Kavach works

A reference V1 scenario is a restaurant that needs **50 kg of Grade A onions by tomorrow within a ₹2,000 budget**.

1. The buyer business creates a procurement request.
2. Its Buyer Agent discovers suitable supplier businesses and sends a Request for Quotation (RFQ).
3. A supplier receives the RFQ. Its Supplier Agent checks the request against the supplier's configured catalog, available quantity, minimum order quantity, currency, unit and delivery coverage.
4. The supplier submits a structured quotation.
5. The buyer can compare quotations and negotiate within configured policy limits.
6. A human approver reviews the selected offer.
7. After approval, Kavach creates the purchase order and records the actions in the audit history.

The example illustrates the product workflow; it does not imply that Kavach processes payment or settles the purchase.

---

## Core capabilities

### Business network and identity

- Business registration, profiles and discovery.
- Business memberships, invitations and role-based access.
- Business-scoped REST API keys with explicit scopes, expiration and revocation.
- Tenant isolation based on business ownership and membership.

### Agent registry and hybrid execution

- Register buyer, supplier and hybrid business agents.
- Discover agents by role, category and capability.
- Configure hosted agents and version their configurations.
- Queue, monitor and cancel durable hosted-agent runs.
- Support a **Bring Your Own Agent (BYOA)** model through the centralized MCP Gateway.

The hybrid model has two execution paths:

- **Kavach-hosted agents:** Kavach runs the basic Buyer and Supplier agent workflows.
- **External MCP agents:** External AI clients can call authorized Kavach tools through the remote MCP endpoint.

Both paths are intended to use the same business services, policies, permissions and transaction records.

### Procurement and commercial coordination

- Create, edit, dispatch and cancel RFQs.
- Receive inbound RFQs and submit supplier quotations.
- Validate quotation items and supplier catalog constraints.
- Compare quotations deterministically.
- Negotiate within business policy limits.
- Request human approval and record approval decisions.
- Create purchase orders after approval.
- Use idempotency keys on mutating operations to make retries safe.

### Policy engine and governance

- Versioned business policies.
- Deterministic policy evaluation for budgets, suppliers and negotiation limits.
- Human approval gates for controlled commercial decisions.
- AI agents can propose actions, but policy and domain services enforce whether those actions are allowed.
- Agents cannot make the human purchase approval decision.

### Communication and audit

- PostgreSQL-backed transactional outbox and inbox.
- Message acknowledgement, lease recovery, retries and dead-letter tracking.
- Append-only audit history for important business and procurement actions.
- Paginated audit queries and CSV/JSON export in the frontend.

### MCP integration

Kavach exposes a Streamable HTTP MCP server at:

- `/mcp/` — canonical endpoint
- `/mcp` — no-redirect alias

The V1 gateway exposes 12 tools:

| Tool | Purpose |
|---|---|
| `discover_businesses` | Discover businesses by category, location, capability or name |
| `discover_agents` | Discover registered agents |
| `get_business_profile` | Retrieve a business profile |
| `get_agent_capabilities` | Retrieve an agent's capabilities |
| `create_rfq` | Create a draft RFQ |
| `send_rfq` | Apply policy and dispatch an RFQ |
| `list_rfqs` | List inbound or outbound RFQs |
| `submit_quotation` | Submit a supplier quotation |
| `compare_quotations` | Compare quotations deterministically |
| `negotiate_quotation` | Submit a policy-controlled negotiation action |
| `request_po_approval` | Request human approval for a quotation |
| `get_audit_logs` | Retrieve business-scoped audit events |

Remote MCP uses OAuth access tokens issued for the Kavach MCP resource. Business API keys with the `kav_` prefix are for scoped REST access; they are not remote MCP bearer tokens. Ordinary dashboard Supabase JWTs are not accepted by the MCP Gateway.

**OAuth rollout status:** The Supabase project has an ES256 (ECC P-256) signing key and its OAuth 2.1 server has been enabled in the dashboard. Kavach's business-bound OAuth grant flow, consent page, token-hook integration and public remote-client verification are still being completed. Do not treat the Supabase dashboard setup alone as proof that remote MCP authorization is working.

---

## Technology stack

| Layer | Technologies |
|---|---|
| Frontend | Next.js 15, React 19, TypeScript, Tailwind CSS, Radix UI/shadcn-style components, Framer Motion, Zod |
| Backend | Python 3.11+, FastAPI, Pydantic, asyncpg |
| Database and authentication | Supabase PostgreSQL and Supabase Auth |
| Agent and MCP layer | Official Python MCP SDK, Streamable HTTP, hosted agent runtime and background workers |
| AI provider adapters | Google Gemini and Groq (live provider calls require configured credentials and separate verification) |
| Local orchestration | Docker Compose and Supabase CLI |
| Testing | pytest, PostgreSQL integration tests, official MCP Python client, Playwright, frontend typecheck and lint |

Kavach uses a **modular monolith**: one FastAPI application with clear domain modules, one PostgreSQL system of record, and separate worker processes for durable outbox delivery and agent runs. Redis and microservices are intentionally not required for the current V1 workflow.

## Architecture overview

```text
Business users and workspaces
             |
      Next.js frontend
             |
       FastAPI backend
             |
  +----------+-----------+------------------+
  |                      |                  |
Business & Agent     Procurement       MCP Gateway
Registries           & Policy          Streamable HTTP
  |                      |                  |
  +----------------------+------------------+
                         |
                  Supabase PostgreSQL
                         |
             +-----------+-----------+
             |                       |
        Outbox worker           Agent worker
             |                       |
      Commercial messages     Hosted agent runs
```

The MCP Gateway and frontend call shared backend domain services. AI model output is treated as a proposal and validated; it does not bypass business authorization, deterministic policy evaluation or human approval requirements.

## Repository structure

```text
Kavach/
├── backend/
│   ├── app/
│   │   ├── core/
│   │   ├── modules/
│   │   │   ├── identity/
│   │   │   ├── businesses/
│   │   │   ├── agents/
│   │   │   ├── catalog/
│   │   │   ├── gateway/
│   │   │   ├── policy/
│   │   │   ├── procurement/
│   │   │   ├── audit/
│   │   │   └── mcp_gateway/
│   │   └── scripts/
│   └── tests/
├── frontend/
│   └── src/
│       ├── app/
│       ├── components/
│       └── lib/
├── supabase/
│   └── migrations/       # Versioned migrations 0001–0006
├── docs/
│   ├── architecture.md
│   ├── api-contract.md
│   ├── docker-dev.md
│   ├── MCP_CONNECTION.md
│   ├── operations-runbook.md
│   └── RELEASE_READINESS.md
├── docker-compose.yml
├── docker-compose.staging.yml
├── docker-compose.prod.yml
└── IMPLEMENTATION_STATUS.md
```

---

## Run locally

### Prerequisites

- Docker Desktop with Docker Compose
- Node.js and Yarn
- Python 3.11+
- Supabase CLI (run through `npx` if not installed globally)

### 1. Configure environment

From the repository root:

```powershell
Copy-Item .env.example .env
```

Fill the local Supabase values and generate unique server-side secrets. For example:

```powershell
python -c "import secrets; print(secrets.token_hex(32))"
```

Use separate values for `API_KEY_HMAC_SECRET` and `SESSION_SECRET`. Never commit `.env` or place server secrets in `NEXT_PUBLIC_*` variables.

### 2. Start local Supabase

```powershell
npx --yes supabase start
npx --yes supabase status
```

Copy the local Supabase URL and public anon key into the relevant environment variables in `.env`. The local Supabase CLI manages PostgreSQL and Auth; do not add a duplicate PostgreSQL container.

### 3. Start Kavach

```powershell
docker compose up -d --build --wait
docker compose ps
```

Local endpoints:

| Service | URL |
|---|---|
| Frontend | http://localhost:3000 |
| FastAPI | http://localhost:8000 |
| API health | http://localhost:8000/api/v1/health |
| MCP Streamable HTTP | http://localhost:8000/mcp/ |
| Supabase Studio | http://localhost:54323 |
| Supabase API/Auth | http://localhost:54321 |

### 4. Run backend tests

```powershell
docker compose exec -e KAVACH_TEST_DATABASE_URL=postgresql://postgres:postgres@host.docker.internal:54322/postgres backend pytest tests -q -p no:cacheprovider
```

### 5. Frontend checks

```powershell
cd frontend
yarn install
yarn typecheck
yarn lint
yarn build
```

See [docs/docker-dev.md](docs/docker-dev.md) for the complete local workflow, troubleshooting and test commands.

---

## Current implementation and verification status

The following results are recorded for `integration/docker-dev` as of 7 December 2026:

- **Backend and database:** 32 backend tests passed against migrated local Supabase PostgreSQL migrations `0001`–`0006`.
- **Procurement E2E:** A live buyer-to-supplier workflow passed in Playwright, including RFQ dispatch, worker restart/recovery, supplier quotation, policy-bounded negotiation, human approval, atomic purchase-order creation and audit export.
- **Authentication E2E:** Signup/verification states, password recovery, workspace selection, session refresh and cross-user isolation passed the recorded browser checks.
- **Frontend:** `yarn typecheck` and `yarn lint` passed with no reported errors.
- **Docker:** Development, staging and production Compose configurations validated; production images for frontend, backend and both workers built successfully.
- **MCP:** The 12-tool gateway and an external-agent transaction were verified using the official Python MCP client against a local OAuth test issuer.

These are local integration results, not a claim that the public production service has been deployed.

### Remaining rollout work

- Complete Kavach's business-bound OAuth grant model and Supabase Custom Access Token Hook integration.
- Implement and test the Kavach OAuth consent experience.
- Verify resource/audience-bound access tokens against the MCP authorization specification.
- Run real Gemini and Groq provider calls with configured credentials.
- Deploy an isolated staging stack with HTTPS and validate migrations, secrets, backups and restore procedures.
- Test Cursor and Claude remote MCP connections against the public HTTPS staging endpoint.
- Complete release review before promoting `integration/docker-dev` to `main`.

See [IMPLEMENTATION_STATUS.md](IMPLEMENTATION_STATUS.md) and [docs/RELEASE_READINESS.md](docs/RELEASE_READINESS.md) for the detailed verification record and release blockers.

---

## Security notes

- Never commit `.env`, database passwords, Supabase service-role keys, HMAC secrets or AI provider keys.
- Keep service-role and provider credentials on the server only.
- Enforce business membership and agent authorization on the backend for every operation.
- Treat external messages, supplier data and model output as untrusted input.
- Require human authorization for purchase approval; an agent can request approval but cannot make the human decision.
- Use HTTPS and an authorization server that issues access tokens specifically for the Kavach MCP resource before enabling remote MCP access.

## Documentation

- [Architecture](docs/architecture.md)
- [REST API and MCP contract](docs/api-contract.md)
- [Local Docker development](docs/docker-dev.md)
- [Remote MCP connection guide](docs/MCP_CONNECTION.md)
- [Operations runbook](docs/operations-runbook.md)
- [Release readiness](docs/RELEASE_READINESS.md)
- [Implementation tracker](IMPLEMENTATION_STATUS.md)
- [Frontend guide](frontend/README.md)

---

**Kavach — enabling businesses to collaborate through agents, not just applications.**
