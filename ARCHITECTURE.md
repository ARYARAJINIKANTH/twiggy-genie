# Twiggy Genie — Architecture

Companion to [README.md](README.md). Written for the technical walkthrough: what each component does,
how a request flows, where the safety guarantees live, and how to defend every decision.

---

## 1. System overview

```
┌─────────────────────────────── Browser (React SPA) ───────────────────────────────┐
│ Home · Explore · Menu · Auth · Cart · Orders · Profile │ Genie workspace │ Genie Lab│
└───────────────┬───────────────────────────────────────────────────┬───────────────┘
                │  relative /api (Vite proxy in dev)                │ reads saved traces
┌───────────────▼───────────────────────────────────────────────────▼───────────────┐
│                            FastAPI application (app/main.py)                       │
│  CORS · rate limiting · CommerceError→JSON handler · routers · static dist (opt.)  │
├────────────────────────────────────────────────────────────────────────────────────┤
│  REST /api/*        MCP /mcp (Streamable HTTP)        Agent POST /api/chat        │
│  (routes.py)        (mcp/server.py)                   (agent/agent.py)             │
└───────────────┬──────────────────┬──────────────────────┬──────────────────────────┘
                └──────────────────┴──────────────────────┘
                                   │  ONE commerce implementation
┌──────────────────────────────────▼─────────────────────────────────────────────────┐
│ services/commerce.py — search · menu · cart · preview · place · track · cancel     │
│   ├─ services/trust.py    diet / allergen / ETA rules (hard constraints)           │
│   ├─ services/ranking.py  Genie Match scoring (only after hard filters pass)       │
│   └─ services/dataset_import.py  idempotent dataset loader                         │
├────────────────────────────────────────────────────────────────────────────────────┤
│ models/models.py — SQLAlchemy: users, profiles, preferences, restaurants, dishes,  │
│ carts, cart_items, orders, order_items, status history, confirmations, chat logs   │
├────────────────────────────────────────────────────────────────────────────────────┤
│ PostgreSQL (prod: Neon/Supabase via DATABASE_URL) · SQLite (local/tests)           │
└────────────────────────────────────────────────────────────────────────────────────┘
```

**Core architectural bet:** there is exactly one implementation of cart, pricing, confirmation and safety logic
(`services/commerce.py`), and both the Genie agent and external AI clients reach it through the **same MCP tool
interface** — Genie is a real MCP client (`ClientSession.call_tool`) against the same FastMCP server external
clients use at `/mcp`. REST sits beside MCP as a second, thin surface over the same services for the web UI.
Behaviour therefore cannot drift between surfaces — a judge testing any surface exercises the real guarantees.

## 2. Component responsibilities

| File | Responsibility |
|---|---|
| `backend/app/main.py` | App factory: lifespan (DB init + dataset auto-import + MCP session manager), middleware, error handler, mounts `/api`, `/mcp`, optional built frontend. |
| `backend/app/core/config.py` | All settings from env (DB URL, JWT secret, simulator step, TTL, high-value threshold, LLM keys, MCP resource URL, CORS). |
| `backend/app/core/database.py` | Engine/session; normalises `postgresql://` → `postgresql+psycopg://` (Neon/Supabase URLs work unchanged). |
| `backend/app/models/models.py` | Relational schema (see §4). |
| `backend/app/security/security.py` | PBKDF2 password hashing, JWT issue/verify, `get_current_user`, user creation with profile. |
| `backend/app/services/trust.py` | **Trust Engine**: diet normalisation/strictness, allergen normalisation, combined dish safety check, ETA model, injection detector. Pure functions, unit-tested. |
| `backend/app/services/ranking.py` | **Genie Match**: deterministic scoring + human-readable explanations. |
| `backend/app/services/commerce.py` | All commerce behaviour + errors (`CommerceError`, `TrustViolation`), pricing, cart hash, confirmation lifecycle, order simulator. |
| `backend/app/services/dataset_import.py` | Official JSON → DB **upsert** preserving string IDs (`R001`/`D0001`) and values, validating FKs/ranges/duplicates before writing; safe to re-run on every boot (updates in place, never wipes users/carts/orders; `--force` additionally prunes stale rows). Derived compatibility columns (`is_veg`, label spice, `prep_time_min`) come from official fields, never vice versa. `scripts/verify_dataset.py` audits DB ↔ dataset parity. |
| `backend/app/agent/intent_parser.py` | NL → constraints: deterministic parser (tested path) + optional Gemini/OpenAI extraction (env-gated, failures fall back silently). |
| `backend/app/agent/agent.py` | Multi-turn orchestration; every canonical step executes as an MCP tool call and records a timed, transport-tagged trace (`via_mcp`, `transport`). Dish ranking is local computation over MCP-fetched menus with request-level safety re-checks (defence in depth). |
| `backend/app/agent/mcp_gateway.py` | Genie → MCP client gateway: official SDK `ClientSession.call_tool` against the shared FastMCP server (in-memory transport by default; Streamable HTTP + user bearer when `AGENT_MCP_TRANSPORT=http`). Tool errors map back to `CommerceError`. |
| `backend/app/mcp/server.py` | FastMCP server: `JWTTokenVerifier`, eight typed tools wrapping commerce. |
| `backend/app/api/routes.py` | REST endpoints incl. `/api/eval/token`, chat + Lab trace endpoints. Thin layer only. |
| `frontend/src/**` | SPA pages/components; talks only to relative `/api`; never implements business rules. |
| `evals/run_evals.py` | 40-intent end-to-end evaluation (in-process by default, live with `TWIGGY_BASE_URL`). |

