---
description: Diagnose the workflow machinery — environment tools (codegraph, ripgrep, jq, gh), §10 profile truthfulness, record artifacts, orphaned ledgers, protocol version. `fix` mode also installs missing dev tools and repairs provably-wrong profile rows.
argument-hint: [fix]
allowed-tools: [Read, Write, Edit, Bash, Grep, Glob, WebFetch]
---

Diagnose whether the workflow MACHINERY works in this project — complementing
`/agentic-workflow:check` (how is the work?) and `/agentic-workflow:next` (what do I do?). Default is
read-only diagnosis; `fix` also repairs what's mechanical, local, and free.
Report a 🟢/🟡/🔴 table; every red/yellow row carries exactly ONE fix (a
command, or "run `/agentic-workflow:doctor fix`").

## 1. Environment tools

- **git** — repo present; a remote configured (none is 🟡 at V0–V2, 🔴 later).
- **gh** — installed and authenticated (PR flow depends on it).
  - **This project's token** — only when the repo's local
    `credential.helper` names `git-identity` (one GitHub token per project).
    `git` then pushes with the project's token, but plain `gh` uses the global
    login, which may not be allowed to open PRs here. Probe without printing a
    token: read the `github-authentication-token-expiration` header of
    `gh api -i user` as `gh` runs in this folder, and again with
    `GH_TOKEN="$(git identity token)"`. The project token read back empty, or
    no project-token expiry header → 🟡 "can't tell which token gh uses here"
    (never 🟢). Same → 🟢 "gh uses this project's token". Different → 🟡 "gh
    uses your global login in this folder, not this project's token", fix:
    `cp ${CLAUDE_PLUGIN_ROOT}/templates/gh-project-token.sh ~/.local/bin/gh && chmod +x ~/.local/bin/gh`
    — only when `~/.local/bin/gh` is absent or already contains `gh wrapper
    (agentic-workflow template`; any other file there is reported, never
    overwritten. `~/.local/bin` must come before the real `gh` on PATH. Then
    the project token's own expiry: within 14 days → 🟡, already past → 🔴,
    both with the fix `git identity set --token --replace`. Two tokens sharing
    one expiry read as the same — rare, and the PR flow still surfaces it.
    `fix` mode only reports this row (tokens are credentialed, §4).
- **jq** — the guardrail hooks parse tool input with it (they degrade to
  raw-JSON matching without it).
- **ripgrep (`rg`)** — Bash-side searches (index fallbacks, scripts) should
  prefer it over grep; the harness's Grep tool already uses it internally.
- **Code index (codegraph)** — three levels: binary on PATH → index built
  (`.codegraph/` exists and non-stale) → recorded in §10 with a query method.
  Missing on a non-trivial repo is 🟡 (DX pillar: the repo legible to models).
- **Stack toolchain** — whatever §10's gates need (node/pnpm, cargo, etc.)
  actually on PATH.
