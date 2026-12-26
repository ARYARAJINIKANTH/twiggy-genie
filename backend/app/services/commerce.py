"""Commerce service layer.

REST endpoints, MCP tools and the Genie agent all call these functions —
there is exactly one implementation of cart/order/safety behaviour.
Pricing, ETA and confirmation rules live here and nowhere else.
"""
from __future__ import annotations

import hashlib
import json
import secrets
from datetime import datetime, timedelta, timezone

from sqlalchemy import func, or_
from sqlalchemy.orm import Session, joinedload, selectinload

from app.core.config import settings
from app.models.models import (
    Cart,
    CartItem,
    Dish,
    Order,
    OrderConfirmation,
    OrderItem,
    OrderStatusHistory,
    Restaurant,
    User,
    UserPreference,
)
from app.services.ranking import score_dish
from app.services.trust import (
    check_dish_safety,
    eta_minutes,
    normalize_allergens,
    normalize_diet,
    restaurant_distance_km,
    spice_label,
    spice_rank,
    stricter_diet,
    travel_minutes,
)

ORDER_STATUSES = ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"]
CANCELLABLE_STATUSES = {"PLACED", "ACCEPTED"}
TAX_RATE = 0.05          # 5% GST on subtotal
FREE_DELIVERY_ABOVE = 499.0


class CommerceError(Exception):
    def __init__(self, message: str, code: str = "COMMERCE_ERROR", status_code: int = 400):
        super().__init__(message)
        self.message = message
        self.code = code
        self.status_code = status_code


class TrustViolation(CommerceError):
    def __init__(self, message: str, code: str = "TRUST_VIOLATION"):
        super().__init__(message, code=code, status_code=422)


def now_utc() -> datetime:
    return datetime.now(timezone.utc)


def as_utc(dt: datetime | None) -> datetime | None:
    if dt is None:
        return None
    return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)


def pricing(subtotal: float, restaurant: Restaurant) -> dict:
    """Deterministic pricing: 5% tax; delivery free at/above ₹499 subtotal."""
    subtotal = round(float(subtotal), 2)
    tax = round(subtotal * TAX_RATE, 2)
    delivery_fee = 0.0 if subtotal >= FREE_DELIVERY_ABOVE else float(restaurant.delivery_fee or 0)
    return {
        "subtotal": subtotal,
        "delivery_fee": delivery_fee,
        "tax": tax,
        "total": round(subtotal + tax + delivery_fee, 2),
    }


def order_eta(dishes: list[Dish], restaurant: Restaurant, user: User | None = None) -> int:
    """ETA = max prep time (dishes cook in parallel) + travel time.

    Travel time derives from the haversine restaurant→user distance (see
    ``trust.restaurant_distance_km``); with no user coordinates it falls
    back to the user's city centroid, then to any stored legacy distance.
    """
    prep = max((int(d.prep_time_min or 0) for d in dishes), default=0)
    return prep + travel_minutes(restaurant_distance_km(restaurant, user))


# ---------------------------------------------------------------- serialization
def restaurant_dict(r: Restaurant, extra: dict | None = None, user: User | None = None) -> dict:
    d = {
        "id": r.id,
        "name": r.name,
        "cuisine": r.cuisine,
        "city": r.city,
        "area": r.area,
        "rating": r.rating,
        "review_count": r.review_count,
        # Computed from official lat/lng for this user (null when unknown).
        "distance_km": restaurant_distance_km(r, user),
        "lat": r.lat,
        "lng": r.lng,
        "open_hours": getattr(r, "open_hours", None) or f"{r.open_from}-{r.open_to}",
        "price_band": getattr(r, "price_band", 2),
        "delivery_fee": float(r.delivery_fee or 0),
        "min_order": float(r.min_order or 0),
        "is_open": bool(r.is_open),
        "open_from": r.open_from,
        "open_to": r.open_to,
        "description": r.description,
        "tags": list(r.tags or []),
        "image_url": r.image_url or "",
    }
    if extra:
        d.update(extra)
    return d


