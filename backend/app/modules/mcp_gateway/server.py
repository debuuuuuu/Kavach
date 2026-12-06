from contextvars import ContextVar
from hmac import compare_digest
import logging
from typing import Annotated
from uuid import UUID

from fastapi import Request
from mcp.server.fastmcp import FastMCP
from mcp.server.transport_security import TransportSecuritySettings
from pydantic import Field

from app.core.errors import ApiError, error_response
from app.core.config import Settings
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
logger = logging.getLogger(__name__)


class MCPAuthenticationMiddleware:
    """Keep the verified key context alive until the ASGI response completes."""

    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        path = scope.get("path", "")
        if path != "/mcp" and not path.startswith("/mcp/"):
            await self.app(scope, receive, send)
            return
        try:
            request = Request(scope)
            context = await authenticate_mcp(request)
        except ApiError as exc:
            response = error_response(exc, {"WWW-Authenticate": "Bearer"} if exc.status == 401 else None)
            await response(scope, receive, send)
            return
        except Exception as exc:
            logger.warning("MCP authentication failed (%s)", type(exc).__name__)
            response = error_response(ApiError(503, "AUTH_UNAVAILABLE", "Authentication is unavailable."))
            await response(scope, receive, send)
            return
        if path == "/mcp":
            scope = dict(scope, path="/mcp/", raw_path=b"/mcp/")
        identity_token = identity_var.set(context)
        db_token = db_var.set(request.app.state.db)
        try:
            await self.app(scope, receive, send)
        finally:
            db_var.reset(db_token)
            identity_var.reset(identity_token)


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


async def require(scope: Scope, tool_name: str) -> BusinessContext:
    context = identity_var.get()
    if scope not in context.scopes:
        try:
            await record(f"mcp.denied.{tool_name}")
        except Exception as exc:
            logger.warning("MCP denial audit failed (%s)", type(exc).__name__)
        raise PermissionError(f"Permission scope {scope} is required.")
    return context


async def safe_result(operation):
    try:
        return await operation
    except ApiError as exc:
        if exc.status == 404:
            raise ValueError("Requested resource was not found.") from None
        logger.warning("MCP tool failed (%s)", type(exc).__name__)
        raise ValueError("Tool temporarily unavailable.") from None
    except Exception as exc:
        logger.warning("MCP tool failed (%s)", type(exc).__name__)
        raise ValueError("Tool temporarily unavailable.") from None


async def record(action: str, resource_id: UUID | None = None) -> None:
    context = identity_var.get()
    await db_var.get().execute(
        "INSERT INTO public.audit_logs (business_id, actor_type, actor_id, action, resource_type, resource_id) "
        "VALUES ($1,'api_key',$2,$3,'mcp_tool',$4)",
        context.business_id, context.api_key_id, action, resource_id,
    )


def create_mcp_server(settings: Settings) -> FastMCP:
    security = None
    if settings.mcp_public_url is not None:
        url = settings.mcp_public_url
        host = url.host
        port = url.port
        origin = f"{url.scheme}://{host}"
        security = TransportSecuritySettings(
            allowed_hosts=["127.0.0.1:*", "localhost:*", "[::1]:*", host, f"{host}:{port}"],
            allowed_origins=["http://127.0.0.1:*", "http://localhost:*", "http://[::1]:*",
                             origin, f"{origin}:{port}"],
        )
    mcp = FastMCP("Kavach", stateless_http=True, streamable_http_path="/", json_response=True,
                  transport_security=security)

    @mcp.tool()
    async def discover_businesses(
        category: Annotated[str | None, Field(max_length=200)] = None,
        location: Annotated[str | None, Field(max_length=200)] = None,
        capability: Annotated[str | None, Field(max_length=200)] = None,
        q: Annotated[str | None, Field(max_length=200)] = None,
        limit: Annotated[int, Field(ge=1, le=100)] = 20,
    ) -> BusinessList:
        """Find businesses by category, location, capability or name."""
        await require(Scope.BUSINESSES_READ, "discover_businesses")
        rows, total = await safe_result(businesses.list_businesses(db_var.get(), q, category, location, capability, limit, 0))
        result = BusinessList(items=[BusinessProfile(**dict(row)) for row in rows], total=total)
        await safe_result(record("mcp.discover_businesses"))
        return result

    @mcp.tool()
    async def discover_agents(
        role: Role | None = None,
        category: Annotated[str | None, Field(max_length=200)] = None,
        capability: Annotated[str | None, Field(max_length=200)] = None,
        limit: Annotated[int, Field(ge=1, le=100)] = 20,
    ) -> AgentList:
        """Find registered agents by role, category or capability."""
        await require(Scope.AGENTS_READ, "discover_agents")
        rows, total = await safe_result(agents.list_agents(db_var.get(), None, role, category, capability, "active", None, limit, 0))
        result = AgentList(items=[AgentProfile(**dict(row)) for row in rows], total=total)
        await safe_result(record("mcp.discover_agents"))
        return result

    @mcp.tool()
    async def get_business_profile(business_id: UUID) -> BusinessProfile:
        """Get a business profile by ID."""
        await require(Scope.BUSINESSES_READ, "get_business_profile")
        result = BusinessProfile(**dict(await safe_result(businesses.get(db_var.get(), business_id))))
        await safe_result(record("mcp.get_business_profile", business_id))
        return result

    @mcp.tool()
    async def get_agent_capabilities(agent_id: UUID) -> AgentCapabilities:
        """Get an agent's registered capabilities by ID."""
        await require(Scope.AGENTS_READ, "get_agent_capabilities")
        agent = AgentProfile(**dict(await safe_result(agents.get(db_var.get(), agent_id))))
        result = AgentCapabilities(id=agent.id, business_id=agent.business_id, capabilities=agent.capabilities)
        await safe_result(record("mcp.get_agent_capabilities", agent_id))
        return result

    return mcp
