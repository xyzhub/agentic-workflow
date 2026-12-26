#!/usr/bin/env node
// runner.mjs — the unattended round runner: every unit of work runs in ONE
// fresh `claude -p` child; the parent session (or a supervisor that runs the
// turn itself) only reads exit codes and one `round:` line. Zero deps; Node >= 18.
//
//   node runner.mjs next [--json] [--auth login|external]
//       Preflight, no model: lock → STOP → login present (skipped under
//       `auth: external`) → per-project credentials (commit signing + a GitHub
//       token) → daily cap → ledger tick/mission/overrun budget (the
//       mission-budget.sh arithmetic) → crash / no-progress / idle backoff →
//       gate poll (tools/gate.mjs poll, whenever no round holds the lock) → unit
//       pick (a recorded gate answer's unit first; an open gate → 20). jq missing
//       or a symlinked state dir → 75 creds-missing (the hooks would pass silently).
//       Prints ONE line: `unit: <prompt>` or `stop: <code> <reason>`; exits that
//       code (0 = unit).
//   node runner.mjs round [--unit "<prompt>"]
//       begin → spawn one `claude -p` child (its own process group) → classify →
//       record. Refuses `auth: external` (exit 1): the runner's own child always
//       uses the container's login. With runner.json `advisor.model` set the
//       child gets `--model <model> --advisor <advisor.model>`; a launch the CLI
//       rejects for its advisor is relaunched ONCE without it (`adv=off(rejected)`).
//   The same round, split for a supervisor that runs the turn itself
//   (shapes: templates/runner-contract.schema.json, contract_version 1):
//   node runner.mjs begin [--json] [--unit "<prompt>"] [--holder <id> --lease <s>] [--pid <n>] [--auth …]
//       Takes the lock (a pid lock — the caller's pid, or --pid — is stale when
//       the pid is dead; a --holder lock needs --lease and is stale when the
//       lease has passed), allots the round number, snapshots the ledger's
//       `Next up:` / `Sessions used:` and the open-gate count into
//       rounds/<n>.begin.json, and prints {contract_version, round, unit,
//       prompt, append_system_prompt, model, advisor, env, events_path,
//       state_digest}: run the turn as `claude -p [--model <model>] [--advisor
//       <advisor>] --append-system-prompt <append_system_prompt> <prompt>` (the
//       prompt is the slash command alone). `env` = the variables the caller
//       adds to the child env (a null value: delete it; it also deletes
//       CLAUDECODE, CLAUDE_CODE_ENTRYPOINT, AGENTIC_WORKFLOW_CHILD and both
//       Anthropic key variables). Keep `state_digest` in memory: it is never
//       written to disk (`<sha256>.<length>.<sha256>`: the protected set, then the
//       answer store's begin-time length + hash — one opaque string).
//   node runner.mjs classify --round <n> --events <file> [--exit <code>] [--stderr <file>] [--advisor-off rejected] [--json]
//       Pure — no lock, no spawn: maps a finished turn to the exit contract.
//       Prints {contract_version, round, code, outcome, reason, tokens, session_id,
//       advisor_off}. tokens = the larger of the usage sum and the modelUsage sum
//       (the advisor's tokens are only in modelUsage). advisor_off `rejected` →
//       relaunch the turn once without the advisor (no --advisor, env
//       CLAUDE_CODE_DISABLE_ADVISOR_TOOL=1), then classify the relaunch with
//       `--advisor-off rejected` so record writes adv=off(rejected).
//   node runner.mjs record --round <n> --from <classify.json> --digest <state_digest> [--json]
//       The one update under the lock: re-hashes the protected set FIRST (a
//       mismatch → no progress written, STOP, exit 30 state-tampered; on this
//       split path the UTC day is also forfeited), then the `round:` line,
//       daily.json, backoff.json; releases the lock; exits the round's code.
//       A missing lock or one that is not this round's is state-tampered too,
//       so a repeated record (the lock already released) ends 30 + STOP. Every
//       state-tampered stop also writes <state>/TAMPERED (sticky: next / begin
//       stop 30 and stop / pause leave STOP alone until resume --confirm-approvers).
//   node runner.mjs wait [--max <s>]      block, zero model turns, until the next
//                                         round is due (0) or STOP appears (40)
//   node runner.mjs stop [--reason <r>]   write STOP (reason + UTC)
//   node runner.mjs pause                 write STOP with reason `human`
//   node runner.mjs resume [--confirm-approvers]
//                                         remove STOP + reset the backoff (a human
//                                         act at the shell; refuses while a round
//                                         holds the lock). After state-tampered it is
//                                         a dry run (who may answer + the answer-store
//                                         lines the reconcile would void; exit 1);
//                                         --confirm-approvers runs the reconcile,
//                                         removes TAMPERED and STOP, exits 0
//   node runner.mjs status [--json]       lock holder, last 5 `round:` lines,
//                                         today's tokens vs cap, pending gates, stop
//
// Exit codes: 0 progressed (or: unit picked) · 10 idle / not due · 20 waiting
// on a gate · 21 handoff gate ended the child without a handoff · 22 no
// progress (incl. `no-record`: a round that wrote neither ledger nor handoff)
// · 30 budget / daily-cap / overrun / crash-loop / no-progress /
// state-tampered stop · 40 STOP file / busy lock · 75 login failed, expired or
// absent, or credentials missing · 1 crashed or usage error.
//
// State: $(git rev-parse --git-common-dir)/agentic-workflow/runner/ (0700,
// never tracked): lock, STOP, rounds.log, rounds/<n>.begin.json,
// rounds/<n>.events.jsonl + .stderr.log (0600, raw — never printed),
// daily.json { "<UTC date>": tokens }, backoff.json { codes, at }, alerts.log,
// answers.jsonl / outbox.jsonl / telegram.offset (tools/gate.mjs), TAMPERED.
// Config: <project>/.claude/runner.json (templates/runner-config.json).
// Integrity (AC-42): PROTECTED is hashed at begin and re-hashed before record;
// owner-side writes to it (resume here, gate.mjs poll / expire --force /
// approver --set) refuse while roundHeld(cwd). begin and record refuse when
// AGENTIC_WORKFLOW_UNATTENDED=1 is in their own environment.
// Everything printed or logged passes through tools/redact.mjs.

import { spawn, spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import {
  appendFileSync, chmodSync, closeSync, existsSync, linkSync, mkdirSync, openSync, readFileSync, readdirSync,
  lstatSync, realpathSync, renameSync, rmSync, statSync, writeFileSync, accessSync, constants as FS,
} from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { redact } from './redact.mjs';
import { FORBIDDEN, parseStream, advisorOffOf, ADVISOR_CAP_DEFAULT } from './run-claude.mjs';
import { poll as gatePoll, gateView, gateRows, markActed, reconcile, UNIT_RE, policyLines, keyLines } from './gate.mjs';

const SELF = fileURLToPath(import.meta.url);
export const PLUGIN_ROOT = path.resolve(path.dirname(SELF), '..');
export const CONFIG_TEMPLATE = path.join(PLUGIN_ROOT, 'templates/runner-config.json');
const GATE_TOOL = path.join(PLUGIN_ROOT, 'tools/gate.mjs');
export const CONTRACT_VERSION = 1;
export const OUTCOMES = ['done', 'budget-stop', 'overrun-stop', 'gate-pending', 'handoff-failed', 'auth-expired',
  'repo-conflict', 'channel-down', 'crashed', 'killed', 'idle', 'no-progress', 'daily-cap', 'creds-missing', 'state-tampered'];
export const AUTH_RE = /401|Login expired|not logged in|please run \/login|invalid api key|authentication/i;
const MODES = new Set(['auto', 'acceptEdits', 'default', 'plan', 'dontAsk']);
const MODEL_RE = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
// The protected set (AC-42): who may answer (runner.json, gate-policy.json), the answers,
// the counters, and the offsets only the owner-side poll moves (telegram.offset, alerts.sent).
export const PROTECTED = [
  { root: 'project', rel: '.claude/runner.json' },
  { root: 'project', rel: '.claude/gate-policy.json' },
  { root: 'state', rel: 'daily.json' },
  { root: 'state', rel: 'backoff.json' },
  { root: 'state', rel: 'rounds.log' },
  { root: 'state', rel: 'answers.jsonl' },
  { root: 'state', rel: 'telegram.offset' },
  { root: 'state', rel: 'alerts.sent' },
  { root: 'state', rel: 'TAMPERED' },
];

class UsageError extends Error {}
const bin = () => process.env.CLAUDE_BIN || 'claude';
const utcDate = (ms) => new Date(ms).toISOString().slice(0, 10);
const utcMin = (ms) => `${new Date(ms).toISOString().slice(0, 16)}Z`;
const utcSec = (ms) => `${new Date(ms).toISOString().slice(0, 19)}Z`;
const say = (line, env = process.env) => console.log(redact(line, env));

export function parseArgs(argv) {
  const o = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--json') o.json = true;
    else if (a === '--confirm-approvers') o.confirmApprovers = true;
    else if (a.startsWith('--')) {
      const k = a.slice(2).replace(/-([a-z])/g, (_, c) => c.toUpperCase());
      if (i + 1 >= argv.length || argv[i + 1].startsWith('--')) throw new UsageError(`${a} needs a value`);
      o[k] = argv[++i];
    } else o._.push(a);
  }
  return o;
}

// ── files ──────────────────────────────────────────────────────────────────
function readJson(p, fallback) {
  try { return JSON.parse(readFileSync(p, 'utf8')); } catch (e) {
    if (e.code === 'ENOENT') return fallback;
    throw new UsageError(`unreadable ${path.basename(p)}: ${e.message}`);
  }
}
function write0600(p, text) { writeFileSync(p, text, { mode: 0o600 }); chmodSync(p, 0o600); }
function append0600(p, text) { appendFileSync(p, text, { mode: 0o600 }); chmodSync(p, 0o600); }
const git = (cwd, args) => spawnSync('git', args, { cwd, encoding: 'utf8' });