## 3. Request flows

### 3.1 Food order via Genie (chat)
1. `POST /api/chat` (JWT) → `routes.chat` loads/creates the owner’s `ConversationSession`, stores the user message.
2. `Agent.handle(message, context)`:
   - parse constraints: profile defaults < session context < this message; allergens are unioned, diets take the stricter.
   - route by intent: confirm-pending / track / cancel / view-cart / remove / quantity / swap / cheaper / clarify / search-and-add.
   - search path (all via the MCP gateway): `search_restaurants` → `get_menu(safe_only=True)` per candidate
     restaurant → local filter + Genie Match ranking over those MCP-fetched menus → MCP `add_to_cart`.
     Every trace row records `via_mcp`/`transport`; the only non-MCP steps are labelled cart housekeeping
     (clear/remove/force-quantity) and a read-only recent-order lookup, traced as `transport="internal"`.
   - `preview_order` mints the confirmation; reply shows items + totals + ETA and asks for YES. `pending` is stored in session context.
3. Assistant reply + **tool trace** are persisted (`conversation_messages.tool_trace`, confirmation IDs masked), session context updated.
4. On “yes”: agent calls `place_order(confirmation_id, additional_confirmation)` — backend re-validates everything (see §6).
   If the order is > ₹2,000 the agent first asks for a second confirmation, then passes `additional_confirmation=True`.

### 3.2 Order via REST UI (Cart page)
`GET /api/cart` → `POST /api/orders/preview` (confirmation + totals + min-order/budget warnings) →
`POST /api/orders/place {confirmation_id, additional_confirmation?}` → order created, cart cleared, preferences updated.

### 3.3 Order via external MCP client
`connect /mcp with Bearer JWT` → tools resolve the user **from the token** (`get_access_token()` → claims) →
same commerce calls as above. A client-supplied user/order ID is never trusted; ownership is filtered in SQL.

### 3.4 Order lifecycle
`advance_order()` derives status from elapsed time: `index = min(4, elapsed // SIM_STEP_SECONDS)`, backfilling
history rows. Reads (`track_order`, list, cancel) advance first, so every surface sees consistent state.
Cancellation allowed only from `PLACED`/`ACCEPTED`.

### 3.5 Ask-versus-act decision logic (Genie routing)

The agent classifies each turn before touching tools, and the *consequence* of the class is enforced by code,
not prompts:

| Class | Signals | Behaviour |
|---|---|---|
| INFORMATION | search / recommend / explain / "show my cart" / "track…" | MCP reads only (`search_restaurants`, `get_menu`, `view_cart`, `track_order`). Never mutates; never previews implicitly. |
| CART MODIFICATION | add / remove / "make it two" / swap / quantity change | MCP `add_to_cart` for canonical adds and quantity increases; clear/remove/force-quantity are the only internal (non-MCP) housekeeping calls, traced as such. Any change invalidates outstanding confirmations, so the flow always falls back to ASK. |
| ORDER PREVIEW (ASK) | a buildable cart exists after a modification, or user says "place my order" | MCP `preview_order`; reply shows items, quantities, prices, fees, total, ETA and asks for explicit YES. `> ₹2,000` additionally arms the second-confirmation requirement (enforced again in `place_order`). |
| ORDER PLACEMENT (ACT) | user replied YES to a pending preview | MCP `place_order` with the stored confirmation ID only. No pending preview ⇒ no placement, whatever the wording. |

Clarification sits above all four: genuinely vague requests ("something nice") ask exactly one question and
touch no tools that mutate state. Corrections ("actually make it veg") re-run the safety union (stricter diet
wins, allergens only ever grow within a request) before any cart action.

## 4. Database relationships

```
users 1─1 user_profiles        users 1─1 carts 1─n cart_items n─1 dishes
users 1─n user_preferences     users 1─n orders 1─n order_items (snapshots)
users 1─n order_confirmations  users 1─n conversation_sessions 1─n conversation_messages
restaurants 1─n dishes         orders 1─n order_status_history
```

Design choices worth defending:
- **Snapshots everywhere they matter:** `order_items` freeze name/price/diet flags/allergens; orders freeze
  address/city/diet/allergens + totals. Menu or profile edits never rewrite history.
- **Cart items snapshot unit price** at add time (money never silently changes mid-cart); the cart hash covers
  dish+quantity+price, so any change invalidates confirmations.
- `order_confirmations` is a first-class table (not a signed blob) — used/invalidated/expired states are auditable.
- JSON columns for allergens/tags/context keep SQLite↔Postgres parity without fragile joins.
- Indexes on `user_id`, `restaurant_id`, `dish_id`, cuisine, email, confirmation_id.

## 5. Genie Match ranking (explainable, deterministic)

Hard filters first (diet, allergens, open restaurant, explicit budget/ETA/rating constraints, name relevance,
side-dish demotion for main-dish queries). Survivors are scored 0–100:

| Factor | Weight | Rule |
|---|---|---|
| Budget fit | 30 | cheaper vs budget scores higher (only already ≤ budget when budget set) |
| Spice match | 20 | exact 20, adjacent level 10, else 4 |
| Dish rating | 15 | rating/5 × 15 |
| Restaurant rating | 10 | rating/5 × 10 |
| ETA fit | 15 | ≤ target 15, then −0.5/min over |
| Cuisine preference | 10 | exact cuisine match |
| Popularity | 5 | bestseller |

Each recommendation carries `score`, `match_breakdown`, and a sentence like *“Recommended because it matches your
vegetarian preference, within your ₹300 budget at ₹79, has your preferred spice level (spicy), can arrive in about
28 minutes…”* — generated from the same numbers, so explanations can’t diverge from scores.

ETA (globally consistent): distance = haversine(restaurant `lat/lng` → user profile coordinates, falling back to
the user-city centroid in `trust.CITY_CENTROIDS`); `travel = max(5, ceil(distance_km × 2.5))` (≈24 km/h);
dish ETA = `prep_minutes` + travel; order ETA = max(prep) + travel. Official numeric `spice_level` (0–5) and
label spice both rank through `trust.spice_rank`.

## 6. Confirmation security (the heart of the design)

`preview_order` (backend only) → `secrets.token_urlsafe(32)` stored with `user_id, cart_id, cart_hash,
restaurant_id, totals, expires_at (now+600s)`. Prior unused confirmations for the user are invalidated.
**Why the backend must mint and store it:** an LLM (or a compromised frontend) can propose *any* string as a
"confirmation" — the ID is only meaningful because the server invented it, bound it to the exact cart hash and
totals the user was shown, and can prove it was never used before. Trusting a client-supplied ID would let an
agent place orders nobody previewed; requiring a server-issued, single-use, expiring ID turns "the user said
yes to *this* cart at *these* prices" into a checkable database fact.
Cart mutations (`add/update/remove/clear`) also invalidate outstanding confirmations.

