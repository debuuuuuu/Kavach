"""OAuth resource-server verification for remote MCP access."""
from datetime import UTC, datetime, timedelta
from uuid import UUID

import httpx
import jwt
from fastapi import Request

from app.core.errors import ApiError
from app.modules.identity.auth import BusinessContext
from app.modules.identity.schemas import Scope

ALGORITHMS = ["RS256", "ES256", "EdDSA"]


def challenge(request: Request, *, invalid: bool = False, scope: str | None = None) -> str:
    metadata = request.app.state.settings.mcp_metadata_url
    parts = [f'Bearer resource_metadata="{metadata}"'] if metadata else ["Bearer"]
    if invalid:
        parts.append('error="invalid_token"')
    if scope:
        parts.extend(['error="insufficient_scope"', f'scope="{scope}"'])
    return ", ".join(parts)


async def _jwk(request: Request, kid: str):
    state = request.app.state
    now = datetime.now(UTC)
    cache = getattr(state, "mcp_jwks_cache", None)
    if cache is None or cache[0] < now or kid not in cache[1]:
        settings = state.settings
        async with httpx.AsyncClient(timeout=5) as client:
            response = await client.get(str(settings.mcp_oauth_jwks_url))
            response.raise_for_status()
            data = response.json()
        keys = {item["kid"]: item for item in data["keys"] if "kid" in item}
        state.mcp_jwks_cache = (now + timedelta(minutes=5), keys)
    return state.mcp_jwks_cache[1].get(kid)


async def authenticate(request: Request) -> BusinessContext:
    settings = request.app.state.settings
    if not settings.mcp_oauth_issuer or not settings.mcp_resource:
        raise ApiError(503, "MCP_OAUTH_UNCONFIGURED", "MCP OAuth is not configured.")
    header = request.headers.get("authorization", "")
    scheme, _, token = header.partition(" ")
    if scheme.lower() != "bearer" or not token or token.startswith("kav_"):
        raise ApiError(401, "INVALID_CREDENTIALS", "An OAuth access token is required.")
    try:
        unverified = jwt.get_unverified_header(token)
        if unverified.get("alg") not in ALGORITHMS or not isinstance(unverified.get("kid"), str):
            raise ValueError("Unsupported signing key")
        jwk = await _jwk(request, unverified["kid"])
        if jwk is None or jwk.get("alg", unverified["alg"]) != unverified["alg"]:
            raise ValueError("Signing key unavailable")
        key = jwt.PyJWK.from_dict(jwk, algorithm=unverified["alg"])
        claims = jwt.decode(
            token, key.key, algorithms=ALGORITHMS,
            issuer=str(settings.mcp_oauth_issuer).rstrip("/"), audience=settings.mcp_resource,
            options={"require": ["iss", "aud", "exp", "iat", "sub"]}, leeway=30,
        )
        business_id = UUID(claims["business_id"])
        scope_claim = claims.get("scope", "")
        if not isinstance(scope_claim, str):
            raise ValueError("Invalid scopes")
        scopes = frozenset(Scope(item) for item in scope_claim.split())
        agent_id = UUID(claims["agent_id"]) if claims.get("agent_id") else None
    except (jwt.InvalidTokenError, KeyError, ValueError, TypeError, AttributeError) as exc:
        raise ApiError(401, "INVALID_CREDENTIALS", "Invalid OAuth access token.") from exc
    if Scope.MCP_INVOKE not in scopes:
        raise ApiError(403, "INSUFFICIENT_SCOPE", "MCP invocation scope is required.")
    if agent_id:
        row = await request.app.state.db.fetchrow(
            "SELECT 1 FROM public.agents WHERE id=$1 AND business_id=$2 "
            "AND hosting_mode='external_mcp' AND status='active'", agent_id, business_id)
        if row is None:
            raise ApiError(403, "AGENT_ACCESS_DENIED", "External agent is inactive or unavailable.")
    else:
        # Human OAuth identities must carry a business-bound subject. The AS owns
        # the grant and scope decision; local membership revocation remains effective.
        try:
            subject = UUID(claims["sub"])
        except ValueError as exc:
            raise ApiError(401, "INVALID_CREDENTIALS", "Invalid OAuth subject.") from exc
        active = await request.app.state.db.fetchval(
            "SELECT true FROM public.business_memberships WHERE business_id=$1 "
            "AND user_id=$2 AND status='active'", business_id, subject)
        if not active:
            raise ApiError(403, "BUSINESS_ACCESS_DENIED", "Business membership is inactive.")
    return BusinessContext(business_id, scopes, user_id=subject if agent_id is None else None,
                           agent_id=agent_id)
