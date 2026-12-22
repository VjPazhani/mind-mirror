---
name: audit-evidence-pack
description: Audit Mind Mirror's Codex Evidence Pack for stale CI links, deployment provenance, and unsupported execution claims before a release or contest submission.
---

# Audit the Evidence Pack

Start at the repository root. Read the eight-stage guide and detailed log in `docs/CODEX_EVIDENCE_PACK.md`. Check that detailed rows have seven columns, previous PR placeholders have become links, and each claimed result names a reproducible observation.

For a PR's **final CI evidence**, run:

```sh
node .agents/skills/audit-evidence-pack/scripts/check-ci.mjs 17
```

The number selects a PR. The optional second argument is a Markdown file (the default is the real pack). Use Node 24. The checker reads public GitHub metadata, finds rows containing both the PR and run links, and checks the workflow path, event, conclusion, and exact PR head SHA. Exit 0 means at least one successful CI link covers that head. Exit 1 means missing or stale final evidence. Exit 2 means verification could not complete. Preserve valid historical runs when adding final evidence.

For a shipping claim, read GitHub's merged PR metadata and compare its merge commit to Vercel's production deployment metadata **for the public alias**. Record target, state and SHA. A passing preview or a reachable homepage alone cannot establish which commit is live.

For a nightly claim, check whether the cited run was scheduled or manually dispatched. Distinguish data read back from Atlas from a mocked test. For model, effort and token claims, use the execution record when available. A recommendation is insufficient. Preserve uncertainty when the setting cannot be checked.

Report the evidence location, expected and observed values, and any item that could not be verified. Keep credentials and private thoughts out of reports. Only change the pack or publish a report when requested.
