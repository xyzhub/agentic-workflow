#!/usr/bin/env bash
# gate guard (AC-21 + AC-39, PreToolUse/Bash and Write|Edit|MultiEdit) — no model turn
# answers, records or polls a gate, or (unattended) rewrites who may answer.
#
# Gates are answered ONLY by an allow-listed sender's reply on the channel, read
# by `gate.mjs poll` inside the runner process (tools/gate.mjs). This hook keeps
# a model's Bash away from every other path. It matches the command TEXT (quotes
# and backslashes stripped), so `sh -c '…'`, `env X=… node …` and
# `node -e "…gate.mjs…"` forms are caught; `publish-gate.mjs` never matches.
#
# Rules, in order:
#   1. Always BLOCK: gate.mjs record|answer|approve|reconcile|expire … --force,
#      runner.mjs resume or an rm / mv of its STOP or TAMPERED file, runner.mjs
#      with a leading option (the verb comes first),
#      gate.mjs inside inline code (import( / require( ), and a > / >| / >> / tee /
#      sed -i write onto pending-gates.md or decision-log.md.
#   2. Unattended — hl_unattended (handoff-lib.sh): AGENTIC_WORKFLOW_UNATTENDED=1
#      OR a live round lock for the cwd. Tested FIRST and never skipped: this hook
#      has no AGENTIC_WORKFLOW_CHILD exit (G3). Also BLOCK gate.mjs poll|expire|approver,
#      runner.mjs inside inline code, every runner.mjs verb except status,
#      stop and pause (the /run parent needs those while a round is live) —
#      named, so reading the file (grep, sed -n, git diff) stays open — a Bash
#      > / >| / >> / tee / sed -i / cp / mv / ln onto .claude/gate-policy.json or
#      .claude/runner.json (or the bare name; a copy FROM them stays open), and
#      (Write/Edit/MultiEdit, file_path, any ./ or ../ between) a write of either or of
#      .plans/pending-gates.md. Defence in depth: the PROPERTY is the runner's digest
#      (AC-42), which also catches a write no shape names. Attended, both stay writable.
#   3. Anything else → exit 0, silent.
# No jq → the raw event JSON is matched (fails toward blocking). The library
# missing → treated as unattended (fail closed). The hooks.json wrapper passes
# only exit 0/2; a missing or crashing script BLOCKS a gate-shaped command.
# Threat model: accident and a confused round, not a same-user adversary — the
# answer store is protected by the runner's digest (AC-42), not by this hook.
#
# stdin: the hook event JSON. cwd: the project dir.
# externals: cat git grep sed tr jq kill date dirname

INPUT=$(cat)
if ! CMD=$(printf '%s' "$INPUT" | jq -r '.tool_input.command // ""' 2>/dev/null); then CMD=$INPUT; fi
if ! FP=$(printf '%s' "$INPUT" | jq -r '.tool_input.file_path // ""' 2>/dev/null); then FP=$INPUT; fi
[ -n "$CMD" ] || [ -n "$FP" ] || exit 0
T=$(printf '%s' "$CMD" | tr '\n' ' ' | sed "s/[\\\\\"']//g")

block() { echo "❌ BLOCKED: $1" >&2; exit 2; }
has() { printf '%s' "$T" | grep -Eq -- "$1"; }
W='([^A-Za-z0-9_-]|$)'
G='(^|[^A-Za-z0-9_.-])gate\.mjs'
R='(^|[^A-Za-z0-9_.-])runner\.mjs'
S='[[:space:]]+'
F='(pending-gates|decision-log)\.md'
# A write target: the file under .claude/ (any ./ or ../ between) or its bare / ./ / ../ name (after a cd).
P='[^[:space:]|;&]*/'
X="((($P)?\\.claude/($P)?)|(\\.\\.?/)+)?(gate-policy|runner)\\.json"

# 1. Always.
has "$G$S(record|answer|approve|reconcile)$W" \
  && block "only the owner's reply on the channel answers a gate — there is no local answer path (gate.mjs record/answer/approve/reconcile are not for a model; reconcile is the owner's, via runner.mjs resume)."
