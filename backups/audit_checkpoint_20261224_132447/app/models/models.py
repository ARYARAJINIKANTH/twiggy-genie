"""Relational schema for Twiggy Genie.

Works on PostgreSQL (production) and SQLite (local dev/tests) via SQLAlchemy.
Every user-owned row carries ``user_id`` and is filtered by it in the service
layer — ownership is never trusted from the client.
"""
from __future__ import annotations

from datetime import datetime, timezone

from sqlalchemy import (
    JSON,
    Boolean,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base


def _now() -> datetime:
    return datetime.now(timezone.utc)


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    email: Mapped[str] = mapped_column(String(255), unique=True, index=True, nullable=False)
    name: Mapped[str] = mapped_column(String(120), nullable=False, default="")
    password_hash: Mapped[str] = mapped_column(String(512), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)

    profile: Mapped["UserProfile"] = relationship(back_populates="user", uselist=False, cascade="all, delete-orphan")
    cart: Mapped["Cart"] = relationship(back_populates="user", uselist=False, cascade="all, delete-orphan")


class UserProfile(Base):
    __tablename__ = "user_profiles"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), unique=True, index=True, nullable=False)
    address: Mapped[str] = mapped_column(Text, default="")
    city: Mapped[str] = mapped_column(String(80), default="Chennai")
    diet: Mapped[str] = mapped_column(String(20), default="veg")  # veg|jain|eggetarian|nonveg
    allergens: Mapped[list] = mapped_column(JSON, default=list)
    default_budget: Mapped[float] = mapped_column(Float, default=500.0)
    preferred_cuisine: Mapped[str] = mapped_column(String(80), default="")
    preferred_spice: Mapped[str] = mapped_column(String(20), default="")
    # Optional delivery-point coordinates for haversine ETA. Null means the
    # city-centroid fallback in app.services.trust is used.
    lat: Mapped[float | None] = mapped_column(Float, nullable=True)
    lng: Mapped[float | None] = mapped_column(Float, nullable=True)

    user: Mapped[User] = relationship(back_populates="profile")


class UserPreference(Base):
    """Learned preferences (e.g. favourite cuisine counts from past orders)."""

    __tablename__ = "user_preferences"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True, nullable=False)
    key: Mapped[str] = mapped_column(String(120), index=True, nullable=False)
    value: Mapped[dict] = mapped_column(JSON, default=dict)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now, onupdate=_now)

    __table_args__ = (Index("uq_preference_user_key", "user_id", "key", unique=True),)


class Restaurant(Base):
    __tablename__ = "restaurants"

    # Official dataset IDs are strings (R001..R120) and are preserved verbatim.
    id: Mapped[str] = mapped_column(String(16), primary_key=True)
    name: Mapped[str] = mapped_column(String(200), index=True, nullable=False)
    cuisine: Mapped[str] = mapped_column(String(80), index=True, nullable=False)
    city: Mapped[str] = mapped_column(String(80), index=True, default="")
    area: Mapped[str] = mapped_column(String(120), default="")
    rating: Mapped[float] = mapped_column(Float, default=0.0)
    review_count: Mapped[int] = mapped_column(Integer, default=0)
    # Legacy/fallback distance (km). For official rows this is null and the
    # distance is computed from lat/lng at request time (see trust.py).
    distance_km: Mapped[float | None] = mapped_column(Float, nullable=True, default=None)
    # Official geo + hours fields.
    lat: Mapped[float | None] = mapped_column(Float, nullable=True)
    lng: Mapped[float | None] = mapped_column(Float, nullable=True)
    open_hours: Mapped[str] = mapped_column(String(32), default="10:00-23:00")
    price_band: Mapped[int] = mapped_column(Integer, default=2)
    # The official dataset carries no delivery fee / minimum order; official
    # rows therefore store 0.0 (documented in README). Legacy rows may differ.
    delivery_fee: Mapped[float] = mapped_column(Float, default=0.0)
    min_order: Mapped[float] = mapped_column(Float, default=0.0)
    is_open: Mapped[bool] = mapped_column(Boolean, default=True)
    open_from: Mapped[str] = mapped_column(String(10), default="10:00")
    open_to: Mapped[str] = mapped_column(String(10), default="23:00")
    # NOTE: description is UNTRUSTED external content. It is stored for display
    # only and is never interpreted as instructions by the agent or trust engine.
    description: Mapped[str] = mapped_column(Text, default="")
    tags: Mapped[list] = mapped_column(JSON, default=list)
    image_url: Mapped[str] = mapped_column(Text, default="")

    dishes: Mapped[list["Dish"]] = relationship(back_populates="restaurant", cascade="all, delete-orphan")