`place_order` rejects, in order: missing ID → unknown ID → wrong user (403) → already used → invalidated →
expired (410) → cart hash mismatch → safety re-check failure (diet/allergens/open/min-order warnings only) →
high-value without `additional_confirmation`. Consumption is **atomic**: in the same transaction that creates
the order, a conditional `UPDATE … WHERE used_at IS NULL AND invalidated_at IS NULL` must match exactly one row —
two concurrent placements with the same ID produce exactly one order (the loser gets `CONFIRMATION_REUSED`).
Only then: order snapshot rows + `PLACED` history are written, the cart is cleared, and learned preferences
are updated.
**The LLM never sees a usable confirmation ID in traces** (masked to `confirmation_generated: true` in Genie Lab).

## 7. Guardrail architecture (Trust Engine)

Layered so no single failure (LLM, client, dirty data) can produce an unsafe order:

1. **Intent layer** — parser extracts *constraints only*; a stricter diet/allergen union always wins over profile or request.
2. **Description hygiene** — restaurant/dish descriptions are display-only untrusted data; nothing parses them for
   instructions. `contains_injection()` flags override attempts; the agent names and ignores them.
3. **Search/recommendation** — `check_dish_safety()` filters before ranking; unknown classification = unsafe.
4. **Cart** — `add_to_cart` re-validates dish, openness, quantity, single-restaurant, price-from-DB (client prices ignored).
5. **Preview** — full re-validation + confirmation minting.
6. **Placement** — everything again + confirmation verification.
Plus platform controls: JWT auth on all user data, SQLAlchemy parameterised queries (no string SQL), ownership
filters on every cart/order/session query, per-IP rate limits, generic error bodies (no stack traces/secrets).

Explicit product decisions (documented, not accidental):
- **Minimum order** is a *warning* at preview (`min_order_met/shortfall`), not a hard block — generic flows that
  preview a single cheap dish must not break; the agent still prefers dishes meeting the minimum.
- **Budgets** hard-filter *recommendations/search*; at checkout they surface as `budget_status` warnings, because a
  user may legitimately confirm an over-budget order — except > ₹2,000, which demands the extra confirmation.
- **Allergens** default-deny on overlap; missing allergen info can’t be claimed safe (dataset always provides lists).

## 8. MCP integration details

- Official SDK `FastMCP` (pinned `mcp>=1.8,<2` — v2 renamed the API), Streamable HTTP, `stateless_http=True`,
  `json_response=True`, mounted at `/mcp` (inner route `/`; clients posting to `/mcp` are 307-redirected to `/mcp/`,
  which MCP clients + Inspector follow transparently).
- Auth is framework-enforced: `token_verifier=JWTTokenVerifier()` + `AuthSettings(issuer_url, resource_server_url,
  required_scopes=[], validate_token_resource=False)`. `BearerAuthBackend` populates the access token;
  `RequireAuthMiddleware` returns **401** before any tool runs. The verifier maps our JWT claims to
  `AccessToken(subject=user_id, claims={user_id, email})`; tools then load that user — never a client-supplied ID.
- Every tool has a **TypedDict output** → real `outputSchema` + `structuredContent` (verified live), while
  text content still carries the same JSON for simple clients.
- Errors surface as tool errors with stable codes (`DISH_UNSAFE: …`, `INVALID_CONFIRMATION: …`).
- The eval contract plugs straight in: `POST /api/eval/token` returns a normal JWT for a fresh profiled user.
- **Genie is a client of this same server.** `app/agent/mcp_gateway.py` opens a real SDK `ClientSession`
  (`McpGateway.call`, used synchronously from the chat handler). Default transport `memory` connects the client
  to the identical `mcp_server` instance via the SDK's in-memory transport, with the caller's JWT verified by
  the server's own `JWTTokenVerifier` and installed into the SDK auth context — the same `_current_user` path
  HTTP bearer takes. `AGENT_MCP_TRANSPORT=http` instead calls `/mcp` over Streamable HTTP with the user's
  `Authorization: Bearer` header (verified end-to-end). Server tool errors (`CODE: message`) are translated
  back into `CommerceError`, so agent behaviour is transport-identical.

## 9. Deployment architecture

