"""Official MCP client talking over a real localhost HTTP socket.

Persistence is deliberately substituted; the live database smoke test is separate.
"""

import asyncio
from datetime import UTC, datetime, timedelta
import socket
import threading
import time
from uuid import uuid4

import pytest
import httpx
import uvicorn
from mcp import ClientSession
from mcp.client.streamable_http import streamablehttp_client

from app import main
from app.core.config import Settings
from app.modules.agents import repository as agents
from app.modules.businesses import repository as businesses
from app.modules.identity import repository as keys
from app.modules.identity.keys import generate_key, hash_key
from app.modules.mcp_gateway.server import create_mcp_server
from app.scripts.mcp_smoke import EXPECTED_TOOLS, main as smoke_main, probe, structured_result


@pytest.fixture
def running_mcp(monkeypatch):
    business_id, agent_id = uuid4(), uuid4()
    secret = "integration-test-secret-" * 2
    settings = Settings(database_url="postgresql://localhost/unused", supabase_url="https://supabase.test",
                        supabase_anon_key="test", api_key_hmac_secret=secret)
    records, events = {}, []

    class Pool:
        async def close(self):
            pass

        async def execute(self, query, *args):
            events.append(args[2])

    pool = Pool()

    async def open_pool(_settings):
        return pool

    async def find_active_key(_db, prefix):
        row = records.get(prefix)
        if row is None or row["revoked_at"] is not None or row["expires_at"] <= datetime.now(UTC):
            return None
        return row

    async def use_active_key(_db, tenant, key_id):
        for prefix, row in records.items():
            if row["business_id"] == tenant and row["id"] == key_id and await find_active_key(_db, prefix):
                return row["scopes"]
        return None

    now = datetime.now(UTC)
    business = dict(id=business_id, name="Fixture Market", category="produce", description=None,
                    location="Pune", contact_email="fixture@example.test", capabilities=["delivery"],
                    verification_status="pending", created_at=now)
    agent = dict(id=agent_id, business_id=business_id, name="Fixture Agent", role="buyer",
                 hosting_mode="hosted", description=None, categories=["produce"],
                 capabilities=["sourcing"], endpoint_url=None, status="active", created_at=now)

    async def list_businesses(_db, q, category, location, capability, limit, offset):
        return [business], 1

    async def list_agents(_db, business_id, role, category, capability, status, q, limit, offset):
        return [agent], 1

    monkeypatch.setattr(main, "open_pool", open_pool)
    monkeypatch.setattr(keys, "find_active_key", find_active_key)
    monkeypatch.setattr(keys, "use_active_key", use_active_key)
    monkeypatch.setattr(businesses, "list_businesses", list_businesses)
    monkeypatch.setattr(agents, "list_agents", list_agents)

    def issue(scopes):
        prefix, token = generate_key()
        records[prefix] = dict(id=uuid4(), business_id=business_id, key_hash=hash_key(token, secret),
                               scopes=scopes, revoked_at=None, expires_at=datetime.now(UTC) + timedelta(hours=1))
        return prefix, token

    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
    app = main.create_app(settings)
    server = uvicorn.Server(uvicorn.Config(app, host="127.0.0.1", port=port, log_level="error"))
    thread = threading.Thread(target=server.run, daemon=True)
    thread.start()
    for _ in range(100):
        if server.started:
            break
        if not thread.is_alive():
            raise RuntimeError("Kavach MCP server exited during startup")
        time.sleep(0.05)
    else:
        server.should_exit = True
        thread.join(timeout=5)
        raise RuntimeError("Kavach MCP server did not start")
    try:
        yield f"http://127.0.0.1:{port}/mcp/", issue, records, events
    finally:
        server.should_exit = True
        thread.join(timeout=10)
        assert not thread.is_alive()