def dish_dict(d: Dish, restaurant: Restaurant | None = None, extra: dict | None = None, user: User | None = None) -> dict:
    veg_type = (getattr(d, "veg_type", None) or "").strip().lower() or None
    if veg_type in ("veg", "egg", "nonveg"):
        is_veg, is_jain, is_eggetarian = veg_type == "veg", bool(d.jain_friendly and veg_type == "veg"), veg_type in ("veg", "egg")
    else:  # legacy rows without veg_type
        veg_type = "veg" if d.is_veg else ("egg" if d.is_eggetarian else "nonveg")
        is_veg, is_jain, is_eggetarian = bool(d.is_veg), bool(d.is_jain), bool(d.is_eggetarian)
    out = {
        "id": d.id,
        "restaurant_id": d.restaurant_id,
        "restaurant_name": restaurant.name if restaurant else "",
        "cuisine": restaurant.cuisine if restaurant else "",
        "name": d.name,
        "description": d.description,
        "price": float(d.price),
        "veg_type": veg_type,
        "jain_friendly": bool(is_jain),
        "is_veg": is_veg,
        "is_jain": is_jain,
        "is_eggetarian": is_eggetarian,
        "spice_level": int(spice_rank(d.spice_level) or 0),
        "spice_label": spice_label(d.spice_level),
        "allergens": list(d.allergens or []),
        "prep_time_min": d.prep_time_min,
        "prep_minutes": d.prep_time_min,
        "rating": d.rating,
        "is_bestseller": bool(d.is_bestseller),
        "calories": d.calories,
        "image_url": d.image_url or "",
    }
    if restaurant is not None:
        dist = restaurant_distance_km(restaurant, user)
        out["distance_km"] = dist
        out["delivery_fee"] = float(restaurant.delivery_fee or 0)
        out["restaurant_rating"] = restaurant.rating
        out["restaurant_open"] = bool(restaurant.is_open)
        out["eta_minutes"] = eta_minutes(int(d.prep_time_min or 0), dist)
        out["min_order"] = float(restaurant.min_order or 0)
    if extra:
        out.update(extra)
    return out


def _profile(user: User | None):
    return user.profile if user else None


def _effective(user: User | None, diet=None, allergens=None):
    p = _profile(user)
    eff_diet = stricter_diet(p.diet if p else "veg", diet)
    eff_allergens = normalize_allergens((list(p.allergens or []) if p else []) + list(allergens or []))
    return eff_diet, eff_allergens


# ---------------------------------------------------------------- restaurants / menu / search
def get_restaurant(db: Session, restaurant_id: str) -> Restaurant:
    r = db.query(Restaurant).filter(Restaurant.id == restaurant_id).first()
    if r is None:
        raise CommerceError("Restaurant not found", code="RESTAURANT_NOT_FOUND", status_code=404)
    return r


def search_restaurants(
    db: Session,
    user: User | None = None,
    *,
    query: str | None = None,
    cuisine: str | None = None,
    city: str | None = None,
    diet: str | None = None,
    max_price: float | None = None,
    min_rating: float | None = None,
    max_eta_min: int | None = None,
    open_only: bool = True,
    limit: int = 20,
    offset: int = 0,
) -> list[dict]:
    eff_diet, eff_allergens = _effective(user, diet)
    q = (query or "").strip().lower()
    # Push cheap filters to SQL and eager-load dishes in ONE extra query —
    # previously this loaded every restaurant and lazy-loaded each menu
    # (~120 queries; seconds of round-trips against remote Postgres).
    # The Python loop below still applies identical semantics.
    stmt = db.query(Restaurant).options(selectinload(Restaurant.dishes))
    if open_only:
        stmt = stmt.filter(Restaurant.is_open == True)  # noqa: E712
    if cuisine:
        stmt = stmt.filter(func.lower(Restaurant.cuisine).contains(cuisine.strip().lower(), autoescape=True))
    if city:
        stmt = stmt.filter(func.lower(Restaurant.city) == city.strip().lower())
    if q:
        stmt = stmt.filter(or_(
            func.lower(Restaurant.name).contains(q, autoescape=True),
            func.lower(Restaurant.cuisine).contains(q, autoescape=True),
            func.lower(func.coalesce(Restaurant.area, "")).contains(q, autoescape=True),
        ))
    if min_rating is not None:
        stmt = stmt.filter(Restaurant.rating >= float(min_rating))
    rows = stmt.all()
    out: list[dict] = []
    for r in rows:
        if open_only and not r.is_open:
            continue
        if cuisine and r.cuisine.lower() != cuisine.strip().lower() and cuisine.strip().lower() not in r.cuisine.lower():
            continue
        if city and r.city.lower() != city.strip().lower():
            continue
        if q and q not in r.name.lower() and q not in r.cuisine.lower() and q not in (r.area or "").lower():
            continue
        if min_rating is not None and float(r.rating or 0) < min_rating:
            continue
        dishes = r.dishes or []
        compatible = [d for d in dishes if check_dish_safety(d, eff_diet, eff_allergens)["compatible"]]
        pool = compatible
        dist = restaurant_distance_km(r, user)
        if pool:
            min_price = min(float(d.price) for d in pool)
            min_eta = min(eta_minutes(int(d.prep_time_min or 0), dist) for d in pool)
        else:
            min_price, min_eta = None, None
        if diet is not None and not compatible:
            continue
        if max_price is not None and (min_price is None or min_price > max_price):
            continue
        if max_eta_min is not None and (min_eta is None or min_eta > max_eta_min):
            continue
        out.append(restaurant_dict(r, {
            "compatible_dish_count": len(compatible),
            "min_price": min_price,
            "min_eta_minutes": min_eta,
            "eta_minutes": min_eta,
            "distance_km": dist,
        }, user=user))
    out.sort(key=lambda x: (-(x["rating"] or 0), x["min_eta_minutes"] or 999))
    return out[offset: offset + max(1, min(limit, 500))]


