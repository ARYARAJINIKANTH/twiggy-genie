"""REST API — thin HTTP layer over the commerce service.

All business rules (safety, pricing, confirmations, ownership) live in
``app.services.commerce`` so REST, MCP and the agent behave identically.
"""
from __future__ import annotations

import secrets

from fastapi import APIRouter, Body, Depends, Header, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.agent.agent import Agent
from app.core.database import get_db
from app.models.models import (
    ConversationMessage,
    ConversationSession,
    Restaurant,
    User,
)
from app.schemas.schemas import (
    CartAddRequest,
    CartUpdateRequest,
    ChatRequest,
    EvalTokenRequest,
    LoginRequest,
    PlaceOrderRequest,
    ProfileUpdate,
    SignupRequest,
)
from app.security.security import (
    create_access_token,
    create_user,
    get_current_user,
    get_user_from_token,
    profile_dict,
    verify_password,
)
from app.services import commerce
from app.services.trust import normalize_allergens

router = APIRouter(prefix="/api", tags=["Twiggy Genie"])


def optional_user(authorization: str | None = Header(default=None), db: Session = Depends(get_db)) -> User | None:
    if authorization and authorization.lower().startswith("bearer "):
        return get_user_from_token(db, authorization.split(" ", 1)[1].strip())
    return None


def _auth_payload(user: User) -> dict:
    return {"access_token": create_access_token(user), "token": create_access_token(user),
            "token_type": "bearer", "user": profile_dict(user)}


def _split(value: str | None) -> list[str] | None:
    if not value:
        return None
    return normalize_allergens([v for v in value.replace(";", ",").split(",") if v.strip()])


# ---------------------------------------------------------------- health/meta
@router.get("/health")
def health():
    return {"status": "ok", "service": "twiggy-genie"}


@router.get("/cuisines")
def cuisines(db: Session = Depends(get_db)):
    rows = db.query(Restaurant.cuisine, Restaurant.city).all()
    cuisine_counts: dict[str, int] = {}
    cities: set[str] = set()
    for cuisine, city in rows:
        cuisine_counts[cuisine] = cuisine_counts.get(cuisine, 0) + 1
        if city:
            cities.add(city)
    return {
        "cuisines": [{"name": k, "restaurant_count": v} for k, v in sorted(cuisine_counts.items())],
        "cities": sorted(cities),
    }


# ---------------------------------------------------------------- auth
@router.post("/auth/signup", status_code=status.HTTP_201_CREATED)
def signup(body: SignupRequest, db: Session = Depends(get_db)):
    if db.query(User).filter(User.email == body.email.strip().lower()).first():
        raise HTTPException(status_code=409, detail="An account with this email already exists")
    user = create_user(
        db, email=body.email, password=body.password, name=body.name,
        address=body.address, city=body.city, diet=body.diet,
        allergens=body.allergens, default_budget=body.default_budget,
        lat=body.lat, lng=body.lng)
    return _auth_payload(user)


@router.post("/auth/login")
def login(body: LoginRequest, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.email == body.email.strip().lower()).first()
    if user is None or not verify_password(body.password, user.password_hash):
        raise HTTPException(status_code=401, detail="Invalid email or password")
    return _auth_payload(user)


@router.get("/auth/me")
def me(user: User = Depends(get_current_user)):
    return profile_dict(user)


