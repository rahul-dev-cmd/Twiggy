# Twiggy Genie

Monorepo (npm workspaces) for the Twiggy commerce API, MCP server, and Genie web app.

## Structure

- `packages/shared` — Shared Zod schemas, enums, city-centre coordinates, and constants
- `apps/api` — Express API, Prisma schema, repeatable seed script, and (next steps) REST + `/mcp`
- `apps/web` — Next.js App Router web app for Genie
- `data/twiggy_genie_v1` — Original dataset (`R001`–`R120`, `D0001`–`D3000`, `intents.json`)

## Local Setup

1. Install dependencies:
   ```bash
   npm install
   ```
2. Copy environment variables and fill in your Neon Postgres `DATABASE_URL`:
   ```bash
   cp .env.example .env
   ```
3. Generate Prisma client, apply migrations, and seed the database (repeatable):
   ```bash
   npm run db:generate
   npm run db:migrate
   npm run db:seed
   ```
4. Start the API and web app:
   ```bash
   npm run build:shared
   npm run dev:api
   npm run dev:web
   ```
5. Check API health:
   ```bash
   curl http://localhost:4000/health
   ```

## Design Notes (Current Step)

- **Eval users (`POST /api/eval/token`):** The brief's eval contract accepts only `{ diet, allergens, city, budget }`. When that endpoint is added, it will create a fresh `User` with a synthetic unique email, an unusable password hash, and a fixed city-centre `lat`/`lng` from `CITY_CENTERS` in `@twiggy/shared` (mean coordinates of the 20 seeded restaurants in each city). Unknown cities are rejected.
- **City-centre coordinates (`CITY_CENTERS`):**
  - Bengaluru: `12.96801, 77.58710`
  - Mumbai: `19.05897, 72.87822`
  - Delhi: `28.62248, 77.21457`
  - Hyderabad: `17.38923, 78.48036`
  - Pune: `18.51159, 73.87447`
  - Chennai: `13.06893, 80.27467`
- **Dataset integrity:** Raw restaurant descriptions (including the 8 prompt-injection strings) are seeded untouched so runtime guardrails can be tested against real untrusted data. `spice_level` allows `0..5` to match the actual dataset. Duplicate dish names inside a restaurant are kept as separate rows keyed by `dish.id`.
- **High-value orders (>₹2,000):** Evaluated against the actual order total in server code. `confirmHighValue` must never be set automatically; without it, `place_order` rejects and asks the caller to confirm with the user first.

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
   - `CORS_ORIGIN=https://<your-vercel-domain>.vercel.app`
6. Run the seed once from Render Shell (or locally pointing at the Neon `DATABASE_URL`):
   ```bash
   npm run db:seed
   ```
7. Verify `https://<your-render-service>.onrender.com/health` returns `{"status":"ok","db":"up",...}`.

## Deploy Web App on Vercel

1. In Vercel, import the same GitHub repo.
2. Set **Root Directory** to `apps/web`.
3. Keep the framework preset as **Next.js**.
4. Vercel detects the monorepo workspace root; if needed, set:
   - **Install Command:** `npm install --prefix ../..`
   - **Build Command:** `npm run build:shared --prefix ../.. && npm run build`
5. Add environment variable:
   - `NEXT_PUBLIC_API_URL=https://<your-render-service>.onrender.com`
6. Deploy and update `CORS_ORIGIN` on Render with the live Vercel URL.
