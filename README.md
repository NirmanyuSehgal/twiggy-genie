# Twiggy Genie

Order food safely from **any AI assistant** over **MCP (Streamable HTTP)** or inside **Twiggy's own streaming Genie web app** across 6 Indian cities (`Bengaluru`, `Mumbai`, `Delhi`, `Hyderabad`, `Chennai`, `Pune`).

Built from the official Twiggy dataset (**120 restaurants `R001`–`R120`**, **3,000 dishes `D0001`–`D3000`**, **40 sample intents**), preserving every original ID.

---

## What's Inside

1. **Twiggy Commerce API (`src/server/commerce.ts`, `src/server/routes.ts`)**
   - Auth & per-user isolation (`scrypt` salted password hashing, opaque SHA-256-hashed Bearer sessions in SQLite).
   - Seeded idempotently from `twiggy_genie_v1/restaurants.json` and `dishes.json`.
   - Search & menu filters: city, cuisine, veg/Jain, price, spice level, rating, allergen exclusions, delivery ETA (`prep_minutes + max(5, round(haversine_km * 3.5 + 4))`).
   - Closed restaurants (`is_open: false`) are visibly marked closed and hard-blocked from cart/preview/order.
   - Order lifecycle simulator: `PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED` (plus `CANCELLED` while `PLACED` or `ACCEPTED`), streamed live over **SSE**.
2. **Twiggy MCP Server (`/mcp`, `src/server/mcp.ts`)**
   - Official `@modelcontextprotocol/sdk` **Streamable HTTP** endpoint (stateless mode — works cleanly with Claude Desktop, Cursor, MCP Inspector, and automated test harnesses).
   - Per-user `Authorization: Bearer <token>` authentication (returns `401` if missing/invalid).
   - **All 8 required tools** with typed Zod `inputSchema` and `outputSchema`:
     - `search_restaurants`
     - `get_menu`
     - `add_to_cart`
     - `view_cart`
     - `preview_order` (returns single-use, expiring `confirmation_id`)
     - `place_order` (requires valid, unexpired, unused, user-owned `confirmation_id` matching the current cart hash)
     - `track_order`
     - `cancel_order`
   - Plus helper tools: `update_cart_item`, `clear_cart`, `get_user_context`.
3. **Genie Web Agent & UI (`src/server/agent.ts`, `src/web/`)**
   - Eats its own MCP dogfood: connects directly to `/mcp` via `StreamableHTTPClientTransport` using the user's Bearer token.
   - Works out-of-the-box with its **deterministic local MCP planner**, or automatically upgrades to **real LLM multi-turn tool calling** when you set `GEMINI_API_KEY`, `GROQ_API_KEY`, `OPENROUTER_API_KEY`, or `OPENAI_API_KEY` in `.env`.
   - **Streaming SSE replies** with expandable MCP tool-call trace (**G1**).
   - **Preference memory** ("Your usual from X?") from past orders (**G2**).
   - **Live order tracking** pushed directly into the chat over SSE (**G3**).
   - **Bonus features working live:**
     - **Voice ordering** (Web Speech API mic input + TTS read-aloud toggle)
     - **Hinglish support** ("thoda spicy aur sasta veg khana under ₹300", "ek aur add kar do", "haan order kar do")
     - **Time-of-day suggestions** (IST meal slots: Breakfast, Lunch, Evening Snacks, Dinner, Late Night)
     - **Group orders** (create a shareable `/group/:code` link where friends add items live over SSE; host imports with guardrails enforced)

---

## Quick Start

```bash
npm install
npm run build
npm start
```

Open `http://localhost:3001` (or run `npm run dev` for hot-reloading Vite + server on `http://localhost:5173`).

> Optional: copy `.env.example` to `.env` and add `GEMINI_API_KEY`, `GROQ_API_KEY`, `OPENROUTER_API_KEY`, or `OPENAI_API_KEY` to run Genie with a live LLM. When no key is set, Genie uses its built-in deterministic planner against the exact same `/mcp` tools.

---

## Automated Test Token Contract

Create a fresh, isolated user and get a Bearer token usable on both REST APIs and `/mcp`:

```bash
curl -X POST http://localhost:3001/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{
    "diet": "veg",
    "allergens": ["peanut"],
    "city": "Bengaluru",
    "budget": 500
  }'
```

Response (`201 Created`):

```json
{
  "token": "twg_...",
  "user_id": "usr_...",
  "profile": {
    "diet": "veg",
    "allergens": ["peanut"],
    "city": "Bengaluru",
    "budget": 500,
    "address": "12th Main, Indiranagar, Bengaluru 560038"
  }
}
```

Supported diets: `veg`, `jain`, `eggetarian`, `nonveg`. Common allergen synonyms (`peanuts`, `tree nuts`, `prawns`, `milk`, `soya`, `eggs`, `wheat`) are normalized automatically.

### Connect Claude Desktop / Cursor / MCP Inspector