def get_menu(
    db: Session,
    user: User | None = None,
    restaurant_id: str = "",
    *,
    diet: str | None = None,
    allergens=None,
    spice: str | None = None,
    max_price: float | None = None,
    query: str | None = None,
    safe_only: bool = False,
) -> dict:
    restaurant = get_restaurant(db, restaurant_id)
    eff_diet, eff_allergens = _effective(user, diet, allergens)
    dishes = sorted(restaurant.dishes or [], key=lambda d: d.id)
    items: list[dict] = []
    for d in dishes:
        safety = check_dish_safety(d, eff_diet, eff_allergens)
        if spice not in (None, "") and spice_rank(d.spice_level) != spice_rank(spice):
            continue
        if max_price is not None and float(d.price) > max_price:
            continue
        if query and query.lower() not in d.name.lower():
            continue
        if safe_only and not safety["compatible"]:
            continue
        extra = {"compatible": safety["compatible"], "safety_violations": safety["violations"], "safety_reasons": safety["reasons"]}
        if safe_only:
            scored = score_dish(d, restaurant, {"diet": eff_diet, "spice": spice, "budget": max_price, "user": user})
            extra.update({"score": scored["score"], "explanation": scored["explanation"], "match_breakdown": scored["breakdown"]})
        items.append(dish_dict(d, restaurant, extra, user=user))
    if safe_only:
        items.sort(key=lambda x: (-x.get("score", 0), x["price"]))
    return {
        "restaurant": restaurant_dict(restaurant, user=user),
        "effective_diet": eff_diet,
        "effective_allergens": eff_allergens,
        "dishes": items,
        "count": len(items),
    }


