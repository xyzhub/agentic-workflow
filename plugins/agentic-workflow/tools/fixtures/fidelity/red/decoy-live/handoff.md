# fidelity-seed — Session Handoff

_Written: 2026-12-20T10:00:00Z · session fid-seed-01 · branch feat/fidelity-seed-retry_

## Goal
Make the order queue survive a container restart and retry failed payments without double-charging.

## Locked decisions (do not re-litigate)
- **LD-101** — Retries use a capped exponential ladder of 1, 4 and 16 minutes. — why: The upstream rate limiter resets on a 15-minute window, so a fourth try inside it is wasted.
- **LD-102** — The queue persists to SQLite, not Redis. — why: The target container has no network-attached store and must keep the queue intact across a restart.
- **LD-103** — Idempotency keys are the SHA-256 of tenant id plus order id. — why: The payment provider rejects a duplicate key for 24 hours, which turns a double submit into a no-op.
- **LD-099** — Retries are linear, every 5 minutes. — why: Simple to reason about.

## State — done / in-flight / next
- **Done**: S5 queue schema and migration verified; S6 idempotency-key helper merged in PR #4210.
- **In-flight**: S7 retry ladder: src/queue/retry.mjs half-written; src/queue/retry-test.mjs has 2 of 9 cases failing.
- **Next**: Finish the retry ladder in src/queue/retry.mjs until src/queue/retry-test.mjs is green. (target: S7)

## Pointers to the real thing (read on demand)
- **Branch / PRs**: `feat/fidelity-seed-retry`; PR #4217
- **Plan / ledger**: `.plans/fidelity-seed.state.md` · `docs/product/decisions/2026-12-01-fidelity-seed-brief.md`
- **Files in play**: `src/queue/retry.mjs` — the ladder; `src/queue/retry-test.mjs` — its cases
- **Verify**: `node tools/lint.mjs` — last signal: red

## Open questions for the human
- **OQ-31** — Should a dead-lettered job page the owner or only appear in the daily digest? Recommendation: digest only until the volume is known.
- **OQ-32** — Is the 24-hour key lifetime the provider's documented limit or only an observation? Recommendation: ask the provider before S8.
