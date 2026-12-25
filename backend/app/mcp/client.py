"""Synchronous in-process MCP client used by Genie.

It executes FastMCP's actual registered tool interface (not commerce helpers)
and authenticates the call against the same JWT verifier used by the HTTP MCP
transport.
"""
from __future__ import annotations

import asyncio

from mcp.server.auth.middleware.auth_context import auth_context_var
from mcp.server.auth.middleware.bearer_auth import AuthenticatedUser


class MCPToolError(Exception):
    def __init__(self, message: str):
        super().__init__(message)
        self.message = message


def call_mcp_tool(name: str, arguments: dict, token: str):
    from app.mcp.server import JWTTokenVerifier, mcp_server

    async def invoke():
        access = await JWTTokenVerifier().verify_token(token)
        if access is None:
            raise MCPToolError("Authentication required: invalid bearer token")

        auth_token = auth_context_var.set(AuthenticatedUser(access))
        try:
            return await mcp_server.call_tool(name, arguments)
        finally:
            auth_context_var.reset(auth_token)

    try:
        return asyncio.run(invoke())
    except MCPToolError:
        raise
    except Exception as exc:
        raise MCPToolError(str(exc)) from exc
