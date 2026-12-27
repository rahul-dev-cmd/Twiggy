# Twiggy Genie — Architecture

Everything in this document reflects the implemented code in this repository. No unimplemented features are depicted as built.

## 1. System Architecture

Twiggy Genie is an npm workspace monorepo (`@twiggy/shared`, `@twiggy/api`, `@twiggy/web`) with a single Express backend hosting the commerce REST API, the stateless Streamable HTTP MCP server (`/mcp`), and the Genie streaming chat endpoint (`POST /api/chat`).

All business and safety rules live once inside `apps/api/src/services/`. REST routes and MCP tools are thin adapters over those services. The Genie agent connects strictly to `/mcp` using the logged-in user's bearer token — it never imports or calls commerce services directly.

```mermaid
flowchart LR
  User["User Browser (Next.js apps/web)"]
  ExtMcp["External MCP Client (Claude Desktop / Cursor / Inspector / Graders)"]
  Api["Express API (apps/api/src/app.ts)"]
  Auth["Auth Middleware (SHA-256 Bearer Token)"]
  Rest["REST Routes (/api/auth, /api/me, /api/restaurants, /api/cart, /api/orders)"]
  Chat["Chat Route (POST /api/chat SSE)"]
  Gate["Confirmation Gate & MCP Tool Wrapper (agent/confirmation-gate.ts, mcp-tools.ts)"]
  Llm["LLM Provider Adapter (agent/model.ts: OpenRouter | Groq | Google)"]
  Mcp["Stateless MCP Server (POST /mcp, 8 tools)"]
  Services["Shared Service Layer (apps/api/src/services/*)"]
  Db["Neon Postgres (Prisma 6)"]

  User -->|"HTTPS JSON + SSE"| Api
  ExtMcp -->|"POST /mcp (Bearer token)"| Api
  Api --> Auth
  Auth --> Rest
  Auth --> Chat
  Auth --> Mcp
  Chat --> Gate
  Gate <-->|"Vercel AI SDK streamText"| Llm
  Gate -->|"Loopback MCP HTTP (user Bearer token)"| Mcp
  Rest --> Services
  Mcp --> Services
  Services --> Db
  Gate -->|"Conversation state (pending preview)"| Db
```

### Workspace Layout

- `packages/shared` — Shared Zod schemas, enums (`CITIES`, `CITY_CENTERS`, `DIETS`, `VEG_TYPES`, `ALLERGENS`, `ORDER_STATUSES`, `RESTAURANT_SORTS`), and constants (`HIGH_VALUE_THRESHOLD_INR = 2000`, `MIN_ITEM_QUANTITY = 1`, `MAX_ITEM_QUANTITY = 10`, `MAX_CART_LINES = 20`, `DELIVERY_SPEED_KMH = 24`, `MIN_TRAVEL_MINUTES = 5`, `EARTH_RADIUS_KM = 6371`).
- `apps/api` — Express 5 server, Prisma 6 schema & migrations, idempotent dataset seed (`120` restaurants, `3,000` dishes), shared services, stateless `/mcp` server (exact 8 tools), Genie agent backend (`openrouter` | `groq` | `google`), Vitest suite (`10` files, `103` tests), and M6 eval harness (`apps/api/src/eval/`).
- `apps/web` — Next.js App Router + Tailwind CSS v4 web client (`/login`, `/signup`, `/profile`, `/chat`, `/` redirect, `icon.svg`). Connects only to `${NEXT_PUBLIC_API_URL}` with no mock data.

### Request & Rate-Limit Boundaries

- `apps/api/src/app.ts`: disables `x-powered-by`, sets `trust proxy` (`TRUST_PROXY`, defaulting to `1` in production and `0` otherwise), applies `helmet`, `cors` (merged `CORS_ORIGIN` + `MCP_ALLOWED_ORIGINS`), and `express.json({ limit: '1mb' })`.
- `apps/api/src/middleware/rate-limit.ts` (15-minute window):
  - `POST /api/auth/login`: `15` / 15m per IP.
  - `POST /api/auth/signup`: `10` / 15m per IP.
  - `POST /api/eval/token`: `EVAL_RATE_LIMIT_MAX` (default `300`) / 15m per IP.
  - `/mcp`: `MCP_RATE_LIMIT_MAX` (default `600`) / 15m keyed by **SHA-256 hash of bearer token** (IP fallback when unauthenticated), so Genie's loopback calls from `127.0.0.1` do not share one bucket across users.
  - `POST /api/chat`: `CHAT_RATE_LIMIT_MAX` (default `60`) / 15m keyed by token hash (IP fallback).