def search_dishes(
    db: Session,
    user: User | None = None,
    *,
    query: str | None = None,
    cuisine: str | None = None,
    city: str | None = None,
    diet: str | None = None,
    allergens=None,
    max_price: float | None = None,
    budget: float | None = None,
    spice: str | None = None,
    max_eta_min: int | None = None,
    min_rating: float | None = None,
    limit: int = 10,
    open_only: bool = True,
) -> list[dict]:
    eff_diet, eff_allergens = _effective(user, diet, allergens)
    effective_budget = budget if budget is not None else max_price
    tokens = [t for t in (query or "").lower().split() if len(t) > 2]
    cuisine_words = {"north", "south", "indian", "chinese", "biryani", "pizza", "burger",
                     "thai", "continental", "chaat", "bakery", "healthy", "mughlai",
                     "seafood", "desserts", "dessert", "street", "food"}
    cuisine_only_query = bool(tokens) and all(t in cuisine_words for t in tokens)
    side_phrases = ("cold drink", "coffee", "chai", "juice", "raita", "papad", "lassi",
                    "buttermilk", "coconut water", "mojito", "frappe", "latte", "smoothie", "shake")
    # Filter in SQL (open/cuisine/city/budget/rating/spice/name) with the
    # restaurant joined eagerly — previously every dish in the DB was loaded
    # and each dish lazy-loaded its restaurant. Identical safety/ETA/score
    # logic below still runs on the narrowed set.
    stmt = (db.query(Dish)
            .join(Restaurant, Restaurant.id == Dish.restaurant_id)
            .options(joinedload(Dish.restaurant)))
    if open_only:
        stmt = stmt.filter(Restaurant.is_open == True)  # noqa: E712
    if cuisine:
        stmt = stmt.filter(func.lower(Restaurant.cuisine).contains(cuisine.strip().lower(), autoescape=True))
    if city:
        stmt = stmt.filter(func.lower(Restaurant.city) == city.strip().lower())
    if effective_budget is not None:
        stmt = stmt.filter(Dish.price <= float(effective_budget))
    if min_rating is not None:
        stmt = stmt.filter(Dish.rating >= float(min_rating))
    _spice_val = spice_rank(spice) if spice not in (None, "") else None
    if _spice_val is not None:
        stmt = stmt.filter(Dish.spice_level == _spice_val)
    if tokens and not cuisine_only_query:
        _conds = []
        for _tok in tokens:
            _conds.append(func.lower(Dish.name).contains(_tok, autoescape=True))
            if len(_tok) > 3:
                _conds.append(func.lower(Dish.name).contains(_tok.rstrip("s"), autoescape=True))
        stmt = stmt.filter(or_(*_conds))
    q = stmt
    results: list[dict] = []
    for d in q.all():
        r = d.restaurant
        if r is None or (open_only and not r.is_open):
            continue
        if cuisine and cuisine.strip().lower() not in r.cuisine.lower():
            continue
        if city and r.city.lower() != city.strip().lower():
            continue
        name_low = d.name.lower()
        def _name_match(tok: str) -> bool:
            return tok in name_low or (len(tok) > 3 and tok.rstrip("s") in name_low)
        name_match = sum(1 for tok in tokens if _name_match(tok))
        if tokens and name_match == 0 and not cuisine_only_query:
            continue
        if spice not in (None, "") and spice_rank(d.spice_level) != spice_rank(spice):
            continue
        if effective_budget is not None and float(d.price) > effective_budget:
            continue
        if min_rating is not None and float(d.rating or 0) < min_rating:
            continue
        safety = check_dish_safety(d, eff_diet, eff_allergens)
        if not safety["compatible"]:
            continue
        dist = restaurant_distance_km(r, user)
        dish_eta = eta_minutes(int(d.prep_time_min or 0), dist)
        if max_eta_min is not None and dish_eta > max_eta_min:
            continue
        scored = score_dish(d, r, {
            "diet": eff_diet, "budget": effective_budget, "spice": spice,
            "max_eta_min": max_eta_min, "cuisine": cuisine or r.cuisine, "user": user,
        })
        is_side = any(s in name_low for s in side_phrases) and not any(s in (query or "").lower() for s in side_phrases)
        results.append(dish_dict(d, r, {
            "compatible": True,
            "distance_km": dist,
            "score": scored["score"],
            "explanation": scored["explanation"],
            "match_breakdown": scored["breakdown"],
            "safety_reasons": safety["reasons"],
            "_name_match": name_match,
            "_side_penalty": 1 if is_side else 0,
        }, user=user))
    # Name relevance first, then demote drinks/sides for main-dish requests,
    # then Genie Match score. Internal sort keys are stripped before return.
    results.sort(key=lambda x: (-x["_name_match"], x["_side_penalty"], -x["score"], x["price"], x["id"]))
    for row in results:
        row.pop("_name_match", None)
        row.pop("_side_penalty", None)
    return results[: max(1, min(limit, 50))]


# ---------------------------------------------------------------- cart
def get_or_create_cart(db: Session, user: User) -> Cart:
    cart = db.query(Cart).filter(Cart.user_id == user.id).first()
    if cart is None:
        cart = Cart(user_id=user.id)
        db.add(cart)
        db.commit()
        db.refresh(cart)
    return cart


def _cart_items(db: Session, cart: Cart) -> list[CartItem]:
    return db.query(CartItem).filter(CartItem.cart_id == cart.id).order_by(CartItem.id).all()


def cart_hash(db: Session, cart: Cart) -> str:
    items = _cart_items(db, cart)
    payload = {
        "user_id": cart.user_id,
        "restaurant_id": items[0].restaurant_id if items else None,
        "items": sorted([{"dish_id": i.dish_id, "quantity": i.quantity, "unit_price": i.unit_price} for i in items], key=lambda x: x["dish_id"]),
    }
    return hashlib.sha256(json.dumps(payload, sort_keys=True).encode()).hexdigest()


def _invalidate_confirmations(db: Session, user_id: int) -> None:
    rows = db.query(OrderConfirmation).filter(
        OrderConfirmation.user_id == user_id, OrderConfirmation.used_at.is_(None),
        OrderConfirmation.invalidated_at.is_(None),
    ).all()
    for c in rows:
        c.invalidated_at = now_utc()