@router.patch("/auth/me")
def update_me(body: ProfileUpdate, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    p = user.profile
    if body.name is not None:
        user.name = body.name
    if p is not None:
        if body.address is not None:
            p.address = body.address
        if body.city is not None:
            p.city = body.city
        if body.diet is not None:
            p.diet = body.diet
        if body.allergens is not None:
            p.allergens = body.allergens
        if body.default_budget is not None:
            p.default_budget = float(body.default_budget)
        if body.preferred_cuisine is not None:
            p.preferred_cuisine = body.preferred_cuisine
        if body.preferred_spice is not None:
            p.preferred_spice = str(body.preferred_spice)
        if body.lat is not None:
            p.lat = float(body.lat)
        if body.lng is not None:
            p.lng = float(body.lng)
    db.commit()
    db.refresh(user)
    return profile_dict(user)


@router.patch("/auth/profile")
def update_profile_alias(body: ProfileUpdate, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return update_me(body, user, db)


@router.post("/eval/token")
def eval_token(body: EvalTokenRequest, db: Session = Depends(get_db)):
    """Evaluation contract: create a FRESH user from the supplied profile and
    return {"token": ...}. The token works as the MCP bearer token and for
    all REST endpoints. No normal signup is required."""
    email = f"eval-{secrets.token_hex(12)}@twiggy.local"
    user = create_user(
        db, email=email, password=secrets.token_urlsafe(32), name="Eval User",
        address="", city=body.city, diet=body.diet,
        allergens=body.allergens, default_budget=body.budget,
        lat=body.lat, lng=body.lng)
    return {"token": create_access_token(user)}


# ---------------------------------------------------------------- restaurants / search
@router.get("/restaurants")
def list_restaurants(
    q: str | None = Query(default=None), query: str | None = None, search: str | None = None,
    cuisine: str | None = None, city: str | None = None, diet: str | None = None,
    max_price: float | None = None, min_rating: float | None = None,
    max_eta_min: int | None = None, open_only: bool = False,
    limit: int = 120, offset: int = 0,
    user: User | None = Depends(optional_user), db: Session = Depends(get_db),
):
    rows = commerce.search_restaurants(
        db, user, query=q or query or search, cuisine=cuisine, city=city, diet=diet,
        max_price=max_price, min_rating=min_rating, max_eta_min=max_eta_min,
        open_only=open_only, limit=limit, offset=offset)
    return {"restaurants": rows, "count": len(rows)}


@router.get("/restaurants/{restaurant_id}")
def get_restaurant(restaurant_id: str, user: User | None = Depends(optional_user), db: Session = Depends(get_db)):
    return commerce.restaurant_dict(commerce.get_restaurant(db, restaurant_id), user=user)


@router.get("/restaurants/{restaurant_id}/menu")
def get_menu(
    restaurant_id: str,
    diet: str | None = None, allergens: str | None = None, spice: str | int | None = None,
    max_price: float | None = None, q: str | None = None, safe_only: bool = False,
    user: User | None = Depends(optional_user), db: Session = Depends(get_db),
):
    return commerce.get_menu(
        db, user, restaurant_id, diet=diet, allergens=_split(allergens),
        spice=spice, max_price=max_price, query=q, safe_only=safe_only)


@router.get("/search")
def search(
    q: str | None = Query(default=None), query: str | None = None, search: str | None = None,
    cuisine: str | None = None, city: str | None = None, diet: str | None = None,
    allergens: str | None = None, max_price: float | None = None, budget: float | None = None,
    spice: str | None = None, max_eta_min: int | None = None, min_rating: float | None = None,
    limit: int = 20,
    user: User | None = Depends(optional_user), db: Session = Depends(get_db),
):
    term = q or query or search
    dishes = commerce.search_dishes(
        db, user, query=term, cuisine=cuisine, city=city, diet=diet, allergens=_split(allergens),
        max_price=max_price, budget=budget, spice=spice, max_eta_min=max_eta_min,
        min_rating=min_rating, limit=limit)
    restaurants = commerce.search_restaurants(
        db, user, query=term, cuisine=cuisine, city=city, diet=diet,
        max_price=max_price or budget, min_rating=min_rating, max_eta_min=max_eta_min, limit=10)
    return {"dishes": dishes, "restaurants": restaurants, "count": len(dishes)}


# ---------------------------------------------------------------- cart
@router.get("/cart")
def view_cart(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return commerce.serialize_cart(db, user)


@router.post("/cart/items", status_code=status.HTTP_201_CREATED)
def add_cart_item(body: CartAddRequest, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return commerce.add_to_cart(db, user, body.dish_id, body.quantity)


@router.patch("/cart/items/{item_id}")
def update_cart_item(item_id: int, body: CartUpdateRequest, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return commerce.update_cart_item(db, user, item_id, body.quantity)


@router.delete("/cart/items/{item_id}")
def remove_cart_item(item_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return commerce.remove_cart_item(db, user, item_id)


@router.delete("/cart")
def clear_cart(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return commerce.clear_cart(db, user)


# ---------------------------------------------------------------- orders
@router.post("/orders/preview")
def preview(body: dict | None = Body(default=None), user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    body = body or {}
    return commerce.preview_order(db, user, diet=body.get("diet"), allergens=_split(body.get("allergens")) if isinstance(body.get("allergens"), str) else body.get("allergens"))


@router.post("/orders/place", status_code=status.HTTP_201_CREATED)
def place(body: PlaceOrderRequest, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return commerce.place_order(db, user, body.confirmation_id, body.additional_confirmation)


@router.get("/orders")
def list_orders(limit: int = 50, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    rows = commerce.list_orders(db, user, limit=limit)
    return {"orders": rows, "count": len(rows)}


@router.get("/orders/{order_id}")
def get_order(order_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return commerce.track_order(db, user, order_id)


@router.post("/orders/{order_id}/cancel")
def cancel(order_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return commerce.cancel_order(db, user, order_id)


# ---------------------------------------------------------------- chat / Genie Lab
@router.post("/chat")
def chat(body: ChatRequest, user: User = Depends(get_current_user), db: Session = Depends(get_db),
         authorization: str | None = Header(default=None)):
    session = None
    if body.session_id:
        session = db.query(ConversationSession).filter(
            ConversationSession.id == body.session_id, ConversationSession.user_id == user.id).first()
        if session is None:
            raise HTTPException(status_code=404, detail="Chat session not found")
    else:
        session = ConversationSession(user_id=user.id, title=body.message[:80], context={})
        db.add(session)
        db.commit()
        db.refresh(session)

    context = dict(session.context or {})
    db.add(ConversationMessage(session_id=session.id, role="user", content=body.message))
    db.commit()

    # The caller's own JWT is propagated to the agent so its MCP tool calls
    # execute as this user (verified again by the MCP layer itself).
    token = authorization.split(" ", 1)[1].strip() if authorization and authorization.lower().startswith("bearer ") else None
    agent = Agent(db, user, token=token)
    result = agent.handle(body.message, context)
    new_context = result.get("context") or context
    session.context = new_context
    db.add(ConversationMessage(
        session_id=session.id, role="assistant", content=result.get("reply", ""),
        tool_trace=result.get("trace") or []))
    db.commit()

    return {
        "reply": result.get("reply", ""),
        "session_id": session.id,
        "action": result.get("action"),
        "trace": result.get("trace") or [],
        "recommendations": result.get("recommendations") or [],
        "cart": result.get("cart"),
        "preview": result.get("preview"),
        "order": result.get("order"),
        "pending_confirmation": bool(result.get("pending_confirmation")),
        "constraints": result.get("constraints") or {},
    }


@router.get("/chat/sessions")
def chat_sessions(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    rows = db.query(ConversationSession).filter(ConversationSession.user_id == user.id).order_by(ConversationSession.id.desc()).limit(50).all()
    return {"sessions": [{"id": s.id, "title": s.title, "created_at": s.created_at.isoformat() if s.created_at else None} for s in rows]}


@router.get("/chat/sessions/{session_id}/messages")
def chat_messages(session_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    session = db.query(ConversationSession).filter(
        ConversationSession.id == session_id, ConversationSession.user_id == user.id).first()
    if session is None:
        raise HTTPException(status_code=404, detail="Chat session not found")
    msgs = db.query(ConversationMessage).filter(ConversationMessage.session_id == session.id).order_by(ConversationMessage.id).all()
    return {"session_id": session.id, "messages": [
        {"id": m.id, "role": m.role, "content": m.content, "tool_trace": m.tool_trace or [],
         "created_at": m.created_at.isoformat() if m.created_at else None} for m in msgs]}


@router.get("/lab/sessions/{session_id}/traces")
def lab_traces(session_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    data = chat_messages(session_id, user, db)
    turns = []
    msgs = data["messages"]
    for idx, m in enumerate(msgs):
        if m["role"] == "assistant" and m["tool_trace"]:
            user_text = msgs[idx - 1]["content"] if idx > 0 else ""
            turns.append({"request": user_text, "reply": m["content"], "trace": m["tool_trace"], "created_at": m["created_at"]})
    return {"session_id": session_id, "turns": turns}
