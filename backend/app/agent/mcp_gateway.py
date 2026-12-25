"""Genie → MCP gateway.

The Genie agent must use the *same* MCP tool definitions that external MCP
clients (Claude Desktop, Cursor, MCP Inspector) call at ``/mcp`` — never
separate business logic. This gateway is a real MCP client: every call goes
through ``ClientSession.call_tool`` against the shared FastMCP server
(``app.mcp.server.mcp_server``), so tool schemas, validation, error mapping
and the commerce services behind them are identical for Genie and external
clients.

Transports (``settings.agent_mcp_transport``):

- ``"memory"`` (default): the SDK's in-memory client/server transport
  (``create_connected_server_and_client_session``) connected to the same
  FastMCP server instance. The caller's JWT is verified with the server's
  own ``JWTTokenVerifier`` and installed into the SDK auth context
  (``auth_context_var``) — exactly the context the Streamable HTTP bearer
  middleware populates — so tools resolve the same authenticated user via
  the same ``_current_user`` path. The agent is only constructed after
  FastAPI has authenticated the request; when no raw token is available
  (direct in-process construction in tests) equivalent token claims are
  built from that already-authenticated user.
- ``"http"``: Streamable HTTP to ``settings.agent_mcp_url`` (or
  ``mcp_resource_url + "/mcp"``) carrying the user's
  ``Authorization: Bearer`` header — byte-for-byte the external-client path.

Tool errors raised by the server (``CommerceError`` wrapped as
``ValueError("<CODE>: <message>")``) are translated back into
``CommerceError`` so the agent's confirmation/safety handling is unchanged.
"""
from __future__ import annotations

import asyncio
import json
import re
import time
from typing import Any

from mcp.client.session import ClientSession
from mcp.shared.memory import create_connected_server_and_client_session

from app.core.config import settings
from app.services.commerce import CommerceError

_ERROR_RE = re.compile(r"([A-Z][A-Z_]{2,}):\s*(.+)", re.S)


class McpGateway:
    def __init__(self, user, token: str | None = None):
        self.user = user
        self.token = token or ""
        self.transport = (settings.agent_mcp_transport or "memory").strip().lower()
        if self.transport not in ("memory", "http"):
            self.transport = "memory"

    @property
    def url(self) -> str:
        if settings.agent_mcp_url:
            return settings.agent_mcp_url
        return settings.mcp_resource_url.rstrip("/") + "/mcp"

    # ------------------------------------------------------------- public API
    def call(self, tool: str, arguments: dict | None = None) -> dict[str, Any]:
        """Execute one MCP tool call and return its structured result dict."""
        return asyncio.run(self._call(tool, arguments or {}))

    def call_many(self, tool: str, arguments_list: list[dict]) -> list[tuple[Any, float]]:
        """Execute the same tool concurrently in ONE client session.

        Used to fetch candidate menus in parallel instead of opening a new
        MCP session per restaurant. Returns ``(result | CommerceError,
        latency_ms)`` per arguments item, in input order — failures are
        values, so one bad restaurant never aborts the batch.
        """
        return asyncio.run(self._call_many(tool, arguments_list))

    async def _call_many(self, tool: str, arguments_list: list[dict]):
        if self.transport == "http":
            return await self._call_many_http(tool, arguments_list)
        return await self._call_many_memory(tool, arguments_list)

    async def _timed(self, session, tool: str, arguments: dict):
        start = time.perf_counter()
        try:
            result = await session.call_tool(tool, arguments)
            return self._extract(result), round((time.perf_counter() - start) * 1000, 1)
        except CommerceError as e:
            return e, round((time.perf_counter() - start) * 1000, 1)

    async def _call_many_memory(self, tool: str, arguments_list: list[dict]):
        from mcp.server.auth.middleware.auth_context import auth_context_var
        from mcp.server.auth.middleware.bearer_auth import AuthenticatedUser

        from app.mcp.server import mcp_server

        access = await self._access_token()
        handle = auth_context_var.set(AuthenticatedUser(access))
        try:
            async with create_connected_server_and_client_session(mcp_server) as session:
                await session.initialize()
                return await asyncio.gather(
                    *(self._timed(session, tool, a) for a in arguments_list))
        finally:
            auth_context_var.reset(handle)

    async def _call_many_http(self, tool: str, arguments_list: list[dict]):
        import httpx
        from mcp.client.streamable_http import streamable_http_client

        headers = {"Authorization": f"Bearer {self.token}"} if self.token else {}
        async with httpx.AsyncClient(headers=headers, timeout=60) as http_client:
            async with streamable_http_client(self.url, http_client=http_client) as (read, write, _):
                async with ClientSession(read, write) as session:
                    await session.initialize()
                    return await asyncio.gather(
                        *(self._timed(session, tool, a) for a in arguments_list))

    # ------------------------------------------------------------ transports
    async def _call(self, tool: str, arguments: dict):
        if self.transport == "http":
            result = await self._call_http(tool, arguments)
        else:
            result = await self._call_memory(tool, arguments)
        return self._extract(result)

    async def _call_memory(self, tool: str, arguments: dict):
        from mcp.server.auth.middleware.auth_context import auth_context_var
        from mcp.server.auth.middleware.bearer_auth import AuthenticatedUser

        from app.mcp.server import JWTTokenVerifier, mcp_server

        access = await self._access_token()
        handle = auth_context_var.set(AuthenticatedUser(access))
        try:
            async with create_connected_server_and_client_session(mcp_server) as session:
                await session.initialize()
                return await session.call_tool(tool, arguments)
        finally:
            auth_context_var.reset(handle)

    async def _call_http(self, tool: str, arguments: dict):
        import httpx
        from mcp.client.streamable_http import streamable_http_client

        headers = {"Authorization": f"Bearer {self.token}"} if self.token else {}
        async with httpx.AsyncClient(headers=headers, timeout=60) as http_client:
            async with streamable_http_client(self.url, http_client=http_client) as (read, write, _):
                async with ClientSession(read, write) as session:
                    await session.initialize()
                    return await session.call_tool(tool, arguments)

    async def _access_token(self):
        """Resolve the SDK AccessToken for this user (JWT verified if present)."""
        if self.token:
            from app.mcp.server import JWTTokenVerifier

            access = await JWTTokenVerifier().verify_token(self.token)
            if access is None:
                raise CommerceError("Invalid or expired token", code="UNAUTHORIZED", status_code=401)
            return access
        from mcp.server.auth.provider import AccessToken

        return AccessToken(
            token="internal-agent-session",
            client_id=str(self.user.id),
            scopes=[],
            subject=str(self.user.id),
            claims={"user_id": self.user.id, "email": self.user.email},
        )

    # ---------------------------------------------------------------- errors
    @staticmethod
    def _extract(result) -> dict[str, Any]:
        if getattr(result, "isError", False):
            text = ""
            for item in getattr(result, "content", []) or []:
                text = getattr(item, "text", "") or text
            m = _ERROR_RE.search(text or "")
            if m:
                raise CommerceError(m.group(2).strip(), code=m.group(1))
            raise CommerceError((text or "MCP tool error").strip(), code="MCP_ERROR")
        structured = getattr(result, "structuredContent", None)
        if isinstance(structured, dict):
            return structured
        for item in getattr(result, "content", []) or []:
            text = getattr(item, "text", None)
            if text:
                try:
                    data = json.loads(text)
                    return data if isinstance(data, dict) else {"result": data}
                except (TypeError, ValueError):
                    continue
        return {}
