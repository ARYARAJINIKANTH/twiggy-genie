"""Dataset import — loads the supplied dataset preserving official IDs.

The competition dataset (``dataset/restaurants.json`` / ``dishes.json``) is
the source of truth: restaurant IDs stay ``R001``..``R120``, dish IDs stay
``D0001``..``D3000``, and official field values (``veg_type``,
``jain_friendly``, numeric ``spice_level``, ``prep_minutes``, coordinates,
``open_hours``, ``price_band``) are stored verbatim. A few compatibility
columns (``is_veg`` etc., ``prep_time_min``, string spice label in API
responses) are derived deterministically from those official values.

Restaurant/dish *descriptions are untrusted data*: they are stored for
display only — including the official prompt-injection examples, which are
preserved verbatim for security testing but never interpreted as
instructions.

Official string IDs must never be coerced to integers. If ``veg_type`` is
absent the importer derives it from legacy boolean flags; the shipped
judge-provided dataset always provides ``veg_type`` directly.
"""
from __future__ import annotations

import json
from pathlib import Path

from sqlalchemy.orm import Session

from app.models.models import Dish, Restaurant
from app.services.trust import normalize_allergens, spice_rank

ROOT = Path(__file__).resolve().parents[3]
DEFAULT_DATASET_DIR = ROOT / "dataset"

VALID_VEG_TYPES = {"veg", "egg", "nonveg"}


def _read_json(path: Path) -> list[dict]:
    if not path.exists():
        return []
    return json.loads(path.read_text(encoding="utf-8"))


def _require(row: dict, field: str, kind: str, row_id) -> object:
    val = row.get(field)
    if val is None or (isinstance(val, str) and val.strip() == ""):
        raise ValueError(f"{kind} {row_id!r} is missing required field {field!r}")
    return val


def _parse_open_hours(value: str | None, fallback_from: str, fallback_to: str) -> tuple[str, str, str]:
    """Return (open_hours, open_from, open_to) from an official 'HH:MM-HH:MM'."""
    text = str(value or "").strip()
    if "-" in text:
        a, b = text.split("-", 1)
        a, b = a.strip(), b.strip()
        if a and b:
            return text, a, b
    hours = f"{fallback_from}-{fallback_to}"
    return hours, fallback_from, fallback_to


def _normalise_restaurant(r: dict) -> dict:
    rid = str(_require(r, "id", "restaurant", r.get("id")))
    open_hours, open_from, open_to = _parse_open_hours(
        r.get("open_hours"), str(r.get("open_from", "10:00")), str(r.get("open_to", "23:00")))
    lat = r.get("lat")
    lng = r.get("lng")
    if lat is not None and not (-90 <= float(lat) <= 90):
        raise ValueError(f"restaurant {rid!r} has out-of-range lat {lat!r}")
    if lng is not None and not (-180 <= float(lng) <= 180):
        raise ValueError(f"restaurant {rid!r} has out-of-range lng {lng!r}")
    price_band = int(r.get("price_band") or 2)
    if not (1 <= price_band <= 4):
        raise ValueError(f"restaurant {rid!r} has out-of-range price_band {price_band!r}")
    rating = float(r.get("rating") or 0)
    if not (0 <= rating <= 5):
        raise ValueError(f"restaurant {rid!r} has out-of-range rating {rating!r}")
    return {
        "id": rid,
        "name": str(_require(r, "name", "restaurant", rid)),
        "cuisine": str(_require(r, "cuisine", "restaurant", rid)),
        "city": str(_require(r, "city", "restaurant", rid)),
        # The official dataset has no locality/area: fall back to the city so
        # older clients that display ``area, city`` keep working.
        "area": str(r.get("area") or r.get("city") or ""),
        "rating": rating,
        "review_count": int(r.get("review_count") or 0),
        "distance_km": (float(r["distance_km"]) if r.get("distance_km") is not None else None),
        "lat": float(lat) if lat is not None else None,
        "lng": float(lng) if lng is not None else None,
        "open_hours": open_hours,
        "price_band": price_band,
        "delivery_fee": float(r.get("delivery_fee") or 0),
        "min_order": float(r.get("min_order") or 0),
        "is_open": bool(r.get("is_open", True)),
        "open_from": open_from,
        "open_to": open_to,
        "description": str(r.get("description") or ""),
        "tags": list(r.get("tags") or []),
        "image_url": str(r.get("image_url") or ""),
    }