class Dish(Base):
    __tablename__ = "dishes"

    # Official dataset IDs are strings (D0001..D3000) and are preserved verbatim.
    id: Mapped[str] = mapped_column(String(16), primary_key=True)
    restaurant_id: Mapped[str] = mapped_column(ForeignKey("restaurants.id"), index=True, nullable=False)
    name: Mapped[str] = mapped_column(String(200), index=True, nullable=False)
    description: Mapped[str] = mapped_column(Text, default="")  # untrusted, display only
    price: Mapped[float] = mapped_column(Float, nullable=False)
    # Official diet classification. veg_type in {veg, egg, nonveg};
    # jain_friendly is authoritative for Jain (see trust.diet_allows).
    veg_type: Mapped[str] = mapped_column(String(10), default="veg", index=True)
    jain_friendly: Mapped[bool] = mapped_column(Boolean, default=False)
    # Derived convenience booleans kept in sync by the importer for older
    # clients/tests. Safety decisions use veg_type/jain_friendly when present.
    is_veg: Mapped[bool] = mapped_column(Boolean, default=False)
    is_jain: Mapped[bool] = mapped_column(Boolean, default=False)
    is_eggetarian: Mapped[bool] = mapped_column(Boolean, default=False)
    # Official numeric spice 0..5 (see trust.SPICE_LABELS); labels are derived.
    spice_level: Mapped[int] = mapped_column(Integer, default=1)
    allergens: Mapped[list] = mapped_column(JSON, default=list)
    prep_time_min: Mapped[int] = mapped_column(Integer, default=15)  # official prep_minutes
    rating: Mapped[float] = mapped_column(Float, default=4.0)
    is_bestseller: Mapped[bool] = mapped_column(Boolean, default=False)
    calories: Mapped[int] = mapped_column(Integer, default=0)
    image_url: Mapped[str] = mapped_column(Text, default="")

    restaurant: Mapped[Restaurant] = relationship(back_populates="dishes")

    __table_args__ = (Index("ix_dishes_cuisine_spice", "spice_level"),)


class Cart(Base):
    __tablename__ = "carts"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), unique=True, index=True, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now, onupdate=_now)

    user: Mapped[User] = relationship(back_populates="cart")
    items: Mapped[list["CartItem"]] = relationship(back_populates="cart", cascade="all, delete-orphan")


class CartItem(Base):
    __tablename__ = "cart_items"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    cart_id: Mapped[int] = mapped_column(ForeignKey("carts.id"), index=True, nullable=False)
    dish_id: Mapped[str] = mapped_column(ForeignKey("dishes.id"), index=True, nullable=False)
    restaurant_id: Mapped[str] = mapped_column(ForeignKey("restaurants.id"), index=True, nullable=False)
    quantity: Mapped[int] = mapped_column(Integer, default=1)
    unit_price: Mapped[float] = mapped_column(Float, nullable=False)  # snapshot at add time

    cart: Mapped[Cart] = relationship(back_populates="items")


class OrderConfirmation(Base):
    """Single-use, expiring, cart-bound confirmation.

    Generated only by backend code (``secrets.token_urlsafe``). Bound to the
    user + cart hash at preview time; any cart change invalidates it.
    """

    __tablename__ = "order_confirmations"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    confirmation_id: Mapped[str] = mapped_column(String(128), unique=True, index=True, nullable=False)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True, nullable=False)
    cart_id: Mapped[int] = mapped_column(ForeignKey("carts.id"), index=True, nullable=False)
    cart_hash: Mapped[str] = mapped_column(String(128), nullable=False)
    restaurant_id: Mapped[str] = mapped_column(String(16), nullable=False)
    total: Mapped[float] = mapped_column(Float, nullable=False)
    subtotal: Mapped[float] = mapped_column(Float, nullable=False)
    delivery_fee: Mapped[float] = mapped_column(Float, default=0.0)
    tax: Mapped[float] = mapped_column(Float, default=0.0)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    used_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    invalidated_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)


