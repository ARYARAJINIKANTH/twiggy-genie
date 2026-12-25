#!/usr/bin/env python3
"""Import the dataset into the configured database (Postgres in prod).

Usage (from backend/):
    python scripts/import_dataset.py            # upsert official dataset (idempotent)
    python scripts/import_dataset.py --force    # upsert + remove stale rows (users/orders kept)
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.core.database import SessionLocal, init_db  # noqa: E402
from app.services.dataset_import import import_dataset  # noqa: E402


def main() -> None:
    force = "--force" in sys.argv
    init_db()
    db = SessionLocal()
    try:
        result = import_dataset(db, force=force)
        print(f"Import result: {result}")
    finally:
        db.close()


if __name__ == "__main__":
    main()