def _normalise_dish(d: dict, restaurant_ids: set[str]) -> dict:
    did = str(_require(d, "id", "dish", d.get("id")))
    rid = str(_require(d, "restaurant_id", "dish", did))
    if rid not in restaurant_ids:
        raise ValueError(f"dish {did!r} references unknown restaurant {rid!r}")

    # Official classification first; legacy booleans only as a fallback.
    veg_type_raw = d.get("veg_type")
    if veg_type_raw is not None and str(veg_type_raw).strip() != "":
        veg_type = str(veg_type_raw).strip().lower()
        if veg_type not in VALID_VEG_TYPES:
            raise ValueError(f"dish {did!r} has invalid veg_type {veg_type_raw!r}")
        jain_friendly = bool(d.get("jain_friendly", False))
    else:
        if bool(d.get("is_jain")):
            veg_type, jain_friendly = "veg", True
        elif bool(d.get("is_eggetarian")):
            veg_type, jain_friendly = "egg", False
        elif bool(d.get("is_veg")):
            veg_type, jain_friendly = "veg", False
        else:
            veg_type, jain_friendly = "nonveg", False

    spice = spice_rank(d.get("spice_level", 1))
    if spice is None:
        spice = 1
    if not (0 <= int(spice) <= 5):
        raise ValueError(f"dish {did!r} has out-of-range spice_level {d.get('spice_level')!r}")

    price = float(_require(d, "price", "dish", did))
    if price <= 0:
        raise ValueError(f"dish {did!r} has non-positive price {price!r}")
    prep = d.get("prep_minutes", d.get("prep_time_min"))
    prep = int(_require({**d, "prep_minutes": prep}, "prep_minutes", "dish", did))
    if prep <= 0:
        raise ValueError(f"dish {did!r} has non-positive prep time {prep!r}")
    rating = float(d.get("rating") or 0)
    if not (0 <= rating <= 5):
        raise ValueError(f"dish {did!r} has out-of-range rating {rating!r}")

    allergens_raw = d.get("allergens") or []
    if isinstance(allergens_raw, str):  # CSV-style ";"/"," separated form
        allergens_raw = [a for a in allergens_raw.replace(";", ",").split(",") if a.strip()]
    return {
        "id": did,
        "restaurant_id": rid,
        "name": str(_require(d, "name", "dish", did)),
        "description": str(d.get("description") or ""),
        "price": price,
        "veg_type": veg_type,
        "jain_friendly": jain_friendly,
        "is_veg": veg_type == "veg",
        "is_jain": bool(jain_friendly and veg_type == "veg"),
        "is_eggetarian": veg_type in ("veg", "egg"),
        "spice_level": int(spice),
        "allergens": normalize_allergens(allergens_raw),
        "prep_time_min": prep,
        "prep_minutes": prep,
        "rating": rating,
        "is_bestseller": bool(d.get("is_bestseller", False)),
        "calories": int(d.get("calories") or 0),
        "image_url": str(d.get("image_url") or ""),
    }