- **impeccable (optional design-quality plugin)** — probe (§0.2), ANY of:
  `grep -qsi impeccable ~/.claude/plugins/installed_plugins.json` (exit 0),
  `.claude/skills/impeccable/` present, or `node_modules/.bin/impeccable`
  present (fail-closed to absent). Absent while the venture has a UI
  surface → 🟡 with the fix `/plugin marketplace add pbakaus/impeccable`
  (Paul Bakaus's design-quality plugin, Apache-2.0). Present, or absent with
  no UI surface → 🟢. In `fix` mode, OFFER that install command in the report
  — never run it unprompted; installing a plugin is the owner's call.
- **Remote executor(s)** — probe EVERY §10.1 Executors row, and the legacy
  single **Remote executor** row if the project still uses that form (it counts
  as `default`). For each: `ssh -o BatchMode=yes <alias> true` exits 0; remote
  repo present at the recorded path and `git fetch` works; when the docker
  context exists, `docker --context <alias> ps` exits 0. One report line per
  executor (name + alias + verdict); any failing row → 🟡 for that row with the
  failing probe and `/agentic-workflow:connect server <host>` as the fix — a
  healthy fleet with one row down is still 🟡, not 🔴, since routing falls back.
- **Runtimes** (§5 / §10 **Runtimes** row) — probe only when the row exists.
  - No **Runtimes** row → advisory 🟢 "Runtimes: claude only — not configured"
    (the opt-in default; a project with no row behaves exactly as today).
  - Row names codex → **fails closed (🔴)** when ANY of these is missing, each
    red row carrying exactly one fix, `/agentic-workflow:connect codex`:
    binary (`codex --version` ≥ 0.146) · auth (`codex login status`) · the rules
    file (`.codex/rules/agentic-workflow.rules` present) · the trust entry · the
    distillate schema (`${CLAUDE_PLUGIN_ROOT}/templates/distillate.schema.json`).
  - Probe **trust** by READING `~/.codex/config.toml` for a
    `[projects."<absolute repo path>"]` table with `trust_level = "trusted"` —
    never by running `execpolicy check`, which returns `forbidden` in an
    untrusted repo and would report protection that is not live. A missing trust
    entry is **🔴, not 🟡**: the rules file is present but inert until trusted.
- **Advisor** — rounds: off, or the model from `runner.json` `advisor.model`;
  🟡 when the last `round:` line (`runner.mjs status --json` `rounds`) ends
  `adv=off(<reason>)` — name the reason. Roles: the model per role from
  `agents.mjs --json` `effective.advisor`, as configured (never 🟡).
- **Owner channel** (§12) — if §10 records one: the named env vars resolve and
  the owner id is present. In `fix` mode, send a test message ("doctor test —
  reply not needed") and report whether the send succeeded; stale entries in
  `.plans/pending-gates.md` (expired, never consumed) → 🟡 with the gate named.
  No channel recorded, or the check fails structurally → recommend `/agentic-workflow:connect`
  (interactive setup with a round-trip test).

## 2. Profile truthfulness (§10 rows must RESOLVE, not just exist)

The profile is load-bearing and written once — verify it still tells the truth:

- Gate commands exist in the package scripts (or stack equivalent); optionally
  run the fast ones to prove green. A renamed test script is exactly the rot
  this check exists for.
- Seed/reset path exists; deploy config file present; code-index CLI answers
  a version/status call; high-impact files exist at their recorded paths.
- Default branch row matches `git symbolic-ref`; Merge policy holds a valid
  value (`human-only` / `agent-may-merge (delegated <date>)`); Staging row
  names a branch that exists (or `none`) and a URL that answers.
- **Design-tooling cadence (§0.2)**: if impeccable is present (any probe form)
  AND `.claude/settings*.json` registers its hook on `Stop`, report 🟡 "per-turn
  design deep pass is on — quiet it for autonomous runs
  (drop the `Stop` entry, or `IMPECCABLE_HOOK_DISABLED=1` for the run — `IMPECCABLE_HOOK_QUIET` only mutes clean acks) and rely on the checkpoint
  gate"; a `PostToolUse`-only registration is 🟢.
- **Mission budget fields**: every active `.plans/*.state.md` carries exactly
  one `Next up:` line and an `Estimate:` line; missing/duplicate → 🟡 with the
  ledger named (the mission-budget hook is already saying so each turn).
- **Preset drift**: a `.claude/agents/` shadow whose banner kind is exactly
  `preset:<name>` (no per-agent kind composed after it) but whose `effective`
  (`agents.mjs --json`) ≠ the §10 **Tune preset** row's preset in
  `templates/tune-presets.json` (the `tune preset show` comparator) → 🟡
  naming the agent — re-apply `/agentic-workflow:tune preset <name>`.
- **Preset switch while open**: the §10 row's first token ≠ the `preset:` name
  on any shadow (or no row while preset shadows exist) AND a `.plans/*.state.md`
  lacks `Closed:` with `Sessions used:` > 0 → 🔴 "preset switched mid-mission
  (out of v1): revert or close the mission first". Clean state → no finding.
- Any `TBD — confirm` leftovers → 🟡 with the row named.
- **Ceremony profile** — run `node ${CLAUDE_PLUGIN_ROOT}/tools/ceremony.mjs
  check`; each finding is 🟡, in these words:
  - *absent* → "No ceremony profile. Every gate runs. Run
    `/agentic-workflow:sync` to propose one."
  - *proposed* → "Ceremony profile proposed — full ceremony still applies.
    Review §10.2 and say "confirm ceremony profile" to apply it."
  - *refused override* → "**Override refused: `<id>` is `required`.** It
    carries the gate class `<class>`, an irreversible class in
    `templates/gate-classes.md` — the override has no effect at resolution and
    the merge guard blocks an agent merge while the row stands. Set it back to
    `required`; if the signal is wrong, fix the repo and run
    `/agentic-workflow:sync`."
  - *drift* → ONE warning with a count, never one per signal: "**Ceremony
    profile is out of date: <each changed signal, was → now> since it was
    made (<n> rows affected).** A changed signal behind an irreversible class
    (`templates/gate-classes.md`) already tightens every row it touches to
    `required`. Other drift only warns: a UI surface that appeared
    (`ui: none → present`) does not turn the UX gates back on — edit those rows
    to `required`, or ask `/agentic-workflow:sync` for a fresh proposal."
  - anything else (unreadable, token or effective mismatch) → the finding's own
    text, with "every gate runs until it is fixed".
  `fix` mode never re-derives the profile — that is `/agentic-workflow:sync`'s
  proposal and the owner's confirm.

## 3. Records & plans

- CHANGELOG.md, docs/product/JOURNEY.md, docs/product/overview.html present;
  the status page has an `artifact-url` recorded.
- JOURNEY silent while `git log` shows heavy recent activity → 🟡 (the record
  is falling behind; spawnless fix: run `/agentic-workflow:end` properly next session).
- Orphaned ledgers: `.plans/*.state.md` referencing branches that no longer
  exist → recommend `/agentic-workflow:mission "<name>" replan`.
- Protocol stamp older than the installed plugin → recommend `/agentic-workflow:sync`.
- **Stale tunes**: `.claude/agents/` overrides carrying a `Tuned from` banner
  stamped older than the installed plugin → 🟡, the base prompt may have
  changed — refresh with `/agentic-workflow:tune <agent> <model>` (it re-copies fresh).
  Overrides without the banner are hand-rolled agents — report, don't touch.
- **Agent-managed repos**: list every git repo in or under the project whose
  `origin/<default>` carries `.agent-managed` (`git show origin/<def>:.agent-managed`)
  → ℹ️ name each one — agents fast-forward-push its default branch directly
  (hooks/lib/agent-managed.sh). A marker whose `owner/name` doesn't match the
  origin URL → 🟡 (it exempts nothing; fix or remove it).
- **Handoff**: the installed `hooks/hooks.json` registers `PreCompact`
  (`pre-compact.sh`) and the `handoff-gate.sh` PreToolUse entry, else 🔴; print
  the resolved local handoff path (`git rev-parse --git-path
  agentic-workflow/session-handoff.md`, canonicalised); `git ls-files
  --error-unmatch <path>` must FAIL (never tracked) else 🔴; freshness — the
  local file's `_Written:` stamp vs the newest `snapshots/*.md` beside it (older
  → 🟡, missing → ℹ️). Disclose: snapshots hold prompt excerpts (redacted, 0600,
  never tracked).
- **Compaction window**: the §10 row and `.claude/settings.json`
  `env.CLAUDE_CODE_AUTO_COMPACT_WINDOW` vs the window this session runs under
  (`$CLAUDE_CODE_AUTO_COMPACT_WINDOW`, which `hl_threshold` reads first).
  Mismatch → 🟡, fix once: restart the session, or type `/autocompact 200000`.
- **Runner** (only if `.claude/runner.json` exists): valid JSON, else 🔴;
  `jq` on PATH, else 🔴 (rounds stop `75 creds-missing jq`); a login —
  `claude -p` refused → 🔴 "not logged in" (skipped under `auth: external`);
  token and signing key by NAME only — `git identity show` on macOS; on Linux
  the `git config user.signingkey` path and whether `GH_TOKEN` is set, never a
  value; state dir mode 0700, else 🔴; the last `round:` line and open gates
  (`runner.mjs status`, `gate.mjs status` — its no-alert-channel warning → 🟡).

## 4. `fix` mode (explicit opt-in — mechanical, local, free repairs only)

- **Install missing dev tools** via the platform's package manager (brew/apt/
  winget…) or the tool's documented installer — WebFetch the tool's README if
  the install command isn't obvious; never guess a curl-pipe from memory.
  Ripgrep and jq are one-liners; **codegraph**: install, then build the index
  (`codegraph init -i`), then update the §10 **Code index** row with the
  verified query method.
- **Correct provably-wrong §10 rows** with the verified value (e.g. the
  renamed test script) — edits stay uncommitted for HITL review.
- **Never**: paid services or anything credentialed (§11 spending boundary),
  system config beyond dev tools, engineering gaps (missing CI, no tests —
  those are `/agentic-workflow:mission` work), or force-anything. Not sure it's safe → report
  instead of fixing.
- Re-run the failed checks after fixing; report before → after per row.

## Output

The 🟢/🟡/🔴 table, fixes applied (in `fix` mode) with before/after, and the
single best next command. If everything is green, say so in one line and stop.
