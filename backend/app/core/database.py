"""SQLAlchemy engine/session. Works with SQLite (local) and PostgreSQL (prod)."""
from __future__ import annotations

from sqlalchemy import create_engine
from sqlalchemy.orm import DeclarativeBase, sessionmaker

from app.core.config import settings


class Base(DeclarativeBase):
    pass


# Accept Neon/Supabase-style postgresql:// URLs by pinning the psycopg3 driver.
_db_url = settings.database_url
if _db_url.startswith("postgresql://"):
    _db_url = "postgresql+psycopg://" + _db_url[len("postgresql://"):]

connect_args = {"check_same_thread": False, "timeout": 30} if _db_url.startswith("sqlite") else {}
engine = create_engine(_db_url, connect_args=connect_args, pool_pre_ping=True)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def init_db() -> None:
    from app.models import models  # noqa: F401  (register tables)

    Base.metadata.create_all(bind=engine)
    _ensure_indexes()


# Indexes for hot query paths (FK joins + per-user lookups). ``create_all``
# only indexes tables it creates, so pre-existing production tables (Neon)
# get these via idempotent CREATE INDEX IF NOT EXISTS — safe to run on
# every boot, on both PostgreSQL and SQLite, and never fatal.
_INDEXES = (
    "CREATE INDEX IF NOT EXISTS ix_dishes_restaurant_id ON dishes (restaurant_id)",
    "CREATE INDEX IF NOT EXISTS ix_restaurants_city ON restaurants (city)",
    "CREATE INDEX IF NOT EXISTS ix_cart_items_cart_id ON cart_items (cart_id)",
    "CREATE INDEX IF NOT EXISTS ix_orders_user_id ON orders (user_id)",
    "CREATE INDEX IF NOT EXISTS ix_confirmations_user_id ON order_confirmations (user_id)",
    "CREATE INDEX IF NOT EXISTS ix_messages_session_id ON conversation_messages (session_id)",
)


def _ensure_indexes() -> None:
    from sqlalchemy import text

    with engine.begin() as conn:
        for stmt in _INDEXES:
            try:
                conn.execute(text(stmt))
            except Exception as exc:  # never block boot on an index
                print(f"[twiggy] index skipped ({stmt.split()[5]}): {exc}", flush=True)