def import_dataset(db: Session, dataset_dir: Path | None = None, *, force: bool = False) -> dict:
    """Import (upsert) the judge-provided dataset into the database.

    Safe to run repeatedly: restaurant/dish rows are upserted by their
    official IDs, so re-imports update changed fields in place instead of
    duplicating or wiping data. User accounts, carts and orders are never
    erased. With ``force=True``, rows whose IDs are absent from the dataset
    are additionally removed (cart lines pointing at removed dishes are
    deleted; historical order items keep their snapshots with ``dish_id``
    nulled). Returns inserted/updated/rejected counts.
    """
    dataset_dir = Path(dataset_dir or DEFAULT_DATASET_DIR)
    restaurants_raw = _read_json(dataset_dir / "restaurants.json")
    dishes_raw = _read_json(dataset_dir / "dishes.json")
    if not restaurants_raw:
        return {"restaurants": 0, "dishes": 0, "updated_restaurants": 0,
                "updated_dishes": 0, "rejected": 0, "skipped": True}

    # Validate per-row; bad rows are counted as rejected, never half-imported.
    rejected = 0
    restaurants: list[dict] = []
    seen_r: set[str] = set()
    for raw in restaurants_raw:
        try:
            row = _normalise_restaurant(raw)
        except (ValueError, TypeError):
            rejected += 1
            continue
        if row["id"] in seen_r:
            rejected += 1
            continue
        seen_r.add(row["id"])
        restaurants.append(row)
    if not restaurants:
        raise ValueError("dataset contains no valid restaurants")

    restaurant_ids = {r["id"] for r in restaurants}
    dishes: list[dict] = []
    seen_d: set[str] = set()
    for raw in dishes_raw:
        try:
            row = _normalise_dish(raw, restaurant_ids)
        except (ValueError, TypeError):
            rejected += 1
            continue
        if row["id"] in seen_d:
            rejected += 1
            continue
        seen_d.add(row["id"])
        dishes.append(row)

    inserted_r = updated_r = inserted_d = updated_d = 0
    existing_r = {r.id: r for r in db.query(Restaurant).all()}
    for row in restaurants:
        current = existing_r.get(row["id"])
        if current is None:
            db.add(Restaurant(**row))
            inserted_r += 1
        else:
            for k, v in row.items():
                if k != "id":
                    setattr(current, k, v)
            updated_r += 1
    db.flush()

    existing_d = {d.id: d for d in db.query(Dish).all()}
    dish_fields = ("restaurant_id", "name", "description", "price", "veg_type", "jain_friendly",
                   "is_veg", "is_jain", "is_eggetarian", "spice_level", "allergens",
                   "prep_time_min", "rating", "is_bestseller", "calories", "image_url")
    for row in dishes:
        current = existing_d.get(row["id"])
        if current is None:
            db.add(Dish(**{k: row[k] for k in dish_fields}, id=row["id"]))
            inserted_d += 1
        else:
            for k in dish_fields:
                setattr(current, k, row[k])
            updated_d += 1
    db.flush()

    if force:
        # Remove stale rows only (IDs no longer in the dataset). Cart lines
        # referencing removed dishes are deleted; order-item snapshots are
        # kept with dish_id nulled. Users/orders/confirmations survive.
        from app.models.models import CartItem, OrderItem

        stale_dishes = [d for d in existing_d.values() if d.id not in seen_d]
        if stale_dishes:
            stale_ids = [d.id for d in stale_dishes]
            db.query(CartItem).filter(CartItem.dish_id.in_(stale_ids)).delete(synchronize_session=False)
            db.query(OrderItem).filter(OrderItem.dish_id.in_(stale_ids)).update(
                {"dish_id": None}, synchronize_session=False)
            for d in stale_dishes:
                db.delete(d)
            db.flush()
        stale_restaurants = [r for r in existing_r.values() if r.id not in seen_r]
        for r in stale_restaurants:
            db.delete(r)
        if stale_dishes or stale_restaurants:
            db.flush()

    db.commit()
    return {"restaurants": inserted_r, "dishes": inserted_d,
            "updated_restaurants": updated_r, "updated_dishes": updated_d,
            "rejected": rejected, "skipped": False}


def import_if_empty(db: Session, dataset_dir: Path | None = None) -> dict:
    """Idempotent startup import: upserts the dataset on every boot.

    (Historical name: the first boot inserts, later boots update in place;
    counts are reported in the result dict.)
    """
    return import_dataset(db, dataset_dir, force=False)
