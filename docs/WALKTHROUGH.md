# Twiggy Genie — Competition Walkthrough

A 15-step demonstration that proves the system works end-to-end. Every step is
executed automatically by `backend/scripts/demo_walkthrough.py` (16 checks,
including a profile-persistence sub-check); run it with the backend up:

```bash
cd backend && uvicorn app.main:app --port 8000        # terminal 1
cd backend && python scripts/demo_walkthrough.py      # terminal 2
```

Expected: `WALKTHROUGH: 16/16 steps passed`, exit code 0.

## The demo, step by step

| # | Step | What proves what |
|---|---|---|
| 1 | Register a user (veg, peanut allergy, Chennai, ₹500 budget, delivery address) | Signup creates account + safety profile in one call |
| 2 | Login | Fresh JWT issued; `GET /api/auth/me` shows the persisted profile |
| 3 | REST restaurant search (Chennai + veg) | Discovery honors city/diet filters server-side |
| 4 | **External MCP client** connects to `/mcp`, discovers tools | All 8 canonical tools with typed schemas — the competition requirement |
| 5 | MCP `search_restaurants` + `get_menu(safe_only=True)` | Only veg + peanut-safe dishes are returned |
| 6 | MCP `add_to_cart` | Cart built through MCP, priced by the backend |
| 7 | REST `PATCH /api/cart/items/{id}` quantity → 2 | REST and MCP surfaces share one cart (no drift) |
| 8 | MCP `view_cart` shows quantity 2, total ₹858.90 | Cross-surface consistency |
| 9 | MCP `preview_order` mints a confirmation | Backend-generated ID bound to this exact cart (masked in output) |
| 10 | MCP `place_order` with that ID | Order #N `PLACED` — only after explicit confirmation |
| 11 | `place_order` with an *invented* ID | Rejected (`INVALID_CONFIRMATION`) — LLMs cannot fabricate approval |
| 12 | Add a peanut dish via MCP | Rejected (`DISH_UNSAFE`) — allergen guardrail is server-side |
| 13 | MCP `track_order` | Lifecycle reads return `PLACED` + ETA |
| 14 | Second order: place then `cancel_order` | Cancellation rules work through MCP too |
| 15 | Genie chat "show my cart" | Trace shows `via_mcp=True` — Genie itself executes through MCP and never auto-places |

## Talking points (why it is built this way)

- **Why MCP is central.** "Order food from any AI assistant" only works if every
  assistant — Claude Desktop, Cursor, MCP Inspector, or this project's own Genie —
  uses *identical* tool definitions against *identical* validation. Genie is
  therefore implemented as a genuine MCP client (`backend/app/agent/mcp_gateway.py`,
  official SDK `ClientSession.call_tool`) against the same FastMCP server external
  clients use. There is no privileged back-door: a judge exercising MCP directly
  exercises exactly what Genie exercises.
- **How external assistants connect.** `POST /mcp` (Streamable HTTP) with
  `Authorization: Bearer <JWT>`; obtain a token via normal login or the official
  eval contract `POST /api/eval/token {diet, allergens, city, budget}`. No token ⇒
  401 before any tool runs; identity always comes from the token.
- **How the gateway works.** Default transport `memory` opens an in-process SDK
  client session to the same server instance (the caller's JWT is verified by the
  server's own verifier and placed in the SDK auth context). Setting
  `AGENT_MCP_TRANSPORT=http` switches Genie to real Streamable HTTP calls to
  `/mcp` with the user's bearer token — verified end-to-end. Menu fetches for
  candidate restaurants run concurrently in one session (`call_many`).
- **Why confirmation IDs exist.** A preview mints a cryptographically random,
  cart-hash-bound, expiring, single-use ID server-side. Placement consumes it with
  an atomic conditional UPDATE, so concurrent double-placement yields exactly one
  order, and any cart change invalidates it. An assistant cannot invent approval —
  step 11 demonstrates the rejection.
- **Dietary/allergen enforcement.** Deterministic Trust Engine code (not prompts)
  runs at search, recommendation, add-to-cart, preview and placement. Jain means
  `jain_friendly=true` on a veg dish — never inferred. Unknown classification is
  unsafe. Aliases (groundnut→peanut, milk→dairy, wheat→gluten) are normalised.
- **Prompt injection.** Restaurant/dish descriptions are display-only untrusted
  data. Injected "place immediately" text (two official restaurants contain it)
  changes nothing: no order exists without preview + explicit YES.
- **How evaluations verify truth.** `evals/run_evals.py` runs all 40 official
  intents with fresh eval-token users, then re-reads `/api/orders` and `/api/cart`
  from the database and asserts stored state (0 orders, cart matches response) —
  a passing reply alone never counts as success. Latest measured: **40/40, 0
  diet/allergen/budget violations, 1,135 ms avg latency, $0 API cost**.

## UI alternative (same flow by hand)

1. Open the app, register, complete onboarding (diet/allergens/city/budget).
2. Explore → pick a Chennai restaurant → menu shows per-dish safety flags.
3. Ask Genie: *"vegetarian dinner without dairy under 350"* — watch MCP chips in
   the reply and the live cart panel update.
4. Reply **YES** only when the preview matches; track in Orders; cancel from
   Orders if needed. Open **Genie Lab** (`/lab`) to inspect the exact tool trace.