def test_official_client_full_lifecycle(running_mcp):
    url, issue, records, events = running_mcp
    _, token = issue(["mcp:invoke", "businesses:read", "agents:read"])

    async def run():
        async with streamablehttp_client(url, headers={"Authorization": f"Bearer {token}"}) as (read, write, _):
            async with ClientSession(read, write) as session:
                initialized = await session.initialize()  # also sends initialized notification
                assert initialized.serverInfo.name == "Kavach"
                assert {tool.name for tool in (await session.list_tools()).tools} == EXPECTED_TOOLS
                assert structured_result(await session.call_tool("discover_businesses", {}))["total"] == 1
                assert structured_result(await session.call_tool("discover_agents", {}))["total"] == 1
        # No redirect is needed at the legacy no-slash alias.
        assert await probe(url.removesuffix("/"), token) == {"businesses": 1, "agents": 1}

    asyncio.run(run())
    assert "mcp.discover_businesses" in events
    assert "mcp.discover_agents" in events


def test_official_client_authentication_and_scopes(running_mcp):
    url, issue, records, events = running_mcp
    _, valid = issue(["mcp:invoke", "businesses:read"])
    revoked_prefix, revoked = issue(["mcp:invoke", "businesses:read", "agents:read"])
    records[revoked_prefix]["revoked_at"] = datetime.now(UTC)
    expired_prefix, expired = issue(["mcp:invoke", "businesses:read", "agents:read"])
    records[expired_prefix]["expires_at"] = datetime.now(UTC) - timedelta(seconds=1)
    _, no_invoke = issue(["businesses:read", "agents:read"])

    def http_statuses(error):
        if isinstance(error, httpx.HTTPStatusError):
            yield error.response.status_code
        for nested in getattr(error, "exceptions", ()):
            yield from http_statuses(nested)
        if error.__cause__ is not None:
            yield from http_statuses(error.__cause__)

    async def run():
        for bad, expected_status in (("invalid", 401), (revoked, 401), (expired, 401), (no_invoke, 403)):
            with pytest.raises(Exception) as failure:
                await probe(url, bad)
            assert expected_status in set(http_statuses(failure.value))
        async with streamablehttp_client(url, headers={"Authorization": f"Bearer {valid}"}) as (read, write, _):
            async with ClientSession(read, write) as session:
                await session.initialize()
                assert structured_result(await session.call_tool("discover_businesses", {}))["total"] == 1
                denied = await session.call_tool("discover_agents", {})
                assert denied.isError
                assert "agents:read" in denied.content[0].text

    asyncio.run(run())
    assert "mcp.denied.discover_agents" in events


def test_tool_errors_do_not_expose_database_details(running_mcp, monkeypatch):
    url, issue, _, _ = running_mcp
    _, token = issue(["mcp:invoke", "businesses:read"])

    async def broken(*args):
        raise RuntimeError("postgresql://secret-password@database.example")

    monkeypatch.setattr(businesses, "list_businesses", broken)

    async def run():
        async with streamablehttp_client(url, headers={"Authorization": f"Bearer {token}"}) as (read, write, _):
            async with ClientSession(read, write) as session:
                await session.initialize()
                result = await session.call_tool("discover_businesses", {})
                assert result.isError
                assert "temporarily unavailable" in result.content[0].text
                assert "secret-password" not in result.content[0].text

    asyncio.run(run())


def test_public_mcp_host_is_explicitly_allowed():
    settings = Settings(database_url="postgresql://localhost/unused", supabase_url="https://supabase.test",
                        supabase_anon_key="test", api_key_hmac_secret="x" * 32,
                        mcp_public_url="https://gateway.example.test/mcp/")
    mcp = create_mcp_server(settings)
    security = mcp.settings.transport_security
    assert "gateway.example.test" in security.allowed_hosts
    assert "https://gateway.example.test" in security.allowed_origins


def test_smoke_script_reads_environment_without_printing_key(running_mcp, monkeypatch, capsys):
    url, issue, _, _ = running_mcp
    _, token = issue(["mcp:invoke", "businesses:read", "agents:read"])
    monkeypatch.setenv("KAVACH_MCP_URL", url)
    monkeypatch.setenv("KAVACH_MCP_TEST_TOKEN", token)
    assert smoke_main() == 0
    output = capsys.readouterr()
    assert "four tools listed" in output.out
    assert token not in output.out + output.err
