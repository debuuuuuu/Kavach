from contextvars import ContextVar
from hmac import compare_digest
from typing import Annotated
from uuid import UUID

from fastapi import Request
from mcp.server.fastmcp import FastMCP
from pydantic import Field

from app.core.errors import ApiError
from app.modules.agents import repository as agents
from app.modules.agents.schemas import AgentCapabilities, AgentList, AgentProfile, Role
from app.modules.businesses import repository as businesses
from app.modules.businesses.schemas import BusinessList, BusinessProfile
from app.modules.identity import repository as keys
from app.modules.identity.auth import BusinessContext
from app.modules.identity.keys import KEY_PATTERN, hash_key
from app.modules.identity.schemas import Scope

identity_var: ContextVar[BusinessContext] = ContextVar("mcp_identity")
db_var: ContextVar[object] = ContextVar("mcp_db")


async def authenticate_mcp(request: Request) -> BusinessContext:
    header = request.headers.get("authorization", "")
    scheme, _, token = header.partition(" ")
    if scheme.lower() != "bearer" or not (match := KEY_PATTERN.fullmatch(token)):
        raise ApiError(401, "INVALID_CREDENTIALS", "A valid business API key is required.")
    db = request.app.state.db
    row = await keys.find_active_key(db, match[1])
    digest = hash_key(token, request.app.state.settings.api_key_hmac_secret.get_secret_value())
    if row is None or not compare_digest(row["key_hash"], digest):
        raise ApiError(401, "INVALID_CREDENTIALS", "A valid business API key is required.")
    scopes = await keys.use_active_key(db, row["business_id"], row["id"])
    if scopes is None:
        raise ApiError(401, "INVALID_CREDENTIALS", "A valid business API key is required.")
    context = BusinessContext(row["business_id"], frozenset(Scope(value) for value in scopes), api_key_id=row["id"])
    if Scope.MCP_INVOKE not in context.scopes:
        raise ApiError(403, "INSUFFICIENT_SCOPE", "The required permission scopes are missing.")
    return context


def require(scope: Scope) -> BusinessContext:
    context = identity_var.get()
    if scope not in context.scopes:
        raise ValueError(f"Permission scope {scope} is required.")
    return context


async def record(action: str, resource_id: UUID | None = None) -> None:
    context = identity_var.get()
    await db_var.get().execute(
        "INSERT INTO public.audit_logs (business_id, actor_type, actor_id, action, resource_type, resource_id) "
        "VALUES ($1,'api_key',$2,$3,'mcp_tool',$4)",
        context.business_id, context.api_key_id, action, resource_id,
    )


def create_mcp_server() -> FastMCP:
    mcp = FastMCP("Kavach", stateless_http=True, streamable_http_path="/", json_response=True)

    @mcp.tool()
    async def discover_businesses(
        category: Annotated[str | None, Field(max_length=200)] = None,
        location: Annotated[str | None, Field(max_length=200)] = None,
        capability: Annotated[str | None, Field(max_length=200)] = None,
        q: Annotated[str | None, Field(max_length=200)] = None,
        limit: Annotated[int, Field(ge=1, le=100)] = 20,
    ) -> BusinessList:
        """Find businesses by category, location, capability or name."""
        require(Scope.BUSINESSES_READ)
        rows, total = await businesses.list_businesses(db_var.get(), q, category, location, capability, limit, 0)
        result = BusinessList(items=[BusinessProfile(**dict(row)) for row in rows], total=total)
        await record("mcp.discover_businesses")
        return result

    @mcp.tool()
    async def discover_agents(
        role: Role | None = None,
        category: Annotated[str | None, Field(max_length=200)] = None,
        capability: Annotated[str | None, Field(max_length=200)] = None,
        limit: Annotated[int, Field(ge=1, le=100)] = 20,
    ) -> AgentList:
        """Find registered agents by role, category or capability."""
        require(Scope.AGENTS_READ)
        rows, total = await agents.list_agents(db_var.get(), None, role, category, capability, "active", None, limit, 0)
        result = AgentList(items=[AgentProfile(**dict(row)) for row in rows], total=total)
        await record("mcp.discover_agents")
        return result

    @mcp.tool()
    async def get_business_profile(business_id: UUID) -> BusinessProfile:
        """Get a business profile by ID."""
        require(Scope.BUSINESSES_READ)
        result = BusinessProfile(**dict(await businesses.get(db_var.get(), business_id)))
        await record("mcp.get_business_profile", business_id)
        return result

    @mcp.tool()
    async def get_agent_capabilities(agent_id: UUID) -> AgentCapabilities:
        """Get an agent's registered capabilities by ID."""
        require(Scope.AGENTS_READ)
        agent = AgentProfile(**dict(await agents.get(db_var.get(), agent_id)))
        result = AgentCapabilities(id=agent.id, business_id=agent.business_id, capabilities=agent.capabilities)
        await record("mcp.get_agent_capabilities", agent_id)
        return result

    return mcp
