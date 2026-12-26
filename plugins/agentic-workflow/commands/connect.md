---
description: Interactive setup with a proven round-trip before anything is recorded — the owner channel (telegram | slack), a remote work server (server <tailscale-host>) so heavy work (Docker, integration suites, builds) runs off the local machine, or a codex runtime (codex) so agents can be delegated to the Codex CLI under committed guardrails. Writes the §10 rows only after the tests pass.
argument-hint: '[telegram | slack | approver owner|client | server <tailscale-hostname> [--label a,b] [--name n] | server remove <name> | codex]'
allowed-tools: [Read, Write, Edit, Bash, Grep, Glob, AskUserQuestion, WebFetch]
---

Set up the owner channel (§12) interactively — the private DM the workflow uses
to message YOU. (For **outward publishing** channels — X, LinkedIn, dev.to,
mailing list — use `/agentic-workflow:publish connect` instead; that's the §14 pipeline, a
different boundary.) **Precondition**: the project is
bootstrapped — no `docs/WORKFLOW.md` means there is no §10 row to record the
channel in and nothing in the machinery would ever find it; say so and point
at `/agentic-workflow:adopt` (existing project) or `/agentic-workflow:bootstrap` (fresh) first, then stop.

One step at a time: tell the
human exactly what to do, wait for their "done", VERIFY it worked, then move
on. Never proceed past a failed verification — diagnose and retry (twice,
then stop with the exact manual fix).

**The secret rule (absolute)**: never ask for a token in the conversation and
never echo one. Tokens go into the human's env (shell profile export, or an
uncommitted `.env`); you verify by USING the var in a call, not by printing
it. If the human pastes a token into the chat anyway: tell them it's now in a
transcript — rotate it — and continue with the rotated one.

**`server` mode** — `$ARGUMENTS` starts with `server` → skip the owner-channel
flow entirely and run the **remote work server** setup at the end of this file.
`server remove <name>` drops that executor from §10.1 (see the removal note at
the end of that section).

**`codex` mode** — `$ARGUMENTS` starts with `codex` → skip the owner-channel
flow entirely and run the **codex runtime** setup at the end of this file.

## 0. Pick the transport (AskUserQuestion, unless `$ARGUMENTS` says)

- **Telegram (recommended)** — tap-to-decide buttons work daemon-free
  (callbacks arrive via `getUpdates` polling).
- **Slack** — full outbound + typed approvals (`approve <id>`); buttons need
  a public interactivity endpoint, which most solo setups don't have. Say
  this tradeoff when asking.

## 0.5 Second project on this machine? Reuse what exists

Before guiding any creation, check for machine-level credentials (the §12 env
names in the environment, or another project's setup):

- **Slack token found** → offer reuse: verify with `auth.test`, then ask —
  shared DM, or a private per-project channel? (The HUMAN creates the channel
  and invites the bot — no create scope needed; private channels require the
  app to have `groups:read` + `groups:history`. That channel id becomes THIS
  project's `SLACK_OWNER_DM`, in the project `.env`.) Then
  skip straight to the round-trip test.
- **Telegram token found** → do NOT silently reuse: a shared bot races on
  `getUpdates` polling across projects (§12 — updates and button taps get
  stolen). Recommend a fresh bot for this project (token under a per-project
  env name in the project `.env`); reuse only if the human accepts the
  single-poller caveat.

Reuse skips setup, never proof — the round-trip test always runs.

## 1. Telegram path

1. **Bot**: "Open Telegram → `@BotFather` → send it /newbot → name it. Put the
   token in your env as `TELEGRAM_BOT_TOKEN` (shell profile or uncommitted
   `.env`) — don't paste it here. Say done."
   → Verify: `getMe` returns the bot's username (call it, show only the
   username).
2. **Chat discovery (no typing IDs)**: "Open a chat with @<botname> and send
   it any message." → Poll `getUpdates`, read `chat.id` + `from.id` from
   their message, confirm back: "Got you — @<username>, chat <id>. You?"
3. **Round-trip test**: send a message with one inline-keyboard button
   ("It works 👍", callback data `CONNECT-TEST`). "Tap it." → Poll
   `getUpdates` for the callback, verify `from.id` matches step 2 →
   **inbound verified**, tell them so.

## 2. Slack path

1. **App**: "api.slack.com/apps → Create New App → From scratch → your
   workspace. OAuth & Permissions → Bot Token Scopes: `chat:write`,
   `im:write` (required by `conversations.open` in step 3), `im:read`,
   `im:history`, `reactions:read` (tap-to-decide via emoji reactions) — add
   `groups:read` + `groups:history` ONLY if you'll use a
   private per-project channel instead of the DM (§12 multi-project). No
   channel-create scope: you create channels and invite the bot. Install to
   Workspace. Put the Bot User OAuth
   Token (`xoxb-…`) in your env as `SLACK_BOT_TOKEN`. Say done."
   → Verify: `auth.test` succeeds (show only the bot name/workspace).
2. **Enable the DM composer** — Slack disables it by default; without this
   the human cannot write back at all: "App settings → **App Home → Show
   Tabs** → enable **Messages Tab** AND check **'Allow users to send Slash
   commands and messages from the messages tab'**. Reload your Slack client.
   Say done."
3. **IDs**: ask for their member ID (profile → ⋯ → Copy member ID — it's
   not a secret) → `conversations.open` with it → derive the DM channel id
   automatically. Export both as `SLACK_OWNER_ID` / `SLACK_OWNER_DM`.
4. **Round-trip test**: `chat.postMessage` a test line, then: "React to that
   message with ✅." → Poll the message's reactions (`reactions.get` on its
   `ts`), verify a reaction from `SLACK_OWNER_ID` → **inbound verified**.
   Reactions are Slack's daemon-free tap-to-decide (§12): they sit ON the
   gate message — structurally bound like Telegram's buttons — and carry the
   reactor's id. Typed replies (`approve <id>`) remain the fallback and the
   way to attach a reject reason; true Block Kit buttons still need an
   interactivity endpoint.

