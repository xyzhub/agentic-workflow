---
description: Run the project unattended — a thin parent that starts one fresh `claude -p` round per unit of work through tools/runner.mjs and waits with zero model turns in between. `status`, `stop` and `pause` map to the runner's verbs; `resume` is a human act at the shell.
argument-hint: '[status|stop|pause]'
allowed-tools: [Read, Bash, Grep, Glob]
---

This session is the **thin parent** of continuous operation. Every unit of
work (a mission brief, a checkpoint, an autopilot stage) runs in ONE fresh
`claude -p` child that `runner.mjs` starts; this session only reads exit codes
and one `round:` line, so its own context stays small. Runner in Bash below:
`node ${CLAUDE_PLUGIN_ROOT}/tools/runner.mjs`.

## Verbs

- `/agentic-workflow:run` — start the loop below.
- `/agentic-workflow:run status` → `runner.mjs status` (lock holder, the last
  5 `round:` lines, today's tokens vs the cap, pending gates, stop). Print it.
- `/agentic-workflow:run stop` → `runner.mjs stop`; `/agentic-workflow:run
  pause` → `runner.mjs pause` (STOP with reason `human`). Print the one line.
- **`resume` is not a verb here.** Print, for the human to run at their
  shell: `node ${CLAUDE_PLUGIN_ROOT}/tools/runner.mjs resume`. Never run it
  yourself — a parent that clears its own STOP file is the self-resume path
  the runner exists to prevent. After a `state-tampered` stop, print the
  runner's own stop line verbatim: it names what `resume` needs.

## The loop

1. Bash `runner.mjs next` → ONE line: `unit: <prompt>` or `stop: <code> <reason>`.
2. On `unit:` → say the round line, then Bash `runner.mjs round` with
   `run_in_background: true` and end your turn. Round lines (journeys J1):
   first run `🧵 Round 1 — no ledger and no handoff for <project>; starting
   from docs/product/idea.md and the brief. Running /agentic-workflow:plan
   unit.`; otherwise `🧵 Round <n> — <project>, <unit>, picking up from
   handoff written <HH:MMZ>.`
3. **On the wake** (the background result) read ONLY the exit code and the
   last `round:` line — at most 2 lines into context. Write your own
   write-ahead handoff (≤ 12 lines: unit, last exit, round n, pending gates,
   stop state) to the local handoff path (`git rev-parse --path-format=absolute
   --git-path agentic-workflow/session-handoff.md`) with one Bash heredoc —
   this command has no Write tool. Then back to 1.
4. On `10` (idle / not due), `20` (waiting on a gate) or `22` (no progress) →
   Bash `runner.mjs wait` with `run_in_background: true` and stop talking:
   zero turns while idle. Its exit wakes you: `0` → back to 1; `40` → step 5.
5. On `30`, `40` or `75` → ONE plain line to the owner (the stop lines below,
   or the runner's own `stop:` line), print the `resume` shell line, and END.
   STOP is already on disk; nothing runs until the human resumes.
6. When `round` exits `0`, `1` (crashed) or `21` (the handoff gate ended the
   child) → back to 1. The runner's counters and backoff decide what happens
   next (three crashes or three `21`s in a row stop it with `30`). An exit `1`
   from `next` or `wait` is a usage or tool error: print its line and END.

**Wake path.** A background Bash result wakes this session with a new turn
and no prompt — P0 probe (c) (brief `:221`) saw it 7 s and 17 s after the
child exited. If a wake ever fails to arrive, run steps 2 and 4 in the
foreground instead — `runner.mjs round --max <s>` / `runner.mjs wait --max
540` under the Bash timeout — and re-enter the loop on return (the same probe
row saw a 600 s foreground call return cleanly).

## Parent rules

- Never read a file longer than 60 lines; never pull a round's events log or
  a transcript into this window (`round:` lines and `status` are the record).
- Never start a builder, a reviewer or any other agent; never run the project's
  gates; never open or answer a gate. The child does the work; gates are
  answered only through the owner channel.
- After any compaction, resume from the docs only — the ledger and your own
  handoff — never from the compaction summary.
- The owner's typed steer lands at the next round: append it to the ledger's
  `## Standing steers` section, never pass it into a running child.
- **While a round holds the lock, this session is unattended too — and so is
  every other session in this repo: pause the runner before you work in this
  repo yourself.** In that state you need only `status`, `stop` and `pause`;
  if the handoff gate blocks you, write the handoff and end — the owner starts
  `/agentic-workflow:run` again.

## Stop lines (journeys J1, minus systemd words)

- Tick budget: `🛑 TICK BUDGET — <used>k of <budget>k tick tokens spent. Not
  starting another brief: ledger and handoff written, round ending.`
- Overrun: `🛑 OVERRUN — session <n> of <est> estimated (≥1.5×). Runner paused;
  no further round starts until the owner decides.`
- Login: `🛑 Round <n> not started — Claude login rejected (401). Re-run
  \`claude /login\` on this machine. Runner is waiting; it will retry in 15 min.`
- Kill switch: `🛑 Kill switch present (<state-dir>/STOP). Runner idle; no new
  round will start. Run the resume line above to start again.`
- Handoff gate: `🛑 Handoff gate — 5 blocks, no handoff written. Ending this
  round cleanly: the mechanical snapshot is saved at <snapshot>.`

## A supervisor that runs the turn itself

A wrapper driving `runner.mjs begin` / `classify` / `record` runs the turn as
`claude -p --append-system-prompt "<append_system_prompt>" "<prompt>"` with
`env` added to the child environment — all three from `begin`'s JSON; the
prompt alone carries no rules. It prints the stop lines above verbatim.
