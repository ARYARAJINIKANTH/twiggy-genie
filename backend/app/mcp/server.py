"""Remote MCP server — Twiggy Genie commerce tools over Streamable HTTP.

Transport: official MCP Python SDK (``FastMCP``), Streamable HTTP at ``/mcp``.
Auth: every request must carry ``Authorization: Bearer <JWT>``. The SDK's
``BearerAuthBackend`` + ``RequireAuthMiddleware`` enforce this (401 without a
valid token); ``JWTTokenVerifier`` below maps the JWT to the user, and each
tool resolves the *authenticated* user from the access token — a client can
never act for another user by passing an ID.

Tools are thin wrappers over ``app.services.commerce`` — the same functions
the REST API and the Genie agent use. Confirmation IDs are generated and
validated only by that backend code.
"""
from __future__ import annotations

from typing import Any, NotRequired, TypedDict

from mcp.server.auth.middleware.auth_context import get_access_token
from mcp.server.auth.provider import AccessToken
from mcp.server.auth.settings import AuthSettings
from mcp.server.fastmcp import FastMCP
from pydantic import AnyHttpUrl

from app.core.config import settings
from app.core.database import SessionLocal
from app.models.models import User
from app.security.security import decode_access_token, get_user_from_token
from app.services import commerce
from app.services.commerce import CommerceError


# --------------------------------------------------------------- typed outputs
# TypedDict outputs give every tool a real outputSchema + structuredContent
# in MCP clients, while preserving the full service payloads.
class SearchRestaurantsOutput(TypedDict):
    restaurants: list[dict[str, Any]]
    count: int


class MenuOutput(TypedDict):
    restaurant: dict[str, Any]
    dishes: list[dict[str, Any]]
    count: int
    effective_diet: NotRequired[str]
    effective_allergens: NotRequired[list[str]]


class CartOutput(TypedDict, total=False):
    id: int
    user_id: int
    restaurant_id: str | None
    restaurant_name: str | None
    items: list[dict[str, Any]]
    item_count: int
    subtotal: float
    delivery_fee: float
    tax: float
    total: float
    cart_hash: str
    budget_status: dict[str, Any]


class PreviewOutput(TypedDict, total=False):
    confirmation_id: str
    expires_at: str
    expires_in_seconds: int
    restaurant_id: str
    restaurant_name: str
    items: list[dict[str, Any]]
    subtotal: float
    delivery_fee: float
    tax: float
    total: float
    eta_minutes: int
    estimated_delivery_at: str
    budget_status: dict[str, Any]
    budget: float | None
    min_order: float
    min_order_met: bool
    min_order_shortfall: float
    requires_additional_confirmation: bool
    high_value_threshold: float


class OrderOutput(TypedDict, total=False):
    id: int
    order_id: int
    user_id: int
    restaurant_id: str
    restaurant_name: str
    cuisine: str
    status: str
    items: list[dict[str, Any]]
    subtotal: float
    delivery_fee: float
    tax: float
    total: float
    eta_minutes: int
    estimated_delivery_at: str | None
    delivery_address: str
    city: str
    diet_snapshot: str
    allergens_snapshot: list[str]
    created_at: str | None
    cancelled_at: str | None
    timeline: list[dict[str, Any]]



class JWTTokenVerifier:
    """MCP TokenVerifier: validates our JWTs and exposes the user identity."""

    async def verify_token(self, token: str) -> AccessToken | None:
        db = SessionLocal()
        try:
            user = get_user_from_token(db, token)
            if user is None:
                return None
            payload = decode_access_token(token) or {}
            return AccessToken(
                token=token,
                client_id=str(user.id),
                scopes=[],
                expires_at=int(payload["exp"]) if payload.get("exp") else None,
                subject=str(user.id),
                claims={"user_id": user.id, "email": user.email},
            )
        finally:
            db.close()


def _current_user(db) -> User:
    access = get_access_token()
    if access is None:
        raise ValueError("Authentication required: pass Authorization: Bearer <token>")
    user_id = access.claims.get("user_id") if access.claims else None
    if user_id is None:
        try:
            user_id = int(access.subject or access.client_id)
        except (TypeError, ValueError):
            raise ValueError("Authentication required: invalid token subject")
    user = db.query(User).filter(User.id == int(user_id)).first()
    if user is None:
        raise ValueError("Authentication required: user not found")
    return user