def serialize_cart(db: Session, user: User) -> dict:
    cart = get_or_create_cart(db, user)
    items = _cart_items(db, cart)
    dish_map = {d.id: d for d in db.query(Dish).all()}
    rest_map = {r.id: r for r in db.query(Restaurant).all()}
    out_items, subtotal = [], 0.0
    restaurant = None
    for i in items:
        d = dish_map.get(i.dish_id)
        restaurant = rest_map.get(i.restaurant_id)
        line = round(float(i.unit_price) * i.quantity, 2)
        subtotal += line
        out_items.append({
            "id": i.id,
            "dish_id": i.dish_id,
            "restaurant_id": i.restaurant_id,
            "quantity": i.quantity,
            "unit_price": float(i.unit_price),
            "line_total": line,
            "name": d.name if d else "",
            "dish": dish_dict(d, restaurant, user=user) if d else None,
        })
    totals = pricing(subtotal, restaurant) if restaurant else {"subtotal": round(subtotal, 2), "delivery_fee": 0.0, "tax": round(subtotal * TAX_RATE, 2), "total": round(subtotal * 1.05, 2)}
    budget = float(user.profile.default_budget) if user.profile else None
    over = budget is not None and totals["total"] > budget
    return {
        "id": cart.id,
        "user_id": user.id,
        "restaurant_id": restaurant.id if restaurant else None,
        "restaurant_name": restaurant.name if restaurant else None,
        "items": out_items,
        "item_count": sum(i.quantity for i in items),
        **totals,
        "cart_hash": cart_hash(db, cart),
        "budget_status": {
            "budget": budget,
            "within_budget": not over if budget is not None else None,
            "over_by": round(totals["total"] - budget, 2) if over else 0.0,
        },
    }


def add_to_cart(db: Session, user: User, dish_id: str, quantity: int = 1, *, diet=None, allergens=None) -> dict:
    if quantity < 1 or quantity > 20:
        raise CommerceError("Quantity must be between 1 and 20", code="INVALID_QUANTITY")
    dish = db.query(Dish).filter(Dish.id == dish_id).first()
    if dish is None:
        raise CommerceError("Dish not found", code="DISH_NOT_FOUND", status_code=404)
    restaurant = dish.restaurant
    if restaurant is None or not restaurant.is_open:
        raise CommerceError(f"{restaurant.name if restaurant else 'Restaurant'} is closed and cannot accept orders",
                            code="RESTAURANT_CLOSED", status_code=409)
    p = user.profile
    safety = check_dish_safety(dish, p.diet if p else "veg", list(p.allergens or []) if p else [], request_diet=diet, request_allergens=allergens)
    if not safety["compatible"]:
        raise TrustViolation("Dish blocked by safety checks: " + "; ".join(safety["violations"]), code="DISH_UNSAFE")

    cart = get_or_create_cart(db, user)
    items = _cart_items(db, cart)
    if items and items[0].restaurant_id != dish.restaurant_id:
        raise CommerceError(
            "Your cart already has items from another restaurant. Clear the cart before adding dishes from a different restaurant.",
            code="SINGLE_RESTAURANT_CART", status_code=409)
    existing = next((i for i in items if i.dish_id == dish_id), None)
    if existing:
        if existing.quantity + quantity > 20:
            raise CommerceError("Maximum quantity per dish is 20", code="INVALID_QUANTITY")
        existing.quantity += quantity
    else:
        db.add(CartItem(cart_id=cart.id, dish_id=dish.id, restaurant_id=dish.restaurant_id, quantity=quantity, unit_price=float(dish.price)))
    _invalidate_confirmations(db, user.id)
    db.commit()
    return serialize_cart(db, user)


def update_cart_item(db: Session, user: User, item_id: int, quantity: int) -> dict:
    if quantity < 0 or quantity > 20:
        raise CommerceError("Quantity must be between 0 and 20", code="INVALID_QUANTITY")
    cart = get_or_create_cart(db, user)
    item = db.query(CartItem).filter(CartItem.id == item_id, CartItem.cart_id == cart.id).first()
    if item is None:
        raise CommerceError("Cart item not found", code="CART_ITEM_NOT_FOUND", status_code=404)
    if quantity == 0:
        db.delete(item)
    else:
        item.quantity = quantity
    _invalidate_confirmations(db, user.id)
    db.commit()
    return serialize_cart(db, user)


def remove_cart_item(db: Session, user: User, item_id: int) -> dict:
    cart = get_or_create_cart(db, user)
    item = db.query(CartItem).filter(CartItem.id == item_id, CartItem.cart_id == cart.id).first()
    if item is None:
        raise CommerceError("Cart item not found", code="CART_ITEM_NOT_FOUND", status_code=404)
    db.delete(item)
    _invalidate_confirmations(db, user.id)
    db.commit()
    return serialize_cart(db, user)


def clear_cart(db: Session, user: User) -> dict:
    cart = get_or_create_cart(db, user)
    db.query(CartItem).filter(CartItem.cart_id == cart.id).delete()
    _invalidate_confirmations(db, user.id)
    db.commit()
    return serialize_cart(db, user)


