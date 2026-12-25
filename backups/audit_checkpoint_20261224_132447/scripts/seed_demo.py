#!/usr/bin/env python3
"""Create the demo account (idempotent).

    demo@twiggy.local / demo1234 — vegetarian, peanut allergy, ₹300 budget, Chennai
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.core.database import SessionLocal, init_db  # noqa: E402
from app.models.models import User  # noqa: E402
from app.security.security import create_user  # noqa: E402
from app.services.dataset_import import import_if_empty  # noqa: E402


def main() -> None:
    init_db()
    db = SessionLocal()
    try:
        import_if_empty(db)
        existing = db.query(User).filter(User.email == "demo@twiggy.local").first()
        if existing:
            print("Demo user already exists: demo@twiggy.local / demo1234")
            return
        create_user(
            db, email="demo@twiggy.local", password="demo1234", name="Demo Diner",
            address="12, Cathedral Road, Chennai", city="Chennai", diet="veg",
            allergens=["peanut"], default_budget=300,
        )
        print("Demo user created: demo@twiggy.local / demo1234 (veg, no peanut, ₹300 budget, Chennai)")
    finally:
        db.close()


if __name__ == "__main__":
    main()
