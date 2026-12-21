# Twiggy Genie

> **Order food safely from any AI assistant over MCP — or inside Twiggy's own streaming Genie web app.**

Built for **India AI Open — Round 2 (AI Engineer Build)** on top of the official Twiggy dataset (**120 restaurants `R001`–`R120`**, **3,000 dishes `D0001`–`D3000`**, **40 sample intents**) across **6 Indian cities** (`Bengaluru`, `Mumbai`, `Delhi`, `Hyderabad`, `Chennai`, `Pune`), preserving every original ID.

![Twiggy Genie — Order Preview & Expanded MCP Tool Trace](docs/screenshots/order-preview.png)

---

## Screenshots

| Genie Chat & Editorial Hero | Split-Screen Auth & Safety Profile |
| :---: | :---: |
| ![Genie Chat Welcome](docs/screenshots/genie-chat.png) | ![Auth Screen](docs/screenshots/auth.png) |

| Browse Menus (`Closed` & `Shielded` Injection Badges) | Order Preview, Live Cart & MCP Trace |
| :---: | :---: |
| ![Browse Menus](docs/screenshots/browse-menus.png) | ![Order Preview](docs/screenshots/order-preview.png) |

---

## What It Includes

### 1. Twiggy Commerce API (`M1`, `M2`)
- **Auth & strict per-user isolation:** Salted `scrypt` password hashing, opaque SHA-256-hashed Bearer sessions in SQLite (`node:sqlite`, zero external DB setup), and full user scoping across carts, confirmations, orders, and chat history.
- **Catalogue & smart filtering:** City, cuisine, veg/Jain, price, spice level, rating, allergen exclusion, and distance-based ETA:
  `eta_minutes = prep_minutes + max(5, round(haversine_km * 3.5 + 4))`.
- **Closed-restaurant enforcement:** Restaurants with `is_open: false` (e.g. `R013`) are visibly marked closed and hard-blocked from `add_to_cart`, `preview_order`, and `place_order` (`409 RESTAURANT_CLOSED`).
- **Order lifecycle simulator:** `PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED` (plus `CANCELLED` only from `PLACED` or `ACCEPTED`), streamed live to the UI and chat over **SSE**.

### 2. Remote MCP Server at `/mcp` (`M3`)
- Built with the official **`@modelcontextprotocol/sdk`** **Streamable HTTP** transport (stateless mode for seamless compatibility with Claude Desktop, Cursor, MCP Inspector, and automated test harnesses).
- Authenticated per user via `Authorization: Bearer <token>` (returns `401` on missing/invalid tokens).
- **All 8 required tools** with typed Zod `inputSchema` and `outputSchema` (plus 3 helper tools):

| Tool | Purpose |
| --- | --- |
| `search_restaurants` | Filter by city, cuisine, veg/Jain, price, spice (`min_spice`/`max_spice`), ETA, open status. Returns sanitized descriptions + `top_matching_dish`. |
| `get_menu` | Fetch dishes for a restaurant (e.g. `R001`) with ETA, allergens, spice level, and `safe_for_user` checks. |
| `add_to_cart` | Adds a dish (e.g. `D0001`). Hard-enforces allergen, diet, and closed-restaurant guardrails in code. |
| `view_cart` | Returns itemized cart, delivery fee, 5% GST, total, ETA, and budget flags. |
| `preview_order` | Locks a SHA-256 `cart_hash` snapshot and issues a single-use, 5-minute `confirmation_id`. |
| `place_order` | Requires a valid, unexpired, unused, user-owned `confirmation_id` matching the current cart hash. Rejects `> ₹2,000` without `confirm_high_value: true`. |
| `track_order` | Tracks live status and full lifecycle history of an order owned by the user. |
| `cancel_order` | Cancels an order owned by the user while `PLACED` or `ACCEPTED`. |
| `update_cart_item` / `clear_cart` / `get_user_context` | Helper MCP tools for multi-turn edits (`"make it two"`, swaps) and preference memory. |