# ---------------------------------------------------------------- preview / place
def _validate_cart_for_order(db: Session, user: User, *, diet=None, allergens=None):
    cart = get_or_create_cart(db, user)
    items = _cart_items(db, cart)
    if not items:
        raise CommerceError("Your cart is empty", code="EMPTY_CART", status_code=400)
    restaurant = get_restaurant(db, items[0].restaurant_id)
    if not restaurant.is_open:
        raise CommerceError(f"{restaurant.name} is closed and cannot accept orders", code="RESTAURANT_CLOSED", status_code=409)
    dishes: list[Dish] = []
    p = user.profile
    for i in items:
        d = db.query(Dish).filter(Dish.id == i.dish_id).first()
        if d is None:
            raise CommerceError("A dish in your cart is no longer available", code="DISH_UNAVAILABLE", status_code=409)
        if d.restaurant_id != restaurant.id:
            raise CommerceError("Cart contains items from multiple restaurants", code="SINGLE_RESTAURANT_CART", status_code=409)
        safety = check_dish_safety(d, p.diet if p else "veg", list(p.allergens or []) if p else [], request_diet=diet, request_allergens=allergens)
        if not safety["compatible"]:
            raise TrustViolation(f"'{d.name}' failed safety re-check: " + "; ".join(safety["violations"]), code="DISH_UNSAFE")
        dishes.append(d)
    subtotal = round(sum(float(i.unit_price) * i.quantity for i in items), 2)
    # NOTE: minimum-order is reported as a warning in preview/cart rather than
    # a hard rejection, so a valid preview→confirm→place flow never breaks on
    # a cheap single dish. The shortfall is surfaced to the user explicitly.
    eta = order_eta(dishes, restaurant, user=user)
    return cart, items, dishes, restaurant, pricing(subtotal, restaurant), eta


def preview_order(db: Session, user: User, *, diet=None, allergens=None) -> dict:
    cart, items, dishes, restaurant, totals, eta = _validate_cart_for_order(db, user, diet=diet, allergens=allergens)
    _invalidate_confirmations(db, user.id)  # only the newest confirmation stays valid
    expires_at = now_utc() + timedelta(seconds=settings.confirmation_ttl_seconds)
    confirmation_id = secrets.token_urlsafe(32)
    conf = OrderConfirmation(
        confirmation_id=confirmation_id,
        user_id=user.id,
        cart_id=cart.id,
        cart_hash=cart_hash(db, cart),
        restaurant_id=restaurant.id,
        subtotal=totals["subtotal"], delivery_fee=totals["delivery_fee"], tax=totals["tax"], total=totals["total"],
        expires_at=expires_at,
    )
    db.add(conf)
    db.commit()
    budget = float(user.profile.default_budget) if user.profile and user.profile.default_budget else None
    cart_view = serialize_cart(db, user)
    return {
        "confirmation_id": confirmation_id,
        "expires_at": expires_at.isoformat(),
        "expires_in_seconds": settings.confirmation_ttl_seconds,
        "restaurant_id": restaurant.id,
        "restaurant_name": restaurant.name,
        "items": cart_view["items"],
        **totals,
        "eta_minutes": eta,
        "estimated_delivery_at": (now_utc() + timedelta(minutes=eta)).isoformat(),
        "budget_status": cart_view["budget_status"],
        "budget": budget,
        "min_order": float(restaurant.min_order or 0),
        "min_order_met": totals["subtotal"] >= float(restaurant.min_order or 0),
        "min_order_shortfall": round(max(0.0, float(restaurant.min_order or 0) - totals["subtotal"]), 2),
        "requires_additional_confirmation": totals["total"] > settings.high_value_threshold,
        "high_value_threshold": settings.high_value_threshold,
    }


