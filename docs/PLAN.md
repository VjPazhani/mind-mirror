# Stage 2 · MVP plan

## Scope and daily flow

Ship one mobile-first, installable workspace. Open it without a login wall, jot down a thought, and tap **Save**. Keep the composer above today's chronological feed. Show the saved entry after capture succeeds and retain the draft if saving fails. **Load Sample Messy Day** opens a separate demo workspace seeded with the ten entries from [the problem statement](PROBLEM.md), ready for immediate analysis.

Tap **Reflect on today** to open **End-of-Day Reflection** on the same screen. Group moments by the six Stage 1 categories, giving vents and wholesome moments their own sections. Under **Tomorrow's Top 3 Actions**, show up to three grounded suggestions with their source quotes and thumb-friendly **Approve** and **Dismiss** buttons. Show an empty state when the notes contain no clear commitment.

**Out of scope for v1:** accounts and cross-device sync, voice capture, WhatsApp and Calendar integrations, reminder delivery, and offline writes. The PWA includes a manifest, icons, and an offline shell explaining when capture is available again.

## Boundaries

```text
src/app/                page, layout, manifest, api/**/route.ts
src/components/         composer, thought feed, reflection and action cards
src/domain/             types, pure classification, ranking and digest assembly
src/server/             anonymous workspace, digest service, MongoDB repositories
src/fixtures/           sample messy day
tests/unit/             table-driven domain tests
scripts/                nightly digest entry point
.github/workflows/      PR checks and nightly schedule
```

Route handlers validate input and resolve an opaque server-issued workspace cookie. Repositories scope every read and write to that workspace. Both the API and nightly job call the digest service, which loads thoughts and passes plain values into the domain functions. Start with deterministic rules for commitment and next-day context. A topic or negative sentiment alone supplies no evidence of a task.

## Core TypeScript models

Use string IDs, ISO timestamps and a local calendar date (`YYYY-MM-DD`). For this solo MVP, use Asia/Kolkata consistently for day boundaries and “tomorrow.” `Category` is the six-label union defined in PROBLEM.md.

| Model | Fields |
| --- | --- |
| Thought | id, workspaceId, text, capturedAt, day, category: Category |
| DailyDigest | id, workspaceId, day, generatedAt, moments: Partial<Record<Category, string[]>> (thought IDs), actions: ImplicitAction[] |
| ImplicitAction | id, sourceThoughtId, text, category: Category, targetDay, confidence: number (0–1 rule score), status: 'pending' or 'approved' or 'dismissed' |

Classify the topic at capture. At analysis, derive at most one concrete follow-up per entry and rank eligible actions by confidence, then capture order. Keep action IDs stable per source thought. Store one digest per workspace/day under a unique index. On regeneration merge by action ID and preserve decisions, including dismissals. Use an atomic status update and a version check on digest replacement so concurrent analysis cannot undo a tap.

## API contract

| Method and route | Request | Success |
| --- | --- | --- |
| POST /api/thoughts | { text } | 201 with the saved Thought |
| GET /api/thoughts?day=YYYY-MM-DD | Day in the active workspace | 200 with ordered thoughts and saved digest, if available |
| POST /api/digests | { day } | 200 with the generated or refreshed DailyDigest |
| PATCH /api/digests/[day]/actions/[id] | { status } with approved or dismissed | 200 with the updated action |
| POST /api/sample-day | Empty body | 200 with seeded thoughts and demo day. Reuse the browser's demo on repeat taps and provide a return to the personal workspace. |

Return 400 for blank text, invalid dates or invalid statuses, and 404 for unknown actions within the active workspace.

## Delivery roadmap · 20 days

| Stage / PR | Days | Deliverable and acceptance check |
| --- | --- | --- |
| 3 / #3 | 1–3 | Scaffold Next.js, Tailwind and the test runner. GitHub Actions runs lint, type checks and unit tests on every PR. |
| 4 / #4 | 4–7 | Build pure analysis. Run all ten Stage 1 examples without MongoDB. Assert expected action or absence, including a vent with a real follow-up, a vague wish, and a wholesome win. Test stable ranking and fewer than three candidates. |
| 5 / #5 | 8–11 | Wire MongoDB, scoped capture/list routes and isolated sample loading. Verify two fresh browsers see separate diaries and repeated sample loads create no duplicates. |
| 6 / #6 | 12–15 | Ship the mobile capture-to-reflection flow and digest/status routes. Verify source quotes, approval persistence after reruns, and empty days on a phone-sized screen. |
| 7 / #7 | 16–18 | Add PWA assets and a scheduled GitHub Actions job at 18:45 UTC (00:15 Asia/Kolkata). Process the previous local day's nonempty personal workspaces via the digest service using a repository secret for MongoDB access. Verify install, offline shell, and safe job retries. |
| 8 / #8 | 19–20 | Add one reusable Codex skill that checks a proposed thought fixture for category, task/vent label and expected action. Exercise it on a mixed vent/commitment, run the demo end to end, and record PR evidence. |
