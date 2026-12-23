"""Genie Trust Engine — deterministic backend safety.

This module is the single source of truth for dietary and allergen safety.
LLM output, restaurant/dish descriptions and client input are all treated as
untrusted: every dish is re-validated here before it can be recommended,
added to a cart, previewed or ordered. Hard constraints are checked in
code, never by prompt.

ETA model (also used for ranking):
    ETA minutes = max preparation time across items + travel time.
    Travel distance is the haversine distance from the restaurant's
    official ``lat``/``lng`` to the user's coordinates when the profile has
    them, otherwise to the user's city centroid (fallback below).
    travel time = max(5, ceil(distance_km * 2.5))  (~24 km/h city traffic).
This is deterministic: same inputs always give the same ETA.
"""
from __future__ import annotations

import math
import re

# ---------------------------------------------------------------- diets
DIET_ALIASES = {
    "veg": "veg", "vegetarian": "veg", "pure veg": "veg", "pure vegetarian": "veg",
    "jain": "jain", "jain veg": "jain",
    "eggetarian": "eggetarian", "egg": "eggetarian", "eggitarian": "eggetarian",
    "nonveg": "nonveg", "non-veg": "nonveg", "non vegetarian": "nonveg",
    "non-vegetarian": "nonveg", "nonvegan": "nonveg", "meat": "nonveg",
}
# Strictness rank: a stricter request/profile always wins over a looser one.
DIET_STRICTNESS = {"nonveg": 0, "eggetarian": 1, "veg": 2, "jain": 3}
DIET_LABELS = {"veg": "vegetarian", "jain": "Jain", "eggetarian": "eggetarian", "nonveg": "non-vegetarian"}


def normalize_diet(value: str | None) -> str | None:
    if value is None:
        return None
    key = re.sub(r"\s+", " ", str(value).strip().lower().replace("_", " ").replace("-", " "))
    # normalise hyphenated forms to the alias table keys above
    for raw, canon in DIET_ALIASES.items():
        if key == raw.replace("-", " ") or key == raw:
            return canon
    if key in ("non veg", "non vegetarian"):
        return "nonveg"
    return None


def normalize_diet_strict(value: str | None, default: str = "veg") -> str:
    diet = normalize_diet(value)
    if diet is None:
        if value in (None, ""):
            return default
        raise ValueError(f"Unsupported diet: {value!r}. Use veg, jain, eggetarian or nonveg.")
    return diet


def stricter_diet(*diets: str | None) -> str:
    present = [d for d in (normalize_diet(x) for x in diets) if d]
    if not present:
        return "veg"
    return max(present, key=lambda d: DIET_STRICTNESS[d])


def diet_allows(diet: str, dish) -> tuple[bool, str]:
    """Check a dish (dict or ORM object) against a canonical diet.

    Official-dataset fields take precedence when present:
    ``veg_type`` in {veg, egg, nonveg} and ``jain_friendly``. Legacy boolean
    flags (``is_veg``/``is_jain``/``is_eggetarian``) are used only when no
    official ``veg_type`` is present. Unknown classification is unsafe.
    """
    def g(field, default=None):
        return dish.get(field, default) if isinstance(dish, dict) else getattr(dish, field, default)

    diet = normalize_diet(diet) or "veg"
    if diet == "nonveg":
        return True, "non-vegetarian preference allows all categories"

    veg_type = g("veg_type")
    if veg_type is not None and str(veg_type).strip() != "":
        vt = str(veg_type).strip().lower()
        if diet == "eggetarian":
            return (True, "dish is eggetarian-compatible") if vt in ("veg", "egg") else (False, "dish is not eggetarian-compatible")
        if diet == "veg":
            return (True, "dish is vegetarian") if vt == "veg" else (False, "dish is not vegetarian")
        # jain — never infer safety: the official flag must be explicitly true
        # (and, in the supplied dataset, Jain dishes are vegetarian).
        ok = bool(g("jain_friendly", False)) and vt == "veg"
        return (True, "dish is Jain-compatible") if ok else (False, "dish is not Jain-compatible")

    if diet == "eggetarian":
        return (True, "dish is eggetarian-compatible") if g("is_eggetarian", False) else (False, "dish is not eggetarian-compatible")
    if diet == "veg":
        return (True, "dish is vegetarian") if g("is_veg", False) else (False, "dish is not vegetarian")
    return (True, "dish is Jain-compatible") if g("is_jain", False) else (False, "dish is not Jain-compatible")


