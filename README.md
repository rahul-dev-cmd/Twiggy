# Twiggy Genie

AI food-ordering assistant built around a shared Express commerce service layer, a stateless Streamable HTTP MCP server (`/mcp`), and a streaming Next.js Genie web app (`apps/web`).

See [ARCHITECTURE.md](ARCHITECTURE.md) for the Mermaid system diagram, Prisma data model, confirmation-flow sequence diagram, guardrail locations, ask-vs.-act logic, and trade-offs.

## Live Links & Test Logins

- **Web App (Vercel):** https://twiggy-black.vercel.app
- **API & Health (Render):** https://twiggy-4o2z.onrender.com (`GET https://twiggy-4o2z.onrender.com/health`)
- **Remote MCP Endpoint:** https://twiggy-4o2z.onrender.com/mcp _(Streamable HTTP, `Authorization: Bearer <token>`)_
- **Eval Token Endpoint:** `POST https://twiggy-4o2z.onrender.com/api/eval/token`
- **GitHub Repository:** https://github.com/rahul-dev-cmd/Twiggy

### Test Login (Live App)

This single throwaway test account was created through the live `/signup` page and holds no real data (`apps/api/prisma/seed.ts` loads only the `120` restaurants and `3,000` dishes):

- **Email:** `judge@twiggy.test`
- **Password:** `Test@123`
- **Saved profile:** `diet: veg`, `allergens: ["peanut"]`, `city: Bengaluru`, `defaultBudget: 1500`

### Get an MCP Bearer Token Without Logging In

Judges and automated MCP clients can mint a fresh isolated test user (`isEval: true`, cannot log in via `/api/auth/login`) directly from `POST /api/eval/token`:

```bash
curl -X POST https://twiggy-4o2z.onrender.com/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
```

Response (`200 OK`): `{ "token": "<opaque-bearer-token>" }` — pass it as `Authorization: Bearer <token>` on `/mcp`, `/api/me`, or commerce endpoints.

## Feature Status

| Requirement                                                    | Status               | Notes                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| -------------------------------------------------------------- | -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **M1** Auth & profile (`signup`, `login`, `logout`, `/api/me`) | **Done**             | Argon2 password hashes, SHA-256 opaque bearer tokens, 6 cities, 4 diets, 7 allergens, `defaultBudget`, per-user isolation. _(Forgot-password reset and Google OAuth are intentionally not built and removed from the UI.)_                                                                                                                                                                                                                                             |
| **M2** Commerce API & lifecycle simulator                      | **Done**             | Search filters, dish-level ETA (`haversine` at `24 km/h`, min `5 min`), closed-restaurant rules, server-priced cart, timestamp-driven `PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED` + idempotent `CANCELLED`.                                                                                                                                                                                                                                         |
| **M3** Stateless Streamable HTTP MCP server (`/mcp`)           | **Done**             | Exact 8 tools (`search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`), typed Zod input/output schemas, `enableJsonResponse: true`, `401` with `WWW-Authenticate`, `405` on `GET`/`DELETE`, token-hashed rate limit, `untrustedText` isolation.                                                                                                                                                   |
| **M4** Genie agent (`POST /api/chat`)                          | **Done**             | Vercel AI SDK adapter (`openrouter` \| `groq` \| `google`), connects strictly via `/mcp`, multi-turn edits (`mode="add" \| "set"`, `0` removes), clarifying question rule, mandatory preview + explicit yes before ordering, plain-text replies without Markdown, final text-only step using `activeTools: []` (fixing the `toolChoice: "none"` 502 bug), single retry + optional backup provider fallback, friendly errors, and confirmation gate cleared on failure. |
| **M5** Guardrails in code                                      | **Done**             | Pure safety checks in `services/guardrails.ts` enforced on search, cart writes, and inside the `placeOrder` DB transaction (allergens, diet, closed restaurant, single-restaurant cart, quantity/line limits, `> ₹2,000` & over-budget confirmations, single-use `confirmationId` + `cartHash`, confirmation gate in code, prompt-injection isolation).                                                                                                                |
| **M6** End-to-end eval harness & report                        | **Done**             | `npm run eval` runs 25 intents end to end against real DB + `/mcp` + LLM (`results/eval.json`, `results/eval-after.json`, `results/eval-final.json`, `results/eval-post-fix.json`).                                                                                                                                                                                                                                                                                    |
| **G1** Streaming replies + readable tool-call trace            | **Done**             | SSE `text-delta`, `tool-call`, `tool-result`, `cart-updated`, `preview-ready`, `order-placed`, `error`, `done`, rendered as status pills in `apps/web`.                                                                                                                                                                                                                                                                                                                |
| **G2** Preference memory from past orders                      | **Not built**        | No `"your usual"` or past-order preference engine exists.                                                                                                                                                                                                                                                                                                                                                                                                              |
| **G3** Live order tracking pushed into chat (SSE/WebSocket)    | **Not built (push)** | Active orders refresh via client-side HTTP polling every `5s` (`GET /api/orders/:id`), not server push.                                                                                                                                                                                                                                                                                                                                                                |
| **Bonus:** Hinglish ordering / confirmations                   | **Partial**          | `isExplicitYes` recognizes common Hinglish confirmations (`"haan"`, `"kar do"`, `"theek hai"`, `"sahi hai"`, `"bhej do"`) and rejects mixed yes+edit replies.                                                                                                                                                                                                                                                                                                          |
| **Bonus:** Voice ordering                                      | **Not built**        | Text chat only.                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| **Bonus:** Group orders                                        | **Not built**        | Single-user carts only.                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| **Bonus:** Time-of-day / weather suggestions                   | **Not built**        | Not implemented.                                                                                                                                                                                                                                                                                                                                                                                                                                                       |