export function stateDir(cwd) {
  const r = git(cwd, ['rev-parse', '--git-common-dir']);
  let base;
  if (r.status === 0 && r.stdout.trim()) base = path.join(path.resolve(cwd, r.stdout.trim()), 'agentic-workflow', 'runner');
  else {
    const xdg = process.env.XDG_STATE_HOME || path.join(homedir(), '.local/state');
    base = path.join(xdg, 'agentic-workflow', path.basename(path.resolve(cwd)) || 'root', 'runner');
  }
  mkdirSync(path.join(base, 'rounds'), { recursive: true, mode: 0o700 });
  chmodSync(base, 0o700);
  chmodSync(path.join(base, 'rounds'), 0o700);
  return base;
}

export function handoffPath(cwd) {
  const r = git(cwd, ['rev-parse', '--git-path', 'agentic-workflow/session-handoff.md']);
  if (r.status === 0 && r.stdout.trim()) return path.resolve(cwd, r.stdout.trim());
  const xdg = process.env.XDG_STATE_HOME || path.join(homedir(), '.local/state');
  return path.join(xdg, 'agentic-workflow', path.basename(path.resolve(cwd)) || 'root', 'session-handoff.md');
}

// The handoff gate's per-session files (hooks/lib/handoff-lib.sh): markers in
// <handoff dir>/state, snapshots in <handoff dir>/snapshots, keyed by the
// session id sanitised like hl_sid. Keyed by THIS child's session id only —
// never a glob: while a round holds the lock every session of the repo is
// unattended and may write its own marker.
export const hlSid = (sid) => String(sid || '').replace(/[^A-Za-z0-9._-]/g, '_');
export function gateStopPath(cwd, sid) { return sid ? path.join(path.dirname(handoffPath(cwd)), 'state', `${hlSid(sid)}.gate-stop`) : null; }
export function snapshotPath(cwd, sid) { return path.join(path.dirname(handoffPath(cwd)), 'snapshots', `${sid ? hlSid(sid) : 'unknown'}.md`); }
// A marker counts only when written during this round (mtime at second precision).
export function gateStopped(cwd, sid, sinceMs) {
  const p = gateStopPath(cwd, sid);
  if (!p) return false;
  try { const st = statSync(p); return st.isFile() && st.mtimeMs >= Math.floor(sinceMs / 1000) * 1000; } catch { return false; }
}

export function readConfig(cwd) {
  const t = JSON.parse(readFileSync(CONFIG_TEMPLATE, 'utf8'));
  const own = readJson(path.join(cwd, '.claude/runner.json'), {});
  if (typeof own !== 'object' || own === null || Array.isArray(own)) throw new UsageError('.claude/runner.json must be a JSON object');
  const top = git(cwd, ['rev-parse', '--show-toplevel']);
  const cfg = {
    ...t, ...own,
    budgets: { ...t.budgets, ...(own.budgets || {}) },
    idle: { ...t.idle, ...(own.idle || {}) },
    approver: { ...t.approver, ...(own.approver || {}) },
    advisor: { ...t.advisor, ...(own.advisor || {}) },
  };
  delete cfg.$comment;
  if (!own.project) cfg.project = path.basename(top.status === 0 ? top.stdout.trim() : path.resolve(cwd));
  if (!['login', 'external'].includes(cfg.auth)) throw new UsageError(`runner.json auth must be login or external, got ${cfg.auth}`);
  if (cfg.permission_mode && !MODES.has(cfg.permission_mode)) throw new UsageError(`runner.json permission_mode ${cfg.permission_mode} is not allowed`);
  // The advisor (AC-33): off by default; on, it needs the explicit main model
  // its pairing is checked against (owner 2026-11-12).
  if (own.advisor != null && (typeof own.advisor !== 'object' || Array.isArray(own.advisor))) throw new UsageError('runner.json advisor must be an object { model, max_context_tokens }');
  const am = cfg.advisor.model;
  if (am != null && (typeof am !== 'string' || !MODEL_RE.test(am))) throw new UsageError('runner.json advisor.model must be a model id or null');
  if (cfg.model != null && (typeof cfg.model !== 'string' || !MODEL_RE.test(cfg.model))) throw new UsageError('runner.json model must be a model id');
  if (am && !cfg.model) throw new UsageError('runner.json advisor.model needs runner.json model (the main model the advisor pairing is checked against)');
  const mc = cfg.advisor.max_context_tokens;
  if (!Number.isInteger(mc) || mc <= 0) cfg.advisor.max_context_tokens = ADVISOR_CAP_DEFAULT;
  return cfg;
}

const pluginVersion = () => { try { return JSON.parse(readFileSync(path.join(PLUGIN_ROOT, '.claude-plugin/plugin.json'), 'utf8')).version; } catch { return '?'; } };

