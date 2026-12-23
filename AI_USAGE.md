# AI Usage Log

- 2026-12-21: Saved project rules to `AGENTS.md` and project brief to `BRIEF.md`.
- 2026-12-21: Analyzed `data/twiggy_genie_v1/` (120 restaurants, 3,000 dishes, 8 prompt injections, 40 intents) and scaffolded the npm workspace monorepo (`@twiggy/shared`, `@twiggy/api` with Prisma schema + repeatable seed + `GET /health` + Vitest tests, `@twiggy/web` minimal Next.js app), ESLint/Prettier/strict TS configs, `.env.example`, and Render/Vercel setup docs in `README.md`.
- 2026-12-21: Fixed Render build command in `README.md` to `npm ci --include=dev && npm run db:generate && npm run build:api` and verified it from a clean install (`dist/` cleared, `npm ci --include=dev` recreated `node_modules`).
- 2026-12-23: Applied initial Prisma migration (`20261223110750_init`), optimized `apps/api/prisma/seed.ts` to parameterized bulk `ON CONFLICT (id) DO UPDATE` upserts for fast Neon runs, ran `db:seed` twice (120 restaurants, 3,000 dishes both times), and verified `GET /health` returned `200` with `db: "up"`.