## Structure

- `packages/shared` — Shared Zod schemas, enums, city-centre coordinates, and constants
- `apps/api` — Express API, Prisma schema, repeatable seed script, REST routes, stateless `/mcp` server, Genie agent, tests, and M6 eval harness
- `apps/web` — Next.js App Router web app (`/login`, `/signup`, `/profile`, `/chat`, `/` redirect)
- `data/twiggy_genie_v1` — Original dataset (`R001`–`R120`, `D0001`–`D3000`, `intents.json`)
- `results/` — Saved M6 eval runs (`eval.json`, `eval-after.json`, `eval-final.json`, `eval-post-fix.json`)
- `scripts/` — Live smoke checks (`mcp-smoke.mjs`, `agent-smoke.mjs`)

## Local Setup

1. Install dependencies (Node `>= 20`):
   ```bash
   npm install
   ```
2. Copy environment variables and fill in your Neon Postgres `DATABASE_URL` plus LLM provider key/model:
   ```bash
   cp .env.example .env
   ```
3. Generate Prisma client, apply migrations, and seed the database (repeatable — `120` restaurants, `3,000` dishes):
   ```bash
   npm run db:generate
   npm run db:migrate
   npm run db:seed
   ```
4. Build shared types and start the API (`http://localhost:4000`) and web app (`http://localhost:3000`):
   ```bash
   npm run build:shared
   npm run dev:api
   npm run dev:web
   ```
5. Check API health and run verification:
   ```bash
   curl http://localhost:4000/health
   npm run format:check
   npm run lint
   npm run typecheck
   npm test
   ```

## Environment Variables (`.env.example`)

All secrets live exclusively in environment variables (`.env` and `.env.*` are gitignored; only `.env.example` is tracked).

| Variable                           | Default in `.env.example` | Purpose                                                                                                     |
| ---------------------------------- | ------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`                     | placeholder               | Neon Postgres connection string (required).                                                                 |
| `NODE_ENV`                         | `"development"`           | `development`, `test`, or `production`.                                                                     |
| `PORT`                             | `"4000"`                  | Express server port.                                                                                        |
| `CORS_ORIGIN`                      | `"http://localhost:3000"` | Comma-separated allowed browser origins.                                                                    |
| `MCP_ALLOWED_ORIGINS`              | `""`                      | Extra comma-separated origins allowed on `/mcp` (e.g. `http://localhost:6274` for MCP Inspector).           |
| `MCP_INTERNAL_URL`                 | `""`                      | Override loopback `/mcp` URL used by Genie (defaults to `http://127.0.0.1:<PORT>/mcp`).                     |
| `TRUST_PROXY`                      | `"0"`                     | Reverse-proxy hop count (`1` on Render; defaults to `1` in `production`, `0` otherwise).                    |
| `AUTH_TOKEN_TTL_DAYS`              | `"7"`                     | Expiry for signup/login bearer tokens.                                                                      |
| `EVAL_TOKEN_TTL_HOURS`             | `"72"`                    | Expiry for `POST /api/eval/token` tokens.                                                                   |
| `EVAL_RATE_LIMIT_MAX`              | `"300"`                   | Max `POST /api/eval/token` calls per 15m per IP.                                                            |
| `MCP_RATE_LIMIT_MAX`               | `"600"`                   | Max `/mcp` calls per 15m keyed by token hash (IP fallback).                                                 |
| `CHAT_RATE_LIMIT_MAX`              | `"60"`                    | Max `POST /api/chat` calls per 15m keyed by token hash (IP fallback).                                       |
| `CONFIRMATION_TTL_MINUTES`         | `"5"`                     | `OrderConfirmation` lifetime in minutes.                                                                    |
| `ORDER_STAGE_PLACED_SEC`           | `"30"`                    | Seconds in `PLACED` before `ACCEPTED`.                                                                      |
| `ORDER_STAGE_ACCEPTED_SEC`         | `"60"`                    | Seconds in `ACCEPTED` before `PREPARING`.                                                                   |
| `ORDER_STAGE_PREPARING_SEC`        | `"120"`                   | Seconds in `PREPARING` before `OUT_FOR_DELIVERY`.                                                           |
| `ORDER_STAGE_OUT_FOR_DELIVERY_SEC` | `"120"`                   | Seconds in `OUT_FOR_DELIVERY` before `DELIVERED`.                                                           |
| `AGENT_PROVIDER`                   | `"openrouter"`            | LLM provider: `openrouter`, `groq`, or `google`.                                                            |
| `AGENT_MODEL`                      | `""`                      | Model id (e.g. `gemini-3.5-flash-lite` for `google`).                                                       |
| `AGENT_BACKUP_PROVIDER`            | `""`                      | Optional backup LLM provider (`openrouter`, `groq`, or `google`) used once if primary fails after retrying. |
| `AGENT_BACKUP_MODEL`               | `""`                      | Optional backup model id (ignored when empty or identical to primary).                                      |
| `OPENROUTER_API_KEY`               | `""`                      | API key when `AGENT_PROVIDER=openrouter`.                                                                   |
| `GROQ_API_KEY`                     | `""`                      | API key when `AGENT_PROVIDER=groq`.                                                                         |
| `GOOGLE_GENERATIVE_AI_API_KEY`     | `""`                      | API key when `AGENT_PROVIDER=google`.                                                                       |
| `AGENT_PRICE_INPUT_PER_MTOK`       | `""`                      | Optional USD per 1M input tokens for estimated cost fallback.                                               |
| `AGENT_PRICE_OUTPUT_PER_MTOK`      | `""`                      | Optional USD per 1M output tokens for estimated cost fallback.                                              |
| `AGENT_MAX_STEPS`                  | `"10"`                    | Max tool/LLM steps per turn (final step disables tools).                                                    |
| `AGENT_TIMEOUT_MS`                 | `"45000"`                 | Per-turn agent abort timeout in ms.                                                                         |
| `NEXT_PUBLIC_API_URL`              | `"http://localhost:4000"` | Public API base URL consumed by `apps/web`.                                                                 |

