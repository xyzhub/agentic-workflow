#!/usr/bin/env node
// gate.mjs — owner gates, answered ONLY by a verified channel reply. Zero deps; Node >= 18.
//
//   node gate.mjs open --class <class> --what "<one line>" [--does "<line>"] [--yes "<line>"]
//                      [--no "<line>"] [--type <type>] [--unit "<slash command>"] [--link <https url>] [--json]
//       The ONE gate call a model may make. Writes the .plans/pending-gates.md row FIRST, then
//       the outbox line(s), then sends to every Slack / Telegram channel whose route is
//       approver.route (an http channel is posted by the next poll). Client route: a one-line
//       owner copy to every route "owner" channel; none → exit 1. No channel at all: row +
//       outbox are written, exit 0, the gate waits. A .claude/gate-policy.json entry naming a
//       non-owner answerer for a merge / deploy / spend / publish / kill / scope gate → exit 1,
//       nothing written (L2).
//   node gate.mjs poll [--json]
//       Run by runner.mjs next / wait, never by a round (refused, exit 40, while a round holds
//       the lock; the gate guard blocks it from unattended Bash). Snapshots each new row from the
//       BOT-AUTHORED message (the row is only a pointer) → flushes the outbox in order (an http
//       gate is snapshotted as posted) → reads replies / reactions / buttons / signed http
//       answers → verifies the sender → appends to <state>/answers.jsonl → the TTL pass →
//       delivers new `alert: ` lines of <state>/alerts.log to the owner channels → rewrites the
//       row and the decision-log row FROM the store.
//   node gate.mjs status [<id>] [--json]   open gates with age (--json: every gate, the
//                                 read-only projection); no network. Unknown id → 2.
//   node gate.mjs expire          the TTL pass alone: reminders at 24 h / 48 h, closed-expired at 72 h.
//   node gate.mjs expire --force <id>   the owner withdraws an OPEN gate now (closed-expired,
//                                 never a yes or a no); any other state → 2.
//   node gate.mjs predict <id> --answer <yes|no|hold> --by <name>
//       A shadow prediction on an OPEN gate's row (predicted / predictor). Never changes a
//       state; poll never reads it; copied to the decision-log row when the owner answers.
//       Answered, closed-expired, void or unknown id → 2, nothing written.
//   node gate.mjs policy show [--json]   the resolved .claude/gate-policy.json table. Per type
//       { answerer: owner | rule | agent:<name>, limits: {…}, rules: […] }; no file or no entry →
//       owner. v1 never auto-answers: a rule / agent entry is recorded on the row as
//       `owner (policy <x> not enabled in this version)` and the gate goes to the owner.
//       limits and rules are reserved and opaque — stored and shown, never read; their shape
//       is not part of contract version 1.
//   node gate.mjs approver [--set '<approver JSON>']   print / write runner.json `approver`
//       (an owner shell line: refused, exit 40, while a round holds the lock).
//   node gate.mjs reconcile       dry run of the post-tamper re-verification (`runner.mjs resume
//                                 --confirm-approvers` runs it for real). No TAMPERED → 2.
//
// There is NO answer / record / approve verb: a gate moves only when `poll` reads an
// allow-listed sender's reply from the transport. record() is internal and refuses a call
// without a channel proof. The verb is always the FIRST argument (the guard matches on it).
// The Slack and Telegram hosts are fixed (slack.com, api.telegram.org); an http channel's
// URL is read from the env var NAMED by its url_env (https only). Only a harness that
// imports this module passes deps.baseUrl.
//
// Channels (runner.json approver.channels[]): slack / telegram { kind, route, token_env,
// chat_env } — proof `channel-identity:<user id>` for an id in owner_ids / client_ids;
// http { kind: "http", route, url_env, token_env, owner_keys: [{ id, ed25519 }], client_keys }
// — POST <url>/gates {id, class, nonce, q, question, text, choices}; GET <url>/gates/<id>/answers
// → [{ answer, reason, answered_at, key_id, signature }]; POST <url>/gates/<id>/receipt
// {id, kind, text}; bearer token from token_env. An answer counts only when `signature` (raw
// 64 bytes, base64url, no padding) is an Ed25519 signature by a listed key (raw 32 bytes,
// base64url — the JWK x) over the UTF-8 of JSON.stringify([id, nonce, class, q, answer,
// reason, answered_at]) with id, nonce, class and q (64 hex) from the snapshot; reason "" when
// absent. owner_keys answer as the owner; client_keys only a class in client_may. Proof
// `signature:<key id>`, source `<owner|client> via http:<key id>`. The first valid answer on
// any channel consumes the nonce; every channel of the gate gets the receipt.
//
// Exit: 0 done · 1 usage / validation, nothing written · 2 refused (unknown id, wrong state,
// nothing to reconcile) · 40 busy (a round holds the lock).
//
// Grammars (frozen in templates/gate-contract.schema.json, contract_version 1):
//   row  `- <id> · <class> · type=<t> · state=<open|hold|answered|closed-expired|void> · asked=<UTC>
//        · ttl=72h · route=<owner|client> · answer=<yes|no|acknowledged|-> · answerer=<owner|owner
//        (policy <x> not enabled in this version)> · source=<…|-> · proof=<…|-> · nonce=<32 hex>
//        · msg=<channel>:<message id>[,…]|- · predicted=<yes|no|hold|-> · predictor=<name|->
//        · unit="<slash command>" · what="<one line>"`
//   answers.jsonl events: opened {id, at, class, type, answerer, nonce, q, msgs, unit, what,
//        route, asked} (the snapshot; a later `opened` only fills null fields / adds message ids)
//        · held {…, superseded?} · answered {id, at, answer, reason, user, source, proof, channel,
//        reply_id} · acted {id, at, round} · expired {id, at[, forced]} · void {id, at, why[, line]}
//        (line = void that one line; none = the gate)
//   outbox.jsonl {seq, at, id, channel, kind: gate|reminder|receipt|owner-copy|alert, text,
//        question, sent_at, message_id} — append-only; a later line with the same seq is the update.
// The sent gate's question (hashed into q) is its first four lines plus, with --unit, the line
// `On yes the runner starts: <unit>`; the message ends with
// `Gate <id> · <class> · <nonce> · q=<first 16 hex of sha256(question)>`. class, nonce, q, what
// and unit enter the snapshot from that bot-authored message, never from the row; the message
// must be EXACTLY the 4–5 line question + the fixed trailer + the machine line (a `(delayed
// <n>h|m) ` prefix, Slack's &amp; &lt; &gt;, <url|url> and :octagonal_sign: undone), else the
// gate is void and a forged outbox line is never sent; a receipt edit is exactly one receipt
// line + the question + the machine line. After a hold, an http yes counts only when signed
// later than the hold (the held event's at when the hold is no longer served).
// After a whole-store reconcile an http gate is re-posted by the next poll.
//
// Contract: every --json shape, the http wire shapes, the exit codes and the three grammars
// are templates/gate-contract.schema.json, contract_version 1. A shape change needs a
// contract_version bump and a CHANGELOG line.

import { createHash, createPublicKey, randomBytes, verify as edVerify } from 'node:crypto';
import {
  appendFileSync, chmodSync, closeSync, existsSync, mkdirSync, openSync, readFileSync, readSync, realpathSync, renameSync,
  rmSync, statSync, writeFileSync,
} from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { redact } from './redact.mjs';
import { stateDir, readConfig, roundHeld, ownerWrite } from './runner.mjs';

const SELF = fileURLToPath(import.meta.url);
export const CLASSES = ['decision', 'staging-merge', 'merge', 'deploy', 'spend', 'publish', 'kill', 'scope'];
// L2: production merge, deploy, spend, publish (and kill, scope) stay fired by the owner.
export const OWNER_ONLY = ['merge', 'deploy', 'spend', 'publish', 'kill', 'scope'];
export const CLIENT_DELEGABLE = ['decision', 'staging-merge'];
export const TYPES = ['direction', 'money', 'publish', 'release', 'fact', 'other'];
export const TYPE_OF = { merge: 'release', 'staging-merge': 'release', deploy: 'release', spend: 'money', publish: 'publish', scope: 'direction', kill: 'direction', decision: 'other' };
export const TTL_H = 72;
export const REMIND_H = [24, 48];
export const REACTIONS = { white_check_mark: 'yes', x: 'no', raised_hand: 'hold' };
const HOUR = 3600000;
const DELAYED_MS = 5 * 60000;
const HOSTS = { slack: 'https://slack.com', telegram: 'https://api.telegram.org' };
export const CONTRACT_VERSION = 1;
export const CHOICES = ['yes', 'no', 'hold'];
const KEY_ID_RE = /^[A-Za-z0-9._-]{1,64}$/;
const B64URL_RE = /^[A-Za-z0-9_-]+$/;
const NAME_RE = /^[A-Za-z0-9._:-]{1,64}$/;
const ANSWERER_RE = /^(owner|rule|agent:[a-z0-9][a-z0-9-]{0,39})$/;
const POLICY_FILE = '.claude/gate-policy.json';
const SEP = ' · ';
export const ID_RE = /^G-[a-z0-9-]{1,24}-[0-9a-f]{8}$/;
export const UNIT_RE = /^\/agentic-workflow:[a-z][a-z-]*( [A-Za-z0-9._:-]+){0,3}$/;
const ENV_NAME_RE = /^[A-Z_][A-Z0-9_]{0,63}$/;
const MACHINE_RE = /^Gate (G-[a-z0-9-]+-[0-9a-f]{8}) · ([a-z-]+) · ([0-9a-f]{32}) · q=([0-9a-f]{16})$/;

export class GateError extends Error { constructor(code, msg) { super(msg); this.code = code; } }