// ── ledger (ports of hooks/lib/active-ledger.sh and mission-budget.sh) ─────
const SP = '[ \\t\\r\\f\\v]*'; // grep's [[:space:]] inside one line
function closedUpstream(cwd, rel) {
  if (git(cwd, ['rev-parse', '--git-dir']).status !== 0) return false;
  const h = git(cwd, ['symbolic-ref', '--short', 'refs/remotes/origin/HEAD']);
  const def = h.status === 0 ? h.stdout.trim().replace(/^origin\//, '') : '';
  let stg = '';
  try {
    const row = readFileSync(path.join(cwd, 'docs/WORKFLOW.md'), 'utf8').split('\n').find((l) => /^\| \*\*Staging\*\* \|/.test(l));
    const m = row && row.match(/^\| \*\*Staging\*\* \|[ \t]*`?([A-Za-z0-9._/-]+)/);
    stg = m ? m[1] : '';
  } catch { /* no profile */ }
  if (stg === 'none') stg = '';
  for (const b of [def || 'main', stg].filter(Boolean)) {
    if (git(cwd, ['check-ref-format', '--branch', b]).status !== 0) continue;
    for (const r of [`origin/${b}`, b]) {
      const s = git(cwd, ['show', `${r}:./${rel}`]);
      if (s.status === 0 && new RegExp(`^Closed:${SP}[0-9]{4}-[0-9]{2}-[0-9]{2}`, 'm').test(s.stdout)) return true;
    }
  }
  return false;
}

export function activeLedger(cwd) {
  const dir = path.join(cwd, '.plans');
  if (!existsSync(dir)) return null;
  const files = readdirSync(dir).filter((f) => f.endsWith('.state.md')).sort()
    .map((f) => ({ rel: `.plans/${f}`, m: statSync(path.join(dir, f)).mtimeMs }))
    .sort((a, b) => b.m - a.m);
  for (const { rel } of files) {
    const t = readFileSync(path.join(cwd, rel), 'utf8');
    const sl = t.split('\n').find((l) => l.startsWith('Status:'));
    const status = sl ? sl.replace(new RegExp(`^Status:${SP}\\**`), '').toLowerCase() : '';
    if (status.startsWith('planned')) continue;
    if (new RegExp(`^Sessions used:${SP}0+([^0-9]|$)`, 'm').test(t)) continue;
    if (new RegExp(`^Closed:${SP}[0-9]{4}-[0-9]{2}-[0-9]{2}`, 'm').test(t)) return null;
    if (closedUpstream(cwd, rel)) return null;
    if (!(status === '' || status === 'active' || /^active[^a-z]/.test(status))) return null;
    const next = t.split('\n').find((l) => l.startsWith('Next up:')) || '';
    if (/mission (is )?(closed|complete)/i.test(next)) return null;
    const open = t.split('\n').filter((l) => /^- \[( |~)\]/.test(l))
      .some((l) => !/^- \[~\].*(OBLIGATIONS\.md|→[ \t\r\f\v]*OB-[0-9])/.test(l));
    return open ? rel : null;
  }
  return null;
}

export function ledgerProbe(cwd, rel) {
  if (!rel) return null;
  let t;
  try { t = readFileSync(path.join(cwd, rel), 'utf8'); } catch { return null; }
  const next = t.split('\n').find((l) => l.startsWith('Next up:')) || '';
  const s = t.match(new RegExp(`^Sessions used:${SP}([0-9]+)`, 'm'));
  return { path: rel, name: path.basename(rel, '.state.md'), next_up: next, sessions: s ? s[1] : null };
}

// The five fields with mission-budget.sh's regexes (first matching line wins).
export function ledgerBudget(text) {
  const field = (key) => { const m = String(text).match(new RegExp(`^${key}:${SP}([0-9]+)`, 'm')); return m ? m[1] : ''; };
  const est = field('Estimate'); const used = field('Sessions used');
  const tb = field('Tick budget'); const tt = field('Tick tokens'); const mb = field('Mission budget');
  return {
    estimate: est === '' ? null : Number(est),
    sessions_used: used === '' ? 0 : Number(used),
    tick_budget: tb === '' || tb === '0' ? null : Number(tb), // the hook unsets only a literal 0
    tick_tokens: tt === '' ? 0 : Number(tt),
    mission_budget: mb === '' ? null : Number(mb),
  };
}

export function budgetVerdict(f) {
  const overrun = f.estimate != null && 2 * f.sessions_used >= 3 * f.estimate;
  const tick = f.tick_budget != null && f.tick_tokens >= f.tick_budget;
  const mission = f.tick_budget != null && f.mission_budget != null && f.estimate != null
    && f.mission_budget >= f.tick_budget * Math.floor((f.estimate + 1) / 2);
  const stop = overrun ? 'overrun-stop' : (tick || mission) ? 'budget-stop' : null;
  return { overrun, tick, mission, stop };
}

// Gates (tools/gate.mjs): `20` and the unit pick read ONLY the answer store
// (a row the store has not seen yet blocks — fail closed); classify's ledger
// probe counts pending-gates.md rows (a new row = the round opened a gate).
// The gate's own unit runs only on a `yes` (ckpt-s4 H2): a `no` or an
// `acknowledged` (owner-fired class) continues the mission instead — or runs
// nothing with no ledger (`settle`, then preflight marks it acted). The unit
// is re-checked against UNIT_RE here: the store's text reaches the round
// prompt (ckpt-s4 M5). A held gate is not answered: it blocks (20).
export function gateState(cwd, sd, ledger) {
  const v = gateView(cwd, sd);
  const a = v.answered[0] || null;
  const own = a && a.answered.answer === 'yes' && typeof a.unit === 'string' && UNIT_RE.test(a.unit) ? a.unit : null;
  const unit = a ? (own || (ledger ? `/agentic-workflow:mission ${ledger.name} continue` : null)) : null;
  return { pending_gates: v.blocking.length, gate_answer: a && unit ? { id: a.id, unit } : null, settle: a && !unit ? a.id : null };
}

// ── counters ───────────────────────────────────────────────────────────────
export function dailyTotal(state, now = Date.now()) { return Number((state.daily || {})[utcDate(now)] || 0); }

// backoff.json `codes` = the recorded round codes, newest last.
export function backoffFor(history, cfg = { idle: { backoff_min: [5, 15, 60] } }) {
  const codes = Array.isArray(history) ? history : [];
  const last = codes[codes.length - 1];
  const run = (pred) => { let n = 0; for (let i = codes.length - 1; i >= 0 && pred(codes[i]); i--) n++; return n; };
  if (last === undefined || last === 0) return { delay_s: 0, stop: null };
  // J3 ladder: 1 → nothing, 2 in a row → a warn alert (record), 3 → stop.
  if (last === 21) return run((c) => c === 21) >= 3 ? { delay_s: 0, stop: 'handoff-failed' } : { delay_s: 0, stop: null };
  if (last === 1) {
    const n = run((c) => c === 1);
    return n >= 3 ? { delay_s: 0, stop: 'crash-loop' } : { delay_s: [30, 120, 480, 900][n - 1], stop: null };
  }
  if (last === 22 && run((c) => c === 22) >= 2) return { delay_s: 0, stop: 'no-progress' };
  if (last === 10 || last === 20 || last === 22) {
    const ladder = cfg.idle.backoff_min; const n = run((c) => c === 10 || c === 20 || c === 22);
    return { delay_s: ladder[Math.min(n, ladder.length) - 1] * 60, stop: null };
  }
  if (last === 75) return { delay_s: 900, stop: null };
  return { delay_s: 0, stop: null };
}

function roundsLog(sd) { try { return readFileSync(path.join(sd, 'rounds.log'), 'utf8').split('\n').filter((l) => l.startsWith('round: ')); } catch { return []; } }
function operateToday(sd, now) {
  const today = roundsLog(sd).filter((l) => l.split(' ')[3]?.startsWith(utcDate(now)) && / unit=operate /.test(l));
  const last = today[today.length - 1];
  return { count: today.length, last_empty: !!last && / (idle|no-progress) /.test(last) };
}

// ── lock ───────────────────────────────────────────────────────────────────
// `<pid> <start UTC> <round> <holder|-> <lease_until_ms|->`
export function readLock(sd) {
  let t;
  try { t = readFileSync(path.join(sd, 'lock'), 'utf8').trim(); } catch { return null; }
  const [pid, start, round, holder, lease] = t.split(/\s+/);
  return { pid: Number(pid), start: start || '', round: Number(round) || 0, holder: holder && holder !== '-' ? holder : null, lease_until: lease && lease !== '-' ? Number(lease) : null, raw: t };
}
const pidAlive = (pid) => { if (!(pid > 0)) return false; try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
export function lockStale(l, now = Date.now()) { return l.holder ? !(l.lease_until > now) : !pidAlive(l.pid); }
// The one lock check every owner-side writer of the protected set calls.
export function roundHeld(cwd, now = Date.now()) {
  const l = readLock(stateDir(cwd));
  return l && !lockStale(l, now) ? l : null;
}
// An owner-side write to a protected file: refused while a round holds the lock.
export function ownerWrite(cwd, file, content) {
  const l = roundHeld(cwd);
  if (l) return { ok: false, reason: `busy: round #${l.round} holds the lock — retry after it records` };
  writeFileSync(file, content);
  return { ok: true, reason: null };
}

function releaseLock(sd, round) {
  const l = readLock(sd);
  if (l && l.round === round) rmSync(path.join(sd, 'lock'), { force: true });
}

// ── integrity ──────────────────────────────────────────────────────────────
function protectedFiles(cwd, sd) {
  return PROTECTED.map((p) => ({ name: p.rel, file: path.join(p.root === 'project' ? cwd : sd, p.rel) }));
}
// The round's own records join the set: rounds/<n>.begin.json (classify and
// record trust its snapshot) and the lock (record trusts its round number).
const roundFiles = (sd, n) => (n ? [{ name: `rounds/${n}.begin.json`, file: path.join(sd, 'rounds', `${n}.begin.json`) }, { name: 'lock', file: path.join(sd, 'lock') }] : []);
export function snapshotProtected(cwd, sd, round = null) {
  const h = createHash('sha256');
  const held = [...protectedFiles(cwd, sd), ...roundFiles(sd, round)].map(({ name, file }) => {
    let buf = null;
    try { buf = readFileSync(file); } catch (e) { if (e.code !== 'ENOENT') throw e; }
    h.update(`${name}\0`);
    if (buf) { h.update(`F${buf.length}\0`); h.update(buf); } else h.update('ABSENT\0');
    return { name, file, buf };
  });
  return { digest: h.digest('hex'), held };
}
const hintsOf = (held) => held.map(({ name, file, buf }) => {
  let m = null; try { m = statSync(file).mtimeMs; } catch { /* absent */ }
  return { name, size: buf ? buf.length : -1, mtime_ms: m };
});

// ── stop / alerts ──────────────────────────────────────────────────────────
export function readStop(sd) {
  try {
    const t = readFileSync(path.join(sd, 'STOP'), 'utf8').trim();
    const i = t.lastIndexOf(' ');
    return { reason: i > 0 ? t.slice(0, i) : t, at: i > 0 ? t.slice(i + 1) : '' };
  } catch { return null; }
}
function writeStop(sd, reason, now = Date.now()) { write0600(path.join(sd, 'STOP'), `${String(reason).replace(/\s+/g, '-')} ${utcSec(now)}\n`); }
// A fragment a round left at the end of alerts.log must not swallow this alert's `alert: ` prefix (N1).
function alert(sd, body, now = Date.now()) {
  const p = path.join(sd, 'alerts.log');
  let lead = '';
  try { const b = readFileSync(p); lead = b.length && b[b.length - 1] !== 0x0a ? '\n' : ''; } catch { /* none yet */ }
  append0600(p, `${lead}${redact(`alert: ${utcSec(now)} ${body}`).replace(/[\r\n]+/g, ' ')}\n`);
}
function alertedToday(sd, word, now) {
  try { return readFileSync(path.join(sd, 'alerts.log'), 'utf8').split('\n').some((l) => l.startsWith(`alert: ${utcDate(now)}`) && l.includes(word)); } catch { return false; }
}

function alertAuth(sd, cfg, now) {
  if (alertedToday(sd, 'auth-expired', now)) return;
  alert(sd, `🛑 ${cfg.project} cannot run: its Claude login expired (auth-expired). On the container run \`claude /login\`. No work is lost. Runner retries every 15 min and starts by itself once it works.`, now);
}

// ── credentials / login ────────────────────────────────────────────────────
function onPath(name, env = process.env) {
  for (const d of String(env.PATH || '').split(path.delimiter).filter(Boolean)) {
    try { accessSync(path.join(d, name), FS.X_OK); return true; } catch { /* next */ }
  }
  return false;
}
export function credsMissing(cwd, env = process.env) {
  const missing = [];
  const get = (k) => { const r = spawnSync('git', ['config', '--get', k], { cwd, encoding: 'utf8', env }); return r.status === 0 ? r.stdout.trim() : ''; };
  if (get('commit.gpgsign') !== 'true') missing.push('commit.gpgsign');
  if (!get('user.signingkey')) missing.push('user.signingkey');
  if (onPath('git-identity', env)) {
    // The token goes nowhere: stdio ignored, only the exit status is read.
    const r = spawnSync('git', ['identity', 'token'], { cwd, env, stdio: 'ignore', timeout: 20000 });
    if (r.status !== 0) missing.push('git identity token');
  } else if (!env.GH_TOKEN) missing.push('GH_TOKEN');
  return missing;
}
function loginPresent(cwd, cfg) {
  const r = spawnSync(bin(), ['auth', 'status'], { cwd, env: childEnv(process.env, cfg), stdio: 'ignore', timeout: 30000 });
  return r.status === 0;
}

// ── the child ──────────────────────────────────────────────────────────────
// CLAUDE_CODE_DISABLE_ADVISOR_TOOL: '1' when the round has no advisor (a user
// advisorModel cannot attach one, probe (v-a)); null = DELETE it from the child
// env when it has one (the variable makes --advisor inert, probe (v-c)).
export function childEnvAdditions(cfg, advisor = (cfg.advisor && cfg.advisor.model) || null) {
  return { AGENTIC_WORKFLOW_UNATTENDED: '1', CLAUDE_CODE_AUTO_COMPACT_WINDOW: String(cfg.compact_window), CLAUDE_CODE_DISABLE_ADVISOR_TOOL: advisor ? null : '1' };
}
// A copy of the parent env, never a mutation of process.env.
export function childEnv(parent, cfg, advisor = (cfg.advisor && cfg.advisor.model) || null) {
  const env = { ...parent };
  delete env.CLAUDECODE;
  delete env.CLAUDE_CODE_ENTRYPOINT;
  delete env.ANTHROPIC_API_KEY;
  delete env.ANTHROPIC_AUTH_TOKEN;
  delete env.AGENTIC_WORKFLOW_CHILD;
  for (const [k, v] of Object.entries(childEnvAdditions(cfg, advisor))) { if (v === null) delete env[k]; else env[k] = v; }
  if ('AGENTIC_WORKFLOW_CHILD' in env) throw new Error('child env carries AGENTIC_WORKFLOW_CHILD');
  return env;
}
export function childArgv(prompt, cfg, note = null, advisor = null) {
  const a = ['-p', '--output-format', 'stream-json', '--verbose', '--permission-mode', cfg.permission_mode || 'acceptEdits',
    '--permission-prompts', 'none', '--max-turns', String(cfg.max_turns || 150)];
  if (advisor && !cfg.model) throw new Error('refusing child argv: --advisor without an explicit --model');
  if (cfg.model) a.push('--model', cfg.model);
  if (advisor) a.push('--advisor', advisor);
  if (cfg.budgets && cfg.budgets.round_usd != null) a.push('--max-budget-usd', String(cfg.budgets.round_usd));
  if (note) a.push('--append-system-prompt', note);
  a.push(prompt);
  const bad = a.slice(0, -1).filter((x, i, arr) => arr[i - 1] !== '--append-system-prompt').filter((x) => FORBIDDEN.includes(x) || x === '--restricted' || x === '--tools');
  if (bad.length) throw new Error(`refusing child argv: ${bad.join(' ')}`);
  return a;
}

export const SOURCES_RULE = (handoff) => `Rebuild your context ONLY from \`docs/product/\`, the \`.plans/\` ledgers and \`.plans/OBLIGATIONS.md\`, and the handoff at \`${handoff}\` — never a transcript, a compaction summary or a memory folder. Before you end, write what the next round needs into those files. Docs vs code: a mismatch is never resolved silently — report it as a \`## Deviations\` line; intent (a locked decision, an AC, a rule) → the doc wins, fix the code or open a decision gate before the decision changes; a description of current behaviour (a path, a threshold, how a hook/tool works) → the code wins, update the doc.`;
export const GH_RULE = 'Run `gh` as `GH_TOKEN="$(git identity token)" gh …` when the `git identity` tool exists, else with the `GH_TOKEN` already in the environment.';

// How a round asks the owner: a gate (tools/gate.mjs open), answered only by
// the owner's channel reply. ask.mjs's answer page is ccp run's surface
// (headless.mjs) and never the runner's (owner 2026-12-12: ccp stays off it).
export const GATE_NOTE = `AskUserQuestion is unavailable (headless claude -p, unattended). To ask the owner a decision, run: node "${GATE_TOOL}" open --class decision --what "<one line>" [--does "<what it does>"] [--yes "<what you do on yes>"] [--no "<what you do on no>"] [--unit "/agentic-workflow:<command> <args>"] — record the printed gate id in the ledger and END the round; the runner waits for the owner's reply on the channel and the next round acts on it. Classes merge, deploy, spend, publish, kill and scope are owner-fired: their yes is an acknowledgement only — never do the action yourself. Never answer, poll or edit a gate yourself, and never guess an owner decision.`;

// The child's turn is the slash command ALONE (it expands only when it opens
// the prompt — probe 2026-11-13: after a preamble the model had to reach it
// through the Skill tool); the rules travel as --append-system-prompt, the
// headless.mjs claudeArgs shape.
export function roundNote(cfg, { handoff = handoffPath(process.cwd()) } = {}) {
  return [SOURCES_RULE(handoff), GH_RULE, GATE_NOTE].join('\n\n');
}
export function roundPrompt(unit) {
  return String(unit);
}

const unitTag = (unit) => {
  const m = String(unit || '').match(/^\/agentic-workflow:(\S+)(?:\s+(\S+))?/);
  if (!m) return unit ? 'custom' : 'none';
  return m[1] === 'mission' && m[2] ? `mission:${m[2]}` : m[1];
};
const nextText = (s) => String(s || '').replace(/^Next up:[ \t]*/, '').replace(/[\r\n]+/g, ' ').replace(/"/g, "'").trim().slice(0, 160) || 'unchanged';

// adv= is the LAST field: <model> (requested and launched), off, or
// off(<reason>) when a requested advisor was not used.
export const ADVISOR_OFF_REASONS = ['rejected', 'below-rank'];
// F2: `classify --advisor-off` echoes the supervisor's relaunch only (`rejected`); classify
// derives `below-rank` itself from the turn's output, so the flag never carries it.
export const RELAUNCH_OFF_REASONS = ['rejected'];
export const advField = (advisor, off) => (advisor ? (off ? `off(${off})` : advisor) : 'off');
export function roundLine(f) {
  return `round: ${f.project} #${f.round} ${utcMin(f.start_ms)} ${f.outcome} unit=${unitTag(f.unit)} tokens=${f.tokens}/${f.tick_budget} next="${nextText(f.next)}" ledger=${f.ledger || 'none'} v=${f.version} adv=${f.adv || 'off'}`;
}

// ── preflight + unit pick ──────────────────────────────────────────────────
// STOP reasons the runner writes itself (exit 30); any other reason is a kill/pause (40).
// Daily-cap and the ledger budgets are NOT here: they re-check on every next
// (the UTC rollover clears the cap) instead of writing STOP.
const COUNTER_STOPS = ['crash-loop', 'no-progress', 'state-tampered', 'budget-stop', 'handoff-failed'];
// Pure: first match wins.
export function pickUnit(s) {
  const stop = (code, reason) => ({ code, unit: null, reason });
  if (s.lock) return stop(40, `busy round #${s.lock.round} holds the lock`);
  if (s.stop) {
    const counter = COUNTER_STOPS.some((c) => s.stop.reason === c || s.stop.reason.startsWith(`${c}-`));
    return counter ? stop(30, `${s.stop.reason} since ${s.stop.at}`) : stop(40, `killed ${s.stop.reason} since ${s.stop.at}`);
  }
  if (s.login === false) return stop(75, 'auth-expired claude is not logged in — run `claude /login` on this machine');
  if (s.creds && s.creds.length) return stop(75, `creds-missing ${s.creds.join(', ')}`);
  if (s.daily && s.daily.total >= s.daily.cap) return stop(30, `daily-cap ${s.daily.total}/${s.daily.cap} tokens today (UTC)`);
  if (s.budget && s.budget.stop) return stop(30, s.budget.stop);
  if (s.backoff && s.backoff.stop) return stop(30, s.backoff.stop);
  if (s.backoff && s.backoff.due_in_s > 0) return stop(10, `idle next round due in ${s.backoff.due_in_s}s`);
  // A recorded owner answer first: its unit acts on it (begin writes `acted`).
  if (s.gate_answer) return { code: 0, unit: s.gate_answer.unit, reason: null, gate: s.gate_answer.id };
  if (s.pending_gates > 0) return stop(20, `gate-pending ${s.pending_gates} open gate(s)`);
  if (s.unit_override) return { code: 0, unit: s.unit_override, reason: null };
  if (s.ledger) return { code: 0, unit: `/agentic-workflow:mission ${s.ledger.name} continue`, reason: null };
  if (s.venture === 'below-v6') return { code: 0, unit: '/agentic-workflow:autopilot continue', reason: null };
  if (s.venture === 'v6' && s.operate && s.operate.count < s.operate.per_day && !s.operate.last_empty) {
    return { code: 0, unit: '/agentic-workflow:operate', reason: null };
  }
  return stop(10, 'idle nothing to run');
}

// gate.mjs poll: refuses by itself (40) while a round holds the lock. A
// transport or config failure never breaks next / wait: one alert per day.
async function pollGates(cwd, now = Date.now()) {
  try { return await gatePoll({ cwd }); } catch (e) {
    const sd = stateDir(cwd);
    if (!alertedToday(sd, 'gate-poll-failed', now)) alert(sd, `⚠️ gate-poll-failed: ${e.message} — gates stay as the answer store says; next retries every tick.`, now);
    return null;
  }
}

// A1 (ckpt-s2): without jq the hooks cannot read their input and exit 0
// silently, and a symlinked state dir makes the handoff gate fail open — a
// round must not start on either. Reported as creds-missing (exit 75).
export function hookPrereqs(cwd, env = process.env) {
  const out = [];
  if (!onPath('jq', env)) out.push('jq');
  const r = git(cwd, ['rev-parse', '--git-common-dir']);
  if (r.status === 0 && r.stdout.trim()) {
    const base = path.join(path.resolve(cwd, r.stdout.trim()), 'agentic-workflow');
    for (const p of [base, path.join(base, 'runner'), path.join(base, 'state')]) {
      try { if (lstatSync(p).isSymbolicLink()) { out.push('symlinked-state-dir'); break; } } catch { /* absent */ }
    }
  }
  return out;
}
const tamperedFile = (sd) => path.join(sd, 'TAMPERED');
function readTampered(sd) {
  const t = (() => { try { return readFileSync(tamperedFile(sd), 'utf8'); } catch { return null; } })();
  if (t == null) return null;
  try { const o = JSON.parse(t); return o && typeof o === 'object' ? o : { names: [], baseline: null }; } catch { return { names: [], baseline: null }; }
}

// probe=false (wait): no login / credentials spawn — those run in next.
function gather(cwd, cfg, { mode, unit, now, probe }) {
  const sd = stateDir(cwd);
  const l = readLock(sd);
  const s = { lock: l && !lockStale(l, now) ? l : null, stop: readStop(sd) };
  // TAMPERED is sticky: it stops the runner even after STOP was overwritten or removed.
  const tp = readTampered(sd);
  s.tampered = !!tp;
  if (tp && !(s.stop && /^state-tampered/.test(s.stop.reason))) s.stop = { reason: `state-tampered-${(tp.names || []).join(',') || 'TAMPERED'}`, at: tp.at || '' };
  const rel = activeLedger(cwd);
  const lt = rel ? readFileSync(path.join(cwd, rel), 'utf8') : '';
  const fields = rel ? ledgerBudget(lt) : null;
  const bo = readJson(path.join(sd, 'backoff.json'), { codes: [], at: null });
  const b = backoffFor(bo.codes, cfg);
  const due = bo.at ? Math.max(0, Math.ceil((Date.parse(bo.at) + b.delay_s * 1000 - now) / 1000)) : 0;
  Object.assign(s, {
    login: !probe || s.lock || s.stop || mode === 'external' ? null : loginPresent(cwd, cfg),
    creds: !probe || s.lock || s.stop ? [] : [...credsMissing(cwd), ...hookPrereqs(cwd)],
    daily: { total: dailyTotal({ daily: readJson(path.join(sd, 'daily.json'), {}) }, now), cap: cfg.budgets.daily_tokens },
    budget: fields ? budgetVerdict(fields) : null,
    backoff: { stop: b.stop, due_in_s: due },
    ...gateState(cwd, sd, rel ? ledgerProbe(cwd, rel) : null),
    unit_override: unit,
    ledger: rel ? ledgerProbe(cwd, rel) : null,
    venture: cfg.stage || null,
    operate: { ...operateToday(sd, now), per_day: cfg.idle.operate_per_day },
  });
  return { s, sd, rel, fields, due };
}

export async function preflight(cwd, cfg, { auth = null, unit = null, now = Date.now() } = {}) {
  const mode = auth || cfg.auth;
  if (!['login', 'external'].includes(mode)) throw new UsageError(`--auth must be login or external, got ${mode}`);
  const { s, sd, rel, fields, due } = gather(cwd, cfg, { mode, unit, now, probe: true });
  // The gate hook point: poll whenever no round holds the lock and the store is
  // not under review (an open gate's answer is fetched here), then re-read it.
  if (!s.lock && !s.tampered) {
    await pollGates(cwd, now);
    Object.assign(s, gateState(cwd, sd, s.ledger));
    // An answer with nothing to run (no ledger, not a yes on its own unit) is
    // marked acted (round 0) so it never waits to launch anything later.
    for (let i = 0; s.settle && i < 50; i++) { markActed(cwd, s.settle, 0, now, sd); Object.assign(s, gateState(cwd, sd, s.ledger)); }
  }
  const p = pickUnit(s);
  if (p.code === 75 && s.login === false) alertAuth(sd, cfg, now);
  if (p.code === 75 && s.creds.includes('jq') && !alertedToday(sd, 'creds-missing jq', now)) {
    alert(sd, `🛑 ${cfg.project} cannot run unattended: creds-missing jq — without jq the handoff and gate hooks cannot read their input and pass silently. Install jq on this machine; the runner retries every 15 min.`, now);
  }
  // A preflight 75 (login / credentials) sets the 15-min retry so wait does not spin.
  if (p.code === 75) {
    const bp = path.join(sd, 'backoff.json');
    const bo = readJson(bp, { codes: [], at: null });
    write0600(bp, `${JSON.stringify({ codes: [...(bo.codes || []), 75].slice(-20), at: new Date(now).toISOString() })}\n`);
  }
  const line = p.code === 0 ? `unit: ${p.unit}` : `stop: ${p.code} ${p.reason}`;
  const out = {
    contract_version: CONTRACT_VERSION, line, code: p.code, unit: p.unit, reason: p.reason,
    ledger: rel, auth: mode, today_tokens: s.daily.total, daily_cap: s.daily.cap,
    budget: fields, stop: s.stop, lock: s.lock ? lockView(s.lock) : null,
    pending_gates: s.pending_gates, due_in_s: due,
  };
  // The answered gate behind the unit (begin writes its `acted`); not part of the JSON contract.
  Object.defineProperty(out, 'gate', { value: p.gate || null, enumerable: false });
  return out;
}
const lockView = (l) => ({ pid: l.pid, start: l.start, round: l.round, holder: l.holder, lease_until: l.lease_until });

// ── begin / classify / record ──────────────────────────────────────────────
function refuseUnattended(verb) {
  if (process.env.AGENTIC_WORKFLOW_UNATTENDED === '1') throw new UsageError(`${verb} refuses inside an unattended round (AGENTIC_WORKFLOW_UNATTENDED=1)`);
}
function nextRound(sd) {
  let n = 0;
  for (const f of readdirSync(path.join(sd, 'rounds'))) { const m = f.match(/^(\d+)\.begin\.json$/); if (m) n = Math.max(n, Number(m[1])); }
  return n + 1;
}
// A dead holder's round: logged `crashed`, charged the tick budget (no usage line).
function reclaimStale(cwd, sd, cfg, now) {
  const mutex = path.join(sd, 'lock.reclaim');
  try { if (now - statSync(mutex).mtimeMs > 60000) rmSync(mutex, { force: true }); } catch { /* none */ }
  let fd;
  try { fd = openSync(mutex, 'wx', 0o600); } catch { return false; }
  try {
    const l = readLock(sd);
    if (!l || !lockStale(l, now)) return !l;
    const b = readJson(path.join(sd, 'rounds', `${l.round}.begin.json`), null);
    const tokens = cfg.budgets.tick_tokens;
    commitCounters(cwd, sd, cfg, {
      line: roundLine({ project: cfg.project, round: l.round, start_ms: b ? b.start_ms : now, outcome: 'crashed', unit: b ? b.unit : '', tokens, tick_budget: tokens, next: 'redo the lost round from the last commit', ledger: b && b.ledger ? b.ledger.path : null, version: `${pluginVersion()}/${b ? b.cli_version : '?'}`, adv: advField(b ? b.advisor : null, null) }),
      tokens, code: 1, now,
    });
    renameSync(path.join(sd, 'lock'), path.join(sd, `lock.lost.${l.round}`));
    return true;
  } finally { closeSync(fd); rmSync(mutex, { force: true }); }
}

export async function begin(cwd, cfg, { holder = null, lease = null, pid = process.ppid, unit = null, auth = null, now = Date.now() } = {}) {
  refuseUnattended('begin');
  if ((holder == null) !== (lease == null)) throw new UsageError('--holder and --lease go together (a holder lock must expire)');
  const leaseS = lease == null ? null : Number(lease);
  if (lease != null && !(leaseS > 0)) throw new UsageError('--lease must be a positive number of seconds');
  if (holder != null && !/^[A-Za-z0-9._:-]{1,64}$/.test(holder)) throw new UsageError('--holder must be 1-64 chars of [A-Za-z0-9._:-]');
  const sd = stateDir(cwd);
  const l0 = readLock(sd);
  if (l0 && lockStale(l0, now)) reclaimStale(cwd, sd, cfg, now);
  const pf = await preflight(cwd, cfg, { auth, unit, now });
  if (pf.code !== 0) return { stop: pf };
  // The lock appears whole or not at all: written to a temp file, then
  // link()ed into place (EEXIST = someone else holds it).
  const n = nextRound(sd);
  const tmp = path.join(sd, `lock.tmp.${process.pid}.${randomBytes(4).toString('hex')}`);
  write0600(tmp, `${holder ? process.pid : pid} ${utcSec(now)} ${n} ${holder || '-'} ${leaseS ? now + leaseS * 1000 : '-'}\n`);
  try { linkSync(tmp, path.join(sd, 'lock')); } catch (e) {
    rmSync(tmp, { force: true });
    if (e.code !== 'EEXIST') throw e;
    const l = readLock(sd);
    return { stop: { ...pf, code: 40, unit: null, reason: `busy round #${l ? l.round : '?'} holds the lock`, line: `stop: 40 busy round #${l ? l.round : '?'} holds the lock` } };
  }
  rmSync(tmp, { force: true });
  const u = unit || pf.unit;
  // The owning unit of a recorded answer runs now: `acted` lands in the store
  // under this round's lock, BEFORE the snapshot below.
  if (pf.gate && u === pf.unit) markActed(cwd, pf.gate, n, now, sd);
  const ledger = ledgerProbe(cwd, activeLedger(cwd));
  const cv = spawnSync(bin(), ['--version'], { encoding: 'utf8', timeout: 15000, env: childEnv(process.env, cfg) });
  const cliVersion = cv.status === 0 ? (cv.stdout.trim().split(/\s+/)[0] || '?') : '?';
  const pre = snapshotProtected(cwd, sd);
  const advisor = (cfg.advisor && cfg.advisor.model) || null;
  const rec = { round: n, unit: u, start_ms: now, ledger, gates: gateRows(cwd), cli_version: cliVersion, handoff: handoffPath(cwd), advisor, hints: hintsOf(pre.held) };
  write0600(path.join(sd, 'rounds', `${n}.begin.json`), `${JSON.stringify(rec, null, 2)}\n`);
  const snap = snapshotProtected(cwd, sd, n); // begin.json + lock included; the digest stays in memory
  // The answer store's begin-time length + hash ride inside the digest (PJ-B2):
  // after a tamper, the reconcile scope comes from here, never from the store.
  const store = snap.held.find((h) => h.name === 'answers.jsonl');
  const sbuf = store && store.buf ? store.buf : Buffer.alloc(0);
  const out = {
    contract_version: CONTRACT_VERSION, round: n, unit: u, prompt: roundPrompt(u), append_system_prompt: roundNote(cfg, { handoff: rec.handoff }),
    model: cfg.model || null, advisor,
    env: childEnvAdditions(cfg, advisor), events_path: path.join(sd, 'rounds', `${n}.events.jsonl`),
    state_digest: `${snap.digest}.${sbuf.length}.${createHash('sha256').update(sbuf).digest('hex')}`,
  };
  return { out, held: snap.held };
}

const mtimeAfter = (p, ms) => { try { return statSync(p).mtimeMs > ms; } catch { return false; } };
const usageSum = (u) => (u ? ['input_tokens', 'output_tokens', 'cache_creation_input_tokens', 'cache_read_input_tokens'].reduce((a, k) => a + (Number(u[k]) || 0), 0) : null);
// Probe (iv): the advisor's tokens appear only in modelUsage, under its own
// model key, with these four camelCase fields; usage holds the main model's
// last request only. Charged: the larger of the two sums.
const MODEL_USAGE_KEYS = ['inputTokens', 'outputTokens', 'cacheReadInputTokens', 'cacheCreationInputTokens'];
const modelUsageSum = (mu) => (mu && typeof mu === 'object'
  ? Object.values(mu).reduce((a, m) => a + (m && typeof m === 'object' ? MODEL_USAGE_KEYS.reduce((b, k) => b + (Number(m[k]) || 0), 0) : 0), 0)
  : null);

export function classify(cwd, { round, eventsPath, exitCode = null, stderrPath = null, advisorOff: relaunchOff = null }) {
  if (relaunchOff != null && !RELAUNCH_OFF_REASONS.includes(relaunchOff)) throw new UsageError(`--advisor-off takes only ${RELAUNCH_OFF_REASONS.join(', ')} (below-rank is derived by classify, never passed)`);
  const sd = stateDir(cwd);
  const cfg = readConfig(cwd);
  const n = Number(round);
  const b = readJson(path.join(sd, 'rounds', `${n}.begin.json`), null);
  if (!b) throw new UsageError(`no rounds/${n}.begin.json — run begin first`);
  let text = '';
  try { text = readFileSync(eventsPath, 'utf8'); } catch { /* no events */ }
  const errP = stderrPath || String(eventsPath).replace(/\.events\.jsonl$/, '.stderr.log');
  let stderr = '';
  try { if (errP !== eventsPath) stderr = readFileSync(errP, 'utf8'); } catch { /* none */ }
  const s = parseStream(text);
  const r = s.result;
  const u1 = usageSum(r && r.usage);
  const u2 = modelUsageSum(r && r.modelUsage);
  const used = u1 == null && u2 == null ? null : Math.max(u1 || 0, u2 || 0);
  const tokens = used == null ? cfg.budgets.tick_tokens : used;
  const sessionId = (r && r.session_id) || (s.init && s.init.session_id) || null;
  // A rejected advisor (probe (ii)) — the split-path supervisor relaunches once
  // itself and classifies the relaunch with --advisor-off rejected, so the
  // round records adv=off(rejected), never the advisor it did not run with.
  const advisorOff = b.advisor ? (relaunchOff || advisorOffOf(exitCode == null ? (r ? 0 : 1) : exitCode, stderr, !!r)) : null;
  const out = (code, outcome, reason) => ({ contract_version: CONTRACT_VERSION, round: n, code, outcome, reason, tokens, session_id: sessionId, advisor_off: advisorOff });
  const resultText = r && typeof r.result === 'string' ? r.result : '';
  // The one place classify reads subtype: 75 only when the turn did not succeed.
  if ((!r || r.subtype !== 'success') && AUTH_RE.test(`${stderr}\n${resultText}`)) return out(75, 'auth-expired', 'the child could not authenticate — run `claude /login`');
  // The handoff stop: the gate's marker for THIS child's session (the child may
  // have been ended before a result event, so this precedes the crashed check),
  // or a LAST result with terminal_reason hook_stopped — never subtype (P0 probe (e)).
  if (gateStopped(cwd, sessionId, b.start_ms)) return out(21, 'handoff-failed', 'the handoff gate ended the child without a handoff (gate-stop marker)');
  if (r && r.terminal_reason === 'hook_stopped') return out(21, 'handoff-failed', 'a hook stopped the child (terminal_reason hook_stopped)');
  if (!r) return out(1, 'crashed', `no result event (exit ${exitCode ?? '?'})`);
  // The two budget subtypes and any other failure (run-claude.mjs:428 precedent).
  if (r.subtype === 'error_max_budget_usd' || r.subtype === 'error_max_turns') return out(30, 'budget-stop', r.subtype);
  if (r.subtype !== 'success') return out(1, 'crashed', `result ${r.subtype || 'without a subtype'}`);
  if (gateRows(cwd) > (b.gates || 0)) return out(20, 'gate-pending', 'the round opened a gate');
  const after = b.ledger ? ledgerProbe(cwd, b.ledger.path) : null;
  if (b.ledger && after && after.next_up === b.ledger.next_up && after.sessions === b.ledger.sessions) {
    return out(22, 'no-progress', 'ledger Next up and Sessions used unchanged');
  }
  const touched = (b.ledger && mtimeAfter(path.join(cwd, b.ledger.path), b.start_ms)) || mtimeAfter(b.handoff || handoffPath(cwd), b.start_ms);
  if (!touched) return out(22, 'no-progress', 'no-record: neither the ledger nor the handoff was written');
  return out(0, 'done', 'progressed');
}

// The counters, written only after the digest check passed.
function commitCounters(cwd, sd, cfg, { line, tokens, code, now }) {
  append0600(path.join(sd, 'rounds.log'), `${redact(line)}\n`);
  const dp = path.join(sd, 'daily.json');
  const daily = readJson(dp, {});
  const today = utcDate(now);
  daily[today] = Number(daily[today] || 0) + Number(tokens || 0);
  for (const k of Object.keys(daily)) if (k < utcDate(now - 31 * 86400000)) delete daily[k];
  write0600(dp, `${JSON.stringify(daily)}\n`);
  const bp = path.join(sd, 'backoff.json');
  const bo = readJson(bp, { codes: [], at: null });
  const codes = [...(bo.codes || []), code].slice(-20);
  write0600(bp, `${JSON.stringify({ codes, at: new Date(now).toISOString() })}\n`);
  return { today: daily[today], backoff: backoffFor(codes, cfg), codes };
}

// Appends `handoff-failed: …` to the round's ledger `## Deviations` section
// (temp + rename). No ledger or no such section → the line is refused (never a
// new section) and an alert says so; the round is still recorded and charged.
function handoffFailedLine(cwd, sd, cfg, { n, b, classified, now }) {
  const snap = snapshotPath(cwd, classified.session_id);
  const entry = redact(`- ${utcDate(now)} (runner, round #${n}) — handoff-failed: agent did not write handoff, charged ${classified.tokens} tokens; snapshot ${snap}`).replace(/[\r\n]+/g, ' ');
  const rel = b.ledger && b.ledger.path;
  const file = rel ? path.join(cwd, rel) : null;
  let text = null;
  try { if (file) text = readFileSync(file, 'utf8'); } catch { text = null; }
  const h = text == null ? null : /^## Deviations[ \t]*$/m.exec(text);
  if (!h) {
    alert(sd, `⚠️ ${cfg.project}: round #${n} ended handoff-failed, but ${rel ? `${rel} has no "## Deviations" section` : 'no active ledger exists'} — the deviation line was not written.`, now);
    return false;
  }
  const after = h.index + h[0].length;
  const nx = /^## /m.exec(text.slice(after));
  let end = nx ? after + nx.index : text.length;
  while (end > after && /\s/.test(text[end - 1])) end--;
  const out = `${text.slice(0, end)}\n${entry}\n${nx ? '\n' : ''}${text.slice(end).replace(/^\s+/, '')}`;
  const tmp = `${file}.tmp.${process.pid}`;
  writeFileSync(tmp, out);
  renameSync(tmp, file);
  return true;
}

// The only code ↔ outcome pairs classify can produce (AC-4 exit table).
export const CLASSIFY_TABLE = { 0: 'done', 1: 'crashed', 20: 'gate-pending', 21: 'handoff-failed', 22: 'no-progress', 30: 'budget-stop', 75: 'auth-expired' };

// Which guard carries the weight (AC-42), on both paths: `record` re-hashes
// the protected set — incl. this round's begin.json and lock — BEFORE any
// check that could exit early and before any write, against a digest held
// only in the supervising process's memory (`round`: the runner itself, after
// the child's process group is dead; split path: the supervisor that called
// begin). EVERY mismatch is loud — 30 state-tampered, STOP, one alert — incl.
// a removed or replaced lock, a lock reclaimed after its lease
// (lock.lost.<n>), and a forged in-round `record`. `round` restores the held
// bytes. The split path trusts nothing on disk: it names what changed, and
// forfeits the UTC day (today's total raised to the cap) because the counters
// can no longer be trusted. There is no quiet answer: a lock that is missing
// or not this round's at record is state-tampered even when the digest
// matches, so a repeated record (lock released) also stops the runner.
// The lock refuses a second begin and every owner-side writer (roundHeld).
// The AGENTIC_WORKFLOW_UNATTENDED refusal is defence in depth only: a child
// can unset it. The sha256 is unkeyed: a same-user round that rewrites this
// file, gate.mjs, gate-guard.sh or hooks.json, or schedules cron/launchd, is
// outside the check (the OQ-8 stated limit).

export function record(cwd, { round, classified, digest, held = null, inProcess = false, now = Date.now() }) {
  refuseUnattended('record');
  if (!digest) throw new UsageError('record needs --digest <state_digest> (the value begin printed)');
  const n = Number(round);
  if (!Number.isInteger(n) || n < 1) throw new UsageError('--round must be a positive integer');
  if (!classified || classified.round !== n) throw new UsageError(`the classify result is not for round ${n}`);
  if (!Number.isInteger(classified.code)) throw new UsageError('the classify result needs code as an integer');
  if (!Number.isInteger(classified.tokens) || classified.tokens < 0) throw new UsageError('the classify result needs tokens as a non-negative integer');
  if (CLASSIFY_TABLE[classified.code] !== classified.outcome) throw new UsageError(`the classify result's code ${classified.code} does not match outcome ${classified.outcome}`);
  if (classified.advisor_off != null && !ADVISOR_OFF_REASONS.includes(classified.advisor_off)) throw new UsageError(`the classify result's advisor_off must be one of ${ADVISOR_OFF_REASONS.join(', ')} or null`);
  const sd = stateDir(cwd);
  const cfg = readConfig(cwd);
  // Re-hash FIRST — before every early exit and before any write.
  const snap = snapshotProtected(cwd, sd, n);
  // `<full>.<length>.<sha256>` (begin); a bare hash = no baseline (reconcile the whole store).
  const [full, bl, bs] = String(digest).split('.');
  const baseline = /^\d+$/.test(bl || '') && /^[0-9a-f]{64}$/.test(bs || '') ? { length: Number(bl), sha256: bs } : null;
  // Split path: a lock that is gone or not this round's is tampering even
  // when a self-computed digest matches (PJ-B3).
  const lk = readLock(sd);
  const lockBad = !inProcess && (!lk || lk.round !== n);
  if (snap.digest !== full || lockBad) {
    let changed;
    let forfeit = false;
    if (held) {
      changed = held.filter((h, i) => !(h.buf ? snap.held[i].buf && h.buf.equals(snap.held[i].buf) : !snap.held[i].buf)).map((h) => h.name);
      for (const h of held) { if (h.buf) writeFileSync(h.file, h.buf); else rmSync(h.file, { force: true }); }
    } else {
      const b0 = readJson(path.join(sd, 'rounds', `${n}.begin.json`), {}) || {};
      const now2 = hintsOf(snap.held);
      changed = (b0.hints || []).filter((h, i) => now2[i] && (h.size !== now2[i].size || h.mtime_ms !== now2[i].mtime_ms)).map((h) => h.name);
      if (!lk || lk.round !== n) changed.push('lock');
      if (existsSync(path.join(sd, `lock.lost.${n}`))) changed.push(`lock.lost.${n}`);
      const l = readLock(sd);
      if (l && l.round === n) rmSync(path.join(sd, 'lock'), { force: true });
      // Trust nothing on disk: forfeit the UTC day.
      const dp = path.join(sd, 'daily.json');
      let daily = {};
      try { daily = JSON.parse(readFileSync(dp, 'utf8')); } catch { daily = {}; }
      if (typeof daily !== 'object' || daily === null || Array.isArray(daily)) daily = {};
      const today = utcDate(now);
      daily[today] = Math.max(Number(daily[today]) || 0, cfg.budgets.daily_tokens);
      write0600(dp, `${JSON.stringify(daily)}\n`);
      forfeit = true;
    }
    const what = changed.length ? [...new Set(changed)].join(',') : 'a-protected-file';
    // Sticky (PJ-B1), written AFTER the restore above (which removes files absent
    // at begin): the baseline is the caller's, never the store's.
    write0600(tamperedFile(sd), `${JSON.stringify({ round: n, at: utcSec(now), names: [...new Set(changed)], baseline })}\n`);
    writeStop(sd, `state-tampered ${what}`, now);
    alert(sd, `🛑 ${cfg.project} stopped: round #${n} changed ${what} (state-tampered). Nothing was recorded as progress; the runner stays stopped until \`runner.mjs resume --confirm-approvers\` (plain resume shows who may answer and what it would void).${forfeit ? ' The counters on disk are not trustworthy: today is forfeited (daily total set to the cap) until 00:00 UTC.' : ''}`, now);
    releaseLock(sd, n);
    return { contract_version: CONTRACT_VERSION, round: n, code: 30, outcome: 'state-tampered', line: `stop: 30 state-tampered ${what}`, today_tokens: dailyTotal({ daily: readJson(path.join(sd, 'daily.json'), {}) }, now), stop: `state-tampered ${what}` };
  }
  const b = readJson(path.join(sd, 'rounds', `${n}.begin.json`), null);
  if (!b) throw new UsageError(`no rounds/${n}.begin.json`);
  const after = b.ledger ? ledgerProbe(cwd, b.ledger.path) : null;
  const tick = cfg.budgets.tick_tokens;
  // 21: the runner's ONLY ledger write — one Deviations line, built from
  // runner-derived values only (an integer, a path it computes), decided after
  // the re-hash above so a planted marker cannot turn a tampered round into 21.
  if (classified.code === 21) handoffFailedLine(cwd, sd, cfg, { n, b, classified, now });
  const line = redact(roundLine({
    project: cfg.project, round: n, start_ms: b.start_ms, outcome: classified.outcome, unit: b.unit,
    tokens: classified.tokens, tick_budget: tick, next: after ? after.next_up : classified.reason,
    ledger: b.ledger ? b.ledger.path : null, version: `${pluginVersion()}/${b.cli_version}`,
    adv: advField(b.advisor || null, classified.advisor_off || null),
  }));
  const c = commitCounters(cwd, sd, cfg, { line, tokens: classified.tokens, code: classified.code, now });
  let stop;
  if (classified.code === 75) alertAuth(sd, cfg, now);
  const why = { 'crash-loop': '3 crashed rounds in a row', 'no-progress': '2 rounds in a row made no progress', 'budget-stop': 'the round hit its turn or spend budget', 'handoff-failed': '3 rounds in a row were ended by the handoff gate without a handoff' };
  stop = c.backoff.stop || (classified.code === 30 ? 'budget-stop' : null);
  if (stop) {
    writeStop(sd, stop, now);
    alert(sd, `🛑 ${cfg.project} stopped: ${why[stop]} (${stop}). Last round: ${line}`, now);
  } else if (classified.code === 21) {
    let k = 0;
    for (let i = c.codes.length - 1; i >= 0 && c.codes[i] === 21; i--) k++;
    if (k === 2) alert(sd, `⚠️ ${cfg.project}'s agent failed twice to write its handoff, so rounds end early. Work resumes from a mechanical snapshot. Likely a prompt or tool problem; look at round #${n - 1} and #${n} in the log.`, now);
  }
  if (c.today >= cfg.budgets.daily_tokens && !alertedToday(sd, 'daily-cap', now)) {
    alert(sd, `🛑 ${cfg.project} stopped for today: ${c.today} of ${cfg.budgets.daily_tokens} tokens used (daily-cap). Nothing is lost; rounds start again after 00:00 UTC.`, now);
  }
  releaseLock(sd, n);
  const result = { contract_version: CONTRACT_VERSION, round: n, code: stop ? 30 : classified.code, outcome: classified.outcome, line, today_tokens: c.today, stop };
  return result;
}

// ── round = begin → spawn → classify → record ──────────────────────────────
const GATE_POLL_MS = 1000;
export async function roundOnce(cwd, cfg, deps = {}) {
  if ((deps.auth || cfg.auth) === 'external') throw new UsageError('round refuses auth: external — the runner\'s own child uses the container login; drive begin/classify/record instead');
  const b = await begin(cwd, cfg, { unit: deps.unit || null, pid: process.pid, now: (deps.now || Date.now)() });
  if (b.stop) return { code: b.stop.code, line: b.stop.line };
  const { out, held } = b;
  const rec0 = readJson(path.join(stateDir(cwd), 'rounds', `${out.round}.begin.json`), { start_ms: 0 });
  const errPath = out.events_path.replace(/\.events\.jsonl$/, '.stderr.log');
  let exitCode;
  let child;
  let advisor = out.advisor;
  let advisorOff = null;
  // A signal to the runner ends the child's group too (SIGKILL to the runner
  // cannot be caught: the orphan is then outside the lock — the stale-lock
  // reclaim logs the round crashed).
  const onSig = (sig) => { if (child && child.pid) { try { process.kill(-child.pid, 'SIGKILL'); } catch { /* gone */ } } process.exit(sig === 'SIGINT' ? 130 : 143); };
  process.once('SIGINT', onSig); process.once('SIGTERM', onSig);
  const launch = async () => {
    const ev = openSync(out.events_path, 'w', 0o600);
    const er = openSync(errPath, 'w', 0o600);
    chmodSync(out.events_path, 0o600); chmodSync(errPath, 0o600);
    try {
      child = spawn(bin(), childArgv(out.prompt, cfg, out.append_system_prompt, advisor), { cwd, env: childEnv(process.env, cfg, advisor), detached: true, stdio: ['ignore', ev, er] });
      // The handoff gate's marker for this child's session (from its init
      // event) ends the child's group; classify then maps the marker to 21.
      let sid = null;
      const poll = setInterval(() => {
        try {
          if (!sid) { const s0 = parseStream(readFileSync(out.events_path, 'utf8')); sid = (s0.init && s0.init.session_id) || null; }
          if (sid && gateStopped(cwd, sid, rec0.start_ms) && child && child.pid) process.kill(-child.pid, 'SIGKILL');
        } catch { /* not yet / already gone */ }
      }, GATE_POLL_MS);
      try {
        exitCode = await new Promise((res) => {
          child.on('error', () => res(127));
          child.on('close', (code, sig) => res(sig ? 128 : code ?? 1));
        });
      } finally { clearInterval(poll); }
    } finally { closeSync(ev); closeSync(er); }
    // End the child's whole process group before re-hashing the protected set.
    if (child && child.pid) { try { process.kill(-child.pid, 'SIGKILL'); } catch { /* already gone */ } }
  };
  try {
    await launch();
    // A launch the CLI rejects for its advisor → relaunched ONCE without it, never twice.
    if (advisor) {
      let err = '';
      let evs = '';
      try { err = readFileSync(errPath, 'utf8'); } catch { /* none */ }
      try { evs = readFileSync(out.events_path, 'utf8'); } catch { /* none */ }
      advisorOff = advisorOffOf(exitCode, err, !!parseStream(evs).result);
      if (advisorOff === 'rejected') { advisor = null; await launch(); }
    }
  } finally { process.removeListener('SIGINT', onSig); process.removeListener('SIGTERM', onSig); }
  const c0 = classify(cwd, { round: out.round, eventsPath: out.events_path, exitCode, stderrPath: errPath });
  const c = { ...c0, advisor_off: advisorOff || c0.advisor_off };
  const r = record(cwd, { round: out.round, classified: c, digest: out.state_digest, held, inProcess: true, now: (deps.now || Date.now)() });
  return { code: r.code, line: r.line, record: r };
}

// Due = the spawn-free part of the pick yields a unit (backoff elapsed, work
// present, no gate pending). STOP or a counter stop → 40. Idle / gate-pending /
// not-due / daily-cap keep waiting (zero model turns) until --max.
export async function wait(cwd, cfg, { maxS = Infinity, tickS = 60, sleep = (s) => new Promise((r) => setTimeout(r, s * 1000)), now = Date.now } = {}) {
  const t0 = now();
  for (;;) {
    await pollGates(cwd, now());
    const { s } = gather(cwd, cfg, { mode: cfg.auth, unit: null, now: now(), probe: false });
    const p = pickUnit(s);
    if (p.code === 0) return { code: 0, line: 'wait: due' };
    if (p.code === 40 && s.stop) return { code: 40, line: `stop: 40 ${p.reason}` };
    if (p.code === 30 && (s.stop || (s.backoff && s.backoff.stop))) return { code: 40, line: `stop: 40 ${p.reason}` };
    const left = maxS - (now() - t0) / 1000;
    if (left <= 0) return { code: 0, line: `wait: --max reached (${p.reason})` };
    await sleep(Math.max(1, Math.min(tickS, s.backoff.due_in_s || tickS, left)));
  }
}

export function status(cwd, cfg, { now = Date.now() } = {}) {
  const sd = stateDir(cwd);
  const l = readLock(sd);
  return {
    contract_version: CONTRACT_VERSION,
    lock: l ? { ...lockView(l), stale: lockStale(l, now) } : null,
    rounds: roundsLog(sd).slice(-5).map((x) => redact(x)),
    today_tokens: dailyTotal({ daily: readJson(path.join(sd, 'daily.json'), {}) }, now),
    daily_cap: cfg.budgets.daily_tokens,
    stop: readStop(sd),
    pending_gates: gateView(cwd, sd).blocking.length,
  };
}

function statusText(s) {
  const out = [
    s.lock ? `lock: round #${s.lock.round} since ${s.lock.start}${s.lock.holder ? ` holder ${s.lock.holder}` : ` pid ${s.lock.pid}`}${s.lock.stale ? ' (stale)' : ''}` : 'lock: free',
    s.stop ? `stop: ${s.stop.reason} since ${s.stop.at}` : 'stop: none',
    `today: ${s.today_tokens}/${s.daily_cap} tokens (UTC)`,
    `pending gates: ${s.pending_gates}`,
  ];
  return [...out, ...(s.rounds.length ? s.rounds : ['no rounds yet'])];
}

// ── CLI ────────────────────────────────────────────────────────────────────
const emit = (o, obj, line) => say(o.json ? JSON.stringify(obj) : line);

export function helpText() {
  const lines = readFileSync(SELF, 'utf8').split('\n');
  return lines.slice(1, lines.findIndex((l) => l.startsWith('import '))).map((l) => l.replace(/^\/\/ ?/, '')).join('\n').trimEnd();
}

const tamperedStop = (sd) => { const st = readStop(sd); return existsSync(tamperedFile(sd)) || !!(st && /^state-tampered/.test(st.reason)); };

// resume (G2): after ANY state-tampered stop nothing on disk is trusted — a
// forged answers.jsonl line or an approver id written into runner.json would
// otherwise survive. Without the flag: print who may answer and what the
// reconcile would void, write nothing, exit 1. With --confirm-approvers: void
// every answer-store line after the begin-time baseline that the channel does
// not confirm, then remove TAMPERED and STOP. gateDeps (the transport base URL)
// reaches here only from a harness that imports this module.
export async function resume(cwd, { confirm = false, gateDeps = {} } = {}) {
  const sd = stateDir(cwd);
  const l = roundHeld(cwd);
  if (l) return { code: 40, lines: [`stop: 40 busy round #${l.round} holds the lock — resume after it records`] };
  const clear = () => { rmSync(path.join(sd, 'STOP'), { force: true }); write0600(path.join(sd, 'backoff.json'), `${JSON.stringify({ codes: [], at: null })}\n`); };
  if (!tamperedStop(sd)) { clear(); return { code: 0, lines: ['✅ — STOP removed and the backoff reset; the next `runner.mjs next` may start a round.'] }; }
  const t = readTampered(sd) || { names: [], baseline: null };
  const lines = [`🛑 stopped state-tampered${t.round ? ` by round #${t.round}` : ''}${t.at ? ` at ${t.at}` : ''} (${(t.names || []).join(',') || 'unnamed'}). Who may answer, as runner.json says now:`];
  let cfgOk = true;
  try {
    const a = readConfig(cwd).approver || {};
    const chans = Array.isArray(a.channels) ? a.channels : [];
    lines.push(`  approver.route: ${a.route || 'owner'}`,
      `  channels: ${chans.length ? chans.map((c) => `${c && c.kind}(route ${c && c.route})`).join(', ') : 'none'}`,
      `  owner_ids: ${(a.owner_ids || []).join(', ') || 'none'}`, `  client_ids: ${(a.client_ids || []).join(', ') || 'none'}`,
      `  client_may: ${(a.client_may || []).join(', ') || 'none'}`);
  } catch (e) { cfgOk = false; lines.push(`  runner.json is unreadable (${e.message}) — fix it, then resume again`); }
  lines.push(...keyLines(cwd));
  try { lines.push(...policyLines(cwd)); } catch (e) { cfgOk = false; lines.push(`  .claude/gate-policy.json is invalid (${e.message}) — fix it, then resume again`); }
  const rc = await reconcile({ cwd, baseline: t.baseline || null, dryRun: !confirm, ...gateDeps });
  lines.push(...rc.lines);
  if (!confirm || !cfgOk) {
    lines.push('Nothing was written; STOP and TAMPERED stay. If these approvers are right, run `runner.mjs resume --confirm-approvers`.');
    return { code: 1, lines };
  }
  rmSync(tamperedFile(sd), { force: true });
  clear();
  lines.push('✅ — reconciled; TAMPERED and STOP removed and the backoff reset; the next `runner.mjs next` may start a round.');
  return { code: 0, lines };
}

async function brake(o, cwd, sd) {
  switch (o._[0]) {
    case 'stop': case 'pause': {
      // A state-tampered stop is never overwritten (PJ-B1): only resume --confirm-approvers clears it.
      if (tamperedStop(sd)) { say('🛑 — the runner is already stopped (state-tampered); STOP is left as it is. `runner.mjs resume` reviews it.'); return 0; }
      const reason = o._[0] === 'pause' ? 'human' : (o.reason || 'stopped');
      writeStop(sd, reason);
      say(`🛑 — STOP written (${reason}); no new round starts until \`runner.mjs resume\`.`);
      return 0;
    }
    case 'resume': {
      const r = await resume(cwd, { confirm: !!o.confirmApprovers });
      for (const l of r.lines) say(l);
      return r.code;
    }
  }
  return 1;
}

export async function main(argv = process.argv.slice(2)) {
  if (!argv.length || argv.includes('--help') || argv.includes('-h') || argv[0] === 'help') { console.log(helpText()); return 0; }
  // The verb is always the FIRST argument (ckpt-s4 B1): the gate guard and the
  // codex rules match `runner.mjs <verb>`, so a leading flag must not reach a verb.
  if (argv[0].startsWith('-')) throw new UsageError('the verb comes first: runner.mjs next|round|begin|classify|record|wait|stop|pause|resume|status … (see --help)');
  const o = parseArgs(argv);
  const cwd = path.resolve(o.cwd || process.cwd());
  const sd = stateDir(cwd);
  // The owner's brakes work even when .claude/runner.json is unreadable.
  if (['stop', 'pause', 'resume'].includes(o._[0])) return await brake(o, cwd, sd);
  const cfg = readConfig(cwd);
  switch (o._[0]) {
    case 'next': { const p = await preflight(cwd, cfg, { auth: o.auth || null }); emit(o, p, p.line); return p.code; }
    case 'begin': {
      const b = await begin(cwd, cfg, { holder: o.holder ?? null, lease: o.lease ?? null, pid: o.pid ? Number(o.pid) : process.ppid, unit: o.unit || null, auth: o.auth || null });
      if (b.stop) { emit(o, b.stop, b.stop.line); return b.stop.code; }
      emit(o, b.out, `begin: round #${b.out.round} unit=${b.out.unit} events=${b.out.events_path} digest=${b.out.state_digest}`);
      return 0;
    }
    case 'classify': {
      if (!o.round || !o.events) throw new UsageError('usage: classify --round <n> --events <file> [--exit <code>] [--stderr <file>] [--advisor-off rejected] [--json]');
      const c = classify(cwd, { round: o.round, eventsPath: path.resolve(cwd, o.events), exitCode: o.exit != null ? Number(o.exit) : null, stderrPath: o.stderr ? path.resolve(cwd, o.stderr) : null, advisorOff: o.advisorOff || null });
      emit(o, c, `classify: round #${c.round} ${c.code} ${c.outcome} tokens=${c.tokens}`);
      return 0;
    }
    case 'record': {
      if (!o.round || !o.from) throw new UsageError('usage: record --round <n> --from <classify.json> --digest <state_digest> [--json]');
      const classified = readJson(path.resolve(cwd, o.from), null);
      const r = record(cwd, { round: o.round, classified, digest: o.digest || null });
      emit(o, r, r.line);
      return r.code;
    }
    case 'round': { const r = await roundOnce(cwd, cfg, { unit: o.unit || null, auth: o.auth || null }); say(r.line); return r.code; }
    case 'wait': { const w = await wait(cwd, cfg, { maxS: o.max ? Number(o.max) : Infinity }); say(w.line); return w.code; }
    case 'status': { const s = status(cwd, cfg); if (o.json) say(JSON.stringify(s)); else for (const l of statusText(s)) say(l); return 0; }
    default:
      console.error('usage: runner.mjs next|round|begin|classify|record|wait|stop|pause|resume|status … (see the header)');
      return 1;
  }
}

const isEntryPoint = () => {
  if (!process.argv[1]) return false;
  try { return realpathSync(process.argv[1]) === realpathSync(SELF); } catch { return path.resolve(process.argv[1]) === SELF; }
};
if (isEntryPoint()) {
  main().then((c) => process.exit(c), (e) => { console.error(redact(`runner: ${e.message}`)); process.exit(1); });
}