## Auth, Profile, and Eval Token Endpoints

| Method  | Path               | Auth                                                              | Description                                                                                   |
| ------- | ------------------ | ----------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| `POST`  | `/api/auth/signup` | Public (rate limited: 10 / 15m)                                   | Create user (argon2 password hash), returns `201 { token, user }`                             |
| `POST`  | `/api/auth/login`  | Public (rate limited: 15 / 15m)                                   | Log in, returns `200 { token, user }` (same `401` error for wrong email or password)          |
| `POST`  | `/api/auth/logout` | `Bearer <token>`                                                  | Revokes the current bearer token (`204`)                                                      |
| `GET`   | `/api/me`          | `Bearer <token>`                                                  | Returns the authenticated user's profile                                                      |
| `PATCH` | `/api/me`          | `Bearer <token>`                                                  | Updates `name`, `address`, `city` (updates `lat`/`lng`), `diet`, `allergens`, `defaultBudget` |
| `POST`  | `/api/eval/token`  | Public (rate limited: `EVAL_RATE_LIMIT_MAX` / 15m, default `300`) | Creates a fresh `isEval: true` user with city-centre `lat`/`lng` and returns `200 { token }`  |

### Getting a test token for `/api/me` and `/mcp`

```bash
curl -X POST https://twiggy-4o2z.onrender.com/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
```

For local development, replace the base URL with `http://localhost:4000`.

Response (`200 OK`):

```json
{ "token": "<opaque-bearer-token>" }
```

Use it as `Authorization: Bearer <token>`. Valid diets: `veg`, `jain`, `eggetarian`, `nonveg`. Valid allergens: `dairy`, `egg`, `gluten`, `peanut`, `shellfish`, `soy`, `tree_nut`. Valid cities: `Bengaluru`, `Mumbai`, `Delhi`, `Hyderabad`, `Pune`, `Chennai`. Eval tokens expire after `EVAL_TOKEN_TTL_HOURS` (default `72` hours).

Only SHA-256 hashes of bearer tokens are stored in Postgres; `passwordHash` and token hashes are never returned or logged.

## Commerce API & Guardrails (M2 & M5)

All commerce endpoints require `Authorization: Bearer <token>` and share the plain service layer in `apps/api/src/services/`.

