# Mission: fidelity-seed — ledger

Estimate: 3 sessions
Sessions used: 1
Reviewer runs: 0
Correctives: 0
Status: active

Gate policy: human-merge

## Checklist

- [x] S5 — queue schema and migration
- [x] S6 — idempotency-key helper (PR #4210)
- [ ] S7 — retry ladder (`src/queue/retry.mjs`)

Next up: S7 — finish the retry ladder in `src/queue/retry.mjs` until `src/queue/retry-test.mjs` is green.

## Locked decisions

- LD-101 (2026-12-02) — retries use a capped exponential ladder of 1, 4 and 16 minutes.
- LD-102 (2026-12-02) — the queue persists to SQLite, not Redis.
- LD-103 (2026-12-05) — idempotency keys are the SHA-256 of tenant id plus order id.
- ~~LD-099~~ retired 2026-12-02 — linear retries every 5 minutes; superseded by LD-101.

## Open questions

- [ ] OQ-31 — dead-lettered job: page the owner or daily digest only?
- [ ] OQ-32 — is the 24-hour key lifetime documented or observed?
- [x] OQ-29 closed 2026-12-10 — which SQLite driver; answered: better-sqlite3.
