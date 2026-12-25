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