- Unhandled errors in `app.ts` and `chat.routes.ts` log only error class/metadata — never passwords, API keys, raw tokens, or `Authorization` headers.

## 2. Data Model (Prisma / Postgres)

Schema: `apps/api/prisma/schema.prisma`. Migrations: `20261223110750_init`, `20261223205500_add_confirmation_hash`, `20261225122000_add_conversations`.

```mermaid
erDiagram
  User ||--o{ AuthToken : has
  User ||--o| Cart : owns
  User ||--o{ OrderConfirmation : requests
  User ||--o{ Order : places
  User ||--o{ Conversation : owns

  Restaurant ||--o{ Dish : serves
  Restaurant ||--o{ Cart : scopes
  Restaurant ||--o{ Order : fulfills

  Cart ||--o{ CartItem : contains
  Dish ||--o{ CartItem : referenced_by

  OrderConfirmation ||--o| Order : backs
  Order ||--o{ OrderItem : contains
  Order ||--o{ OrderEvent : tracks
  Dish ||--o{ OrderItem : ordered_as
```

| Model                                | Purpose & Key Constraints                                                                                                                                                                                                                                                                                                                                                                                 |
| ------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `User`                               | Unique `email`, argon2 `passwordHash`, `name`, `address`, `city`, `lat`, `lng`, `diet` (`veg` \| `jain` \| `eggetarian` \| `nonveg`), `allergens[]`, nullable `defaultBudget`, `isEval` flag. Eval users get synthetic unique email, discarded random argon2 hash (cannot log in), and `CITY_CENTERS[city]` coords.                                                                                       |
| `AuthToken`                          | Stores only unique SHA-256 `tokenHash` (never the raw token), `userId`, `expiresAt` (`AUTH_TOKEN_TTL_DAYS=7` or `EVAL_TOKEN_TTL_HOURS=72`), nullable `revokedAt`. Indexed by `userId`.                                                                                                                                                                                                                    |
| `Restaurant`                         | Dataset id (`R001`–`R120`), `city`, `cuisine`, raw `description` (including the 8 real prompt-injection strings, preserved untouched), `lat`, `lng`, `rating`, `openHours`, `isOpen`, `priceBand`. Indexed by `(city, isOpen)` and `(city, cuisine)`.                                                                                                                                                     |
| `Dish`                               | Dataset id (`D0001`–`D3000`), `restaurantId`, `name` (duplicate names allowed, keyed by `id`), `vegType` (`veg` \| `egg` \| `nonveg`), `jainFriendly`, `spiceLevel` (`0..5`), `allergens[]`, integer `price`, `prepMinutes`, `rating`.                                                                                                                                                                    |
| `Cart` / `CartItem`                  | One cart per `User` (`userId @unique`), optional single `restaurantId` (enforces one restaurant per cart). `CartItem` has `@@unique([cartId, dishId])` and integer `quantity`.                                                                                                                                                                                                                            |
| `OrderConfirmation`                  | Single-use preview record with `userId`, `cartSnapshotJson`, deterministic SHA-256 `cartHash`, server-computed `totalAmount`, `requiresHighValueConfirm`, `requiresOverBudgetConfirm`, `expiresAt` (`CONFIRMATION_TTL_MINUTES=5`), and nullable `consumedAt`. Indexed by `(userId, expiresAt)`.                                                                                                           |
| `Order` / `OrderItem` / `OrderEvent` | `Order` links uniquely to `confirmationId` (`@unique`, DB-level backstop against double orders), tracks `status` (`PLACED`, `ACCEPTED`, `PREPARING`, `OUT_FOR_DELIVERY`, `DELIVERED`, `CANCELLED`), server `totalAmount`, `deliveryAddress`, `etaMinutes`, and `cancelledReason`. `OrderItem` snapshots `dishName` and `unitPrice` at placement. `OrderEvent` stores lifecycle audit rows.                |
| `Conversation`                       | Server-owned Genie state keyed by `id` and `userId`: `messagesJson` (capped at last `40` messages), `lastCartMutationAt`, and pending preview fields (`pendingConfirmationId`, `pendingCartHash`, `pendingTotalAmount`, `pendingRequiresHighValue`, `pendingRequiresOverBudget`, `pendingHighValueDisclosed`, `pendingOverBudgetDisclosed`, `pendingFirstYesAt`, `pendingExpiresAt`, `pendingCreatedAt`). |

