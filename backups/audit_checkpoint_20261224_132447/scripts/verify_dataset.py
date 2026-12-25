#!/usr/bin/env python3
"""Verify the database against the judge-provided dataset.

Reports actual restaurant/dish counts, ID coverage (R001..R120,
D0001..D3000), dish->restaurant referential integrity, and per-restaurant
dish counts. Exit code 0 only when the database matches the dataset files
in ``<repo>/dataset``.

Usage (from backend/):  python scripts/verify_dataset.py
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.core.database import SessionLocal, init_db  # noqa: E402
from app.services.dataset_import import DEFAULT_DATASET_DIR, _read_json  # noqa: E402
from app.models.models import Dish, Restaurant  # noqa: E402


def main() -> int:
    init_db()
    restaurants = _read_json(DEFAULT_DATASET_DIR / "restaurants.json")
    dishes = _read_json(DEFAULT_DATASET_DIR / "dishes.json")
    db = SessionLocal()
    try:
        db_restaurants = db.query(Restaurant).all()
        db_dishes = db.query(Dish).all()
        print(f"Dataset files : {len(restaurants)} restaurants, {len(dishes)} dishes")
        print(f"Database      : {len(db_restaurants)} restaurants, {len(db_dishes)} dishes")
        ok = True
        if len(db_restaurants) != len(restaurants):
            print("MISMATCH: restaurant count")
            ok = False
        if len(db_dishes) != len(dishes):
            print("MISMATCH: dish count")
            ok = False
        file_r = {str(r["id"]) for r in restaurants}
        db_r = {r.id for r in db_restaurants}
        if file_r != db_r:
            print(f"MISMATCH: restaurant IDs missing={sorted(file_r - db_r)[:5]} extra={sorted(db_r - file_r)[:5]}")
            ok = False
        file_d = {str(d["id"]) for d in dishes}
        db_d = {d.id for d in db_dishes}
        if file_d != db_d:
            print(f"MISMATCH: dish IDs missing={sorted(file_d - db_d)[:5]} extra={sorted(db_d - file_d)[:5]}")
            ok = False
        orphan = [d.id for d in db_dishes if d.restaurant_id not in db_r]
        if orphan:
            print(f"MISMATCH: {len(orphan)} dishes reference unknown restaurants, e.g. {orphan[:5]}")
            ok = False
        from collections import Counter
        per_rest = Counter(d.restaurant_id for d in db_dishes)
        bad_counts = {rid: c for rid, c in per_rest.items() if c != 25}
        if bad_counts:
            print(f"NOTE: restaurants without exactly 25 dishes: {list(bad_counts.items())[:5]}")
        print("RESULT:", "OK — database matches judge dataset (120 restaurants / 3000 dishes)" if ok else "FAILED — see mismatches above")
        return 0 if ok else 1
    finally:
        db.close()


if __name__ == "__main__":
    raise SystemExit(main())