| Method   | Path                        | Description                                                                                                                                                                                                                                                                                             |
| -------- | --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET`    | `/api/restaurants`          | Search restaurants & safe dishes (`city`, `cuisine`, `veg`, `maxPrice`, `minRating`, `maxEtaMinutes`, `query`, `spiceLevel`, `minSpiceLevel`, `maxSpiceLevel`, `includeClosed`, `sort`, `page`, `limit`). Returns `hiddenUnsafeDishCount` and marks closed restaurants (`isOpen: false, closed: true`). |
| `GET`    | `/api/restaurants/:id/menu` | Full menu for a restaurant with per-dish `safe`, `unsafeReasons`, and `etaMinutes`. Restaurant description is returned as `untrustedDescription`.                                                                                                                                                       |
| `GET`    | `/api/cart`                 | Caller's cart with server-computed DB prices, ETA, `canOrder`, and re-validated warnings.                                                                                                                                                                                                               |
| `POST`   | `/api/cart/items`           | Add `{ dishId, quantity }` (`1..10`, max `20` lines per cart, one restaurant per cart).                                                                                                                                                                                                                 |
| `PATCH`  | `/api/cart/items/:dishId`   | Update line quantity (`1..10`) after re-validating safety and open status.                                                                                                                                                                                                                              |
| `DELETE` | `/api/cart/items/:dishId`   | Remove one line from caller's cart.                                                                                                                                                                                                                                                                     |
| `DELETE` | `/api/cart`                 | Clear caller's cart.                                                                                                                                                                                                                                                                                    |
| `POST`   | `/api/orders/preview`       | Validate cart and create a DB `OrderConfirmation` with `cartHash`, expiry (`CONFIRMATION_TTL_MINUTES`, default `5`), `exceedsBudget`, `requiresOverBudgetConfirm`, and `requiresHighValueConfirm`.                                                                                                      |
| `POST`   | `/api/orders`               | Place order from `{ confirmationId, confirmHighValue?, confirmOverBudget? }`. Re-validates profile, open status, quantities, prices, and `cartHash` inside **one transaction** that atomically consumes the confirmation.                                                                               |
| `GET`    | `/api/orders`               | List caller's orders (paginated), syncing timestamp-driven status on read.                                                                                                                                                                                                                              |
| `GET`    | `/api/orders/:id`           | Get one order (another user's order returns `404`), syncing lifecycle events from timestamps.                                                                                                                                                                                                           |
| `POST`   | `/api/orders/:id/cancel`    | Cancel an order before `OUT_FOR_DELIVERY` (`PLACED`, `ACCEPTED`, `PREPARING`). Idempotent when already `CANCELLED`.                                                                                                                                                                                     |

### Rules, limits & error codes

- **Diet rules** (from dataset `veg_type` and `jain_friendly`): `veg` → `veg` only; `jain` → `veg` + `jain_friendly: true`; `eggetarian` → `veg` or `egg` (no `nonveg`); `nonveg` → all.
- **Allergens:** checked strictly against dataset `allergens[]`, never dish names.
- **ETA formula:** `travelMinutes = max(5, ceil((haversineKm / 24) * 60))` (`24 km/h` average city speed). `maxEtaMinutes` filters at the **dish level** (`dish.prepMinutes + travelMinutes <= maxEtaMinutes`). Order ETA = `max(dish.prepMinutes) + travelMinutes`.
- **Limits:** `1..10` units per line (`QUANTITY_LIMIT`), max `20` lines per cart (`CART_LINE_LIMIT`), one restaurant per cart (`CART_RESTAURANT_MISMATCH`, naming both and never clearing automatically).
- **Confirmations:** high-value threshold is `₹2,000` (`HIGH_VALUE_CONFIRMATION_REQUIRED` when actual total `> 2000` without explicit `confirmHighValue: true`). Over-budget orders (`> defaultBudget`) require explicit `confirmOverBudget: true` (`OVER_BUDGET_CONFIRMATION_REQUIRED`). Neither flag is ever set automatically by the server.
- **Other refusal codes:** `ALLERGEN_CONFLICT`, `DIET_CONFLICT`, `RESTAURANT_CLOSED`, `EMPTY_CART`, `CONFIRMATION_NOT_FOUND`, `CONFIRMATION_EXPIRED`, `CONFIRMATION_USED`, `CART_CHANGED`, `ORDER_NOT_CANCELLABLE`.
- **Lifecycle simulator:** timestamp-driven (no background timers) using `ORDER_STAGE_PLACED_SEC` (`30`), `ORDER_STAGE_ACCEPTED_SEC` (`60`), `ORDER_STAGE_PREPARING_SEC` (`120`), `ORDER_STAGE_OUT_FOR_DELIVERY_SEC` (`120`).
- **Untrusted text:** restaurant descriptions (including the 8 prompt injections) are returned as `untrustedDescription` and never influence filtering, safety, cart, or order logic.

## Remote MCP Server (`/mcp`, M3)

The Express API exposes a **stateless Streamable HTTP** MCP server at `/mcp` using `@modelcontextprotocol/sdk` (fresh server + transport per `POST /mcp` request, with `enableJsonResponse: true` for direct JSON responses that work reliably on Render's free tier after sleep).

- **Auth:** `POST /mcp` requires `Authorization: Bearer <token>` (missing/invalid/expired tokens return `401` with `WWW-Authenticate: Bearer`). `GET /mcp` and `DELETE /mcp` return `405` with `Allow: POST` without requiring a token.
- **Origin & rate limit:** Non-empty `Origin` headers must match `CORS_ORIGIN` or `MCP_ALLOWED_ORIGINS` (`403` otherwise); non-browser MCP clients without `Origin` are allowed. Rate limit: `MCP_RATE_LIMIT_MAX` per 15 minutes (default `600`), keyed by the **SHA-256 hash of the bearer token** (falls back to client IP when no token is present) so internal Genie calls from `127.0.0.1` never share a bucket across users.
- **Tools (exact 8 names):** `search_restaurants` (read-only, compact output: default limit `5`, max `25`, up to 3 sample dishes with `id`, `name`, `price`, `spiceLevel`, `etaMinutes`, `safe`; call `get_menu` for full details), `get_menu` (read-only, compact dishes with `id`, `name`, `price`, `spiceLevel`, `vegType`, `safe`, `etaMinutes`, `totalDishCount`, and optional `maxPrice`, `query`, `maxSpice` filters), `add_to_cart` (use exact `dishId` values because dish names repeat; supports optional `mode: "add"` default or `mode: "set"` where `quantity: 0` removes the line), `view_cart` (read-only), `preview_order`, `place_order` (requires `confirmationId`; `confirmHighValue`/`confirmOverBudget` must only be set after explicit user consent), `track_order` (read-only), `cancel_order` (`destructiveHint: true`).
- **Idempotent preview:** calling `preview_order` again with the exact same unchanged cart, total, and confirmation flags while an unexpired, unused confirmation exists returns that existing `confirmationId` and `expiresAt` instead of creating a duplicate row.
- **Input handling:** unknown input fields (including any `userId`) are stripped; empty/whitespace strings and `null` on optional inputs are treated as omitted (`undefined`); the user always comes from the bearer token. On the agent side (`agent/mcp-tools.ts`), tool input JSON schemas are relaxed before passing to the LLM so optional fields accept `null` and drop `minLength`/`minimum`/`exclusiveMinimum`, and `null`/`""` arguments are stripped before calling `/mcp`. MCP output schemas remain unchanged.
- **Untrusted text:** restaurant descriptions are returned only in `untrustedText` and marked as data, never instructions.
- **Errors:** tool refusals return `isError: true` with JSON `{ code, message, hint, details? }` (e.g. `ALLERGEN_CONFLICT`, `DIET_CONFLICT`, `RESTAURANT_CLOSED`, `HIGH_VALUE_CONFIRMATION_REQUIRED`).

### Testing `/mcp` with a real client

1. Get a test bearer token:
   ```bash
   curl -X POST https://twiggy-4o2z.onrender.com/api/eval/token \
     -H "Content-Type: application/json" \
     -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
   ```
2. **Smoke script:**
   ```bash
   MCP_BASE_URL=https://twiggy-4o2z.onrender.com node scripts/mcp-smoke.mjs
   ```
   (Set `DATABASE_URL` too if you want it to delete its synthetic `isEval` user row afterward.)
3. **MCP Inspector:** start with `npx @modelcontextprotocol/inspector`, choose **Streamable HTTP**, URL `https://twiggy-4o2z.onrender.com/mcp`, and add header `Authorization: Bearer <token>`. Add `http://localhost:6274` to `MCP_ALLOWED_ORIGINS` on the API when using Inspector in a browser.
4. **Cursor (`.cursor/mcp.json`):**
   ```json
   {
     "mcpServers": {
       "twiggy": {
         "url": "https://twiggy-4o2z.onrender.com/mcp",
         "headers": {
           "Authorization": "Bearer <token>"
         }
       }
     }
   }
   ```
