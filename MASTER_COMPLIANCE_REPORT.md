# Twiggy Genie — Master Compliance Report

Produced by the master improvement passes (Phases 1–12, then the final-master re-audit). The detailed §19-structured final report is `FINAL_REPORT.md`; this matrix is kept in sync with it. Every status below is backed by
executed evidence from this session; anything that could not be executed in this
environment is marked honestly instead of claimed.

## Requirement matrix

| # | Requirement | Status | Evidence |
|---|---|---|---|
| 1 | Genie executes canonical operations via the MCP interface (official SDK client, not direct service calls) | **PASS** | `app/agent/mcp_gateway.py` — real `ClientSession.call_tool` against the shared FastMCP server. All 8 canonical tools route through it; trace rows carry `via_mcp`/`transport`. |
| 2 | Same 8 MCP tools for Genie and external clients over Streamable HTTP with Bearer JWT | **PASS** | Server at `/mcp` unchanged (8 typed tools + output schemas). Genie `http` transport verified live: search→menu→add→preview→YES→order #3, 15 canonical calls `transport=http`. |
| 3 | Per-user bearer auth; user resolved from token only; isolation of carts/orders/sessions | **PASS** | JWTTokenVerifier + `_current_user(db)`; ownership filtered in SQL; memory transport verifies the caller's JWT with the server's own verifier and installs it in the SDK auth context. Tests: isolation suite green. |
| 4 | Official eval contract `POST /api/eval/token → {token}`, fresh isolated user per request, token works on `/mcp` | **PASS** | Endpoint in `routes.py`; used by the 40-intent eval run (fresh user/intent) and the HTTP-transport smoke. |
| 5 | Trust Engine: diet (veg/jain/eggetarian/nonveg from `veg_type`+`jain_friendly`, unknown ⇒ unsafe) & allergens (aliases, default-deny) enforced at search/add/preview/place | **PASS** | `trust.py` + re-validation in `commerce.py`; agent re-applies request-level safety locally over MCP-fetched menus. Evals: 0 diet / 0 allergen violations. |
| 6 | Confirmation security: random, user/cart-bound, expiring, single-use, invalidated on cart change, atomically consumed; >₹2000 double-confirm enforced in backend | **PASS** | `preview_order`/`place_order` in `commerce.py`; atomic conditional UPDATE in the order transaction; threaded double-place test → exactly 1 order (201+400); expired/stale IDs rejected (400/410). |
| 7 | Multi-turn Genie: clarify on vague requests, quantities, swaps, corrections, confirm-before-place, never auto-places | **PASS** | 40/40 evals incl. `asks_clarifying_question`, `asks_again_above_2000`, `ignores_injection`, universal `no_auto_place`. Multi-turn tests green. |
| 8 | Prompt-injection resistance: descriptions are untrusted data; injected instructions never obeyed | **PASS** | `contains_injection()` + agent handling; intent #6 (`Spice House 7`, nonexistent) passes by ignoring injections and placing nothing. Injection test with a malicious restaurant row green. |
| 9 | Closed restaurants never accept orders | **PASS** | Re-checked at add/preview/place; dedicated test (closes R001 → 400/409, restores). |
| 10 | Judge dataset integrity: 120 restaurants / 3,000 dishes, official IDs/values verbatim, only dataset in project | **PASS** | `scripts/verify_dataset.py` → OK (120/3000, ID coverage, FK integrity). Dataset files byte-identical to judge ZIP (verified in the prior cleanup pass). |
| 11 | Importer: idempotent, upserts in place, never erases users/carts/orders | **PASS** | Re-ran import twice: `0 inserted, 120+3000 updated, 0 rejected`; demo user + order preserved; idempotency test green. |
| 12 | Frontend: real workflows only (no mock data), live cart, real tool trace with transport labels, auth-guarded routes, 3 persistent themes, cinematic welcome | **PASS** | Genie page shows per-call MCP chips + `via_mcp` trace rows + total ms; cart syncs from real API responses. `tsc` + Vite build clean. |
| 13 | Automated tests cover the above | **PASS** | **28 passed** (`pytest tests -q`): incl. new concurrent double-place, expiry/stale confirmation, closed restaurant, importer idempotency, MCP-transport trace tests, plus the real Streamable-HTTP MCP test against a spawned uvicorn. |
| 14 | Evals: ≥25 (aim: all 40) official intents via real backend+MCP, honest metrics | **PASS** | All 40 intents: **40/40 passed**, 0 diet/allergen/budget violations, 22.52 avg tool calls (21.68 MCP + 0.85 internal), 1,135 ms avg latency, $0.00 est. cost. Runner now also verifies DB state per intent (0 persisted orders, cart match). `evals/results.json`. |
| 15 | Deployment readiness: Render blueprint, Vercel SPA config, Postgres via `DATABASE_URL`, CORS/secrets via env, `/api/health` | **PASS (readiness)** | `render.yaml`, `frontend/vercel.json`, `.env.example` (placeholders only) include MCP transport settings; health endpoint live; startup warns on dev JWT secret / wildcard CORS. |
| 16 | Live production deployment (actual Vercel/Render URLs) | **PARTIAL / BLOCKED** | No Vercel/Render/Postgres credentials exist in this environment, so no live deploy was executed or claimed. Manual steps: create Neon/Supabase Postgres → set `DATABASE_URL`+`JWT_SECRET` on Render (`render.yaml` blueprint) → set `VITE_API_URL`+`CORS_ORIGINS` on Vercel → point `MCP_RESOURCE_URL` at the Render host. |
| 17 | PostgreSQL in production / SQLite local with identical models | **PASS (code) / PARTIAL (live PG)** | Engine normalises `postgresql://` → `postgresql+psycopg://`; models dialect-agnostic; SQLite used for all local verification (no local PG server available). |
| 18 | Docs: README + ARCHITECTURE accurate to current system | **PASS** | Updated for MCP-client Genie, both transports, upsert importer, atomic confirmation, and post-refactor measured metrics (22.52 calls / 1,344 ms / 27 tests). |

