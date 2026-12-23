#!/usr/bin/env python3
"""Minimal end-to-end MCP client for Twiggy Genie (Streamable HTTP).

    pip install mcp httpx
    python docs/mcp_client_example.py http://localhost:8000

Gets an eval token, proves unauthenticated access is rejected, then runs:
search_restaurants -> get_menu -> add_to_cart -> view_cart -> preview_order
-> place_order -> track_order.
"""
import asyncio
import json
import sys

import httpx
from mcp.client.session import ClientSession
from mcp.client.streamable_http import streamable_http_client

BASE = (sys.argv[1] if len(sys.argv) > 1 else "http://localhost:8000").rstrip("/")


def payload(result):
    if result.structuredContent:
        return result.structuredContent
    return json.loads(result.content[0].text)


async def main():
    async with httpx.AsyncClient(base_url=BASE) as c:
        token = (await c.post("/api/eval/token", json={
            "diet": "veg", "allergens": ["peanut"], "city": "Chennai", "budget": 500,
        })).json()["token"]
    print("token acquired")

    try:
        async with streamable_http_client(BASE + "/mcp") as (read, write, _):
            async with ClientSession(read, write) as s:
                await s.initialize()
        print("WARNING: unauthenticated access was NOT rejected")
    except Exception:
        print("unauthenticated access correctly rejected (401)")

    http_client = httpx.AsyncClient(
        base_url=BASE, headers={"Authorization": f"Bearer {token}"}, timeout=30)
    async with streamable_http_client(BASE + "/mcp", http_client=http_client) as (read, write, _):
        async with ClientSession(read, write) as s:
            await s.initialize()
            tools = await s.list_tools()
            print("tools:", [t.name for t in tools.tools])

            rests = payload(await s.call_tool(
                "search_restaurants", {"cuisine": "South Indian", "max_price": 200, "limit": 3}))["restaurants"]
            print("restaurants:", [(r["name"], r["min_price"]) for r in rests])
            menu = payload(await s.call_tool(
                "get_menu", {"restaurant_id": rests[0]["id"], "safe_only": True}))
            dish = menu["dishes"][0]
            print("dish:", dish["name"], dish["price"])

            cart = payload(await s.call_tool("add_to_cart", {"dish_id": dish["id"], "quantity": 1}))
            print("cart total:", cart["total"])

            preview = payload(await s.call_tool("preview_order", {}))
            print("preview total:", preview["total"], "| confirmation expires in", preview["expires_in_seconds"], "s")

            order = payload(await s.call_tool("place_order", {"confirmation_id": preview["confirmation_id"]}))
            print("placed order:", order["id"], order["status"], order["total"])

            tracked = payload(await s.call_tool("track_order", {"order_id": order["id"]}))
            print("status:", tracked["status"], "| ETA:", tracked["eta_minutes"], "min")


if __name__ == "__main__":
    asyncio.run(main())