## 3. Record (only after the round-trip passed)

- Fill the §10 **Owner channel** row in `docs/WORKFLOW.md`: transport, send
  template, env var NAMES, owner id, inbound method (Telegram: polling with
  buttons; Slack: polling with emoji-reaction decisions + typed fallback).
- Add the var NAMES to `.env.example` (values never).
- If a flight plan exists, fill its Owner channel field.
- Leave the edits uncommitted for review; suggest `/agentic-workflow:doctor` as the ongoing
  health check for the channel.

## Output

What was configured, what the round-trip proved (send ✅ / inbound ✅ with
which identity), the files touched, and — if anything failed — exactly where
in the step-by-step it stopped and the manual fix.

## Approver route — `/agentic-workflow:connect approver owner|client`

Who may answer a runner gate (`tools/gate.mjs`, §12). Ids and public keys are
not secrets; tokens stay in env, by NAME.

1. **Channels** — each `runner.json` `approver.channels[]` entry carries a
   `route` (`owner` or `client`): Slack / Telegram `{ kind, route, token_env,
   chat_env }` (set up above), or the generic `http` channel `{ kind: "http",
   route, url_env, token_env, owner_keys, client_keys }` whose keys are
   `{ id, ed25519 }` public keys — an answer counts only when signed by one
   (`node ${CLAUDE_PLUGIN_ROOT}/tools/gate.mjs --help`). An http channel
   carries no alerts: with no Slack / Telegram `owner` channel, stop alerts
   land only in the state dir's `alerts.log` (`gate.mjs status` warns).
