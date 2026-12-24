# Twiggy Genie

**AI-native food ordering platform over Model Context Protocol (MCP) — featuring a Commerce API, authenticated remote MCP server, code-enforced safety guardrails, live group orders, and a streaming web concierge.**

![TypeScript](https://img.shields.io/badge/TypeScript-5.8-3178C6?logo=typescript&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=111)
![Node.js](https://img.shields.io/badge/Node.js-24+-339933?logo=node.js&logoColor=white)
![MCP](https://img.shields.io/badge/MCP-Streamable_HTTP-E84C2B)
![Tests](https://img.shields.io/badge/Tests-8%2F8_passing-15803D)
![Eval](https://img.shields.io/badge/Eval-40%2F40_(100%25)-15803D)

Twiggy Genie lets users order food from **any MCP-compatible AI assistant** (Claude Desktop, Cursor, MCP Inspector, or custom agents) or directly through **Genie**, its streaming web concierge — across **120 restaurants** and **3,000 dishes** in **6 Indian cities** (`Bengaluru`, `Mumbai`, `Delhi`, `Hyderabad`, `Chennai`, `Pune`).

### Live Deployment
- **Web App:** https://twiggy-genie-fawn.vercel.app
- **Remote MCP Endpoint:** `https://twiggy-genie-fawn.vercel.app/mcp` *(direct backend: `https://twiggy-genie-zejf.onrender.com/mcp`)*
- **Token API:** `POST https://twiggy-genie-fawn.vercel.app/api/eval/token`
- **Health Check:** https://twiggy-genie-zejf.onrender.com/api/health *(kept warm 24/7 via UptimeRobot)*

![Twiggy Genie — AI-Native Food Ordering Over MCP (Warm Ivory Landing Hero)](docs/screenshots/landing-light.png)

---

## Live Screenshots

All screenshots below are captured directly from the live deployed production site (`https://twiggy-genie-fawn.vercel.app`) in **Warm Ivory** (light) and **Roasted Espresso** (dark) themes:

<table>
  <tr>
    <td width="50%" align="center">
      <img src="docs/screenshots/landing-dark.png" alt="Landing Page — Roasted Espresso Dark Mode" />
      <br /><sub><strong>Landing Page (Dark Mode Preview)</strong> — Roasted Espresso theme &amp; circular View Transitions toggle</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/screenshots/interactive-demo.png" alt="Interactive MCP Trace Preview" />
      <br /><sub><strong>Interactive MCP Preview</strong> — 4 clickable scenarios showing <code>422</code> blocks &amp; confirmation gates</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="docs/screenshots/genie-chat.png" alt="Genie Chat Welcome" />
      <br /><sub><strong>Genie Chat</strong> — <code>⌘K</code> palette, theme toggle, GitHub link &amp; live Gemini concierge</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/screenshots/order-preview.png" alt="Order Preview & Expanded MCP Tool Trace" />
      <br /><sub><strong>Live MCP Trace &amp; Cart Lock</strong> — Expanded tool trace &amp; hydrated <code>conf_…</code> synced across chat &amp; cart</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="docs/screenshots/command-palette.png" alt="Command Palette" />
      <br /><sub><strong>Command Palette (<code>⌘K</code>)</strong> — Keyboard navigation, dark mode toggle &amp; one-click MCP config copy</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/screenshots/browse-menus.png" alt="Browse Menus" />
      <br /><sub><strong>Browse Menus</strong> — Custom filters, shimmer skeletons, ETA &amp; injection shielding</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="docs/screenshots/group-orders.png" alt="Group Orders Hub" />
      <br /><sub><strong>Group Orders Hub</strong> — Start shared links, join by <code>TWG-*</code> code &amp; manage live bags</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/screenshots/group-share.png" alt="Shared Friend Group Order Page" />
      <br /><sub><strong>Shared Friend Link</strong> — Real-time SSE bag with search, Veg filter &amp; item removal</sub>
    </td>
  </tr>
</table>

---

## Key Features

### Commerce API & Real-Time Lifecycle
- **Auth & strict per-user isolation:** Salted `scrypt` password hashing, SHA-256-hashed opaque Bearer sessions in SQLite (`node:sqlite`), and per-user scoping across carts, confirmations, orders, conversations, and hosted group orders.
- **Catalogue & distance-based ETA:** Filter by city, cuisine, veg/Jain status, price, spice level (`0–5`), rating, allergens, and ETA: `prep_minutes + max(5, round(haversine_km * 3.5 + 4))`.
- **Closed-restaurant enforcement:** Venues with `is_open: false` are visibly marked closed and hard-blocked from cart additions, group-order additions, previews, and checkout (`409 RESTAURANT_CLOSED`).
- **Order lifecycle simulator:** Automatically progresses orders `PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED` (cancellable while `PLACED` or `ACCEPTED`) and streams updates over **SSE** with 20s `: ping` proxy keepalives.

### Remote MCP Server (`/mcp`)
- Built with the official **`@modelcontextprotocol/sdk`** using stateless **Streamable HTTP** for reliable compatibility with Claude Desktop, Cursor, MCP Inspector, and HTTP clients.
- Per-user `Authorization: Bearer <token>` authentication (`401` on missing/invalid tokens).
- Typed Zod `inputSchema` and `outputSchema` on every tool:

| Tool | Description |
| --- | --- |
| `search_restaurants` | Filter by city, cuisine, veg/Jain, price, spice (`min_spice` / `max_spice`), ETA, and open status. Returns sanitized descriptions and `top_matching_dish`. |
| `get_menu` | Retrieve restaurant dishes with ETA, allergens, spice level, and per-user safety flags (ignores adjective-only dish queries such as `"spicy"`). |
| `add_to_cart` | Add dishes while hard-enforcing diet, allergen, and closed-restaurant guardrails in code. |
| `view_cart` | Inspect itemized cart, delivery fee, 5% GST, total, ETA, and budget flags. |
| `preview_order` | Lock a SHA-256 `cart_hash` snapshot and issue a single-use, 5-minute `confirmation_id`. |
| `place_order` | Requires a valid, unexpired, unused, user-owned `confirmation_id` matching the current cart hash. Rejects totals above `₹2,000` without `confirm_high_value: true`. |
| `track_order` | Retrieve live status and timestamped history for a user's order. |
| `cancel_order` | Cancel a user's order while `PLACED` or `ACCEPTED`. |
| `update_cart_item` / `clear_cart` / `get_user_context` | Helper tools for multi-turn edits and order-history preference memory. |

### Genie Web App & Group Orders
- **MCP-native agent:** Genie connects directly to `/mcp` via `StreamableHTTPClientTransport` using the user's Bearer token.
- **3-tier automatic LLM failover:** Chains **Gemini** (`gemini-flash-lite-latest` / `gemini-2.5-flash`), **Groq** (`openai/gpt-oss-120b`), **OpenRouter**, or **OpenAI**, with automatic fallback to the built-in **deterministic local MCP planner**.
- **Streaming replies & tool trace:** Live SSE token streaming with an expandable MCP tool-call trace showing per-tool latency, filtered counts, and guardrail blocks.
- **Multi-turn & confirmation discipline:** Handles `"make it two"`, `"swap for something less spicy"`, clarifying questions on ambiguous prompts, preview hydration across reloads, and pinned confirmation cards even when live SSE order events arrive.
- **Group Orders Hub (`Group Orders` tab + `/group/:code`):**
  - Start shareable group orders from any open restaurant in your city (accessible from the top nav, Genie sub-bar, hero chip, cart panel, or restaurant menu).
  - Friends join via `/group/:code` (no login required), search/filter dishes (`Veg Only`), add/remove items live over **SSE**, and persist their name in `localStorage`.
  - Hosts view all hosted groups (`GET /api/group-orders`), copy links, remove items, cancel open links, and import into their cart with full diet/allergen checks (`422 ALL_ITEMS_BLOCKED` keeps the group `OPEN` if every item is unsafe).
- **Extras:** Editorial landing page (`LandingPage.tsx`) with 4-scenario interactive MCP preview, **Light & Dark Mode** (*Warm Ivory* ↔ *Roasted Espresso*) with zero-FOUC bootstrap & circular **View Transitions** ripple toggle, **`⌘K` / `Ctrl+K` Command Palette**, responsive **Mobile Cart Drawer**, shimmer skeleton loaders, one-click **Order Again**, Order-Placed celebration burst, reorder memory (*"Your usual from…"*), floating live SSE toast notifications across tabs, **Hinglish** support, **voice ordering** (Web Speech API mic + live equalizer waveform + TTS toggle), and IST meal-time suggestions.
- **Visual design:** Dual **Warm Ivory** (`#FAF6F0`) & **Roasted Espresso** (`#14100D`) tactile design system with vermilion (`#E84C2B`) and emerald (`#15803D`) accents, `Plus Jakarta Sans`, `JetBrains Mono`, matte-pedestal framing for custom 3D clay illustrations in `src/web/public/assets/`, GitHub repo links, and independent trademark/copyright notices on public pages.

---

## Feature Status

| Area | Requirement | Status | Notes / Verification |
| --- | --- | :---: | --- |
| **Auth & Profile** | Signup, login, isolated per-user profile (address, diet, allergens, budget) | ✅ Done | Salted `scrypt` + SHA-256 opaque Bearer sessions (`tests/integration.test.ts` M1) |
| **Commerce API** | Search filters, Haversine ETA, closed-venue blocking, lifecycle simulator | ✅ Done | `PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`; `R013` blocked `409` |
| **Remote MCP Server** | 8 required tools + 3 helpers, typed Zod schemas, Bearer auth, confirmation gate | ✅ Done | Stateless Streamable HTTP `/mcp`; header-only auth (`401` unauth / `?token=`) |
| **Genie Agent** | Multi-turn edits, clarifying questions, preview before order | ✅ Done | `Gemini → Groq → local planner` failover; `BUG-1` amount-ack parity fixed |
| **Safety Guardrails** | Allergen, diet, > ₹2,000 double-confirm, prompt-injection defense in code | ✅ Done | `422` allergen/diet blocks, `409/410` confirmation locks, 8 poisoned venues sanitized |
| **End-to-End Evals** | ≥ 25 intents with success, violations, tool calls, latency & cost | ✅ Done | 40/40 (`100%`), `0` violations, `3.48` avg tool calls, `6 ms` avg ([evals/results.md](evals/results.md)) |
| **Streaming & Tool Trace** | Live SSE replies with expandable MCP tool-call trace | ✅ Done | `POST /api/chat/stream` + latency & blocked-call pills |
| **Preference Memory** | Reorder suggestions from past orders | ✅ Done | `GET /api/preferences` & `get_user_context` MCP tool (*"Your usual from…"*) |
| **Live Order Tracking** | Real-time status pushed into chat & floating toasts | ✅ Done | `GET /api/events/stream` SSE with 20s `: ping` keepalives |
| **Bonus Extras** | Voice, Hinglish, group orders, IST meal-slot suggestions | ✅ Done | Web Speech mic + waveform + TTS, `/group/:code` live SSE bag, IST greetings |
| **UI & Developer UX** | Landing page, Light/Dark mode, `⌘K` palette, mobile drawer | ✅ Done | Warm Ivory ↔ Roasted Espresso View Transitions toggle, 0 console/HTTP errors |

---

## Safety & Guardrails (Enforced in Code)

| Guardrail | Mechanism | Outcome |
| --- | --- | --- |
| **Allergen protection** | Canonical alias normalization + dish-name fallback checks across all 7 allergens (`peanut`, `tree_nut`, `dairy`, `gluten`, `soy`, `shellfish`, `egg`) | Hard-blocks `add_to_cart`, `preview_order`, `place_order` with `422 ALLERGEN_VIOLATION` + safe alternatives. |
| **Dietary integrity** | Profile-scoped diet checks across API & MCP | `jain` requires `veg` + `jain_friendly: true`; `veg` blocks `egg`/`nonveg`; `eggetarian` blocks `nonveg` (`422 DIET_VIOLATION`). |
| **Confirmation gating** | Atomic SQLite transaction on `order_confirmations` | Rejects missing (`400`), cross-user (`403`), expired (`410`), replayed (`409`), and stale-cart-hash (`409`) confirmation IDs. |
| **High-value orders (`> ₹2,000`)** | `requires_high_value_confirm` flag in preview & order | Blocks `place_order` with `409 HIGH_VALUE_CONFIRMATION_REQUIRED` until explicitly double-confirmed. |
| **Prompt-injection defense** | Read-time sanitizer + `<untrusted_data>` framing + capability limits | Strips embedded instruction attacks from restaurant descriptions, marks `injection_detected: true`, and exposes **no** address-override or auto-approve MCP tools. |

---

## REST & MCP Endpoints

- **Auth & Profile:** `POST /api/auth/signup`, `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`, `PATCH /api/auth/profile`
- **Scoped Token API:** `POST /api/eval/token`
- **Catalogue, Cart & Orders:** `GET /api/restaurants`, `GET /api/restaurants/:id/menu`, `GET/DELETE /api/cart`, `POST/PATCH /api/cart/items`, `POST /api/orders/preview`, `POST/GET /api/orders`, `GET /api/orders/:id`, `POST /api/orders/:id/cancel`, `POST /api/orders/:id/advance`
- **Group Orders:** `GET/POST /api/group-orders`, `GET /api/group-orders/:code`, `POST /api/group-orders/:code/items`, `DELETE /api/group-orders/:code/items/:itemId`, `POST /api/group-orders/:code/cancel`, `POST /api/group-orders/:code/import`, `GET /api/group-orders/:code/stream`
- **Genie Chat & SSE:** `GET/POST /api/chat/conversations`, `GET /api/chat/conversations/:id/messages`, `POST /api/chat`, `POST /api/chat/stream`, `GET /api/events/stream`, `GET /api/preferences`, `GET /api/health`
  - *Multi-turn note:* pass the returned `conversation_id` on subsequent `POST /api/chat` / `/api/chat/stream` calls to preserve `pending_confirmation_id`, edit history, and high-value warning state (omitting it starts a fresh conversation).
- **Remote MCP:** `POST /mcp` (`Authorization: Bearer <token>`)

### Create a Scoped Session Token

```bash
curl -X POST https://twiggy-genie-fawn.vercel.app/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{
    "diet": "veg",
    "allergens": ["peanut"],
    "city": "Bengaluru",
    "budget": 500
  }'
```

### Connect Claude Desktop / Cursor / MCP Inspector

![Developer MCP Setup Panel — 11 Typed Streamable HTTP Tools](docs/screenshots/mcp-setup.png)

Open the Profile drawer (or press `⌘K` → *Copy MCP Config JSON*) in the web app to copy your personal Bearer token and MCP JSON snippet, or use:

```json
{
  "mcpServers": {
    "twiggy-genie": {
      "url": "https://twiggy-genie-fawn.vercel.app/mcp",
      "headers": {
        "Authorization": "Bearer twg_YOUR_TOKEN_HERE"
      }
    }
  }
}
```

```bash
npx @modelcontextprotocol/inspector
# Transport: Streamable HTTP
# URL: https://twiggy-genie-fawn.vercel.app/mcp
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

Open `http://localhost:3001` (or run `npm run dev` for Vite HMR + live server watch mode). Individual build scripts: `npm run build:web` and `npm run build:server`.

### Environment Variables ([.env.example](.env.example))

Copy `.env.example` to `.env` before customizing locally (no secrets are required to run with the built-in local MCP planner):

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `3001` | HTTP server port for REST API, `/mcp`, and static web app |
| `DATABASE_PATH` | `./data/twiggy.db` | SQLite database file path (auto-seeded on first startup) |
| `ORDER_SIMULATOR_INTERVAL_MS` | `15000` | Interval between automatic order-status advances |
| `ENABLE_ORDER_SIMULATOR` | `true` | Toggle background `PLACED → DELIVERED` simulation |
| `CONFIRMATION_TTL_SECONDS` | `300` | Expiry window (5 min) for single-use `confirmation_id` tokens |
| `HIGH_VALUE_THRESHOLD_INR` | `2000` | Order total above which a second explicit confirmation is required |
| `LLM_PROVIDER` | *(auto)* | Optional preferred provider: `groq` \| `gemini` \| `openrouter` \| `openai` |
| `GEMINI_API_KEY` / `GEMINI_MODEL` | `gemini-flash-lite-latest` | Gemini OpenAI-compatible endpoint credentials & model |
| `GROQ_API_KEY` / `GROQ_MODEL` | `openai/gpt-oss-120b` | Groq API credentials & model |
| `OPENROUTER_API_KEY` / `OPENROUTER_MODEL` | `google/gemini-2.5-flash` | OpenRouter API credentials & model |
| `OPENAI_API_KEY` / `LLM_BASE_URL` / `OPENAI_MODEL` | `gpt-4o-mini` | OpenAI or custom OpenAI-compatible LLM endpoint |

### Test Logins & Demo Accounts

No static hardcoded passwords are committed in the repository. To test immediately in an incognito window:

1. **One-click browser demo:** Open https://twiggy-genie-fawn.vercel.app and click **Try Instant Demo** (or **Quick Demo** inside the Sign In modal). This creates a fresh isolated account (`veg`, allergen `peanut`, city `Bengaluru`, budget `₹500`) and logs straight into Genie Chat.
2. **Custom profile signup:** Click **Create Account** to register with any email, password (`≥ 6` chars), city, diet (`veg`, `jain`, `eggetarian`, `nonveg`), allergen exclusions, and default budget.
3. **API / MCP test token:** Mint an isolated Bearer token directly via `POST /api/eval/token` (see [Create a Scoped Session Token](#create-a-scoped-session-token) above).

---

## Production Deployment (24/7 Split Architecture: Vercel + Render)

Because the backend uses persistent SQLite (`node:sqlite`), a background order-status simulator, and long-lived SSE streams, the **backend runs on a persistent Node 24 host (Render)** and the **frontend runs on Vercel** with `/api/*` and `/mcp` proxied cleanly:

- **Frontend (Vercel):** https://twiggy-genie-fawn.vercel.app (configured via [vercel.json](vercel.json) — runs `npm run build:web`, serves `dist/web`, proxies `/api/*` & `/mcp`, handles `/group/:code` SPA fallback)
- **Backend (Render, Node 24):** https://twiggy-genie-zejf.onrender.com (configured via [render.yaml](render.yaml) — runs `npm ci --include=dev && npm run build`, starts `node dist/server/index.js`, health check at `/api/health`)
- **24/7 Uptime:** Kept warm continuously via an **UptimeRobot** HTTP monitor pinging `GET https://twiggy-genie-zejf.onrender.com/api/health` every 10 minutes
- **Alternative Container Deploy:** [Dockerfile](Dockerfile) (`node:24-alpine`) works directly on Railway, Fly.io, or any Docker host

### Verify Live Endpoints
```bash
curl https://twiggy-genie-fawn.vercel.app/api/health
curl -X POST https://twiggy-genie-fawn.vercel.app/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
```

---

## Testing & Benchmarks

```bash
npm test                  # 8/8 integration, MCP, group-order & security tests
npm run eval -- --local   # 40-intent end-to-end eval (deterministic MCP planner)
npm run eval              # 40-intent end-to-end eval (configured live LLM chain)
```

| Suite | Scenarios | Success Rate | Constraint Violations | Avg MCP Tool Calls | Latency (avg / p50 / p95) |
| --- | ---: | ---: | ---: | ---: | --- |
| Integration, Group Orders & MCP Security | 8 | **8/8 (100%)** | **0** | — | — |
| Local Planner Eval ([evals/results.md](evals/results.md)) | 40 | **40/40 (100%)** | **0** | **3.48** | 7 ms / 6 ms / 13 ms |
| Live Production Check (`vercel.app` → `onrender.com`) | 8 | **8/8 (100%)** | **0** | — | — |
| Live Vercel `/mcp` SDK Proxy Audit | 14 | **14/14 (100%)** | **0** | — | — |
| Live Headless Chrome E2E Audit (Light & Dark, Desktop & Mobile) | All views + Group + `⌘K` | **PASS** | **0 console / 0 HTTP errors** | — | — |

### Notable Engineering Fixes
- **Fee-aware budget filtering (37/40 → 40/40):** Tight budgets originally counted only dish price instead of final total (`₹29` delivery + `5%` GST). Fixed with `floor((budget - 29) / 1.05)`.
- **MCP SDK strict error schema compliance:** Omitted `structuredContent` on `isError: true` responses so strict `@modelcontextprotocol/sdk` clients surface typed error codes instead of throwing `-32602`.
- **High-value confirmation phrase parity:** Aligned `isConfirmationMessage()` and `isExplicitHighValueAck()` (with comma normalization) so `"yes, confirm ₹2394"` / `"₹2,394"` completes the 2-step `> ₹2,000` gate consistently while wrong amounts remain blocked.
- **Fail-closed confirmation negation guard:** Tightened `isConfirmationMessage()` and `isExplicitHighValueAck()` to reject negations, contrasts, deferrals, edits, and questions (e.g., `"yes but don't place the order"`) across both the local planner and LLM `place_order` defense-in-depth gate, and expanded `isRejectionMessage()` so declined previews preserve the cart cleanly.
- **Header-only MCP auth & Render build fix:** Restricted `?token=` fallback exclusively to `/api/events/stream` (keeping `/mcp` strictly `Authorization: Bearer <token>`), and added `--include=dev` to Render's `buildCommand` so `vite` and `tsc` are installed under `NODE_ENV=production`.
- **Gemini `thought_signature` & 3-tier failover:** Preserved `extra_content` across multi-turn tool calls, added `20s` timeouts, compacted catalog payloads (~55% fewer tokens), and added `gemini → groq → local-planner` failover with anti-loop guards.
- **State, preview & group-order hardening:** Eliminated duplicate `preview_order` minting from the cart button, hydrated active previews across page reloads, pinned confirmation cards to the latest assistant turn when SSE order events arrive, invalidated stale previews on profile changes or external MCP cart edits, tightened dairy dish-name allergen matching, added `ALL_ITEMS_BLOCKED` protection keeping group orders `OPEN`, expanded ambiguous-intent matching (`"I am hungry"`), and enabled `trust proxy` + 20s SSE keepalives.

---

## AI Usage Log

- **Runtime agent models:** Configured with automatic failover across **Gemini** (`gemini-flash-lite-latest`, OpenAI-compatible endpoint), **Groq** (`openai/gpt-oss-120b`), optional OpenRouter/OpenAI, and the built-in **deterministic local MCP planner** (`local-planner`, zero external LLM calls).
- **Development assistance:** AI coding assistants (Antigravity / Gemini) were used iteratively to scaffold boilerplate, build the dual-theme React UI and interactive landing page, write integration/eval scripts, debug provider-specific edge cases (Gemini `thought_signature`, strict MCP SDK error schemas, `BUG-1` confirmation phrase parity), and run headless Chrome verification.
- **Asset generation:** The 4 matte 3D clay illustrations in `src/web/public/assets/` (`hero-genie-bowl.jpg`, `empty-cart.jpg`, `safe-shield.jpg`, `group-feast.jpg`) were generated via AI image generation.
- **Human verification & deterministic boundaries:** All safety enforcement (diet, allergen, closed-restaurant, confirmation ID, `> ₹2,000` gate, and prompt-injection stripping) lives strictly in server-side TypeScript/SQLite code — never trusted solely to LLM prompts — and is verified by `npm test`, `npm run eval -- --local`, live Vercel → Render probes, and manual browser review.

---

## Repository Structure

```text
├── src/
│   ├── server/
│   │   ├── index.ts          # Express entry point (trust proxy, /mcp, /api, SPA static)
│   │   ├── env.ts            # Config & multi-provider LLM failover chain
│   │   ├── db.ts             # node:sqlite schema & WAL setup
│   │   ├── seed.ts           # Idempotent seeder (R001–R120, D0001–D3000)
│   │   ├── guardrails.ts     # Diet, allergen, ETA, budget & injection sanitizer
│   │   ├── auth.ts           # scrypt hashing & SHA-256 Bearer sessions
│   │   ├── commerce.ts       # Search, menu, cart, confirmations, orders, simulator & groups
│   │   ├── events.ts         # User & group SSE event bus
│   │   ├── mcp.ts            # Streamable HTTP MCP server (/mcp)
│   │   ├── llm.ts            # OpenAI-compatible LLM adapter (thought_signature + timeout)
│   │   ├── agent.ts          # Genie MCP client agent & local deterministic planner
│   │   └── routes.ts         # REST & SSE API routes
│   ├── shared/types.ts       # Shared TypeScript interfaces
│   └── web/
│       ├── App.tsx           # Root router, SSE sync, ⌘K shortcut, reorder & celebrations
│       ├── api.ts            # Typed REST & SSE streaming client
│       ├── index.css         # Warm Ivory / Roasted Espresso dual-theme design system
│       ├── index.html        # Zero-FOUC theme bootstrap, SEO metadata & SVG favicon
│       ├── public/assets/    # Custom 3D matte clay illustrations
│       └── components/       # LandingPage, AuthModal, ChatPane, CartPanel, BrowseView,
│                             # GroupOrdersView, GroupOrderModal, GroupOrderPage, OrderTracker,
│                             # ProfileDrawer, CommandPalette, ThemeToggle, SiteFooter
├── scripts/eval.ts           # 40-intent evaluation harness
├── tests/integration.test.ts # Integration, MCP, guardrail & group-order test suite
├── evals/                    # Eval output artifacts (results.json, results.md)
├── docs/screenshots/         # Fresh live 2x Retina screenshots
├── twiggy_genie_v1/          # Seed JSON dataset (restaurants, dishes, intents)
├── Dockerfile                # Node 24 production container
├── render.yaml               # Render Blueprint config
├── vercel.json               # Vercel frontend build & /api + /mcp proxy config
└── ARCHITECTURE.md           # System diagram & confirmation-flow design notes
```

See [ARCHITECTURE.md](ARCHITECTURE.md) for the Mermaid architecture diagram, `confirmation_id` state machine, and safety design details.