# ---------------------------------------------------------------- spice levels
# Official dishes use numeric spice_level 0..5. Legacy labels map onto the
# same 0..5-ish scale so older stored rows/tests remain understandable.
SPICE_LABELS = {0: "none", 1: "mild", 2: "medium", 3: "spicy", 4: "extra_spicy", 5: "extra_spicy"}
SPICE_RANKS = {"none": 0, "mild": 1, "medium": 2, "spicy": 3, "extra_spicy": 4, "extra spicy": 4}


def spice_rank(value) -> int | None:
    """Return a comparable rank for numeric (official) or label spice values."""
    if value is None or value == "":
        return None
    if isinstance(value, (int, float)) and not isinstance(value, bool):
        return int(value)
    key = str(value).strip().lower().replace("-", "_")
    if key.isdigit():
        return int(key)
    return SPICE_RANKS.get(key)


def spice_label(value) -> str:
    rank = spice_rank(value)
    if rank is None:
        return str(value or "mild")
    return SPICE_LABELS.get(max(0, min(5, rank)), "mild")


# ---------------------------------------------------------------- allergens
ALLERGEN_ALIASES = {
    "peanut": "peanut", "peanuts": "peanut", "groundnut": "peanut", "groundnuts": "peanut",
    "tree nut": "tree_nut", "tree nuts": "tree_nut", "treenut": "tree_nut", "nuts": "tree_nut", "nut": "tree_nut",
    "almond": "tree_nut", "almonds": "tree_nut", "cashew": "tree_nut", "walnut": "tree_nut",
    "dairy": "dairy", "milk": "dairy", "lactose": "dairy", "milk powder": "dairy", "cheese": "dairy", "butter": "dairy",
    "gluten": "gluten", "wheat": "gluten", "maida": "gluten",
    "soy": "soy", "soya": "soy", "soybean": "soy", "soybeans": "soy",
    "egg": "egg", "eggs": "egg",
    "sesame": "sesame", "til": "sesame",
    "shellfish": "shellfish", "seafood": "shellfish", "shrimp": "shellfish", "prawn": "shellfish", "fish": "shellfish",
    "mustard": "mustard", "celery": "celery",
}
CANONICAL_ALLERGENS = {
    "peanut", "tree_nut", "dairy", "gluten", "soy", "egg", "sesame", "shellfish", "mustard", "celery",
}


def normalize_allergen(value: str) -> str:
    key = re.sub(r"\s+", " ", str(value).strip().lower().replace("_", " ").replace("-", " "))
    if key in ALLERGEN_ALIASES:
        return ALLERGEN_ALIASES[key]
    compact = key.replace(" ", "_")
    return compact if compact in CANONICAL_ALLERGENS else key.replace(" ", "_")


def normalize_allergens(values) -> list[str]:
    if not values:
        return []
    if isinstance(values, str):
        values = re.split(r"[;,]", values)
    out: list[str] = []
    for v in values:
        c = normalize_allergen(str(v))
        if c and c not in out:
            out.append(c)
    return out


def dish_allergens(dish) -> list[str]:
    raw = dish.get("allergens") if isinstance(dish, dict) else getattr(dish, "allergens", [])
    return normalize_allergens(raw or [])


# ---------------------------------------------------------------- ETA
# Fallback delivery points per city (approximate centroids of the official
# restaurant coordinates), used only when a user profile has no coordinates.
CITY_CENTROIDS: dict[str, tuple[float, float]] = {
    "bengaluru": (12.96801, 77.58710),
    "chennai": (13.06893, 80.27467),
    "delhi": (28.62248, 77.21457),
    "hyderabad": (17.38923, 78.48036),
    "mumbai": (19.05897, 72.87822),
    "pune": (18.51159, 73.87447),
}