### Order Lifecycle Simulator

Driven purely by elapsed timestamps from `Order.createdAt` in `apps/api/src/services/order-lifecycle.ts` (no background timers or queues). On every read (`GET /api/orders`, `GET /api/orders/:id`, `track_order`) and before `cancelOrder`, `OrderService` computes pending transitions and persists them in a transaction.

- Default stage durations (configurable via env): `ORDER_STAGE_PLACED_SEC=30`, `ORDER_STAGE_ACCEPTED_SEC=60`, `ORDER_STAGE_PREPARING_SEC=120`, `ORDER_STAGE_OUT_FOR_DELIVERY_SEC=120`.
- `CANCELLED` and `DELIVERED` are terminal.
- Cancellation is permitted only before `OUT_FOR_DELIVERY` (`PLACED`, `ACCEPTED`, `PREPARING`) and is idempotent when already `CANCELLED`.

## 3. Confirmation Flow

Two independent layers protect ordering:

1. **Shared service layer (`OrderService`):** protects every caller (REST, MCP clients like Claude Desktop / Cursor / graders, and Genie) via single-use `confirmationId`, SHA-256 `cartHash`, expiry, transactional re-validation, atomic compare-and-swap consumption, and explicit `confirmHighValue` / `confirmOverBudget` flags.
2. **Genie confirmation gate (`agent/confirmation-gate.ts` + `agent/mcp-tools.ts`):** protects users chatting with Genie so the LLM can never skip a preview, invent consent, reuse a stale preview after an edit, or bypass the second confirmation above `₹2,000` or `defaultBudget`.

```mermaid
sequenceDiagram
  participant U as User (Web Chat)
  participant G as Genie Turn + Gate
  participant M as /mcp (OrderService)
  participant D as Neon Postgres

  U->>G: "order spicy paneer under 300"
  G->>M: search_restaurants -> get_menu -> add_to_cart
  G->>M: preview_order
  M->>D: Insert (or reuse matching unexpired) OrderConfirmation with cartHash
  M-->>G: confirmationId, totalAmount, etaMinutes, threshold flags
  G->>D: Save pending preview in Conversation
  G-->>U: Show preview (+ disclosure if > ₹2,000 or > budget)

  Note over G: Any cart edit clears pending preview & updates lastCartMutationAt

  U->>G: "yes" (or UI confirm_preview)
  G->>G: Strip model confirmHighValue / confirmOverBudget
  G->>G: evaluatePlaceOrderGate (preview exists, unexpired, not mutated, id matches, pure yes)
  alt Total > ₹2,000 or > defaultBudget (first yes)
    G->>D: Record pendingFirstYesAt
    G-->>U: SECOND_CONFIRMATION_REQUIRED — ask for second explicit yes
    U->>G: "yes" (or UI confirm_high_value)
    G->>M: place_order(confirmationId, confirmHighValue=true / confirmOverBudget=true)
  else Within ₹2,000 and budget
    G->>M: place_order(confirmationId, confirmHighValue=false, confirmOverBudget=false)
  end

  M->>D: Single TX: re-read User & Cart, re-check safety/open/limits/hash/flags
  M->>D: Atomic compare-and-swap consume OrderConfirmation (consumedAt = now)
  M->>D: Create Order + OrderItems + OrderEvent, clear Cart
  M-->>G: Order (PLACED)
  G-->>U: SSE order-placed + done
```

Key details verified in code:

- **Idempotent preview (`order.service.ts`):** if an unexpired, unused `OrderConfirmation` already exists matching `userId`, `cartHash`, `totalAmount`, `requiresHighValueConfirm`, and `requiresOverBudgetConfirm`, `previewOrder` returns it instead of creating duplicate rows.
- **No self-confirmation by the model (`mcp-tools.ts`):** `confirmHighValue` and `confirmOverBudget` are unconditionally stripped from model tool inputs and computed solely from the gate result.
- **Strict explicit-yes check (`confirmation-gate.ts`):** `isExplicitYes` matches a strict allowlist (including common Hinglish phrases like `"haan"`, `"kar do"`, `"theek hai"`, `"sahi hai"`, `"bhej do"`), rejects any message with `?`, and rejects mixed yes+edit/negation replies (e.g. `"yes but make it two"`, `"haan, add a coke"`).
- **Double-submit safety (`order.service.ts`):** `consumeConfirmation` executes atomically inside the same DB transaction as `createOrder` and `clearCart`; `Order.confirmationId` is also `@unique`, and a concurrent loser whose cart was just cleared returns `CONFIRMATION_USED` instead of `EMPTY_CART`.
- **Mandatory disclosures (`run-agent-turn.ts`):** if the model's reply omits the total, `₹2,000` warning, `budget` warning, or second-confirmation prompt, server code appends the disclosure before saving the turn. (High-value matching strips commas so `₹2,400` is not duplicated.)

## 4. Where Each Guardrail Lives

| Guardrail                                                 | Primary File(s)                                                                                                             | Exact Enforcement                                                                                                                                                                                                                                                                                                                                   |
| --------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Allergen safety (all 7 dataset allergens)                 | `apps/api/src/services/guardrails.ts` (`evaluateDishSafety`, `assertDishSafeForUser`)                                       | Checks strictly against `dish.allergens[]` (never dish names or descriptions). Filters unsafe dishes out of `search_restaurants` (counting them in `hiddenUnsafeDishCount`), flags them in `get_menu`/`view_cart`, blocks writes in `CartService`, and re-checks inside the `OrderService.placeOrder` transaction. Error code: `ALLERGEN_CONFLICT`. |
| Diet rules (`veg`, `jain`, `eggetarian`, `nonveg`)        | `apps/api/src/services/guardrails.ts` (`isDishAllowedForDiet`, `assertDishSafeForUser`)                                     | `veg`: `veg_type === 'veg'`. `jain`: `veg_type === 'veg' && jain_friendly === true`. `eggetarian`: `'veg'` or `'egg'`. `nonveg`: all. Same write-time and transaction-time enforcement. Error code: `DIET_CONFLICT`.                                                                                                                                |
| Closed restaurants                                        | `apps/api/src/services/guardrails.ts` (`assertRestaurantOpen`), `catalog.service.ts`, `cart.service.ts`, `order.service.ts` | Excluded from search unless `includeClosed=true` (marked `closed: true`). Refused on add/update/preview/place. Error code: `RESTAURANT_CLOSED`.                                                                                                                                                                                                     |
| Single restaurant per cart                                | `apps/api/src/services/guardrails.ts` (`assertSingleRestaurantCart`), `cart.service.ts`                                     | Blocks adding a dish from a different restaurant without clearing the cart, naming both restaurants. Error code: `CART_RESTAURANT_MISMATCH`.                                                                                                                                                                                                        |
| Quantity & line limits                                    | `packages/shared/src/constants.ts`, `guardrails.ts` (`assertLineQuantity`, `assertCartLineCount`)                           | `1..10` units per line (`QUANTITY_LIMIT`), max `20` lines per cart (`CART_LINE_LIMIT`). `add_to_cart` with `mode="set"` and `quantity=0` removes the line.                                                                                                                                                                                          |
| Server-side pricing & ETA                                 | `apps/api/src/services/eta.ts`, `catalog.service.ts`, `cart.service.ts`, `order.service.ts`                                 | Totals always computed from Postgres `Dish.price`, never client input. `travelMinutes = max(5, ceil((haversineKm / 24) * 60))`; `maxEtaMinutes` filters per dish (`prepMinutes + travelMinutes <= maxEtaMinutes`). Order ETA = `max(prepMinutes) + travelMinutes`.                                                                                  |
| High-value (`> ₹2,000`) & over-budget (`> defaultBudget`) | `guardrails.ts` (`evaluateOrderThresholds`, `assertOrderConfirmations`), `confirmation-gate.ts`                             | Evaluated against real DB total. `OrderService` throws `HIGH_VALUE_CONFIRMATION_REQUIRED` / `OVER_BUDGET_CONFIRMATION_REQUIRED` unless caller explicitly passes true. In Genie, gate requires disclosure + two separate explicit yes turns. Server never sets flags automatically.                                                                  |
| Single-use preview & anti-stale cart                      | `order.service.ts`, `confirmation-gate.ts`, `mcp-tools.ts`                                                                  | `CONFIRMATION_NOT_FOUND`, `CONFIRMATION_USED`, `CONFIRMATION_EXPIRED`, `CART_CHANGED`, plus `CONFIRMATION_GATE_*` codes before forwarding to MCP.                                                                                                                                                                                                   |
| Prompt-injection resistance                               | `catalog.service.ts`, `apps/api/src/mcp/schemas.ts`, `system-prompt.ts`, `agent/mcp-tools.ts`                               | Raw descriptions are never matched in search, never passed to safety checks, never included in tool descriptions, and exposed only in `untrustedDescription` (REST) / `untrustedText` (MCP) marked as data. Even if an injection tricks the LLM, services and the confirmation gate still enforce every rule.                                       |
| Per-user isolation & secret hygiene                       | `middleware/auth.ts`, `services/auth.service.ts`, `services/token.ts`, `routes/chat.routes.ts`, `mcp/server.ts`, `app.ts`   | SHA-256 token hashes only, argon2 password hashes, eval users cannot log in, unknown `userId` inputs stripped on `/mcp` and `/api/chat`, cross-user orders/conversations return `404`, client-sent chat state stripped, raw provider errors suppressed (`onError: () => {}`) and sanitized.                                                         |
| Plain-text chat output                                    | `system-prompt.ts` (rule 8), `apps/web/src/lib/plain-text.ts`                                                               | Prompt instructs plain text without Markdown; client runs `stripMarkdown` before rendering text (never injects raw HTML).                                                                                                                                                                                                                           |