const sha = (s) => createHash('sha256').update(s).digest('hex');
const utcSec = (ms) => `${new Date(ms).toISOString().slice(0, 19)}Z`;
const utcMin = (ms) => new Date(ms).toISOString().slice(11, 16);
// Characters that can hide, reorder, split or pad what the owner reads (S5 B1r, S5-fix H1):
// controls, every Default_Ignorable code point (zero-width, bidi, variation selectors, tag
// characters, U+034F, U+3164, U+115F/U+1160, U+FFA0, …) and the blank fillers that render as
// empty space (no-break / en / em / ideographic spaces, U+2800 braille blank, …).
const HIDING_SRC = '[\\p{Cc}\\p{Default_Ignorable_Code_Point}\\u00a0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u2800\\u3000]';
const HIDING_RE = new RegExp(HIDING_SRC, 'u');
const HIDING_G = new RegExp(HIDING_SRC, 'gu');
// The blank fillers become one ordinary space in oneLine (the rest of HIDING is deleted).
const BLANK_G = /[\u00a0\u1680\u2000-\u200a\u202f\u205f\u2800\u3000\u3164\u115f\u1160\uffa0]/gu;
const oneLine = (s, max = 200) => String(s ?? '').replace(/[\r\n]+/g, ' ').replace(BLANK_G, ' ').replace(HIDING_G, '').replace(/ {3,}/g, ' ').replace(/"/g, "'").replace(/ · /g, ' - ')
  .replace(/\|/g, '/').trim().slice(0, max);
const stripDot = (s) => String(s).replace(/[.\s]+$/, '');
const ageText = (ms) => (ms >= HOUR ? `${Math.floor(ms / HOUR)}h` : `${Math.max(1, Math.floor(ms / 60000))}m`);
function write0600(p, text) { writeFileSync(p, text, { mode: 0o600 }); chmodSync(p, 0o600); }
function append0600(p, text) { appendFileSync(p, text, { mode: 0o600 }); chmodSync(p, 0o600); }
// N1: an append-only JSONL file whose last line has no newline (a fragment a round left)
// would glue the next line onto it, where no reader sees it. Start a fresh line first.
function endsMidLine(p) {
  let fd;
  try {
    fd = openSync(p, 'r');
    const size = statSync(p).size;
    if (!size) return false;
    const b = Buffer.alloc(1);
    readSync(fd, b, 0, 1, size - 1);
    return b[0] !== 0x0a;
  } catch { return false; } finally { if (fd !== undefined) closeSync(fd); }
}
function appendLine(p, line) { append0600(p, `${endsMidLine(p) ? '\n' : ''}${line}\n`); }
function writeAtomic(file, text) {
  mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp.${process.pid}.${randomBytes(4).toString('hex')}`;
  writeFileSync(tmp, text, { flag: 'wx' });
  renameSync(tmp, file);
}
const readText = (p) => { try { return readFileSync(p, 'utf8'); } catch { return null; } };

// ── files ──────────────────────────────────────────────────────────────────
const rowsPath = (cwd) => path.join(cwd, '.plans/pending-gates.md');
const logPath = (cwd) => path.join(cwd, 'docs/product/decision-log.md');
const storePath = (sd) => path.join(sd, 'answers.jsonl');
const outboxPath = (sd) => path.join(sd, 'outbox.jsonl');
const offsetPath = (sd) => path.join(sd, 'telegram.offset');
export const tamperedPath = (sd) => path.join(sd, 'TAMPERED');

// ── the row (a projection; a pointer at first sight; never trusted after) ──
export function rowLine(g) {
  const f = (v) => (v == null || v === '' ? '-' : String(v));
  return `- ${g.id}${SEP}${g.class || '-'}${SEP}type=${f(g.type)}${SEP}state=${g.state}${SEP}asked=${f(g.asked)}${SEP}ttl=${TTL_H}h`
    + `${SEP}route=${f(g.route)}${SEP}answer=${f(g.answer)}${SEP}answerer=${answererText(g.answerer)}${SEP}source=${f(g.source)}${SEP}proof=${f(g.proof)}`
    + `${SEP}nonce=${f(g.nonce)}${SEP}msg=${g.msgs && g.msgs.length ? g.msgs.join(',') : '-'}${SEP}predicted=${f(g.predicted)}`
    + `${SEP}predictor=${f(g.predictor)}${SEP}unit="${oneLine(g.unit || '')}"${SEP}what="${oneLine(g.what || '')}"`;
}
// `owner`, or `owner (policy <x> not enabled in this version)` (AC-37) — never anything else.
const ANSWERER_NOTE_RE = /^owner \(policy (rule|agent:[a-z0-9][a-z0-9-]{0,39}) not enabled in this version\)$/;
const answererText = (a) => (a && ANSWERER_NOTE_RE.test(a) ? a : 'owner');
// A shadow prediction read back from the child-writable row: only these shapes pass.
const predOk = (p, by) => (CHOICES.includes(p) && NAME_RE.test(by || '') ? { predicted: p, predictor: by } : { predicted: null, predictor: null });
export function parseRow(line) {
  if (!line.startsWith('- ')) return null;
  const parts = line.slice(2).split(SEP);
  const o = { id: parts[0].trim(), class: (parts[1] || '').trim() };
  for (const p of parts.slice(2)) { const m = p.match(/^([a-z]+)=(.*)$/); if (m) o[m[1]] = m[2].replace(/^"(.*)"$/, '$1'); }
  o.msgs = o.msg && o.msg !== '-' ? o.msg.split(',').filter(Boolean) : [];
  return o;
}
function readRows(cwd) {
  const t = readText(rowsPath(cwd));
  return t == null ? [] : t.split('\n').map(parseRow).filter(Boolean);
}
// Every `- ` line in pending-gates.md is a gate row (an unparsable one blocks: fail closed).
export function gateRows(cwd) { return readRows(cwd).length; }
function appendRow(cwd, line) {
  const p = rowsPath(cwd);
  mkdirSync(path.dirname(p), { recursive: true });
  const t = readText(p);
  const head = t == null ? '# Pending gates\n\n_Projections of the answer store — `gate.mjs poll` rewrites them; an edit answers nothing._\n\n' : (t.endsWith('\n') || t === '' ? '' : '\n');
  appendFileSync(p, `${head}${line}\n`);
}
function rewriteRows(cwd, fn) {
  const p = rowsPath(cwd);
  const t = readText(p);
  if (t == null) return;
  const out = t.split('\n').map((l) => { const r = parseRow(l); if (!r) return l; const n = fn(r); return n == null ? l : n; }).join('\n');
  if (out !== t) writeAtomic(p, out);
}

// ── the answer store ───────────────────────────────────────────────────────
export function readStore(sd) {
  const t = readText(storePath(sd));
  if (!t) return [];
  const out = [];
  let off = 0;
  t.split('\n').forEach((raw, i, arr) => {
    const bytes = Buffer.byteLength(raw) + (i < arr.length - 1 ? 1 : 0);
    if (raw !== '' || i < arr.length - 1) {
      let ev = null;
      try { ev = JSON.parse(raw); } catch { ev = null; }
      if (ev !== null && (typeof ev !== 'object' || Array.isArray(ev))) ev = null;
      if (raw !== '') out.push({ n: i + 1, off, ev });
    }
    off += bytes;
  });
  return out;
}
const appendEvent = (sd, ev) => appendLine(storePath(sd), JSON.stringify(ev));

// The gates as the store says (and only as the store says).
export function project(entries) {
  // A void may target only an EARLIER line, and a void that is itself voided
  // counts for nothing (ckpt-s4 B2: reconcile voids every void after the
  // baseline, so a forged void can neither hide a gate nor erase an answer).
  // Walk newest first: a void is effective unless an effective later void targets it.
  const voidLines = new Set();
  const voidGates = new Map();
  for (const { n, ev } of [...entries].reverse()) {
    if (!ev || ev.event !== 'void' || voidLines.has(n)) continue;
    if (Number.isInteger(ev.line)) { if (ev.line < n) voidLines.add(ev.line); } else if (typeof ev.id === 'string' && !voidGates.has(ev.id)) voidGates.set(ev.id, ev.why || 'void');
  }
  const gates = new Map();
  const usedMsgs = new Map();
  for (const { n, ev } of entries) {
    if (!ev || voidLines.has(n) || ev.event === 'void' || typeof ev.id !== 'string') continue;
    let g = gates.get(ev.id);
    if (ev.event === 'opened') {
      const msgs = Array.isArray(ev.msgs) ? ev.msgs.filter((m) => typeof m === 'string') : [];
      if (!g) {
        g = { id: ev.id, at: ev.at, class: ev.class ?? null, type: ev.type ?? null, answerer: ev.answerer ?? null, nonce: ev.nonce ?? null, q: ev.q ?? null, msgs: [], unit: ev.q != null ? ev.unit ?? null : null, what: ev.q != null ? ev.what ?? null : null, route: ev.route ?? null, asked: ev.asked ?? null, state: 'open', n };
        gates.set(ev.id, g);
      } else {
        // ckpt-s4b B2: unit / what / type / answerer come only from the event that binds q.
        const binds = ev.q != null && (g.q == null || g.q === ev.q);
        for (const k of ['class', 'nonce', 'q']) if (g[k] == null && ev[k] != null) g[k] = ev[k];
        if (binds) for (const k of ['type', 'answerer', 'unit', 'what']) if (g[k] == null && ev[k] != null) g[k] = ev[k];
      }
      for (const m of msgs) { if (!usedMsgs.has(m)) usedMsgs.set(m, ev.id); if (usedMsgs.get(m) === ev.id && !g.msgs.includes(m)) g.msgs.push(m); }
      continue;
    }
    if (!g) continue;
    if (ev.event === 'held' && g.state === 'open' && g.nonce) { g.state = 'hold'; g.held = { ...ev, n }; }
    else if (ev.event === 'answered' && (g.state === 'open' || g.state === 'hold') && g.nonce) { g.state = 'answered'; g.answered = { ...ev, n }; }
    else if (ev.event === 'acted' && g.state === 'answered' && !g.acted) g.acted = { ...ev, n };
    else if (ev.event === 'expired' && g.state === 'open') { g.state = 'closed-expired'; g.expired = { ...ev, n }; }
  }
  for (const [id, why] of voidGates) {
    const g = gates.get(id);
    if (g) { g.state = 'void'; g.void = why; } else gates.set(id, { id, state: 'void', void: why, msgs: [] });
  }
  return { gates, usedMsgs, voidLines };
}

// What the runner reads (no network, no write): blocking gates and unacted answers.
// A row the store has not seen yet BLOCKS (fail closed); only the store answers.
export function gateView(cwd, sd = stateDir(cwd)) {
  const { gates } = project(readStore(sd));
  const blocking = [];
  const seen = new Set();
  for (const r of readRows(cwd)) {
    if (seen.has(r.id)) continue;
    seen.add(r.id);
    if (!gates.has(r.id)) blocking.push({ id: r.id, state: 'unseen', what: r.what || '', at: null });
  }
  for (const g of gates.values()) if (g.state === 'open' || g.state === 'hold') blocking.push(g);
  const answered = [...gates.values()].filter((g) => g.state === 'answered' && !g.acted).sort((a, b) => a.answered.n - b.answered.n);
  return { blocking, answered, gates };
}

// The runner calls this in `begin`, under its own lock, before the digest snapshot.
export function markActed(cwd, id, round, now = Date.now(), sd = stateDir(cwd)) {
  appendEvent(sd, { event: 'acted', id, at: utcSec(now), round });
}

// ── outbox ─────────────────────────────────────────────────────────────────
function readOutbox(sd) {
  const t = readText(outboxPath(sd));
  const bySeq = new Map();
  if (t) for (const l of t.split('\n')) { if (!l) continue; try { const o = JSON.parse(l); if (Number.isInteger(o.seq)) bySeq.set(o.seq, { ...(bySeq.get(o.seq) || {}), ...o }); } catch { /* skip */ } }
  return [...bySeq.values()].sort((a, b) => a.seq - b.seq);
}
function outboxAdd(sd, o, now) {
  const all = readOutbox(sd);
  const seq = (all.length ? all[all.length - 1].seq : 0) + 1;
  const line = { seq, at: utcSec(now), id: o.id, channel: o.channel ?? null, kind: o.kind, text: o.text, question: o.kind === 'gate' ? o.question : null, sent_at: null, message_id: null };
  appendLine(outboxPath(sd), JSON.stringify(line));
  return line;
}
const outboxUpdate = (sd, line) => appendLine(outboxPath(sd), JSON.stringify(line));
// A receipt / hint is sent at most once per gate + text (replies are re-read every poll).
function outboxOnce(sd, o, now) {
  if (readOutbox(sd).some((l) => l.id === o.id && l.kind === o.kind && l.text === o.text && l.channel === (o.channel ?? null))) return null;
  return outboxAdd(sd, o, now);
}

// ── alerts (appended like runner.mjs alert(); delivery is S4b's) ───────────
function alert(sd, body, now, env = process.env) { appendLine(path.join(sd, 'alerts.log'), redact(`alert: ${utcSec(now)} ${body}`, env).replace(/[\r\n]+/g, ' ')); }
function alertOnce(sd, key, body, now, env) {
  const t = readText(path.join(sd, 'alerts.log')) || '';
  if (t.includes(key)) return;
  alert(sd, body, now, env);
}

// ── config ─────────────────────────────────────────────────────────────────
export function approverOf(cfg) {
  const a = cfg.approver || {};
  if (typeof a !== 'object' || Array.isArray(a)) throw new GateError(1, 'runner.json approver must be an object');
  if ('transport' in a) throw new GateError(1, 'runner.json approver.transport is not read — configure approver.channels[] ({ kind, token_env, chat_env, route })');
  const route = a.route || 'owner';
  if (!['owner', 'client'].includes(route)) throw new GateError(1, `approver.route must be owner or client, got ${route}`);
  const channels = a.channels == null ? [] : a.channels;
  if (!Array.isArray(channels)) throw new GateError(1, 'approver.channels must be an array');
  channels.forEach((c, i) => {
    if (!c || typeof c !== 'object') throw new GateError(1, `approver.channels[${i}] must be an object`);
    if (!Object.prototype.hasOwnProperty.call(CHANNELS, c.kind)) throw new GateError(1, `approver.channels[${i}].kind must be one of ${Object.keys(CHANNELS).join(', ')}`);
    const envKeys = c.kind === 'http' ? ['url_env', 'token_env'] : ['token_env', 'chat_env'];
    for (const k of envKeys) if (!ENV_NAME_RE.test(String(c[k] || ''))) throw new GateError(1, `approver.channels[${i}].${k} must be an env var NAME (never a value)`);
    if (!['owner', 'client'].includes(c.route)) throw new GateError(1, `approver.channels[${i}].route must be owner or client`);
    const allowed = c.kind === 'http' ? ['kind', 'route', 'url_env', 'token_env', 'owner_keys', 'client_keys'] : ['kind', 'route', 'token_env', 'chat_env'];
    const extra = Object.keys(c).filter((k) => !allowed.includes(k));
    if (extra.length) throw new GateError(1, `approver.channels[${i}] has unknown key(s) ${extra.join(', ')} (a ${c.kind} channel takes ${allowed.join(', ')})`);
    if (c.kind === 'http') {
      const seen = new Set();
      for (const list of ['owner_keys', 'client_keys']) {
        const v = c[list] == null ? [] : c[list];
        if (!Array.isArray(v)) throw new GateError(1, `approver.channels[${i}].${list} must be an array of { id, ed25519 }`);
        v.forEach((k, j) => {
          const at = `approver.channels[${i}].${list}[${j}]`;
          if (!k || typeof k !== 'object' || Object.keys(k).some((x) => x !== 'id' && x !== 'ed25519')) throw new GateError(1, `${at} must be exactly { id, ed25519 }`);
          if (!KEY_ID_RE.test(String(k.id || ''))) throw new GateError(1, `${at}.id must match ${KEY_ID_RE.source}`);
          if (seen.has(k.id)) throw new GateError(1, `${at}.id ${k.id} is listed twice`);
          seen.add(k.id);
          publicKeyOf(k.ed25519, at);
        });
      }
      if (!seen.size) throw new GateError(1, `approver.channels[${i}] (http) lists no key — nothing could ever answer on it`);
    }
  });
  const ids = (k) => { const v = a[k] == null ? [] : a[k]; if (!Array.isArray(v) || v.some((x) => typeof x !== 'string' || !x)) throw new GateError(1, `approver.${k} must be an array of ids`); return v; };
  const clientMay = ids('client_may');
  const bad = clientMay.filter((c) => !CLIENT_DELEGABLE.includes(c));
  if (bad.length) throw new GateError(1, `approver.client_may may list only ${CLIENT_DELEGABLE.join(', ')} (L2) — not ${bad.join(', ')}`);
  return { route, channels, owner_ids: ids('owner_ids'), client_ids: ids('client_ids'), client_may: clientMay };
}
// ── policy (AC-37): owner-written, read and recorded, never executed in v1 ──
// .claude/gate-policy.json: { "<type>": { "answerer": "owner"|"rule"|"agent:<name>",
// "limits": {…}, "rules": […] } }. limits / rules are reserved and opaque: stored and
// shown, never read inside. No file / no entry → owner.
export function readPolicy(cwd) {
  const p = path.join(cwd, POLICY_FILE);
  const t = readText(p);
  if (t == null) return { file: null, types: {} };
  let o;
  try { o = JSON.parse(t); } catch (e) { throw new GateError(1, `${POLICY_FILE} is not valid JSON (${oneLine(e.message, 80)})`); }
  return { file: POLICY_FILE, types: validatePolicy(o) };
}
export function validatePolicy(o) {
  if (!o || typeof o !== 'object' || Array.isArray(o)) throw new GateError(1, `${POLICY_FILE} must be an object keyed by gate type`);
  const types = {};
  for (const [k, e] of Object.entries(o)) {
    if (k === '$schema' || k === '$comment') { if (typeof e !== 'string') throw new GateError(1, `${POLICY_FILE} ${k} must be a string`); continue; }
    if (!TYPES.includes(k)) throw new GateError(1, `${POLICY_FILE}: unknown type ${oneLine(k, 30)} (types: ${TYPES.join(', ')})`);
    if (!e || typeof e !== 'object' || Array.isArray(e)) throw new GateError(1, `${POLICY_FILE}.${k} must be an object`);
    const bad = Object.keys(e).filter((x) => !['answerer', 'limits', 'rules'].includes(x));
    if (bad.length) throw new GateError(1, `${POLICY_FILE}.${k} has unknown key(s) ${bad.join(', ')}`);
    if (!ANSWERER_RE.test(String(e.answerer || ''))) throw new GateError(1, `${POLICY_FILE}.${k}.answerer must be owner, rule or agent:<name>`);
    if (e.limits != null && (typeof e.limits !== 'object' || Array.isArray(e.limits))) throw new GateError(1, `${POLICY_FILE}.${k}.limits must be an object (reserved; its shape is not part of contract version 1)`);
    if (e.rules != null && !Array.isArray(e.rules)) throw new GateError(1, `${POLICY_FILE}.${k}.rules must be an array (reserved; its shape is not part of contract version 1)`);
    types[k] = { answerer: e.answerer, limits: e.limits ?? null, rules: e.rules ?? null };
  }
  return types;
}
// → { answerer: 'owner' | 'owner (policy <x> not enabled in this version)', configured }.
// A non-owner entry on an L2 class is a validation error: a policy can never lift L2.
export function resolveAnswerer(type, cls, policy) {
  const e = policy && policy.types ? policy.types[type] : null;
  const configured = e ? e.answerer : 'owner';
  if (configured === 'owner') return { answerer: 'owner', configured };
  if (OWNER_ONLY.includes(cls)) throw new GateError(1, `${POLICY_FILE}: type ${type} names answerer ${configured}, but a ${cls} gate is owner-only (L2: merge, deploy, spend, publish, kill and scope stay the owner's) — fix the policy; nothing was written`);
  return { answerer: `owner (policy ${configured} not enabled in this version)`, configured };
}
export function policyShow(cwd) {
  const pol = readPolicy(cwd);
  const types = TYPES.map((type) => {
    const e = pol.types[type] || null;
    const configured = e ? e.answerer : 'owner';
    const classes = CLASSES.filter((c) => TYPE_OF[c] === type);
    return { type, configured, answerer: configured === 'owner' ? 'owner' : `owner (policy ${configured} not enabled in this version)`,
      owner_only_classes: classes.filter((c) => OWNER_ONLY.includes(c)), limits: e ? e.limits : null, rules: e ? e.rules : null };
  });
  return { contract_version: CONTRACT_VERSION, file: pol.file, types };
}
export function policyLines(cwd) {
  const s = policyShow(cwd);
  return [`gate policy (${s.file || 'no .claude/gate-policy.json — every type: owner'}); v1 never auto-answers:`,
    ...s.types.map((t) => `  ${t.type}: ${t.answerer}${t.owner_only_classes.length && t.configured !== 'owner' ? ` — refused for ${t.owner_only_classes.join(', ')} gates (L2)` : ''}${t.limits ? ` · limits ${JSON.stringify(t.limits)}` : ''}${t.rules ? ` · rules ${JSON.stringify(t.rules)}` : ''}`)];
}
// The http channels' key ids and public keys (not secrets) — what resume shows after a tamper (G2).
export function keyLines(cwd) {
  let ap;
  try { ({ ap } = loadApprover(cwd)); } catch (e) { return [`  http keys: runner.json approver is invalid (${e.message})`]; }
  const out = [];
  for (const c of ap.channels.filter((x) => x.kind === 'http')) {
    for (const list of ['owner_keys', 'client_keys']) for (const k of c[list] || []) out.push(`  http:${c.url_env} ${list === 'owner_keys' ? 'owner' : 'client'} key ${k.id}: ${k.ed25519}`);
  }
  return out;
}

function loadApprover(cwd) {
  let cfg;
  try { cfg = readConfig(cwd); } catch (e) { throw new GateError(1, e.message); }
  return { cfg, ap: approverOf(cfg) };
}
// A public key = the raw 32-byte Ed25519 key in base64url without padding (JWK `x`).
export function publicKeyOf(x, at = 'key') {
  if (typeof x !== 'string' || !B64URL_RE.test(x) || Buffer.from(x, 'base64url').length !== 32) throw new GateError(1, `${at}.ed25519 must be a raw 32-byte Ed25519 public key in base64url without padding (43 characters)`);
  try { return createPublicKey({ key: { kty: 'OKP', crv: 'Ed25519', x }, format: 'jwk' }); } catch { throw new GateError(1, `${at}.ed25519 is not a valid Ed25519 public key`); }
}
function bindChannels(ap, { env, baseUrl, fetchImpl }) {
  return ap.channels.map((c) => {
    if (c.kind === 'http') {
      const url = env[c.url_env] || '';
      const keys = (list) => (c[list] || []).map((k) => ({ id: k.id, ed25519: k.ed25519, key: publicKeyOf(k.ed25519) }));
      // The URL comes from the env NAME the owner configured; only a harness passes baseUrl.
      return { kind: 'http', route: c.route, chat: c.url_env, token: env[c.token_env] || '', token_env: c.token_env, url_env: c.url_env, name: `http:${c.url_env}`,
        base: baseUrl || (/^https:\/\/[^\s]+$/.test(url) ? url.replace(/\/+$/, '') : ''), urlSet: !!url, fetch: fetchImpl, impl: CHANNELS.http, cache: {}, owner_keys: keys('owner_keys'), client_keys: keys('client_keys') };
    }
    const chat = env[c.chat_env] || '';
    return { kind: c.kind, route: c.route, chat, token: env[c.token_env] || '', token_env: c.token_env, chat_env: c.chat_env, name: `${c.kind}:${chat || `?${c.chat_env}`}`,
      base: baseUrl || HOSTS[c.kind], fetch: fetchImpl, impl: CHANNELS[c.kind], cache: {} };
  });
}
// S5: every configured channel token is scrubbed by value, whatever its env NAME (redact.mjs
// keys its exact-value scrub on names matching TOKEN|SECRET|KEY|…; a token_env may not).
const withTokens = (env, chans) => ({ ...env, ...Object.fromEntries(chans.filter((c) => c.token).map((c, i) => [`AW_CHANNEL_TOKEN_${i}`, c.token])) });
const refChannel = (ref) => ref.slice(0, ref.indexOf('/')); // slack:C1/123.4 → slack:C1
const refMid = (ref) => ref.slice(ref.indexOf(':') + 1); // slack:C1/123.4 → C1/123.4

// ── the channel interface { name, send, fetchReplies, verify, receipt } ────
// verify(reply) returns { user, proof } or nothing; a reply without a proof is never an answer.
// The registry is a plain object: S4b adds `http` without touching poll.
async function call(c, method, url, init) {
  if (!c.token) throw new Error(`${c.kind}: ${c.token_env} is not set`);
  if (!c.chat) throw new Error(`${c.kind}: ${c.chat_env} is not set`);
  let res;
  try { res = await c.fetch(url, { ...init, signal: AbortSignal.timeout(10000) }); } catch { throw new Error(`${c.kind} ${method}: unreachable`); }
  let j;
  try { j = await res.json(); } catch { throw new Error(`${c.kind} ${method}: non-JSON reply (HTTP ${res.status})`); }
  if (!j || !j.ok) throw new Error(`${c.kind} ${method}: ${oneLine(j && (j.error || j.description) || `HTTP ${res.status}`, 80)}`);
  return j;
}
const slackGet = (c, method, q) => call(c, method, `${c.base}/api/${method}?${new URLSearchParams(q)}`, { method: 'GET', headers: { authorization: `Bearer ${c.token}` } });
const slackPost = (c, method, body) => call(c, method, `${c.base}/api/${method}`, { method: 'POST', headers: { authorization: `Bearer ${c.token}`, 'content-type': 'application/json; charset=utf-8' }, body: JSON.stringify(body) });
const tg = (c, method, body) => call(c, method, `${c.base}/bot${c.token}/${method}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

export const CHANNELS = {
  slack: {
    name: 'slack',
    async send(c, text, { thread = null } = {}) {
      const r = await slackPost(c, 'chat.postMessage', { channel: c.chat, text, ...(thread ? { thread_ts: thread } : {}) });
      return `${r.channel || c.chat}/${r.ts}`;
    },
    async fetchReplies(c, mids) {
      if (!c.cache.me) { const r = await slackPost(c, 'auth.test', {}); c.cache.me = { user: r.user_id || null, bot: r.bot_id || null }; }
      const me = c.cache.me;
      const mine = (m) => (me.bot && m.bot_id === me.bot) || (me.user && m.user === me.user);
      const parents = new Map();
      const replies = [];
      for (const mid of mids) {
        const [chat, ts] = mid.split('/');
        const r = await slackGet(c, 'conversations.replies', { channel: chat, ts, limit: '200' });
        const msgs = Array.isArray(r.messages) ? r.messages : [];
        const parent = msgs.find((m) => m.ts === ts);
        parents.set(mid, parent ? { text: String(parent.text || ''), bot: !!mine(parent) } : null);
        for (const m of msgs) if (m.ts !== ts && !mine(m)) replies.push({ mid, reply_id: `${chat}/${m.ts}`, user: m.user || null, bot_id: m.bot_id || null, text: String(m.text || ''), ts: Number(m.ts) || 0 });
        const rx = await slackGet(c, 'reactions.get', { channel: chat, timestamp: ts, full: 'true' });
        for (const x of (rx.message && Array.isArray(rx.message.reactions) ? rx.message.reactions : [])) {
          if (!REACTIONS[x.name]) continue;
          for (const u of (Array.isArray(x.users) ? x.users : [])) replies.push({ mid, reply_id: `${mid}#${x.name}:${u}`, user: u, bot_id: null, answer: REACTIONS[x.name], ts: Number.MAX_SAFE_INTEGER, untimed: true });
        }
      }
      return { parents, replies };
    },
    verify(reply) {
      return reply && !reply.bot_id && /^[UW][A-Z0-9]{2,}$/.test(String(reply.user || '')) ? { user: reply.user, proof: `channel-identity:${reply.user}` } : null;
    },
    async receipt(c, mid, text) { const [chat, ts] = mid.split('/'); await slackPost(c, 'chat.update', { channel: chat, ts, text }); },
  },
  telegram: {
    name: 'telegram',
    async send(c, text, { thread = null, gateId = null } = {}) {
      const body = { chat_id: c.chat, text, ...(thread ? { reply_to_message_id: Number(thread) } : {}) };
      if (gateId) body.reply_markup = { inline_keyboard: [[{ text: 'Yes', callback_data: `yes:${gateId}` }, { text: 'No', callback_data: `no:${gateId}` }, { text: 'Hold', callback_data: `hold:${gateId}` }]] };
      const r = await tg(c, 'sendMessage', body);
      return `${r.result.chat && r.result.chat.id != null ? r.result.chat.id : c.chat}/${r.result.message_id}`;
    },
    // One getUpdates per poll (the Bot API keeps an update ≤ 24 h and drops it once a higher
    // offset is confirmed): poll writes telegram.offset only AFTER the answers are in the store.
    async fetchReplies(c, mids, ctx) {
      if (!c.cache.me) { const r = await tg(c, 'getMe', {}); c.cache.me = r.result && r.result.id; }
      if (!c.cache.updates) {
        const offset = Number((readText(offsetPath(ctx.sd)) || '0').trim()) || 0;
        const r = await tg(c, 'getUpdates', { offset, timeout: 0, allowed_updates: ['message', 'callback_query'] });
        c.cache.updates = Array.isArray(r.result) ? r.result : [];
        for (const u of c.cache.updates) if (Number.isInteger(u.update_id)) ctx.tgMax = Math.max(ctx.tgMax ?? -1, u.update_id);
      }
      const parents = new Map();
      const replies = [];
      const pm = (m) => ({ text: String((m && (m.text || m.caption)) || ''), bot: !!(m && m.from && m.from.id === c.cache.me) });
      for (const u of c.cache.updates) {
        const m = u.message;
        if (m && m.reply_to_message && m.chat) {
          const mid = `${m.chat.id}/${m.reply_to_message.message_id}`;
          if (!mids.includes(mid)) continue;
          if (!parents.has(mid)) parents.set(mid, pm(m.reply_to_message));
          replies.push({ mid, reply_id: `${m.chat.id}/${m.message_id}`, user: m.from ? String(m.from.id) : null, is_bot: !!(m.from && m.from.is_bot), text: String(m.text || ''), ts: u.update_id });
        }
        const q = u.callback_query;
        if (q && q.message && q.message.chat) {
          const mid = `${q.message.chat.id}/${q.message.message_id}`;
          if (!mids.includes(mid)) continue;
          if (!parents.has(mid)) parents.set(mid, pm(q.message));
          replies.push({ mid, reply_id: `cb:${q.id}`, user: q.from ? String(q.from.id) : null, is_bot: !!(q.from && q.from.is_bot), data: String(q.data || ''), ts: u.update_id });
        }
      }
      return { parents, replies };
    },
    verify(reply) {
      return reply && !reply.is_bot && /^\d{1,20}$/.test(String(reply.user || '')) ? { user: String(reply.user), proof: `channel-identity:${reply.user}` } : null;
    },
    async receipt(c, mid, text) { const [chat, id] = mid.split('/'); await tg(c, 'editMessageText', { chat_id: chat, message_id: Number(id), text }); },
  },
  // AC-38: a generic server channel. The server carries bytes; it never says who answered —
  // an answer counts only with an Ed25519 signature by a key listed in runner.json over
  // JSON.stringify([id, nonce, class, q, answer, reason, answered_at]), where id, nonce,
  // class and q come from the `opened` snapshot (what poll posted), never from the body.
  http: {
    name: 'http',
    selfBound: true, // bound by the signature, not by a re-read message
    alerts: false, // no alert wire shape: alerts go to the Slack / Telegram owner channels
    edits: false, // no message to edit: the outbox receipt is the one POST /gates/<id>/receipt
    async send(c, text, { kind = 'gate', id = null, question = null } = {}) {
      if (kind === 'gate') {
        const ml = machineLine(text);
        if (!ml || typeof question !== 'string') throw new Error('http: a gate line without its machine line or question');
        await httpCall(c, 'POST', '/gates', { id: ml.id, class: ml.cls, nonce: ml.nonce, q: sha(question), question, text, choices: CHOICES });
        return `${c.chat}/${ml.id}`;
      }
      if (!id || !ID_RE.test(id)) throw new Error(`http: a ${kind} line carries no gate id`);
      await httpCall(c, 'POST', `/gates/${id}/receipt`, { id, kind, text });
      return `${c.chat}/${id}`;
    },
    async fetchReplies(c, mids, ctx) {
      const parents = new Map();
      const replies = [];
      const sent = readOutbox(ctx.sd);
      for (const mid of mids) {
        const id = mid.slice(mid.indexOf('/') + 1);
        if (!ID_RE.test(id)) continue;
        const l = [...sent].reverse().find((x) => x.kind === 'gate' && x.message_id === `http:${mid}`);
        parents.set(mid, l ? { text: String(l.text || ''), bot: true } : null);
        const arr = await httpCall(c, 'GET', `/gates/${id}/answers`);
        if (!Array.isArray(arr)) throw new Error('http GET answers: not a JSON array');
        for (const a of arr.slice(0, 200)) {
          if (!a || typeof a !== 'object' || Array.isArray(a)) continue;
          const word = CHOICES.includes(a.answer) ? a.answer : undefined;
          replies.push({ mid, reply_id: `${mid}#${sha(JSON.stringify([a.key_id, a.answer, a.reason, a.answered_at, a.signature])).slice(0, 16)}`,
            user: typeof a.key_id === 'string' ? a.key_id : null, answer: word, text: word ? undefined : String(a.answer ?? ''),
            reason: typeof a.reason === 'string' ? a.reason : '', http: a, ts: Date.parse(a.answered_at) || 0 });
        }
      }
      return { parents, replies };
    },
    verify(reply, { g = null, c = null } = {}) {
      const a = reply && reply.http;
      if (!a || !g || !c || !g.id || !g.class || !g.nonce || !g.q) return null;
      if (typeof a.key_id !== 'string' || typeof a.signature !== 'string' || typeof a.answer !== 'string' || typeof a.answered_at !== 'string') return null;
      if (!ISO_UTC_RE.test(a.answered_at) || Number.isNaN(Date.parse(a.answered_at))) return null; // ISO-8601 UTC as signed
      if (a.reason != null && typeof a.reason !== 'string') return null;
      const owner = c.owner_keys.find((k) => k.id === a.key_id);
      const k = owner || c.client_keys.find((x) => x.id === a.key_id);
      if (!k || !B64URL_RE.test(a.signature)) return null;
      const sig = Buffer.from(a.signature, 'base64url');
      if (sig.length !== 64) return null;
      const bytes = Buffer.from(JSON.stringify([g.id, g.nonce, g.class, g.q, a.answer, a.reason ?? '', a.answered_at]), 'utf8');
      let ok = false;
      try { ok = edVerify(null, bytes, k.key, sig); } catch { ok = false; }
      return ok ? { user: k.id, proof: `signature:${k.id}`, keyRole: owner ? 'owner' : 'client' } : null;
    },
    async receipt(c, mid, text) { const id = mid.slice(mid.indexOf('/') + 1); await httpCall(c, 'POST', `/gates/${id}/receipt`, { id, kind: 'receipt', text }); },
  },
};
async function httpCall(c, method, p, body = null) {
  if (!c.token) throw new Error(`http: ${c.token_env} is not set`);
  if (!c.base) throw new Error(`http: ${c.url_env} ${c.urlSet ? 'must be one https:// URL' : 'is not set'}`);
  let res;
  try {
    res = await c.fetch(`${c.base}${p}`, { method, headers: { authorization: `Bearer ${c.token}`, ...(body ? { 'content-type': 'application/json; charset=utf-8' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(10000) });
  } catch { throw new Error(`http ${method} ${p.replace(/G-[^/]+/, '<id>')}: unreachable`); }
  if (!res.ok) throw new Error(`http ${method} ${p.replace(/G-[^/]+/, '<id>')}: HTTP ${res.status}`);
  if (method !== 'GET') return null;
  try { return await res.json(); } catch { throw new Error(`http GET ${p.replace(/G-[^/]+/, '<id>')}: non-JSON reply`); }
}

// ── the message ────────────────────────────────────────────────────────────
export function machineLine(text) {
  const lines = String(text || '').split('\n').map((l) => l.trim()).filter(Boolean);
  const m = lines.length ? lines[lines.length - 1].match(MACHINE_RE) : null;
  return m ? { id: m[1], cls: m[2], nonce: m[3], q16: m[4] } : null;
}
export function gateMessage({ project, id, cls, nonce, what, does, yes, no, link, client, unit = null }) {
  const ownerOnly = OWNER_ONLY.includes(cls);
  const l1 = `🛑 ${client ? 'Your project' : project} needs your OK: ${stripDot(what)}.`;
  const l2 = `What it does: ${stripDot(does || what)}.`;
  const l3 = `If you say yes: ${ownerOnly ? `I will wait for you to fire it where it lives${link ? ` (${link})` : ''} — I never do it myself.` : stripDot(yes || 'I go ahead with it') + '.'}`;
  const l4 = `If you say no: ${stripDot(no || 'I leave it and ask you what to change')}.`;
  // M3: the unit a `yes` launches is part of the hashed question, so the snapshot takes it
  // (and `what`) from what the owner saw — never from the child-writable row.
  const qLines = [l1, l2, l3, l4, ...(unit ? [`${UNIT_PREFIX}${unit}`] : [])];
  const question = qLines.join('\n');
  const q = sha(question);
  const text = [...qLines, REPLY_LINE, expiryLine(id, client), `Gate ${id} · ${cls} · ${nonce} · q=${q.slice(0, 16)}`].join('\n');
  return { text, question, q };
}

const UNIT_PREFIX = 'On yes the runner starts: ';
// The fixed trailer gateMessage writes between the question and the machine line (S5 B1r:
// the bound text is EXACTLY question + these + the machine line, nothing before or between).
const REPLY_LINE = 'Reply:  yes   |   no <reason>   |   hold';
const expiryLine = (id, client) => `${client ? 'This question' : `Gate ${id}`} expires in 72h, then I ask again; I never act on silence.`;
// The verified question → { what, unit } (what the owner saw; stripDot form).
export function questionFields(question) {
  const lines = String(question || '').split('\n');
  const m = (lines[0] || '').match(/needs your OK: ([\s\S]*)\.$/);
  const u = lines.find((l) => l.startsWith(UNIT_PREFIX));
  const unit = u ? u.slice(UNIT_PREFIX.length) : null;
  return { what: m ? m[1] : null, unit: unit && UNIT_RE.test(unit) ? unit : null, badUnit: !!u && !(unit && UNIT_RE.test(unit)) };
}
// The row agrees with the verified question (both in stripDot form), or it names why not.
function rowDisagrees(row, f) {
  if (!row) return null;
  if (f.what == null || f.badUnit) return 'its question carries no readable what / unit';
  if (stripDot(oneLine(row.what || '')) !== f.what) return 'the row\'s what differs from the question the owner saw';
  if ((row.unit || '') !== (f.unit || '')) return 'the row\'s unit differs from the question the owner saw';
  return null;
}
export const machineOf = (g) => `Gate ${g.id} · ${g.class} · ${g.nonce} · q=${String(g.q || '').slice(0, 16)}`;
// A receipt edit keeps the machine line LAST (ckpt-s4 advisory): boundOk re-reads it.
// A receipt edit also keeps the hashed question verbatim (B1: the reconcile re-read checks it).
const withMachine = (g, text, question = null) => (g && g.class && g.nonce && g.q ? `${text}${question ? `\n${question}` : ''}\n${machineOf(g)}` : text);
// Slack escapes &, < and > in stored text, may wrap a URL as <url> / <url|url> and may
// return a leading emoji as its :shortcode:; a `(delayed <n>h|m) ` prefix may lead the first
// line (exactly what ageText writes — never a span that could hide lines). canon() is applied
// to BOTH sides (the read-back text and the text gateMessage wrote); the read-back side is
// also tried once entity-unescaped (Slack), so a raw read-back (Telegram, the outbox) and a
// Slack-escaped one both compare against what was written.
const unesc = (t) => String(t || '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const canon = (t) => String(t || '').replace(/^\(delayed \d{1,6}[hm]\) /, '')
  .replace(/<(https:\/\/[^\s<>|]+)(?:\|\1)?>/g, '$1')
  .replace(/^:(octagonal_sign|thread): /gm, (m, k) => `${k === 'thread' ? '🧵' : '🛑'} `)
  .replace(/\s+$/, '');
const shownForms = (text) => [...new Set([canon(text), canon(unesc(text))])];
// The longest line open writes: a 200-character field + its fixed prefix (l1 also carries the
// project name, ≤ 64 more); the owner-only l3 may also carry --link (≤ LINK_MAX more).
const LINE_MAX = 320;
const LINK_MAX = 400;
const lineMax = (x, i) => LINE_MAX + (i === 0 ? 64 : 0) + (i === 2 && x.includes('(https://') ? LINK_MAX : 0);
// The 4–5 line shape gateMessage writes, with no hidden or blank filler and no line long
// enough to push the unit line (line 5) out of sight.
export function questionShaped(question) {
  if (typeof question !== 'string' || question.split('\n').some((x) => HIDING_RE.test(x) || / {3}/.test(x))) return false;
  if (/<[^<>\s|]+\|[^<>]*>/.test(canon(question))) return false; // a link label that is not its url hides the url
  const l = question.split('\n');
  if (l.length < 4 || l.length > 5 || l.some((x, i) => !x.trim() || x.length > lineMax(x, i))) return false;
  return /^🛑 .+ needs your OK: .+\.$/u.test(l[0]) && l[1].startsWith('What it does: ') && l[2].startsWith('If you say yes: ')
    && l[3].startsWith('If you say no: ') && (l.length === 4 || (l[4].startsWith(UNIT_PREFIX) && UNIT_RE.test(l[4].slice(UNIT_PREFIX.length))));
}
const machineText = (ml) => `Gate ${ml.id} · ${ml.cls} · ${ml.nonce} · q=${ml.q16}`;
// ckpt-s4b B1 + S5 B1r: at first bind the shown text is EXACTLY what gateMessage wrote —
// the question, the fixed trailer and the machine line, nothing before or between.
export function showsQuestion(text, question) {
  if (!questionShaped(question)) return false;
  const ml = machineLine(text);
  if (!ml) return false;
  const forms = shownForms(text);
  return [false, true].some((client) => forms.includes(canon([question, REPLY_LINE, expiryLine(ml.id, client), machineText(ml)].join('\n'))));
}
const escRe = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// The one receipt line judge / ttlPass write when they edit a gate message (withMachine).
function receiptLine(line, id) {
  if (line === expiredReceipt(id)) return true;
  return new RegExp(`^🧵 Gate ${escRe(id)} answered: (yes|no|acknowledged \\(a [a-z-]+ gate: fire it yourself where it lives — the agent never does\\)) by [A-Za-z0-9._:-]{1,64} at \\d\\d:\\d\\dZ \\((slack|telegram)\\)\\. Recorded in the ledger\\.$`).test(line);
}
const expiredReceipt = (id) => `🛑 Gate ${id} expired after 72h with no answer. Nothing happened. A new gate asks again when the work needs it.`;
// The reconcile re-read: the message as sent, or as edited — exactly one known receipt line,
// then the question, then the machine line (withMachine), and nothing else.
export function stillShowsQuestion(text, question) {
  if (showsQuestion(text, question)) return true;
  const ml = machineLine(text);
  if (!ml || !questionShaped(question)) return false;
  const rest = canon(`${question}\n${machineText(ml)}`);
  return shownForms(text).some((t) => { const i = t.indexOf('\n'); return i > 0 && receiptLine(t.slice(0, i), ml.id) && t.slice(i + 1) === rest; });
}
// The question whose full sha256 is the snapshot's q (the outbox line poll / open sent).
function questionOfQ(sd, q) {
  if (!q) return null;
  const l = readOutbox(sd).find((x) => x.kind === 'gate' && typeof x.question === 'string' && sha(x.question) === q);
  return l ? l.question : null;
}

function parseArgs(argv) {
  const o = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--json') o.json = true;
    else if (a.startsWith('--')) {
      if (i + 1 >= argv.length || argv[i + 1].startsWith('--')) throw new GateError(1, `${a} needs a value`);
      o[a.slice(2)] = argv[++i];
    } else o._.push(a);
  }
  return o;
}
const slug = (s) => String(s || 'project').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 24) || 'project';

// ── open ───────────────────────────────────────────────────────────────────
export async function open(opts, deps = {}) {
  const { cwd = process.cwd(), baseUrl = null, now = Date.now, env = process.env, fetchImpl = globalThis.fetch } = deps;
  const cls = opts.class;
  if (!CLASSES.includes(cls)) throw new GateError(1, `--class must be one of ${CLASSES.join(', ')}`);
  const what = oneLine(opts.what);
  if (!what) throw new GateError(1, '--what "<one line>" is required');
  if (opts.type != null && !TYPES.includes(opts.type)) throw new GateError(1, `--type must be one of ${TYPES.join(', ')}`);
  if (opts.unit != null && !UNIT_RE.test(opts.unit)) throw new GateError(1, '--unit must be one /agentic-workflow:<command> [args] slash command');
  if (opts.link != null && (!/^https:\/\/[^\s"|]+$/.test(opts.link) || opts.link.length > LINK_MAX || HIDING_RE.test(opts.link))) throw new GateError(1, `--link must be one https URL of at most ${LINK_MAX} characters`);
  const { cfg, ap } = loadApprover(cwd);
  const type = opts.type || TYPE_OF[cls];
  // AC-37: an L2 lift is a validation error — nothing written (no row, no outbox).
  const { answerer } = resolveAnswerer(type, cls, readPolicy(cwd));
  const chans = bindChannels(ap, { env, baseUrl, fetchImpl });
  const targets = chans.filter((c) => c.route === ap.route);
  const owners = chans.filter((c) => c.route === 'owner');
  if (ap.route === 'client' && !owners.length) throw new GateError(1, 'approver.route is client but no channel has route "owner" — the owner copy of every gate and client answer has nowhere to go');
  const t = now();
  const id = `G-${slug(cfg.project)}-${randomBytes(4).toString('hex')}`;
  const nonce = randomBytes(16).toString('hex');
  const msg = gateMessage({ project: cfg.project, id, cls, nonce, what, does: oneLine(opts.does), yes: oneLine(opts.yes), no: oneLine(opts.no), link: opts.link, client: ap.route === 'client', unit: opts.unit || null });
  // S5 B1r: a question that could never bind is a validation error — nothing written.
  if (!questionShaped(msg.question)) throw new GateError(1, `the question would not bind (each line ≤ ${LINE_MAX} characters plus the project name or --link, a readable --what, no link label that hides its url)`);
  // The row BEFORE any send (§12 rule 3): a send that throws leaves the row.
  appendRow(cwd, rowLine({ id, class: cls, type, state: 'open', asked: utcSec(t), route: ap.route, nonce, msgs: [], unit: opts.unit || '', what, answerer }));
  const sd = stateDir(cwd);
  if (!targets.length) {
    outboxAdd(sd, { id, channel: null, kind: 'gate', text: msg.text, question: msg.question }, t);
    return { code: 0, id, sent: [], answerer, line: `gate ${id} open — no channel configured — this gate waits; run /agentic-workflow:connect approver` };
  }
  for (const c of targets) outboxAdd(sd, { id, channel: c.name, kind: 'gate', text: msg.text, question: msg.question }, t);
  if (ap.route === 'client') for (const c of owners) outboxAdd(sd, { id, channel: c.name, kind: 'owner-copy', text: `🧵 ${cfg.project}: gate ${id} went to the client — ${what}.` }, t);
  const ctx = { cwd, sd, cfg, ap, chans, now, env: withTokens(env, chans), snapshot: false, errors: [] };
  // An http gate is posted ONLY by poll (G1): the snapshot is then what was posted.
  const sent = await flush(ctx, { only: id, skipKinds: ['http'] });
  if (sent.length) rewriteRows(cwd, (r) => (r.id === id ? rowLine({ ...r, class: cls, type, state: 'open', msgs: sent.filter((s) => s.kind === 'gate').map((s) => s.ref) }) : null));
  const down = ctx.errors.length ? ` (not sent yet: ${ctx.errors.join('; ')} — poll retries from the outbox)` : '';
  const later = targets.filter((c) => c.kind === 'http').length;
  return { code: 0, id, sent: sent.map((s) => s.ref), answerer, line: redact(`gate ${id} open — asked on ${sent.filter((s) => s.kind === 'gate').length}/${targets.length} channel(s)${later ? ` (${later} http channel(s): the next poll posts it)` : ''}${down}. Record the id in the ledger and END the round.`, ctx.env) };
}

// ── flush (in seq order; nothing after a failed line on the same channel) ──
function gateMsgOn(ctx, id, channelName) {
  const { gates } = project(readStore(ctx.sd));
  const g = gates.get(id);
  const fromRow = (readRows(ctx.cwd).find((r) => r.id === id) || { msgs: [] }).msgs;
  return [...((g && g.msgs) || []), ...fromRow].find((m) => refChannel(m) === channelName) || null;
}
async function flush(ctx, { only = null, skipKinds = [] } = {}) {
  const t = ctx.now();
  const sent = [];
  const down = new Set();
  for (const l of readOutbox(ctx.sd)) {
    if (l.sent_at || (only && l.id !== only)) continue;
    if (l.channel == null) { // a gate opened with no channel: sent once a route channel exists
      const targets = ctx.chans.filter((c) => c.route === ctx.ap.route);
      if (l.kind !== 'gate' || !targets.length || skipKinds.length) continue;
      for (const c of targets) {
        const nl = outboxAdd(ctx.sd, { id: l.id, channel: c.name, kind: 'gate', text: l.text, question: l.question }, Date.parse(l.at) || t);
        const r = await sendLine(ctx, nl, c, down, t);
        if (r) sent.push(r);
      }
      outboxUpdate(ctx.sd, { ...l, sent_at: utcSec(t), message_id: 'expanded' });
      continue;
    }
    const c = ctx.chans.find((x) => x.name === l.channel);
    if (!c || down.has(c.name) || skipKinds.includes(c.kind)) continue;
    const r = await sendLine(ctx, l, c, down, t);
    if (r) sent.push(r);
  }
  return sent;
}
async function sendLine(ctx, l, c, down, t) {
  const age = t - (Date.parse(l.at) || t);
  const text = `${age > DELAYED_MS ? `(delayed ${ageText(age)}) ` : ''}${l.text}`;
  // S5 B1r: a gate line whose text is not exactly its question + trailer is never sent —
  // the owner never sees a question the hash does not cover.
  if (l.kind === 'gate' && !showsQuestion(l.text, l.question)) {
    if (!ctx.snapshot) return null; // open never writes the store: the next poll refuses it
    outboxUpdate(ctx.sd, { ...l, sent_at: utcSec(t), message_id: 'refused' });
    const g = project(readStore(ctx.sd)).gates.get(l.id);
    if (!g || g.class == null) { if (!g || g.state === 'open') voidGate(ctx, l.id, 'its message does not show the question it hashes'); }
    else alertOnce(ctx.sd, `outbox line for ${l.id} disagrees`, `⚠️ ${ctx.cfg.project}: an outbox line for gate ${l.id} does not show its question — it was not sent.`, t, ctx.env);
    return null;
  }
  let thread = null;
  if (l.kind === 'reminder' || l.kind === 'receipt') {
    const ref = gateMsgOn(ctx, l.id, c.name);
    if (ref) thread = refMid(ref).split('/')[1];
  }
  let mid;
  try { mid = await c.impl.send(c, text, { thread, gateId: l.kind === 'gate' ? l.id : null, kind: l.kind, id: l.id, question: l.question, ctx }); } catch (e) {
    down.add(c.name);
    ctx.errors.push(redact(e.message, ctx.env));
    return null;
  }
  const ref = `${c.kind}:${mid}`;
  outboxUpdate(ctx.sd, { ...l, sent_at: utcSec(t), message_id: ref });
  if (ctx.snapshot && l.kind === 'gate') snapshotSent(ctx, l, ref);
  return { id: l.id, kind: l.kind, ref };
}
const rowFor = (ctx, id) => readRows(ctx.cwd).find((r) => r.id === id) || null;
const snapType = (row, cls) => (row && TYPES.includes(row.type) ? row.type : TYPE_OF[cls] || 'other');
// The answerer note, from the owner-written (protected) policy at snapshot time; never the row.
function answererFor(ctx, type, cls) {
  try { return resolveAnswerer(type, cls, readPolicy(ctx.cwd)).answerer; } catch { return 'owner'; }
}
function voidGate(ctx, id, why) {
  appendEvent(ctx.sd, { event: 'void', id, at: utcSec(ctx.now()), why });
  alert(ctx.sd, `🛑 ${ctx.cfg.project}: gate ${id} can never be answered (${why}) — the round opens a new gate.`, ctx.now(), ctx.env);
}
// poll sent this message itself: the snapshot is what it sent.
function snapshotSent(ctx, l, ref) {
  const ml = machineLine(l.text);
  const q = typeof l.question === 'string' ? sha(l.question) : null;
  const { gates } = project(readStore(ctx.sd));
  const g = gates.get(l.id);
  if (!ml || ml.id !== l.id || !q || !q.startsWith(ml.q16) || !CLASSES.includes(ml.cls)) {
    if (!g) voidGate(ctx, l.id, 'the sent message carries no matching machine line');
    return;
  }
  if (!showsQuestion(l.text, l.question)) {
    if (!g || g.class == null) voidGate(ctx, l.id, 'its message does not show the question it hashes');
    else alertOnce(ctx.sd, `outbox line for ${l.id} disagrees`, `⚠️ ${ctx.cfg.project}: an outbox line for gate ${l.id} does not show its question — the message ${ref} answers nothing.`, ctx.now(), ctx.env);
    return;
  }
  const row = rowFor(ctx, l.id);
  const f = questionFields(l.question);
  if (!g || g.class == null) {
    const why = rowDisagrees(row, f);
    if (why) { if (!g || g.state === 'open') voidGate(ctx, l.id, why); return; }
  }
  if (!g) {
    const type = snapType(row, ml.cls);
    appendEvent(ctx.sd, { event: 'opened', id: l.id, at: utcSec(ctx.now()), class: ml.cls, type, answerer: answererFor(ctx, type, ml.cls), nonce: ml.nonce, q, msgs: [ref], unit: f.unit, what: f.what, route: ctx.ap.route, asked: row ? row.asked : null });
    return;
  }
  if (g.state !== 'open' && g.state !== 'hold') return;
  if ((g.class && g.class !== ml.cls) || (g.nonce && g.nonce !== ml.nonce) || (g.q && g.q !== q)) {
    alertOnce(ctx.sd, `outbox line for ${l.id} disagrees`, `⚠️ ${ctx.cfg.project}: an outbox line for gate ${l.id} disagrees with its snapshot — the message ${ref} answers nothing.`, ctx.now(), ctx.env);
    return;
  }
  appendEvent(ctx.sd, { event: 'opened', id: l.id, at: utcSec(ctx.now()), class: ml.cls, nonce: ml.nonce, q, msgs: [ref], ...(g.class == null ? { what: f.what, unit: f.unit } : {}) });
}

// ── first sight: the row is a pointer; the snapshot comes from the bot's message ──
function questionFromOutbox(sd, ref) {
  const l = readOutbox(sd).find((x) => x.kind === 'gate' && x.message_id === ref && typeof x.question === 'string');
  return l ? l.question : null;
}
async function firstSight(ctx) {
  const { gates, usedMsgs } = project(readStore(ctx.sd));
  for (const row of readRows(ctx.cwd)) {
    if (!ID_RE.test(row.id) || gates.has(row.id)) continue;
    if (!CLASSES.includes(row.class)) { voidGate(ctx, row.id, `unknown class ${oneLine(row.class, 24)}`); continue; }
    const type = snapType(row, row.class);
    // what / unit stay null until a bound message's question fills them (M3): never the row's.
    const base = { event: 'opened', id: row.id, at: utcSec(ctx.now()), type, answerer: answererFor(ctx, type, row.class), unit: null, what: null, route: ctx.ap.route, asked: row.asked || null };
    if (!row.msgs.length) { appendEvent(ctx.sd, { ...base, class: null, nonce: null, q: null, msgs: [] }); continue; }
    const taken = row.msgs.find((m) => usedMsgs.has(m) && usedMsgs.get(m) !== row.id);
    if (taken) { voidGate(ctx, row.id, `message ${taken} is already gate ${usedMsgs.get(taken)}'s`); continue; }
    // Every message the row points at: a Slack one is read back and must carry the line
    // (one bad → the gate is void); a Telegram one is pinned (no fetch-by-id exists); an
    // http one is never bound from a row (poll posts it and snapshots what it posted).
    const pinned = [];
    let bound = null;
    let why = null;
    let later = false;
    for (const ref of row.msgs) {
      const c = ctx.chans.find((x) => x.name === refChannel(ref));
      if (!c) { later = true; break; } // no such channel configured (yet): the row keeps blocking
      if (c.kind === 'http') { why = 'an http gate is bound only when poll posts it'; break; }
      if (c.kind === 'telegram') { pinned.push(ref); continue; }
      let parent;
      try { parent = (await c.impl.fetchReplies(c, [refMid(ref)], ctx)).parents.get(refMid(ref)); } catch (e) { ctx.errors.push(redact(e.message, ctx.env)); later = true; break; }
      const v = judgeBinding(ctx, row, ref, parent);
      if (v.why) { why = v.why; break; }
      if (bound && (bound.ml.nonce !== v.ml.nonce || bound.q !== v.q)) { why = 'its messages disagree with each other'; break; }
      bound = bound || v;
      pinned.push(ref);
    }
    const f = bound ? questionFields(bound.question) : null;
    if (!why && f) why = rowDisagrees(row, f);
    if (why) { voidGate(ctx, row.id, why); continue; }
    if (later) continue;
    appendEvent(ctx.sd, { ...base, class: bound ? bound.ml.cls : null, nonce: bound ? bound.ml.nonce : null, q: bound ? bound.q : null, msgs: pinned, what: f ? f.what : null, unit: f ? f.unit : null });
  }
}
// At first sight (or a Telegram gate's first update): bot-authored, machine line for this
// id, the row's class, and the full q recomputed from the outbox line that sent it.
function judgeBinding(ctx, row, ref, parent) {
  if (!parent || !parent.bot) return { why: 'its message is not bot-authored' };
  const ml = machineLine(parent.text);
  if (!ml || ml.id !== row.id) return { why: 'its message carries no machine line for this gate' };
  if (!CLASSES.includes(ml.cls)) return { why: 'its machine line names no known class' };
  if (ml.cls !== row.class) return { why: `the row says ${oneLine(row.class, 24)} but the message says ${ml.cls}` };
  const question = questionFromOutbox(ctx.sd, ref);
  const q = question == null ? null : sha(question);
  if (!q || !q.startsWith(ml.q16)) return { why: 'the question hash does not match what was sent' };
  if (!showsQuestion(parent.text, question)) return { why: 'its message does not show the question it hashes' };
  return { ml, q, question };
}
// A gate message still carries its snapshot. An http answer binds by its signature over
// the snapshot's id / nonce / class / q instead (the server's copy is never trusted).
const boundOk = (g, mid, ref, parent, c = null) => {
  if (c && c.impl.selfBound) return !!(g.msgs.includes(ref) && g.class && g.nonce && g.q);
  const ml = parent && parent.bot ? machineLine(parent.text) : null;
  return !!(ml && g.msgs.includes(ref) && ml.id === g.id && ml.nonce === g.nonce && ml.cls === g.class && g.q && g.q.startsWith(ml.q16));
};

// ── answers ────────────────────────────────────────────────────────────────
export function parseAnswer(text) {
  const t = String(text || '').trim();
  if (/^yes$/i.test(t)) return { kind: 'yes', reason: '' };
  if (/^hold$/i.test(t)) return { kind: 'hold', reason: '' };
  const m = t.match(/^no(?:\s+([\s\S]+))?$/i);
  if (m) return { kind: 'no', reason: oneLine(m[1] || '', 300) };
  return null;
}
const answerWord = (cls, kind) => (kind === 'yes' ? (OWNER_ONLY.includes(cls) ? 'acknowledged' : 'yes') : 'no');
function roleOf(ap, g, v) {
  if (!v) return null;
  // An http key: its role is the list that verified it (owner_keys / client_keys) — never owner_ids.
  if (v.keyRole) {
    if (v.keyRole === 'owner') return 'owner';
    return v.keyRole === 'client' && ap.client_may.includes(g.class) && CLIENT_DELEGABLE.includes(g.class) ? 'client' : null;
  }
  if (ap.owner_ids.includes(v.user)) return 'owner';
  if (ap.client_ids.includes(v.user) && ap.client_may.includes(g.class) && CLIENT_DELEGABLE.includes(g.class)) return 'client';
  return null;
}
const sourceRefOf = (c, reply, v) => (c.kind === 'http' ? `http:${v.user}` : `${c.kind}:${reply.answer || reply.data != null ? reply.mid : reply.reply_id}`);
// The ONLY writer of an `answered` event. No proof → refused.
function record(ctx, g, a) {
  if (!a || !a.proof) throw new Error('record refuses a call without a channel proof');
  if (a.role !== 'owner' && a.role !== 'client') throw new Error('record refuses an unverified role');
  const ev = { event: 'answered', id: g.id, at: utcSec(ctx.now()), answer: answerWord(g.class, a.kind), reason: a.reason || '', user: a.user, source: `${a.role} via ${a.sourceRef}`, proof: a.proof, channel: a.channel, reply_id: a.reply_id };
  appendEvent(ctx.sd, ev);
  g.state = 'answered';
  g.answered = ev;
  // S5 F4: the same answer re-verified after a reconcile voided it keeps its `acted` — the unit
  // it launched never launches twice. Keyed on the reply id AND the answer, never the gate alone.
  const round = carriedRound(ctx.sd, g.id, ev);
  if (round != null) { const act = { event: 'acted', id: g.id, at: ev.at, round }; appendEvent(ctx.sd, act); g.acted = act; }
  return ev;
}
const FORGED_ACTED = 'an acted line after the begin-time baseline is never trusted';
// The round of a reconcile-voided `acted` that followed a voided http `answered` with this
// reply id and answer (and no other answer between); a forged acted voided as such is never carried.
function carriedRound(sd, id, ev) {
  const entries = readStore(sd);
  const { voidLines } = project(entries);
  const whyOf = new Map(entries.filter((e) => e.ev && e.ev.event === 'void' && Number.isInteger(e.ev.line)).map((e) => [e.ev.line, String(e.ev.why || '')]));
  const mine = entries.filter((e) => e.ev && e.ev.id === id && (e.ev.event === 'answered' || e.ev.event === 'acted'));
  for (let i = 0; i < mine.length - 1; i++) {
    const a = mine[i];
    const act = mine[i + 1];
    if (a.ev.event !== 'answered' || act.ev.event !== 'acted' || !voidLines.has(a.n) || !voidLines.has(act.n)) continue;
    // http only: its reply id hashes the signed answer; a Slack reaction id is predictable.
    if (!String(ev.channel || '').startsWith('http:') || a.ev.reply_id !== ev.reply_id || a.ev.answer !== ev.answer || !Number.isInteger(act.ev.round) || whyOf.get(act.n).includes(FORGED_ACTED)) continue;
    return act.ev.round;
  }
  return null;
}
function answerFrom(reply, g) {
  if (reply.answer) return { kind: reply.answer, reason: reply.reason ? oneLine(reply.reason, 300) : '' };
  if (reply.data != null) { const m = String(reply.data).match(/^(yes|no|hold):(.+)$/); return m && m[2] === g.id ? { kind: m[1], reason: '' } : null; }
  return parseAnswer(reply.text);
}
// S5: after a hold, an http yes counts only when its SIGNED answered_at is later than the hold:
// the hold's own signed time when the server still serves that exact hold (its reply id binds
// the signed bytes), else the held event's at (the runner's clock when it recorded the hold,
// never earlier than the hold) — so a stale pre-hold yes the server withheld cannot launch the
// work later. Stated limit: `held` carries no signed time (contract version 1 freezes its
// fields), so when the server drops the hold, a yes signed between the hold and the poll that
// recorded it is refused too; the owner is told to answer again.
const ISO_UTC_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,9})?Z$/;
function staleAfterHold(g, reply, a, replies = []) {
  if (!reply.http || !a || a.kind !== 'yes' || !g.held) return false;
  const h = replies.find((r) => r.http && r.reply_id === g.held.reply_id);
  const bar = h ? Date.parse(h.http.answered_at) : Date.parse(g.held.at);
  return !(Date.parse(reply.http.answered_at) > bar);
}
const consumed = (g, r) => (g.held && g.held.reply_id === r.reply_id) || (g.answered && g.answered.reply_id === r.reply_id);
// M6 (ckpt-s4 advisory): a Slack reaction carries no time. Within one poll, a `hold` or
// `no` text from the same approver beats a ✅ — and a ✅ present when a hold was recorded
// never counts afterwards (the held event lists it), so a later poll cannot flip it to yes.
// The same rule for http (ckpt-s4b): its answers carry a SIGNED time, so a verified hold / no
// from the same key signed at or after a yes, served in the same poll, beats that yes.
function supersededYes(g, reply, batch, c = null) {
  const a = answerFrom(reply, g);
  if (!a || a.kind !== 'yes') return false;
  if (reply.http && c) {
    return batch.some((r) => {
      if (r === reply || !r.http || r.mid !== reply.mid || r.ts < reply.ts) return false;
      const k = answerFrom(r, g);
      if (!k || (k.kind !== 'hold' && k.kind !== 'no')) return false;
      const v = c.impl.verify(r, { g, c });
      return !!v && v.user === reply.user;
    });
  }
  if (!reply.untimed) return false;
  if (g.held && Array.isArray(g.held.superseded) && g.held.superseded.includes(reply.reply_id)) return true;
  const heldR = g.held ? batch.find((r) => r.reply_id === g.held.reply_id) : null;
  const heldTs = heldR ? heldR.ts : 0;
  return batch.some((r) => {
    if (r === reply || r.untimed || r.user !== reply.user || r.mid !== reply.mid || consumed(g, r) || r.ts <= heldTs) return false;
    const k = answerFrom(r, g);
    return !!k && (k.kind === 'hold' || k.kind === 'no');
  });
}
async function judge(ctx, g, reply, c, batch = []) {
  const v = c.impl.verify(reply, { g, c });
  const role = roleOf(ctx.ap, g, v);
  const t = ctx.now();
  if (!role) {
    const who = v ? v.user : (c.kind === 'http' && reply.user ? `key ${oneLine(reply.user, 64)} (no valid signature)` : 'unknown (no proof)');
    alertOnce(ctx.sd, `ignored reply from unlisted user ${who} on gate ${g.id}`, `⚠️ ${ctx.cfg.project}: ignored reply from unlisted user ${who} on gate ${g.id}.`, t, ctx.env);
    return;
  }
  if (consumed(g, reply)) return;
  const a = answerFrom(reply, g);
  const ch = c.name;
  if (g.state === 'answered') {
    outboxOnce(ctx.sd, { id: g.id, channel: ch, kind: 'receipt', text: `Gate ${g.id} is already answered (${g.answered.answer} at ${g.answered.at}). Nothing to do.` }, t);
    return;
  }
  if (g.state === 'closed-expired') {
    outboxOnce(ctx.sd, { id: g.id, channel: ch, kind: 'receipt', text: `Gate ${g.id} expired at ${g.expired.at} with no answer; nothing happened. A new gate asks again when the work needs it.` }, t);
    return;
  }
  if (g.state !== 'open' && g.state !== 'hold') return;
  if (!a) {
    outboxOnce(ctx.sd, { id: g.id, channel: ch, kind: 'receipt', text: `I did not understand "${oneLine(reply.text, 60)}". Reply exactly: yes, no <reason>, or hold. (Gate ${g.id} is still open.)` }, t);
    return;
  }
  if (supersededYes(g, reply, batch, c)) return;
  if (staleAfterHold(g, reply, a, batch)) {
    outboxOnce(ctx.sd, { id: g.id, channel: ch, kind: 'receipt', text: `Gate ${g.id} is on hold since ${g.held.at}; a yes signed at or before that time does not count. Reply yes again to go ahead.` }, t);
    return;
  }
  const sourceRef = sourceRefOf(c, reply, v);
  if (a.kind === 'hold') {
    if (g.state !== 'open') return;
    const superseded = batch.filter((r) => r.untimed && r.user === reply.user && r.mid === reply.mid && (answerFrom(r, g) || {}).kind === 'yes').map((r) => r.reply_id);
    const ev = { event: 'held', id: g.id, at: utcSec(t), user: v.user, source: `${role} via ${sourceRef}`, proof: v.proof, channel: ch, reply_id: reply.reply_id, ...(superseded.length ? { superseded } : {}) };
    appendEvent(ctx.sd, ev);
    g.state = 'hold';
    g.held = ev;
    outboxOnce(ctx.sd, { id: g.id, channel: ch, kind: 'receipt', text: `🧵 Gate ${g.id} on hold by ${v.user}. It stays open with no reminders and no expiry until you reply yes or no <reason> here.` }, t);
    return;
  }
  const ev = record(ctx, g, { kind: a.kind, reason: a.reason, user: v.user, proof: v.proof, role, channel: ch, reply_id: reply.reply_id, sourceRef });
  ctx.recorded.push(ev);
  const said = ev.answer === 'acknowledged' ? `acknowledged (a ${g.class} gate: fire it yourself where it lives — the agent never does)` : ev.answer;
  const receipt = `🧵 Gate ${g.id} answered: ${said} by ${v.user} at ${utcMin(t)}Z (${c.kind}). Recorded in the ledger.`;
  // The first valid answer consumes the nonce; every channel the gate went out on gets the receipt.
  for (const gc of new Set([ch, ...g.msgs.map(refChannel)])) outboxOnce(ctx.sd, { id: g.id, channel: gc, kind: 'receipt', text: receipt }, t);
  if (c.impl.edits !== false) try { await c.impl.receipt(c, reply.mid, withMachine(g, receipt, questionOfQ(ctx.sd, g.q))); } catch (e) { ctx.errors.push(redact(e.message, ctx.env)); }
  if (role === 'client') {
    for (const oc of ctx.chans.filter((x) => x.route === 'owner')) outboxAdd(ctx.sd, { id: g.id, channel: oc.name, kind: 'owner-copy', text: `🧵 ${ctx.cfg.project}: client answered ${ev.answer} to ${oneLine(g.what || g.class)} (${g.id}).` }, t);
  }
}
async function readReplies(ctx) {
  const { gates } = project(readStore(ctx.sd));
  // Open / held gates, plus answered or expired ones for 72 h (the duplicate / late receipts).
  const recent = (ev) => ev && ctx.now() - (Date.parse(ev.at) || 0) < TTL_H * HOUR;
  const live = [...gates.values()].filter((g) => g.msgs && g.msgs.length
    && (g.state === 'open' || g.state === 'hold' || (g.state === 'answered' && recent(g.answered)) || (g.state === 'closed-expired' && recent(g.expired))));
  for (const c of ctx.chans) {
    const mine = live.filter((g) => g.msgs.some((m) => refChannel(m) === c.name));
    if (!mine.length) continue;
    const refs = mine.flatMap((g) => g.msgs.filter((m) => refChannel(m) === c.name));
    let got;
    try { got = await c.impl.fetchReplies(c, refs.map(refMid), ctx); } catch (e) { ctx.errors.push(redact(e.message, ctx.env)); continue; }
    const batch = got.replies.sort((a, b) => a.ts - b.ts);
    for (const reply of batch) {
      const ref = `${c.kind}:${reply.mid}`;
      const g = mine.find((x) => x.msgs.includes(ref));
      if (!g) continue;
      const parent = got.parents.get(reply.mid);
      if (g.class == null) { // a Telegram gate's first update fills the snapshot, then is judged
        if (c.kind !== 'telegram') continue;
        const row = rowFor(ctx, g.id);
        const v = judgeBinding(ctx, row || { id: g.id, class: null }, ref, parent);
        const f = v.why ? null : questionFields(v.question);
        const why = v.why || rowDisagrees(row, f);
        if (why) { voidGate(ctx, g.id, why); g.state = 'void'; continue; }
        appendEvent(ctx.sd, { event: 'opened', id: g.id, at: utcSec(ctx.now()), class: v.ml.cls, nonce: v.ml.nonce, q: v.q, msgs: [ref], what: f.what, unit: f.unit });
        Object.assign(g, { class: v.ml.cls, nonce: v.ml.nonce, q: v.q, what: g.what ?? f.what, unit: g.unit ?? f.unit });
      }
      if (g.state === 'void') continue;
      if (!boundOk(g, reply.mid, ref, parent, c)) continue;
      await judge(ctx, g, reply, c, batch);
    }
  }
}

// ── TTL: reminders at 24 h / 48 h, closed-expired at 72 h (held gates: the clock stops) ──
async function ttlPass(ctx) {
  const t = ctx.now();
  const { gates } = project(readStore(ctx.sd));
  for (const g of gates.values()) {
    if (g.state !== 'open') continue;
    const age = t - (Date.parse(g.at) || t);
    const targets = [...new Set(g.msgs.map(refChannel))];
    if (age >= TTL_H * HOUR) {
      appendEvent(ctx.sd, { event: 'expired', id: g.id, at: utcSec(t) });
      const text = expiredReceipt(g.id);
      for (const ch of targets) {
        outboxOnce(ctx.sd, { id: g.id, channel: ch, kind: 'receipt', text }, t);
        const c = ctx.chans.find((x) => x.name === ch);
        const ref = g.msgs.find((m) => refChannel(m) === ch);
        if (c && ref && c.impl.edits !== false) { try { await c.impl.receipt(c, refMid(ref), withMachine(g, text, questionOfQ(ctx.sd, g.q))); } catch (e) { ctx.errors.push(redact(e.message, ctx.env)); } }
      }
      continue;
    }
    const due = REMIND_H.filter((h) => age >= h * HOUR).length;
    for (const ch of targets) {
      const have = readOutbox(ctx.sd).filter((l) => l.id === g.id && l.kind === 'reminder' && l.channel === ch).length;
      for (let i = have; i < due; i++) outboxAdd(ctx.sd, { id: g.id, channel: ch, kind: 'reminder', text: `⏰ ${ctx.cfg.project} is still waiting on you: ${oneLine(g.what || g.class)} (gate ${g.id}). Reply yes, no <reason>, or hold.` }, t);
    }
  }
}

// ── projections: the row and the decision-log row, rewritten FROM the store ──
function project2rows(ctx) {
  const { gates } = project(readStore(ctx.sd));
  rewriteRows(ctx.cwd, (r) => {
    const g = gates.get(r.id);
    if (!g) return null;
    const a = g.answered;
    return rowLine({
      id: r.id, class: g.class || r.class, type: g.type || r.type, state: g.state, asked: r.asked || g.asked || g.at, route: g.route || r.route,
      answer: a ? a.answer : null, source: a ? a.source : (g.held ? g.held.source : null), proof: a ? a.proof : (g.held ? g.held.proof : null),
      nonce: g.nonce || r.nonce, msgs: g.msgs.length ? g.msgs : r.msgs, ...predOk(r.predicted, r.predictor), unit: g.class == null ? (r.unit || '') : (g.unit || ''), what: g.what || r.what,
      answerer: g.answerer,
    });
  });
  const lp = logPath(ctx.cwd);
  const answered = [...gates.values()].filter((g) => g.state === 'answered');
  let t = readText(lp);
  if (t == null && !answered.length) return;
  if (t == null) t = '# Decision Log\n\n| Date | Decision | Options considered | Why | How to reverse | Status |\n|---|---|---|---|---|---|\n';
  const mark = (id) => `| Gate ${id} (`;
  const lines = t.split('\n').filter((l) => {
    const m = l.match(/^\| \d{4}-\d{2}-\d{2} \| Gate (G-[a-z0-9-]+-[0-9a-f]{8}) \(/);
    return !m || !gates.get(m[1]) || gates.get(m[1]).state === 'answered'; // a voided answer loses its row
  });
  const rowsNow = new Map(readRows(ctx.cwd).map((r) => [r.id, r]));
  for (const g of answered) {
    const a = g.answered;
    // The prediction is copied once, when the answer lands; a later row edit never moves it.
    const old = lines.find((l) => l.includes(mark(g.id)));
    const om = old && old.match(/ · predicted=([^ ]+) · predictor=([^ ]+) · /);
    const pr = om ? predOk(om[1], om[2]) : predOk((rowsNow.get(g.id) || {}).predicted, (rowsNow.get(g.id) || {}).predictor);
    const row = `| ${a.at.slice(0, 10)} ${mark(g.id)}${g.class}) answered ${a.answer}: ${oneLine(g.what || '')} | yes / no <reason> / hold | ${oneLine(a.reason || '-')}`
      + ` · type=${g.type || TYPE_OF[g.class]} · answerer=${answererText(g.answerer)} · source=${a.source} · proof=${a.proof} · nonce=${g.nonce} · predicted=${pr.predicted || '-'} · predictor=${pr.predictor || '-'} · user=${a.user} · msg=${g.msgs.join(',')} · at=${a.at}`
      + ` | ${a.answer === 'acknowledged' ? 'nothing was fired by the agent; the owner fires or skips it' : 'open a new gate with the opposite ask'} | decided |`;
    const i = lines.findIndex((l) => l.includes(mark(g.id)));
    if (i >= 0) { if (lines[i] !== row) lines[i] = row; continue; }
    const sep = lines.findIndex((l) => /^\|---/.test(l));
    if (sep >= 0) lines.splice(sep + 1, 0, row); else lines.push(row);
  }
  const out = lines.join('\n');
  if (out !== t) writeAtomic(lp, out);
}

// ── poll ───────────────────────────────────────────────────────────────────
function pollMutex(sd, now) {
  const p = path.join(sd, 'gate.poll.lock');
  try { if (now - statSync(p).mtimeMs > 120000) rmSync(p, { force: true }); } catch { /* none */ }
  try { closeSync(openSync(p, 'wx', 0o600)); return () => rmSync(p, { force: true }); } catch { return null; }
}
export async function poll(deps = {}) {
  const { cwd = process.cwd(), baseUrl = null, now = Date.now, env = process.env, fetchImpl = globalThis.fetch, ttlOnly = false } = deps;
  const busy = (why) => ({ code: 40, recorded: [], errors: [], line: `busy: ${why} — poll writes nothing while a round runs` });
  const l = roundHeld(cwd);
  if (l) return busy(`round #${l.round} holds the lock`);
  const sd = stateDir(cwd);
  if (existsSync(tamperedPath(sd))) return { code: 2, recorded: [], errors: [], line: 'refused: TAMPERED — `runner.mjs resume` reviews the store first' };
  const { cfg, ap } = loadApprover(cwd);
  const release = pollMutex(sd, now());
  if (!release) return busy('another poll runs');
  const pchans = bindChannels(ap, { env, baseUrl, fetchImpl });
  const ctx = { cwd, sd, cfg, ap, chans: pchans, now, env: withTokens(env, pchans), snapshot: true, errors: [], recorded: [], tgMax: null };
  try {
    if (!ttlOnly) {
      // First sight BEFORE the flush: a row's Slack / Telegram messages are bound first, then
      // poll posts any http copy and snapshots what it posted onto the same gate.
      await firstSight(ctx);
      await flush(ctx);
      await readReplies(ctx);
      if (ctx.tgMax != null) write0600(offsetPath(sd), `${ctx.tgMax + 1}\n`); // only after the store holds the answers
    }
    await ttlPass(ctx);
    deliverAlerts(ctx);
    await flush(ctx);
    project2rows(ctx);
  } finally { release(); }
  if (ctx.errors.length) alertOnce(sd, `channel-down ${new Date(now()).toISOString().slice(0, 10)}`, `⚠️ ${cfg.project}: channel-down ${new Date(now()).toISOString().slice(0, 10)} — ${[...new Set(ctx.errors)].join('; ')}. Gates stay open; the outbox retries every tick.`, now(), ctx.env);
  const v = gateView(cwd, sd);
  return { code: 0, recorded: ctx.recorded, errors: ctx.errors, line: redact(`poll: ${ctx.recorded.length} answer(s) recorded, ${v.blocking.length} gate(s) waiting${ctx.errors.length ? `, ${ctx.errors.length} channel error(s)` : ''}`, ctx.env) };
}
export const expire = (deps = {}) => poll({ ...deps, ttlOnly: true });

// ── reconcile (G2): after a state-tampered stop, re-verify every line after the baseline ──
export async function reconcile({ cwd = process.cwd(), baseline = null, dryRun = true, baseUrl = null, now = Date.now, env = process.env, fetchImpl = globalThis.fetch } = {}) {
  const sd = stateDir(cwd);
  let cfg;
  let ap;
  try { ({ cfg, ap } = loadApprover(cwd)); } catch (e) { cfg = { project: path.basename(cwd) }; ap = { route: 'owner', channels: [], owner_ids: [], client_ids: [], client_may: [] }; }
  const chans = bindChannels(ap, { env, baseUrl, fetchImpl });
  const ctx = { cwd, sd, cfg, ap, chans, now, env: withTokens(env, chans), errors: [] };
  let buf = Buffer.alloc(0);
  try { buf = readFileSync(storePath(sd)); } catch { /* empty */ }
  const okBase = baseline && Number.isInteger(baseline.length) && baseline.length >= 0 && buf.length >= baseline.length && typeof baseline.sha256 === 'string'
    && createHash('sha256').update(buf.subarray(0, baseline.length)).digest('hex') === baseline.sha256;
  const from = okBase ? baseline.length : 0;
  const entries = readStore(sd);
  const accepted = [];
  const voids = [];
  const fetched = new Map();
  const fetchOn = async (c, mid) => {
    const k = `${c.name}/${mid}`;
    if (!fetched.has(k)) { try { fetched.set(k, await c.impl.fetchReplies(c, [mid], ctx)); } catch (e) { fetched.set(k, { error: redact(e.message, ctx.env) }); } }
    return fetched.get(k);
  };
  for (const e of entries) {
    if (e.off < from) { accepted.push(e); continue; }
    const why = await verifyLine(ctx, e, project(accepted).gates, fetchOn, okBase);
    if (why) voids.push({ n: e.n, id: e.ev && typeof e.ev.id === 'string' ? e.ev.id : null, event: e.ev && e.ev.event, why: why.why, telegram: !!why.telegram, http: !!why.http });
    else accepted.push(e);
  }
  const lines = [`reconcile: ${okBase ? `lines after the begin-time baseline (${from} bytes)` : 'the WHOLE store (no usable baseline)'} — ${voids.length} line(s) ${dryRun ? 'would be' : 'are'} void`];
  for (const v of voids) lines.push(`  void line ${v.n}: ${v.event || '?'} ${v.id || '-'} — ${v.why}${v.telegram ? ' (a Telegram answer can never be re-verified: the gate is asked again)' : ''}${v.http ? ' (the next poll re-posts the gate to the http server and snapshots it again)' : ''}`);
  if (!dryRun && voids.length) {
    const t = now();
    for (const v of voids) appendEvent(sd, { event: 'void', id: v.id, at: utcSec(t), why: `reconcile: ${v.why}`, line: v.n });
    // N1: re-read and prove every intended void took effect; otherwise throw, so that
    // `resume --confirm-approvers` leaves TAMPERED and STOP in place.
    const { voidLines } = project(readStore(sd));
    const lost = voids.filter((v) => !voidLines.has(v.n));
    if (lost.length) throw new GateError(2, `reconcile: ${lost.length} void(s) did not take effect (lines ${lost.map((v) => v.n).join(', ')}) — the answer store is not as written; TAMPERED and STOP stay`);
    alert(sd, `🛑 ${cfg.project}: reconcile voided ${voids.length} answer-store line(s) after a state-tampered stop: ${voids.map((v) => `${v.event} ${v.id}`).join(', ')}.`, t, ctx.env);
    const { gates } = project(readStore(sd));
    for (const v of voids.filter((x) => x.telegram && x.id)) {
      const g = gates.get(v.id);
      if (g && (g.state === 'open' || g.state === 'hold')) for (const ch of new Set(g.msgs.map(refChannel))) outboxAdd(sd, { id: g.id, channel: ch, kind: 'reminder', text: `⏰ ${cfg.project} asks again: ${oneLine(g.what || g.class)} (gate ${g.id}) — your earlier answer could not be re-verified. Reply yes, no <reason>, or hold.` }, t);
    }
    // F4: an http snapshot voided here is re-queued — the next poll re-posts the gate and
    // snapshots what it posted, so the gate is asked again instead of blocking until 72 h.
    const ob = readOutbox(sd);
    for (const id of new Set(voids.filter((x) => x.http && x.id).map((x) => x.id))) {
      const g = gates.get(id);
      if (!g || (g.state !== 'open' && g.state !== 'hold')) continue;
      const last = new Map();
      for (const l of ob) if (l.id === id && l.kind === 'gate' && String(l.channel || '').startsWith('http:') && typeof l.question === 'string') last.set(l.channel, l);
      for (const l of last.values()) outboxAdd(sd, { id, channel: l.channel, kind: 'gate', text: l.text, question: l.question }, t);
    }
    project2rows({ ...ctx, snapshot: false });
  }
  return { voids, lines, scope: okBase ? 'after-baseline' : 'whole' };
}
async function verifyLine(ctx, e, gates, fetchOn, afterBaseline = false) {
  const ev = e.ev;
  if (!ev || typeof ev.event !== 'string') return { why: 'unparsable line' };
  // Nothing legitimate writes a void during a round: one after the baseline is never trusted (B2).
  if (ev.event === 'void') return { why: 'a void after the baseline is never trusted' };
  const g = gates.get(ev.id);
  const chanOf = (ref) => ctx.chans.find((c) => c.name === refChannel(String(ref)));
  if (ev.event === 'opened') {
    const carries = ev.unit != null || ev.what != null;
    // ckpt-s4b B2: an unbound snapshot grants nothing — so it may carry no unit / what either.
    if (ev.class == null && ev.nonce == null && ev.q == null) return carries ? { why: 'an unbound snapshot carrying a unit / what' } : null;
    const msgs = Array.isArray(ev.msgs) ? ev.msgs : [];
    if (!msgs.length && !g) return { why: 'a bound snapshot with no message' };
    if (!msgs.length && carries) return { why: 'a unit / what with no message to check it against' };
    for (const ref of msgs) {
      const c = chanOf(ref);
      if (!c) return { why: `no configured channel for ${ref}` };
      if (c.kind === 'telegram') return { why: 'a Telegram message cannot be re-read', telegram: true };
      // poll never runs inside a round and an http snapshot is what poll posted: one after the
      // baseline cannot be re-read from a server that is never trusted to say what was asked.
      if (c.kind === 'http') return { why: 'an http snapshot cannot be re-read (the server is not trusted)', http: true };
      const got = await fetchOn(c, refMid(ref));
      if (got.error) return { why: `channel: ${got.error}` };
      const ml = machineLine(got.parents.get(refMid(ref)) && got.parents.get(refMid(ref)).bot ? got.parents.get(refMid(ref)).text : '');
      const cls = ev.class ?? (g && g.class);
      const nonce = ev.nonce ?? (g && g.nonce);
      const q = ev.q ?? (g && g.q);
      if (!ml || ml.id !== ev.id || ml.cls !== cls || ml.nonce !== nonce || !q || !String(q).startsWith(ml.q16)) return { why: 'the bot-authored message does not carry this snapshot' };
      // B1 + B2: the message shows the question whose sha is q, and unit / what are that question's.
      const question = questionOfQ(ctx.sd, q);
      if (!stillShowsQuestion(got.parents.get(refMid(ref)).text, question)) return { why: 'the bot-authored message does not show the question it hashes' };
      const f = questionFields(question);
      if (('unit' in ev && (ev.unit ?? null) !== f.unit) || ('what' in ev && (ev.what ?? null) !== f.what)) return { why: 'its unit / what is not the question\'s' };
    }
    return null;
  }
  if ((ev.event === 'held' || ev.event === 'answered') && String(ev.channel || '').startsWith('telegram:')) return { why: 'a Telegram answer cannot be re-read', telegram: true };
  if (!g || !g.nonce) return { why: 'no verified snapshot for this gate' };
  // runner.mjs begin writes `acted` under its lock BEFORE the baseline is taken (and preflight
  // only with no lock held): one after a usable baseline is never legitimate (S5, like a void).
  if (ev.event === 'acted') {
    if (afterBaseline) return { why: FORGED_ACTED };
    return g.state === 'answered' && Number.isInteger(ev.round) ? null : { why: 'no verified answer to act on' };
  }
  if (ev.event === 'expired') return g.state === 'open' && ctx.now() - (Date.parse(g.at) || ctx.now()) >= TTL_H * HOUR ? null : { why: 'not past its TTL' };
  if (ev.event !== 'held' && ev.event !== 'answered') return { why: `unknown event ${oneLine(ev.event, 20)}` };
  if (ev.event === 'held' ? g.state !== 'open' : !(g.state === 'open' || g.state === 'hold')) return { why: 'the gate was not in a state to take it' };
  const ch = String(ev.channel || '');
  const c = ctx.chans.find((x) => x.name === ch);
  const ref = g.msgs.find((m) => refChannel(m) === ch);
  if (!c || !ref) return { why: `no configured channel ${oneLine(ch, 40)} for this gate` };
  const got = await fetchOn(c, refMid(ref));
  if (got.error) return { why: `channel: ${got.error}` };
  if (!boundOk(g, refMid(ref), ref, got.parents.get(refMid(ref)), c)) return { why: 'the gate message no longer carries its snapshot' };
  const reply = got.replies.find((r) => r.reply_id === ev.reply_id);
  if (!reply) return { why: 'no such reply on the channel' };
  const v = c.impl.verify(reply, { g, c });
  const role = roleOf(ctx.ap, g, v);
  if (!v || v.user !== ev.user || !role || ev.source !== `${role} via ${sourceRefOf(c, reply, v)}`) return { why: 'the sender is not an allowed approver' };
  const a = answerFrom(reply, g);
  if (!a) return { why: 'the reply is not an answer' };
  if (ev.event === 'held' ? a.kind !== 'hold' : (a.kind === 'hold' || ev.answer !== answerWord(g.class, a.kind))) return { why: 'the reply says something else' };
  if (ev.event === 'answered' && staleAfterHold(g, reply, a, got.replies)) return { why: 'an http yes signed at or before the hold' };
  return null;
}

// ── predict (AC-37): a shadow prediction on an OPEN gate's row; poll never reads it ──
export function predict(cwd, id, { answer, by } = {}) {
  if (!CHOICES.includes(answer)) throw new GateError(1, '--answer must be yes, no or hold');
  if (!NAME_RE.test(String(by || ''))) throw new GateError(1, `--by must be a name matching ${NAME_RE.source}`);
  const row = readRows(cwd).find((r) => r.id === id);
  const g = gateView(cwd).gates.get(id);
  if (!row) throw new GateError(2, `refused: unknown gate ${oneLine(id, 60)}`);
  const state = g ? g.state : row.state;
  if (state !== 'open' && state !== 'hold') throw new GateError(2, `refused: gate ${id} is ${state} — a prediction is written on an open gate only`);
  rewriteRows(cwd, (r) => (r.id === id ? rowLine({ ...r, predicted: answer, predictor: by }) : null));
  return `predict: ${id} predicted=${answer} predictor=${by} (shadow only — the owner's answer decides)`;
}

// ── expire --force <id> (AC-19): the owner withdraws an OPEN question — never a yes or a no ──
export function expireForce(cwd, id, { now = Date.now } = {}) {
  const l = roundHeld(cwd);
  if (l) throw new GateError(40, `busy: round #${l.round} holds the lock — expire --force writes nothing while a round runs`);
  const sd = stateDir(cwd);
  if (existsSync(tamperedPath(sd))) throw new GateError(2, 'refused: TAMPERED — `runner.mjs resume` reviews the store first');
  const g = project(readStore(sd)).gates.get(id);
  if (!g) throw new GateError(2, `refused: unknown gate ${oneLine(id, 60)} (or not yet snapshotted by poll)`);
  if (g.state !== 'open') throw new GateError(2, `refused: gate ${id} is ${g.state} — expire --force closes an open gate only`);
  const t = now();
  appendEvent(sd, { event: 'expired', id, at: utcSec(t), forced: true });
  const text = `🛑 Gate ${id} was withdrawn by the owner. Nothing happened. A new gate asks again when the work needs it.`;
  for (const ch of new Set(g.msgs.map(refChannel))) outboxOnce(sd, { id, channel: ch, kind: 'receipt', text }, t);
  let cfg;
  try { cfg = readConfig(cwd); } catch { cfg = { project: path.basename(cwd) }; }
  project2rows({ cwd, sd, cfg, now, env: process.env });
  return `expire --force: ${id} closed-expired (withdrawn; the next poll sends the receipt)`;
}

// ── approver --set (AC-23): the owner's shell line /connect approver prints when unattended ──
export function approverSet(cwd, json) {
  let a;
  try { a = JSON.parse(String(json)); } catch (e) { throw new GateError(1, `--set needs the approver JSON (${oneLine(e.message, 60)})`); }
  const file = path.join(cwd, '.claude/runner.json');
  let cfg;
  try { cfg = JSON.parse(readFileSync(file, 'utf8')); } catch { throw new GateError(1, '.claude/runner.json is missing or unreadable — bootstrap it first'); }
  approverOf({ approver: a });
  const w = ownerWrite(cwd, file, `${JSON.stringify({ ...cfg, approver: a }, null, 2)}\n`);
  if (!w.ok) throw new GateError(40, w.reason);
  return `approver: runner.json approver written (route ${a.route || 'owner'}, ${(a.channels || []).length} channel(s))`;
}

// ── alert delivery (AC-19): every complete `alert: ` line past alerts.sent, once ──
const alertsSentPath = (sd) => path.join(sd, 'alerts.sent');
function deliverAlerts(ctx) {
  const buf = (() => { try { return readFileSync(path.join(ctx.sd, 'alerts.log')); } catch { return Buffer.alloc(0); } })();
  let off = Number((readText(alertsSentPath(ctx.sd)) || '0').trim()) || 0;
  if (off < 0 || off > buf.length) off = 0; // the log shrank or the offset is forged: start over (fail toward telling)
  const end = buf.lastIndexOf(0x0a) + 1; // complete lines only
  if (end <= off) return;
  const owners = ctx.chans.filter((c) => c.route === 'owner' && c.impl.alerts !== false);
  if (owners.length) {
    for (const line of buf.subarray(off, end).toString('utf8').split('\n')) {
      if (!line.startsWith('alert: ')) continue;
      const text = redact(line, ctx.env).slice(0, 500);
      for (const c of owners) outboxAdd(ctx.sd, { id: null, channel: c.name, kind: 'alert', text }, ctx.now());
    }
  } else return; // nowhere to deliver yet: keep the offset
  write0600(alertsSentPath(ctx.sd), `${end}\n`);
}

// ── status ─────────────────────────────────────────────────────────────────
// The read-only projection a wrapper lists (AC-39): one object per gate.
export function statusJson(cwd, id = null) {
  const sd = stateDir(cwd);
  const v = gateView(cwd, sd);
  const rows = readRows(cwd);
  const ob = readOutbox(sd);
  const one = (g) => {
    const a = g.answered;
    const qline = ob.find((l) => l.kind === 'gate' && l.id === g.id && typeof l.question === 'string' && g.q && sha(l.question) === g.q);
    return { id: g.id, class: g.class ?? null, type: g.type ?? null, question: qline ? qline.question : null, choices: CHOICES, state: g.state,
      answer: a ? a.answer : null, by: a ? a.user : (g.held ? g.held.user : null), source: a ? a.source : (g.held ? g.held.source : null),
      proof: a ? a.proof : (g.held ? g.held.proof : null), time: (a || g.expired || g.held || {}).at || g.at || null, channel: a ? a.channel : (g.held ? g.held.channel : null) };
  };
  const unseen = (r) => ({ id: r.id, class: null, type: null, question: null, choices: CHOICES, state: 'unseen', answer: null, by: null, source: null, proof: null, time: null, channel: null });
  let gates;
  if (id) {
    const g = v.gates.get(id);
    const row = rows.find((r) => r.id === id);
    if (!g && !row) throw new GateError(2, `refused: unknown gate ${oneLine(id, 60)}`);
    gates = [g ? one(g) : unseen(row)];
  } else {
    const seen = new Set();
    gates = [...v.gates.values()].map((g) => { seen.add(g.id); return one(g); });
    for (const r of rows) if (!seen.has(r.id)) { seen.add(r.id); gates.push(unseen(r)); }
  }
  return { contract_version: CONTRACT_VERSION, gates };
}
export function statusLines(cwd, id = null, now = Date.now()) {
  const sd = stateDir(cwd);
  const v = gateView(cwd, sd);
  if (id) {
    const g = v.gates.get(id);
    const row = readRows(cwd).find((r) => r.id === id);
    if (!g && !row) throw new GateError(2, `refused: unknown gate ${oneLine(id, 60)}`);
    if (!g) return [`${id} · unseen (the store has not snapshotted it yet) · ${row.what || ''}`];
    return [`${id} · ${g.class || '?'} · ${g.state}${g.answered ? ` · ${g.answered.answer} by ${g.answered.user} (${g.answered.source})` : ''} · ${g.what || ''}`];
  }
  if (!v.blocking.length) return ['no open gates'];
  return v.blocking.map((g) => `${g.id} · ${g.state}${g.at ? ` · ${ageText(now - Date.parse(g.at))} old` : ''} · ${oneLine(g.what || '')}`);
}

// An approver with channels but no alert-capable owner channel (http only): stop alerts go nowhere.
export function alertGap(cwd) {
  let ap;
  try { ({ ap } = loadApprover(cwd)); } catch { return null; }
  const chans = Array.isArray(ap.channels) ? ap.channels : [];
  if (!chans.length || chans.some((c) => c && c.route === 'owner' && CHANNELS[c.kind] && CHANNELS[c.kind].alerts !== false)) return null;
  return '⚠️ no Slack or Telegram owner channel: stop alerts (daily cap, crash loop, tamper) reach only the state dir\'s alerts.log — add one with /agentic-workflow:connect approver';
}

// ── CLI ────────────────────────────────────────────────────────────────────
export function helpText() {
  const lines = readFileSync(SELF, 'utf8').split('\n');
  return lines.slice(1, lines.findIndex((l) => l.startsWith('import '))).map((l) => l.replace(/^\/\/ ?/, '')).join('\n').trimEnd();
}
export async function main(argv = process.argv.slice(2)) {
  if (!argv.length || argv[0] === '--help' || argv[0] === '-h' || argv[0] === 'help') { console.log(helpText()); return argv.length ? 0 : 1; }
  const verb = argv[0];
  if (verb.startsWith('-')) throw new GateError(1, 'the verb comes first: gate.mjs open|poll|status|expire|predict|policy|approver|reconcile …');
  const o = parseArgs(argv.slice(1));
  const cwd = process.cwd();
  const say = (l) => console.log(redact(l));
  const out = (obj, line) => { if (o.json) say(JSON.stringify(obj)); else say(line); };
  switch (verb) {
    case 'open': { const r = await open({ class: o.class, what: o.what, does: o.does, yes: o.yes, no: o.no, type: o.type, unit: o.unit, link: o.link }, { cwd }); out({ contract_version: CONTRACT_VERSION, code: r.code, id: r.id, sent: r.sent, answerer: r.answerer, line: r.line }, r.line); return r.code; }
    case 'poll': { const r = await poll({ cwd }); out({ contract_version: CONTRACT_VERSION, code: r.code, recorded: r.recorded, errors: r.errors, line: r.line }, r.line); return r.code; }
    case 'expire': {
      // S5 B3r: no option but --force is known here — an unknown one is refused, never skipped.
      const extra = Object.keys(o).filter((k) => k !== '_' && k !== 'force');
      if (extra.length) throw new GateError(1, `expire takes only --force <id> (unknown: --${extra.map((k) => oneLine(k, 20)).join(', --')})`);
      if (o.force) { if (o._.length) throw new GateError(1, 'usage: expire --force <id>'); say(expireForce(cwd, o.force)); return 0; }
      if (o._.length) throw new GateError(1, 'expire takes no arguments (the TTL pass); `expire --force <id>` withdraws one open gate');
      const r = await expire({ cwd }); say(r.line); return r.code;
    }
    case 'status': {
      if (o.json) { say(JSON.stringify(statusJson(cwd, o._[0] || null))); return 0; }
      for (const l of statusLines(cwd, o._[0] || null)) say(l);
      const w = alertGap(cwd);
      if (w) say(w);
      return 0;
    }
    case 'predict': { if (o._.length !== 1) throw new GateError(1, 'usage: predict <id> --answer <yes|no|hold> --by <name>'); say(predict(cwd, o._[0], { answer: o.answer, by: o.by })); return 0; }
    case 'policy': {
      if (o._[0] !== 'show' || o._.length !== 1) throw new GateError(1, 'usage: policy show [--json]');
      if (o.json) say(JSON.stringify(policyShow(cwd))); else for (const l of policyLines(cwd)) say(l);
      return 0;
    }
    case 'approver': {
      if (o.set != null) { say(approverSet(cwd, o.set)); return 0; }
      if (o._.length) throw new GateError(1, "usage: approver [--set '<approver JSON>']");
      const { ap } = loadApprover(cwd);
      say(JSON.stringify(readConfig(cwd).approver || {}));
      for (const l of keyLines(cwd)) say(l);
      void ap;
      return 0;
    }
    case 'reconcile': {
      const sd = stateDir(cwd);
      const t = readText(tamperedPath(sd));
      if (t == null) throw new GateError(2, 'refused: nothing to reconcile (no TAMPERED file)');
      let baseline = null;
      try { baseline = JSON.parse(t).baseline || null; } catch { baseline = null; }
      const r = await reconcile({ cwd, baseline, dryRun: true });
      for (const l of r.lines) say(l);
      say('dry run — nothing written; `runner.mjs resume --confirm-approvers` applies it.');
      return 0;
    }
    default:
      throw new GateError(1, `unknown verb ${oneLine(verb, 30)} — gate.mjs open|poll|status|expire|predict|policy|approver|reconcile (there is no answer or record verb: only the owner's channel reply answers a gate)`);
  }
}
const isEntryPoint = () => {
  if (!process.argv[1]) return false;
  try { return realpathSync(process.argv[1]) === realpathSync(SELF); } catch { return path.resolve(process.argv[1]) === SELF; }
};
if (isEntryPoint()) {
  main().then((c) => process.exit(c), (e) => { console.error(redact(`gate: ${e.message}`)); process.exit(e instanceof GateError ? e.code : 1); });
}