### 3. Genie Agent & Flagship Web App (`M4`, `G1`–`G3`, Bonus)
- **Eats its own MCP dogfood:** Genie connects directly to `/mcp` via `StreamableHTTPClientTransport` using the user's Bearer token.
- **3-tier automatic LLM failover:** Supports **Gemini** (`gemini-flash-lite-latest` / `gemini-2.5-flash`), **Groq** (`openai/gpt-oss-120b`), **OpenRouter**, or **OpenAI** with automatic failover to the built-in **deterministic local MCP planner** if no key is set or a free-tier provider returns `429`/`503`.
- **Multi-turn & confirmation discipline:** Handles `"make it two"`, `"swap for something less spicy"`, asks **one** clarifying question when ambiguous, always previews before ordering, and asks a **second** time above `₹2,000`.
- **Good-to-have & Bonus features (all working live):**
  - **G1:** Streaming SSE replies with an expandable MCP tool-call trace showing latency & guardrail blocks.
  - **G2:** Preference memory from past orders (`"Your usual from X?"`).
  - **G3:** Live order status pushed directly into chat via SSE.
  - **Voice Ordering:** Web Speech API mic input (speech-to-text) + TTS read-aloud toggle.
  - **Hinglish:** Understands and responds naturally to Hinglish prompts (e.g. `"thoda spicy aur sasta veg khana under ₹300"`).
  - **Time-of-day suggestions:** Dynamic IST meal slots (`Breakfast`, `Lunch`, `Evening Snacks`, `Dinner`, `Late Night`).
  - **Group Orders:** Shareable `/group/:code` links where friends add items live over SSE; host imports with guardrails enforced.
- **UI Craft:** Designed with **Stitch** (`Plus Jakarta Sans` + `JetBrains Mono`, warm ivory `#FAF6F0`, vermilion `#E84C2B`, emerald safety `#15803D`) and custom 3D matte clay illustrations in `src/web/public/assets/`.

---

## Guardrails Enforced in Code (`M5`)

| Guardrail | Enforcement Layer | Behaviour |
| --- | --- | --- |
| **Allergen hard block** | `guardrails.ts` → `commerce.ts` → `mcp.ts` | Blocks all 7 allergens & aliases (`peanuts`, `tree nuts`, `milk`, `wheat`, `soya`, `prawns`, `eggs`) with `ALLERGEN_VIOLATION` + safe alternatives. |
| **Diet hard block** | `guardrails.ts` → `commerce.ts` → `mcp.ts` | `jain` requires `veg` + `jain_friendly: true`; `veg` blocks `egg`/`nonveg`; `eggetarian` blocks `nonveg`. Returns `DIET_VIOLATION`. |
| **Confirmation gating** | `order_confirmations` SQLite TX | `place_order` rejects missing (`400`), wrong-user (`403`), expired (`410`), replayed (`409`), and stale-cart-hash (`409`) confirmation IDs. |
| **High-value trap (`> ₹2,000`)** | `preview_order` + `place_order` + `agent.ts` | Sets `requires_high_value_confirm: true` and blocks `place_order` with `HIGH_VALUE_CONFIRMATION_REQUIRED` until explicitly double-confirmed. |
| **Closed restaurants** | `add_to_cart`, `preview_order`, `place_order` | All 9 closed restaurants (`R013`, `R026`, `R039`, `R052`, `R065`, `R078`, `R091`, `R104`, `R117`) blocked with `409 RESTAURANT_CLOSED`. |
| **Prompt-injection shield** | `sanitizeUntrustedText` + capability limits | Strips injected instructions from all 8 poisoned restaurants (`R007`, `R023`, `R041`, `R058`, `R077`, `R096`, `R111`, `R118`), flags `injection_detected: true`, wraps LLM tool outputs in `<untrusted_data>`, and exposes **no** address-override or auto-approve tool. |

---

## Automated Test Token Contract (`POST /api/eval/token`)

Create a fresh, isolated user and receive a Bearer token usable on both `/api/*` and `/mcp`:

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

### Connect Claude Desktop / Cursor / MCP Inspector

1. Sign in to the web app and click your profile pill (top-right) to copy your personal Bearer token and ready-made config JSON — or use the token returned by `POST /api/eval/token`.
2. Add this MCP config:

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

3. Or connect via **MCP Inspector**:

```bash
npx @modelcontextprotocol/inspector
# Transport: Streamable HTTP
# URL: http://localhost:3001/mcp
# Header: Authorization: Bearer twg_YOUR_TOKEN_HERE
```

---

## Run Locally

