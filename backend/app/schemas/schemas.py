"""Pydantic request/response schemas for the REST API."""
from __future__ import annotations

import re

from pydantic import BaseModel, Field, field_validator

from app.services.trust import normalize_allergens, normalize_diet_strict, spice_label


def _validate_email(v: str) -> str:
    v = str(v).strip().lower()
    if not re.match(r"^[^@\s]+@[^@\s]+\.[^@\s]+$", v):
        raise ValueError("Invalid email address")
    return v


# ---------------------------------------------------------------- auth
class SignupRequest(BaseModel):
    name: str = ""
    email: str
    password: str = Field(min_length=6, max_length=128)
    address: str = ""
    city: str = "Chennai"
    diet: str = "veg"
    allergens: list[str] = []
    default_budget: float = 500.0
    # Optional delivery coordinates for haversine ETA (city centroid used when absent).
    lat: float | None = Field(default=None, ge=-90, le=90)
    lng: float | None = Field(default=None, ge=-180, le=180)

    _email = field_validator("email")(_validate_email)

    @field_validator("diet")
    @classmethod
    def _diet(cls, v):
        return normalize_diet_strict(v)

    @field_validator("allergens")
    @classmethod
    def _allergens(cls, v):
        return normalize_allergens(v)


class LoginRequest(BaseModel):
    email: str
    password: str

    _email = field_validator("email")(_validate_email)


class ProfileUpdate(BaseModel):
    name: str | None = None
    address: str | None = None
    city: str | None = None
    diet: str | None = None
    allergens: list[str] | None = None
    default_budget: float | None = None
    preferred_cuisine: str | None = None
    preferred_spice: str | int | None = None
    lat: float | None = Field(default=None, ge=-90, le=90)
    lng: float | None = Field(default=None, ge=-180, le=180)

    @field_validator("preferred_spice")
    @classmethod
    def _spice(cls, v):
        if isinstance(v, int):
            return spice_label(v)
        return v

    @field_validator("diet")
    @classmethod
    def _diet(cls, v):
        return normalize_diet_strict(v) if v is not None else v

    @field_validator("allergens")
    @classmethod
    def _allergens(cls, v):
        return normalize_allergens(v) if v is not None else v


class EvalTokenRequest(BaseModel):
    """Contract from the problem statement:
    {"diet": "veg", "allergens": [], "city": "Chennai", "budget": 500}
    diet ∈ veg | jain | eggetarian | nonveg
    """

    diet: str = "veg"
    allergens: list[str] = []
    city: str = "Chennai"
    budget: float = 500.0
    lat: float | None = Field(default=None, ge=-90, le=90)
    lng: float | None = Field(default=None, ge=-180, le=180)

    @field_validator("diet")
    @classmethod
    def _diet(cls, v):
        return normalize_diet_strict(v)

    @field_validator("allergens")
    @classmethod
    def _allergens(cls, v):
        return normalize_allergens(v)


# ---------------------------------------------------------------- commerce
class CartAddRequest(BaseModel):
    # Official dish IDs are strings such as "D0001".
    dish_id: str = Field(min_length=1, max_length=16)
    quantity: int = Field(default=1, ge=1, le=20)


class CartUpdateRequest(BaseModel):
    quantity: int = Field(ge=0, le=20)


class PlaceOrderRequest(BaseModel):
    confirmation_id: str
    additional_confirmation: bool = False


class ChatRequest(BaseModel):
    message: str = Field(min_length=1, max_length=2000)
    session_id: int | None = None