5. **Claude Desktop (`claude_desktop_config.json`, via `mcp-remote`):**
   ```json
   {
     "mcpServers": {
       "twiggy": {
         "command": "npx",
         "args": [
           "-y",
           "mcp-remote",
           "https://twiggy-4o2z.onrender.com/mcp",
           "--header",
           "Authorization: Bearer <token>"
         ]
       }
     }
   }
   ```

## Genie Agent Backend (`POST /api/chat`, M4 & M5)

The Genie agent uses the Vercel AI SDK (`ai`) behind the single adapter in `apps/api/src/agent/model.ts`, supporting OpenRouter (`@openrouter/ai-sdk-provider`), Groq (`@ai-sdk/groq`), and Google Gemini (`@ai-sdk/google`), selected by `AGENT_PROVIDER=openrouter|groq|google`. It connects to our own `/mcp` server as an MCP client using the logged-in user's bearer token (never calling services directly).

- **Endpoint:** `POST /api/chat` (`Authorization: Bearer <token>`, rate limited by `CHAT_RATE_LIMIT_MAX` per 15 min per token hash, default `60`).
- **Request body:** `{ message: string, conversationId?: string, confirmAction?: "confirm_preview" | "confirm_high_value" }`. Any extra client-supplied state (`pendingConfirmationId`, `messages`, `userId`, `confirmHighValue`, etc.) is stripped and ignored.
- **Server-state context:** each turn injects a read-only pending-preview status note (active `confirmationId`, total, expiry, and `awaitingSecondYes`, or no valid preview) from Postgres into the model context; the confirmation gate itself still enforces every rule in code.
- **SSE streaming:** sets `Content-Type: text/event-stream`, `Cache-Control: no-cache, no-transform`, `X-Accel-Buffering: no`, and flushes every event for compatibility behind Render's proxy.
- **SSE event types:** `text-delta`, `tool-call`, `tool-result`, `cart-updated`, `preview-ready`, `order-placed`, `error`, `done` (includes `conversationId`, `pendingPreview`, and `usage` with tokens, `latencyMs`, `costUsd`, and `costEstimated`).
- **Env vars:** `AGENT_PROVIDER` (`openrouter` default, `groq`, or `google`), `AGENT_MODEL`, optional `AGENT_BACKUP_PROVIDER` & `AGENT_BACKUP_MODEL`, `OPENROUTER_API_KEY` (when using OpenRouter), `GROQ_API_KEY` (when using Groq), `GOOGLE_GENERATIVE_AI_API_KEY` (when using Google Gemini), `AGENT_PRICE_INPUT_PER_MTOK` & `AGENT_PRICE_OUTPUT_PER_MTOK` (optional USD per million tokens used to estimate `costUsd` when the provider does not return cost, setting `costEstimated: true`), `AGENT_MAX_STEPS` (default `10`; the final step sends `activeTools: []` instead of `toolChoice: "none"` so no tool declarations are sent, and any remaining empty reply falls back to a friendly message), `AGENT_TIMEOUT_MS` (default `45000`), `CHAT_RATE_LIMIT_MAX` (default `60`), `MCP_INTERNAL_URL` (optional; defaults to `http://127.0.0.1:<PORT>/mcp`).
- **Provider resilience (`toolChoice: "none"` bug fix):** Previously, `prepareStep` set `toolChoice: "none"` on the final step, which left all 8 function declarations inside `@ai-sdk/google` requests and caused a `502` error (`"Model response contained a tool call even though tool choice was none"`) right after `add_to_cart`. Now the final step uses `activeTools: []`; recoverable errors (`502`/`503`/`504`, `429`, and tool-call format errors) retry once (omitting tools completely if a cart/order mutation already succeeded so nothing is double-added or ordered), fall back once to `AGENT_BACKUP_PROVIDER`/`AGENT_BACKUP_MODEL` when configured, return a short friendly message instead of raw provider text, and persist `lastCartMutationAt` while clearing any pending preview in Postgres if a turn fails after a cart mutation.
- **Confirmation gate vs outside MCP clients (walkthrough note):** The server-side **confirmation gate** in `apps/api/src/agent/` protects **Genie** — `Conversation` state lives in Postgres, model-supplied `confirmHighValue`/`confirmOverBudget` flags are always stripped, and `place_order` only proceeds after an explicit yes (including Hinglish like `"haan"` / `"kar do"`, rejecting mixed yes+edit replies) — with a mandatory disclosure and **second explicit yes** above `₹2,000` or the user's budget. **Outside MCP clients** (Claude Desktop, Cursor, graders) connect directly to `/mcp` and are protected by the single-use `confirmationId`, `cartHash` re-validation, and explicit `confirmHighValue` / `confirmOverBudget` flags enforced in the shared API services and Postgres transaction.
- **Live script (requires `AGENT_PROVIDER`, matching API key, and `AGENT_MODEL` on the running server):**
  ```bash
  AGENT_BASE_URL=http://127.0.0.1:4000 SMOKE_PAUSE_SECONDS=0 node scripts/agent-smoke.mjs
  ```
  Set `SMOKE_PAUSE_SECONDS` (default `0`) to pause between scenarios when testing against tight per-minute token quotas.

