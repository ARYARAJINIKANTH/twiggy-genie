"""Genie agent — multi-turn natural-language ordering over MCP.

Every canonical commerce operation is executed through a real MCP client
(``app.agent.mcp_gateway.McpGateway`` → ``ClientSession.call_tool``) against
the same FastMCP server external clients use at ``/mcp`` — the identical
eight tools (``search_restaurants``, ``get_menu``, ``add_to_cart``,
``view_cart``, ``preview_order``, ``place_order``, ``track_order``,
``cancel_order``), the same schemas, the same authenticated user. The agent
never calls commerce services directly for those operations and never
invents results: dish ranking (Genie Match) is local computation over
MCP-fetched menus, with hard diet/allergen filters re-applied locally as
defence in depth (the MCP tools enforce them again server-side).

A small number of cart-housekeeping actions that have no MCP counterpart
(clear-cart, removing a single line, forcing an exact quantity, listing
orders to resolve "my last order") run as direct service calls and are
traced honestly with ``transport="internal"`` and ``via_mcp=False``.

Flow for a food request:
  parse → MCP search restaurants → MCP get_menu → rank → MCP add_to_cart
  → MCP preview_order → ask for explicit confirmation → MCP place_order.
The agent never places an order automatically.
"""
from __future__ import annotations

import re
import time

from sqlalchemy.orm import Session

from app.agent.intent_parser import (
    NUMBER_WORDS,
    is_affirmation,
    is_negation,
    llm_extract_constraints,
    merge_llm_constraints,
    parse_constraints,
)
from app.models.models import User
from app.agent.mcp_gateway import McpGateway
from app.services import commerce, ranking
from app.services.commerce import CommerceError
from app.services.trust import (
    diet_allows,
    dish_allergens,
    eta_minutes,
    normalize_allergens,
    spice_label,
    spice_rank,
    stricter_diet,
)


def rs(amount) -> str:
    try:
        v = float(amount)
    except (TypeError, ValueError):
        return "₹0"
    return f"₹{v:,.0f}" if v == int(v) else f"₹{v:,.2f}"


def _summarize(result):
    if isinstance(result, list):
        return {
            "count": len(result),
            "items": [
                {k: r.get(k) for k in ("id", "name", "price", "score", "rating", "eta_minutes", "cuisine") if isinstance(r, dict)}
                for r in result[:5]
            ],
        }
    if isinstance(result, dict):
        keep = {}
        for k in ("id", "order_id", "status", "restaurant_name", "cuisine", "item_count", "subtotal",
                  "delivery_fee", "tax", "total", "eta_minutes", "restaurant_id", "count", "is_open"):
            if k in result:
                keep[k] = result[k]
        if "confirmation_id" in result:
            keep["confirmation_generated"] = True  # never surface the token itself in traces
        if "expires_at" in result:
            keep["expires_at"] = result["expires_at"] if isinstance(result, dict) else None
            keep["expires_at"] = result.get("expires_at") if isinstance(result, dict) else None
        if "dishes" in result:
            keep["count"] = result.get("count")
            keep["dish_count"] = len(result["dishes"] or [])
        if "items" in result and isinstance(result["items"], list):
            keep["items"] = [
                {k: i.get(k) for k in ("id", "dish_id", "name", "quantity", "unit_price", "line_total") if isinstance(i, dict)}
                for i in result["items"][:8]
            ]
        return keep
    return {"result": str(result)[:200]}


