# Twiggy Genie

**AI-native food ordering platform over Model Context Protocol (MCP) — with a Commerce API, authenticated remote MCP server, code-enforced safety guardrails, and a streaming web concierge.**

![TypeScript](https://img.shields.io/badge/TypeScript-5.8-3178C6?logo=typescript&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=111)
![Node.js](https://img.shields.io/badge/Node.js-24+-339933?logo=node.js&logoColor=white)
![MCP](https://img.shields.io/badge/MCP-Streamable_HTTP-E84C2B)
![Tests](https://img.shields.io/badge/Tests-7%2F7_passing-15803D)
![Eval](https://img.shields.io/badge/Eval-40%2F40_(100%25)-15803D)

Twiggy Genie lets users order food from **any MCP-compatible AI assistant** (Claude Desktop, Cursor, MCP Inspector, or custom agents) or directly through **Genie**, its own streaming web assistant — across **120 restaurants** and **3,000 dishes** in **6 Indian cities** (`Bengaluru`, `Mumbai`, `Delhi`, `Hyderabad`, `Chennai`, `Pune`).

![Twiggy Genie — Order Preview & Expanded MCP Tool Trace](docs/screenshots/order-preview.png)

---

## Screenshots

<table>
  <tr>
    <td width="50%" align="center">
      <img src="docs/screenshots/genie-chat.png" alt="Genie Chat Welcome" />
      <br /><sub><strong>Genie Chat</strong> — IST meal-slot suggestions, live cart &amp; safety shield</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/screenshots/auth.png" alt="Authentication & Safety Profile" />
      <br /><sub><strong>Auth &amp; Profile</strong> — Dietary preference, allergens &amp; default budget</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="docs/screenshots/browse-menus.png" alt="Browse Menus" />
      <br /><sub><strong>Browse Menus</strong> — Distance-based ETA, closed state &amp; injection shielding</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/screenshots/order-preview.png" alt="Order Preview & MCP Tool Trace" />
      <br /><sub><strong>Live MCP Trace</strong> — Tool latency, filtered unsafe dishes &amp; locked confirmation</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="docs/screenshots/group-orders.png" alt="Group Orders Hub" />
      <br /><sub><strong>Group Orders Hub</strong> — Create links, join by code &amp; manage live group bags</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/screenshots/group-share.png" alt="Shared Group Order Page" />
      <br /><sub><strong>Shared Friend Link</strong> — Live SSE bag synced across participants (no login)</sub>
    </td>
  </tr>
</table>

---

## Key Features

### Commerce API & Real-Time Lifecycle
- **Secure auth & user isolation:** Salted `scrypt` password hashing, SHA-256-hashed opaque Bearer sessions in SQLite (`node:sqlite`), and strict per-user scoping across carts, confirmation tokens, orders, and chat history.
- **Rich search & distance-based ETA:** Filter by city, cuisine, veg/Jain status, price, spice level (`0–5`), rating, allergens, and ETA (`prep_minutes + max(5, round(haversine_km * 3.5 + 4))`).
- **Closed-restaurant enforcement:** Closed venues (`is_open: false`) are flagged in the UI and hard-blocked from ordering (`409 RESTAURANT_CLOSED`).
- **Live order lifecycle simulator:** Automatically progresses orders `PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED` (cancellable while `PLACED` or `ACCEPTED`) and streams updates over **SSE**.

### Remote MCP Server (`/mcp`)
- Built with the official **`@modelcontextprotocol/sdk`** using stateless **Streamable HTTP** for reliable compatibility across Claude Desktop, Cursor, MCP Inspector, and HTTP clients.
- Authenticated per user via `Authorization: Bearer <token>` (`401` on missing/invalid tokens).
- Typed Zod `inputSchema` and `outputSchema` on every tool:

| Tool | Description |
| --- | --- |
| `search_restaurants` | Search by city, cuisine, veg/Jain, price, spice (`min_spice` / `max_spice`), ETA, and open status. Returns sanitized descriptions and `top_matching_dish`. |
| `get_menu` | Retrieve restaurant dishes with ETA, allergens, spice level, and per-user safety flags. |
| `add_to_cart` | Add items to cart while strictly enforcing diet, allergen, and closed-restaurant guardrails in code. |
| `view_cart` | Inspect itemized cart, delivery fee, 5% GST, total, ETA, and budget flags. |
| `preview_order` | Lock a SHA-256 `cart_hash` snapshot and issue a single-use, 5-minute `confirmation_id`. |
| `place_order` | Requires a valid, unexpired, unused, user-owned `confirmation_id` matching the current cart hash. Rejects totals above `₹2,000` without `confirm_high_value: true`. |
| `track_order` | Retrieve live status and timestamped history for a user's order. |
| `cancel_order` | Cancel a user's order while `PLACED` or `ACCEPTED`. |
| `update_cart_item` / `clear_cart` / `get_user_context` | Helper tools for multi-turn cart edits and order-history preference memory. |

### Genie Web Assistant & Experience
- **MCP-native agent:** Genie connects directly to `/mcp` via `StreamableHTTPClientTransport` using the authenticated user's Bearer token.
- **Multi-provider LLM failover:** Automatic chain across **Gemini** (`gemini-flash-lite-latest` / `gemini-2.5-flash`), **Groq** (`openai/gpt-oss-120b`), **OpenRouter**, or **OpenAI**, with seamless fallback to the built-in **deterministic local MCP planner**.
- **Streaming replies & tool trace:** Live SSE token streaming with an expandable MCP tool-call trace showing exact latency, arguments summary, and guardrail blocks.
- **Multi-turn ordering:** Supports `"make it two"`, `"swap for something less spicy"`, clarifying questions for ambiguous prompts, and always previews before placing.
- **Extras:** Order-history reorder suggestions (*"Your usual from…"*), live SSE order updates pushed directly into chat, **Hinglish** understanding, **voice ordering** (Web Speech API mic input + TTS toggle), IST meal-time quick suggestions, and shareable **group orders** (`/group/:code`) with real-time SSE sync.

---

## Safety & Guardrails (Enforced in Code)

| Guardrail | Mechanism | Outcome |
| --- | --- | --- |
| **Allergen protection** | Canonical alias normalization + hard check in `add_to_cart`, `preview_order`, `place_order` | Rejects `peanuts`, `tree nuts`, `dairy`/`milk`, `gluten`/`wheat`, `soy`/`soya`, `shellfish`/`prawns`, and `egg` with `422 ALLERGEN_VIOLATION` + safe alternatives. |
| **Dietary integrity** | Profile-scoped diet checks across API & MCP | `jain` requires `veg` + `jain_friendly: true`; `veg` blocks `egg`/`nonveg`; `eggetarian` blocks `nonveg` (`422 DIET_VIOLATION`). |
| **Confirmation gating** | Atomic SQLite transaction on `order_confirmations` | Rejects missing (`400`), cross-user (`403`), expired (`410`), replayed (`409`), and stale-cart-hash (`409`) confirmation IDs. |
| **High-value orders (`> ₹2,000`)** | `requires_high_value_confirm` flag in preview & order | Blocks `place_order` with `409 HIGH_VALUE_CONFIRMATION_REQUIRED` until explicitly double-confirmed. |
| **Prompt-injection defense** | Read-time sanitizer + `<untrusted_data>` framing + capability limits | Strips embedded instruction attacks from restaurant descriptions, marks `injection_detected: true`, and exposes **no** address-override or auto-approve MCP tools. |

---

## Token API & Connecting MCP Clients

### Create a Scoped Session Token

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

Returns `201 Created`:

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

### Connect Claude Desktop / Cursor

Open the Profile drawer in the web app to copy your personal Bearer token and config JSON, or paste:

```json
{
  "mcpServers": {
    "twiggy-genie": {
      "url": "https://YOUR_BACKEND_HOST/mcp",
      "headers": {
        "Authorization": "Bearer twg_YOUR_TOKEN_HERE"
      }
    }
  }
}
```

### Connect MCP Inspector

```bash
npx @modelcontextprotocol/inspector
# Transport: Streamable HTTP
# URL: https://YOUR_BACKEND_HOST/mcp
# Header: Authorization: Bearer twg_YOUR_TOKEN_HERE
```

---

## Local Development

**Prerequisites:** Node.js `>= 22.13` (Node 24+ recommended for unflagged `node:sqlite`).

```bash
git clone https://github.com/NirmanyuSehgal/twiggy-genie.git
cd twiggy-genie
npm install
cp .env.example .env   # optional: add GEMINI_API_KEY and/or GROQ_API_KEY
npm run build
npm start
```

Open `http://localhost:3001` (or run `npm run dev` for hot-reloading Vite + server watch mode).

---

## Production Deployment (24/7 Split Architecture: Vercel + Railway/Render)

Because the backend uses persistent SQLite (`node:sqlite`), a background order-status simulator, and long-lived SSE streams, deploy the **backend on a persistent Node host** and the **frontend on Vercel**:

1. **Backend (always-on, no sleep):**
   - **Railway (recommended for 24/7 free/low-cost):** New Project → Deploy from GitHub (`twiggy-genie`) → auto-detects [Dockerfile](Dockerfile). Set `GEMINI_API_KEY`, `GROQ_API_KEY`, `LLM_PROVIDER=gemini`, `GEMINI_MODEL=gemini-2.5-flash`, `GROQ_MODEL=openai/gpt-oss-120b`, `ENABLE_ORDER_SIMULATOR=true`.
   - **Render alternative:** Deploy using [render.yaml](render.yaml) (Node 24). For 24/7 uptime on Render free tier, add a free monitor (e.g. UptimeRobot / cron-job.org) pinging `GET https://<backend>/api/health` every 10 minutes.
2. **Frontend on Vercel:**
   - Replace `YOUR_BACKEND_HOST` in [vercel.json](vercel.json) with your deployed backend domain (e.g. `twiggy-genie-production.up.railway.app`).
   - Import the repo in Vercel → `vercel.json` builds `dist/web` and proxies `/api/*` and `/mcp` cleanly under your `*.vercel.app` domain.
3. **Smoke-test the live URL:**
   - `GET https://<your-app>.vercel.app/api/health`
   - `POST https://<your-app>.vercel.app/api/eval/token`
   - `POST https://<your-app>.vercel.app/mcp` (with Bearer token)

---

## Testing & Benchmarks

```bash
npm test                  # 7/7 integration, MCP & security tests
npm run eval -- --local   # 40-intent end-to-end eval (deterministic MCP planner)
npm run eval              # 40-intent end-to-end eval (configured live LLM chain)
```

| Suite | Scenarios | Success Rate | Constraint Violations | Avg MCP Tool Calls | Latency (avg / p50 / p95) |
| --- | ---: | ---: | ---: | ---: | --- |
| Integration & MCP Security | 7 | **7/7 (100%)** | **0** | — | — |
| Local Planner Eval (`evals/results.md`) | 40 | **40/40 (100%)** | **0** | **3.45** | 6 ms / 6 ms / 10 ms |

### Notable Engineering Fixes
- **Fee-aware budget filtering (37/40 → 40/40):** Initial eval runs exceeded `max_total` on tight budgets after adding `₹29` delivery and `5%` GST. Resolved by filtering dish prices using `floor((budget - 29) / 1.05)`.
- **MCP SDK strict error schema compliance:** Omitted `structuredContent` on `isError: true` tool results so strict `@modelcontextprotocol/sdk` clients surface typed error codes cleanly instead of throwing `-32602`.
- **Gemini `thought_signature` & failover resilience:** Preserved `extra_content` across multi-turn tool calls, added `20s` request timeouts, compacted catalog payloads (~55% fewer tokens), and implemented 3-tier automatic provider failover (`gemini → groq → local-planner`).

---

## Repository Structure

```text
├── src/
│   ├── server/       # Express API, SQLite DB, seed, guardrails, auth, MCP server, SSE & Genie agent
│   ├── shared/       # Shared TypeScript types
│   └── web/          # React + Vite frontend & 3D assets (src/web/public/assets/)
├── scripts/eval.ts   # 40-intent evaluation harness
├── tests/            # Automated integration & MCP security tests
├── evals/            # Eval output artifacts (results.json, results.md)
├── docs/screenshots/ # Live application screenshots
├── twiggy_genie_v1/  # Seed dataset (restaurants.json, dishes.json, intents.json)
├── Dockerfile        # Node 24 container for Railway / Fly.io / Docker
├── render.yaml       # Render Blueprint config
├── vercel.json       # Vercel frontend & proxy rewrite config
└── ARCHITECTURE.md   # System diagram & confirmation-flow design notes
```

See [ARCHITECTURE.md](ARCHITECTURE.md) for the full Mermaid architecture diagram, `confirmation_id` state machine, and safety design details.