def _run(fn):
    """Run a commerce call for the authenticated user, mapping errors to tool errors."""
    db = SessionLocal()
    try:
        user = _current_user(db)
        return fn(db, user)
    except CommerceError as e:
        raise ValueError(f"{e.code}: {e.message}") from e
    finally:
        db.close()


def create_mcp_server() -> FastMCP:
    resource_url = settings.mcp_resource_url or "http://127.0.0.1:8000"
    mcp = FastMCP(
        "Twiggy Genie",
        instructions=(
            "Twiggy Genie food commerce. Search restaurants and dishes respecting the "
            "authenticated user's diet/allergen profile, manage their cart, preview an "
            "order to obtain a single-use confirmation_id, then place the order only "
            "with that confirmation_id after the user explicitly agrees. "
            "Safety rules are enforced by the backend; never invent confirmation IDs."
        ),
        token_verifier=JWTTokenVerifier(),
        auth=AuthSettings(
            issuer_url=AnyHttpUrl(resource_url),
            resource_server_url=AnyHttpUrl(resource_url),
            required_scopes=[],
            validate_token_resource=False,
        ),
        # Mounted by FastAPI under /mcp, so the inner route is the mount root.
        streamable_http_path="/",
        stateless_http=True,
        json_response=True,
    )

    # -------------------------------------------------------------- tools
    @mcp.tool()
    def search_restaurants(
        query: str | None = None,
        cuisine: str | None = None,
        diet: str | None = None,
        max_price: float | None = None,
        min_rating: float | None = None,
        max_eta_min: int | None = None,
        city: str | None = None,
        limit: int = 10,
    ) -> SearchRestaurantsOutput:
        """Search open restaurants, respecting the user's diet/allergen profile."""
        return _run(lambda db, u: _search(db, u, query, cuisine, diet, max_price, min_rating, max_eta_min, city, limit))

    def _search(db, u, query, cuisine, diet, max_price, min_rating, max_eta_min, city, limit):
        rows = commerce.search_restaurants(
            db, u, query=query, cuisine=cuisine, city=city, diet=diet,
            max_price=max_price, min_rating=min_rating, max_eta_min=max_eta_min,
            open_only=True, limit=limit)
        return {"restaurants": rows, "count": len(rows)}

    @mcp.tool()
    def get_menu(restaurant_id: str, safe_only: bool = False) -> MenuOutput:
        """Get a restaurant's menu with per-dish diet/allergen compatibility."""
        return _run(lambda db, u: commerce.get_menu(db, u, restaurant_id, safe_only=safe_only))

    @mcp.tool()
    def add_to_cart(dish_id: str, quantity: int = 1) -> CartOutput:
        """Add a dish to the user's cart (validates diet, allergens, availability, price from DB)."""
        return _run(lambda db, u: commerce.add_to_cart(db, u, dish_id, quantity))

    @mcp.tool()
    def view_cart() -> CartOutput:
        """Return the authenticated user's current cart with totals."""
        return _run(lambda db, u: commerce.serialize_cart(db, u))

    @mcp.tool()
    def preview_order() -> PreviewOutput:
        """Validate the cart and generate a single-use, expiring confirmation_id."""
        return _run(lambda db, u: commerce.preview_order(db, u))

    @mcp.tool()
    def place_order(confirmation_id: str, additional_confirmation: bool = False) -> OrderOutput:
        """Place the order. Requires a valid confirmation_id from preview_order."""
        return _run(lambda db, u: commerce.place_order(db, u, confirmation_id, additional_confirmation))

    @mcp.tool()
    def track_order(order_id: int | str) -> OrderOutput:
        """Return the current status of one of the user's orders."""
        return _run(lambda db, u: commerce.track_order(db, u, order_id))

    @mcp.tool()
    def cancel_order(order_id: int | str) -> OrderOutput:
        """Cancel an eligible order (PLACED/ACCEPTED only) belonging to the user."""
        return _run(lambda db, u: commerce.cancel_order(db, u, order_id))

    return mcp


mcp_server = create_mcp_server()