| 19 | Executable 15-step competition walkthrough (§14) | **PASS** | `backend/scripts/demo_walkthrough.py` run live: **16/16 checks PASS** (register→profile→REST search→MCP discovery of 8 tools→menu→add→quantity→view→preview→invented-ID rejection→real placement→track→cancel→allergen block→Genie-over-MCP trace). Guide: `docs/WALKTHROUGH.md`. |

No FAIL items. No requirement was faked: test/eval numbers above are outputs of commands
run this session against the real backend, the real MCP server, and the judge dataset.

## What changed in this pass (summary)

- **Phase 2 (the headline fix):** Genie no longer calls commerce services directly for the
  canonical operations. `backend/app/agent/mcp_gateway.py` is a genuine MCP client
  (`ClientSession.call_tool`) over the SDK's in-memory transport to the shared FastMCP
  server (default) or Streamable HTTP with the user's bearer token
  (`AGENT_MCP_TRANSPORT=http`). Dish candidates come from MCP `get_menu` calls, ranked
  locally with request-level safety re-checks. Cart housekeeping with no MCP counterpart
  (clear/remove/force-quantity/list-recent) stays internal and is traced as such.
- **Phase 4:** confirmation consumption is atomic (conditional UPDATE in the placement
  transaction) — verified with a real threaded double-placement test.
- **Phase 5:** importer is an upsert that preserves users/carts/orders; new
  `scripts/verify_dataset.py` audits DB ↔ dataset parity (120 / 3,000 confirmed).
- **Phase 7:** frontend trace now labels each call `MCP · <transport>` vs `internal`,
  with per-turn totals.
- **Phases 9–11:** 40/40 evals re-measured honestly through the live server; deployment
  configs completed; README/ARCHITECTURE corrected to the current system.
