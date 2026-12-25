"""Genie Match — deterministic, explainable dish ranking.

Hard constraints (diet, allergens, closed restaurants) are applied BEFORE
scoring and always win: an ineligible dish can never be recommended, no
matter how high its score would be. Scores are a pure function of dish +
restaurant + constraint inputs, so the same request always ranks the same way.
"""
from __future__ import annotations

from app.services.trust import DIET_LABELS, eta_minutes, normalize_diet, restaurant_distance_km, spice_label, spice_rank


def _get(obj, field, default=None):
    return obj.get(field, default) if isinstance(obj, dict) else getattr(obj, field, default)


def score_dish(dish, restaurant, constraints: dict) -> dict:
    """Score one already-eligible dish. Returns score, breakdown and reasons."""
    budget = constraints.get("budget") or constraints.get("max_price")
    spice = constraints.get("spice")
    max_eta = constraints.get("max_eta_min") or constraints.get("eta_target")
    cuisine_pref = constraints.get("cuisine")
    diet = normalize_diet(constraints.get("diet")) or "veg"

    price = float(_get(dish, "price", 0) or 0)
    _dist = restaurant_distance_km(restaurant, constraints.get("user"))
    dish_eta = eta_minutes(int(_get(dish, "prep_time_min", _get(dish, "prep_minutes", 15)) or 15), _dist if _dist is not None else 0)
    spice_level = _get(dish, "spice_level", 1)
    spice_rank_dish = spice_rank(spice_level)
    spice_rank_req = spice_rank(spice)

    # Budget fit (30)
    if budget:
        ratio = price / budget if budget else 1.0
        budget_score = max(0.0, 30.0 * (1.0 - ratio)) + (8.0 if price <= budget else 0.0)
        budget_score = min(30.0, budget_score)
    else:
        budget_score = 15.0

    # Spice match (20) — works for official numeric levels and legacy labels.
    if spice_rank_req is not None and spice_rank_dish is not None:
        diff = abs(spice_rank_dish - spice_rank_req)
        spice_score = {0: 20.0, 1: 10.0}.get(diff, 4.0)
    else:
        spice_score = 12.0

    # Rating (15 dish + 10 restaurant)
    rating_score = (float(_get(dish, "rating", 4.0) or 4.0) / 5.0) * 15.0
    rest_rating_score = (float(_get(restaurant, "rating", 4.0) or 4.0) / 5.0) * 10.0

    # ETA fit (15)
    if max_eta:
        eta_score = 15.0 if dish_eta <= max_eta else max(0.0, 15.0 - (dish_eta - max_eta) * 0.5)
    else:
        eta_score = max(0.0, 15.0 - max(0, dish_eta - 30) * 0.2)

    # Cuisine preference (10)
    cuisine_score = 10.0 if (cuisine_pref and _get(restaurant, "cuisine") == cuisine_pref) else 5.0

    # Popularity (5)
    pop_score = 5.0 if _get(dish, "is_bestseller") else 2.0

    total = round(budget_score + spice_score + rating_score + rest_rating_score + eta_score + cuisine_score + pop_score, 1)

    reasons: list[str] = [f"matches your {DIET_LABELS.get(diet, diet)} preference"]
    if budget and price <= budget:
        reasons.append(f"within your ₹{int(budget)} budget at ₹{int(price)}")
    elif budget:
        reasons.append(f"priced at ₹{int(price)}, above your ₹{int(budget)} budget")
    if spice_rank_req is not None and spice_rank_dish == spice_rank_req:
        reasons.append(f"has your preferred spice level ({spice_label(spice_level).replace('_', ' ')})")
    if max_eta and dish_eta <= max_eta:
        reasons.append(f"can arrive in about {dish_eta} minutes, within your {max_eta}-minute target")
    reasons.append(f"rated {float(_get(restaurant, 'rating', 0) or 0):.1f}★")

    return {
        "score": total,
        "eta_minutes": dish_eta,
        "breakdown": {
            "budget_fit": round(budget_score, 1),
            "spice_match": round(spice_score, 1),
            "dish_rating": round(rating_score, 1),
            "restaurant_rating": round(rest_rating_score, 1),
            "eta_fit": round(eta_score, 1),
            "cuisine_preference": round(cuisine_score, 1),
            "popularity": round(pop_score, 1),
        },
        "explanation": "Recommended because it " + ", ".join(reasons) + ".",
    }
