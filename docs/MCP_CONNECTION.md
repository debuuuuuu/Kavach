# Connect a remote MCP agent

Kavach exposes the official Python MCP SDK Streamable HTTP server at `/mcp/`. The default local endpoint is `http://127.0.0.1:8000/mcp/`.

Configure a trusted OAuth 2.1 authorization server and set:

```text
MCP_PUBLIC_URL=https://kavach.example/mcp/
MCP_OAUTH_ISSUER=https://auth.example/
MCP_OAUTH_JWKS_URL=https://auth.example/.well-known/jwks.json
```

The server publishes `/.well-known/oauth-protected-resource/mcp` with its resource identifier and authorization-server URL. Clients should discover this metadata, then use authorization code with PKCE and request the Kavach resource indicator and needed scopes. Access tokens must be signed JWTs with `aud` matching `MCP_PUBLIC_URL` (without trailing slash), plus `business_id` and scope claims. A registered external agent also needs an active `external_mcp` agent ID in the `agent_id` claim. The authorization server is responsible for issuing only business-authorized scopes. Kavach rechecks local human membership or external agent status on every MCP request.

Use `Authorization: Bearer <oauth_access_token>` on every MCP request. `kav_` REST keys and ordinary Supabase dashboard tokens do not authorize remote MCP. If OAuth configuration is missing, MCP returns `503`; a missing or invalid token returns `401` with a metadata challenge.

The 12 tools and their scopes are listed in [the backend contract](api-contract.md). No tool makes the human approval decision. For a local issued token, set `KAVACH_MCP_URL` and `KAVACH_MCP_TEST_TOKEN`, then run `python -m app.scripts.mcp_smoke` from `backend/` to test initialization, tool listing and discovery. The included client does not print the token.

General clients such as Cursor and Claude Desktop require a reachable HTTPS deployment and an authorization server that supports their OAuth flow. This branch verifies the official Python MCP client against a local test issuer; external hosted-client compatibility still requires release review.
