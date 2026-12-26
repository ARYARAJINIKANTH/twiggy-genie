# Twiggy Genie — Final Upgrade Report

Deliverables per §16 of the Master Development Prompt. Statuses use
PASS / PARTIAL / BLOCKED honestly; nothing is marked PASS without executed evidence.
Pre-change checkpoint: `backups/final_upgrade_checkpoint_20261226_040756/`.

---

## A. Audit Report

Probed the **live production deployment** (https://twiggy-genie-q8uu.onrender.com)
and inspected the full local codebase before changing anything.

| # | Severity | Problem | Root cause | Affected files |
|---|---|---|---|---|
| A1 | CRITICAL | Intermittent "Could not place the order." + broken first load in production | Render free-tier instance sleeps after ~15 min idle. Probed live: two instant **502s**, then **200 after 32.1s** wake. Frontend `request()` had **no retry and no wake handling** — a fetch thrown during wake hit the generic non-ApiError branch → "Could not place the order." | `frontend/src/services/api.ts`, `frontend/src/App.tsx` |
| A2 | HIGH | Any transient error destroyed the user's preview | `Cart.place()` called `setPreview(null)` on *every* error, including network failures where the confirmation was still valid; no re-entry guard beyond async state | `frontend/src/pages/Cart.tsx` |
| A3 | HIGH | restaurants ≈3.39s, search ≈4.56s (user-measured) | `search_restaurants` loaded all rows + lazy-loaded each menu (~120 queries); `search_dishes` loaded all 3,000 dishes + lazy-loaded each restaurant. Against remote Neon every statement is a network round-trip | `backend/app/services/commerce.py` |
| A4 | MEDIUM | Horizontal scrolling / shifted layout on phones | No `overflow-x` guard on `html/body` anywhere in CSS; any wide child (marquee, hero) scrolls the page | `frontend/src/index.css` |
| A5 | MEDIUM | Genie chat buried below picks/cart on mobile; input unusable-feeling | Grid renders picks+cart first on small screens; chat input at 15px triggers iOS focus-zoom; quick chips ~30px tall | `frontend/src/pages/Genie.tsx` |
| A6 | MEDIUM | Touch targets too small | Quantity steppers 32×32px; hamburger 40×40px | `frontend/src/pages/Cart.tsx`, `frontend/src/components/Layout.tsx` |
| A7 | LOW | Mobile data waste | Card images requested at w=900 for ~360px slots | `frontend/src/components/images.ts` |

**Verified healthy (not assumed):** warm production order flow executed live this
session — signup → menu → add → preview → **place 201 (306ms)** → track (PLACED) →
cancel (CANCELLED). Disclosure: one clearly-named test account
(`prod-audit-baa0f2f5@twiggy.local`) and one cancelled test order were created on
production during this audit; nothing else was touched. Backend order logic,
confirmation atomicity, MCP tools and safety guardrails all verified working.

## B. Changes Implemented

**Backend** (`commerce.py`, `routes.py`, `database.py`)
- `search_restaurants`: filters pushed to SQL (city/cuisine/open/rating/text) +
  `selectinload(dishes)` — **2 SQL statements** per request (was ~121).
- `search_dishes`: SQL join + filters (open/cuisine/city/budget/rating/spice/name-tokens) +
  `joinedload(restaurant)` — **1 statement** (was up to ~121). Python safety/scoring untouched.
- `/api/cuisines`: `GROUP BY` aggregation instead of row loading.
- Startup indexes: idempotent `CREATE INDEX IF NOT EXISTS` for `dishes.restaurant_id`,
  `restaurants.city`, `cart_items.cart_id`, `orders.user_id`,
  `order_confirmations.user_id`, `conversation_messages.session_id` — safe on the
  existing Neon tables (no destructive migration; `create_all` never altered).

**Frontend** (`api.ts`, `App.tsx`, `Cart.tsx`, `Auth.tsx`, `Genie.tsx`, `Layout.tsx`, `index.css`, `images.ts`)
- `request()`: GETs retry through cold-start 502/503s (2 retries, backoff); network
  failures become typed `NETWORK_ERROR`; waking-server failures become a friendly
  `SERVER_WAKING` message instead of "Request failed (502)".
- `placeOrder`: exactly one transient retry — safe because confirmation consumption
  is atomic/single-use server-side (a retry cannot double-order).
- `wakeBackend()` pings `/api/health` on app load so a sleeping instance starts
  waking immediately.
- `Cart.place()`: ref-based double-tap guard; transient errors **keep the preview**
  ("still valid — tap again"); `CONFIRMATION_REUSED` explains the order may already
  exist + refreshes cart; `CONFIRMATION_EXPIRED` (410) auto-fetches a fresh preview;
  real backend messages shown verbatim otherwise.
- Mobile: `overflow-x: clip` guard; Genie chat ordered first on mobile (desktop layout
  unchanged); 16px inputs on mobile (iOS zoom fix) in Genie + Auth; quantity/hamburger
  targets ≥40–44px; quick chips ≥40px; images w=900→720.

**MCP / Agent / Security:** no changes needed — re-verified (below). No new dependencies. No schema changes. No API contract changes.

## C. Testing Report

| Test | Command | Result |
|---|---|---|
| Backend suite | `cd backend && python -m pytest tests -q` | **29 passed** (incl. new N+1 query-count regression test: search endpoints ≤6 statements) |
| Local query evidence | statement-counting script | restaurants: 2 statements/48–62ms; dish search: 1 statement/19ms (local SQLite; the win is round-trip elimination on Neon) |
| Official evals (live server) | `TWIGGY_BASE_URL=http://127.0.0.1:8000 python evals/run_evals.py` | **40/40**, 0 diet/allergen/budget violations, **940ms** avg latency (was 1,344ms → 1,135ms → 940ms), DB-state verified per intent, $0 cost |
| Walkthrough | `cd backend && python scripts/demo_walkthrough.py` | **16/16 PASS** |
| Frontend | `npx tsc -b && npm run build` | Clean (chunk-size warning only) |
| Production probe | curl/python against onrender.com | Health 200 after wake (32s cold); warm restaurants 1,199ms / search 1,112ms on the *old* deploy; full order flow 201 |

Remaining test gaps (honest): no automated browser/device tests for responsive
layouts (build + code-level fixes verified; visual device QA is yours — open the
preview and resize, or test on your phone); production timings above are from the
currently-deployed previous build — re-measure after deploying this upgrade.

## D. Deployment Report

- **Files changed:** listed in §B (8 backend/frontend files + tests + docs). **No new env vars.** Existing vars unchanged: `DATABASE_URL`, `JWT_SECRET`, `MCP_RESOURCE_URL`, `CORS_ORIGINS`, `AGENT_MCP_*` (optional), `SIM_STEP_SECONDS`, `CONFIRMATION_TTL_SECONDS=600`, `HIGH_VALUE_THRESHOLD=2000`.
- **GitHub commit: BLOCKED in this sandbox** — it holds no GitHub credentials and the
  workspace is not a git checkout, so I cannot commit/push for you. Run in VS Code terminal:
  ```bash
  git add -A
  git commit -m "Final upgrade: cold-start resilience, order-flow error handling, query optimization, mobile fixes"
  git push origin main
  ```
- **Vercel / Render status: pending your push** — both auto-deploy on push if connected
  to the repo (Render via `render.yaml`, Vercel via `frontend/vercel.json`). Production
  currently serves the previous deploy (verified live above). After push: wait for
  Render deploy → open https://twiggy-genie-q8uu.onrender.com/api/health → place a test order.
- **Live URLs:** Backend `https://twiggy-genie-q8uu.onrender.com` · MCP `…/mcp` ·
  Frontend: your Vercel URL. Do not overwrite production data: the only schema touch is
  additive `IF NOT EXISTS` indexes; the dataset import is an upsert that preserves users/orders.

## E. Final Competition Readiness

**Completed (verified):** auth/profiles/per-user carts+orders · official dataset
120/3,000 (parity-audited) · all commerce REST+MCP (8 tools, Streamable HTTP, bearer) ·
Genie via real MCP client (both transports) · diet/allergen/budget guardrails ·
atomic single-use confirmations + ₹2,000 double-confirm · prompt-injection resistance ·
40/40 evals with DB-state verification · 29 backend tests passing · cold-start-resilient
frontend · mobile layout/touch/zoom fixes · production order flow proven live.

**Partially completed:** true token-streaming chat (typing indicator instead) ·
multi-address book (single default address works end-to-end) · Alembic migrations
(`create_all` + idempotent indexes) · automated browser tests (none; build+API verified) ·
LLM-key path (deterministic parser is the verified $0 path).

**Remaining limitations:** Render free-tier cold starts (~30s after idle) still exist
at the platform level — now mitigated by wake-ping + retries, eliminated only by a
paid always-on instance. Neon free-tier retention: confirm your plan won't pause/expire
inside the competition window.

**Recommended final actions:** ① push (§D commands) ② confirm Render/Vercel deploys green
③ re-run the §C production probe timings (expect restaurants/search well under 1s warm)
④ open the site on your phone: register fresh, order via Cart *and* via Genie, confirm
the preview/expired/retry messages read sensibly ⑤ run one external MCP client
(Inspector) against `https://twiggy-genie-q8uu.onrender.com/mcp` for the walkthrough.

**Why MCP / safety / evaluations (walkthrough version):** one MCP tool interface serves
every assistant identically, so safety never depends on the model; Genie is just another
MCP client. Confirmations are backend-minted, cart-bound, expiring and atomically
single-use — approval can't be invented or replayed. Evals assert persisted DB state,
not reply text (real failure fixed en route: first official run was 33/40 — vague-request
clarification, bulk-budget semantics, literal allergen-dish refusal — now 40/40).
