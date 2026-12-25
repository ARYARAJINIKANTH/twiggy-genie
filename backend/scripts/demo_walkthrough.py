#!/usr/bin/env python3
"""Competition walkthrough demo — executes steps 1–15 of docs/WALKTHROUGH.md
against a RUNNING server, mixing REST and a real external MCP client
(Streamable HTTP). Prints PASS/FAIL per step; exits non-zero on any failure.

Usage (server running on :8000):
    cd backend && python scripts/demo_walkthrough.py
    TWIGGY_BASE_URL=http://localhost:8000 python scripts/demo_walkthrough.py
"""
import asyncio
import json
import os
import sys
import time
import uuid

import httpx

BASE = os.environ.get("TWIGGY_BASE_URL", "http://127.0.0.1:8000").rstrip("/")

PASS, FAIL = "PASS", "FAIL"
results: list[tuple[str, str, str]] = []


def report(step: str, ok: bool, detail: str = "") -> None:
    results.append((step, PASS if ok else FAIL, detail))
    print(f"[{PASS if ok else FAIL}] {step}" + (f" — {detail}" if detail else ""))


def payload(result) -> dict:
    return result.structuredContent or json.loads(result.content[0].text)


async def main() -> int:
    from mcp.client.session import ClientSession
    from mcp.client.streamable_http import streamable_http_client

    email = f"demo-{uuid.uuid4().hex[:8]}@twiggy.local"
    password = "demo1234"

    # 1-2. Register + login (veg, peanut allergy, Chennai, ₹500 budget, address)
    with httpx.Client(base_url=BASE, timeout=60) as c:
        r = c.post("/api/auth/signup", json={
            "name": "Walkthrough User", "email": email, "password": password,
            "diet": "veg", "allergens": ["peanut"], "city": "Chennai",
            "budget": 500, "address": "12 Demo Street, Chennai"})
        report("1. Register user (veg / peanut allergy / Chennai / ₹500)", r.status_code == 201, r.text[:120])
        if r.status_code != 201:
            return finish()
        token = r.json()["access_token"]
        headers = {"Authorization": f"Bearer {token}"}
        login = c.post("/api/auth/login", json={"email": email, "password": password})
        report("2. Login returns a fresh JWT", login.status_code == 200 and bool(login.json().get("access_token")))
        me = c.get("/api/auth/me", headers=headers).json()
        report("   Profile persisted (diet/allergens/city/budget/address)",
               me.get("diet") == "veg" and me.get("allergens") == ["peanut"]
               and me.get("city") == "Chennai" and "Demo Street" in (me.get("address") or ""),
               f"{me.get('diet')}, {me.get('allergens')}, {me.get('city')}, ₹{me.get('default_budget')}")

        # 3. REST restaurant search
        rests = c.get("/api/restaurants", params={"city": "Chennai", "diet": "veg", "limit": 5}, headers=headers).json()
        rest_list = rests.get("restaurants") or rests or []
        report("3. REST search: Chennai restaurants with veg options", bool(rest_list),
               f"{len(rest_list)} returned; first: {rest_list[0]['name'] if rest_list else '-'}")

    # 4 + 14-15. Independent external MCP client: connect, discover 8 tools
    http_client = httpx.AsyncClient(base_url=BASE, headers={"Authorization": f"Bearer {token}"}, timeout=60)
    async with streamable_http_client(BASE + "/mcp", http_client=http_client) as (read, write, _):
        async with ClientSession(read, write) as s:
            await s.initialize()
            tools = await s.list_tools()
            names = [t.name for t in tools.tools]
            expected = ["search_restaurants", "get_menu", "add_to_cart", "view_cart",
                        "preview_order", "place_order", "track_order", "cancel_order"]
            report("4. External MCP client discovers all 8 tools", names == expected, ", ".join(names))

            # 5. Menu via MCP (safe_only) + find a peanut dish in the same menu for step 12
            search = await s.call_tool("search_restaurants",
                                       {"city": "Chennai", "diet": "veg", "max_price": 300, "limit": 5})
            candidates = payload(search)["restaurants"]
            chosen = safe_dish = peanut_dish = None
            for rest in candidates:
                menu = payload(await s.call_tool("get_menu", {"restaurant_id": rest["id"], "safe_only": True}))
                safe = menu.get("dishes") or []
                full = payload(await s.call_tool("get_menu", {"restaurant_id": rest["id"], "safe_only": False}))
                peanut = [d for d in full.get("dishes", []) if "peanut" in (d.get("allergens") or [])]
                if safe and peanut:
                    chosen, safe_dish, peanut_dish = rest, safe[0], peanut[0]
                    break
                if safe and chosen is None:
                    chosen, safe_dish = rest, safe[0]
            report("5. MCP get_menu(safe_only=True) returns veg + peanut-safe dishes",
                   bool(safe_dish), f"{safe_dish['id']} {safe_dish['name']} @ {chosen['name']}" if safe_dish else "")
            if not safe_dish:
                return finish()

            # 6. Add to cart via MCP
            add = await s.call_tool("add_to_cart", {"dish_id": safe_dish["id"], "quantity": 1})
            cart = payload(add) if not add.isError else {}
            item_id = (cart.get("items") or [{}])[-1].get("id")
            report("6. MCP add_to_cart", not add.isError and item_id is not None,
                   f"cart total ₹{cart.get('total')}")

            # 7. Quantity change via REST, 8. view via MCP
            with httpx.Client(base_url=BASE, timeout=60) as c:
                upd = c.patch(f"/api/cart/items/{item_id}", json={"quantity": 2}, headers=headers)
                report("7. REST PATCH quantity → 2", upd.status_code == 200, upd.text[:100])
            view = payload(await s.call_tool("view_cart", {}))
            qty = (view.get("items") or [{}])[0].get("quantity")
            report("8. MCP view_cart shows quantity 2", not view.get("isError") and qty == 2,
                   f"total ₹{view.get('total')}")

            # 12. Allergen restriction: peanut dish from the same restaurant must be blocked
            if peanut_dish:
                blocked = await s.call_tool("add_to_cart", {"dish_id": peanut_dish["id"], "quantity": 1})
                text = blocked.content[0].text if blocked.content else ""
                report("12. Allergen guardrail: peanut dish blocked server-side",
                       blocked.isError, text[:110])
            else:
                report("12. Allergen guardrail", False, "no peanut dish found in candidate menus")

            # 9. Preview via MCP (backend-minted confirmation)
            preview = payload(await s.call_tool("preview_order", {}))
            conf = preview.get("confirmation_id") or ""
            report("9. MCP preview_order mints confirmation (id masked)",
                   bool(conf), f"total ₹{preview.get('total')}, ETA {preview.get('eta_minutes')} min, "
                               f"expires in {preview.get('expires_in_seconds')}s")
            conf_saved = conf

            # 11b. Invented confirmation must be rejected BEFORE the real one is used
            bad = await s.call_tool("place_order", {"confirmation_id": "invented-by-an-llm"})
            report("11. Invented confirmation_id rejected", bad.isError,
                   (bad.content[0].text if bad.content else "")[:110])

            # 10. Explicit confirmation → place
            placed = await s.call_tool("place_order", {"confirmation_id": conf_saved})
            order = payload(placed) if not placed.isError else {}
            report("10. MCP place_order with valid confirmation", not placed.isError,
                   f"order #{order.get('id')} status={order.get('status')} total=₹{order.get('total')}")
            order_id = order.get("id")

            # 13. Track via MCP
            tracked = payload(await s.call_tool("track_order", {"order_id": order_id}))
            report("13. MCP track_order", tracked.get("status") == "PLACED",
                   f"status={tracked.get('status')}, ETA {tracked.get('eta_minutes')} min")

            # (bonus) cancel a second tiny order to show cancellation rules
            with httpx.Client(base_url=BASE, timeout=60) as c:
                d = c.get("/api/search", params={"q": "dosa", "limit": 1}, headers=headers)
                dish2 = (d.json().get("dishes") or [None])[0] if d.status_code == 200 else None
            if not dish2:
                report("14. MCP cancel_order on a fresh order", False,
                       f"setup dish search failed (HTTP {d.status_code})")
            else:
                a2 = await s.call_tool("add_to_cart", {"dish_id": dish2["id"], "quantity": 1})
                p2 = payload(await s.call_tool("preview_order", {})) if not a2.isError else {}
                o2 = payload(await s.call_tool("place_order", {"confirmation_id": p2.get("confirmation_id", "")})) if p2.get("confirmation_id") else {}
                cancelled = payload(await s.call_tool("cancel_order", {"order_id": o2.get("id")})) if o2.get("id") else {}
                report("14. MCP cancel_order on a fresh order", cancelled.get("status") == "CANCELLED",
                       f"order #{o2.get('id')} → {cancelled.get('status')}")

    # 15b. Genie chat trace proves MCP execution + never auto-places
    with httpx.Client(base_url=BASE, timeout=120) as c:
        chat = c.post("/api/chat", json={"message": "show my cart"}, headers=headers).json()
        via_mcp = [t for t in chat.get("trace") or [] if t.get("via_mcp")]
        report("15. Genie chat executes via MCP (trace via_mcp=True)",
               bool(via_mcp) and chat.get("order") is None,
               f"{len(via_mcp)} MCP calls this turn; tools={[t['tool'] for t in via_mcp]}")

    return finish()


def finish() -> int:
    failed = [r for r in results if r[1] == FAIL]
    print("=" * 72)
    print(f"WALKTHROUGH: {len(results) - len(failed)}/{len(results)} steps passed"
          + ("" if not failed else f"; FAILED: {[f[0] for f in failed]}"))
    return 1 if failed else 0


if __name__ == "__main__":
    raise SystemExit(asyncio.run(main()))
