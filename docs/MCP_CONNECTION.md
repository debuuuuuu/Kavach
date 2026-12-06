# Connect to the Kavach MCP Gateway

The canonical Streamable HTTP endpoint is `http://127.0.0.1:8000/mcp/` for a backend running on your computer. Use the trailing slash. `/mcp` is an authenticated alias and does not redirect. The backend listens on port **8000** by default; the MCP server uses that same port.

Every MCP request needs `Authorization: Bearer kav_<prefix>_<secret>`. The key belongs to one business. The backend derives that business identity from the verified key, never from client input. The four tools are read-only:

| Tool | Scopes |
| --- | --- |
| `discover_businesses`, `get_business_profile` | `mcp:invoke`, `businesses:read` |
| `discover_agents`, `get_agent_capabilities` | `mcp:invoke`, `agents:read` |

To use all four, create a key with all three scopes. The key is shown only once.

## Create and verify a key

First register a business through `POST /api/v1/businesses` using a Supabase dashboard access token. Its UUID is your `BUSINESS_ID`. Then create an MCP key with the same dashboard session:

```powershell
$headers = @{ Authorization = "Bearer $env:SUPABASE_ACCESS_TOKEN"; 'X-Business-Id' = $env:BUSINESS_ID }
$body = @{ name = 'MCP discovery'; scopes = @('mcp:invoke','businesses:read','agents:read'); expires_in_days = 30 } | ConvertTo-Json
$created = Invoke-RestMethod -Uri "http://127.0.0.1:8000/api/v1/businesses/$env:BUSINESS_ID/api-keys" -Method Post -Headers $headers -ContentType 'application/json' -Body $body
$env:KAVACH_MCP_TEST_TOKEN = $created.plaintext_key
$env:KAVACH_MCP_URL = 'http://127.0.0.1:8000/mcp/'
python -m app.scripts.mcp_smoke
```

Run the last command from `backend/` after `python -m pip install -e './backend[test]'` from the repository root. The smoke test uses the official MCP client, checks Kavach's server identity, lists four tools, and calls both discovery tools. It does not print the token or change business records. Avoid pasting a live key into committed project files.

To revoke the key, use the `id` returned during creation:

```powershell
Invoke-RestMethod -Uri "http://127.0.0.1:8000/api/v1/businesses/$env:BUSINESS_ID/api-keys/$($created.id)/revoke" -Method Post -Headers $headers
```

Revocation takes effect on the next MCP request. An expired or revoked key cannot initialize a new session.

## Cursor

For Cursor on the same computer, save this in your user-level `~/.cursor/mcp.json` (Windows: `%USERPROFILE%\.cursor\mcp.json`) or a project `.cursor/mcp.json`. Replace the placeholder in a personal, untracked config:

```json
{
  "mcpServers": {
    "kavach": {
      "url": "http://127.0.0.1:8000/mcp/",
      "headers": { "Authorization": "Bearer YOUR_BUSINESS_API_KEY" }
    }
  }
}
```

Restart or reload Cursor, open its MCP settings, and confirm the four tools appear. Cursor supports Streamable HTTP servers and fixed request headers; see [Cursor's MCP documentation](https://cursor.com/docs/mcp).

## Claude Desktop

Claude Desktop's **Add custom connector** sends requests from Anthropic's cloud. It cannot reach `127.0.0.1` on your computer. First expose the backend through a reachable **HTTPS** URL on the standard HTTPS port; set `MCP_PUBLIC_URL=https://YOUR_HOST/mcp/` in the backend environment, use that URL as the connector URL, and ensure the proxy forwards the `Host` and `Authorization` headers and Streamable HTTP responses to backend port 8000. `MCP_PUBLIC_URL` adds that hostname to the MCP SDK's DNS rebinding protection allowlist.

In Claude Desktop, open **Settings → Connectors → Add custom connector**, name it `Kavach`, enter `https://YOUR_HOST/mcp/`, then under **Request headers** add `Authorization: Bearer YOUR_BUSINESS_API_KEY`. Enable the connector and confirm the four tools appear. Do not enter the key into the URL. See [Claude's custom connector guide](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp). This deployment path remains unverified until a reachable HTTPS backend and Claude Desktop are available.

## Custom Python client

Install `mcp>=1.30,<2`, then use the included smoke client:

```powershell
$env:KAVACH_MCP_URL = 'http://127.0.0.1:8000/mcp/'
$env:KAVACH_MCP_TEST_TOKEN = '<business API key>'
python -m app.scripts.mcp_smoke
```

The implementation in [`backend/app/scripts/mcp_smoke.py`](../backend/app/scripts/mcp_smoke.py) shows `ClientSession`, `streamablehttp_client`, initialization, `tools/list`, and read-only `tools/call` requests with the Bearer header on every request.

## Connection errors

| Symptom | Check |
| --- | --- |
| Connection refused or timeout | Backend is running, port 8000 is reachable, and the URL ends in `/mcp/`. |
| `401 INVALID_CREDENTIALS` | Key is present, correctly copied, unexpired, and not revoked. Dashboard JWTs cannot access MCP. |
| `403 INSUFFICIENT_SCOPE` at connection | Key needs `mcp:invoke`. |
| Tool result reports a missing scope | Add `businesses:read` or `agents:read` to a newly issued key as appropriate. Existing key scopes cannot be edited. |
| Claude Desktop cannot connect to localhost | Use a reachable HTTPS endpoint; Claude's custom connector connects from its cloud service. |
| `503 AUTH_UNAVAILABLE` | Check PostgreSQL connectivity and applied migration. |

## Docker coordination for Antigravity

The backend service needs `DATABASE_URL`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and a stable `API_KEY_HMAC_SECRET`. Set `MCP_PUBLIC_URL` to the public HTTPS endpoint when exposing a domain (default in local Docker dev: `http://localhost:8000/mcp/`). Publish or proxy backend port **8000**. Forward `/mcp/` on that port, preserving `Host`, `Authorization`, and Streamable HTTP request/response headers. `KAVACH_MCP_URL` and `KAVACH_MCP_TEST_TOKEN` are smoke-test client variables, not server settings. Do not log either token or secret. See [docker-dev.md](docker-dev.md) for Docker Compose startup and running `python -m app.scripts.mcp_smoke` inside the backend container.
