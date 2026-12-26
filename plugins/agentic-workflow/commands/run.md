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
  A parent the handoff gate is blocking cannot run these: it prints them for
  the owner instead (see **Gated parent** below).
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
   this command has no Write tool. The note is for your own resume only: it
   never satisfies the handoff gate (only a Write/Edit does), and once the
   gate blocks you it is denied — do not attempt it then. Then back to 1.
4. On `10` (idle / not due), `20` (waiting on a gate) or `22` (no progress) →
   Bash `runner.mjs wait` with `run_in_background: true` and stop talking:
   zero turns while idle. Its exit wakes you: `0` → back to 1; `40` → step 5.
5. On `30`, `40` or `75` → ONE plain line to the owner (the stop lines below,
   or the runner's own `stop:` line), print the `resume` shell line, and END.
   STOP is already on disk; nothing runs until the human resumes. **Except
   `stop: 40 busy …`**: a round still holds the lock (say, `wait --max 540`
   ran out while it ran) — that is not a STOP. Run `runner.mjs wait --max
   540` in the foreground again, and repeat while the lock is live.
6. When `round` exits `0`, `1` (crashed) or `21` (the handoff gate ended the
   child) → back to 1. The runner's counters and backoff decide what happens
   next (three crashes or three `21`s in a row stop it with `30`). An exit `1`
   from `next` or `wait` is a usage or tool error: print its line and END.

**Wake path.** A background Bash result wakes this session with a new turn
and no prompt — P0 probe (c) (brief `:221`) saw it 7 s and 17 s after the
child exited. `round` runs in the background only: it has no time bound, and
a Bash timeout would kill the runner and leave its detached child
unrecorded — never run it in the foreground. If a wake ever fails to arrive,
use the bounded `runner.mjs wait --max 540` in the foreground (under the Bash
timeout) instead: it keeps waiting while a round holds the lock, returns `0`
when the next round is due or the 540 s run out, `40` on STOP. Then Bash
`runner.mjs status` for the last `round:` line and re-enter the loop (the
same probe row saw a 600 s foreground call return cleanly).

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
  repo yourself.**
- **Gated parent.** Past the urgent band with no handoff, the handoff gate
  (`hooks/lib/handoff-gate.sh`) denies every Bash call except exactly `date
  -u +%Y-%m-%dT%H:%M:%SZ`, `git rev-parse [--path-format=absolute] --git-path
  agentic-workflow/session-handoff.md` and `git branch --show-current` — so
  `next`, `round`, `wait`, `status`, `stop`, `pause` and the heredoc note are
  all denied, lock or no lock. Ignore the gate's hint to run
  `/agentic-workflow:handoff`: this command has no Write tool. On the FIRST
  such denial, do not retry (each denial counts toward the gate's stop) — and
  that holds on every later wake too: a wake after it runs nothing. End your
  turn at once and print, for the owner to run at their shell,
  `node ${CLAUDE_PLUGIN_ROOT}/tools/runner.mjs stop` (or `… pause`) and
  `node ${CLAUDE_PLUGIN_ROOT}/tools/runner.mjs resume` (refused while a round
  holds the lock). The owner starts `/agentic-workflow:run` again.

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
