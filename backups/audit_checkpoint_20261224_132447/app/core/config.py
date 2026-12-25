"""Application settings — all secrets come from environment variables."""
from __future__ import annotations

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    app_name: str = "Twiggy Genie"
    debug: bool = False

    # Production (Neon/Supabase/Render): set DATABASE_URL to Postgres, e.g.
    # postgresql+psycopg://user:pass@host/db . Local dev/tests may use SQLite.
    database_url: str = "sqlite:///./twiggy.db"

    jwt_secret: str = "dev-only-change-me-in-production"
    jwt_algorithm: str = "HS256"
    jwt_expire_minutes: int = 60 * 24 * 7  # 7 days

    # LLM (optional). If neither key is set, the deterministic agent is used
    # and all safety guarantees still hold (they live in backend code).
    gemini_api_key: str = ""
    gemini_model: str = "gemini-2.0-flash"
    openai_api_key: str = ""
    openai_model: str = "gpt-4o-mini"

    # Order lifecycle simulator: seconds per status step (demo-friendly).
    sim_step_seconds: int = 15
    # Confirmation IDs expire after this many seconds.
    confirmation_ttl_seconds: int = 600
    # Orders above this total need an additional explicit confirmation.
    high_value_threshold: float = 2000.0
    # Base URL advertised to MCP clients as the resource server.
    mcp_resource_url: str = "http://127.0.0.1:8000"
    # How the Genie agent reaches its tools: "memory" (in-process MCP client
    # session against the same FastMCP server) or "http" (Streamable HTTP to
    # agent_mcp_url / mcp_resource_url + /mcp, with the user's bearer token).
    # Both execute the identical MCP tool definitions and validation.
    agent_mcp_transport: str = "memory"
    agent_mcp_url: str = ""
    # CORS origins for the deployed frontend (comma-separated, "*" for local).
    cors_origins: str = "*"


settings = Settings()