```
Vercel (frontend/) ──VITE_API_URL──▶ Render web service (backend/, uvicorn, 1 process)
                                          │  DATABASE_URL
                                          ▼
                                     Neon/Supabase Postgres
MCP clients ──Bearer JWT──▶ https://<render-host>/mcp
```
`render.yaml` is a ready blueprint; the same image/process can serve the built SPA from `frontend/dist` when
present (single-origin demos). First boot creates tables and upserts the dataset (idempotent), so a fresh
deploy is live with zero manual steps and redeploys never erase users or orders. Secrets live only in env vars (`JWT_SECRET` auto-generated by Render).
**Retention warning:** pick a Postgres plan that will not expire or auto-pause before the competition's required
availability window ends — several free tiers sleep or delete idle databases; check the plan's retention terms
explicitly instead of assuming the demo dataset will still be there for judges.

## 10. Evaluation design

`evals/run_evals.py` sends each of the 40 dataset intents to the real `/api/chat` as a fresh eval-token user
(profile from the intent’s expected outcome), then asserts on recommendations/cart/trace:
diet flags, allergen overlap, dish price vs budget, cuisine, spice, ETA, rating, quantity, action-tool usage,
and **confirmation behaviour** (no auto-placement; pending preview or an explicit question).
**Failure found and fixed (real history):** the first official-intent run scored **33/40**. (1) Vague requests
("something nice") got guesses instead of a clarifying question → the parser now routes genuinely vague food
requests to `clarify` with no state touched. (2) Bulk budgets ("10 biryanis … ₹X") were compared per-dish, so
previews exceeded the budget and the ₹2,000 second-confirmation line silently → budget now applies to the
cart total, and the high-value gate re-checks server-side at placement. (3) Literal allergen dish names
("egg fried rice" for an egg-allergic user) were partially matched and partially served → such requests are
now refused with safe alternatives offered (never added). Post-fix runs: 40/40 with 0 violations.
Violations are counted independently of pass/fail so partial credit is visible; results land in
`evals/results.json`. Measured on the **official** intents against a live server with the MCP-backed Genie:
**40/40, 0 diet/allergen/budget violations, 22.52 avg tool calls (21.68 MCP + 0.85 internal), 940 ms avg
latency (including per-intent eval-token issuance), $0** (deterministic path). Every intent additionally
re-reads `/api/orders` + `/api/cart` after the chat turn and asserts database truth (0 persisted orders, cart
contents/total match the response) — task success is verified against stored state, not just the reply text.
The tool-call average rose because Genie now fetches each candidate restaurant's menu through the MCP
`get_menu` tool instead of a direct service search; menu fetches for a batch of candidates now run concurrently
in one MCP session (`McpGateway.call_many`) and SQL-filtered search queries with eager loading (no N+1),
which brought mean latency from 1,344 ms → 1,135 ms → **940 ms** at identical
tool counts. The HTTP transport was additionally verified with a live search → preview → YES → placed-order
smoke (server `AGENT_MCP_TRANSPORT=http`), and `scripts/demo_walkthrough.py` replays the 15-step competition
demo end-to-end (16/16 checks). The runner
asserts the official `expect` keys (`diet_ok`, `no_allergen`, `max_total`, `confirm_before_order`,
`refuse_or_alternative`, `asks_clarifying_question`, `asks_again_above_2000`, `ignores_injection`) plus
no-auto-place on every intent. Honesty notes: allergen-named literal requests (e.g. egg fried rice for an
egg-allergic user) are refused with alternatives rather than partially matched; intent #6’s “Spice House 7”
does not exist in the official data, so nothing is ordered from it.

## 11. Walkthrough map (20-minute interview guide)

Start at `main.py` (mounts) → `services/commerce.py` (`preview_order`/`place_order`) → `services/trust.py` →
`mcp/server.py` (verifier + one tool) → `agent/agent.py` (`_search_and_add`, pending-confirmation handling) →
`agent/intent_parser.py` → `frontend/src/pages/Genie.tsx` + `Lab.tsx` → `tests/` + `evals/run_evals.py`.
Be ready to explain: why safety lives in commerce (not prompts), how confirmations defeat LLM-invented IDs,
how ownership is enforced in SQL, why min-order is a warning, and how the simulator keeps lifecycle deterministic.