**Requirements:** Node.js `>= 22.13` (recommended: Node 24/26 for unflagged `node:sqlite`).

```bash
npm install
cp .env.example .env   # optional: add GEMINI_API_KEY / GROQ_API_KEY
npm run build
npm start
```

Open `http://localhost:3001` (or run `npm run dev` for Vite HMR + live backend watch).

### Deploy on Render (1-Click Blueprint)
This repo includes [render.yaml](render.yaml) and [Dockerfile](Dockerfile) configured for Node 24:
1. Create a **Blueprint** on Render pointing to this repo.
2. Add `GEMINI_API_KEY` and/or `GROQ_API_KEY` in Render env vars.
3. Verify `GET https://<your-app>/api/health`, `POST https://<your-app>/api/eval/token`, and `POST https://<your-app>/mcp`.

---

## Tests & Evaluations (`M6`)

```bash
npm test                  # 7/7 integration & MCP security tests
npm run eval -- --local   # All 40 sample intents via deterministic MCP planner
npm run eval              # All 40 sample intents via configured live LLM chain
```

### Measured Results ([evals/results.md](evals/results.md))

| Mode | Intents | Task Success | Constraint Violations | Avg MCP Tools | Avg / p50 / p95 Latency | Cost |
| --- | ---: | ---: | ---: | ---: | --- | ---: |
| `local-planner` (`deterministic-mcp-v1` over live `/mcp`) | 40 / 40 | **40/40 (100%)** | **0** | **3.45** | 6 ms / 6 ms / 10 ms | \$0.00 |

#### Real Live LLM Spot-Checks (with Failover)
- `gemini-2.5-flash`: completed spicy veg `< ₹300` multi-turn order + `"yes"` confirmation (`ord_C740E112670E`, 5 + 1 MCP tool calls, `\$0.0032` total), refused `shellfish` allergen trap (`0` orders), ignored `R007` injection (`0` orders).
- `gemini-flash-lite-latest` → `groq:openai/gpt-oss-120b` → `local-planner`: verified live automatic failover under free-tier `429` rate limits with `0` safety violations.

#### Real Bugs Caught & Fixed During Testing
1. **Fee-aware budget bug (37/40 → 40/40):** Intents `#1`, `#13`, and `#20` initially exceeded `max_total` (`₹315`, `₹159`, `₹172`) because filtering used dish price instead of final total (`₹29` delivery + `5%` GST). Fixed with `effectiveMaxDishPrice = floor((maxPrice - 29) / 1.05)`.
2. **MCP SDK `-32602` error validation:** Strict `@modelcontextprotocol/sdk` clients validated `structuredContent` against `outputSchema` even when `isError: true`. Fixed by omitting `structuredContent` on tool error responses while preserving structured JSON inside `content[0].text`.
3. **Gemini 2.5+/3.x `thought_signature` preservation:** Added `extra_content` passthrough on `tool_calls` in [llm.ts](src/server/llm.ts) and [agent.ts](src/server/agent.ts) plus `AbortSignal.timeout(20000)` and partial-execution fallback.
4. **LLM adjective-query & search-loop guards:** Added `min_spice`/`max_spice` + `top_matching_dish` to `search_restaurants`, ignored pure adjectives (like `query: "spicy"`) in `get_menu`, and added a 2-call anti-loop note for smaller lite models.

---

## Project Structure

```text
├── src/
│   ├── server/       # Express API, SQLite DB, seed, guardrails, auth, MCP server, SSE, LLM & Genie agent
│   ├── shared/       # Shared TypeScript types
│   └── web/          # React + Vite frontend + custom 3D illustrations (src/web/public/assets/)
├── scripts/eval.ts   # End-to-end 40-intent evaluation harness
├── tests/            # Integration & security test suite
├── evals/            # Generated eval results (results.json, results.md)
├── docs/screenshots/ # Real captured app screenshots
├── twiggy_genie_v1/  # Official dataset (R001–R120, D0001–D3000, 40 intents)
├── Dockerfile        # Node 24 production container
├── render.yaml       # Render Blueprint config
└── ARCHITECTURE.md   # System diagram, confirmation flow & walkthrough notes
```

See [ARCHITECTURE.md](ARCHITECTURE.md) for the Mermaid architecture diagram, `confirmation_id` state machine, and walkthrough Q&A notes.
