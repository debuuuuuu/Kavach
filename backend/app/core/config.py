from pathlib import Path
from typing import Self

from pydantic import AnyHttpUrl, Field, SecretStr, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=(Path(__file__).resolve().parents[3] / ".env", ".env"),
        extra="ignore",
        hide_input_in_errors=True,
    )

    database_url: SecretStr
    supabase_url: AnyHttpUrl
    supabase_anon_key: SecretStr = Field(min_length=1)
    api_key_hmac_secret: SecretStr = Field(min_length=32)
    frontend_url: AnyHttpUrl = AnyHttpUrl("http://localhost:3000")
    cors_origins: str | None = None
    mcp_public_url: AnyHttpUrl | None = None
    mcp_oauth_issuer: AnyHttpUrl | None = None
    mcp_oauth_jwks_url: AnyHttpUrl | None = None
    gemini_api_key: SecretStr | None = None
    groq_api_key: SecretStr | None = None

    @property
    def allowed_origins(self) -> list[str]:
        value = self.cors_origins if self.cors_origins is not None else str(self.frontend_url)
        return [origin.strip().rstrip("/") for origin in value.split(",") if origin.strip()]

    @property
    def mcp_resource(self) -> str | None:
        return str(self.mcp_public_url).rstrip("/") if self.mcp_public_url else None

    @property
    def mcp_metadata_url(self) -> str | None:
        if self.mcp_public_url is None:
            return None
        url = self.mcp_public_url
        origin = f"{url.scheme}://{url.host}"
        if url.port:
            origin += f":{url.port}"
        return origin + "/.well-known/oauth-protected-resource/mcp"

    @model_validator(mode="after")
    def validate_configuration(self) -> Self:
        if not self.database_url.get_secret_value().startswith(("postgres://", "postgresql://")):
            raise ValueError("DATABASE_URL must be a PostgreSQL connection URI")
        if self.api_key_hmac_secret.get_secret_value() == "replace-with-64-char-hex-secret":
            raise ValueError("Set API_KEY_HMAC_SECRET to a generated secret")
        for origin in self.allowed_origins:
            url = AnyHttpUrl(origin)
            if url.path not in (None, "/") or url.query is not None or url.fragment is not None or url.username is not None:
                raise ValueError("CORS_ORIGINS must contain HTTP(S) origins")
        if (self.mcp_oauth_issuer is None) != (self.mcp_oauth_jwks_url is None):
            raise ValueError("MCP_OAUTH_ISSUER and MCP_OAUTH_JWKS_URL must be configured together")
        if self.mcp_oauth_issuer and self.mcp_public_url is None:
            raise ValueError("MCP_PUBLIC_URL is required for OAuth protected resources")
        return self
