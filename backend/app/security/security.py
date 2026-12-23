"""Password hashing (PBKDF2) and JWT authentication.

PBKDF2-HMAC-SHA256 from the standard library is used deliberately: it is a
recognised password KDF, needs no native dependency, and behaves identically
in tests, local dev and production.
"""
from __future__ import annotations

import base64
import hashlib
import secrets
from datetime import datetime, timedelta, timezone

from fastapi import Depends, Header, HTTPException, status
from jose import JWTError, jwt
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.database import get_db
from app.models.models import User, UserProfile
from app.services.trust import normalize_allergens, normalize_diet_strict

_ITERATIONS = 310_000


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode(), salt, _ITERATIONS)
    return "pbkdf2_sha256${}${}${}".format(
        _ITERATIONS,
        base64.b64encode(salt).decode(),
        base64.b64encode(digest).decode(),
    )


def verify_password(password: str, stored: str) -> bool:
    try:
        algo, iters, salt_b64, digest_b64 = stored.split("$")
        if algo != "pbkdf2_sha256":
            return False
        expected = base64.b64decode(digest_b64)
        actual = hashlib.pbkdf2_hmac("sha256", password.encode(), base64.b64decode(salt_b64), int(iters))
        return secrets.compare_digest(actual, expected)
    except Exception:
        return False


def create_access_token(user: User) -> str:
    now = datetime.now(timezone.utc)
    payload = {
        "sub": str(user.id),
        "email": user.email,
        "type": "access",
        "iat": now,
        "exp": now + timedelta(minutes=settings.jwt_expire_minutes),
    }
    return jwt.encode(payload, settings.jwt_secret, algorithm=settings.jwt_algorithm)


def decode_access_token(token: str) -> dict | None:
    try:
        return jwt.decode(token, settings.jwt_secret, algorithms=[settings.jwt_algorithm])
    except JWTError:
        return None


def get_user_from_token(db: Session, token: str) -> User | None:
    payload = decode_access_token(token)
    if not payload or payload.get("type") != "access":
        return None
    try:
        user_id = int(payload.get("sub", ""))
    except (TypeError, ValueError):
        return None
    return db.query(User).filter(User.id == user_id).first()


def create_user(
    db: Session,
    *,
    email: str,
    password: str,
    name: str = "",
    address: str = "",
    city: str = "Chennai",
    diet: str = "veg",
    allergens=None,
    default_budget: float = 500.0,
    lat: float | None = None,
    lng: float | None = None,
) -> User:
    user = User(email=email.strip().lower(), name=name or "", password_hash=hash_password(password))
    db.add(user)
    db.flush()
    profile = UserProfile(
        user_id=user.id,
        address=address or "",
        city=city or "Chennai",
        diet=normalize_diet_strict(diet),
        allergens=normalize_allergens(allergens or []),
        default_budget=float(default_budget or 500.0),
        lat=float(lat) if lat is not None else None,
        lng=float(lng) if lng is not None else None,
    )
    db.add(profile)
    db.commit()
    db.refresh(user)
    return user


def get_current_user(
    authorization: str | None = Header(default=None),
    db: Session = Depends(get_db),
) -> User:
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Missing bearer token")
    user = get_user_from_token(db, authorization.split(" ", 1)[1].strip())
    if user is None:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid or expired token")
    return user


def profile_dict(user: User) -> dict:
    p = user.profile
    return {
        "id": user.id,
        "email": user.email,
        "name": user.name,
        "address": p.address if p else "",
        "city": p.city if p else "",
        "diet": p.diet if p else "veg",
        "allergens": list(p.allergens or []) if p else [],
        "default_budget": p.default_budget if p else 500.0,
        "preferred_cuisine": p.preferred_cuisine if p else "",
        "preferred_spice": p.preferred_spice if p else "",
        "lat": p.lat if p else None,
        "lng": p.lng if p else None,
    }