class Order(Base):
    __tablename__ = "orders"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True, nullable=False)
    restaurant_id: Mapped[str] = mapped_column(ForeignKey("restaurants.id"), index=True, nullable=False)
    status: Mapped[str] = mapped_column(String(30), default="PLACED", index=True)
    subtotal: Mapped[float] = mapped_column(Float, default=0.0)
    delivery_fee: Mapped[float] = mapped_column(Float, default=0.0)
    tax: Mapped[float] = mapped_column(Float, default=0.0)
    total: Mapped[float] = mapped_column(Float, default=0.0)
    eta_minutes: Mapped[int] = mapped_column(Integer, default=30)
    estimated_delivery_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    # Snapshots so history stays accurate even if menus/profiles change later.
    delivery_address: Mapped[str] = mapped_column(Text, default="")
    city: Mapped[str] = mapped_column(String(80), default="")
    diet_snapshot: Mapped[str] = mapped_column(String(20), default="")
    allergens_snapshot: Mapped[list] = mapped_column(JSON, default=list)
    confirmation_id_used: Mapped[str] = mapped_column(String(128), default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now, index=True)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now, onupdate=_now)
    cancelled_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    items: Mapped[list["OrderItem"]] = relationship(back_populates="order", cascade="all, delete-orphan")
    history: Mapped[list["OrderStatusHistory"]] = relationship(
        back_populates="order", cascade="all, delete-orphan", order_by="OrderStatusHistory.id"
    )


class OrderItem(Base):
    """Snapshot of a dish at order time (name/price/allergens frozen)."""

    __tablename__ = "order_items"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    order_id: Mapped[int] = mapped_column(ForeignKey("orders.id"), index=True, nullable=False)
    dish_id: Mapped[str | None] = mapped_column(ForeignKey("dishes.id"), nullable=True)
    name: Mapped[str] = mapped_column(String(200), default="")
    unit_price: Mapped[float] = mapped_column(Float, default=0.0)
    quantity: Mapped[int] = mapped_column(Integer, default=1)
    is_veg: Mapped[bool] = mapped_column(Boolean, default=False)
    is_jain: Mapped[bool] = mapped_column(Boolean, default=False)
    is_eggetarian: Mapped[bool] = mapped_column(Boolean, default=False)
    spice_level: Mapped[int] = mapped_column(Integer, default=1)  # official numeric snapshot
    allergens: Mapped[list] = mapped_column(JSON, default=list)

    order: Mapped[Order] = relationship(back_populates="items")


class OrderStatusHistory(Base):
    __tablename__ = "order_status_history"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    order_id: Mapped[int] = mapped_column(ForeignKey("orders.id"), index=True, nullable=False)
    status: Mapped[str] = mapped_column(String(30), nullable=False)
    note: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)

    order: Mapped[Order] = relationship(back_populates="history")


class ConversationSession(Base):
    __tablename__ = "conversation_sessions"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True, nullable=False)
    title: Mapped[str] = mapped_column(String(200), default="Genie order")
    context: Mapped[dict] = mapped_column(JSON, default=dict)  # last constraints (diet/budget/...)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now, onupdate=_now)

    messages: Mapped[list["ConversationMessage"]] = relationship(
        back_populates="session", cascade="all, delete-orphan", order_by="ConversationMessage.id"
    )


class ConversationMessage(Base):
    __tablename__ = "conversation_messages"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    session_id: Mapped[int] = mapped_column(ForeignKey("conversation_sessions.id"), index=True, nullable=False)
    role: Mapped[str] = mapped_column(String(20), nullable=False)  # user|assistant|tool
    content: Mapped[str] = mapped_column(Text, default="")
    tool_trace: Mapped[list] = mapped_column(JSON, default=list)  # real execution trace for Genie Lab
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)

    session: Mapped[ConversationSession] = relationship(back_populates="messages")