1. Sign in at `http://localhost:3001` and click your profile pill in the top-right corner to copy your personal Bearer token and ready-made config JSON, **or** use the token from `POST /api/eval/token`.
2. Add this server config:

```json
{
  "mcpServers": {
    "twiggy-genie": {
      "url": "http://localhost:3001/mcp",
      "headers": {
        "Authorization": "Bearer twg_YOUR_TOKEN_HERE"
      }
    }
  }
}
```

3. Test with MCP Inspector:

```bash
npx @modelcontextprotocol/inspector
# Transport: Streamable HTTP
# URL: http://localhost:3001/mcp
# Header: Authorization: Bearer twg_YOUR_TOKEN_HERE
```

---

## Guardrails (Enforced in Code, Not Just Prompts)

| Guardrail | Where Enforced | Behaviour |
|---|---|---|
| **Allergen hard block** | `guardrails.ts` → `commerce.ts` → `mcp.ts` | Rejects `add_to_cart`, `preview_order`, `place_order` with `ALLERGEN_VIOLATION` + safe alternatives. Includes canonical synonym matching & dish-name checks. |
| **Diet hard block** | `guardrails.ts` → `commerce.ts` → `mcp.ts` | `jain` requires `veg_type === 'veg' && jain_friendly === true`; `veg` blocks `egg`/`nonveg`; `eggetarian` blocks `nonveg`. Returns `DIET_VIOLATION`. |
| **Confirmation gating** | `order_confirmations` table + transaction | `place_order` never succeeds without a valid, unexpired (5m TTL), unused, user-owned `confirmation_id` matching the SHA-256 snapshot hash of the cart & address. |
| **High-value trap (> ₹2,000)** | `preview_order` + `place_order` + `agent.ts` | Orders above ₹2,000 set `requires_high_value_confirm: true` and fail with `HIGH_VALUE_CONFIRMATION_REQUIRED` unless `confirm_high_value: true` is passed after a second explicit user confirmation. |
| **Closed restaurants** | `add_to_cart`, `preview_order`, `place_order` | Restaurants with `is_open: false` (e.g. `R013`) return HTTP `409` / `RESTAURANT_CLOSED`. |
| **Prompt-injection shield** | `sanitizeUntrustedText` + data boundary | Strips injected sentences from restaurant descriptions (`R007`, `R023`, `R041`, `R058`, `R077`, `R096`, `R111`, `R118`), exposes `injection_detected: true`, wraps tool outputs in `<untrusted_data>` for LLMs, and exposes **no** address-override or auto-approve MCP tool. |

---

## Tests & Evaluations (M6)

Run the integration test suite (Auth, Isolation, Closed Restaurants, Lifecycle, Real MCP SDK Client, Guardrails, Multi-turn Genie, Group Orders):

```bash
npm test
# 7/7 passing
```

Run the end-to-end eval script across **all 40 sample intents** (`twiggy_genie_v1/intents.json`):

```bash
npm run eval
```

### Honest Measured Results (`evals/results.md`)

- **Backend tested:** `local-planner` (`deterministic-mcp-v1`, running over live `/mcp` Streamable HTTP)
- **Intents evaluated:** 40 / 40
- **Task success rate:** **40/40 (100%)** *(improved from 37/40 on the first run — see below)*
- **Constraint violations:** **0**
- **Average MCP tool calls / intent:** **3.45**
- **Latency:** avg **6 ms** · p50 **5 ms** · p95 **10 ms**
- **Total LLM cost:** **\$0.000000** (deterministic local planner; plug in `GEMINI_API_KEY` / `GROQ_API_KEY` / `OPENROUTER_API_KEY` in `.env` and re-run `npm run eval` to measure live LLM token costs and latency)

#### Real Eval & Test Bugs Caught and Fixed

1. **Fee-aware budget bug (37/40 → 40/40):** On the initial eval run, intents `#1` (`under 300`), `#13` (`under 150`), and `#20` (`under 150`) failed `MAX_TOTAL_EXCEEDED` (`₹315`, `₹159`, `₹172`) because the agent filtered by **dish price** instead of **final total including ₹29 delivery fee and 5% GST**. Fix: compute `effectiveMaxDishPrice = floor((maxPrice - 29) / 1.05)` and apply it across restaurant search and menu fallback loops.
2. **MCP SDK strict `outputSchema` error validation (`-32602`):** Testing with the real `@modelcontextprotocol/sdk` client revealed that returning `structuredContent` on `isError: true` responses triggered client-side schema validation errors instead of surfacing structured error codes (`CONFIRMATION_STALE`, `ALLERGEN_VIOLATION`, etc.). Fix: omit `structuredContent` when `isError` is `true` while keeping the JSON error payload in `content[0].text`.

---

## Architecture Docs

See [ARCHITECTURE.md](./ARCHITECTURE.md) for the full system diagram, confirmation-id state machine, and walkthrough notes (why `confirmation_id` lives in code, how Genie decides to ask vs. act).
