"""FastAPI entrypoint. Mounts REST (/api), MCP (/mcp) and — when built —
the frontend bundle, behind one process for easy deployment.

Run locally:  uvicorn app.main:app --reload --port 8000
"""
from __future__ import annotations

import time
from collections import defaultdict, deque
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, RedirectResponse
from starlette.exceptions import HTTPException as StarletteHTTPException
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.staticfiles import StaticFiles

from app.api.routes import router
from app.core.config import settings
from app.core.database import SessionLocal, init_db
from app.mcp.server import mcp_server
from app.services.commerce import CommerceError
from app.services.dataset_import import import_if_empty


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Production-hygiene warnings (never print secret values themselves).
    if settings.jwt_secret in ("", "dev-only-change-me-in-production"):
        print("[twiggy] WARNING: JWT_SECRET is not set (dev default in use). "
              "Set a long random JWT_SECRET before exposing this server.", flush=True)
    if (settings.cors_origins or "").strip() == "*":
        print("[twiggy] NOTE: CORS_ORIGINS=* allows any origin. Set explicit "
              "frontend origins in production.", flush=True)
    init_db()
    db = SessionLocal()
    try:
        import_if_empty(db)  # auto-load dataset on first boot (fresh DBs / deploys)
    finally:
        db.close()
    # Stateless MCP still exposes a session manager; run it for the app lifetime.
    async with mcp_server.session_manager.run():
        yield


app = FastAPI(title=settings.app_name, version="1.0.0", lifespan=lifespan)


class RateLimitMiddleware(BaseHTTPMiddleware):
    """Tiny in-memory per-IP rate limiter (auth endpoints stricter).

    Single-process deployments: fine as a safety net. Multi-instance prod
    would move this to Redis — the API contract doesn't change.
    """

    LIMITS = (("/api/auth", 60), ("/api/eval/token", 180), ("/api/", 900))

    def __init__(self, app):
        super().__init__(app)
        self.hits: dict[str, deque] = defaultdict(deque)

    async def dispatch(self, request: Request, call_next):
        path = request.url.path
        limit = next((n for prefix, n in self.LIMITS if path.startswith(prefix)), None)
        if limit:
            key = f"{request.client.host if request.client else '?'}:{path.split('/')[2] if len(path.split('/')) > 2 else path}"
            now = time.time()
            bucket = self.hits[key]
            while bucket and now - bucket[0] > 60:
                bucket.popleft()
            if len(bucket) >= limit:
                return JSONResponse({"detail": "Rate limit exceeded, please slow down", "code": "RATE_LIMITED"}, status_code=429)
            bucket.append(now)
        return await call_next(request)


app.add_middleware(RateLimitMiddleware)
origins = [o.strip() for o in settings.cors_origins.split(",") if o.strip()] or ["*"]
print("DEBUG CORS ORIGINS:", repr(origins))
app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(CommerceError)
async def commerce_error_handler(request: Request, exc: CommerceError):
    return JSONResponse(
        {"detail": exc.message, "code": exc.code, "error": exc.message},
        status_code=exc.status_code,
    )


app.include_router(router)


@app.get("/health")
def health():
    return {"status": "ok", "service": "twiggy-genie"}


@app.get("/")
def root():
    # Single-process mode: if the frontend has been built, serve the SPA at /.
    dist_index = Path(__file__).resolve().parents[2] / "frontend" / "dist" / "index.html"
    if dist_index.exists():
        return FileResponse(dist_index)
    return {
        "service": "Twiggy Genie",
        "tagline": "Intelligence behind every order.",
        "docs": "/docs",
        "api": "/api/health",
        "mcp": "/mcp",
    }


# Remote MCP server (Streamable HTTP + Bearer auth) — mounted at /mcp.
app.mount("/mcp", mcp_server.streamable_http_app())


@app.api_route("/mcp", methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS", "HEAD"])
async def mcp_trailing_slash_redirect():
    # The MCP inner route lives at "/" under the mount, i.e. "/mcp/".
    # Redirect the exact "/mcp" path (registered before the "/" static mount
    # below so it wins routing) instead of letting the mount 307 ambiguously.
    return RedirectResponse(url="/mcp/", status_code=307)

# Serve the built frontend from the same process when present (single-service
# deploys). In split deploys the frontend is hosted on Vercel separately.
# Mounted LAST (after /api and /mcp): real files are served directly, unknown
# GET page paths fall back to index.html (SPA deep links), other 404s stay 404.
_frontend_dist = Path(__file__).resolve().parents[2] / "frontend" / "dist"


class _SPAStaticFiles(StaticFiles):
    async def get_response(self, path: str, scope):  # type: ignore[override]
        try:
            return await super().get_response(path, scope)
        except StarletteHTTPException as exc:
            if exc.status_code == 404 and scope.get("method") == "GET" and not path.startswith(("api", "mcp")):
                return FileResponse(_frontend_dist / "index.html")
            raise


if _frontend_dist.exists():
    app.mount("/", _SPAStaticFiles(directory=str(_frontend_dist), html=True), name="frontend")
