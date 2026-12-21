# AGENTS.md

## Stack

- **Language:** TypeScript everywhere
- **Backend:** Express (commerce API + MCP server using the official MCP TypeScript SDK)
- **Web app:** Next.js
- **Database:** Postgres on Neon with Prisma
- **AI Agent:** Vercel AI SDK
- **Validation:** Zod

## Rules

1. Before coding, give a short plan and wait for my OK.
2. Do only the current task. No extra features.
3. Business and safety rules live in one service layer used by both REST and MCP. No duplicated logic.
4. Strict TypeScript, small files, clear names, no dead code, ESLint and Prettier.
5. Secrets only in env variables. Keep `.env` in `.gitignore` and maintain `.env.example`.
6. Write tests for every rule. Run lint, type check and tests, and show me the real output.
7. Never fake a result, hardcode answers to sample intents or weaken a test to pass it.
8. If the brief or data is unclear, ask me.
9. After each task, list changed files, explain decisions in simple words, suggest a commit message and add a line to `AI_USAGE.md`.
