"""MCP integration tests against a real uvicorn server (Streamable HTTP)."""
from __future__ import annotations

import asyncio
import json
import os
import socket
import subprocess
import sys
import time
from pathlib import Path

import httpx
import pytest

BACKEND = Path(__file__).resolve().parents[1]


def _free_port() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


@pytest.fixture(scope="module")
def mcp_base_url():
    port = _free_port()
    env = dict(os.environ)
    env["DATABASE_URL"] = os.environ["DATABASE_URL"]
    env["MCP_RESOURCE_URL"] = f"http://127.0.0.1:{port}"
    proc = subprocess.Popen(
        [sys.executable, "-m", "uvicorn", "app.main:app", "--host", "127.0.0.1", "--port", str(port)],
        cwd=str(BACKEND), env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    base = f"http://127.0.0.1:{port}"
    try:
        deadline = time.time() + 30
        while time.time() < deadline:
            if proc.poll() is not None:
                raise RuntimeError(f"server exited early: {proc.stdout.read() if proc.stdout else ''}")
            try:
                if httpx.get(base + "/api/health", timeout=2).status_code == 200:
                    break
            except Exception:
                time.sleep(0.3)
        yield base
    finally:
        proc.terminate()
        try:
            proc.wait(timeout=10)
        except Exception:
            proc.kill()


def _payload(result):
    if result.structuredContent:
        return result.structuredContent
    return json.loads(result.content[0].text)


@pytest.mark.asyncio
async def _run_flow(base: str):
    from mcp.client.session import ClientSession
    from mcp.client.streamable_http import streamable_http_client

    async with httpx.AsyncClient(base_url=base) as c:
        token_resp = await c.post("/api/eval/token", json={
            "diet": "veg", "allergens": ["peanut"], "city": "Chennai", "budget": 500})
        assert token_resp.status_code == 200
        token = token_resp.json()["token"]

    # unauthenticated initialize must be rejected
    rejected = False
    try:
        async with streamable_http_client(base + "/mcp") as (read, write, _):
            async with ClientSession(read, write) as s:
                await s.initialize()
                await s.list_tools()
    except Exception:
        rejected = True
    assert rejected, "MCP without bearer token must be rejected"

    # expired and garbage bearer tokens must also be rejected (§5/§12A)
    from datetime import datetime, timedelta, timezone

    from jose import jwt as jose_jwt

    expired_payload = {"sub": "1", "email": "x@example.com", "type": "access",
                       "iat": datetime.now(timezone.utc) - timedelta(hours=2),
                       "exp": datetime.now(timezone.utc) - timedelta(hours=1)}
    expired_token = jose_jwt.encode(expired_payload, "test-secret", algorithm="HS256")
    for bad_token in (expired_token, "not-a-real-token"):
        bad_rejected = False
        bad_client = httpx.AsyncClient(
            base_url=base, headers={"Authorization": f"Bearer {bad_token}"}, timeout=30)
        try:
            async with streamable_http_client(base + "/mcp", http_client=bad_client) as (read, write, _):
                async with ClientSession(read, write) as s:
                    await s.initialize()
                    await s.list_tools()
        except Exception:
            bad_rejected = True
        assert bad_rejected, f"MCP must reject invalid/expired bearer ({bad_token[:12]}...)"

    http_client = httpx.AsyncClient(
        base_url=base, headers={"Authorization": f"Bearer {token}"}, timeout=30)
    async with streamable_http_client(base + "/mcp", http_client=http_client) as (read, write, _):
        async with ClientSession(read, write) as s:
            await s.initialize()
            tools = await s.list_tools()
            names = [t.name for t in tools.tools]
            assert names == ["search_restaurants", "get_menu", "add_to_cart", "view_cart",
                             "preview_order", "place_order", "track_order", "cancel_order"], names
            assert all(t.outputSchema for t in tools.tools), "every tool needs an output schema"

            search = await s.call_tool("search_restaurants", {"cuisine": "South Indian", "max_price": 200, "limit": 3})
            assert not search.isError
            rests = _payload(search)["restaurants"]
            assert rests
            rid = rests[0]["id"]

            menu = await s.call_tool("get_menu", {"restaurant_id": rid, "safe_only": True})
            dishes = _payload(menu)["dishes"]
            assert dishes and all(d["is_veg"] and "peanut" not in d["allergens"] for d in dishes)

            cart = await s.call_tool("add_to_cart", {"dish_id": dishes[0]["id"], "quantity": 1})
            assert not cart.isError
            assert _payload(cart)["restaurant_name"] == rests[0]["name"]

            # allergen block through MCP
            full_menu = await s.call_tool("get_menu", {"restaurant_id": rid, "safe_only": False})
            peanut_dishes = [d for d in _payload(full_menu)["dishes"] if "peanut" in d["allergens"]]
            if peanut_dishes:
                blocked = await s.call_tool("add_to_cart", {"dish_id": peanut_dishes[0]["id"], "quantity": 1})
                assert blocked.isError

            preview = await s.call_tool("preview_order", {})
            pdata = _payload(preview)
            assert pdata["confirmation_id"]

            bad = await s.call_tool("place_order", {"confirmation_id": "invented-by-llm"})
            assert bad.isError

            placed = await s.call_tool("place_order", {"confirmation_id": pdata["confirmation_id"]})
            assert not placed.isError
            order = _payload(placed)
            assert order["status"] == "PLACED"

            reused = await s.call_tool("place_order", {"confirmation_id": pdata["confirmation_id"]})
            assert reused.isError

            tracked = await s.call_tool("track_order", {"order_id": order["id"]})
            assert _payload(tracked)["status"] == "PLACED"

            cancelled = await s.call_tool("cancel_order", {"order_id": order["id"]})
            assert _payload(cancelled)["status"] == "CANCELLED"


def test_mcp_end_to_end(mcp_base_url):
    asyncio.run(_run_flow(mcp_base_url))
