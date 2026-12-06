from contextlib import asynccontextmanager
from importlib.metadata import version
from typing import Literal

import httpx
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from app.core.config import Settings
from app.core.database import Database, open_pool
from app.core.errors import ApiError, ErrorResponse, error_response, install_error_handlers
from app.modules.identity.routes import router as identity_router
from app.modules.businesses.routes import router as businesses_router
from app.modules.agents.routes import router as agents_router
from app.modules.mcp_gateway.server import create_mcp_server, authenticate_mcp, identity_var, db_var

VERSION = version("kavach-backend")


class HealthResponse(BaseModel):
    status: Literal["ok"] = "ok"
    version: str


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or Settings()
    mcp = create_mcp_server()
    mcp_app = mcp.streamable_http_app()

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        async with httpx.AsyncClient(
            base_url=str(settings.supabase_url).rstrip("/"), timeout=5.0
        ) as auth_client:
            app.state.auth_client = auth_client
            app.state.db = await open_pool(settings)
            try:
                async with mcp.session_manager.run():
                    yield
            finally:
                await app.state.db.close()

    app = FastAPI(title="Kavach API", version=VERSION, lifespan=lifespan)
    app.state.settings = settings
    install_error_handlers(app)

    @app.middleware("http")
    async def mcp_auth(request, call_next):
        if request.url.path not in ("/mcp", "/mcp/"):
            return await call_next(request)
        try:
            context = await authenticate_mcp(request)
        except ApiError as exc:
            return error_response(exc, {"WWW-Authenticate": "Bearer"} if exc.status == 401 else None)
        identity_token = identity_var.set(context)
        db_token = db_var.set(request.app.state.db)
        try:
            return await call_next(request)
        finally:
            identity_var.reset(identity_token)
            db_var.reset(db_token)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.allowed_origins,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
        allow_headers=["Authorization", "Content-Type", "X-Business-Id"],
    )

    @app.get("/api/v1/health", responses={503: {"model": ErrorResponse}})
    async def health(db: Database) -> HealthResponse:
        async with db.acquire(timeout=5) as connection:
            await connection.fetchval("SELECT 1")
        return HealthResponse(version=VERSION)

    app.include_router(identity_router, prefix="/api/v1")
    app.include_router(businesses_router, prefix="/api/v1")
    app.include_router(agents_router, prefix="/api/v1")
    app.mount("/mcp", mcp_app)
    return app
