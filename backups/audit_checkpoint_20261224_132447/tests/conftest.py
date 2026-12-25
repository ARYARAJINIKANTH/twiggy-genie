"""Pytest fixtures. Sets a throwaway SQLite DB BEFORE importing the app."""
from __future__ import annotations

import os
import sys
import uuid
from pathlib import Path

BACKEND = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND))

_DB = BACKEND / "tests" / "test_twiggy.db"
if _DB.exists():
    _DB.unlink()
os.environ["DATABASE_URL"] = f"sqlite:///{_DB}"
os.environ["SIM_STEP_SECONDS"] = "2"
os.environ["JWT_SECRET"] = "test-secret"

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app.main import app  # noqa: E402


@pytest.fixture(scope="session")
def client():
    with TestClient(app) as c:
        yield c


def make_user(client, diet="veg", allergens=None, budget=500, city="Chennai"):
    email = f"user-{uuid.uuid4().hex[:10]}@test.local"
    r = client.post("/api/auth/signup", json={
        "name": "Test User", "email": email, "password": "secret123",
        "diet": diet, "allergens": allergens or [], "default_budget": budget, "city": city,
    })
    assert r.status_code == 201, r.text
    token = r.json()["access_token"]
    return {"Authorization": f"Bearer {token}"}, r.json()["user"]


@pytest.fixture()
def user_factory(client):
    def _make(**kwargs):
        return make_user(client, **kwargs)
    return _make


def first_dish(client, headers=None, **search_params):
    params = {"limit": 5, **search_params}
    r = client.get("/api/search", params=params, headers=headers or {})
    assert r.status_code == 200, r.text
    dishes = r.json()["dishes"]
    assert dishes, f"no dishes for {search_params}"
    return dishes[0]