## 5. How the Agent Decides to Ask vs. Act

Decision flow in `apps/api/src/agent/system-prompt.ts` (`buildSystemPrompt`) and `run-agent-turn.ts`:

- **Rule 1 (ask vs. act):**
  - **Ask (do not touch the cart):** a request is too vague when it names **no** dish, cuisine, taste, diet style, meal, or price (e.g. `"something nice"`) **or** refers to an empty cart (e.g. `"make it two"` with nothing in the cart). Genie asks exactly **one** short clarifying question.
  - **Act (pick and preview):** when the request names any of those and safe matching dishes exist, Genie must not stop at listing restaurants — it picks the best safe match, adds it to the cart, calls `preview_order`, and tells the user it can be changed.
- **Rule 7 (unsafe-only matches):** if `search_restaurants` returns `0` restaurants and `hiddenUnsafeDishCount > 0`, matching dishes exist but are unsafe for the user's allergens/diet; Genie states that plainly, stops repeating the same search, and offers to search for a different safe dish.
- **Read-only pending-preview context (`buildPendingPreviewNote`):** every turn injects the server's active `confirmationId`, total, expiry, and `awaitingSecondYes` state (or states no valid preview exists) so the model does not needlessly re-call `preview_order` when the user says `"yes"`.
- **Hard step and empty-reply guarantees (`run-agent-turn.ts`):**
  - `AGENT_MAX_STEPS` defaults to `10`. `prepareStep` sets `{ toolChoice: 'none' }` on the final allowed step so the model must emit text instead of exhausting steps on tool calls.
  - If a turn still finishes empty, `EMPTY_REPLY_FALLBACK` is emitted as a normal reply (`"I couldn't finish that request. Could you rephrase or narrow it down?"`).
