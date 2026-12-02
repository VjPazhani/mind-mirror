# mind-mirror

mind-mirror is a solo TypeScript PWA for capturing unfiltered thoughts throughout the day. At day’s end, it turns those notes into an honest reflection and surfaces implied next-day actions.

Planned stack includes Next.js (App Router), TypeScript, Tailwind CSS, and MongoDB.

## Engineering rules

- Always work on a feature branch. Never push directly to `main`.
- Keep changes small and focused.
- Write unit tests for core logic.
- Keep the UI mobile-first.
- Never commit secrets or `.env` files.
- Whenever adding a new row to `docs/CODEX_EVIDENCE_PACK.md`, replace any previous `TBD (PR #N)` placeholder with `[PR #N](https://github.com/VjPazhani/mind-mirror/pull/N)`.

## Install

Use Node.js 24 and run `npm ci --engine-strict`.

## Dev

`npm run dev`

## Lint

`npm run lint`

## Typecheck

`npm run typecheck`

## Build

`npm run build`

## Test

`npm test`

In PowerShell, use `npm.cmd` if the execution policy blocks `npm.ps1`.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
