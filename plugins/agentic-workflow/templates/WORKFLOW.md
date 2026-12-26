# The Workflow — one agentic protocol from idea to viable product

> **This is the bundled master protocol** shipped by the Agentic Workflow plugin.
> When a project has its own `docs/WORKFLOW.md` (written by `/agentic-workflow:bootstrap`),
> THAT copy wins — it carries the project profile (§10) and any local amendments.
> This master is the fallback and the thing `/agentic-workflow:bootstrap` copies from.
> When copying, `/agentic-workflow:bootstrap` replaces this banner with a version stamp
> (`<!-- protocol-master: vX.Y.Z -->`, from the plugin's manifest) that
> `/agentic-workflow:check` compares against the installed plugin to detect protocol
> drift. Keep project-specific edits in the **Local amendments** section at the
> end so upgrades stay mechanical.

## Quick reference — humans start here

**Entry points**

| You have | Run |
|---|---|
| **Just installed / not sure where to start** | **`/agentic-workflow:welcome`** — the one guided door: orients you, then guides or auto-drives, filling the docs |
| A fuzzy idea, not yet a clear problem | `/agentic-workflow:brainstorm "<itch>"` — shapes it into framings to choose from |
| A raw idea | `/agentic-workflow:autopilot "<idea>"` — hands-off; or `/agentic-workflow:bootstrap` to go stage by stage |
| An existing project | `/agentic-workflow:adopt` (add `fill` to also draft missing docs) |
| No idea what's next | `/agentic-workflow:next` — always safe, recommends exactly one command |

**The daily loop**: `/agentic-workflow:start` → build → `/agentic-workflow:end` → PR → human merges.
Small isolated fix → `/agentic-workflow:fix`. Bigger than one sitting → `/agentic-workflow:mission "<goal>"`.
Long missions and autopilot are **loop-friendly**: drive them with a recurring
`/loop … continue` or a scheduled agent — each tick resumes from files, so any
tick can be run from a fresh context (`/loop` itself is session-scoped and does
not reset the window). Once live, schedule `/agentic-workflow:operate` weekly.

**Stages at a glance**: V0 validate → V1 define → V2 foundation → V3 build →
V4 harden → V5 launch → V6 operate.

**The right command for the moment**

| Moment | Command |
|---|---|
| A big feature idea | `/agentic-workflow:plan "<feature>"` — interviewed, drafted by the team, counseled, decomposed |
| Before a big human decision | `/agentic-workflow:counsel "<decision>"` |
| "Is this production-ready?" | `/agentic-workflow:audit` |
| Cutting a version | `/agentic-workflow:release` |
| Just deployed | `/agentic-workflow:verify` |
| Weekly, once live | `/agentic-workflow:operate` |
| "What should we build next?" / the backlog feels stale | `/agentic-workflow:groom` (probe every open issue against the tree, close what shipped, re-size the rest), then `/agentic-workflow:next` |
| Health check / feeling stuck | `/agentic-workflow:check`, then `/agentic-workflow:next` |
| Something feels broken (tools, profile, hooks) | `/agentic-workflow:doctor` — add `fix` to install missing tools |
| An agent keeps underperforming | `/agentic-workflow:tune <agent> opus` — back: `/agentic-workflow:tune <agent> reset` |
| Away from the terminal | gates ping your owner channel — tap Approve/Reject (§12; set up: `/agentic-workflow:connect`) |
| Several ventures, one owner | a registry repo; `/agentic-workflow:operate` run there sweeps them all (§13) |
| Protocol copy or project structure behind the installed plugin (the session-start conform-check said so) | `/agentic-workflow:sync` — re-copies the master AND applies the structure ladder |
| After a mission or incident | `/agentic-workflow:retro` |

**You (the human) always own**: merges to the default branch (unless §10
delegates them), production deploys, spending, outward publishing, user
experiments, anything destructive. Agents prepare; you fire.

---

One workflow that can take any project from a raw idea to a working, viable
product — and keep evolving it. Two halves:

- **The venture lifecycle (§0)** — the stages a product moves through, each with
  an exit gate and the four quality pillars (§0.2: UX, DX, Security, Efficiency)
  enforced as gates, not aspirations.
- **The execution machinery (§1–§8)** — how any individual piece of work gets
  done: altitudes, session lifecycle, mission trio, checkpoints, roles.

Authority order: explicit user instruction > this document > tool defaults.
The human owner (**HITL** — see §10) is the only merge/deploy authority for the
default branch.

## 0. The venture lifecycle — idea → viable product

Every project is at exactly one stage; name it before routing work. Stage exits
are GATES: human go/no-go where marked, reviewer-verified otherwise. Skipping a
gate is a logged deviation, not a shortcut.

<!-- The Gate cell uses the gate-cell grammar in `templates/gate-classes.md` (its tail rule included). `none` on a decision gate is fail-closed (AC-2), not skippable. `tools/ceremony.mjs` reads the fenced table by header name (Stage, Artifacts, Gate): rename or add rows freely, keep the fence and the headers. -->
<!-- stage-table -->
| Stage | Produces | Artifacts | Gate |
|---|---|---|---|
| **V0 Idea & validation** | `docs/product/idea.md`: problem, who pays, why now, riskiest assumption, kill criteria, cheapest test of the assumption. When the idea is still raw, the `brainstormer` agent shapes it first — 2–3 distinct framings for the human to choose between (`/agentic-workflow:brainstorm`) — then the `researcher` agent validates the chosen one (evidence for AND against) | `docs/product/idea.md` | v0-go-no-go · human · none — **Human go/no-go.** No code before this exists — an unvalidated idea is cheapest to kill in prose |
| **V1 Definition** | PRD + MVP scope (what's deliberately OUT); the **UX brief** (personas, user journeys with acceptance criteria, IA) and brand/UX directions from the `designer` agent (`docs/product/ux-brief.md`) for the owner to choose; data-model sketch + stack decision as option memos from the `architect` agent (`docs/product/decisions/`), consolidated into the living **system architecture** doc and the frontend/backend **interface contract** the implementers build from; business model + pricing proposal from the `business` agent (`docs/product/business/`) — the model shapes scope and the data model | `docs/product/prd.md`, `docs/product/ux-brief.md`, `docs/product/decisions/`, `docs/product/business/` | v1-scope-approval · human · none — Stop-the-line: no implementation without acceptance criteria. **Human approves scope** (with the business model and the brand direction; `/agentic-workflow:counsel` convenes the advisor red-team on the approval first) |
| **V2 Foundation** | Deployable skeleton (`devops` lays CI + deploy): repo + CI gates (test/typecheck), deploy pipeline + health/ready checks, validated env with a **fail-closed production guard**, auth decision wired, error-monitoring hook, seed/reset path, README quickstart, chosen design system as tokens | `.github/workflows/`, `README.md` | v2-deploy-pipeline · reviewer · ci-deploy — "Hello world" **deployed and live-verified**; CI green. Security and DX are laid here — retrofitting costs 10× |
| **V3 Build (MVP)** | The product, feature by feature, via the execution machinery (§1–§5). Every checkpoint applies the pillar lenses | `none` | v3-mvp-criteria · reviewer · none — All MVP acceptance criteria met; behavioral/eval suite exists for AI-driven products |
| **V4 Hardening** | Four explicit audits (§0.2): security review, UX pass (incl. the `designer`'s heuristic usability evaluation), DX pass, efficiency pass — plus ops readiness (backups, monitoring, runbook, guard coverage). Audits run as an **adversarial multi-vote** (§5): lens-partitioned parallel reviewers, conservative merge — standalone via `/agentic-workflow:audit` at any stage | `docs/product/engineering/runbook.md` | v4-security-audit · reviewer · security-boundary; v4-ux-audit · reviewer · none; v4-dx-audit · reviewer · none; v4-efficiency-audit · reviewer · none — Reviewer-verified production-readiness checklist (full six-lens scorecard); findings fixed or accepted in writing |
| **V5 Launch** | Production deploy (`devops` prepares, `/agentic-workflow:release` cuts the version), first-user onboarding, **live end-to-end verification on the deployed instance**, monitoring confirmed receiving events, rollback tested; launch assets from the `marketing` agent under `docs/product/launch/` (one file per deliverable: positioning, landing copy, per-channel announcements, post-launch content plan, indexed by `launch-plan.md` with the channel plan) — **the human publishes**; pricing finalized against measured costs and the executive summary refreshed (`business`) | `docs/product/launch/launch-plan.md` | v5-launch · human · production-deploy+publish-outward+release-cut — Pre-launch **multi-vote review** (§5) green; first real user/business served. **Human owns the launch decision** |
| **V6 Operate & evolve** | Growth is *users and features*: the `/agentic-workflow:operate` loop — measured numbers from the `analyst`, error/cost triage from `ops`, funnel/channel review against the launch metrics (`marketing`), economics drift (`business`) — beside feedback → ranked feature ideas → user-reviewed → growth missions (phased trio with locked decisions); retros that amend THIS document | `none` | v6-operate · reviewer · none — Continuous — each growth mission re-cycles V3–V5 gates |
<!-- /stage-table -->

A stage may be revisited (a pivot reopens V0/V1; a big growth mission re-runs V4
before its launch). The stages sequence the *product*; the altitudes (§1)
sequence the *work inside a stage*.

### 0.2 The four pillars — enforced, not aspirational

Standing rules (checked at every checkpoint by the reviewer) plus a dedicated
audit each at V4. When a pillar conflicts with speed, the pillar wins at V4/V5
and speed wins at V0–V2 prototyping — say which mode you're in.

**UX** — *the product tells the truth and never dead-ends.*
- Every view handles empty / loading / error states; empty states point at the
  primary action.
- The UI never claims what the backend doesn't confirm (no "Synced" while
  disconnected; status derives from the same source the backend trusts).
- No mock/scaffold data reachable in production builds; no dead controls.
- Verified in a **real client** (real browser for web — clean console,
  hydration-safe SSR with no locale/timezone formatting in server HTML;
  keyboard + label + contrast basics).
- Copy is in the user's language and register.
- **Persuasion only through value clarity — never manipulation**: no fabricated
  scarcity or urgency, no confirm-shaming, no dark defaults, cancellation no
  harder than sign-up; retention comes from delivered value, not exit friction.
  Rewards and progress indicators map to REAL user progress (a reward that maps
  to nothing is manipulation, not motivation); variable-ratio reward mechanics
  — the gambling schedule — are excluded by default, and including them is an
  explicit human decision.

*Design-quality toolset (optional)*: **impeccable** — Paul Bakaus's
design-quality plugin (Apache-2.0, github.com/pbakaus/impeccable) — is the
recommended toolset for this pillar when it is installed alongside the
workflow. Presence probe (read-only, fail-closed to absent) — ANY of:
`grep -qsi impeccable ~/.claude/plugins/installed_plugins.json` exits 0 (the
plugin install), `.claude/skills/impeccable/` exists in the project (the skill
install), or `node_modules/.bin/impeccable` exists (the npm install). When
present, the design-facing agents (`designer`, `frontend`, the
reviewer's UX lens) load its design rules and DESIGN.md conventions and cite
the rules that informed their findings. It is a soft dependency, never a
requirement: when absent, every agent proceeds exactly as today and never
fabricates an impeccable citation.

*Stage map (when present)*: impeccable's command grammar maps onto the
lifecycle as **briefing vocabulary and human-session recommendations** —
subagents cannot invoke slash commands. An agent may only run its detector
CLI via Bash (the locally-installed binary if present, `npx impeccable
detect` as fallback) and read its context files (`DESIGN.md`, `PRODUCT.md`)
as plain files.

| Workflow moment | Impeccable counterpart |
|---|---|
| V1 definition & design — directions, then the brand system | `shape` for direction exploration; `init`/`document` conventions author the spec-compliant `DESIGN.md`, with `PRODUCT.md` cross-referencing the PRD |
| V3 UI build — a frontend slice returns | the frontend (UI-surface slices only) runs the detector CLI on the touched paths (`detect`) before returning any UI slice; findings with severities land in the hand-off |
| V4 hardening — the UX audit | `audit`/`critique`/`harden` are the audit briefing's vocabulary; the refine set (`polish`, `quieter`, `live`, …) is recommended to the human, never invoked by an agent |
| Checkpoint on a UI-touching diff | the reviewer's UX lens runs the detector CLI and reports findings with severities |

The detector gate is **advisory and fail-open**: when the CLI errors or times
out, the agent says so and continues — a peer tool's detector is never a
blocking gate of this workflow, and it is never run when the probe says
absent.

**Once per beat, classified at the checkpoint — never a per-turn feed.** In a
mission the builder runs the detector ONCE at hand-off and reports; the
reviewer runs it once at the checkpoint and classifies each finding
**blocking** (breaks a user-visible flow, an accessibility requirement, or a
rule the project's `DESIGN.md`/`PRODUCT.md` states) or **advisory** (taste,
density, polish). Only blocking findings may drive REQUEST CHANGES; advisory
ones ride into the ledger as a backlog line. Ventures that install impeccable's
own hooks (a `PostToolUse` per-edit pass and a `Stop` "deep pass" in
`.claude/settings*.json`) should, for **autonomous runs** (missions, autopilot,
loop ticks), drop the `Stop` entry from `.claude/settings*.json` (or set
`IMPECCABLE_HOOK_DISABLED=1` for the run — note `IMPECCABLE_HOOK_QUIET` only
silences the clean-file acks, it does NOT stop the deep-pass findings) — and
rely on the checkpoint gate; `/agentic-workflow:doctor`
reports the venture's impeccable hook configuration. Incident (orderly,
2026-08-17→19): the Stop deep pass fired at every turn end of a two-day
mission (110 firings in one transcript) inside a loop that treated every hint
as work; sessions stretched and the mission consumed 38% of the owner's weekly
quota. The detector was not wrong; the cadence was.

**The conventions file (CLAUDE.md/AGENTS.md) — conventions with anchors, never
state.** It is injected into every session, so it misleads at the highest
leverage when stale. Rules: it holds conventions and invariants only — product
state lives in the catalog (§6.1), protocol in this file (pointer, not copy),
the queue in the tracker (§4). Every fact carries an **anchor** (a path, a
package script, a symbol) so it can be checked; the conform ladder's
`claude-md-anchors` entry verifies anchors at session start and
`/agentic-workflow:sync` lists the dead ones. Writers
(**`/agentic-workflow:retro`**, **`/agentic-workflow:end`**, a checkpoint steer that
graduates into a durable convention) **rewrite the line they supersede in
place** — never append a second truth. A diff that renames or deletes an
anchor the conventions file names updates that line **in the same PR** — the
reviewer's DX lens gates it exactly like a catalog row.

**DX** — *a stranger clones the repo and ships a fix the same day.*
- README quickstart with few commands incl. a one-command dev datastore;
  `.env.example` that works as-is.
- Gates are fast and local (unit tests need no live services); the conventions
  file and docs index kept truthful — the stale-doc rule (§8) is enforced.
- Useful scripts documented; a CONTRIBUTING that states the CI gates and footguns.
- Agent-DX counts too: pre-resolved briefs, a code index if available,
  reusable test patterns — the repo is legible to humans and models alike.

**Security** — *fail closed, least privilege, independently reviewed.*
- Misconfiguration must refuse to serve, not silently degrade (a production
  guard that validates required config at boot; signature/token checks fail
  closed; route/authorization classification is exact).
- Least privilege: scoped CI permissions, pinned third-party actions touching
  secrets, hashed credentials, secrets encrypted at rest with a rotation story,
  additive-only migrations by default.
- Rate-limit every public/credential surface; close self-serve sign-up unless
  the product needs it; audit trail on privileged state changes.
- Independent security lens at every checkpoint; full review at V4 and for any
  change touching a change class in `templates/gate-classes.md`.

**Efficiency** — *measure first; spend where users feel it; don't overbuild.*
- MVP scope discipline: a written "NOT in this version" list (deferred ≠ denied);
  simple infra until scale is a measured problem.
- Perf budgets on hot paths; no N+1s on list endpoints; caching only with an
  invalidation story.
- Cost awareness for AI products: model tiering (cheap router → strong executor),
  token/context budgets (§2, principle 2), per-feature spend visibility.
- Agent efficiency: route to the smallest altitude that fits (§1); reuse
  existing engines before building new ones.

## 1. Three altitudes — route every piece of work first

| Altitude | Trigger | Process | Overhead |
|---|---|---|---|
| **Task** | Typo-class fix, config tweak, single-file bug with an obvious test | Branch → fix → verify → PR | Minutes |
| **Session** | One sitting of focused work: a feature slice, a bug hunt, a refactor | Session lifecycle (§4) | One branch, one PR |
| **Mission** | Too big for one sitting: multi-feature, migration, audit | Plan trio + phases + checkpoints (§5) | `.plans/` ledger, reviewer gates |

Name the stage (§0), then route. When unsure between Session and Mission: if you
cannot pre-resolve all file targets in one exploration pass, it's a Mission.
Escalating mid-flight is fine (log it); silently sprawling is not.
The altitude sizes the work; the §10.2 ceremony profile decides which gates
inside it run.

## 2. Principles

1. **The ledger outlives the transcript.** Durable state lives in files
   (`.plans/<mission>.state.md` for missions; PRs/issues for sessions), never only
   in chat. Any fresh agent must resume from files alone.
2. **Ingest conclusions, not corpora.** Delegate high-volume reading to subagents
   that return distilled results. Budget ≤30% of the context window per session
   (~1,500 lines of reads); grep-first ranged reads for files >400 lines
   (Bash-side searches prefer `rg` when present — `/agentic-workflow:doctor fix` installs it).
3. **Retrieval-first.** If a code index exists (§10 records how to query it),
   use it before grep + whole-file reads for where/what/blast-radius questions.
   Agents whose toolset lacks the index's MCP tools use its CLI via Bash — the
   same pattern as Bash-driven browser verification.
4. **Gates, not logs.** Verification returns a signal (green/red + first error),
   never pasted build output. The project's gates are in §10.
5. **Verify live, in a real client.** Anything with a runtime surface gets
   exercised end-to-end — for web UI a real browser, not a status-code ping
   — via the `browse` skill when a Jev key is set, else Bash-driven Playwright.
6. **Independence at the gates.** Work is reviewed by an agent that did not write
   it (fresh context) at every checkpoint and before any risky merge. Self-review
   only for Task-altitude changes, labeled "Self-QA (non-independent)".
7. **Evidence where reviewers look.** Decisions, deviations, verification results
   go on the PR/issue/ledger — the system of record.
8. **Crash-safe by write-ahead.** State updates are written before ending a
   session, so interruption never loses or doubles work.

## 3. Guardrails (mechanical, always on)

Shipped by this plugin as hooks. Advisory except where marked:

| Event | Behavior |
|---|---|
| Prompt submit | Reminder when the working tree is on the default branch |
| `git commit` | Conventional-format reminder; **BLOCKS** a message carrying a GitHub closing keyword + issue ref (`Closes/Fixes/Resolves #N`) — that fires auto-close whenever the commit reaches the default branch, including via the staging→main promote, closing the issue done-or-not (orderly #605). Reference an issue as `(#N)` or `refs #N`; put the close in the PR-to-default-branch body |
| `git push` | **BLOCKS** any push while on the default branch (feature branches only) |
| `git push` | **BLOCKS** any refspec targeting the default branch (`HEAD:main`, `feature:main`, `:main`) — never sanctioned, even with delegated merge authority |
| `git push --tags` / `--follow-tags` | Warns that tag pushes may fire a release/deploy pipeline — per `/agentic-workflow:release`, the human runs them |
| `git push` | Warns when tracked files are modified-but-uncommitted (untracked scratch dirs don't warn) |
| `gh pr merge` | **BLOCKS** unless the §10 **Merge policy** cell — read from the committed copy on `origin/<default>`, matched at the table cell, in the repo the merge runs in — delegates it. Under EVERY policy a cross-repo merge (`-R`/`--repo` anywhere, `GH_REPO=`), more than one merge per command, anything before it but one leading `cd <repo> &&`, or an unparseable merge shape → BLOCK. `agent-may-merge (delegated <date>)` → reminder, merge on a reviewer APPROVE; `agent-may-merge (records-only, delegated <date>)` → allowed ONLY for a single, numeric-ref, same-repo merge pinned with `--match-head-commit <head sha>` whose PR (`gh pr view --json state,files,statusCheckRollup,headRefOid`) is OPEN with 1–99 files, every one ADDED/MODIFIED/DELETED on a record path — `.plans/**`, `docs/product/JOURNEY.md`, `docs/product/overview.html`, `docs/product/session-handoff.md`, exact paths — and every check green; gh/jq missing, `-R`/`--repo`, a compound command, a URL or branch ref, `--auto` or any other flag beyond `--squash`/`--merge`/`--rebase`/`--delete-branch`, a missing or stale head pin, renames/copies, pending/failed checks, any other path, `gh api …/pulls/N/merge`, and a guard script that cannot run → BLOCK (fail closed). Body: `hooks/lib/merge-guard.sh` |
| `gh pr create` | Reminder to have run the gates |
| publish-host call (socials, article platforms, mailing-list AND email APIs, bare mailers) | **BLOCKS** under EVERY Publish policy unless the command carries an open claim token `PUBLISH_CLAIM=<token>` minted by `tools/publish-gate.mjs claim` (approved, hash-pinned, epoch-bound, due, `kind: post`) and moved to `dispatching` by `publish-gate.mjs dispatch` (which re-hashes the body); the passing call appends a `fired` event, so the token is spent and a retry under it **BLOCKS**; a token resolving to `kind: outreach` **BLOCKS** regardless of policy (§11); `PUBLISH_CONNECT=` marks a `/agentic-workflow:publish connect` round-trip (allowed, reminder); paid/ad endpoints — now including `api.elevenlabs.io` and `api.x.com` — **BLOCK** without the literal `PAID_CONFIRMED_BY_HUMAN`. Threat model: accident and double-fire, not an adversarial agent (§14) |
| `Write`/`Edit` | Reminder to update docs when high-impact files change; on a route file (`server/api/**`) or the schema, when the project ships `tools/catalog.mjs`, it names the catalog (§6.1: regenerate + rewrite the feature row in the same PR — the reviewer gates it) |
| `Read` (whole file, no `limit`) | **Read advisory** (context discipline) — nudges toward a ranged read or a delegating subagent (§6.2 Delegated reads) when a whole-file read targets a file over `READ_ADVISORY_LINES` (800 lines); a discipline line, not a measured optimum — this repo has no corpus to confirm an effect size, so none is claimed; never blocks |
| Prompt submit | **Router** (governance) — an un-prefixed work request gets a soft "route it through the protocol — hand to `intake`" nudge; silent on plain chat and on non-owner turns (task notifications, peer messages, subagent hand-backs, system notices), never blocks |
| Prompt submit | **Mission-budget** (governance; supersedes the thread-keeper) — injects the active ledger's status line `Mission <name> — session k/N (est.)` + its **first** `Next up:` line each turn (§12 LA-7: the old `tail -1` fed the owner the stalest state for a day; duplicates now draw a loud warning). Reads `Estimate: N sessions` and `Sessions used: k` from the ledger header and, once **k ≥ 1.5 × N**, prints 🛑 OVERRUN on every prompt until the estimate is revised — the §5 LA-1 overrun stop for the orchestrator, never a hook block; a missing `Estimate:` draws a one-line reminder; the optional tick/mission budget lines add `· tick k/N tokens` and 🛑 TICK / MISSION BUDGET (§5 Loop mode). Prompt hooks and beat-enforcers are silent in a `claude-p` child (`AGENTIC_WORKFLOW_CHILD=1`). Silent when no active ledger — *active* is one shared predicate (`hooks/lib/active-ledger.sh`, also used by handoff-budget, compact-resume and the beat-enforcers): the newest-touched ledger, skipped while never started (`Sessions used: 0` or `Status: planned`), and NOT active once it carries a `Closed:` stamp, a `Status:` other than `active`, a first `Next up:` saying the mission is closed/complete, or no open beat (a `[~] … → OB-<n>` row promoted to the register is not a beat) — an older never-closed ledger is never fallen back to; every hook in this table carries a `timeout` (5 s; pre-compact 15 s; compact-resume 30 s) so none can stall a turn; never blocks |
| Prompt submit | **Handoff-budget** (governance) — nudges (≤3 lines) to run `/agentic-workflow:handoff` before compaction takes the window, once context **tokens** (the transcript's latest `usage`) cross 70% (advisory) or 85% (urgent) of the auto-compact point; when tokens can't be read it falls back to cumulative transcript **bytes** — a loose proxy, never a token measurement — at 3,700,000 / 5,380,000 B with the original texts, boundary-inclusive; silent below the advisory band, once already fired for that band this session, while an active mission ledger exists, or once the handoff is already newer than the crossing; never blocks |
| turn end | **Beat-enforcer backstop** (governance, `Stop`) — nudges a not-started ledger beat (`chronicler` at close, `reviewer` at a checkpoint) at the overdue moment; it scans the open beats top-down and nudges the **first due** one — a beat whose own row is held is stepped over, not treated as a wall — and stays silent when nothing is due, i.e. when unfinished work, an unreleased ⛔/HARD PAUSE row, or an unreleased `[~]` **HELD** row sits above every candidate (a `[ ]` HELD row is parked, not a barrier: the scan steps over it); advisory, never blocks |
| `git commit` / `gh pr create` / `gh pr merge` | **Beat-enforcer** (governance, `PreToolUse`) — the same nudge at the closing action, but with **no due-ness scan yet**: it reports the **first** not-started beat outright, so it can name one that is held or behind unfinished work (the due-ness port is pending); advisory, never blocks |
| After a compaction | **Compact-resume** (governance) — on `SessionStart` with matcher `compact` only, injects a directive (≤6 lines) and is **never silent** (OQ6): active mission ledger → re-read the ledger and the last handoff **verbatim**; no ledger → names the freshest of the local handoff, `docs/product/session-handoff.md` and this session's snapshot (a snapshot is labelled mechanical — re-read the agent handoff too) and re-reads it verbatim with freshness stated — its `_Written:` provenance stamp preferred over file mtime; **CURRENT** only if provably newer than the transcript's last append, else **SUSPECT** (older than the transcript's last append, or the transcript is missing/unreadable — fail closed): treat the handoff as a lead, not the truth, and verify against `git log`/`git status` before trusting its **Next**; neither record exists → names `git log -5`, `git status`, `.remember/now.md` and tells the agent to report the gap to the human, never to author a handoff on the spot; never blocks |
| Before a compaction | **Pre-compact snapshot** (governance, `PreCompact`, both triggers) — first writes this session's mechanical snapshot `<git dir>/agentic-workflow/snapshots/<session>.md` (worktrees, active ledger + `Next up:`, open PRs via `gh` bounded at 3 s, last 5 user requests, last assistant text; secrets redacted, 0600, never tracked); a manual `/compact` **BLOCKS** until this session has written its handoff (override: `/compact --force-compact` or `AGENTIC_WORKFLOW_COMPACT_FORCE=1`); auto-compaction is never blocked. Body: `hooks/lib/pre-compact.sh` |
| Tool call | **Handoff gate** (governance, `PreToolUse`, every tool) — at the urgent band (≥85% of the auto-compact point: effective window − 33,000 (`CLAUDE_CODE_AUTO_COMPACT_WINDOW`, else settings; 1,000,000 when unset); byte band as fallback) with no handoff written by this session, **BLOCKS** every tool except Read/Grep/Glob/AskUserQuestion, `/agentic-workflow:handoff`, its Bash lines and the Write/Edit of the local handoff; the block names path, branch and time; fails open to a nudge after 5 blocks (managed only); never engages outside a git work tree. Body: `hooks/lib/handoff-gate.sh` |
| Session start | **Conform-check** (governance, `SessionStart` matcher `startup|resume` — never `compact`) — runs the plugin's `tools/conform.mjs --brief` against the cwd: a versioned ladder of structural expectations (protocol stamp vs installed plugin; §10 **Staging** / **Issue tracker** rows; active ledgers carrying `Estimate:` / `Sessions used:` and exactly one `Next up:`; `docs/product/roadmap.md` as the epic view; a generated (not hand-written) backlog view; `tools/catalog.mjs` present and current; the `docs/product/catalog/` files; the §10 **Ceremony profile** row and §10.2 table, checked by `tools/ceremony.mjs check` — a `proposed` profile passes; the §10 **Attribution** row and its `.claude/settings.json` mirror). Gaps → a ≤3-line advisory naming the count, the first gap, and `/agentic-workflow:sync`, which applies the SAME ladder; silent when the cwd is not adopted, when conformant, when node/the script is missing; once per session; filesystem-only; never blocks. *Incident (2026-08-19):* a project adopted on v1.43 ran on v1.46 with ledgers that lacked the budget fields — the overrun stop could not fire — and nothing said so |
| Session start | **Obligations-due** (governance, `SessionStart` matcher `startup|resume` — never `compact`: compact-resume owns that beat, and the two directives must not compete) — grep-counts unticked `- [ ] OB-` rows in `.plans/OBLIGATIONS.md` plus unticked `- [ ]` rows inside any mission ledger's `## Closing` section, and injects a ≤3-line advisory naming both counts, the oldest unticked row (register first — it is append-only, so its first unticked row waited longest; bounded to 140 characters), and `/agentic-workflow:settle`; **grep-only, no network** — it never runs `gh` and probes no row's condition (the real probes live in `/agentic-workflow:settle`, `/agentic-workflow:end`, and `/agentic-workflow:check`); four silencers exactly: no register and no `## Closing` block anywhere → silent, zero unticked rows → silent, once per session (a silent dispatch does not consume the session's one advisory), always exit 0 on every path; advisory, never blocks |
| Foreign runtime (`codex`, `claude-p`) | A `claude-p` child is Claude Code bounded by `--restricted` + an allowlist (§9). Inside a `codex` run **none of the rows above fire** (Claude hooks fire only on Claude tool calls). Codex parity is two things: the **execpolicy rules file** (`templates/codex.rules`, deployed to `<repo>/.codex/rules/agentic-workflow.rules` — inert until `/agentic-workflow:connect codex` trusts the repo in `~/.codex/config.toml`) whose literal `prefix_rule` tokens forbid push / commit / tag / `gh pr create` / `gh pr merge` / `git -C`, the wrapper/prefix bypasses (`sh|bash|zsh -c`, `env`, `command`, `nohup`, `xargs`, `timeout`, `git -c …`, `gh api`), and the **sandbox mode** the adapter derives from the role's `tools:` (read-only / workspace-write; network for builders only); the distillate's `high_impact_touched` replaces the docs-reminder. **NOT replicated:** the §14 publish-host guards — inside Codex, `tools/publish-gate.mjs claim`'s refusal is the ONLY mechanical publish check; a networked builder is a named gap (OB-17, #81) |

Blockers exit 2 (hard stop); reminders exit 0. Guardrails catch autopilot
mistakes; they never replace judgment. Checks evaluate in the command's
**target repo** — a leading `cd <dir>` or `git -C <dir>`, else the session
cwd — and read **pre-execution** state: branch-switching and pushing belong
in separate commands.

## 4. Session lifecycle (the default altitude)

**Open** — route the work (§1); create/checkout the branch (never the default
branch); if part of a mission, read the ledger → `Next up:` → that brief.

**Work** — smallest change meeting the acceptance criteria; follow repo
conventions (the project's conventions file is the engineering source of truth);
tests accompany behavior changes; deviations from a brief are allowed but MUST be
logged in the ledger.

**Close** — gates green (§10); live verification if there's a runtime surface
(§2, principle 5); commit (`type(scope): description` — for mission sessions
`<mission>(S<n>): summary`); push the branch; PR with summary + test plan;
**update the record** (§6.1 — spawn the `chronicler` agent, then republish the
owner status page); **never merge the default branch yourself** — HITL merges
(merging often auto-deploys). **Finishing a mission** (its last checklist row
ticking)? The close falls through to the settle close-gate first: read the
ledger's `## Closing` block — while any `[ ]` obligation row remains, the
mission may not be reported closed; `/agentic-workflow:settle` fires or
promotes each row, and only then is the `Closed:` stamp written (§5).
Post-merge record edits ride ONE `chore/<mission>-bookkeeping` branch and PR
per mission close (`end` reuses an open one); the agent may merge it under the
§10 `records-only` scope — so a mission needs at most two PRs.

**The queue — one place work waits.** Every open item — bug, review nit,
feature, deferral, `/agentic-workflow:operate` finding, `/agentic-workflow:retro`
action — is an issue in the §10 **Issue tracker** (GitHub Issues via `gh` when the
remote is GitHub), labelled `type/{bug,feature,debt,ops}` and `size/{XS,S,M}`,
optionally `epic/<id>` and `surface/<name>`. A user report filed through the in-app support channel carries `source/user` (the only label the bug-loop modes read), moves through exactly one `loop/{fix,diagnose,diagnosed,escalate,ready}` at a time, and `needs-info` when the report contract is incomplete (`templates/support-channel-spec.md`). Markdown backlogs are **generated
views** of that queue, never hand-appended; the roadmap
(`docs/product/roadmap.md`, `templates/roadmap.md`) holds epics, the owner's
ranking and pointers — **never per-item status**. A deferral is a decision doc
plus a *closed* issue that links to it, not a third prose copy.
`/agentic-workflow:groom` keeps the queue true — it probes every open item
against the tree (anchors present, merged commit an ancestor of the default
branch, behavior proven), closes what shipped **with quoted evidence**, flags what
went stale, re-sizes the rest, and regenerates the view; `/agentic-workflow:next`
recommends ONE item from it; `/agentic-workflow:mission` and `/agentic-workflow:fix`
take one item out and close it on merge; `/agentic-workflow:operate` and
`/agentic-workflow:retro` write into it. *Incident (orderly, 2026-08-19):* an
append-only `BACKLOG.md` reached 123 KB / 119 open boxes with shipped items still
listed under "small effort", while a hand-reconciled roadmap marked every entry
shipped or deferred — two files, no consumer, no truth. A record nobody reads
back goes stale; an append-only one goes stale by design.

**Context discipline** — at ~25% usage, finish the current edit to a compiling
state, verify, write the handoff, end. A clean half-session beats a degraded full
one. Finished early (<15%)? Pull the next same-phase brief (checkpoints always
end a session). For a long *interactive* session with no natural session end,
`/agentic-workflow:handoff` writes a fresh-self re-read manifest so the reset stays lossless
(§6.2) — never lean on the auto-summary.

**Reflex backstops** — four §3 governance hooks keep a *running* session
on-protocol without being read: the *mission-budget* hook surfaces the active
ledger's `session k/N` + first `Next up:` every turn and turns into the
overrun STOP at 1.5× the estimate (§5 LA-1); the *beat-enforcer* nudges a
not-started beat (`chronicler` at close, `reviewer` at a checkpoint) at the moment
you try to close or advance; *compact-resume* fires the moment the context
window is compacted and is never silent (OQ6): with an active ledger it directs
a verbatim re-read of the ledger and the last handoff; with no ledger it falls
back to the freshest handoff — local, `docs/product/session-handoff.md`, or this
compaction's mechanical snapshot — stating freshness — stamp preferred,
mtime fallback — so a stale handoff reads **SUSPECT** ("treat the handoff as a
lead, not the truth") rather than being trusted outright; with neither record it
names `git log -5`, `git status` and `.remember/now.md` and tells you to flag
the gap to the human rather than proceed on the compaction summary; and
*handoff-budget* nudges once context tokens
(cumulative transcript bytes as the fallback) cross an advisory or urgent band,
telling you to write/refresh the handoff before compaction takes the window.
All four are advisory — they steer the session back to the ledger, never block
it. Two more hooks do block, both for the handoff: the *handoff gate* refuses
tool calls at the urgent band until this session writes its handoff (the
handoff work itself always runs), and the *pre-compact snapshot* records the
facts before every compaction and refuses a manual `/compact` until then. (§3's other two governance hooks fire at the session's edges
rather than during it: the *router* before the work starts, and
*obligations-due* at session start — surfacing how many deferred obligations
sit unticked so a due condition meets a session that can act on it.)

## 5. Mission lifecycle

**A mission is one session and one review by default.** The planner writes one
brief and `Estimate: 1 session`; one builder session runs it; one fresh
one-shot reviewer verifies it; it lands via **staging → verify → PR to the
default branch**. Multi-phase missions are an explicit opt-in
(`/agentic-workflow:mission "<name>" phases`) that carries an honest session
estimate and a hard overrun stop. **`.plans/` is tracked in git, never
gitignored** — the ledger is the record that survives a crash, a clone, and a
worktree; the conform ladder flags a gitignored `.plans/` (junk like
screenshots gets targeted sub-ignores instead). The plan trio, written by a
dedicated planning session:

| File | Job |
|---|---|
| `.plans/<mission>.md` | Master plan: numbered tasks with acceptance criteria, **locked decisions (dated)**, risks, open questions each with a recommendation |
| `.plans/<mission>.sessions.md` | One brief per session: pre-resolved reads (file → measured line count → anchors), do/verify steps, read budget; phases with named branches |
| `.plans/<mission>.state.md` | Ledger: checklist, open questions, **standing steers** (human steers quoted verbatim, captured at checkpoints only), deviations log, handoff log (≤10 lines each, newest first), `Next up:` — which must name the same next beat wherever it appears in the file. Checklist glyphs: `[ ]` not started · `[~]` in-flight / deferred / awaiting owner · `[x]` done — the beat-enforcer nudges only on a not-started `[ ]` checkpoint/reviewer/chronicler row, so set `[~]` when a beat is picked up or parked. Every ledger also carries a `## Closing` block — deferred obligations in the OB grammar (`do:` / an observable `when:` / `probe: <command | manual>`), read by the mission-close gate below |

The per-change gates a mission runs, in the gate-cell grammar of
`templates/gate-classes.md`:

<!-- checkpoint-gates -->
- plan-judge · reviewer · none — the trio review before any brief spends a session
- phase-reviewer · reviewer · none — the tier escalates by the diff's class (LA-5)
- staging-verify · reviewer · none — `/agentic-workflow:verify` on staging before the PR
- counsel · human · none — the advisor red-team before a human gate
- multi-vote-audit · reviewer · security-boundary — the lens-partitioned V4/V5 audit
- chronicler · record · none — a record beat, not a review
- mission-close · human · release-cut — the close gate over `## Closing`
<!-- /checkpoint-gates -->

Rules: briefs pre-resolve targets so execution sessions never explore; one branch
per phase, merged at checkpoint per the **gate policy** below; migrations and
CI/deploy-touching changes get extra checkpoint scrutiny.
<!-- rule: one-corrective-retry -->
**one-corrective-retry** — a failing session or agent is re-spawned once with
a corrective note, then escalated to the human.
<!-- /rule -->

**Plan-judge — the trio is reviewed before any brief spends a session.** As soon
as the planner returns the trio (automatically in `/agentic-workflow:mission` §1
`plan` mode, on every `replan`, and in `/agentic-workflow:plan`), the
orchestrator spawns a **fresh, read-only, one-shot `reviewer` in plan-judge
mode** over the trio — a `reviewer` *mode*, not a new agent. Per brief it checks:
done criteria a named gate verifies · reads pre-resolved with line ranges · no
probe a doc lookup settles · decisions consistent with the source memo/issue ·
size within budget · the security-boundary flag set where the Fable tier applies ·
`Estimate:` = briefs + checkpoints only. It returns **APPROVE** or **REVISE**
with per-brief findings (≤ one page); the planner revises **once**, a **second
REVISE surfaces to the owner**. Most correctives trace to a brief defect an
up-front read would have caught — the judge spends one read-only pass to save the
session (#79).

**Convergence rules** (each one names the incident that produced it — orderly
`docs/WORKFLOW.md §12`, 2026-08; the mission-budget hook in §3 is their
mechanical half):
- **Estimate + count (LA-1).** The ledger header carries `Estimate: N sessions`
  (planner; counts **briefs + checkpoints only** — a corrective is counted when
  it fires, never pre-booked, #79)
  and `Sessions used: k` (orchestrator — incremented **write-ahead** at every
  brief, corrective, `continue` and loop tick).
  <!-- rule: overrun-1.5x -->
  At **k ≥ 1.5 × N** the hook prints 🛑 OVERRUN on every prompt and the
  orchestrator MUST NOT start another brief: it gives the owner the scope
  decision — ship a defined subset now / continue at a revised estimate / abort —
  with the remaining phases and what each buys, records the answer as a dated
  locked decision, and only then revises `Estimate:`.
  <!-- /rule -->
  *Incident:* multi-venue-manager, planned 18 sessions,
  ran ~44 over ~28 hours; every phase justified, no choice ever offered.
- **No standing agents (LA-5).** Reviews, counsel and audits are one-shot
  spawns at decision points (checkpoint, merge, gate verdict, scope change). A
  resident/supervisor agent is resumed over its whole transcript on every beat,
  so its cost rises for the life of the mission; one is permitted only under
  an explicit owner line in the ledger (`Standing agent authorized: <role> —
  <date> — "<words>"`), beaten on decisions only, cost re-quoted every ~3
  beats, killed when its remit ends. The reviewer flags any without the line.
  Model tiering is unchanged in principle (opus builders) but the **reviewer
  tier keys on the change's RISK CLASS, not its diff size**:
  <!-- rule: fable-boundary -->
  Fable is required for any review whose diff touches a class whose
  reviewer tier is `top` in `templates/gate-classes.md` — a two-line diff
  included.
  <!-- /rule -->
  The saving is in shape (one-shot, at decision
  points), not tier. And a security/auth/money review must **close the threat,
  not just verify the diff** — step outside the changed lines for a second
  path to the same asset (orderly #605→#730). A miscalled tier is a process
  finding. A project may opt out of this escalation per-project by tuning the
  reviewer's `boundary_escalation: off` (#91) — the tuned tier then stands for
  boundary diffs, and the reviewer records a process finding when the tier reads
  as miscalled.
  *Incident:* six supervisor beats ≈ 1.08M tokens, 94% of a session's top-tier
  review spend, against 70k for the one-shot review that found the real defects.
- **Write-ahead at every merge, gate result, and gate SPAWN (LA-6).** Builders
  have a session boundary that forces a write; the orchestrator does not. The
  ledger is written at every merge to staging, every verify result, every
  review verdict, every PR opened — and one line when a long gate is SPAWNED
  (what, on which range, when), because an unrecorded in-flight review is
  indistinguishable from a stall to any watcher — not at session end. *Incident:* a checkpoint
  review, three merges and a verify went unrecorded; a compaction erased them.
- **Exactly one `Next up:` (LA-7).**
  <!-- rule: one-next-up -->
  Keep exactly one `Next up:` line. Supersede by renaming the old line
  (`SUPERSEDED next-up (historical):`); the hook reads the first and warns on
  duplicates; the lint backstop fails on disagreement.
  <!-- /rule -->
- **Ceremony skip (§10.2).**
  <!-- rule: ceremony-skip -->
  A gate whose effective §10.2 cell is `skipped` writes exactly one ledger
  Deviations line `gate <id> skipped — ceremony (<signal|override YYYY-MM-DD>)`
  via `ceremony.mjs effective <id> --log`; an `optional` gate the caller does
  not run writes `gate <id> optional, not run — ceremony (…)` via `--log
  --not-run`; any other cell runs the gate; a gate with no §10.2 row runs.
  <!-- /rule -->
- **Unattended ask (§6.2).**
  <!-- rule: unattended-ask -->
  Under `AGENTIC_WORKFLOW_UNATTENDED=1` no command may wait on a human
  in-session: `AskUserQuestion` is unavailable; a decision is opened with
  `node ${CLAUDE_PLUGIN_ROOT}/tools/gate.mjs open --class decision …`, its id
  recorded in the ledger, and the round ENDS; the next round reads the answer. Commands whose purpose is an
  interactive setup (`adopt`, `bootstrap`, `connect`, `sync`, `tune`, `welcome`,
  `doctor fix`) never run unattended — `runner.mjs next` never picks them.
  <!-- /rule -->

  These six rules have ONE prose home — this §5, each fenced
  `<!-- rule: <id> -->`; everywhere else in the plugin is a one-line pointer
  (`(§5 LA-n)`) or a byte-identical `<!-- rule-copy: <id> -->` block, and
  `tools/lint.mjs` (`checkRuleDedup`) fails a second prose statement outside the
  fences. The guard covers the **plugin tree only** — never a venture's own
  `docs/WORKFLOW.md` copy, which this repo's lint never reads.
- **Hotfix path (Lane A): when the defect is live on the default branch and
  staging has diverged, do NOT land the fix on staging.** A fix branched from
  the default branch and merged into a staging branch that is far ahead
  (commits + migrations) verifies a build that is not the fix, risks
  conflicts, and double-lands at the eventual promote. Instead: verify on a
  preview/branch deploy of the fix branch (the §10 Staging row's escape
  hatch), or a local real-client run against a scratch datastore, driving the
  actual defective flow; record the deviation + the verification target in
  the ledger; open the PR to the default branch as usual. The fix reaches
  staging via the normal promote/back-merge, never a direct landing.
  *Incident (orderly #605, 2026-08-19): staging sat 128 commits + 7 migrations
  ahead of main; landing a main-based security fix there would have made
  "verified on staging" a claim about the wrong build.*
- **Staging → verify → PR (venture flow).** On APPROVE the phase branch is
  merged into `staging` (created from the default branch if absent, recorded
  in §10), the staging deploy is confirmed green **on the diff-bearing
  commit** (`node tools/ci-wait.mjs <full-sha>`, run in the background — exit 0
  is the only green; no-runs and a never-triggered expected workflow are
  failures; a PR-level check summary is not evidence, LA-8),
  `/agentic-workflow:verify` runs against the staging URL — and staging is
  evidence only insofar as it exercises the SAME image/release/deploy commands
  AND the same connection topology as production (a pooled connection rejects
  what a direct one accepts: the release wrapper passed `lock_timeout` as a
  startup option — staging's direct Postgres took it, prod's PgBouncer
  FATAL'd, and the prod release aborted safely; migrations belong on the
  DIRECT database URL in every environment) (*incident, orderly #586: `fly.staging.toml` ran an old inline
  migrate command while `fly.toml` ran a wrapper script the Docker image never
  contained — staging green while the prod release phase would have
  MODULE_NOT_FOUND'd with zero of 7 migrations applied; a whole-range Fable
  re-gate caught it at the merge*) —,
  and only then does the PR to the default branch open. The human merges that
  PR (or the agent under a delegated §10 Merge policy). Never straight from a
  phase branch to the default branch.

**Gate policy** (chosen at mission start; default `human-merge`) — applied
AFTER the phase has landed on `staging` and verified there:
- `human-merge` — on a green staging verify, open the PR to the default branch
  and pause for HITL to merge it. Where the §10 **Merge policy** is
  `agent-may-merge`, the orchestrator may merge the reviewer-APPROVEd,
  staging-verified PR itself (logged in the ledger) instead of pausing — the
  delegation covers *who clicks merge*, never *skipping the review or the
  staging verify*. Under `agent-may-merge (records-only, delegated <date>)`
  the delegation covers ONLY a PR whose every file is a record path — the hook
  enforces the allowlist from the PR's file list; the feature PR stays the
  human's.
- `batch` — phases accumulate on `staging` (each verified as it lands) —
  **never the default branch**, so the push-block guardrail (§3) and the merge
  authority (§11 safety boundary) stay intact — and HITL merges staging → default
  once, at the batched end-of-mission (or launch) confirmation. Used by
  `/agentic-workflow:autopilot` when the flight plan says "only stop at hard
  gates".

**Checkpoints** end every phase: the independent `reviewer` agent (fresh context)
re-runs all gates, diff-reviews `base..head`, performs deferred manual/live items,
checks claimed deviations against the actual diff, restores datastore state (§10),
and returns APPROVE / REQUEST CHANGES with concrete findings plus a **scorecard**
(per-lens 0–3; at routine checkpoints only the lenses the diff touched — the
binary verdict stays the gate signal, scores are diagnostics for the pillar-health
panel). Review fixes land as their own ledger entries (`S<n>-fix`).

**Adversarial multi-vote — high-stakes gates only.** At exactly two lifecycle
points — the V4 audit and the pre-launch (V5) review — the orchestrator spawns
2–3 fresh `reviewer` instances, lens-partitioned (security + efficiency /
UX + DX / QA + architecture), instead of one. Merge conservatively: any
REQUEST CHANGES blocks; findings are unioned; the same finding from two
reviewers raises its confidence. Routine checkpoints stay single-reviewer —
this is where review cost is spent deliberately, not everywhere.

**Mission close & deferred obligations.** A promised action with an observable
condition and no trigger yet ("reap the branches once the human's merge deploys
green", "re-measure once the corpus grows") parks instead of evaporating: as a
row in the active ledger's `## Closing` block — `- [ ] <id> · added YYYY-MM-DD
(<source>) — do: <action> — when: <observable condition> — probe: <command |
manual>`, where a `when:` names a state a probe can check, never a clock — or,
when it outlives its mission, promoted (`[~] … → OB-<n>`) as a verbatim copy
into the repo register `.plans/OBLIGATIONS.md`. Each row's source parens end
with a marker: `(<source>, pre-merge)` rows fire on the phase branch before the
checkpoint and ride the feature PR; `(<source>, post-merge)` rows fire from the
mission's one bookkeeping PR; a row with no marker is legacy, read as
post-merge. Rows are never deleted: a fired
row ticks `[x]` and appends `· fired YYYY-MM-DD (<evidence>)`. The close gate:
a mission may not be reported closed while any `[ ]` Closing row remains —
`/agentic-workflow:settle` is the close step (probe every row, fire the
condition-met safe class — including branch reaping behind the deploy-green
ladder — surface the rest, refuse the close otherwise), and only a fully
fired-or-promoted block takes the `Closed: YYYY-MM-DD` stamp; the lint backstop
enforces the same rule fail-closed. The obligations-due reflex (§3) surfaces
due counts at session start; the `end` and `mission` commands route a finishing
mission through this gate — the checklist is the authority, and "zero open PRs"
is never a completeness signal.

**Hand-off across machines and sessions.** The tracked ledger is what makes a
mission portable: its edits are committed on the mission branch and pushed
like code, so another machine is `git pull` + `/agentic-workflow:mission
"<name>" continue` away from resuming exactly where the last one stopped.
Rules: **one driver per mission at a time** — hand off by pushing, never by
running the same mission from two places (the budget fields would
double-count and the header lines conflict); a session that stops — cleanly
or mid-flight — **commits and pushes the ledger before it ends** (write-ahead
already requires the commit; the push is what makes the hand-off real); and
`continue` **pulls first** — the ledger at origin is the state, the local
copy is a cache.

**Loop mode.** The ledger makes missions loop-drivable: a recurring
`/loop /mission "<name>" continue` (or a scheduled agent) has every tick read
the ledger, increment `Sessions used:`, execute exactly one brief or
checkpoint, write the handoff, and end — the overrun stop applies to ticks
exactly as to interactive runs. A tick = one brief + its gate + ≤1 corrective;
under a `Tick budget:` (Unattended preset) the orchestrator resets `Tick tokens:`
at tick start and writes it and `Mission budget:` (Σ) after every brief;
🛑 TICK BUDGET → no further brief: write the ledger, post to the owner channel
when configured, end the tick; 🛑 MISSION BUDGET → the owner's scope decision. A `/loop` tick does NOT reset the context window — `/loop` is
session-scoped, and ticks accrete in the same transcript; genuine fresh context
requires `/clear`, a new session, or a scripted `claude -p`. What makes loop
mode safe is that **state lives in files**: any tick can be run from a fresh
context without losing anything, a crashed tick loses nothing, and the human
can stop the loop at any gate. The same applies to
`/agentic-workflow:autopilot continue` at venture scale (§11).

The trio is authored by the `planner` agent and driven by the bundled `/agentic-workflow:mission`
command (plan · run · continue · replan). Technical open questions may be routed
through the `architect` for an options memo before they reach the human — the
human still decides. The `planner` explores once and
pre-resolves every brief's targets; `/agentic-workflow:mission` orchestrates execution phase by
phase, spawning specialist implementers per brief and the `reviewer` at each
checkpoint. The planner can also **convert an existing plan document** into the
trio (its decisions arrive locked, not re-litigated), and **replan** re-evaluates
a trio against current reality — ledger reconciled with git, pending briefs
re-resolved, invalidated locked decisions surfaced to the human rather than
silently changed.

## 6. Roles

| Role | Who | Duty |
|---|---|---|
| **Implementer** | The main session agent, or a **specialist implementer** subagent (`backend`, `frontend`, `security`, `devops`) — used for a domain slice or to run slices in parallel in a mission | Route, build to convention, verify, document, hand off |
| **Reviewer** | The `reviewer` agent — always a fresh context | Checkpoint reviews; pre-merge review of risky changes; four pillar lenses + QA + architecture in one pass |
| **Chronicler** | The `chronicler` agent | Keeps the record (§6.1); documents, never touches product code |
| **Curator** | The `curator` agent | Owns the §13 portfolio commons lifecycle — harvest, single-best-match (k=1) brokering, freshness, write-back; never decides product direction, ships product code into a venture, or merges |
| **HITL** | The human owner (§10) | Answers open questions, merges the default branch, owns deploys and anything irreversible |

**Specialist implementers** carry their domain's pillar bias — `backend`
(data integrity, idempotency, migrations, efficiency), `frontend` (the UX pillar,
real-client verification), `security` (fail-closed hardening, least privilege),
`devops` (CI/CD pipelines, deploy config, releases, rollback).
They compose with, and never replace, independent review: a specialist BUILDS,
the fresh-context `reviewer` VERIFIES. No specialist self-approves, merges, or
pushes the default branch. Reach for them when a session has a clear single-domain
slice, or when a mission has parallel slices that can run at once; a plain session
on the main agent is fine for small or cross-cutting work.

**Done means** (done-rules 1–4, `agents/backend.md` / `agents/frontend.md`):
migration applied + schema confirmed live by query · superseded code removed
and unreferenced · rollout sequenced primitive → sites → gate once · a
deviation from a dated decision stops before coding (hand-off status
`deviation`).

**Roles are runtime-neutral: the prompt is the role, the runtime is a spawn
detail.** A role runs on `claude` (the Agent tool, the default) or on a foreign
runtime like **Codex** (`tools/run-codex.mjs`, §9) when the mission's tune table
or a brief's `runtime:` field says so — the same role prompt, read list, and
return distillate either way. What differs is only mechanical: inside Codex the
guardrails are the execpolicy rules file plus the sandbox mode (§3), and the
**orchestrator**, not the run, writes the ledger and the commits.

**Presets** set every role's tier at once: `/agentic-workflow:tune preset
<name>` from `templates/tune-presets.json`, recorded in the §10 **Tune preset**
row; a per-agent tune still wins for its agent.

**Intake** (`intake`) is the front-door classifier for an un-invoked request:
when a plain-language work request arrives mid-chat with no command (the router
hook nudges it), the orchestrator spawns `intake` to classify its altitude
(mirroring `/agentic-workflow:next`'s tree — raw idea → brainstorm, defined feature → plan →
mission, small isolated → fix, unsure → next), shape it into a crisp problem
statement, and RETURN the recommended `/agentic-workflow:` route. It only reads and
recommends — it never runs commands, spawns agents, builds, or merges; the
**orchestrator drives** the recommended flow and the human owns every gate. It
also distinguishes a work request from plain conversation, never command-ifying
chat.

**Brainstormer** (`brainstormer`) works at the very front of V0, upstream of the
researcher: it turns a raw, fuzzy idea into 2–3 genuinely distinct framings —
each with the bet it makes, who it serves and who pays, the core value, and its
riskiest assumption — for the human to choose between. It questions the premise,
not just the solution; it is a thinking tool, not an evidence tool (no market
data required). Convened via `/agentic-workflow:brainstorm` (or `/agentic-workflow:bootstrap` at V0); it seeds
`docs/product/idea.md` with the chosen framing and hands off to the researcher
to validate. Like the advisor it is gate-bound, never ambient — and it never
decides, validates, designs, or builds.

**Researcher** (`researcher`) works upstream of code, in V0: it validates the
problem, sizes the market, maps competitors, and pressure-tests the riskiest
assumption with cited evidence for AND against, drafting `docs/product/idea.md`.
Like the reviewer, its value is independence — it hunts disconfirming evidence
rather than selling the idea. It informs the human's go/no-go; it never decides.

**Planner** (`planner`) decomposes an already-decided mission into the `.plans/`
trio, doing the expensive exploration once so execution sessions never do. It
pre-resolves every brief's targets and sizes them to the context budget; it does
tactical decomposition, not strategic scope (main session + HITL own that). Driven
by `/agentic-workflow:mission`.

**Architect** (`architect`) is the technical consultant for shape-before-build
decisions. At V1 it authors the stack decision and data-model sketch as option
memos — 2–3 options, tradeoffs, reversal cost, a recommendation — under
`docs/product/decisions/`; during missions it digests technical open questions
into decision-ready memos. It also authors and maintains the two living system
docs the implementers build from — `docs/product/engineering/architecture.md` (components,
data model, invariants) and `docs/product/engineering/interface-contract.md` (the
frontend/backend boundary that keeps parallel slices from diverging) — thin,
intent-and-contract only, pointing at the code index rather than re-narrating
code. It consults; the human decides (dated locked
decisions), implementers build, the reviewer verifies — it does none of those.

**Advisor** (`advisor`) is the decision red-team: the reviewer's counterpart
for judgment instead of code. Convened at the human gates via `/agentic-workflow:counsel` — 2–3
fresh instances, lens-partitioned (technical / market / financial, plus
behavioral for engagement-critical decisions) — each
argues the strongest case AGAINST the pending recommendation with cited
evidence and returns counsel (proceed / proceed-with-changes / hold), merged
into a one-page brief recorded in the decision log. It never decides, never
blocks, never edits the artifacts it critiques — and it is bound to the gates,
never ambient.

**Designer** (`designer`) works at V1–V2 and for redesigns: it surfaces several
distinct brand/UX directions for the owner to choose from, then organizes the
chosen one into a design-token system the `frontend` agent implements. It also
owns the **UX brief** (`docs/product/ux-brief.md`: personas grounded in the
researcher's evidence, user journeys with acceptance criteria, and information
architecture) at V1 — what the `frontend` builds from — and runs the
heuristic usability evaluation in the V4 UX audit (flagging its own
independence caveat). It proposes and organizes; the owner picks; frontend
builds.

**Marketing** (`marketing`) works at V5–V6: it turns the V0 evidence and the PRD
into launch assets under `docs/product/launch/`, one file per deliverable —
positioning (statement, ICP, pillars), landing-page copy, per-channel
announcement drafts in the owner's voice, a post-launch content plan, and a
`launch-plan.md` index carrying the channel plan and launch metrics. At V6 it
reviews the funnel, keeps the content plan current, and proposes channel
experiments as growth-mission candidates. Its copy is product-truthful (claims
trace to evidence or shipped behavior). It drafts; the **human publishes** —
outward publishing sits on the safety boundary (§11).

**Business** (`business`) owns the venture's viability math and business
documents (`docs/product/business/`): the business model (value metric, revenue
model, cost to serve, unit economics), the pricing strategy, and a one-page
executive summary refreshed at every stage transition. It proposes at V1
(model + pricing hypothesis with the PRD), finalizes against measured costs at
V4–V5, and proposes pricing experiments at V6. It proposes with evidence from
the V0 research; the **human decides** model and prices — and it never spends
or charges (§11 safety boundary).

**DevOps** (`devops`) owns the delivery pipeline as a first-class artifact —
CI/CD, GitHub Actions workflows, deploy config, environments, releases, rollback.
It lays the pipeline at V2 and prepares the launch at V5, co-owning CI security
posture with `security`. It prepares deploys/releases; the human fires the
irreversible ones (see §11).

**Ops** (`ops`) owns V6 operations: error/monitoring triage ranked by user
impact, runbook truthfulness, postmortem drafts, and infra-cost review against
the business model — each finding converted into a ranked, runnable mission or
session candidate. It is read-only against production; restarts, rollbacks, and
deploys are the human's to fire. Usually convened via `/agentic-workflow:operate`. In `/agentic-workflow:operate diagnose #N` it reads the venture's signal table only, posts observed / not checked / cause / action / who / a draft client reply, and fires nothing.

**Writer** (`writer`) is the optional copy & content craft specialist —
convened when a slice is copy-heavy (landing-page pass, UI-string sweep,
articles/docs, terminology audit), never a mandatory stop. It owns the **copy
kit/glossary** (`design/brand/copy-kit.md`, seeded by the `designer`): voice
rules, one-term-per-concept glossary, and string patterns applied per surface —
UI, marketing, docs. Every agent writes to the kit; the writer is the
specialist who maintains it and does the heavy drafting. It never publishes
(§11), never invents claims, and never owns positioning (`marketing`) or the
brand voice itself (`designer`).

**Analyst** (`analyst`) is the venture's measurement engine. It owns the
tracking plan (every event, and the question it answers), reads the numbers,
and hands cited conclusions to `marketing` (funnel), `business` (unit
economics), `ops` (trends), and the efficiency audits — so the venture runs on
one set of measurements instead of three improvised estimates. It specifies
instrumentation (implementers wire it, with review) and never invents a
number: unmeasured stays "unmeasured".

**Compass** (`compass`) holds the venture's *direction*: where the hooks keep the
orchestrator on protocol, `compass` keeps it on **purpose**. It owns
`docs/product/north-star.md` (human-owned Purpose + worthy-progress definition +
a live done-vs-roadmap rollup it maintains) and runs at strategic beats — a new
`intake` request, a phase-end, a periodic `/agentic-workflow:operate` sweep, or
on demand — judging whether the work in flight advances the end-goal. On a
concrete, named strategic drift it fires ONE **Alert-tier §12** owner
notification (severity- and frequency-gated so it never cries wolf, secrets by
name only, owner-only). It flags; it never decides, kills, builds, or merges —
purpose-misalignment is the human's call. Distinct from `advisor` (red-teams one
pending decision) and `analyst` (measures numbers); it runs independently of
`intake` and is never a hard gate on a route.

### 6.0 Writing for the owner (the plain-report rule)

A report is judged by what the owner can DO with it, and the owner was not in
the session. Every surface that talks to a person — orchestrator reports,
owner-channel notifications (§12), the status page and JOURNEY, any "decision
needed" message — follows the **`plain-report` skill**: define every id/term
the first time (`OB-6` means nothing to the owner — write "the split-payment log
check (OB-6)" once, then the id), lead with the action not the preamble, explain
instead of repeating, cut AI vocabulary and puffery, and use the plain word.
Structured status (gate tables, before/after) stays tabular; narrative prose
gets plain sentences. *Incident (orderly, 2026-08-20): a correct 20-hour session
handed the owner internal shorthand and a bare deadline date it never explained,
and took two rewrites to say the plain thing.* It does NOT touch commit messages
(fixed format), ledger rows (data), or code.

### 6.1 Documentation of record (Chronicler)

Three artifacts kept current so the project's story survives any single session:

- **`CHANGELOG.md`** — technical, Keep-a-Changelog format, PR-referenced.
- **`docs/product/JOURNEY.md`** — posterity, plain-language narrative, append-only.
- **`docs/product/overview.html`** — the owner's **live status page**: current
  stage, work in flight, owner action items, pillar health, timeline. Self-
  contained HTML published as a Claude Artifact to a stable URL (recorded in the
  file's `artifact-url` comment) the owner keeps bookmarked.

**When**: at session close, at stage transitions, and once at mission close
(never between phases, #133). The
implementer spawns the chronicler with a summary (PRs, deviations, incidents, any
stage change); the chronicler edits the three files, then the **main session
republishes** `overview.html` via the Artifact tool to its recorded URL
(subagents cannot publish artifacts). Task-altitude changes update CHANGELOG only.

**The catalog — what the product IS (state, not history).** The three
artifacts above say what *happened*; a fresh session that has to replay them to
learn the current shape builds on old knowledge. `docs/product/catalog/` holds
the current state, in two halves:

- **Derived, never stale** — `api.md` (every route: method, path, auth class,
  handler) and `data-model.md` (models, fields, relations, enums), generated by
  `tools/catalog.mjs` (shipped by the plugin, copied in by
  `/agentic-workflow:bootstrap` / `adopt` / `sync`) from the route files and the
  schema. Deterministic and sorted, so **`git diff` on them IS the API and
  data-model change log**; `--check` fails when they are out of date.
  `README.md` (≤40 lines, generated) carries counts + the last five changed
  features — the first thing a session reads.
- **Curated, rewritten in place** — `features.md` (`templates/catalog-features.md`):
  one row per capability — `id · name · status (live|changed|removed) ·
  marketable · audience · current behavior · anchors · last change · benefit`.
  The `chronicler` rewrites rows at checkpoints and `/agentic-workflow:end`
  (never appends; history stays in the CHANGELOG); `marketing` fills only
  `benefit`. Every row's **anchors must resolve** — `tools/catalog.mjs --verify`
  fails otherwise; `/agentic-workflow:groom` and the reviewer run it.

**Consumed, so old knowledge cannot be built on**: `/agentic-workflow:start`,
`/agentic-workflow:next` and the compact-resume directive read
`catalog/README.md`; the `planner` lists in every brief the `features.md` rows
and `api.md`/`data-model.md` sections whose anchors intersect the brief's
reads; builders read a row before touching its anchor and name the rows they
changed at hand-off; the `reviewer` REQUEST CHANGES a diff that touches
`server/api/**`, the schema, or a catalogued anchor without a catalog update in
the same PR (`--check` green, the row edited). **Marketing reads the catalog,
not the changelog**: landing page, launch assets, the sales kit's
`data:capabilities` and "What's new" draw facts only from rows with
`marketable: yes` + `status: live`. *Incident (orderly, 2026-08-19):* 304
routes, a 158 KB schema and an openapi endpoint with no derived inventory; a
1,848-line CHANGELOG as the only "what is built"; landing copy drafted from
that changelog. Sessions were building on old knowledge because nothing said
what the product is.

### 6.2 The context firewall — bounded returns & the fresh-self handoff

A context window fills mostly with **tool output** — file reads, command dumps,
subagent reports — not the dialogue. When it nears the limit the harness
auto-summarizes older context, and that paraphrase **dilutes fidelity**. The
defense is never a better summary; it is to keep the window lean and, when it
still fills, hand off to a fresh agent that **re-reads verbatim files** rather
than inheriting a summary. Two rules make that work:

**Bounded returns.** A spawned agent's final message to its caller is a
**distillate, not a transcript** — target ≤~15 lines: status · changed *paths*
(not diffs) · verify signal (green/red + first error — §2, "gates not logs") · deviation
*references* (not content) · what's next / to re-verify. The heavy reading and
building happened in the subagent's OWN context; only the distillate crosses
back. The caller ingests conclusions, not corpora (§2, principle 2), and pulls
detail from the named files on demand into its own budget. `advisor` (one page)
and `chronicler` (≤10 lines) are the model.

**Bounded writes.** The firewall has a write side. The orchestrating session
**authors only the ledger**, plus edits of roughly fifteen lines or fewer; any
longer document — a PR body, a report, a spec — is authored by a **subagent and
comes back as a path, not as content**. The reason is fidelity and division of
labour: the reading a document needs belongs in the window of the agent that
writes it, and a document the caller composes out of a subagent's distillate
sits one paraphrase further from the source files. This is discipline, not a
gate — nothing checks it for you.

**Unattended asks.** A round under `AGENTIC_WORKFLOW_UNATTENDED=1` never waits
on a human in-session — the rule is §5 `unattended-ask`.

**Delegated reads.** The read side binds the driving session too — interactive
work included, not just missions. Before pulling a large file or corpus into
the window, ask whose window the reading belongs in: when what you need is a
conclusion — a summary, an anchor list, a yes/no — spawn a subagent to do the
reading in its own context and return a bounded distillate, and spend your own
budget on ranged reads of only what you must see verbatim. Pulling a corpus
into the very window you are trying to preserve is how an interactive session
drifts toward compaction; the `Read` advisory reflex (§3) backstops the worst
case — a whole-file read of a large file — but the discipline, not the reflex,
is the lever. This is the same explore-once ethos that keeps a planner's briefs
lean (§5), applied at the moment of each read.

**The fresh-self handoff.** The interactive main session is context-disciplined
too — the same "ledger outlives the transcript" rule (§2, principle 1) and loop
mode (§5) that protect missions apply here. Externalize durable state to files
continuously; when context fills (past ~half for a driving/interactive agent),
run `/agentic-workflow:handoff` to write a **re-read manifest** (the local,
never-tracked `<git dir>/agentic-workflow/session-handoff.md`;
`docs/product/session-handoff.md` only for a shared handoff; the memory
directory is never a handoff — no hook reads it — goal, locked decisions, next, and *pointers* to the real artifacts), then the
human starts a fresh session that resumes from it. A new agent re-reading files
is lossless where an auto-summary is not; a sharp agent at low context beats a
tired one near the limit. Agents prepare the handoff; the human fires the reset.
If context compacts before the human fires that fresh session, `compact-resume`
(§3–§4) catches it automatically at the next `SessionStart`: absent an active
mission ledger, it falls back to this same handoff file, states its freshness
against the transcript, and re-reads it verbatim — the manual reset and the
automatic fallback are one mechanism reading one file, just triggered at
different moments.

## 7. Fulfilment: definition of done

DONE (§6 done-means) = gates green → live verification passed (real client for UI) → docs updated
when behavior/config changed → **catalog current** (`docs/product/catalog/`
regenerated and the feature row rewritten when a route, the schema, or a
catalogued anchor changed — §6.1) → PR merged by HITL → **post-deploy verification on
the deployed instance** for anything user-facing (`/agentic-workflow:verify` is the vehicle:
drive the real flow, confirm monitoring is receiving, record the result).
"Deployed and verified" is the finish line, not "PR open".

## 8. Evolution: the loop that improves the loop

- **Retro** after significant missions: what to keep/change lands as edits to THIS
  document or the guardrails — via PR like any other change.
- **Lessons become memory or docs**: project-derivable facts → repo docs;
  agent-behavioral lessons → auto-memory. Never both.
- **Stale-doc rule**: any session that catches docs lying about the code fixes it
  in the same PR.
- **Harness changes are code**: hooks, commands, agents, and this protocol are
  versioned and reviewed like source.

## 9. How this maps to the plugin

- Agents ship with the plugin: `intake` (front-door classifier — routes an
  un-invoked plain-language request by altitude), `brainstormer` (V0 idea-shaping,
  front of the lifecycle), `researcher` (V0 validation), `designer`
  (V1–V2 brand/UX, journeys/IA, V4 usability pass), `architect` (V1
  shape-before-build option memos), `business` (V1/V5/V6 model, pricing,
  business documents), `planner` (mission decomposition), `advisor` (decision
  red-team at the human gates, via `/agentic-workflow:counsel`), `marketing` (V5–V6
  go-to-market), `ops` (V6 operations), `analyst` (measurement engine),
  `compass` (holds the venture's direction — owns the north-star, flags strategic
  drift), `writer` (optional copy craft — owns the copy kit/glossary), `reviewer`,
  `chronicler`, and the specialist implementers `backend`, `frontend`,
  `security`, `devops` (CI/CD, deploy, releases).
- **Model tuning**: `/agentic-workflow:tune <agent> <model>` shadows a plugin agent with a
  project-level copy (`.claude/agents/`) whose only change is the model —
  upgrade an underperformer, `/agentic-workflow:tune <agent> reset` to restore the default.
  When a `TUNED`-prefixed variant of an agent exists, orchestrators spawn
  THAT one. Tunes are files: committed and reviewed like any harness change
  (§8). A tune may also set the **runtime** (codex), per-agent **effort**
  (both runtimes, #94), the **tools** list (which widens the codex sandbox),
  the **skills** list (loaded natively on claude, inlined on codex, #95), the
  reviewer's **boundary-escalation** (#91), the **prompt** body, or every agent
  at once (`tune preset`) — each
  stamped with the base version and a base hash, with `diff`, `rebase` and
  `reset`; `${CLAUDE_PLUGIN_ROOT}/tools/agents.mjs --json` prints the registry
  a wrapper reads (#93).
- Guardrail hooks (§3) install automatically.
- Commands: `/agentic-workflow:welcome` (the guided front door — orient, then
  guide or auto-drive, filling the project docs), `/agentic-workflow:brainstorm` (shape a raw idea into a chosen framing via the
  `brainstormer`, before validation), `/agentic-workflow:bootstrap` (bootstrap a project into this workflow),
  `/agentic-workflow:adopt` (one-command adoption for an existing project: bootstrap + convert
  existing plans + stage-gap report; `fill` mode also drafts the missing
  document deliverables, decisions pending), `/agentic-workflow:autopilot` (drive an idea to
  launch-ready, §11), `/agentic-workflow:mission` (plan + drive a multi-session mission),
  `/agentic-workflow:plan` (interview-driven feature planning: brief, journeys, memos,
  counsel, trio — in one command), `/agentic-workflow:counsel` (advisor red-team on a pending decision), `/agentic-workflow:audit` (on-demand
  adversarial pillar audit), `/agentic-workflow:release` (cut a version), `/agentic-workflow:verify` (post-deploy
  verification, §7), `/agentic-workflow:settle` (probe deferred obligations, fire the
  condition-met safe class — merged-branch + worktree reaping behind the
  deploy-green gate — surface the rest, and hold the mission-close gate),
  `/agentic-workflow:operate` (the V6 loop; `triage #N | diagnose #N | digest` modes for user reports from the support channel), `/agentic-workflow:publish` (the §14 publishing
  pipeline — connect channels, stage the queue, fire under the Publish policy),
  `/agentic-workflow:sync` (bring
  docs/WORKFLOW.md up to the installed protocol master), `/agentic-workflow:next` (recommends
  the single best next command from the project state), `/agentic-workflow:doctor` (machinery
  diagnosis — environment tools, §10 truthfulness; `fix` installs missing dev
  tools like codegraph and ripgrep), `/agentic-workflow:tune` (per-project agent model
  upgrade/reset), `/agentic-workflow:connect` (interactive owner-channel setup with a
  round-trip test), `/agentic-workflow:handoff` (snapshot working state to a re-read manifest for
  a fresh-self continuation — §6.2), `/agentic-workflow:start`,
  `/agentic-workflow:check`, `/agentic-workflow:pr`, `/agentic-workflow:end`, `/agentic-workflow:fix`, `/agentic-workflow:retro`.
- The `protocol` skill points every session at the project's
  `docs/WORKFLOW.md` (or this master if none exists yet).
- Templates for the status page, `idea.md`, `flight-plan.md`, `decision-log.md`,
  the V1 `prd.md`, the `designer`'s `ux-brief.md`, the `architect`'s
  `architecture.md` and `interface-contract.md`, the architect's option memo
  (`decision-memo.md`), the mission
  trio (`mission-plan.md`, `mission-sessions.md`, `mission-state.md`),
  the launch asset set (`launch-plan.md`, `launch-positioning.md`,
  `launch-landing-page.md`, `launch-announcement.md`, `launch-content-plan.md`),
  the publishing pipeline (`publish-queue.md`, `publish-log.md`),
  the `session-handoff.md` re-read manifest,
  the business set (`business-executive-summary.md`, `business-model.md`,
  `business-pricing.md`), the `compass`'s `north-star.md` (Purpose +
  worthy-progress definition + done-vs-roadmap rollup), and this protocol live
  under the plugin's `templates/`.
- **Runtime adapters** let a role run outside Claude. `tools/run-codex.mjs` spawns
  a role on the Codex CLI in the background and returns the shared **distillate**
  (`templates/distillate.schema.json`), which the orchestrator reads as a FILE;
  guardrail parity is the execpolicy rules file (`templates/codex.rules` →
  `<repo>/.codex/rules/agentic-workflow.rules`) plus the sandbox mode the adapter
  derives from the role's `tools:` (§3). `tools/run-claude.mjs` runs a preset's
  Haiku row as a `claude-p` child in its own 100K window, same distillate. Role prompts live in `agents/` either
  way; a Codex-native repo reads conventions from `AGENTS.md` (seeded from
  `templates/agents-md.md`) — a runtime-neutral pointer that `CLAUDE.md` imports
  via `@AGENTS.md`, not the other way round.
  `/agentic-workflow:connect codex` trusts the repo and proves the round trip;
  `/agentic-workflow:tune <agent> codex[:<model>]` puts a role on Codex;
  `/agentic-workflow:doctor` probes the available runtimes. The **plan-judge** (a
  `reviewer` mode, §5) is the one-shot read-only check over the plan trio before
  any brief runs.
- **Structure and ceremony tools.** `tools/conform.mjs` is the structure ladder
  (`/agentic-workflow:sync`, the conform-check hook); beside it
  `tools/ceremony.mjs` derives, resolves and checks the §10.2 ceremony profile
  (`derive` · `effective <id> --log` · `check`), reading the gate classes from
  `templates/gate-classes.md`.

## 10. Project profile (filled by `/agentic-workflow:bootstrap`)

Until `/agentic-workflow:bootstrap` runs, these are unknown — discover them from the repo or
ask the human. A project's own `docs/WORKFLOW.md` replaces this block with
concrete values.

| Key | Value |
|---|---|
| **HITL (merge/deploy authority)** | _(the human owner's name)_ |
| **Merge policy** | _(`human-only` — the default — or `agent-may-merge (delegated <date>)`; only an explicit human decision sets the latter. Delegation lets agents merge **reviewer-APPROVEd PRs**; direct pushes to the default branch stay blocked, and deploys/spending are never delegable. Organic publishing has its own Publish policy row below. Third value: `agent-may-merge (records-only, delegated <date>)` — the agent may merge a PR ONLY when every changed path is a record path (`.plans/**`, `docs/product/JOURNEY.md`, `docs/product/overview.html`, `docs/product/session-handoff.md` — exact paths; CHANGELOG, code, hooks, tools, templates and `docs/WORKFLOW.md` are not) and CI is green, pinned to the head it checked; the hook enforces it from the PR's file list, fail closed. The placeholder prose in this row never enables any scope — only the exact value does.)_ |
| **Publish policy** | _(`human-only` — the default, fail-closed — or `may-publish (delegated <date>, channels: …, rate: N/wk, organic-only)`; only an explicit human decision (or the flight-plan) sets the latter. Delegation lets a scheduled `/agentic-workflow:publish run` post **approved, due, organic** items within the scope (§14); **paid promotion is never in this delegation** — paid is always human-fired and budget-bounded (§11). `none` → no publishing configured)_ |
| **Default branch** | _(e.g. main)_ |
| **Staging** | _(the staging branch and its URL — e.g. `staging` → `https://staging.example.com`; every mission phase lands here, deploys, and is verified by `/agentic-workflow:verify` BEFORE its PR to the default branch opens (§5). `none` → the mission creates `staging` from the default branch on first use and records it here; a venture with no staging deploy verifies on the preview/branch deploy the §10 Deploy row names)_ |
| **Test gate** | _(e.g. `npm test`)_ |
| **Typecheck/lint gate** | _(e.g. `npm run typecheck`)_ |
| **Test policy** | _(`configured` — a test gate exists; the reviewer files coverage findings as usual · `none-by-design` — an explicit human decision not to test here; no missing-test findings · `none-yet` — tests are owed but not started; the reviewer files exactly one note. Absent reads as `configured`.)_ |
| **Build** | _(e.g. `npm run build`)_ |
| **Datastore seed/reset** | _(e.g. `npm run seed`)_ |
| **Remote executor** (optional) | _(`ssh <alias> · repo at <path> · sync: push + fetch` — heavy work (Docker via the docker context, integration suites, builds) runs on this server while the session stays local; set up by `/agentic-workflow:connect server <tailscale-host>`, probed by `/agentic-workflow:doctor`. Pushed-branch-tip only, never a dirty tree (LA-8). This single-row legacy form equals a default executor named `default` in §10.1; a fleet lives in §10.1 instead. `none` (or absent) → everything local)_ |
| **Runtimes** | _(which agent runtimes this repo can spawn. `claude` (the Agent tool) is always the default. `codex: connected` once the repo is trusted in `~/.codex/config.toml` and `.codex/rules/agentic-workflow.rules` is committed (via `/agentic-workflow:connect codex`); `codex: not connected` otherwise. A role runs on Codex only when its tune or a brief's `runtime:` field names it — read-only roles get a network-off sandbox, builder roles get workspace-write. `claude-p` (Haiku preset rows, `tools/run-claude.mjs`) needs only `claude`. `claude only` → no foreign runtime configured)_ |
| **Tune preset** | _(`<name> (applied YYYY-MM-DD)` — `lean` · `balanced` · `rigorous` · `unattended` · `isolated`, set by bootstrap/adopt or `/agentic-workflow:tune preset`; unanswered → `balanced (default, applied YYYY-MM-DD)`; readers take the first token as the name)_ |
| **Compaction window** | _(`200000 (project settings env, set YYYY-MM-DD)` — `.claude/settings.json` `env.CLAUDE_CODE_AUTO_COMPACT_WINDOW`, written by bootstrap/sync only when absent; it also reaches the owner's own sessions in this repo; the handoff bands follow it. `none` → Claude Code defaults)_ |
| **Test users / auth access** | _(`docs/AUTH.md` — seeded dev/staging app credentials, per-surface sign-in flows, AND the access recipes for DBs/remote servers (`templates/auth.md`): agents read it instead of asking or digging through transcripts. Seed-derived values only; everything real by env NAME; production never. `none` → nothing to authenticate to)_ |
| **Browser verification** | _(how agents drive a real browser: `node ${CLAUDE_PLUGIN_ROOT}/tools/browse.mjs` (skill `browse`) when `TYPESAFE_API_KEY` is set — launched Chrome, `--cdp <url>` to a running Chromium incl. BrowserOS neo, or `step` hand-back for Claude-only surfaces; else Bash-driven Playwright. Secrets by reference from the Test users row)_ |
| **Deploy + live-verify** | _(how it ships and how you confirm on the deployed instance)_ |
| **Eval suite** (behavioral, if any) | _(e.g. `node evals/run.mjs` — run before releases; see `/agentic-workflow:release`)_ |
| **High-impact files** (docs-reminder targets) | _(conventions file, schema, architecture docs…)_ |
| **Code index** | _(e.g. codegraph — HOW to query it: MCP tools and/or the CLI command agents run via Bash. `none` → grep-first)_ |
| **Memory/recall store** (optional) | _(semantic memory MCP if one exists — an accelerator only; the repo record stays the system of record)_ |
| **Version pin** | _(the file and key this project bumps on release — e.g. `package.json` `version`, `pyproject.toml` `project.version`, a plugin manifest. `none` → the project pins no version, and the mission-close `version bumped + stamped` row fires with "no version named" as its evidence — that row's condition is its own CHANGELOG entry, never this key; this row only records WHERE to bump when there is something to bump)_ |
| **Attribution** | _(`commit: <v> · pr: <v>` — `<v>` is `default` · `none` · a backticked custom text (a literal `\n` inside the backticks is a newline); a bare `default` or `none` sets both. `default` = `Generated with The XYZ Protocol` on commits and PRs; `none` → no attribution line. An absent row or this unfilled placeholder reads as `default`. Claude Code applies it through the project's `.claude/settings.json` `attribution` key (bootstrap/adopt/sync write it; `none` → empty strings); every other writer — plugin tools, a non-Claude runtime — reads this row via `tools/attribution.mjs resolve`)_ |
| **Owner channel** (§12) | _(private DM only — transport (Telegram bot / Slack), the send template with env-var NAMES for token + chat id (never values), the owner's user id for inbound verification, and how callbacks arrive (Telegram: getUpdates polling; Slack: interactivity endpoint, else text fallback). `none` → harness push notifications, else status page only; approver route (`runner.json`))_ |
| **Portfolio** (§13, optional) | _(path or remote of the registry repo this venture is registered in; `none` if standalone)_ |
| **Catalog** | _(`docs/product/catalog/` — the default: derived `api.md` + `data-model.md` via `tools/catalog.mjs`, curated `features.md` (§6.1). `none — <why>` ONLY for a repo with nothing to derive and no marketable surface (a markdown-only plugin, a pure library); the conform ladder then skips the catalog gaps)_ |
| **Issue tracker** | _(the queue's system of record — e.g. `GitHub Issues via gh`; `/agentic-workflow:groom` probes it, `/agentic-workflow:next` reads it, `/agentic-workflow:mission`/`fix` close items on merge. `none` → the markdown backlog is groomed in place and adopting a tracker is recommended)_ |
| **Ceremony profile** | _(`absent` until `/agentic-workflow:sync` proposes one · `proposed YYYY-MM-DD` · `confirmed YYYY-MM-DD by <who> · derived YYYY-MM-DD from N signals · N overrides` · `unreadable (YYYY-MM-DD)`; drift appends `· drift YYYY-MM-DD: <signal> — not re-derived`. Written by `tools/ceremony.mjs`; see §10.2)_ |

### 10.1 Executors (optional)

A project may run heavy work on a **fleet** of remote servers, not just one. One
row per executor; the legacy **Remote executor** row above counts as the entry
named `default`. `/agentic-workflow:connect server <host> [--label …] [--name …]`
appends a row (migrating a legacy row in as `default`), `connect server remove
<name>` drops one, and `/agentic-workflow:doctor` probes every row.

| name | ssh alias | repo path | labels | default |
|---|---|---|---|---|
| _default_ | _`<repo>-server`_ | _`~/apps/<repo>`_ | _(comma-separated, e.g. `docker, integration`)_ | _yes_ |
| _gpubox_ | _`<repo>-gpu`_ | _`~/apps/<repo>`_ | _`gpu, evals`_ | _no_ |

- **Gate routing.** A §10 gate row may end `→ executor:<label>` to pin it to a
  label (e.g. `| **Integration gate** | `pnpm test:int` → executor:integration |`).
- **Resolution order** (for a gate or a mission): a brief's `executor: <name>`
  pin → the first healthy executor carrying the gate's label → the `default`
  executor → local. Before a remote gate runs, probe it with
  `ssh -o BatchMode=yes <alias> true`; on failure fall to the next matching
  executor and log the switch in the mission ledger's Deviations (LA-8 still
  holds: pushed branch tip only, never a dirty tree). If **none** is healthy,
  **block** with a plain reason — never report the gate green. Each mission
  checks out its own worktree `<path>/.worktrees/<mission>` so two missions can
  run remote gates on different executors at once without sharing a tree.

### 10.2 Ceremony

Derived by `tools/ceremony.mjs`: one row per artifact and per gate, read from
the §0 `stage-table` and §5 `checkpoint-gates` fences; the class is joined at
read time from those fences and never stored here. First-column cells are
never bold — the Missions app's profile parser keys on bold cells.

| id | kind | stage | derived | signal | effective |
|---|---|---|---|---|---|

Overrides: _(none — one line per override, `- <id>: <required|optional|skipped> — <who> YYYY-MM-DD — "<why>"`)_

## 11. Autopilot mode

`/agentic-workflow:autopilot "<idea>"` drives the whole lifecycle (V0→V5, then a V6 handoff) with
the bare-minimum human input — validation, definition, design choice, foundation,
build, hardening, and launch-prep — pausing only at the gates a human must own.
It's the same workflow, orchestrated end-to-end instead of session-by-session.
On an **existing project**, autopilot first runs the `/agentic-workflow:adopt` procedure
(profile, plan conversion, stage-gap audit), then resumes at the first stage
whose exit gate isn't met — the gap report's findings become its first work
items; existing artifacts are settled history, not gates to re-run.
Autopilot does not run V6 operations; at the launch gate it hands the owner a V6
operating brief (feedback channels, ranked growth backlog, retro cadence) and ends.

**The only upfront ask is a flight plan** (`docs/product/flight-plan.md`, from the
bundled template): the idea, a budget ceiling, risk tolerance, a brand preference
(or "you choose"), the deploy target, and how often to check in. That is the
standing authorization; anything outside it returns to the human. The check-in
level also selects the mission **gate policy** (§5): "check in each stage" keeps
the default `human-merge` at every phase; "only hard gates" authorizes `batch` —
phases land autonomously on `staging` (verified there, never the default
branch) and the human merges staging → default once, at the consolidated
launch confirmation.
The check-in level sets *when* the human merges (gate policy); §10.2 sets
*which* gates exist. A skipped gate is never re-enabled by the check-in level,
and a required one is never removed by it.

**Autopilot inherits the §5 convergence rules unchanged.** The flight plan
carries an `Estimate:` for the whole flight (sessions per stage, written by the
planner at V3 and by autopilot itself for the other stages) and autopilot
increments `Sessions used:` in the active mission ledger at every stage step,
brief and `continue` tick, so the mission-budget hook (§3) reads it and the
🛑 OVERRUN stop applies to the flight exactly as to a mission (§5 LA-1) — it
never keeps building silently. No
standing/resident agents (LA-5): counsel, review and audit are one-shot spawns
at gates. Every stage's merges and gate verdicts are written to the ledger and
decision log as they happen (LA-6). Design-quality tooling runs at the
checkpoint cadence (§0.2), never as a per-turn feed.

**What runs autonomously**: the reviewer-verified stage gates. The `researcher`
validates (and can auto-stop on kill criteria); the `designer` picks a direction
if pre-authorized and drafts the journeys/IA; the `architect` shapes stack and
data model as option memos; the `business` agent proposes model and pricing (V1)
for the human to approve with scope; `devops` lays the pipeline (V2) and stages
the release (V5); `marketing` drafts the launch assets (V5) for the human to
publish; `backend`/`frontend`/`security` build with a `reviewer` checkpoint per
phase (one corrective retry, then surface); the `chronicler` keeps the status
page live as the owner's window; a `decision-log.md` records every autonomous
choice and how to reverse it. At the human gates, `/agentic-workflow:counsel` convenes the
`advisor` red-team so each pause arrives with the case against in hand.

**The safety boundary is never crossed autonomously** — even here, these need an
explicit human confirmation each time (pre-authorization lets you *prepare*, not
*fire*): merging the default branch (unless the §10 **Merge policy** delegates it
— the delegation itself is a human decision, and even then only reviewer-APPROVEd
PRs, §13 registry bookkeeping, or record-only PRs under the §10 `records-only`
scope (hook-enforced path allowlist, §3), never direct pushes), deploying to production /
going live, spending beyond
the flight-plan ceiling, publishing outward or messaging on the owner's behalf
(unless the §10 **Publish policy** delegates **organic** publishing — scoped,
dated, revocable, §14; paid promotion and individual outreach to real users stay
never delegable), launching behavioral experiments on real users (propose the
hypothesis and measurement plan; the human launches), and
destructive/irreversible actions (the action classes in
`templates/gate-classes.md`). Two authorities are delegable — **merge**
(§10 Merge policy) and **scoped organic publishing** (§10 Publish policy) — each
an explicit, dated, revocable human act; everything else here (deploys, spending
including paid promotion, individual outreach, behavioral experiments,
destructive actions) is never delegable. These are **batched**: at
the launch boundary the human gets ONE consolidated "ready to launch" summary to
confirm, not a stream of interruptions.

Autopilot mode is therefore *autonomous up to the reversible boundary*, with the
irreducible human decisions collapsed to the fewest, best-informed touchpoints.

Autopilot is also **crash-safe and context-disciplined** like every other part
of the machinery (§2): its durable state is files (flight plan, decision log,
stage artifacts, status page), it ends cleanly at a stage boundary when its
context fills, and `/agentic-workflow:autopilot continue` re-derives the current stage from
those files and resumes — locked decisions stay decided. That makes autopilot
**loop-drivable**: a recurring `/loop /autopilot continue` (or a scheduled
agent) advances the venture one clean stage boundary per tick. `/loop` is
session-scoped and does not reset the context window, so the stage-boundary
stop still matters — but because state lives in files, any tick can be run
from a fresh context (`/clear`, a new session, or a scripted `claude -p`)
without losing anything. Human confirmations may arrive through the verified **owner
channel** (§12) — another input device for the same human; the boundary list
above is unchanged.

## 12. Owner channel — notifications & remote gate decisions

An indefinitely-operating project needs a push channel to its owner; gates
must not block invisibly. The owner channel is a **private, owner-configured
DM** (Telegram bot chat, Slack DM), recorded in §10 — set up interactively
with `/agentic-workflow:connect` (guided steps, auto-discovered IDs, round-trip test). Direction is the
boundary: messaging THE OWNER is telemetry; any audience beyond the owner
makes it publishing (§11, human-gated). Sends are best-effort side effects —
a notification failure is logged and never blocks work.

**Outbound — three tiers, never routine progress** (the status page stays the
pull surface):

| Tier | When | Examples |
|---|---|---|
| **Gate** | Work is blocked on the human | approval ready, kill-stop, escalation after one-corrective-retry |
| **Alert** | The owner would want to know now | `/agentic-workflow:verify` FAIL, user-impacting incident, budget ceiling near, an incident-class user report (impact ≥ 8), a single-venue device outage (per-venture default) |
| **Digest** | Rhythm | one message per `/agentic-workflow:operate` cycle: ≤3 lines + status-page link; the bug-loop digest goes out on activity only plus one weekly alive line — no message means nothing happened, not that the loop is dead (liveness is a dead-man check, mission 2) |

Messages carry summaries and links (PR, status page) — never secrets.

**Inbound — remote gate decisions, fail closed:**

1. **Interactive where daemon-free**: Telegram gate notifications carry
   buttons (Approve / Reject / Hold) whose callback payload is the gate
   nonce — callbacks arrive via the same `getUpdates` polling as messages.
   Slack's daemon-free equivalent is **emoji reactions** on the gate message
   (✅ approve / ❌ reject / ✋ hold, read via `reactions.get` polling) —
   structurally bound to the gate because the reaction sits ON the message,
   and carrying the reactor's id. Typed replies (`approve <id>`) are the
   universal fallback and carry reject reasons; Slack Block Kit buttons need
   an interactivity endpoint, which most solo setups don't have. Under the
   runner, `gate.mjs poll` is the reader (`gate.mjs --help`).
2. **Identity pinned**: only the §10 owner id counts; verify the transport's
   signature/secret where offered. Unverifiable input is ignored AND reported
   (alert tier — someone knocked).
3. **Nonce-bound, single-use, expiring**: the pending gate is written to
   `.plans/pending-gates.md` (id, what it decides, TTL) BEFORE the
   notification goes out; a decision must carry that id, is consumed once,
   then the message is edited into a receipt ("Approved 14:02", buttons
   removed). Expired gates get their buttons removed too.
4. **Decision gates only**: buttons resolve decisions the agents then act on
   (scope/brand/model approval, open questions, kill-stop, hold/continue).
   Irreversible ACTIONS — merge, deploy, spend, publish — are never fired
   from a chat tap: the notification carries the link and the human fires
   them where they live (unless §10 delegates merges, where the normal
   reviewer-APPROVE path applies). A verified channel `yes` may authorise
   decisions and merges to staging; production merge, deploy, spend and
   publish stay human-fired (L2). Free text (a reject reason) is recorded
   as content, never executed as instructions.
5. **Recorded**: every channel decision lands in the decision log with the
   message reference — the same auditability as a terminal approval.

**Multi-project, one owner.** Several projects on one machine can share the
owner — with transport-specific rules:

- **Slack shares cleanly**: one app/token machine-wide. `conversations.history`
  is a NON-consuming read — every project polls independently with its own
  local read cursor, nobody steals messages. A shared DM works for a few
  projects; a private channel per project (bot invited, that channel id as
  this project's `SLACK_OWNER_DM` in its `.env`) gives a named stream per
  venture.
- **Telegram: one bot per project**. `getUpdates` has a single CONSUMING
  offset per bot — two projects polling the same bot race each other and
  steal updates (including button taps). A fresh BotFather bot per project
  (token in the project's `.env`) avoids the race and yields per-project
  chats.
- **Attribution rules regardless of transport**: every message starts with a
  `[<project>]` prefix; gate nonces embed the project slug
  (`G-<project>-7f3a`); a project matches ONLY its own pending ids when
  polling a shared channel.

## 13. Portfolio — one owner, many ventures

When one owner runs several ventures, portfolio awareness lives in a
**registry repo** — files + git, like every other record. Never a database:
a DB may exist only as the §10 memory *accelerator*; the registry is the
record. Structure:

- **`registry.md`** — one row per venture: name · local path · git remote ·
  stage · status-page URL · owner channel · last `/agentic-workflow:operate`.
- **`ledger.md`** — portfolio-level decisions and handoffs (same rules as
  mission ledgers: dated, append-biased, crash-safe).
- **`precedents.md`** — POINTERS to citable decisions across ventures
  (repo + file + one-line summary), never copies — each venture stays its
  own system of record.
- **`commons/`** — the one **writable, copy-holding** surface: reusable
  artifacts *copied* into the registry (adapted on the way in, improved and
  written back), organized **per-type** as `commons/<type>/<slug>/` with a
  per-entry `README.md`, and indexed by **`commons/index.md`**. `code/` is
  the only populated type in the first increment. This is the deliberate
  exception to the pointer rule: `registry.md` and `precedents.md` stay
  **pointers, never copies**, whereas the commons holds copies precisely so a
  reusable exemplar survives independent of the venture it came from.
- **`overview.html`** — the portfolio status page: every venture's stage
  rail in one view (the first portfolio `/agentic-workflow:operate` seeds it).

Pointers run both ways: the registry points at ventures via paths/remotes
(co-location under one folder is tidy *convention*, never a requirement),
and a venture's §10 **Portfolio** row points back so agents working inside
it can find and cite cross-venture precedent.

**The commons is a curated, freshness-tracked library.** Each `commons/index.md`
entry carries a fixed schema so a consumer can choose without opening every
artifact: **slug · path · type · stack · tags · provenance** (venture · repo ·
pinned commit) **· licence · why-it's-good · reuse-match · `last-reviewed`**.
Provenance and `last-reviewed` are load-bearing, not decorative — they drive the
**freshness signal**: an entry is **stale** when it ages past its `last-reviewed`
threshold OR its source repo has advanced past the pinned commit. Staleness is
computed daemon-free (git + a date, like all §13 awareness) and **surfaced, never
auto-mutated** — a stale entry is flagged for review, not silently rewritten.

**The `curator` agent owns the commons lifecycle.** It finds reusable
artifacts, harvests them (copy-and-adapt into `commons/<type>/<slug>/`, pinning
provenance), brokers them single-best-match to other agents, writes the index
entry, and keeps entries fresh — re-harvesting when the freshness signal fires,
and writing a consumer's improvements back as a delegable bookkeeping PR (below).
This role and the ingest capability that populates the commons — `/agentic-workflow:ingest`,
which copies a reusable first-party artifact into `commons/code/<slug>/`, pins its
provenance, and writes its index entry as a delegable bookkeeping PR — are each
specified in their own protocol surface; §13 fixes only the shared layout and the
invariants they operate on. The commons is **portfolio-global**, not owned by any
one venture: `/agentic-workflow:ingest` resolves its target registry by
`--registry` flag → the registry repo it is run inside → the current venture's §10
Portfolio row → a global default (`~/.config/agentic-workflow/registry`), so a
codebase can be harvested without first adopting it as a portfolio project.

**Brokering is single-best-match (k=1), never a top-N firehose.** The default is
a **read-protocol**: a consumer that needs prior art reads `commons/index.md`,
picks the **single best** matching entry, opens that entry's README + files, and
copy-adapts — it does not pull several. This preserves k=1 by construction and
costs only a file read. **Escalation:** when the commons grows past what one
index read can disambiguate — roughly a screenful of entries per type, OR a
consumer is observed consulting more than one entry — brokering escalates to a
dedicated broker (the curator role, invoked to return exactly one match) so k=1
moves from discipline to enforced structure.

**Registry bookkeeping is delegable.** The owner may set the registry
repo's §10 Merge policy to `agent-may-merge (bookkeeping, delegated <date>)`:
bookkeeping PRs — registry rows, ledger appends, precedent pointers, the
portfolio status page, and commons writes (index entries + copied/refreshed
artifacts under `commons/`) — may then be merged by the orchestrator WITHOUT
independent review. Rationale: the registry is record, not product — no
runtime, no users, fully git-reversible; PRs (never direct pushes, which stay
unconditionally blocked) preserve the audit trail. Merging a commons exemplar
here ships nothing to production: copied `code/` under `commons/` runs nowhere
in the registry — it reaches a live product only when a consuming venture
copy-adapts it **through that venture's own review gates**, so "no runtime"
means the commons is a staging library, never a deploy path, and never a way
for agent-merged code to skip a product's own review. The delegation is scoped:
anything in a registry repo beyond those bookkeeping files (CI workflows,
scripts, this policy file itself) still needs the human.

Awareness is **command-time and daemon-free**, like everything else:
`/agentic-workflow:operate` run in the registry repo sweeps every registered venture — one
reader per venture ingesting its existing *conclusions* (status-page data
regions, ledger `Next up:`, track record), never its corpora — and rolls up
to one report: every stage, blocked gates, and ONE ranked cross-portfolio
backlog (this week's mission goes where?). Registration is a single
`registry.md` row, offered by `/agentic-workflow:adopt`. Ventures without a local checkout
are read via their remotes (`gh`) — slower, same record.

## 14. Publishing & distribution — outward, gated, auditable

Getting the product in front of users is part of the venture, not outside it —
but publishing outward is reputation-bearing and semi-irreversible (a deleted
post was still seen and may stay indexed). So it runs as a **pipeline** with the
same shape as the owner channel (§12): everything up to the moment of publish is
automated; the publish itself is gated. Set up interactively with `/agentic-workflow:publish
connect` (per-channel credentials, secret-rule, round-trip test); driven by
`/agentic-workflow:publish`.

**Prepare — always automated, always safe.** The `marketing` agent (short-form,
strategy) and `writer` agent (long-form articles) populate the **publish queue**
(`docs/product/launch/publish-queue.md`) from the launch assets and content
plan. Each item carries `kind` (`post` | `outreach`), its channel, scheduled
time, full body, source asset, and — written by `tools/publish-gate.mjs stamp`,
never by hand — `body-sha256` and `epoch`. States:
`draft → approved → claimed → dispatching → delivered | unknown`. Writing to the
queue **fires nothing**.

**Fire — gated by the §10 Publish policy.**

| Policy | Who fires | What posts |
|---|---|---|
| `human-only` (default, fail-closed) | the human runs `/agentic-workflow:publish run` | approved + due items, from a formatted preview |
| `may-publish (delegated <date>, channels, rate, organic-only)` | a scheduled `/agentic-workflow:publish run` | only approved + due + **organic** items **within the scope** |

The delegation is a §11 authority — the second delegable one alongside merge —
explicit, dated, scoped (channels, rate limit, organic-only), and revocable by
editing the §10 row. **Paid promotion is never in it**: paid crosses the money
boundary (§11 spending), so every paid item is human-fired and bounded by the
flight-plan budget ceiling, confirmed each time.

**Pin.** `approve <id>` records `approved-for: <sha8>@<epoch>`; `run` re-hashes
first and REFUSES any item whose hash or epoch moved (`publish run: REFUSED <id>
approved@<h>/e<n>, current <h'>/e<m> -> reset to draft`), resetting it to
`draft`. **Claim.** Firing takes a one-time token minted by `claim` before any
network call; the row moves `claimed → dispatching → delivered | unknown`;
`dispatch` re-hashes once more and voids the token if the body moved; a claimed
row cannot be claimed again; `unknown` is terminal until a human runs
`reconcile <id>`. Nothing retries by itself. `kind: outreach` is never
claimable — no policy delegates individual outreach (§11); the owner sends it
by hand from the approved draft.

**Record — the audit trail.** Every successful post appends to the **publish
log** (`docs/product/launch/publish-log.md`: what, `kind`, where, when,
permalink, source, the firing authority, and the `claim` token) and the queue
item becomes a receipt — the same auditability §12 gives channel decisions.
`docs/product/launch/publish-claims.jsonl` is the append-only event trail
(approved, claimed, dispatching, fired, delivered, unknown, cancelled, reset) —
committed, PR-reviewed, the machine truth for state; the queue stays the
human-reviewed truth for content. **Measure**: the `analyst` reads
the log to attribute funnel results back to posts, into the V6 review.

**Threat model.** The pin, epoch and claim guard against ACCIDENT — a body
edited after approval, a run that fires twice, a crash between post and
record — not against an adversarial agent: the hook sees command text, a token
can be pasted, MCP/HTTP tools and the Codex runtime never pass through the
hook. The gate tool is the invariant every runtime obeys; the hook is the
Claude-side backstop; the committed jsonl is the review surface.

**Channels**: socials (X, LinkedIn, Mastodon, Bluesky), article platforms
(dev.to, Medium, Hashnode, own-blog), mailing list (Buttondown/Mailchimp/
ConvertKit), and own site / RSS (PR-based). Email APIs (SendGrid, Postmark,
Resend, Mailgun, Brevo) and bare mailers count as publish hosts. Credentials follow the §12 secret
rule — never echoed, var NAMES only in the profile and `.env.example`, verified
by a round-trip test, values in the human's env.

**Mechanical backstop.** Like the push/merge guardrails (§3), a hook
(`hooks/lib/publish-guard.sh`) fails closed, four rules in order: (1) it reads
the same files as the gate tool (git toplevel, else cwd); (2) a paid/ad
endpoint — including `api.elevenlabs.io` and `api.x.com` — is blocked without
the literal `PAID_CONFIRMED_BY_HUMAN`, regardless of policy; (3) a non-publish
command is silent; (4) a publish-host call (socials, article platforms,
mailing-list and email APIs, bare mailers) is blocked under EVERY policy,
`human-only` included, unless it carries `PUBLISH_CONNECT=` (a connect
round-trip) or `PUBLISH_CLAIM=<token>` for a dispatched `kind: post` claim —
the passing call spends the token (`fired`), and a token resolving to outreach
is blocked regardless of policy. An interactive `/agentic-workflow:publish run`
is allowed because it mints the token; the hook cannot tell who typed, so it
checks the token, not the policy. As with §12, a publish is **never fired from an owner-channel chat
tap** — the delegated firing is a scheduled command within policy, not a button.

## Local amendments

_(Project-specific rules land here. `/agentic-workflow:check`'s upgrade procedure
preserves this section and §10 verbatim when re-copying a newer protocol
master, so amendments survive upgrades — anything edited elsewhere in the
document will be flagged as drift instead.)_