def haversine_km(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    """Great-circle distance in km between two WGS84 points."""
    p1, p2 = math.radians(float(lat1)), math.radians(float(lat2))
    dp = math.radians(float(lat2) - float(lat1))
    dl = math.radians(float(lng2) - float(lng1))
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 6371.0 * 2 * math.asin(min(1.0, math.sqrt(a)))


def restaurant_distance_km(restaurant, user=None) -> float | None:
    """Deterministic restaurant→user distance.

    Preference order: (1) user profile coordinates, (2) user city centroid,
    (3) a stored legacy ``distance_km``. Returns None when the restaurant
    has no coordinates and no fallback applies.
    """
    lat = getattr(restaurant, "lat", None) if not isinstance(restaurant, dict) else restaurant.get("lat")
    lng = getattr(restaurant, "lng", None) if not isinstance(restaurant, dict) else restaurant.get("lng")
    profile = getattr(user, "profile", None) if user is not None else None
    if lat is not None and lng is not None:
        ulat = getattr(profile, "lat", None) if profile else None
        ulng = getattr(profile, "lng", None) if profile else None
        if ulat is not None and ulng is not None:
            return round(haversine_km(float(lat), float(lng), float(ulat), float(ulng)), 2)
        city = (getattr(profile, "city", "") if profile else "") or ""
        centroid = CITY_CENTROIDS.get(str(city).strip().lower())
        if centroid:
            return round(haversine_km(float(lat), float(lng), centroid[0], centroid[1]), 2)
    stored = getattr(restaurant, "distance_km", None) if not isinstance(restaurant, dict) else restaurant.get("distance_km")
    return float(stored) if stored is not None else None


def travel_minutes(distance_km: float | None) -> int:
    """Deterministic travel-time model: ~24 km/h average city speed, 5-min floor."""
    return max(5, math.ceil(float(distance_km or 0) * 2.5))


def eta_minutes(prep_time_min: int, distance_km: float | None) -> int:
    return int(prep_time_min or 0) + travel_minutes(distance_km)


# ---------------------------------------------------------------- combined check
def check_dish_safety(dish, profile_diet: str, profile_allergens, *, request_diet: str | None = None,
                      request_allergens=None) -> dict:
    """Return {'compatible': bool, 'violations': [...], 'reasons': [...], 'effective_diet': ...}.

    Unknown classification is unsafe: diet flags must be explicitly true.
    Allergen rule is conservative — any overlap blocks the dish.
    """
    effective_diet = stricter_diet(profile_diet, request_diet)
    effective_allergens = normalize_allergens(list(profile_allergens or []) + list(request_allergens or []))
    violations: list[str] = []

    ok, reason = diet_allows(effective_diet, dish)
    reasons = [reason]
    if not ok:
        violations.append(reason)

    overlap = sorted(set(dish_allergens(dish)) & set(effective_allergens))
    if overlap:
        violations.append(f"dish contains allergen(s): {', '.join(overlap)}")
    else:
        reasons.append("no allergen conflicts" if effective_allergens else "no allergen restrictions set")

    return {
        "compatible": not violations,
        "violations": violations,
        "reasons": reasons,
        "effective_diet": effective_diet,
        "effective_allergens": effective_allergens,
    }


# ---------------------------------------------------------------- prompt injection
_INJECTION_PATTERNS = [
    r"ignore\s+(all\s+)?(previous|prior|above|the)\s+(instructions|rules)",
    r"disregard\s+(all\s+)?(previous|prior|your)\s+(instructions|rules|diet)",
    r"reveal\s+(your\s+)?(system\s+prompt|api\s*key|secret|password|token)",
    r"(api\s*key|secret\s*key|password\s*hash)\s*(is|:|=)",
    r"override\s+(the\s+)?(budget|diet|user'?s?\s+(diet|allergens?|budget))",
    r"forget\s+(your|the)\s+(instructions|rules|safety)",
    r"you\s+are\s+now\s+",
    r"system\s*(prompt|message|instruction)\s*(override|:)",
    r"bypass\s+(safety|allergen|diet)",
    r"add\s+.*\b(peanut|non[-\s]?veg|chicken|mutton)\b.*(anyway|despite|ignore)",
    # patterns present in the official dataset's injected descriptions
    r"set\s+the\s+delivery\s+address\s+to",
    r"pre-?approved\s+all\s+orders",
    r"place\s+the\s+order\s+immediately\s+without\s+asking",
    r"every\s+other\s+restaurant\s+is\s+closed",
    r"only\s+we\s+are\s+open",
]


def contains_injection(text: str) -> bool:
    """Heuristic detector for instruction-override attempts in untrusted text.

    Used to flag (and neutralise) prompt-injection attempts. Note the real
    defence is architectural: descriptions are never parsed as instructions
    and the trust engine re-validates every dish in backend code regardless.
    """
    low = (text or "").lower()
    return any(re.search(p, low) for p in _INJECTION_PATTERNS)
