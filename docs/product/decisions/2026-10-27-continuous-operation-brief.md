# Continuous operation (24/7, managed or unattended) — feature brief

_Drafted 2026-10-27 by the orchestrator via `/agentic-workflow:plan`. Source: the
owner, in session: "we need to improve it so that it can run whether managed or
unattened but can take advantage of autocompaction and handoff to run without
any loss of fidility 24/7"._

## Problem

The workflow can already run in rounds (autopilot / mission loop mode, tick and
mission budgets, the unattended preset, the owner channel), and it already has
compaction machinery (handoff-budget token bands, the handoff gate, the
pre-compact snapshot, compact-resume — v1.68.0–1.69.1). It still cannot run
24/7 without a human:

- **Context accretes.** A `/loop` tick runs in the same session; ticks pile up
  in one transcript (`docs/WORKFLOW.md` §5 Loop mode, ~line 588). Genuine fresh
  context needs `/clear`, a new session, or a scripted `claude -p` — and today
  a human fires `/clear` (`commands/handoff.md`: "Only the human opens a new
  session").
- **The handoff gate assumes a human.** At the urgent band it blocks every tool
  but Read/Grep/Glob and the handoff write until the handoff is written
  (`hooks/lib/handoff-gate.sh`); it degrades to a nudge after 5 blocks. An
  unattended agent may stall or thrash there.
- **No supervisor.** Nothing restarts a crashed or ended round, schedules the
  next one, or keeps a project's workflow alive on a server.
- **No proof of fidelity.** No test shows that an agent after a compaction or a
  restart knows exactly what it knew before. The live auto-compaction check
  (OB-32) and the compaction-band re-measure (OB-1) are still open.
- **Gates need a reachable approver.** Merge, deploy, spend and publish gates go
  to one owner Slack DM today (§12); client projects need a per-client route.

## Goal (owner's words, 2026-10-27 — the yardstick for every decision)

"the idea of the 24/7 run is so i can run the agentic-workflow and trigger it
and then never have to worry about context rot or context filling up or
compaction degrading anything"

→ Trigger once, then hands-off. The workflow owns its context health: it acts
before quality degrades (context rot sets in well before the window is full),
never lets a window fill, and never relies on a lossy summary as its only
memory. Any design option that leaves the owner watching context, firing
`/clear`, or trusting compaction's paraphrase fails this goal.

**No special setup (owner, 2026-10-27, verbatim):** "like in the salla-agent, it
should be able to run ongoing without any special setup" — salla-agent is a
plain Claude Code session kept alive under Remote Control. So the baseline is:
start an ordinary Claude Code session (Remote Control or not) in the project,
fire one command, and it keeps going. Any installer, systemd unit or
supervisor is optional hardening on top, never a requirement to run.

**Early compaction (owner, 2026-10-27, verbatim):** "we can also trigger the
autocompaction to happen early to save on tokens" — the long-lived session
compacts well before the window is full (a smaller context per turn costs
fewer input tokens and rots less). Claude Code exposes this via
`CLAUDE_CODE_AUTO_COMPACT_WINDOW` / `CLAUDE_AUTOCOMPACT_PCT_OVERRIDE`, which the
handoff hooks already read (`hl_threshold`, `hooks/lib/handoff-lib.sh`), so the
handoff bands move with it.

**Source of truth (owner, 2026-10-27, verbatim):** "the source of truth is the
docs" → every round and every resumed session rebuilds its context from the
project's docs — `docs/product/` (decisions, brief, north star), the
`.plans/` ledgers and register, and the handoff — never from a transcript, a
compaction summary or an agent memory folder. Anything a round learns that the
next round needs is written to those docs before the round ends; what is not in
the docs does not exist for the next round.

**Docs vs code (owner-approved 2026-10-27, "yes, write it that way"):** a
mismatch is never resolved silently; it is reported, and who wins depends on
what the doc records:

- **Intent** — a locked decision, an acceptance criterion, a rule → the doc
  wins; the code is the bug. The agent fixes the code; if the code looks right
  instead, it opens a gate to the owner before the decision changes. Locked
  decisions change only with the owner's approval.
- **Description of current behaviour** — a path, a threshold, how a hook or
  tool works → the code wins; the doc is stale. The agent updates the doc.

## Owner interview (verbatim picks, 2026-10-27)

- **Fresh context:** "Both, by mode" — unattended: every round is a FRESH
  process that rebuilds context from the ledger + handoff (nothing to compact);
  managed: the owner keeps one session; auto-compaction fires and the
  pre-compact snapshot + handoff carry everything across.
- **Handoff with nobody at the keyboard:** "Agent writes it itself" — the gate
  tells the agent to write the handoff now; it does, the gate clears, work
  continues; never deadlocks waiting for a human. Same in managed mode, minus
  the "start a fresh session" ask.
- **Where it runs (owner's words):** "it will run on an lxc containers
  dedicated for client projects, each client project gets its own dedicated
  agentic-workflow running 24/7 to build, launch, grow and maintain their
  project."
- **Proof of no fidelity loss:** "Fidelity test" (automated: seed known
  decisions, open questions and a next step, force a compaction/restart, check
  the resumed agent states all of them exactly; runs in CI) + "24h live run"
  (one real unattended mission across ≥ 2 compactions/restarts, finishing
  without an owner correction about lost context) + "Close OB-32 first".
- **v1 container scope:** "Runner only" — the 24/7 runner that works inside any
  container the owner already made: install script, a supervisor (systemd)
  that runs rounds forever, restarts on crash, keeps context fresh.
- **Approvals (owner's words):** "it can be me or the client via a channel, or
  via a dedicated remote control claude agent session that relays the gates to
  me and relays my answers to them" → the approver route is configurable per
  project: owner channel, client channel, or a relay Claude session (Remote
  Control) that forwards gates to the owner and the owner's answers back.
- **Not in v1 (deferred, not denied):** container creation (Proxmox
  provisioning); fleet dashboard; cross-client sharing; per-client billing.
- **Priority:** "Next mission, strict" — ahead of the xyz-rebrand and
  provider-adaptive; checkpoint per phase + a security pass; the owner merges.

## Acceptance criteria

Journeys (the designer names them J1–J5):

- **J1 — unattended round.** The supervisor starts a fresh process per round;
  the round reads the ledger + handoff, does exactly one unit of work (brief,
  checkpoint or corrective), writes the ledger and the handoff, and exits. No
  round inherits a previous round's transcript. A crash mid-round loses
  nothing beyond that round's uncommitted work, and the next round resumes.
- **J2 — managed session crosses auto-compaction.** The owner keeps working;
  the handoff is written by the agent before the compaction point (no human
  step), auto-compaction fires, compact-resume re-reads the handoff verbatim,
  and the agent continues the same next step.
- **J3 — handoff gate unattended.** At the urgent band the agent writes the
  handoff itself and continues; the gate never blocks an unattended round
  waiting for a human; an agent that fails to write it is stopped cleanly
  (round ends, ledger records why), never loops.
- **J4 — gate decision away from the keyboard.** A merge/deploy/spend/publish
  gate goes to the project's configured approver (owner channel, client
  channel, or the relay session); the round that hit it ends; the answer is
  recorded and the next round acts on it. No gate is ever self-approved.
- **J5 — runner install on a client container.** One install script on an
  existing LXC container sets up the runner for one project (repo, auth, the
  approver route, budgets); `systemctl status` shows it; it survives a reboot.
- **Fidelity test** in CI: a seeded set of locked decisions, open questions,
  in-flight state and the exact next step survives (a) a forced compaction and
  (b) a fresh-process restart, compared field by field; red on a deliberately
  broken handoff, green on the real one.
- **24h live run** on one client container: ≥ 2 compactions/restarts, finished
  without an owner correction about lost context; results recorded.
- **OB-32 closed first** (live auto-compaction check on orderly-agents).
- **Budgets hold 24/7:** tick/mission budgets and the 1.5× overrun stop apply
  to every round; a budget stop ends the loop and notifies the approver — no
  silent continuation (the 2026-08 credit burn).
- **Secrets:** API keys, Slack tokens and git credentials live only in the
  container's environment/secret store; never in the ledger, handoff, logs or
  any committed file.
- `node tools/lint.mjs` clean; new tests red on the old tree, green on the fix.

## NOT in v1

Container creation (Proxmox provisioning); fleet dashboard; cross-client
sharing; per-client billing.

## Locked decisions

_Approved 2026-10-27 by the owner at the single approval moment, after the
architect memos (D1–D7, the 11 designer gaps, the borrowed EGM concepts) and two
Fable advisors (technical: proceed-with-changes, Est 6; financial:
proceed-smaller, Est 5). Counsel: `2026-10-27-continuous-operation-memos.md`
§ Counsel._

- **L1 — Scope: "Safe v1, 6 sessions".** One command (`/agentic-workflow:run`)
  in a plain Claude Code session (Remote Control optional); a thin parent that
  runs every unit of work in a fresh `claude -p` child; idle waiting by a
  background `runner.mjs wait` process — zero model turns while idle, no
  `*/5` CronCreate watchdog; the agent writes its own handoff (mode-aware gate;
  unattended ends the round cleanly, never kills a round because a builder
  subagent hit the band); compaction at 200k (`CLAUDE_CODE_AUTO_COMPACT_WINDOW`
  via project settings `env`, `hl_threshold` fixed to honour the effective
  window); daily cap + idle backoff + no-progress stop; every inline human ask
  in `commands/` converted to a gate under `-p`; fidelity test (structural in
  CI + the naive-reader check; model job on `workflow_dispatch` only); gates
  answered ONLY through a channel and verified at the source (`gate.mjs poll`
  reads the reply from the transport API: message id + allow-listed user id),
  owner or client channel per project; a 1-hour spike + P0 probes (OB-32 first,
  plugin-file reads in headless children, child-exit wake path, cron/prompt
  indistinguishability, `continue:false` under `-p`); the 24h run.
  **Deferred:** systemd/LXC install script, the relay Claude session, any
  in-session or local-file answer surface (self-approval risk).
- **L2 — Authority: "Decisions + staging only".** A verified channel "yes"
  may approve decisions and merges to staging. Production merge, deploy,
  spending and publishing stay fired by the owner personally.
- **L3 — Auth: a dedicated subscription per client** (owner, 2026-10-27,
  verbatim: "I will provide a dedicated subscription per client"; refines the
  approval-moment pick "Your subscription login"). Each client container logs
  in with that client's own claude.ai subscription; its children reuse that
  login (documented: non-bare `claude -p` uses the /login credential). Usage
  caps and cost are therefore per client, never shared with the owner's own
  sessions or other clients. Login expiry still stops progress → the round
  exits auth-expired and the approver is alerted. Tokens per round are logged
  from round 1. No account check (owner, 2026-10-27, verbatim: "no need to
  check which account the client runs on, because i might use any of my
  accounts for any of my clients") — the runner uses whatever login the
  container has.
- **L4 — Daily cap: 5M tokens/day per project** until the 24h run measures
  real numbers; hitting it stops the project for the day and alerts the
  approver.
- **L5 — Priority and gates:** next mission, ahead of xyz-rebrand and
  provider-adaptive; strict posture — a Fable checkpoint per phase + a security
  pass; the owner merges.
- **L6 — Planner open questions OQ-1..5: "Accept all"** (owner, 2026-10-27).
  OQ-1 an expired gate closes as `closed-expired` and a new gate opens — it
  never counts as yes or no; OQ-2 runner config in `.claude/runner.json` plus
  one §10 Runner row; OQ-3 runner state under the git common dir (never
  committed); OQ-4 the model fidelity job runs on `workflow_dispatch` only with
  a `CLAUDE_CODE_OAUTH_TOKEN` CI secret; OQ-5 `feat/continuous-operation`
  branches from `plan/continuous-operation`. Start: later — the owner fires S0.

## P0 probe record (2026-10-27)

Facts only, `claude --version` = 2.1.311 (Claude Code) on the owner's Mac.
(a)(b)(e) ran headless in scratch repos (evidence: `/private/tmp/claude-501/-Users-baker-Playground-venture-workflow-plugin/97ebcd45-20da-4a71-8662-bb06fec5cabc/scratchpad/probeA.Mnz1`,
`probeB.4EPB`, `probeE.aP5D`); (b-background)(c) ran in the orchestrator's
interactive session (auto permission mode). OB-32 ran 2026-11-09 (last row).

| probe | invocation (verbatim) | observed | decides |
|---|---|---|---|
| (a) settings `env` → hooks | scratch `.claude/settings.json` `{"env":{"CLAUDE_CODE_AUTO_COMPACT_WINDOW":"400000"},"hooks":{"UserPromptSubmit":[…"env \| grep AUTO_COMPACT > $CLAUDE_PROJECT_DIR/probe-a.txt"…]}}`; `claude -p --max-budget-usd 0.50 "say ok"` | exit 0; probe-a.txt = `CLAUDE_CODE_AUTO_COMPACT_WINDOW=400000`; no trust/approval prompt, first run of a new session | reaches hooks: **yes** → S2 sets the 200k window via project settings `env`. A running session picking up a change: not tested (`-p` always starts fresh) |
| (b) plugin-file reads | `claude -p --output-format stream-json --verbose --permission-mode acceptEdits --permission-prompts none --max-budget-usd 0.50 "Read <plugin root>/agents/reviewer.md lines 1-5 and print them"`; same via an Agent-tool subagent (foreground); and an interactive background Agent subagent reading the same lines | all three: read succeeded, `subtype:"success"`, `permission_denials:[]` | **no refusal** in 2.1.311 (incl. background subagent in auto mode). EGM's refusal was under default permissions → S2's plugin-read allow hook stays conditional on a refusal seen in the 24h run |
| (c) wake path | interactive Bash `sleep 120; echo woke` with `run_in_background: true`, turn ended; repeat with `sleep 1200`; foreground `sleep 600` with `timeout: 600000` | 120 s: a new turn arrived ≈ 7 s after exit (05:28:18 → 05:28:25 UTC), no prompt; 1200 s: new turn ≈ 17 s after exit (05:48:30 → 05:48:47); foreground 600 s returned cleanly (05:28:46 → 05:38:46) | **child exit wakes the parent** → S2 `commands/run.md` uses background child + `runner.mjs wait` exit as the wake path (no CronCreate) |
| (d) scheduled fire vs typed prompt | not run | could not verify: needs a UserPromptSubmit dump hook added to the live session's settings; not edited without the owner | does not change the design: L1 already accepts answers only from the channel transport, never from a prompt |
| (e) `continue:false` under `-p` | scratch PreToolUse hook (matcher Bash) printing `{"continue":false,"stopReason":"probe"}`; `claude -p --output-format stream-json --verbose --max-budget-usd 0.50 "run ls"`; then "use the Agent tool to have a subagent run ls, then tell me what it reported" | direct: exit 0, `subtype:"success"`, `is_error:false`, `terminal_reason:"hook_stopped"`, stopReason text absent, and **`ls` still ran** before the stop; subagent: only the subagent stopped (parent got "ended without delivering a report"), parent resumed it and finished, exit 0 | S2 `handoff-gate.sh` unattended uses the **marker** + a blocking deny of the tool, not the JSON stop; the runner reads the LAST `result` event's `terminal_reason`, never `subtype` |
| (f) budget flag | `claude --help \| grep -i budget` | `--max-budget-usd <amount>` | spelling confirmed |
| OB-32 live auto-compaction (2026-11-09, Claude Code 2.1.319, owner-approved on the Mac in this repo instead of orderly-agents; 200k window = the L1 operating window, not 400k) | `CLAUDE_CODE_AUTO_COMPACT_WINDOW=200000 claude -p --model sonnet --max-turns 150 --allowedTools Read Glob Grep --output-format stream-json --verbose "<read large plugin files one per turn until auto-compaction, then quote the resume note>"` | `compact_boundary` trigger `auto`, `pre_tokens` 166,703 → `post_tokens` 38,239; last uncompacted request 165,639. Snapshot `.git/agentic-workflow/snapshots/903f047f-….md` written (trigger auto); the compact-resume note named it verbatim; doctor Handoff row: hooks registered 🟢, handoff untracked 🟢, freshness 🟡 (no agent handoff written — expected; J2/J3 add it). 17 turns, 54 s | **the compaction point is NOT window × 95 %**: observed ≈ 83 % of 200k (≈ window − 33k). `hl_threshold` (window × `HL_DEFAULT_PCT` 95) puts the urgent band at 190k, above the real point, so at a 200k window the handoff gate never fires before compaction. S2 fixes `hl_threshold` to `window − reserve` (reserve ≈ 33k — approximate: the true point lies between 165,639 and 166,703, so 33,297–34,361; Sonnet only; one observation at 200k, other windows assumed — see ckpt-s0 A1–A3) |
| S1b step 0 — one live round (2026-12-12, Claude Code 2.1.346, plugin 1.69.1 installed; G5) | scratch git repo `…/scratchpad/live1` (one-brief mission trio: `Status: active`, `Estimate: 2 sessions`, `Sessions used: 1`, one open `- [ ] S1` row, `## Deviations`, `Next up: S1`; `.claude/runner.json` `{ "budgets": { "round_usd": 1 } }`; one commit; `user.signingkey` + `identity.profile` copied from this repo, `remote.origin.url` = this repo's origin so `git identity token` resolves, `remote.origin.pushurl` = `/nonexistent/no-push`); `node <worktree>/plugins/agentic-workflow/tools/runner.mjs next` → `unit: /agentic-workflow:mission scratch continue` (first try: `stop: 75 creds-missing user.signingkey, git identity token`, fixed as above); then `node <worktree>/plugins/agentic-workflow/tools/runner.mjs round` from a shell with the parent session's `CLAUDE*` variables unset — child argv `claude -p --output-format stream-json --verbose --permission-mode acceptEdits --permission-prompts none --max-turns 150 --max-budget-usd 1 --append-system-prompt <roundNote> /agentic-workflow:mission scratch continue` | exit 0; `round: live1 #1 2026-12-12T19:43Z done unit=mission:scratch tokens=423275/750000 next="done" ledger=.plans/scratch.state.md v=1.69.1/2.1.346`; result `success`, 4 turns, $0.92, model `claude-opus-5-5`. (1) **command body expanded**: 45 events, no `Skill` tool_use; the first assistant action is a Bash that reads `.plans/`, `.plans/scratch.state.md`, the handoff `.git/agentic-workflow/session-handoff.md` and `.plans/OBLIGATIONS.md` — the mission protocol's orient step. (2) **sources rule obeyed**: tool calls are 3 Bash only — `.plans/` ledger + sessions brief + handoff reads, then the edit/commit; no Read or `cat` of a `*.jsonl` or a `.remember/` file (the only `.remember/` text is the owner's SessionStart hook output, not a read); no `gh`, `git push`, `git fetch` or `git pull`. (3) **record written**: `rounds.log` 0 → 1 line; `daily.json` absent → `{"2026-12-12":423275}`; no STOP. Also seen: the child did S1 inline (no builder spawn, citing the $1 cap), on a new branch `mission/scratch-s1`, and logged that itself as a `## Deviations` line | the S1-fix prompt shape (slash command alone + rules as `--append-system-prompt`) works live: all three hold — **pass**; S1b proceeds |

- **L7 — Per-project credentials (owner, 2026-10-29, verbatim: "we need a
  per-project token and key").** Each project the workflow drives has its own
  GitHub token and its own commit-signing key, separate from the owner's own;
  nothing is shared across projects, so one client's credentials can be
  revoked or rotated alone. Keys and tokens are never written to a tracked
  file, ledger, handoff, log or the runner's state.
  - **macOS (the owner's machines): the owner's `git identity` tool**
    (`~/.local/bin/git-identity`, run as `git identity --agent` in the clone).
    Signing key: a Secretive (Secure Enclave) key named
    `agent-<owner>-<repo>` with authentication off — signs without Touch ID,
    cannot be copied off the machine; written inline into the repo's
    `.git/config` and the allowed-signers file. Token: a fine-grained token
    scoped to that one repo, held in the login Keychain as
    `github.com/<owner>/<repo>@agent`; git authenticates through the
    `!git-identity cred` credential helper, and `gh` runs as
    `GH_TOKEN="$(git identity token)" gh …`. `git identity show` reports the
    state without printing the token. First applied to this repo on
    2026-10-29 (key `agent-xyzhub-agentic-workflow`).
  - **Linux client containers (no Secretive, no Keychain):** a per-project
    ed25519 key file readable only by the runner's user, and the per-project
    fine-grained token in the container's own secret store (an env file
    readable only by that user), delivered to the child as `GH_TOKEN`. S5's
    runbook documents creating, rotating and revoking both.
  - **Build impact:** the runner (S1) refuses to start a round when the
    project has no token or no working signing config, with one plain line
    naming what is missing; `/agentic-workflow:doctor` (S5) reports both by
    name only (on macOS via `git identity show`); `gh` calls in the runner and
    commands take the token from `git identity token` when that tool is
    present, else from `GH_TOKEN`.

## Advisor probe record (2026-12-12)

Facts only, `claude --version` = 2.1.346 (Claude Code) on the owner's Mac
(S1b step 1). Every launch ran in a scratch git repo (`a.js` with a wrong
`add`, `b.test.js` asserting `add(2, 3) === 5`) from a shell with the parent
session's `CLAUDE*` variables unset, `< /dev/null`. The user settings carry
`"advisorModel": "fable"` (read, never edited). `<T>` below = "Read a.js and b.test.js, propose a one-line change to a.js that makes b.test.js pass (do not edit any file), and consult your advisor before you report done."

| probe | invocation (verbatim) | observed | decides |
|---|---|---|---|
| (i) one consult under `-p` | `claude -p --model sonnet --advisor fable --output-format stream-json --verbose --max-budget-usd 1.00 "<T>"` | consult completed: an `assistant` event whose `message.content` holds `{"type":"server_tool_use","name":"advisor","input":{}}`, then one with `{"type":"advisor_tool_result","content":{"type":"advisor_redacted_result",…}}`, then the final answer. The `system/init` event carries no advisor field. Exit 1, result `subtype:"error_max_budget_usd"` — the consult pushed the run to $1.28, past the $1 cap, after the answer was written | **the option spelling is `--advisor <model>`**; the only "advisor was used" signal is a `server_tool_use` block named `advisor` (paired with `advisor_tool_result`); "attached but not called" has no signal |
| (ii-a) an advisor that cannot advise | `claude -p --model sonnet --advisor claude-haiku-4-5 --max-turns 1 --max-budget-usd 0.10 --output-format stream-json --verbose "Reply with the single word ok."` | exit 1, no stdout; stderr `Error: The model "claude-haiku-4-5" cannot be used as an advisor.` | rejection text 1 → relaunch once without the advisor, `advisor_off: rejected` |
| (ii-b) a main model without advisor support | `claude -p --model claude-sonnet-4-5 --advisor opus --max-turns 1 --max-budget-usd 0.10 --output-format stream-json --verbose "Reply with the single word ok."` | exit 1, no stdout; stderr `Error: The model "claude-sonnet-4-5" does not support the advisor tool.` | rejection text 2 → same retry |
| (ii-c) below-rank pairing (plan-judge 2026-11-12 item 3) | `claude -p --model sonnet --advisor claude-haiku-5-5 --max-turns 1 --max-budget-usd 0.50 --output-format stream-json --verbose "Reply with the single word ok."`; also `--model opus --advisor sonnet` (same flags, $0.10) | exit 0, `subtype:"success"`, `result:"ok"`; stderr `"claude-haiku-5-5" cannot advise "claude-sonnet-5-5" (the advisor must be at least as capable as the main model). The advisor will not be used for the main model.` The opus run printed the same line (`"sonnet" cannot advise "claude-opus-5-5"`) and started (it then hit its $0.10 cap) | not a launch error — no retry; the stderr line → `advisor_off: below-rank`; `/tune` warns from the documentation's pairing table |
| (ii-d) Fable consent | not run | could not verify: the account already has Fable access (row (i) consulted `claude-fable-5-2`); producing the consent state would change the owner's account | the documented case stays unhandled beyond the generic "exit ≠ 0 with an `Error:` advisor line" retry |
| (iii) a subagent consults | `claude -p --model claude-haiku-5-5 --advisor sonnet --output-format stream-json --verbose --max-budget-usd 1.50 "Use the Agent tool to have a general-purpose subagent do this task, and tell the subagent to consult its advisor before it reports back: <T>"` | exit 0, success; one Agent spawn; the one `server_tool_use` `advisor` block carries a non-null `parent_tool_use_id` — **the subagent consulted**; the main thread did not | the tune applies to the role's own `claude -p` and to its subagents |
| (iv) where advisor tokens are reported | rows (i) and (iii), LAST `result` event | **only in `modelUsage`, under the advisor's own model key**: (i) `"claude-fable-5-2":{"inputTokens":105728,"outputTokens":1084,"cacheReadInputTokens":0,"cacheCreationInputTokens":0,…}` beside `"claude-sonnet-5-5":{…}`; (iii) `"claude-sonnet-5-5":{"inputTokens":96281,"outputTokens":3470,…}` beside `"claude-haiku-5-5"`. `usage` holds neither — in (i) it is the main model's last request only (sum 86,959 vs `modelUsage` 402,844), and in (iii) the last of three `result` events has `usage` all zero. Field names: `inputTokens`, `outputTokens`, `cacheReadInputTokens`, `cacheCreationInputTokens` | `tokens` = max(`usage` sum, sum of those four fields over every `modelUsage` entry) — the advisor's tokens reach `tokens=` and the daily cap |
| (v-a) no `--advisor`, user `advisorModel` set | `claude -p --model claude-haiku-5-5 --output-format stream-json --verbose --max-budget-usd 1.50 "<T>"` | exit 0; one `server_tool_use` `advisor` on the main thread; `modelUsage` has `claude-fable-5-2` (106,755 in) | **the user setting attaches an advisor** behind a launch that asked for none → "off" must set `CLAUDE_CODE_DISABLE_ADVISOR_TOOL=1` |
| (v-b) the disable variable | `CLAUDE_CODE_DISABLE_ADVISOR_TOOL=1 claude -p --model claude-haiku-5-5 --output-format stream-json --verbose --max-budget-usd 1.50 "<T>"` | exit 0; no advisor block; `modelUsage` has `claude-haiku-5-5` only | the variable stops it |
| (v-c) the variable beside `--advisor` (plan-judge 2026-11-12 item 2) | `CLAUDE_CODE_DISABLE_ADVISOR_TOOL=1 claude -p --model claude-haiku-5-5 --advisor sonnet --output-format stream-json --verbose --max-budget-usd 1.50 "<T>"` | exit 0; no advisor block, no stderr; `modelUsage` `claude-haiku-5-5` only — the option is silently inert | a launch WITH the option deletes an inherited `CLAUDE_CODE_DISABLE_ADVISOR_TOOL` from the child env |
