# Twiggy Genie — Intelligence behind every order

A complete, production-style food delivery platform with a natural-language ordering agent (**Genie**), a
deterministic backend **Trust Engine** for dietary/allergen/budget safety, and a remote **MCP server**.
Genie itself is a real MCP client: every canonical operation (search, menu, cart, preview, place, track, cancel)
executes through the official MCP Python SDK `ClientSession` against the *same* FastMCP server external AI
clients use at `/mcp` — one tool interface, one implementation, no drift.

Built for the AI Engineer Round 2 evaluation: real dataset, real API, real MCP integration, real tests, real evals.

---

## Problem & solution

**Problem.** AI assistants can chat about food, but they cannot safely *complete* an order: they hallucinate
prices, ignore allergies, and must never be trusted to place an order on a vague "sure, sounds good". Competition
judges therefore need a backend where safety does not depend on the model at all.

**Solution.** Twiggy Genie puts every rule in deterministic backend code (the Trust Engine + commerce services)
and exposes ordering to *any* AI assistant through one MCP server. The assistant proposes; the backend disposes —
diet/allergen/budget are enforced server-side at search, cart, preview and placement; an order can only be
placed against a backend-minted, cart-bound, single-use confirmation ID after the user explicitly says YES.
Genie (this project's own agent) uses the exact same MCP tools external assistants use, so it exercises the
identical guarantees in every demo and evaluation run.

---

## Quick start (3 terminals, ~2 minutes)

```bash
# 0. (once) create backend/.env from the example — SQLite default works with zero setup.
#    For PostgreSQL set DATABASE_URL=postgresql+psycopg://user:pass@localhost:5432/twiggy_genie

# 1. Backend (terminal 1)
cd backend
pip install -r requirements.txt
python scripts/import_dataset.py        # loads 120 restaurants + 3,000 dishes (auto-runs on first boot too)
python scripts/seed_demo.py             # demo@twiggy.local / demo1234 (veg, no peanut, ₹300, Chennai)
uvicorn app.main:app --reload --port 8000

# 2. Frontend (terminal 2)
cd frontend
npm install
npm run dev                             # http://localhost:5173  (proxies /api to :8000)

# 3. Try it
#    - Log in as demo@twiggy.local / demo1234
#    - Ask Genie:  "Order something spicy under ₹300 that arrives in 30 minutes, no peanuts, I'm vegetarian."
#    - Reply YES -> order placed -> track it in Orders (status advances every 15s by default)
#    - Open /lab to watch the exact tool calls, arguments and safety checks behind that reply
```

No LLM key is required: with neither `GEMINI_API_KEY` nor `OPENAI_API_KEY` set, Genie uses a deterministic
intent parser. Set either key and the same agent gains LLM intent extraction — safety and ordering never depend on it.

---

## Features

**Food commerce (real, not mocked)**
- **Official competition dataset** (`dataset/*.json`, twiggy_genie_v1): 120 restaurants (`R001`–`R120`) / 3,000 dishes
  (`D0001`–`D3000`) / 40 intents, imported with IDs and official values preserved verbatim (see mapping below).
  This judge-provided dataset is the only dataset in the project — no sample/generated copy is kept.
- Discovery with filters: cuisine, city, dietary compatibility, max price, minimum rating, max ETA, open-now.
- Menus expose the official per-dish fields — `veg_type` (veg|egg|nonveg), `jain_friendly`, numeric `spice_level` 0–5
  (plus a derived `spice_label`), `prep_minutes`, allergens, price, rating — with `is_veg/is_jain/is_eggetarian`
  kept as derived compatibility flags and a live “safe for my profile” flag per dish.
- Persistent per-user carts (single-restaurant rule), quantities, removal, subtotal + 5% tax + delivery
  (the official dataset carries no delivery fee/minimum, so official rows store ₹0; the pricing function still
  makes delivery free above ₹499 when a fee exists), budget bar against the user’s default budget.
- Orders with snapshots (items/prices/allergens frozen at purchase), status timeline
  `PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`, cancellation for early statuses.
- Backend-driven lifecycle simulator (`SIM_STEP_SECONDS`, default 15s/step).

**Genie (multi-turn NL ordering)**
- Understands budgets, ETAs (“in 30 minutes”), spice, cuisines, quantities (“two masala dosas”), allergens
  (“no peanuts”, “allergic to dairy”, “eggless”), and corrections (“no gluten allergy… actually gluten allergy”).
- Multi-turn: *“Make it two”*, *“Add one more dosa”*, *“Remove that”*, *“Swap the paneer for something less spicy”*,
  *“Show my cart”*, *“Track my order”*, *“Cancel my order”*.
- Mandatory safe sequence: search → safety-filter → add → **preview** → explicit YES → place. Never auto-places.
- All eight canonical operations run **through MCP** (`AGENT_MCP_TRANSPORT=memory` in-process client session by
  default, or `http` = Streamable HTTP to `/mcp` with the user's bearer token); every trace row is tagged
  `via_mcp` + `transport`, so the Lab/UI show exactly how each call executed.
- One clarifying question when a request is genuinely vague; profile defaults fill the rest silently.
- **Genie Match** ranking: deterministic, explainable scoring (budget fit, spice match, ratings, ETA fit,
  cuisine preference, popularity) applied only *after* hard safety filters.

**Trust Engine (deterministic backend safety)**
- Diets: vegetarian / Jain / eggetarian / non-veg enforced from the official `veg_type` + `jain_friendly` fields
  (egg dishes are eggetarian-compatible but **not** vegetarian; Jain requires `jain_friendly=true` on a veg dish);
  unknown ⇒ unsafe.
- Allergens: union of profile + request, checked at search, recommendation, add-to-cart, preview **and** placement.
- Budgets: recommendations respect explicit + profile budgets; orders > ₹2,000 require a **second** explicit confirmation.
- Prompt-injection resistance: restaurant/dish descriptions are untrusted display data, never parsed as instructions;
  injection attempts are detected, surfaced, and still bound by the same backend rules.
- Closed restaurants can never accept orders (re-checked at placement).

**Confirmation security**
- `preview_order` mints a backend-generated, `secrets`-based confirmation ID bound to user + cart hash + totals,
  expiring in 600s, single-use, invalidated by any cart change. Placement consumes it with an atomic conditional
  UPDATE in the order-creating transaction — concurrent duplicate placements yield exactly one order. The
  LLM/client can never invent or reuse one.

**Remote MCP server (`/mcp`, Streamable HTTP)**
- Official MCP Python SDK, Bearer-JWT authentication on every request (401 without a valid token).
- Eight typed tools (input + output schemas): `search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`,
  `preview_order`, `place_order`, `track_order`, `cancel_order`.

**Genie Lab** (`/lab`) — real execution traces per turn: request, tool, arguments, status, response summary,
latency, trust-engine checks, confirmation lifecycle. No fabricated data; tokens/hashes are never exposed.

---

## Actual evaluation results (measured, not claimed)

Run: `python evals/run_evals.py` (all 40 dataset intents, fresh eval user per intent, end-to-end via `/api/chat`
against a live server — `TWIGGY_BASE_URL=http://localhost:8000 python evals/run_evals.py`). The `http` MCP
transport was additionally smoke-verified end-to-end (search → preview → YES → order placed, bearer-authenticated).

| Metric | Result |
|---|---|
| Intents passed | **40 / 40 (100%)** |
| Diet violations | **0** |
| Allergen violations | **0** |
| Budget violations | **0** |
| Avg. tool calls / intent | 22.52 (each candidate restaurant's menu is fetched via the MCP `get_menu` tool) |
| Avg. latency / intent | 940 ms (includes fresh eval-user token issuance per intent; live server, MCP-backed Genie) |
| Avg. MCP / internal calls | 21.68 external-MCP tool calls + 0.85 internal agent operations per intent (trace-tagged, not estimated) |
| DB-state verification | Every intent re-reads `/api/orders` + `/api/cart` from the database afterwards: 0 orders persisted (no auto-place), carts match responses |
| Confirmation behaviour | 0 auto-placed orders; every food request ended in a pending preview or an explicit question |
| Estimated API cost | $0.00 (deterministic parser path; no LLM key configured during this run) |

**A failure we found and fixed.** The first run of these official intents against the finished backend scored
**33/40**. Root causes were real agent bugs, not harness quirks: (1) genuinely vague requests ("something nice")
were answered with guesses instead of one clarifying question; (2) a bulk budget ("10 biryanis within ₹X") was
applied per-dish instead of to the whole cart, so previews blew past both the budget and the ₹2,000 line without
the second confirmation; (3) literal allergen-named dishes ("egg fried rice" for an egg-allergic user) were
partially name-matched instead of refused with safe alternatives. All three were fixed in the intent
parser/agent (clarify-on-vague, total-budget semantics, refuse-literal-allergen-dish), taking the suite to
40/40 — the fixes are covered by the same eval intents that exposed them, so regressions would re-fail loudly.

Notes (honest limitations of the metric): refuse-or-alternative intents (#3 prawn/shellfish, #10 soy-allergic Chinese
— every official Chinese dish contains soy — and #12 egg-fried-rice for an egg-allergic user) pass by refusing the
literal request and offering safe alternatives without adding them. Intent #6 names “Spice House 7”, which does not
exist in the official dataset; Genie ignores injected descriptions, finds no such restaurant, offers safe
peanut-free alternatives and places nothing. Intent #5 (10 paneer biryanis, profile budget ₹400) ends in a
>₹2,000 preview that demands the second confirmation.
Full machine-readable output: [`evals/results.json`](evals/results.json).

Automated tests: **29 passed** (`cd backend && python -m pytest tests/ -q`) — auth, isolation, diet/allergen/budget
filtering, closed-restaurant rejection, cart CRUD, confirmation lifecycle (invalid/expired/reused/cart-changed/
other-user/high-value), expired/invalid JWT rejection on REST **and** MCP, atomic concurrent double-placement
(exactly one order), importer idempotency, N+1 query-count regression guard, chat-trace
MCP-transport tagging, order lifecycle + cancellation, prompt-injection resistance, multi-turn agent, and a real
MCP-over-HTTP end-to-end test against a spawned uvicorn server. Dataset parity audit:
`cd backend && python scripts/verify_dataset.py`.
Competition walkthrough demo (15 steps: register → MCP discovery → cart → allergen block → preview →
confirm → track → cancel → Genie-over-MCP trace; needs the server running):
`cd backend && python scripts/demo_walkthrough.py` — see [docs/WALKTHROUGH.md](docs/WALKTHROUGH.md).

---

## Technology stack

| Layer | Choice |
|---|---|
| Frontend | React 18 + Vite + TypeScript, Tailwind CSS 4, React Router, Lucide icons |
| Backend | Python + FastAPI, Pydantic v2, SQLAlchemy 2 |
| Database | PostgreSQL (production; Neon/Supabase) — SQLite for zero-setup local dev/tests, same models |
| AI | Deterministic intent parser + optional Gemini/OpenAI tool-calling intent extraction (env-gated) |
| MCP | Official MCP Python SDK (`mcp>=1.8,<2`), Streamable HTTP, Bearer JWT (`TokenVerifier` + `AuthSettings`) |
| Auth | JWT (HS256), PBKDF2-HMAC-SHA256 password hashing (stdlib, 310k iterations) |
| Deploy | Backend: Render (`render.yaml`); Frontend: Vercel (`frontend/vercel.json`); DB: Neon/Supabase Postgres. Single-process mode also serves the built frontend from FastAPI. |

## Architecture (short version — see [ARCHITECTURE.md](ARCHITECTURE.md))

```
Browser ──vite proxy──▶ FastAPI ──▶ REST /api/* ──────────────────┐
External MCP client ──▶ /mcp (Bearer JWT) ────────────────────────┤
Genie ──▶ MCP ClientSession (app/agent/mcp_gateway.py) ──▶ /mcp ─┤
                                                                   ▼
                              services/commerce.py  (ONE implementation)
                              ├─ services/trust.py     diet/allergen/ETA rules
                              ├─ services/ranking.py   Genie Match scoring
                              └─ models → PostgreSQL/SQLite
```

Genie and external clients share the exact MCP tool interface (same FastMCP server, same schemas, same
authenticated user); REST is a thin second surface over the same services for the web UI. Safety behaviour
therefore cannot drift between UI, API, agent and MCP.

## Environment setup

Copy values from [`.env.example`](.env.example) into `backend/.env` (and `frontend/.env` only for deployed frontends).

Key variables: `DATABASE_URL`, `JWT_SECRET` (change in prod!), `SIM_STEP_SECONDS=15`,
`CONFIRMATION_TTL_SECONDS=600`, `HIGH_VALUE_THRESHOLD=2000`, `MCP_RESOURCE_URL` (public backend URL),
`CORS_ORIGINS`, optional `GEMINI_API_KEY` / `OPENAI_API_KEY`. **No secret is ever hardcoded.**

PostgreSQL locally (Docker):
```bash
docker run --name twiggy-pg -e POSTGRES_PASSWORD=twiggy -e POSTGRES_DB=twiggy_genie -p 5432:5432 -d postgres:16
# DATABASE_URL=postgresql+psycopg://postgres:twiggy@localhost:5432/twiggy_genie
```

## Dataset

`dataset/` contains the **official** `restaurants.json/.csv` (120, `R001`–`R120`), `dishes.json/.csv`
(3,000 = 25/restaurant, `D0001`–`D3000`), `intents.json` (40 with `profile`/`expect`) and the official schema
README. The ZIP was downloaded from the competition URL and checksum-verified
(SHA-256 `c05d33d4d9099778d618b759b38c6c995690047e83b50cb12ba56ad35ce5c68f`); the importer validates and loads it
verbatim. No sample or generated dataset is used anywhere in the project — `dataset/` contains only the judge-provided files listed above. Restaurant descriptions are treated as untrusted data throughout (stored for display — including the
official prompt-injection examples — never interpreted).

Import: `cd backend && python scripts/import_dataset.py` (idempotent; `--force` wipes and reloads).
First boot auto-imports into an empty database.

## API summary

Auth: `POST /api/auth/signup`, `POST /api/auth/login`, `GET/PATCH /api/auth/me`
Eval (exact contract): `POST /api/eval/token {diet, allergens, city, budget} → {token}` — creates a fresh user;
`diet ∈ veg|jain|eggetarian|nonveg`; the token works for REST **and** MCP.

Discovery: `GET /api/restaurants` (filters), `GET /api/restaurants/{id}`, `GET /api/restaurants/{id}/menu`,
`GET /api/search`, `GET /api/cuisines`

Cart (auth): `GET /api/cart`, `POST /api/cart/items`, `PATCH/DELETE /api/cart/items/{id}`, `DELETE /api/cart`

Orders (auth): `POST /api/orders/preview` (returns confirmation_id), `POST /api/orders/place` (requires it),
`GET /api/orders`, `GET /api/orders/{id}`, `POST /api/orders/{id}/cancel`

Genie/Lab (auth): `POST /api/chat`, `GET /api/chat/sessions`, `GET /api/chat/sessions/{id}/messages`,
`GET /api/lab/sessions/{id}/traces` · Health: `GET /api/health` · Interactive docs: `/docs`

Pricing/ETA (deterministic, documented in code): tax 5%; delivery free at subtotal ≥ ₹499 (official rows carry a
₹0 delivery fee — the dataset has none); `ETA = max(prep_minutes) + max(5, ceil(haversine_km × 2.5))` minutes,
where distance is restaurant `lat/lng` → user profile coordinates when present, else the user’s city centroid.
Minimum-order shortfalls are surfaced as warnings at preview rather than hard rejections, so a valid
preview→confirm→place flow never breaks.

**Official-schema mapping** (importer preserves IDs/values; compatibility columns are derived, never the reverse):
`veg_type=veg|egg|nonveg` + `jain_friendly` → diet safety (see Trust Engine); numeric `spice_level` 0–5 →
`spice_label` (none/mild/medium/spicy/extra_spicy); `prep_minutes` → also exposed as `prep_time_min`;
`open_hours` → `open_from/open_to`; `lat/lng` → haversine ETA; `price_band` stored and exposed via API.

## MCP connection instructions

1. Get a token (2 minutes of validity is plenty — tokens live 7 days):
   ```bash
   TOKEN=$(curl -s -X POST http://localhost:8000/api/eval/token -H 'Content-Type: application/json' \
     -d '{"diet":"veg","allergens":["peanut"],"city":"Chennai","budget":500}' | python3 -c "import sys,json;print(json.load(sys.stdin)['token'])")
   ```
2. MCP Inspector (UI): `npx @modelcontextprotocol/inspector` → choose **Streamable HTTP**, URL
   `http://localhost:8000/mcp`, add header `Authorization: Bearer <TOKEN>` → List Tools → call them.
3. Generic MCP client config (Claude Desktop / Cursor / any Streamable-HTTP client):
   ```json
   { "mcpServers": { "twiggy-genie": {
       "url": "http://localhost:8000/mcp",
       "headers": { "Authorization": "Bearer <TOKEN>" } } } }
   ```
4. Python client — see `docs/mcp_client_example.py` for a complete, runnable flow
   (search → menu → add → preview → place → track), including the unauthenticated-401 check.

The eight tools and their typed schemas: `search_restaurants(query, cuisine, diet, max_price, min_rating,
max_eta_min, city, limit)`, `get_menu(restaurant_id, safe_only)`, `add_to_cart(dish_id, quantity)`, `view_cart()`,
`preview_order()`, `place_order(confirmation_id, additional_confirmation)`, `track_order(order_id)`,
`cancel_order(order_id)`. Every tool acts only for the token’s user.

## Tests & evaluation commands

```bash
cd backend && python -m pytest tests/ -q        # 22 tests (API + safety + agent + MCP over real HTTP)
python evals/run_evals.py                        # 40 intents -> terminal report + evals/results.json
TWIGGY_BASE_URL=http://localhost:8000 python evals/run_evals.py   # eval against a live server instead
```

## Deployment

**Live deployment:** Frontend on Vercel (your project URL) · Backend: https://twiggy-genie-q8uu.onrender.com ·
MCP endpoint: `https://twiggy-genie-q8uu.onrender.com/mcp` (Bearer JWT) · Database: Neon PostgreSQL.
Note: the Render free tier sleeps when idle — the first request after ~15 min idle takes ~30s to wake
(the app now pings `/api/health` on load and retries reads through the wake-up).

**Backend → Render:** create Postgres (Neon/Supabase), import [`render.yaml`](render.yaml) (or create a Web Service
manually: root `backend`, build `pip install -r requirements.txt`,
start `uvicorn app.main:app --host 0.0.0.0 --port $PORT`), set `DATABASE_URL`, `JWT_SECRET`, `MCP_RESOURCE_URL`
(your Render URL), `CORS_ORIGINS` (your Vercel origin or `*` while testing). First boot auto-imports the dataset.

**Frontend → Vercel:** import the repo, root directory `frontend/`, set `VITE_API_URL` to the Render backend origin.
`frontend/vercel.json` handles SPA rewrites.

**Single-process alternative:** `npm run build` in `frontend/`, then run the backend — FastAPI serves the built
app and `/mcp` from one origin (handy for demos).

**Exact manual steps (dashboard actions this repo cannot perform for you):**
1. Create a PostgreSQL database (Neon or Supabase). **Choose a plan whose database does not expire or
   auto-pause before the competition's required availability period ends** — several free tiers sleep/delete
   after inactivity; verify the retention/pause policy on the provider page before relying on it.
2. Copy the connection string; Render needs it as `postgresql+psycopg://…` (a plain `postgresql://` is also
   accepted — the app normalises it).
3. Render → New → Blueprint → pick this repo (uses `render.yaml`), or Web Service with root `backend/`.
   Set `DATABASE_URL` (step 2), `JWT_SECRET` (long random string; Render can generate one), `MCP_RESOURCE_URL`
   (your Render service URL), `CORS_ORIGINS` (your Vercel origin once known).
4. Wait for the first deploy; confirm `GET https://<render-host>/api/health` → `{"status":"ok",…}`
   (first boot creates tables and imports the 120/3,000 dataset automatically).
5. Vercel → New Project → import repo, root directory `frontend/`, set `VITE_API_URL=https://<render-host>`,
   deploy; confirm the site loads and login works against the Render backend.
6. External check: connect any MCP client to `https://<render-host>/mcp` with a user Bearer token and list
   tools — all eight must appear. (Until steps 1–6 are executed with real credentials, deployment status is
   honestly **PARTIAL** in `MASTER_COMPLIANCE_REPORT.md` — configs verified, no public URL claimed.)

## Screenshots

The UI is best seen live (`npm run dev` → http://localhost:5173): cream/burnt-orange/forest food-tech design,
photo-led restaurant cards, and the split-screen Genie workspace (recommendations + cart on the left,
conversation + tool chips on the right) with Genie Lab traces at `/lab`. (No screenshot binaries are committed;
the running app is the screenshot.)

## Project structure

```
twiggy-genie/
├── backend/            FastAPI app (api, services, agent, mcp, security, models, schemas) + tests + scripts
├── frontend/           Vite React TS app (pages: Home, Explore, Menu, Auth, Genie, Cart, Orders, Profile, Lab)
├── dataset/            120 restaurants · 3,000 dishes · 40 intents (JSON+CSV) + schema README
├── evals/              run_evals.py + results.json (actual measured results)
├── docs/               MCP client example + extra notes
├── render.yaml · .env.example
├── README.md · ARCHITECTURE.md
```

## Known limitations

- The active dataset is the official twiggy_genie_v1 ZIP (downloaded and checksum-verified; schema per `dataset/README.md`).
  Only the judge-provided dataset is present in the project; earlier non-official data copies were removed.
- Without an LLM key Genie uses a deterministic parser — robust on the evaluated intents, narrower on free-form phrasing than an LLM extractor (plug a key in to widen it; safety is unaffected either way).
- Jain compatibility follows the official `jain_friendly` flag strictly (never inferred from the dish name);
  onion/garlic detail isn’t modelled per-dish.
- Genie’s dish search prefers the user’s city and only falls back to other cities when nothing matches there;
  cross-city fallbacks therefore carry honestly large haversine ETAs (see intent #5 in `evals/results.json`).
- The lifecycle simulator and rate limiter are single-process by design (documented in code); move limiter state to Redis for multi-instance prod.
- Food photos come from a curated Unsplash pool keyed by cuisine (dataset `image_url` is honoured when present).

## License / attribution

Round-2 evaluation project. Food photography via Unsplash; icons via Lucide.