has "$G$S""expire$W.*--force" && block "closing a gate by hand (expire --force) is the owner's act at the shell."
has "$R$S-" && ! has "$R$S(--help|-h)$W" && block "runner.mjs takes its verb FIRST — a leading option is refused (it could carry a verb past this guard)."
has "(^|[^A-Za-z0-9_-])(rm|unlink|mv)([[:space:]][^|;&]*)?[[:space:]/](STOP|TAMPERED)([[:space:]|;&)]|$)" && block "a round never removes the runner's STOP or TAMPERED file — resume is the owner's act at the shell."
has "$R$S""resume$W" && block "runner.mjs resume is the owner's act at the shell (it reviews a state-tampered stop) — print it for the owner instead."
has "$G" && has '(import|require)[[:space:]]*\(' && block "gate.mjs is a CLI here; inline code that imports it is not a gate path."
has ">\|?[[:space:]]*[^[:space:]|;&]*$F" && block "pending-gates.md and decision-log.md are projections of the answer store — gate.mjs poll rewrites them; open a gate with gate.mjs open."
has "(^|[^A-Za-z0-9_-])tee([[:space:]]+-[A-Za-z-]+)*[^|;&]*$F" && block "pending-gates.md and decision-log.md are written only by gate.mjs (tee onto them answers nothing)."
has "(^|[^A-Za-z0-9_-])sed[[:space:]]([^|;&]*[[:space:]])?(-[A-Za-z]*i[A-Za-z]*|--in-place)[^|;&]*$F" \
  && block "pending-gates.md and decision-log.md are written only by gate.mjs (sed -i onto them answers nothing)."

# 2. Unattended (the variable OR a live round lock) — before anything else could exit.
UN=1
LIB="$(dirname "$0")/handoff-lib.sh"
if [ -r "$LIB" ] && . "$LIB" 2>/dev/null && type hl_unattended >/dev/null 2>&1; then hl_unattended || UN=0; fi
if [ "$UN" = 1 ]; then
  has "$G$S(poll|expire)$W" && block "a round never polls or expires gates — the runner does, between rounds (unattended: the variable or a live round lock)."
  has "$R" && has '(import|require)[[:space:]]*\(' && block "a round never runs the runner, inline or not."
  # Every verb but status / stop / pause, named (a read of the file — grep, sed -n, git diff — stays open).
  has "$R$S(next|round|begin|classify|record|wait|resume)$W" \
    && block "a round never runs the runner — only runner.mjs status, stop and pause stay open while a round is live."
  has "$G$S""approver$W" && block "who may answer is the owner's to set — print \`gate.mjs approver --set '<json>'\` for the owner to run at the shell."
  WHO="who may answer (.claude/gate-policy.json, .claude/runner.json) is never rewritten by a round"
  has ">\|?[[:space:]]*$X" && block "$WHO (redirect)."
  has "(^|[^A-Za-z0-9_-])tee([[:space:]]+-[A-Za-z-]+)*[^|;&]*[[:space:]]$X" && block "$WHO (tee)."
  has "(^|[^A-Za-z0-9_-])sed[[:space:]]([^|;&]*[[:space:]])?(-[A-Za-z]*i[A-Za-z]*|--in-place)[^|;&]*[[:space:]]$X" && block "$WHO (sed -i)."
  # cp / install / ln: the file (or .claude/) as any argument but the FIRST path (a copy FROM it), or -t; mv: any.
  has "(^|[^A-Za-z0-9_-])(cp|mv|install|ln)(([[:space:]]+-[^[:space:]|;&]*)*[[:space:]]+[^-[:space:]|;&][^|;&]*[[:space:]]($X|($P)?\.claude[/.]*([[:space:]|;&)]|$))|[[:space:]][^|;&]*(-t|--target-directory)[=[:space:]]*($P)?\.claude)" && block "$WHO (cp / mv / install / ln)."
  has "(^|[^A-Za-z0-9_-])mv([[:space:]][^|;&]*)?[[:space:]]$X" && block "$WHO (mv)."
  printf '%s' "$FP" | grep -Eq -- '(^|/)(\.claude/([^"]*/)?(gate-policy|runner)\.json|\.plans/([^"]*/)?pending-gates\.md)' \
    && block "$WHO, and .plans/pending-gates.md is a projection gate.mjs writes (Write/Edit)."
fi
exit 0