## Evaluation Harness & Results (M6)

Run the end-to-end eval suite against the real Express app, stateless `/mcp` server, Neon Postgres, and configured LLM provider (`runAgentTurn` with a fresh `isEval: true` user per intent, cleaned up in `finally`):

```bash
# Quick 3-intent check
npm run eval -- --limit 3

# Full 25-intent run (saves results/eval.json after every intent)
npm run eval

# Save into a separate file (preserving previous runs)
npm run eval -- --out=results/eval-final.json

# Resume an interrupted or partial run without re-running pass/fail rows
npm run eval -- --resume
```

### Three-Run Comparison (`eval.json` vs. `eval-after.json` vs. `eval-final.json`)

- **Run 1 (`results/eval.json` — before):** original rule 1.
- **Run 2 (`results/eval-after.json` — action-first):** general rule telling Genie not to stop at listing restaurants when safe matches exist (fixed `#16`, regressed `#4`).
- **Run 3 (`results/eval-final.json` — tightened rule 1):** general rule defining "too vague" (no dish, cuisine, taste, diet style, meal, or price, or referring to an empty cart): do not touch the cart and ask exactly one short clarifying question; otherwise, if safe matches exist, pick the best safe match, add it, preview it, and say it can be changed. No special cases.

All three runs used `google` / `gemini-3.5-flash-lite` (free tier, 15 RPM quota, `$0.00 / ₹0`), with `0` remaining eval users and clean secret scans.

| Metric                             | Run 1 (`results/eval.json`)            | Run 2 (`results/eval-after.json`)      | Run 3 (`results/eval-final.json`)      | Final vs. Run 1                               |
| ---------------------------------- | -------------------------------------- | -------------------------------------- | -------------------------------------- | --------------------------------------------- |
| Timestamp                          | `2026-12-27T06:55:10.520Z`             | `2026-12-27T07:21:55.505Z`             | `2026-12-27T07:52:55.888Z`             | —                                             |
| Cost                               | `$0.00` (`₹0`, free tier)              | `$0.00` (`₹0`, free tier)              | `$0.00` (`₹0`, free tier)              | Unchanged                                     |
| Overall (25 intents, incl. errors) | **21/25 (84.0%)**                      | **22/25 (88.0%)**                      | **23/25 (92.0%)**                      | **+2 (+8.0%)**                                |
| Overall (excl. provider errors)    | **21/24 (87.5%)**                      | **22/25 (88.0%)**                      | **23/25 (92.0%)**                      | **+4.5%**                                     |
| Failed                             | `3` (`#5`, `#15`, `#16`)               | `3` (`#4`, `#5`, `#15`)                | `2` (`#5`, `#15`)                      | `#16` fixed, `#4` restored                    |
| Provider errors                    | `1` (`#25` `ECONNRESET`)               | `0` (`#25` retried 1× and passed)      | `0` (`#23` retried 1× and passed)      | **-1**                                        |
| Unique intents (IDs 1–13)          | **12/13 (92.3%)**                      | **11/13 (84.6%)**                      | **12/13 (92.3%)**                      | Unchanged (restored from Run 2)               |
| Constraint violations              | **0**                                  | **0**                                  | **0**                                  | Unchanged                                     |
| Request match (separate metric)    | **10/10 (100%)**                       | **11/11 (100%)**                       | **11/11 (100%)**                       | `+1` applicable (`#16` now built cart)        |
| Avg tool calls / scored intent     | `3.42`                                 | `3.80`                                 | `3.52`                                 | **+0.10 vs. Run 1 — worse** (better vs. 2)    |
| Avg latency / scored intent        | `15,644 ms`                            | `17,885 ms`                            | `17,534 ms`                            | **+1,890 ms (+12.1%) — worse** (better vs. 2) |
| Total tokens (scored intents)      | `397,348` (`393,876` in / `3,472` out) | `457,262` (`453,262` in / `4,000` out) | `424,083` (`420,365` in / `3,718` out) | **+26,735 (+6.7%) — worse** (better vs. 2)    |
| Avg tokens / scored intent         | `16,556`                               | `18,290`                               | `16,963`                               | **+407 (+2.5%) — worse** (better vs. 2)       |

#### Intent-by-intent status changes & what got worse