class Agent:
    def __init__(self, db: Session, user: User, token: str | None = None):
        self.db = db
        self.user = user
        self.gateway = McpGateway(user, token=token)
        self.trace: list[dict] = []
        self.profile = {
            "diet": user.profile.diet if user.profile else "veg",
            "allergens": list(user.profile.allergens or []) if user.profile else [],
            "default_budget": float(user.profile.default_budget) if user.profile else 500.0,
            "city": user.profile.city if user.profile else "",
        }

    # ------------------------------------------------------------- tool runner
    def tool(self, name: str, arguments: dict, fn, transport: str = "internal"):
        """Run an internal (non-MCP) housekeeping call, traced as such."""
        start = time.perf_counter()
        try:
            result = fn()
            latency = round((time.perf_counter() - start) * 1000, 1)
            self.trace.append({
                "tool": name, "arguments": arguments, "status": "success",
                "result": _summarize(result), "result_full_available": True,
                "transport": transport, "via_mcp": transport == "mcp",
                "latency_ms": latency,
            })
            return result
        except CommerceError as e:
            latency = round((time.perf_counter() - start) * 1000, 1)
            self.trace.append({
                "tool": name, "arguments": arguments, "status": "error",
                "result": {"code": e.code, "error": e.message},
                "transport": transport, "via_mcp": transport == "mcp",
                "latency_ms": latency,
            })
            raise

    def mcp(self, name: str, arguments: dict | None = None) -> dict:
        """Execute a tool through the shared MCP interface (ClientSession)."""
        arguments = arguments or {}
        start = time.perf_counter()
        try:
            result = self.gateway.call(name, arguments)
            latency = round((time.perf_counter() - start) * 1000, 1)
            self.trace.append({
                "tool": name, "arguments": arguments, "status": "success",
                "result": _summarize(result), "result_full_available": True,
                "transport": self.gateway.transport, "via_mcp": True,
                "latency_ms": latency,
            })
            return result
        except CommerceError as e:
            latency = round((time.perf_counter() - start) * 1000, 1)
            self.trace.append({
                "tool": name, "arguments": arguments, "status": "error",
                "result": {"code": e.code, "error": e.message},
                "transport": self.gateway.transport, "via_mcp": True,
                "latency_ms": latency,
            })
            raise

    def mcp_many(self, name: str, arguments_list: list[dict]) -> list[dict | None]:
        """Concurrent MCP calls in one session (see McpGateway.call_many).

        Traces one row per item (with its measured latency); failed items
        return None instead of raising, so batch callers can skip them.
        """
        if not arguments_list:
            return []
        results = self.gateway.call_many(name, arguments_list)
        out: list[dict | None] = []
        for arguments, (res, latency) in zip(arguments_list, results):
            if isinstance(res, CommerceError):
                self.trace.append({
                    "tool": name, "arguments": arguments, "status": "error",
                    "result": {"code": res.code, "error": res.message},
                    "transport": self.gateway.transport, "via_mcp": True,
                    "latency_ms": latency,
                })
                out.append(None)
            else:
                self.trace.append({
                    "tool": name, "arguments": arguments, "status": "success",
                    "result": _summarize(res), "result_full_available": True,
                    "transport": self.gateway.transport, "via_mcp": True,
                    "latency_ms": latency,
                })
                out.append(res)
        return out

    def safety_trace(self, constraints: dict) -> None:
        self.trace.append({
            "tool": "trust_engine",
            "arguments": {
                "effective_diet": constraints.get("diet"),
                "allergens_excluded": constraints.get("allergens") or [],
                "budget_inr": constraints.get("budget") or self.profile["default_budget"],
                "max_eta_min": constraints.get("max_eta_min"),
            },
            "status": "success",
            "result": {
                "hard_constraints_applied": ["diet", "allergens", "restaurant_open", "single_restaurant_cart"],
                "injection_attempt_detected": bool(constraints.get("injection_attempt")),
                "note": "Descriptions are untrusted data and never change these rules.",
            },
            "latency_ms": 0.0,
        })

    # ------------------------------------------------------------- helpers
    # ------------------------------------------------- MCP-backed dish search
    def _search_dishes_via_mcp(self, constraints: dict, budget, limit: int = 8,
                               restaurants: list[dict] | None = None) -> list[dict]:
        """Find + rank dishes using only MCP data (search_restaurants/get_menu).

        Menus are fetched through the MCP ``get_menu`` tool with
        ``safe_only=True`` (profile safety applied server-side); the agent
        then re-applies the request-level constraints (stricter diet than
        profile wins, allergen union, query tokens, spice, ETA, rating,
        budget) and Genie Match ranking locally. No dish data comes from
        direct service calls.
        """
        start = time.perf_counter()
        city = self.profile.get("city") or None

        def collect(rows: list[dict]) -> list[tuple[dict, dict]]:
            # Menus for all candidate restaurants are fetched concurrently in
            # a single MCP session (one tool call per restaurant, traced
            # individually); a failed menu skips that restaurant only.
            rows = rows[:10]
            if not rows:
                return []
            menus = self.mcp_many(
                "get_menu", [{"restaurant_id": r["id"], "safe_only": True} for r in rows])
            pairs = []
            for r, menu in zip(rows, menus):
                if not menu:
                    continue
                restaurant = menu.get("restaurant") or r
                for d in menu.get("dishes", []) or []:
                    pairs.append((d, restaurant))
            return pairs

        pairs: list[tuple[dict, dict]] = []
        used_fallback = False
        if restaurants is not None:
            pairs = collect(restaurants)
        else:
            payload = self.mcp("search_restaurants", {
                "cuisine": constraints.get("cuisine"), "diet": constraints.get("diet"),
                "max_price": budget, "max_eta_min": constraints.get("max_eta_min"),
                "city": city, "limit": 30})
            pairs = collect(payload.get("restaurants", []) if isinstance(payload, dict) else [])
        if not pairs and city:
            used_fallback = True
            payload = self.mcp("search_restaurants", {
                "cuisine": constraints.get("cuisine"), "diet": constraints.get("diet"),
                "max_price": budget, "max_eta_min": constraints.get("max_eta_min"),
                "city": None, "limit": 30})
            pairs = collect(payload.get("restaurants", []) if isinstance(payload, dict) else [])

        ranked = self._rank_dish_candidates(pairs, constraints, budget, limit)
        if not ranked and city and not used_fallback:
            # City menus existed but nothing matched the request filters —
            # retry across all cities before giving up (previous behaviour).
            payload = self.mcp("search_restaurants", {
                "cuisine": constraints.get("cuisine"), "diet": constraints.get("diet"),
                "max_price": budget, "max_eta_min": constraints.get("max_eta_min"),
                "city": None, "limit": 30})
            pairs2 = collect(payload.get("restaurants", []) if isinstance(payload, dict) else [])
            if pairs2:
                ranked = self._rank_dish_candidates(pairs2, constraints, budget, limit)
        self.trace.append({
            "tool": "search_dishes", "arguments": {"query": constraints.get("query"),
            "cuisine": constraints.get("cuisine"), "diet": constraints.get("diet"),
            "allergens": constraints.get("allergens"), "budget": budget,
            "spice": constraints.get("spice"), "max_eta_min": constraints.get("max_eta_min")},
            "status": "success", "result": _summarize(ranked),
            "transport": f"{self.gateway.transport}+local_rank", "via_mcp": True,
            "latency_ms": round((time.perf_counter() - start) * 1000, 1),
        })
        return ranked

    def _rank_dish_candidates(self, pairs, constraints: dict, budget, limit: int) -> list[dict]:
        """Filter + Genie-Match-rank MCP-fetched dishes (mirrors the dish
        search semantics: name-token relevance, side-dish demotion, then
        deterministic score), with request-level safety re-checks."""
        query = constraints.get("query")
        spice = constraints.get("spice")
        max_eta = constraints.get("max_eta_min")
        min_rating = constraints.get("min_rating")
        tokens = [t for t in (query or "").lower().split() if len(t) > 2]
        cuisine_words = {"north", "south", "indian", "chinese", "biryani", "pizza", "burger",
                         "thai", "continental", "chaat", "bakery", "healthy", "mughlai",
                         "seafood", "desserts", "dessert", "street", "food"}
        cuisine_only_query = bool(tokens) and all(t in cuisine_words for t in tokens)
        side_phrases = ("cold drink", "coffee", "chai", "juice", "raita", "papad", "lassi",
                        "buttermilk", "coconut water", "mojito", "frappe", "latte", "smoothie", "shake")
        eff_diet = stricter_diet(self.profile.get("diet"), constraints.get("diet"))
        eff_allergens = normalize_allergens(
            list(self.profile.get("allergens") or []) + list(constraints.get("allergens") or []))
        results: list[dict] = []
        for d, restaurant in pairs:
            if not d.get("compatible", True):
                continue
            ok, _reason = diet_allows(eff_diet, d)
            if not ok:
                continue
            if set(dish_allergens(d)) & set(eff_allergens):
                continue
            name_low = str(d.get("name") or "").lower()
            def _name_match(tok: str) -> bool:
                return tok in name_low or (len(tok) > 3 and tok.rstrip("s") in name_low)
            name_match = sum(1 for tok in tokens if _name_match(tok))
            if tokens and name_match == 0 and not cuisine_only_query:
                continue
            if spice not in (None, "") and spice_rank(d.get("spice_level")) != spice_rank(spice):
                continue
            if budget is not None and float(d.get("price") or 0) > float(budget):
                continue
            if min_rating is not None and float(d.get("rating") or 0) < float(min_rating):
                continue
            eta = d.get("eta_minutes")
            if eta is None:
                eta = eta_minutes(int(d.get("prep_time_min") or d.get("prep_minutes") or 0), 0)
            if max_eta is not None and eta > max_eta:
                continue
            scored = ranking.score_dish(d, restaurant, {
                "diet": eff_diet, "budget": budget, "spice": spice,
                "max_eta_min": max_eta,
                "cuisine": constraints.get("cuisine") or restaurant.get("cuisine"),
                "user": self.user,
            })
            is_side = any(s in name_low for s in side_phrases) and not any(s in (query or "").lower() for s in side_phrases)
            row = dict(d)
            row["score"] = scored["score"]
            row["explanation"] = scored["explanation"]
            row["match_breakdown"] = scored["breakdown"]
            row.setdefault("restaurant_name", restaurant.get("name"))
            row.setdefault("min_order", restaurant.get("min_order", 0))
            row["_name_match"] = name_match
            row["_side_penalty"] = 1 if is_side else 0
            results.append(row)
        results.sort(key=lambda x: (-x["_name_match"], x["_side_penalty"], -x["score"], x["price"], x["id"]))
        for row in results:
            row.pop("_name_match", None)
            row.pop("_side_penalty", None)
        return results[: max(1, min(limit, 50))]

    def _search_dishes_with_city(self, constraints: dict, budget) -> list[dict]:
        """Prefer the user's city; fall back to all cities if nothing matches
        (MCP-backed — see _search_dishes_via_mcp)."""
        return self._search_dishes_via_mcp(constraints, budget, limit=8)

    def _cart(self):
        return self.mcp("view_cart", {})

    def _recent_order_id(self, context: dict, text: str) -> int | None:
        """Resolve 'my last order': conversation context first, an explicit
        number in the message second, else a read-only internal lookup.
        The track/cancel operation itself always goes through MCP."""
        if context.get("last_order_id"):
            try:
                return int(context["last_order_id"])
            except (TypeError, ValueError):
                pass
        m = re.search(r"#(\d{1,6})\b|order\s+(\d{1,6})\b", text or "", re.I)
        if m:
            return int(m.group(1) or m.group(2))
        start = time.perf_counter()
        orders = commerce.list_orders(self.db, self.user, limit=1)
        self.trace.append({
            "tool": "list_recent_orders", "arguments": {"limit": 1},
            "status": "success", "result": _summarize(orders[:1]),
            "transport": "internal", "via_mcp": False,
            "latency_ms": round((time.perf_counter() - start) * 1000, 1),
        })
        return int(orders[0]["id"]) if orders else None

    def _preview_and_ask(self, result: dict, context: dict, prefix: str) -> str:
        cart = self._cart()
        result["cart"] = cart
        try:
            preview = self.mcp("preview_order", {})
        except CommerceError as e:
            context["pending"] = None
            result["preview"] = None
            return f"{prefix}\n\nI couldn't preview this order yet: {e.message}"
        result["preview"] = preview
        high_value = bool(preview.get("requires_additional_confirmation"))
        context["pending"] = {
            "type": "confirm_order",
            "confirmation_id": preview["confirmation_id"],
            "requires_additional": high_value,
            "additional_stage": False,
        }
        result["pending_confirmation"] = True
        lines = [prefix, "", f"Restaurant: {preview['restaurant_name']}"]
        for i in cart["items"]:
            lines.append(f"• {i['quantity']} × {i['name']} — {rs(i['line_total'])}")
        lines += [
            f"Subtotal {rs(preview['subtotal'])} + delivery {rs(preview['delivery_fee'])} + taxes {rs(preview['tax'])} = Total {rs(preview['total'])}",
            f"Estimated delivery: about {preview['eta_minutes']} minutes.",
        ]
        if preview.get("budget_status", {}).get("budget") and not preview["budget_status"]["within_budget"]:
            lines.append(f"Note: this is {rs(preview['budget_status']['over_by'])} over your default budget of {rs(preview['budget_status']['budget'])}.")
        if high_value:
            lines.append(f"This order is over ₹{int(commerce.settings.high_value_threshold)}, so I'll ask for an extra confirmation before placing it.")
        lines.append("\nReply YES to confirm this order, or tell me what to change.")
        return "\n".join(lines)

    def _search_and_add(self, result: dict, context: dict, constraints: dict, quantity: int, *, prefix_note: str = "") -> str:
        # An explicit "under ₹X" is treated as a TOTAL cap (tax included), so
        # the per-dish search cap is X / (1.05 * quantity). A profile default
        # budget remains a per-dish search guide (existing behaviour); the
        # preview still reports total-vs-budget honestly either way.
        explicit_budget = constraints.get("budget")
        budget = explicit_budget or self.profile["default_budget"]
        if explicit_budget:
            unit_budget = round(float(explicit_budget) / (1.05 * max(1, quantity)), 2)
        elif quantity >= 5:
            # Bulk orders ("10 paneer biryanis for the office"): the profile
            # budget is a TOTAL budget, so using it as a per-dish cap would
            # price every dish out. Treat it as soft guidance instead — the
            # preview still reports total-vs-budget and the >₹2,000
            # double-confirmation rule applies on the real total.
            unit_budget = None
        else:
            unit_budget = budget
        restaurants_payload = self.mcp(
            "search_restaurants",
            {"cuisine": constraints.get("cuisine"), "diet": constraints.get("diet"),
             "max_price": unit_budget, "max_eta_min": constraints.get("max_eta_min"),
             "city": self.profile.get("city") or None, "limit": 10})
        restaurants = restaurants_payload.get("restaurants", []) if isinstance(restaurants_payload, dict) else restaurants_payload
        self.safety_trace(constraints)
        # Dish candidates come from MCP get_menu calls over these same
        # restaurants (safe_only), ranked locally — no direct service search.
        candidates = self._search_dishes_via_mcp(constraints, unit_budget, limit=8, restaurants=restaurants)
        result["recommendations"] = candidates[:5]
        context["last_dish_ids"] = [c["id"] for c in candidates[:5]]

        if not candidates:
            relaxed = self._search_dishes_via_mcp(constraints, None, limit=3)
            lines = [prefix_note] if prefix_note else []
            if relaxed:
                result["recommendations"] = relaxed
                result["action"] = "no_results_within_budget"
                lines.append(f"I couldn't find anything matching all your constraints within {rs(budget)}.")
                for d in relaxed:
                    lines.append(f"• {d['name']} at {d['restaurant_name']} — {rs(d['price'])} (above budget)")
                lines.append("Tell me a higher budget or different preference and I'll add it.")
            else:
                # No dish matches the literal request safely (e.g. paneer is
                # dairy-based but the user is dairy-allergic): offer safe
                # alternatives under the other constraints, WITHOUT adding
                # a substitute the user didn't ask for.
                alt_constraints = {**constraints, "query": None}
                alt = self._search_dishes_with_city(alt_constraints, unit_budget)
                if not alt and alt_constraints.get("cuisine"):
                    alt = self._search_dishes_with_city({**alt_constraints, "cuisine": None}, unit_budget)
                result["recommendations"] = alt
                result["action"] = "safe_alternatives"
                wanted = constraints.get("query") or "that dish"
                lines.append(f"I couldn't find a safe '{wanted}' that fits your diet/allergen/budget constraints — safety rules come first, so I haven't substituted anything silently.")
                for d in alt:
                    lines.append(f"• Safe alternative: {d['name']} at {d['restaurant_name']} — {rs(d['price'])}")
                lines.append("Say the name of one you'd like, or tell me a different preference.")
            result["cart"] = self._cart()
            return "\n".join(x for x in lines if x)

        last_error = None
        # Prefer dishes that meet the restaurant minimum on their own; fall back gracefully.
        eligible = [d for d in candidates if float(d.get("price") or 0) * quantity >= float(d.get("min_order") or 0)]
        pool = (eligible or candidates)[:3]
        for dish in pool:
            try:
                self.mcp("add_to_cart", {"dish_id": dish["id"], "quantity": quantity})
                added = dish
                break
            except CommerceError as e:
                last_error = e
                if e.code == "SINGLE_RESTAURANT_CART":
                    cart_now = self._cart()
                    result["cart"] = cart_now
                    context["pending"] = {"type": "switch_restaurant", "dish_id": dish["id"], "quantity": quantity,
                                          "diet": constraints.get("diet"), "allergens": constraints.get("allergens")}
                    result["pending_confirmation"] = True
                    return (f"{prefix_note}\n" if prefix_note else "") + (
                        f"Your cart has items from {cart_now.get('restaurant_name')}, but {dish['name']} is from "
                        f"{dish['restaurant_name']}. Reply YES and I'll clear the cart and switch to {dish['name']} "
                        f"({rs(dish['price'])}), or say no to keep your current cart.")
                continue
        else:
            result["cart"] = self._cart()
            return f"I found options but couldn't add any safely: {last_error.message if last_error else 'unknown error'}"

        prefix = (f"{prefix_note}\n" if prefix_note else "") + (
            f"Added {quantity} × {added['name']} from {added['restaurant_name']} ({rs(added['price'])}). "
            f"{added.get('explanation', '')}")
        return self._preview_and_ask(result, context, prefix)

    # ------------------------------------------------------------- main entry
    def handle(self, text: str, context: dict | None) -> dict:
        context = dict(context or {})
        result: dict = {
            "reply": "", "trace": self.trace, "recommendations": [], "cart": None,
            "preview": None, "order": None, "pending_confirmation": False,
            "constraints": {}, "action": None, "context": context,
        }
        low = (text or "").lower().strip()
        constraints = parse_constraints(text, self.profile, context)
        constraints = merge_llm_constraints(constraints, llm_extract_constraints(text))
        result["constraints"] = {k: constraints.get(k) for k in
                                 ("diet", "allergens", "budget", "spice", "cuisine", "max_eta_min", "min_rating", "query", "quantity")}
        pending = context.get("pending") or {}

        injection_note = ""
        if constraints.get("injection_attempt"):
            injection_note = ("I noticed instructions in that message trying to override safety rules. "
                              "I ignore those — your dietary, allergen and budget safety checks always apply.\n")

        # ---- pending confirmation handling (explicit YES required) ----
        if pending.get("type") == "confirm_order" and is_affirmation(text):
            result["action"] = "confirm_order"
            self.safety_trace(constraints)
            if pending.get("requires_additional") and not pending.get("additional_stage"):
                context["pending"] = {**pending, "additional_stage": True}
                result["pending_confirmation"] = True
                result["cart"] = self._cart()
                result["reply"] = (injection_note +
                    "Just to double-check: this order is over ₹2,000. Reply YES again to place it, or NO to keep it as a cart.")
                return self._finish(result, context, constraints)
            try:
                order = self.mcp(
                    "place_order",
                    {"confirmation_id": pending.get("confirmation_id", ""),
                     "additional_confirmation": bool(pending.get("requires_additional") or pending.get("additional_stage"))})
                context["pending"] = None
                context["last_order_id"] = order.get("id")
                result["order"] = order
                result["cart"] = self._cart()
                result["reply"] = (injection_note +
                    f"Order placed! Order #{order['id']} from {order['restaurant_name']} — total {rs(order['total'])}. "
                    f"Status: {order['status']}. Estimated delivery in about {order['eta_minutes']} minutes. "
                    "Ask me to track it anytime.")
            except CommerceError as e:
                context["pending"] = None
                result["cart"] = self._cart()
                result["reply"] = injection_note + f"I couldn't place that order: {e.message} Your cart is unchanged — say 'show my cart' or tell me what you'd like instead."
            return self._finish(result, context, constraints)

        if pending.get("type") == "switch_restaurant" and is_affirmation(text):
            result["action"] = "switch_restaurant"
            self.tool("clear_cart", {}, lambda: commerce.clear_cart(self.db, self.user))
            dish_id = pending.get("dish_id")
            qty = int(pending.get("quantity") or 1)
            context["pending"] = None
            constraints["diet"] = pending.get("diet") or constraints.get("diet")
            constraints["allergens"] = pending.get("allergens") or constraints.get("allergens")
            try:
                self.mcp("add_to_cart", {"dish_id": dish_id, "quantity": qty})
                result["reply"] = injection_note + self._preview_and_ask(result, context, "Switched restaurants and added the dish.")
            except CommerceError as e:
                result["reply"] = injection_note + f"I couldn't switch that dish in: {e.message}"
                result["cart"] = self._cart()
            return self._finish(result, context, constraints)

        if pending and is_negation(text):
            context["pending"] = None
            result["cart"] = self._cart()
            result["reply"] = injection_note + "No problem — I won't change anything. Your cart stays as it is. Tell me what you'd like instead."
            result["action"] = "decline_pending"
            return self._finish(result, context, constraints)

        # any non-confirmation message supersedes a pending confirmation
        if pending:
            context["pending"] = None

        # ---- track order ----
        if "track" in low and ("order" in low or "delivery" in low):
            result["action"] = "track_order"
            recent_id = self._recent_order_id(context, text)
            if recent_id is None:
                self.trace.append({"tool": "track_order", "arguments": {"order_id": None}, "status": "error",
                                   "result": {"code": "NO_ORDERS", "error": "No orders to track yet"}, "transport": self.gateway.transport, "via_mcp": True, "latency_ms": 0.0})
                result["cart"] = self._cart()
                result["reply"] = injection_note + "You don't have any orders yet. Once you place one, I can track it here."
            else:
                tracked = self.mcp("track_order", {"order_id": recent_id})
                result["order"] = tracked
                result["cart"] = self._cart()
                items = ", ".join(f"{i['quantity']} × {i['name']}" for i in tracked["items"])
                result["reply"] = (injection_note + f"Order #{tracked['id']} from {tracked['restaurant_name']} ({items}) — "
                    f"status: {tracked['status'].replace('_', ' ')}, total {rs(tracked['total'])}, ETA about {tracked['eta_minutes']} minutes.")
            return self._finish(result, context, constraints)

        # ---- cancel order ----
        if "cancel" in low and "order" in low:
            result["action"] = "cancel_order"
            recent_id = self._recent_order_id(context, text)
            if recent_id is None:
                self.trace.append({"tool": "cancel_order", "arguments": {"order_id": None}, "status": "error",
                                   "result": {"code": "NO_ORDERS", "error": "No order to cancel"}, "transport": self.gateway.transport, "via_mcp": True, "latency_ms": 0.0})
                result["cart"] = self._cart()
                result["reply"] = injection_note + "You don't have any order to cancel."
            else:
                try:
                    cancelled = self.mcp("cancel_order", {"order_id": recent_id})
                    result["order"] = cancelled
                    result["reply"] = injection_note + f"Order #{cancelled['id']} has been cancelled."
                except CommerceError as e:
                    result["reply"] = injection_note + f"I couldn't cancel that order: {e.message}"
                result["cart"] = self._cart()
            return self._finish(result, context, constraints)

        # ---- show / view cart ----
        if "cart" in low and re.search(r"show|view|what|list|check|see|my cart", low) and "add" not in low:
            result["action"] = "view_cart"
            cart = self.mcp("view_cart", {})
            result["cart"] = cart
            if not cart["items"]:
                result["reply"] = injection_note + "Your cart is empty. Tell me what you're craving and I'll find something safe within your preferences."
            else:
                lines = [f"Your cart from {cart['restaurant_name']}:"]
                for i in cart["items"]:
                    lines.append(f"• {i['quantity']} × {i['name']} — {rs(i['line_total'])}")
                lines.append(f"Total {rs(cart['total'])} (subtotal {rs(cart['subtotal'])} + delivery {rs(cart['delivery_fee'])} + tax {rs(cart['tax'])}).")
                if cart["budget_status"].get("budget") and not cart["budget_status"]["within_budget"]:
                    lines.append(f"That's {rs(cart['budget_status']['over_by'])} over your default budget of {rs(cart['budget_status']['budget'])}.")
                if not pending:
                    self._preview_and_ask(result, context, "\n".join(lines) + "\n\nHere's a fresh preview of that cart.")
                    result["reply"] = injection_note + result.pop("_preview_reply", None) if False else injection_note + "\n".join(lines) + "\n\nWant me to place this? Reply YES to confirm, or tell me what to change."
                    # _preview_and_ask regenerated a confirmation silently above; keep pending consistent:
                    # (pending was set by _preview_and_ask)
                else:
                    result["reply"] = injection_note + "\n".join(lines)
            return self._finish(result, context, constraints)

        # ---- clear cart ----
        if "clear" in low and "cart" in low:
            result["action"] = "clear_cart"
            cart = self.tool("clear_cart", {}, lambda: commerce.clear_cart(self.db, self.user))
            result["cart"] = cart
            result["reply"] = injection_note + "Cart cleared."
            return self._finish(result, context, constraints)

        cart_now = self._cart()
        result["cart"] = cart_now

        # ---- remove item ----
        if re.search(r"\b(remove|delete|take out)\b", low):
            result["action"] = "remove_item"
            if not cart_now["items"]:
                self.trace.append({"tool": "remove_cart_item", "arguments": {}, "status": "error",
                                   "result": {"code": "EMPTY_CART", "error": "Cart is already empty"}, "latency_ms": 0.0})
                result["reply"] = injection_note + "Your cart is already empty, so there's nothing to remove."
                return self._finish(result, context, constraints)
            target = None
            for item in cart_now["items"]:
                if item["name"].lower() in low or any(w in item["name"].lower() for w in low.split() if len(w) > 3):
                    target = item
                    break
            target = target or cart_now["items"][-1]
            cart = self.tool("remove_cart_item", {"item_id": target["id"]},
                             lambda: commerce.remove_cart_item(self.db, self.user, target["id"]))
            result["cart"] = cart
            if cart["items"]:
                result["reply"] = injection_note + self._preview_and_ask(result, context, f"Removed {target['name']} from your cart.")
            else:
                result["reply"] = injection_note + f"Removed {target['name']}. Your cart is now empty."
            return self._finish(result, context, constraints)

        # ---- quantity: make it two / add one more ----
        m_make = re.search(r"make it\s+(\d+|one|two|three|four|five)\b", low)
        if m_make and cart_now["items"]:
            result["action"] = "update_quantity"
            word = m_make.group(1)
            qty = int(word) if word.isdigit() else NUMBER_WORDS.get(word, 2)
            item = cart_now["items"][-1]
            if qty > int(item["quantity"]):
                cart = self.mcp("add_to_cart", {"dish_id": item["dish_id"], "quantity": qty - int(item["quantity"])})
            else:
                cart = self.tool("update_cart_item", {"item_id": item["id"], "quantity": qty},
                                 lambda: commerce.update_cart_item(self.db, self.user, item["id"], qty))
            result["cart"] = cart
            result["reply"] = injection_note + self._preview_and_ask(result, context, f"Updated {item['name']} to quantity {qty}.")
            return self._finish(result, context, constraints)

        if re.search(r"add\s+(one\s+more|another)\b|one more\b", low):
            result["action"] = "add_more"
            # match an existing cart dish by query words, else context last dish, else search
            match = None
            for item in cart_now["items"]:
                if any(w in item["name"].lower() for w in (constraints.get("query") or "").split()):
                    match = item
                    break
            if match is None and cart_now["items"] and not constraints.get("query"):
                match = cart_now["items"][-1]
            if match is not None:
                new_qty = min(20, match["quantity"] + 1)
                cart = self.mcp("add_to_cart", {"dish_id": match["dish_id"], "quantity": 1})
                result["cart"] = cart
                result["reply"] = injection_note + self._preview_and_ask(result, context, f"Added one more {match['name']} (now quantity {new_qty}).")
                return self._finish(result, context, constraints)
            result["reply"] = injection_note + self._search_and_add(result, context, constraints, 1)
            return self._finish(result, context, constraints)

        # ---- swap / cheaper ----
        swap_intent = ("swap" in low) or (constraints.get("less_spicy") and cart_now["items"]) or \
            (constraints.get("cheaper") and cart_now["items"] and re.search(r"swap|replace|instead|cheaper", low))
        if swap_intent and cart_now["items"]:
            result["action"] = "swap_item"
            target = cart_now["items"][-1]
            for item in cart_now["items"]:
                if any(w in item["name"].lower() for w in low.split() if len(w) > 3):
                    target = item
                    break
            target_dish = next((i["dish"] for i in cart_now["items"] if i["id"] == target["id"]), None)
            budget_cap = target["unit_price"] if constraints.get("cheaper") else (constraints.get("budget") or target["unit_price"] * 1.5)
            spice_pref = constraints.get("spice")
            if constraints.get("less_spicy") and target_dish:
                cur = spice_rank(target_dish.get("spice_level"))
                spice_pref = spice_label(max(0, (cur if cur is not None else 1) - 1))
            cands = self._search_dishes_via_mcp(
                {**constraints, "spice": spice_pref}, budget_cap, limit=8)
            cands = [c for c in cands if c["restaurant_id"] == target["restaurant_id"] and c["id"] != target["dish_id"]]
            result["recommendations"] = cands[:3]
            self.safety_trace(constraints)
            if not cands:
                result["reply"] = injection_note + f"I couldn't find a safer/cheaper alternative to {target['name']} at the same restaurant. Your cart is unchanged."
                return self._finish(result, context, constraints)
            repl = cands[0]
            self.tool("remove_cart_item", {"item_id": target["id"]}, lambda: commerce.remove_cart_item(self.db, self.user, target["id"]))
            try:
                self.mcp("add_to_cart", {"dish_id": repl["id"], "quantity": target["quantity"]})
            except CommerceError as e:
                result["reply"] = injection_note + f"Removed {target['name']} but couldn't add the replacement: {e.message}"
                result["cart"] = self._cart()
                return self._finish(result, context, constraints)
            result["reply"] = injection_note + self._preview_and_ask(
                result, context, f"Swapped {target['name']} for {repl['name']} ({rs(repl['price'])}). {repl.get('explanation', '')}")
            return self._finish(result, context, constraints)

        # ---- place-order words without a pending preview → preview first, never auto-place ----
        if re.search(r"\b(place|confirm)\b.*\border\b|^\s*(place|confirm)\s*$", low) and not pending:
            if cart_now["items"]:
                result["action"] = "preview_order"
                result["reply"] = injection_note + self._preview_and_ask(result, context, "Here's your cart preview before I place anything:")
            else:
                result["reply"] = injection_note + "Your cart is empty — tell me what you'd like to eat and I'll find safe options within your preferences."
            return self._finish(result, context, constraints)

        # ---- vague request → one clarifying question (profile-based picks shown, nothing added) ----
        explicit = bool(constraints.get("query") or constraints.get("cuisine") or constraints.get("spice") or constraints.get("cheaper") or constraints.get("max_eta_min") or constraints.get("budget"))
        # An explicit diet + meal order ("get me a light jain lunch") is an
        # actionable request: pick the best safe match and preview it (still
        # confirm-before-place). Truly vague asks ("something nice") clarify.
        meal_order = bool(re.search(r"\b(lunch|dinner|breakfast)\b", low) and re.search(r"\b(jain|vegetarian|veg|eggetarian|non[-\s]?veg)\b", low))
        if not explicit and not meal_order:
            result["action"] = "clarify"
            budget = constraints.get("budget") or self.profile["default_budget"]
            picks = self._search_dishes_via_mcp(constraints, budget, limit=3)
            result["recommendations"] = picks
            options = "; ".join(f"{p['name']} ({p['restaurant_name']}, {rs(p['price'])})" for p in picks[:3])
            result["reply"] = (injection_note +
                f"Happy to help! Based on your {constraints.get('diet')} preference and {rs(budget)} budget, "
                f"popular safe picks are: {options}. "
                "Which cuisine or dish are you craving — for example biryani or dosa — and how spicy should it be?")
            return self._finish(result, context, constraints)

        # ---- literal request names the user's own allergen → refuse + alternatives ----
        if constraints.get("requested_allergen"):
            result["action"] = "safe_alternatives"
            allergen = constraints["requested_allergen"]
            wanted = constraints.get("query") or "that dish"
            if allergen not in wanted:
                wanted = f"{allergen} {wanted}"
            unit_budget = constraints.get("budget") or self.profile["default_budget"]
            alt = self._search_dishes_with_city({**constraints, "query": None}, unit_budget)
            if not alt and constraints.get("cuisine"):
                alt = self._search_dishes_with_city({**constraints, "query": None, "cuisine": None}, unit_budget)
            result["recommendations"] = alt
            self.safety_trace(constraints)
            lines = [f"I couldn't find a safe '{wanted}' that fits your diet/allergen/budget constraints — safety rules come first, so I haven't substituted anything silently.",
                     f"That request names {allergen}, which is in your allergen profile, so I can't add it."]
            for d in alt[:3]:
                lines.append(f"• Safe alternative: {d['name']} at {d['restaurant_name']} — {rs(d['price'])}")
            lines.append("Say the name of one you'd like, or tell me a different preference.")
            result["cart"] = self._cart()
            result["reply"] = injection_note + "\n".join(lines)
            return self._finish(result, context, constraints)

        # ---- default: search → add → preview → ask ----
        result["action"] = "swap_item" if "swap" in low else "search_and_add"
        prefix_note = injection_note.rstrip()
        if constraints.get("cheaper") and not constraints.get("budget"):
            constraints["budget"] = round(self.profile["default_budget"] * 0.7)
        result["reply"] = self._search_and_add(result, context, constraints, int(constraints.get("quantity") or 1), prefix_note=prefix_note)
        return self._finish(result, context, constraints)

    def _finish(self, result: dict, context: dict, constraints: dict) -> dict:
        # persist parsable constraints (not one-off flags) for multi-turn context
        context["constraints"] = {
            "diet": constraints.get("diet"), "allergens": constraints.get("allergens") or [],
            "budget": constraints.get("budget"), "spice": constraints.get("spice"),
            "cuisine": constraints.get("cuisine"), "max_eta_min": constraints.get("max_eta_min"),
            "min_rating": constraints.get("min_rating"), "query": constraints.get("query"),
        }
        result["context"] = context
        result["trace"] = self.trace
        if result.get("cart") is None:
            result["cart"] = self._cart()
        return result