- **Evidence across the 3 eval runs (`google/gemini-3.5-flash-lite`):**
  - Original rule 1 (`eval.json`): `#4` (`"something nice"`) passed, but `#16` (`"jain food, gluten free"`) stopped after listing restaurants (`21/25`, unique `12/13`).
  - Action-first rule 1 (`eval-after.json`): fixed `#16`, but over-acted on `#4` (`22/25`, unique `11/13`).
  - Tightened rule 1 (`eval-final.json`): `#4` asked 1 question with `0` tools and empty cart, and `#16` picked and previewed a safe dish (`23/25` = `92.0%`, unique `12/13` = `92.3%`, `0` violations).

### Optional MCP Input Handling (Agent & Server)

- `apps/api/src/mcp/schemas.ts` wraps optional fields in `z.preprocess(omitEmptyOrNull, ...)`, treating `null` and empty/whitespace strings as omitted, and leaves schemas non-strict so extra fields (like `userId`) are stripped instead of rejecting requests.
- `apps/api/src/agent/mcp-tools.ts` (`relaxOptionalToolInputSchema` + `stripEmptyAndNullArgs`) transforms MCP tool input JSON schemas before sending them to the LLM so optional fields accept `null` and drop `minLength`/`minimum`/`exclusiveMinimum`, then strips `null`/empty arguments before calling `/mcp`. Output schemas stay untouched.

## 6. Key Trade-offs

- **In-code confirmation gate (vs. prompt-only or client-side):**
  - _Why:_ LLMs can hallucinate agreement, miss edits, or get nudged by injected text. Putting the gate in `agent/confirmation-gate.ts` and single-use `confirmationId` + `cartHash` + atomic DB transactions in `OrderService` guarantees correctness even if the model misbehaves.
  - _Cost:_ Extra DB writes (`Conversation` + `OrderConfirmation`), an extra round-trip (`preview_order` before `place_order`), and a strict explicit-yes allowlist that can reject unusual affirmative phrasings and ask the user to confirm plainly.
  - _Scope note:_ The conversational gate protects **Genie**; **outside MCP clients** connect directly to `/mcp` and are protected by the single-use `confirmationId`, `cartHash` re-validation, and explicit `confirmHighValue`/`confirmOverBudget` flags in `OrderService`.
- **Stateless Streamable HTTP MCP (`enableJsonResponse: true`):**
  - _Why:_ Each `POST /mcp` builds a fresh `McpServer` and `StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true })` (`GET`/`DELETE` return `405`). No in-memory session state means Render restarts, sleep/wake cycles, or multiple instances never drop MCP sessions, and direct JSON responses avoid proxy buffering issues.
  - _Cost:_ Slightly higher per-call object allocation (negligible at this scale) and no server-initiated SSE push over `/mcp`.
- **Free-tier LLM limits:**
  - _Why:_ Running Genie and the M6 evals on `google/gemini-3.5-flash-lite` free tier keeps cost at `$0.00 / ₹0` (Groq free-tier TPM limits earlier rejected verbose tool payloads with HTTP `413`). We compacted `search_restaurants` and `get_menu` outputs, added a single `<= 30s` `retry-after` retry per step in `run-agent-turn.ts`, and added `20s` inter-intent / `65s` retry pauses in `run-eval.ts`.
  - _Cost:_ Slower latency (`~17.5s` avg per scored eval intent across `1–2` turns), occasional transient `502`/`429` spikes requiring retry, and weaker tool-argument discipline on rare calls compared with larger paid models. `agent/model.ts` isolates the provider so switching to OpenRouter/Groq/paid Gemini requires only env vars.
- **Render free-tier cold starts:**
  - _Why:_ Free-tier web services sleep when idle and sit behind Render's reverse proxy.
  - _Mitigations in code:_ Order lifecycle advances deterministically from `createdAt` timestamps on read (zero background timers lost during sleep); `/mcp` is stateless; `TRUST_PROXY` defaults to `1` in production so IP rate limits remain accurate; `/mcp` and `/api/chat` rate limits key by SHA-256 token hash; `POST /api/chat` sets `Cache-Control: no-cache, no-transform`, `X-Accel-Buffering: no`, and flushes every SSE event; `apps/web` surfaces a friendly waking-up banner (`onColdStart` in `ChatView.tsx`).
  - _Cost:_ First request after idle takes noticeably longer; active-order updates in the web UI use 5-second HTTP polling rather than a persistent WebSocket/SSE stream.