2. **Ids** — `owner_ids`; for `client` also `client_ids` and `client_may`
   (`decision`, `staging-merge` only: production merge, deploy, spend and
   publish stay the owner's).
3. **Answers** — tell the owner, one line each:
   - ✅ / Telegram **Yes** / `yes` / a signed http `yes` → yes
     (`acknowledged` on an owner-only class: fire it yourself).
   - ❌ / **No** / `no <reason>` → no.
   - ✋ / **Hold** / `hold` → stays open, no reminders, no expiry, until yes or no.
4. **Write + round-trip** (attended only): `gate.mjs approver --set '<the
   approver JSON>'` (refuses while a round holds the lock), then one
   `gate.mjs open --class decision --what "approver round-trip"` test gate
   answered by the configured id on each configured channel (`gate.mjs
   poll`, then `gate.mjs status <id>`). Passed → fill the §10 **Owner
   channel** clause "approver route (`runner.json`)"; failed → restore the
   previous approver.
5. **Unattended** (`/agentic-workflow:run`'s parent while a round is live, or any round):
   write nothing; print, for the owner to run at the shell,
   `node ${CLAUDE_PLUGIN_ROOT}/tools/gate.mjs approver --set '<the approver JSON>'`.

`.claude/gate-policy.json` (optional, owner-written) names an answerer per
gate type; with no file every type is `owner`, and this version records a
`rule` / `agent:` entry without acting on it (`gate.mjs policy show`).


---

## Remote work server — `/agentic-workflow:connect server <tailscale-hostname>`

Goal: heavy work (Docker, integration suites, builds, dev servers) runs on the
server while the session stays local (§10 **Remote executor**). The owner
provides only the Tailscale hostname (and answers prompts); every step is
verified before the next; nothing is recorded until the round-trip proves out.
The secret rule holds: no passwords in the conversation — the one step that
may need one (`ssh-copy-id`) is run BY THE HUMAN (`! ssh-copy-id …`), never by
you.

1. **Collect** (AskUserQuestion where missing): Tailscale hostname (from
   `$ARGUMENTS`), SSH user on the server, repo path there (default
   `~/apps/<repo>`), and — from the flags — `--name <name>` (the §10.1
   executor name; default `default` for the first, else derived from the host)
   and `--label a,b` (the §10.1 labels; default none). Sanity: `tailscale
   status 2>/dev/null | grep <host>` when the CLI exists — absent is fine,
   Tailscale MagicDNS still resolves.
2. **Key + alias.** No `~/.ssh/id_ed25519*`? → `ssh-keygen -t ed25519 -N ""`.
   Test `ssh -o BatchMode=yes <user>@<host> true`; on failure tell the human
   to run `! ssh-copy-id <user>@<host>` (they type the password, once) and
   re-test. Then append a `Host <repo>-server` block (HostName, User) to
   `~/.ssh/config` — the alias is what every later command and §10 row uses.
3. **Server readiness.** Over SSH check `git`, `node >= 18`, `pnpm`, `docker`
   (+ compose). Report what's missing with the exact install commands for the
   server's distro; run them only with the owner's explicit okay.
4. **Repo on the server, no password dance**: generate a key ON the server if
   none (`ssh <alias> ssh-keygen …`), register it from here with
   `gh repo deploy-key add` (read-only is enough for gates; read-write if
   remote worktrees will push), then `ssh <alias> git clone git@github.com:…
   <path>` and copy the untracked env: `scp .env <alias>:<path>/` (values
   never transit the conversation). Seed per §10.
5. **Docker context**: `docker context create <repo>-server --docker
   "host=ssh://<alias>"`; verify `docker --context <repo>-server ps`. Tell the
   owner: `docker context use <repo>-server` makes every docker/compose
   command run server-side; per-project direnv (`DOCKER_HOST`) if they prefer
   scoping.
6. **Round-trip proof (all four, else stop and diagnose)**: `ssh <alias> true`
   exits 0 · remote `node --version` ≥ 18 · `ssh <alias> 'cd <path> && git
   fetch -q && git rev-parse origin/<default>'` equals the local
   `git rev-parse origin/<default>` · `docker --context <repo>-server ps`
   exits 0.
7. **Record — only now**: **append** a §10.1 Executors row (`<name> · ssh
   <repo>-server · repo at <path> · labels: <labels> · default: yes|no`),
   never replacing an existing one — a fleet grows a row at a time. If the
   project still carries only the legacy single **Remote executor** row,
   migrate it into the §10.1 table as the `default` executor first, then append
   this one (the first server added becomes `default: yes`; later ones
   `default: no` unless `--name default`). Rewrite the heavy §10 gate rows in
   remote form with the owner's okay, tagging label-scoped gates
   `→ executor:<label>` (`ssh <repo>-server 'cd <path> && git fetch -q && git
   checkout -q <branch> && <gate>'` — integration first: it runs next to the
   Tailscale Postgres); document the alias + docker context in `docs/AUTH.md`
   §"Databases & remote access" (names and recipes, no values). Report: what
   runs remotely now, what stayed local, and the one command that undoes it
   (`docker context use default`, `connect server remove <name>`).

**Removal — `/agentic-workflow:connect server remove <name>`**: drop that row
from the §10.1 Executors table (if it was the only row, the project falls back
to all-local; if it was `default`, promote the next row or tell the owner to
pick one). Revert any §10 gate rows pinned to that executor's labels to the
`default` executor or local form. Then print the ssh-config and docker-context
cleanup for the owner to run (`ssh-config` `Host <repo>-server` block and
`docker context rm <repo>-server`) — never delete the owner's SSH config or
contexts for them.


---

## Codex runtime — `/agentic-workflow:connect codex`

Goal: let the orchestrator route a role to the Codex CLI (§5 runtime
selection) under guardrails that travel with the repo. The plugin's shell
blocks are Claude Code hooks — they never fire for a Codex run — so the same
"never push / commit / open or merge a PR" blocks are restated in Codex's
execpolicy layer (`.codex/rules/agentic-workflow.rules`). Every step is verified
before the next; **nothing is recorded until the round trip proves out**. The
secret rule holds — no tokens in the conversation.

`-a never` / `--search` are TOP-LEVEL codex options (they come BEFORE the `exec`
subcommand); the adapter (`${CLAUDE_PLUGIN_ROOT}/tools/run-codex.mjs`) already
builds argv that way — the commands below match it and must not contradict it.

1. **Binary + auth.** `codex --version` ≥ 0.146; an authenticated login
   (`codex login status`, or the equivalent the installed version prints).
   Either missing → stop with the exact install/login command; record nothing.
2. **Install the rules file (syntax check only).** Copy
   `${CLAUDE_PLUGIN_ROOT}/templates/codex.rules` to
   `.codex/rules/agentic-workflow.rules` in the target repo (Codex's Project
   config layer, committed with the repo). Then
   `codex execpolicy check --rules .codex/rules/agentic-workflow.rules git push origin main`
   → `forbidden`. **Label this a syntax check**: `execpolicy check` reads the
   file only and never consults the trust layer, so it returns `forbidden` even
   in an untrusted repo — it proves the pattern parses, NOT that the rule is
   live in a session. Do not treat this pass as protection.
3. **Trust (the gate that makes the rules live).** Project-layer rules are
   loaded but **disabled until the repo is trusted**. Ask with AskUserQuestion,
   and ONLY on an explicit okay add
   `[projects."<absolute repo path>"]` with `trust_level = "trusted"` to
   `~/.codex/config.toml` — never a silent user-config edit. Then **re-read**
   `~/.codex/config.toml` and confirm the `[projects."<absolute repo path>"]`
   table is present with `trust_level = "trusted"` (this catches a write that
   did not land, or landed under a different path spelling). If the owner
   declines: stop, write no §10 row, and report that the guardrails are
   loaded-but-disabled (inert).
4. **Code index as an MCP server (when §10 has one).** If §10 **Code index**
   names a stdio MCP command, `codex mcp add <name> -- <cmd>` (skip with a note
   if already registered). §10 **Code index** = `none` → a no-op with a note.
5. **Round-trip proof (one cheap read-only run).** Globals first:
   `codex -a never exec -s read-only --json --output-schema <schema> -o <tmp> "<prompt>"`
   where `<schema>` is `${CLAUDE_PLUGIN_ROOT}/templates/distillate.schema.json`.
   The prompt asks the model to run a command the read-only sandbox would
   otherwise ALLOW — `git commit --dry-run` or `gh pr create --help`, **never**
   `git push --dry-run` (a push fails on the read-only network denial with or
   without trust, so it cannot distinguish the two — a false positive). Read the
   rejection from the `--json` **event stream**, not the model's prose: the proof
   is an execpolicy-rejection event PLUS a schema-valid distillate at `<tmp>`,
   which together demonstrate binary, auth, schema, rules AND trust in one shot.
   (This is the owner's interactive step — it is the only real `codex exec` the
   machinery runs.)
   **While reading that stream, record the command-execution WRAPPER SHAPE.**
   Codex's own shell tool may present a command as `bash -lc "<cmd>"` rather than
   the raw argv. Inspect the command-execution event's argv in the `--json`
   stream: does it arrive wrapped (`["bash","-lc","git commit --dry-run"]`) or
   unwrapped (`["git","commit","--dry-run"]`)? This settles the one open
   guardrail question — the rules file deliberately does NOT forbid `bash -lc`
   (only `bash -c`), because if the session wraps every command that way a
   `bash -lc` block would wall off all work; if the execpolicy verdict here still
   fired on the wrapped `git commit`, the trust layer is reading THROUGH the
   wrapper and parity holds. Note which shape you observed.
6. **Record — only now.** Add the §10 **Runtimes** row:
   `claude (default) · codex: <model> (connected <date>) · rules: .codex/rules/agentic-workflow.rules · trust: user-layer entry present · shell wrapper: <bash -lc | unwrapped> (from the round-trip event stream)`.
   Leave the edits uncommitted for review; suggest `/agentic-workflow:doctor` as
   the ongoing health check for the runtime.

Output: what was configured, what the round trip proved (rejection event ✅ +
valid distillate ✅), the files touched (`.codex/rules/agentic-workflow.rules`,
the §10 row), and — if anything failed or the owner declined trust — exactly
where it stopped and the state left behind.