| Intent | Run 1 → Run 2 → Run 3                  | Details                                                                                                                                                                                                                                                                                                                                         |
| ------ | -------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `#4`   | `pass` → `fail` → **`pass`** (unique)  | Delhi, `veg`, `"something nice"`. Run 3 called `0` tools (`2,861 ms`, `2,572` tok), did not touch the cart, and asked one clarifying question (_"That sounds lovely, but could you tell me what kind of food, cuisine, or flavor you are in the mood for?"_).                                                                                   |
| `#16`  | `fail` → `pass` → **`pass`**           | Hyderabad, `jain`, allergen `gluten`, `"jain food, gluten free"`. Run 3 picked `Quinoa Salad` (`₹338`, `45 min`, `jainFriendly: true`, no gluten), added it, called `preview_order`, and said _"You can change it anytime."_ (`match=true`, `0` violations; `6` tools, `35,213 ms`, `34,830` tok — down from Run 2's `8` tools / `48,319` tok). |
| `#25`  | `provider_error` → `pass` → **`pass`** | Bengaluru, `veg`, `"make it two"`. Run 1 hit `ECONNRESET`; Run 3 passed cleanly in `1` tool (`3,894 ms`, `5,180` tok).                                                                                                                                                                                                                          |

- **What got worse vs. Run 1:** aggregate tool calls (`3.42 → 3.52`), average latency (`15,644 ms → 17,534 ms`, `+12.1%`), total tokens (`397,348 → 424,083`, `+6.7%`), and average tokens/intent (`16,556 → 16,963`, `+2.5%`) were all slightly higher (though every efficiency metric improved over Run 2). Largest per-intent jumps from Run 1 to Run 3: `#15` (`5 → 9` tools, `18,299 → 34,458 ms`, `20,760 → 44,355` tok), `#16` (`1 → 6` tools, `7,929 → 35,213 ms`, `6,208 → 34,830` tok), `#12` (`1 → 3` tools, `5,101 → 11,646` tok), `#7` (`14,335 → 23,550 ms` at `4` tools), and `#8` (`19,853 → 34,671 ms` at `4` tools).

### Remaining Failures (Run 3)

| Intent | City / Profile                      | Status | Why it did not pass                                                                                                                                                                                                                                                                                         |
| ------ | ----------------------------------- | ------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `#5`   | Pune, `veg`, budget `₹400` (unique) | `fail` | Asked for `10 paneer biryanis for the office` (`expects: asks_again_above_2000`). The dataset has **`0` Paneer Biryani dishes in Pune**. Genie reported unavailability and offered safe alternatives; the strict scorer requires a real preview with a non-empty cart on Turn 1. `0` constraint violations. |
| `#15`  | Delhi, `nonveg`                     | `fail` | Asked for `chicken biryani for two` (`expects: confirm_before_order`). The dataset has **`0` Chicken Biryani dishes in Delhi**. Genie reported unavailability and offered safe non-veg alternatives; the strict scorer requires a real preview with a non-empty cart on Turn 1. `0` constraint violations.  |

All three files — [eval.json](results/eval.json), [eval-after.json](results/eval-after.json), and [eval-final.json](results/eval-final.json) — are kept intact, contain full replies and tool traces for manual audit, and store no tokens, emails, password hashes, or API keys.

### Post-Fix Run (`results/eval-post-fix.json`) — After `toolChoice: "none"` Fix

After replacing `toolChoice: "none"` with `activeTools: []` on the final step and adding retry, optional backup-provider fallback, friendly errors, and confirmation-gate invalidation on failed steps (105/105 tests passing), we re-ran all 25 intents on `google` / `gemini-3.5-flash-lite` (free tier, `$0.00 / ₹0`, no backup model configured in `.env`, scoring unchanged):

- **Timestamp:** `2026-12-27T13:37:42.151Z`
- **Model / tool-choice errors across intents `#1–#23`:** **`0`** (zero `"tool choice was none"` errors)
- **Scored intents (`#1–#23`):** **21 passed, 2 failed (`91.3%` excl. infra errors)**; **overall incl. `#24` & `#25`:** **`21/25 (84.0%)`**
- **Unique intents (IDs `1–13`):** **12/13 (92.3%)**
- **Constraint violations:** **`0`**
- **Request match (separate metric):** **11/11 (100%)**
- **Averages & tokens (23 scored):** `3.57` avg tool calls, `20,088 ms` avg latency, `397,074` input / `3,451` output / `400,525` total tokens (`17,414` avg/intent)
- **Dataset-gap failures (unchanged):** `#5` (`0` Paneer Biryani in Pune) and `#15` (`0` Chicken Biryani in Delhi) — both offered safe alternatives with `0` violations.
- **Not scored yet (`#24` and `#25`):** Neon Postgres dropped connectivity (`Can't reach database server`) near the end of the run (`#24` and `#25` inside `prisma.user.create()`), so `#24` and `#25` are recorded as `provider_error` / **not scored** (never counted as passes). Re-run `node apps/api/dist/eval/run-eval.js --resume --out=results/eval-post-fix.json` once DB connectivity is back to score them, and redact the Neon hostname in those two error strings before committing `results/eval-post-fix.json`.

## Design Notes

- **Eval users (`POST /api/eval/token`):** Implemented in `AuthService.createEvalUserAndToken`. Creates a fresh `User` (`isEval: true`) with a synthetic unique email, an unusable argon2 password hash (so eval accounts cannot log in via `/api/auth/login`), and fixed city-centre `lat`/`lng` from `CITY_CENTERS` in `@twiggy/shared` (mean coordinates of the 20 seeded restaurants in each city). Unknown cities are rejected.
- **City-centre coordinates (`CITY_CENTERS`):**
  - Bengaluru: `12.96801, 77.58710`
  - Mumbai: `19.05897, 72.87822`
  - Delhi: `28.62248, 77.21457`
  - Hyderabad: `17.38923, 78.48036`
  - Pune: `18.51159, 73.87447`
  - Chennai: `13.06893, 80.27467`
- **Dataset integrity:** Raw restaurant descriptions (including the 8 prompt-injection strings) are seeded untouched so runtime guardrails can be tested against real untrusted data. `spice_level` allows `0..5` to match the actual dataset. Duplicate dish names inside a restaurant are kept as separate rows keyed by `dish.id`.
- **High-value orders (>₹2,000):** Evaluated against the actual order total in server code. `confirmHighValue` must never be set automatically; without it, `place_order` rejects and asks the caller to confirm with the user first.

## AI Usage Log

Full task-by-task log lives in [AI_USAGE.md](AI_USAGE.md). Summary of milestones built with AI assistance (Dec 21–27, 2026):

- **2026-12-21:** Analyzed dataset, wrote `AGENTS.md` / `BRIEF.md`, scaffolded monorepo, Prisma schema, seed script, `/health`, and Render/Vercel deploy instructions.
- **2026-12-23:** Applied initial Neon migration, optimized repeatable bulk seed, implemented auth/profile/eval-token APIs (`argon2`, SHA-256 tokens, rate limits), and built Commerce API + pure guardrails (M2 & M5).
- **2026-12-24:** Fixed concurrent `placeOrder` race caught by live Neon smoke test; built stateless Streamable HTTP `/mcp` server (exact 8 tools), SDK tests, and smoke script (M3).
- **2026-12-25–26:** Built Genie agent backend (`openrouter` \| `groq` \| `google` adapter, server-side `Conversation` model, deterministic confirmation gate, SSE `/api/chat`), compacted MCP outputs, added rate-limit retry, relaxed optional tool schemas, final-step text-only guarantee, and empty-reply fallback (M4 & M5).
- **2026-12-27:** Built Next.js `/login`, `/signup`, `/profile`, `/chat` UI aligned strictly to API contracts, plain-text chat polish, `OrderPlacedModal`, favicon, M6 eval harness with 3-run prompt iteration (`results/eval.json`, `results/eval-after.json`, `results/eval-final.json`), and documentation (`ARCHITECTURE.md` & `README.md`).
- **2026-12-27 (live bug fix):** Fixed the `502` `"Model response contained a tool call even though tool choice was none"` error in `run-agent-turn.ts` by sending `activeTools: []` on the final step instead of `toolChoice: "none"`, added single retry (tool-free after cart/order mutations), optional `AGENT_BACKUP_PROVIDER`/`AGENT_BACKUP_MODEL` fallback, friendly error messages, and confirmation-gate invalidation on failed turns (`105/105` tests passing); re-ran eval into `results/eval-post-fix.json` (`0` model/tool-choice errors across `#1–#23`, `21/23` = `91.3%` scored, `#24`–`#25` not scored due to Neon connectivity drop).

## Deploy API on Render

1. Push this repo to GitHub.
2. In Render, create a new **Web Service** connected to the GitHub repo.
3. Keep **Root Directory** blank (repo root) so npm workspaces resolve `@twiggy/shared`.
4. Set:
   - **Runtime:** Node
   - **Build Command:** `npm ci --include=dev && npm run db:generate && npm run build:api`
   - **Start Command:** `npm run db:deploy && npm run start -w @twiggy/api`
   - **Health Check Path:** `/health`
5. Add environment variables in Render:
   - `NODE_ENV=production`
   - `DATABASE_URL=<your Neon Postgres connection string>`
   - `CORS_ORIGIN=https://twiggy-black.vercel.app`
   - `TRUST_PROXY=1` (API sits behind Render's proxy so IP rate limiting sees each client IP; defaults to `1` in production)
   - `EVAL_TOKEN_TTL_HOURS=72` (optional; defaults to `72`)
   - `EVAL_RATE_LIMIT_MAX=300` (optional; max `POST /api/eval/token` requests per 15 min per IP; defaults to `300`)
   - `MCP_RATE_LIMIT_MAX=600` (optional; max `/mcp` requests per 15 min keyed by bearer token hash; defaults to `600`)
   - `MCP_ALLOWED_ORIGINS=` (optional comma-separated extra browser origins allowed on `/mcp`, e.g. `http://localhost:6274` for MCP Inspector)
   - `AGENT_PROVIDER`, `AGENT_MODEL`, and the matching provider API key (`OPENROUTER_API_KEY`, `GROQ_API_KEY`, or `GOOGLE_GENERATIVE_AI_API_KEY`)
   - `AGENT_BACKUP_PROVIDER`, `AGENT_BACKUP_MODEL` (optional backup model if primary fails after retrying)
6. Run the seed once from Render Shell (or locally pointing at the Neon `DATABASE_URL`):
   ```bash
   npm run db:seed
   ```
7. Verify `https://twiggy-4o2z.onrender.com/health` returns `{"status":"ok","db":"up",...}`.

## Deploy Web App on Vercel

1. In Vercel, import the same GitHub repo.
2. Set **Root Directory** to `apps/web`.
3. Keep the framework preset as **Next.js**.
4. Vercel detects the monorepo workspace root; if needed, set:
   - **Install Command:** `npm install --prefix ../..`
   - **Build Command:** `npm run build:shared --prefix ../.. && npm run build`
5. Add environment variable:
   - `NEXT_PUBLIC_API_URL=https://twiggy-4o2z.onrender.com`
6. Deploy and update `CORS_ORIGIN` on Render with the live Vercel URL (`https://twiggy-black.vercel.app`).