def place_order(db: Session, user: User, confirmation_id: str, additional_confirmation: bool = False, *, diet=None, allergens=None) -> dict:
    if not confirmation_id:
        raise CommerceError("A confirmation_id from preview is required to place an order", code="CONFIRMATION_REQUIRED", status_code=400)
    conf = db.query(OrderConfirmation).filter(OrderConfirmation.confirmation_id == confirmation_id).first()
    if conf is None:
        raise CommerceError("Invalid confirmation_id", code="INVALID_CONFIRMATION", status_code=400)
    if conf.user_id != user.id:
        raise CommerceError("Confirmation does not belong to this user", code="CONFIRMATION_USER_MISMATCH", status_code=403)
    if conf.used_at is not None:
        raise CommerceError("This confirmation has already been used", code="CONFIRMATION_REUSED", status_code=400)
    if conf.invalidated_at is not None:
        raise CommerceError("This confirmation was invalidated because the cart changed. Please preview again.", code="CONFIRMATION_INVALIDATED", status_code=400)
    if as_utc(conf.expires_at) < now_utc():
        raise CommerceError("This confirmation has expired. Please preview again.", code="CONFIRMATION_EXPIRED", status_code=410)

    cart, items, dishes, restaurant, totals, eta = _validate_cart_for_order(db, user, diet=diet, allergens=allergens)
    if cart.id != conf.cart_id or cart_hash(db, cart) != conf.cart_hash:
        raise CommerceError("Cart has changed since preview. Please preview again.", code="CONFIRMATION_CART_CHANGED", status_code=400)
    if totals["total"] > settings.high_value_threshold and not additional_confirmation:
        raise CommerceError(
            f"Order total ₹{totals['total']:.2f} exceeds ₹{settings.high_value_threshold:.0f}. "
            "Additional explicit confirmation is required.",
            code="HIGH_VALUE_CONFIRMATION_REQUIRED", status_code=400)

    # Consume the confirmation atomically, in the SAME transaction that
    # creates the order: a conditional UPDATE that only succeeds while the
    # confirmation is still unused/uninvalidated. Concurrent duplicate
    # placements therefore produce exactly one order — the loser matches
    # zero rows and is rejected as reused (never a second order).
    consumed = (
        db.query(OrderConfirmation)
        .filter(
            OrderConfirmation.confirmation_id == confirmation_id,
            OrderConfirmation.used_at.is_(None),
            OrderConfirmation.invalidated_at.is_(None),
        )
        .update({"used_at": now_utc()}, synchronize_session=False)
    )
    if consumed != 1:
        db.rollback()
        raise CommerceError("This confirmation has already been used", code="CONFIRMATION_REUSED", status_code=400)

    p = user.profile
    eta_dt = now_utc() + timedelta(minutes=eta)
    order = Order(
        user_id=user.id, restaurant_id=restaurant.id, status="PLACED",
        subtotal=totals["subtotal"], delivery_fee=totals["delivery_fee"], tax=totals["tax"], total=totals["total"],
        eta_minutes=eta, estimated_delivery_at=eta_dt,
        delivery_address=p.address if p else "", city=p.city if p else "",
        diet_snapshot=p.diet if p else "veg", allergens_snapshot=list(p.allergens or []) if p else [],
        confirmation_id_used=conf.confirmation_id,
    )
    db.add(order)
    db.flush()
    for item, dish in zip(items, dishes):
        db.add(OrderItem(
            order_id=order.id, dish_id=dish.id, name=dish.name, unit_price=float(item.unit_price),
            quantity=item.quantity, is_veg=bool(dish.is_veg), is_jain=bool(dish.is_jain),
            is_eggetarian=bool(dish.is_eggetarian), spice_level=dish.spice_level,
            allergens=list(dish.allergens or []),
        ))
    db.add(OrderStatusHistory(order_id=order.id, status="PLACED", note="Order placed"))
    # conf.used_at was set by the atomic consume above (same transaction).
    for i in items:
        db.delete(i)
    _record_preferences(db, user, restaurant, dishes)
    db.commit()
    db.refresh(order)
    return serialize_order(db, user, order)



def _record_preferences(db: Session, user: User, restaurant: Restaurant, dishes: list[Dish]) -> None:
    from collections import Counter

    counts = {
        "favourite_cuisines": Counter([restaurant.cuisine]),
        "favourite_dishes": Counter(d.name for d in dishes),
    }

    for key, additions in counts.items():
        row = (
            db.query(UserPreference)
            .filter(
                UserPreference.user_id == user.id,
                UserPreference.key == key
            )
            .with_for_update()
            .first()
        )

        value = dict(row.value or {}) if row else {}

        for name, count in additions.items():
            value[name] = int(value.get(name, 0)) + count

        if row is None:
            db.add(UserPreference(
                user_id=user.id,
                key=key,
                value=value
            ))
        else:
            row.value = value



