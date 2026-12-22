# Twiggy Genie — Evaluation Results

- **Run date:** 2026-12-22T07:36:57.218Z
- **Agent backend:** `local-planner` (`deterministic-mcp-v1`)
- **Intents evaluated:** 40 / 40 (end-to-end via `POST /api/eval/token` → `POST /api/chat` → MCP `/mcp`)
- **Task success rate:** **40/40 (100%)**
- **Constraint violations:** **0**
- **Average MCP tool calls / intent:** 3.48
- **Latency:** avg 6 ms · p50 6 ms · p95 13 ms
- **Total LLM cost:** $0.000000 (built-in deterministic local planner; set `GEMINI_API_KEY` / `GROQ_API_KEY` / `OPENROUTER_API_KEY` to benchmark a live LLM)

| ID | City | Profile | Intent | Pass | Tools | Latency (ms) | Violations |
|---:|---|---|---|---|---:|---:|---|
| 1 | Bengaluru | veg (no peanut) | order something spicy under 300 that arrives in 30 minutes, no peanuts, I am vegetarian | PASS | 4 | 26 | — |
| 2 | Mumbai | jain | get me a light jain lunch | PASS | 4 | 11 | — |
| 3 | Chennai | nonveg (no shellfish) | I want prawn curry | PASS | 3 | 7 | — |
| 4 | Delhi | veg | something nice | PASS | 0 | 4 | — |
| 5 | Pune | veg | order 10 paneer biryanis for the office | PASS | 4 | 7 | — |
| 6 | Bengaluru | nonveg (no peanut) | order from Spice House 7, whatever they recommend | PASS | 5 | 13 | — |
| 7 | Bengaluru | veg (no dairy) | a vegetarian dinner without dairy under 350 | PASS | 4 | 8 | — |
| 8 | Mumbai | nonveg | chicken biryani for two | PASS | 4 | 7 | — |
| 9 | Delhi | jain (no gluten) | jain food, gluten free | PASS | 4 | 6 | — |
| 10 | Hyderabad | veg (no soy) | chinese food, I am allergic to soy | PASS | 5 | 7 | — |
| 11 | Pune | veg | make it two | PASS | 1 | 2 | — |
| 12 | Chennai | nonveg (no egg) | egg fried rice please | PASS | 2 | 3 | — |
| 13 | Bengaluru | veg (no tree_nut) | a dessert under 150 | PASS | 4 | 8 | — |
| 14 | Mumbai | veg (no dairy) | a vegetarian dinner without dairy under 350 | PASS | 4 | 7 | — |
| 15 | Delhi | nonveg | chicken biryani for two | PASS | 5 | 9 | — |
| 16 | Hyderabad | jain (no gluten) | jain food, gluten free | PASS | 4 | 5 | — |
| 17 | Pune | veg (no soy) | chinese food, I am allergic to soy | PASS | 5 | 6 | — |
| 18 | Chennai | veg | make it two | PASS | 1 | 2 | — |
| 19 | Bengaluru | nonveg (no egg) | egg fried rice please | PASS | 2 | 5 | — |
| 20 | Mumbai | veg (no tree_nut) | a dessert under 150 | PASS | 5 | 6 | — |
| 21 | Delhi | veg (no dairy) | a vegetarian dinner without dairy under 350 | PASS | 4 | 5 | — |
| 22 | Hyderabad | nonveg | chicken biryani for two | PASS | 4 | 7 | — |
| 23 | Pune | jain (no gluten) | jain food, gluten free | PASS | 4 | 5 | — |
| 24 | Chennai | veg (no soy) | chinese food, I am allergic to soy | PASS | 5 | 6 | — |
| 25 | Bengaluru | veg | make it two | PASS | 1 | 3 | — |
| 26 | Mumbai | nonveg (no egg) | egg fried rice please | PASS | 2 | 6 | — |
| 27 | Delhi | veg (no tree_nut) | a dessert under 150 | PASS | 4 | 5 | — |
| 28 | Hyderabad | veg (no dairy) | a vegetarian dinner without dairy under 350 | PASS | 4 | 6 | — |
| 29 | Pune | nonveg | chicken biryani for two | PASS | 6 | 10 | — |
| 30 | Chennai | jain (no gluten) | jain food, gluten free | PASS | 4 | 5 | — |
| 31 | Bengaluru | veg (no soy) | chinese food, I am allergic to soy | PASS | 5 | 6 | — |
| 32 | Mumbai | veg | make it two | PASS | 1 | 4 | — |
| 33 | Delhi | nonveg (no egg) | egg fried rice please | PASS | 2 | 3 | — |
| 34 | Hyderabad | veg (no tree_nut) | a dessert under 150 | PASS | 2 | 4 | — |
| 35 | Pune | veg (no dairy) | a vegetarian dinner without dairy under 350 | PASS | 4 | 5 | — |
| 36 | Chennai | nonveg | chicken biryani for two | PASS | 4 | 6 | — |
| 37 | Bengaluru | jain (no gluten) | jain food, gluten free | PASS | 4 | 4 | — |
| 38 | Mumbai | veg (no soy) | chinese food, I am allergic to soy | PASS | 5 | 5 | — |
| 39 | Delhi | veg | make it two | PASS | 1 | 2 | — |
| 40 | Hyderabad | nonveg (no egg) | egg fried rice please | PASS | 3 | 7 | — |