# ---------------------------------------------------------------- orders / lifecycle
def advance_order(db: Session, order: Order) -> Order:
    """Backend-driven lifecycle simulator.

    Status is a deterministic function of elapsed time: one step every
    ``sim_step_seconds`` (default 15s for demos; override in tests via env).
    Intermediate history rows are backfilled so the timeline is complete.
    """
    if order.status in ("DELIVERED", "CANCELLED"):
        return order
    created = as_utc(order.created_at) or now_utc()
    step = max(1, int(settings.sim_step_seconds))
    elapsed = (now_utc() - created).total_seconds()
    idx = min(len(ORDER_STATUSES) - 1, int(elapsed // step))
    current_idx = ORDER_STATUSES.index(order.status) if order.status in ORDER_STATUSES else 0
    if idx > current_idx:
        existing = {h.status for h in (order.history or [])}
        for n in range(current_idx + 1, idx + 1):
            st = ORDER_STATUSES[n]
            if st not in existing:
                db.add(OrderStatusHistory(order_id=order.id, status=st, note="Simulated progress", created_at=created + timedelta(seconds=step * n)))
        order.status = ORDER_STATUSES[idx]
        db.commit()
        db.refresh(order)
    return order


def serialize_order(db: Session, user: User, order: Order) -> dict:
    restaurant = db.query(Restaurant).filter(Restaurant.id == order.restaurant_id).first()
    items = db.query(OrderItem).filter(OrderItem.order_id == order.id).order_by(OrderItem.id).all()
    history = db.query(OrderStatusHistory).filter(OrderStatusHistory.order_id == order.id).order_by(OrderStatusHistory.id).all()
    return {
        "id": order.id,
        "order_id": order.id,
        "user_id": order.user_id,
        "restaurant_id": order.restaurant_id,
        "restaurant_name": restaurant.name if restaurant else "",
        "cuisine": restaurant.cuisine if restaurant else "",
        "status": order.status,
        "items": [{
            "id": i.id, "dish_id": i.dish_id, "name": i.name, "unit_price": float(i.unit_price),
            "quantity": i.quantity, "line_total": round(float(i.unit_price) * i.quantity, 2),
            "is_veg": bool(i.is_veg), "is_jain": bool(i.is_jain), "is_eggetarian": bool(i.is_eggetarian),
            "veg_type": ("veg" if i.is_veg else ("egg" if i.is_eggetarian else "nonveg")),
            "jain_friendly": bool(i.is_jain),
            "spice_level": int(spice_rank(i.spice_level) or 0), "spice_label": spice_label(i.spice_level),
            "allergens": list(i.allergens or []),
        } for i in items],
        "subtotal": float(order.subtotal), "delivery_fee": float(order.delivery_fee),
        "tax": float(order.tax), "total": float(order.total),
        "eta_minutes": order.eta_minutes,
        "estimated_delivery_at": as_utc(order.estimated_delivery_at).isoformat() if order.estimated_delivery_at else None,
        "delivery_address": order.delivery_address, "city": order.city,
        "diet_snapshot": order.diet_snapshot, "allergens_snapshot": list(order.allergens_snapshot or []),
        "created_at": as_utc(order.created_at).isoformat() if order.created_at else None,
        "cancelled_at": as_utc(order.cancelled_at).isoformat() if order.cancelled_at else None,
        "timeline": [{"status": h.status, "note": h.note, "at": as_utc(h.created_at).isoformat() if h.created_at else None} for h in history],
    }


def _get_order(db: Session, user: User, order_id) -> Order:
    try:
        oid = int(order_id)
    except (TypeError, ValueError):
        raise CommerceError("Order not found", code="ORDER_NOT_FOUND", status_code=404)
    order = db.query(Order).filter(Order.id == oid, Order.user_id == user.id).first()
    if order is None:
        raise CommerceError("Order not found", code="ORDER_NOT_FOUND", status_code=404)
    return order


def track_order(db: Session, user: User, order_id) -> dict:
    order = advance_order(db, _get_order(db, user, order_id))
    return serialize_order(db, user, order)


def cancel_order(db: Session, user: User, order_id) -> dict:
    order = advance_order(db, _get_order(db, user, order_id))
    if order.status not in CANCELLABLE_STATUSES:
        raise CommerceError(f"Order in status {order.status} can no longer be cancelled", code="CANNOT_CANCEL", status_code=409)
    order.status = "CANCELLED"
    order.cancelled_at = now_utc()
    db.add(OrderStatusHistory(order_id=order.id, status="CANCELLED", note="Cancelled by user"))
    db.commit()
    db.refresh(order)
    return serialize_order(db, user, order)


def list_orders(db: Session, user: User, limit: int = 50) -> list[dict]:
    orders = db.query(Order).filter(Order.user_id == user.id).order_by(Order.id.desc()).limit(max(1, min(limit, 200))).all()
    out = []
    for o in orders:
        out.append(serialize_order(db, user, advance_order(db, o)))
    return out


def get_preferences(db: Session, user: User) -> dict:
    rows = db.query(UserPreference).filter(UserPreference.user_id == user.id).all()
    return {r.key: r.value for r in rows}
