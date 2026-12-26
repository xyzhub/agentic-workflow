#!/usr/bin/env node
// gate.mjs — owner gates, answered ONLY by a verified channel reply. Zero deps; Node >= 18.
//
//   node gate.mjs open --class <class> --what "<one line>" [--does "<line>"] [--yes "<line>"]
//                      [--no "<line>"] [--type <type>] [--unit "<slash command>"] [--link <https url>]
//       The ONE gate call a model may make. Writes the .plans/pending-gates.md row FIRST, then
//       the outbox line(s), then sends to every channel whose route is approver.route (client
//       route: a one-line owner copy to every route "owner" channel; none → exit 1). No channel
//       at all: row + outbox are written, exit 0, the gate waits until a channel exists.
//   node gate.mjs poll
//       Run by runner.mjs next / wait, never by a round (refused, exit 40, while a round holds
//       the lock; the gate guard blocks it from unattended Bash). Flushes the outbox in order →
//       snapshots each new row from the BOT-AUTHORED message (the row is only a pointer) →
//       reads replies / reactions / button taps from the transport API → verifies the sender →
//       appends to <state>/answers.jsonl → rewrites the row and the decision-log row FROM the
//       store → the TTL pass.
//   node gate.mjs status [<id>]   open gates with age; no network. Unknown id → 2.
//   node gate.mjs expire          the TTL pass alone: reminders at 24 h / 48 h, closed-expired at 72 h.
//   node gate.mjs reconcile       dry run of the post-tamper re-verification (`runner.mjs resume
//                                 --confirm-approvers` runs it for real). No TAMPERED → 2.
//
// There is NO answer / record / approve verb: a gate moves only when `poll` reads an
// allow-listed sender's reply from the transport. record() is internal and refuses a call
// without a channel proof. The verb is always the FIRST argument (the guard matches on it).
// The transport hosts are fixed (slack.com, api.telegram.org): no flag, no env, no config key
// changes them — only a harness that imports this module passes deps.baseUrl.
//
// Exit: 0 done · 1 usage / validation, nothing written · 2 refused (unknown id, nothing to
// reconcile) · 40 busy (a round holds the lock).
//
// Grammars (defined here; S4b documents them in the contract):
//   row  `- <id> · <class> · type=<t> · state=<open|hold|answered|closed-expired|void> · asked=<UTC>
//        · ttl=72h · route=<owner|client> · answer=<yes|no|acknowledged|-> · answerer=owner
//        · source=<…|-> · proof=<…|-> · nonce=<32 hex> · msg=<channel>:<message id>[,…]|-
//        · predicted=<…|-> · predictor=<…|-> · unit="<slash command>" · what="<one line>"`
//   answers.jsonl events: opened {id, at, class, type, nonce, q, msgs, unit, what, route} (the
//        snapshot; a later `opened` only fills null fields / adds message ids) · held · answered
//        {id, at, answer, reason, user, source, proof, channel, reply_id} · acted {id, at, round}
//        · expired {id, at} · void {id, at, why[, line]} (line = void that one line; none = the gate)
//   outbox.jsonl {seq, at, id, channel, kind: gate|reminder|receipt|owner-copy|alert, text,
//        question, sent_at, message_id} — append-only; a later line with the same seq is the update.
// The sent gate ends with `Gate <id> · <class> · <nonce> · q=<first 16 hex of sha256(question)>`;
// class, nonce and q enter the snapshot from that bot-authored line, never from the row.

import { createHash, randomBytes } from 'node:crypto';
import {
  appendFileSync, chmodSync, closeSync, existsSync, mkdirSync, openSync, readFileSync, readSync, realpathSync, renameSync,
  rmSync, statSync, writeFileSync,
} from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { redact } from './redact.mjs';
import { stateDir, readConfig, roundHeld } from './runner.mjs';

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
const SEP = ' · ';
export const ID_RE = /^G-[a-z0-9-]{1,24}-[0-9a-f]{8}$/;
export const UNIT_RE = /^\/agentic-workflow:[a-z][a-z-]*( [A-Za-z0-9._:-]+){0,3}$/;
const ENV_NAME_RE = /^[A-Z_][A-Z0-9_]{0,63}$/;
const MACHINE_RE = /^Gate (G-[a-z0-9-]+-[0-9a-f]{8}) · ([a-z-]+) · ([0-9a-f]{32}) · q=([0-9a-f]{16})$/;

export class GateError extends Error { constructor(code, msg) { super(msg); this.code = code; } }

const sha = (s) => createHash('sha256').update(s).digest('hex');
const utcSec = (ms) => `${new Date(ms).toISOString().slice(0, 19)}Z`;
const utcMin = (ms) => new Date(ms).toISOString().slice(11, 16);
const oneLine = (s, max = 200) => String(s ?? '').replace(/[\r\n]+/g, ' ').replace(/"/g, "'").replace(/ · /g, ' - ')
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
    + `${SEP}route=${f(g.route)}${SEP}answer=${f(g.answer)}${SEP}answerer=owner${SEP}source=${f(g.source)}${SEP}proof=${f(g.proof)}`
    + `${SEP}nonce=${f(g.nonce)}${SEP}msg=${g.msgs && g.msgs.length ? g.msgs.join(',') : '-'}${SEP}predicted=${f(g.predicted)}`
    + `${SEP}predictor=${f(g.predictor)}${SEP}unit="${oneLine(g.unit || '')}"${SEP}what="${oneLine(g.what || '')}"`;
}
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
        g = { id: ev.id, at: ev.at, class: ev.class ?? null, type: ev.type ?? null, nonce: ev.nonce ?? null, q: ev.q ?? null, msgs: [], unit: ev.unit ?? null, what: ev.what ?? null, route: ev.route ?? null, asked: ev.asked ?? null, state: 'open', n };
        gates.set(ev.id, g);
      } else {
        for (const k of ['class', 'nonce', 'q', 'type', 'unit', 'what']) if (g[k] == null && ev[k] != null) g[k] = ev[k];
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
function alert(sd, body, now, env = process.env) { append0600(path.join(sd, 'alerts.log'), `${redact(`alert: ${utcSec(now)} ${body}`, env)}\n`); }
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
    for (const k of ['token_env', 'chat_env']) if (!ENV_NAME_RE.test(String(c[k] || ''))) throw new GateError(1, `approver.channels[${i}].${k} must be an env var NAME (never a value)`);
    if (!['owner', 'client'].includes(c.route)) throw new GateError(1, `approver.channels[${i}].route must be owner or client`);
  });
  const ids = (k) => { const v = a[k] == null ? [] : a[k]; if (!Array.isArray(v) || v.some((x) => typeof x !== 'string' || !x)) throw new GateError(1, `approver.${k} must be an array of ids`); return v; };
  const clientMay = ids('client_may');
  const bad = clientMay.filter((c) => !CLIENT_DELEGABLE.includes(c));
  if (bad.length) throw new GateError(1, `approver.client_may may list only ${CLIENT_DELEGABLE.join(', ')} (L2) — not ${bad.join(', ')}`);
  return { route, channels, owner_ids: ids('owner_ids'), client_ids: ids('client_ids'), client_may: clientMay };
}
function loadApprover(cwd) {
  let cfg;
  try { cfg = readConfig(cwd); } catch (e) { throw new GateError(1, e.message); }
  return { cfg, ap: approverOf(cfg) };
}
function bindChannels(ap, { env, baseUrl, fetchImpl }) {
  return ap.channels.map((c) => {
    const chat = env[c.chat_env] || '';
    return { kind: c.kind, route: c.route, chat, token: env[c.token_env] || '', token_env: c.token_env, chat_env: c.chat_env, name: `${c.kind}:${chat || `?${c.chat_env}`}`,
      base: baseUrl || HOSTS[c.kind], fetch: fetchImpl, impl: CHANNELS[c.kind], cache: {} };
  });
}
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
          for (const u of (Array.isArray(x.users) ? x.users : [])) replies.push({ mid, reply_id: `${mid}#${x.name}:${u}`, user: u, bot_id: null, answer: REACTIONS[x.name], ts: Number.MAX_SAFE_INTEGER });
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
};

// ── the message ────────────────────────────────────────────────────────────
export function machineLine(text) {
  const lines = String(text || '').split('\n').map((l) => l.trim()).filter(Boolean);
  const m = lines.length ? lines[lines.length - 1].match(MACHINE_RE) : null;
  return m ? { id: m[1], cls: m[2], nonce: m[3], q16: m[4] } : null;
}
export function gateMessage({ project, id, cls, nonce, what, does, yes, no, link, client }) {
  const ownerOnly = OWNER_ONLY.includes(cls);
  const l1 = `🛑 ${client ? 'Your project' : project} needs your OK: ${stripDot(what)}.`;
  const l2 = `What it does: ${stripDot(does || what)}.`;
  const l3 = `If you say yes: ${ownerOnly ? `I will wait for you to fire it where it lives${link ? ` (${link})` : ''} — I never do it myself.` : stripDot(yes || 'I go ahead with it') + '.'}`;
  const l4 = `If you say no: ${stripDot(no || 'I leave it and ask you what to change')}.`;
  const question = [l1, l2, l3, l4].join('\n');
  const q = sha(question);
  const text = [l1, l2, l3, l4, 'Reply:  yes   |   no <reason>   |   hold',
    `${client ? 'This question' : `Gate ${id}`} expires in 72h, then I ask again; I never act on silence.`,
    `Gate ${id} · ${cls} · ${nonce} · q=${q.slice(0, 16)}`].join('\n');
  return { text, question, q };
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
  if (opts.link != null && !/^https:\/\/[^\s"|]+$/.test(opts.link)) throw new GateError(1, '--link must be one https URL');
  const { cfg, ap } = loadApprover(cwd);
  const chans = bindChannels(ap, { env, baseUrl, fetchImpl });
  const targets = chans.filter((c) => c.route === ap.route);
  const owners = chans.filter((c) => c.route === 'owner');
  if (ap.route === 'client' && !owners.length) throw new GateError(1, 'approver.route is client but no channel has route "owner" — the owner copy of every gate and client answer has nowhere to go');
  const t = now();
  const id = `G-${slug(cfg.project)}-${randomBytes(4).toString('hex')}`;
  const nonce = randomBytes(16).toString('hex');
  const type = opts.type || TYPE_OF[cls];
  const msg = gateMessage({ project: cfg.project, id, cls, nonce, what, does: oneLine(opts.does), yes: oneLine(opts.yes), no: oneLine(opts.no), link: opts.link, client: ap.route === 'client' });
  // The row BEFORE any send (§12 rule 3): a send that throws leaves the row.
  appendRow(cwd, rowLine({ id, class: cls, type, state: 'open', asked: utcSec(t), route: ap.route, nonce, msgs: [], unit: opts.unit || '', what }));
  const sd = stateDir(cwd);
  if (!targets.length) {
    outboxAdd(sd, { id, channel: null, kind: 'gate', text: msg.text, question: msg.question }, t);
    return { code: 0, id, sent: [], line: `gate ${id} open — no channel configured — this gate waits; run /agentic-workflow:connect approver` };
  }
  for (const c of targets) outboxAdd(sd, { id, channel: c.name, kind: 'gate', text: msg.text, question: msg.question }, t);
  if (ap.route === 'client') for (const c of owners) outboxAdd(sd, { id, channel: c.name, kind: 'owner-copy', text: `🧵 ${cfg.project}: gate ${id} went to the client — ${what}.` }, t);
  const ctx = { cwd, sd, cfg, ap, chans, now, env, snapshot: false, errors: [] };
  const sent = await flush(ctx, { only: id });
  if (sent.length) rewriteRows(cwd, (r) => (r.id === id ? rowLine({ ...r, class: cls, type, state: 'open', msgs: sent.filter((s) => s.kind === 'gate').map((s) => s.ref) }) : null));
  const down = ctx.errors.length ? ` (not sent yet: ${ctx.errors.join('; ')} — poll retries from the outbox)` : '';
  return { code: 0, id, sent: sent.map((s) => s.ref), line: redact(`gate ${id} open — asked on ${sent.filter((s) => s.kind === 'gate').length}/${targets.length} channel(s)${down}. Record the id in the ledger and END the round.`, env) };
}

// ── flush (in seq order; nothing after a failed line on the same channel) ──
function gateMsgOn(ctx, id, channelName) {
  const { gates } = project(readStore(ctx.sd));
  const g = gates.get(id);
  const fromRow = (readRows(ctx.cwd).find((r) => r.id === id) || { msgs: [] }).msgs;
  return [...((g && g.msgs) || []), ...fromRow].find((m) => refChannel(m) === channelName) || null;
}
async function flush(ctx, { only = null } = {}) {
  const t = ctx.now();
  const sent = [];
  const down = new Set();
  for (const l of readOutbox(ctx.sd)) {
    if (l.sent_at || (only && l.id !== only)) continue;
    if (l.channel == null) { // a gate opened with no channel: sent once a route channel exists
      const targets = ctx.chans.filter((c) => c.route === ctx.ap.route);
      if (l.kind !== 'gate' || !targets.length) continue;
      for (const c of targets) {
        const nl = outboxAdd(ctx.sd, { id: l.id, channel: c.name, kind: 'gate', text: l.text, question: l.question }, Date.parse(l.at) || t);
        const r = await sendLine(ctx, nl, c, down, t);
        if (r) sent.push(r);
      }
      outboxUpdate(ctx.sd, { ...l, sent_at: utcSec(t), message_id: 'expanded' });
      continue;
    }
    const c = ctx.chans.find((x) => x.name === l.channel);
    if (!c || down.has(c.name)) continue;
    const r = await sendLine(ctx, l, c, down, t);
    if (r) sent.push(r);
  }
  return sent;
}
async function sendLine(ctx, l, c, down, t) {
  const age = t - (Date.parse(l.at) || t);
  const text = `${age > DELAYED_MS ? `(delayed ${ageText(age)}) ` : ''}${l.text}`;
  let thread = null;
  if (l.kind === 'reminder' || l.kind === 'receipt') {
    const ref = gateMsgOn(ctx, l.id, c.name);
    if (ref) thread = refMid(ref).split('/')[1];
  }
  let mid;
  try { mid = await c.impl.send(c, text, { thread, gateId: l.kind === 'gate' ? l.id : null }); } catch (e) {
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
const snapUnit = (row) => (row && UNIT_RE.test(row.unit || '') ? row.unit : null);
const snapType = (row, cls) => (row && TYPES.includes(row.type) ? row.type : TYPE_OF[cls] || 'other');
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
  const row = rowFor(ctx, l.id);
  if (!g) { appendEvent(ctx.sd, { event: 'opened', id: l.id, at: utcSec(ctx.now()), class: ml.cls, type: snapType(row, ml.cls), nonce: ml.nonce, q, msgs: [ref], unit: snapUnit(row), what: row ? row.what : null, route: ctx.ap.route, asked: row ? row.asked : null }); return; }
  if (g.state !== 'open' && g.state !== 'hold') return;
  if ((g.class && g.class !== ml.cls) || (g.nonce && g.nonce !== ml.nonce) || (g.q && g.q !== q)) {
    alertOnce(ctx.sd, `outbox line for ${l.id} disagrees`, `⚠️ ${ctx.cfg.project}: an outbox line for gate ${l.id} disagrees with its snapshot — the message ${ref} answers nothing.`, ctx.now(), ctx.env);
    return;
  }
  appendEvent(ctx.sd, { event: 'opened', id: l.id, at: utcSec(ctx.now()), class: ml.cls, nonce: ml.nonce, q, msgs: [ref] });
}

// ── first sight: the row is a pointer; the snapshot comes from the bot's message ──
function qFromOutbox(sd, ref) {
  const l = readOutbox(sd).find((x) => x.kind === 'gate' && x.message_id === ref && typeof x.question === 'string');
  return l ? sha(l.question) : null;
}
async function firstSight(ctx) {
  const { gates, usedMsgs } = project(readStore(ctx.sd));
  for (const row of readRows(ctx.cwd)) {
    if (!ID_RE.test(row.id) || gates.has(row.id)) continue;
    if (!CLASSES.includes(row.class)) { voidGate(ctx, row.id, `unknown class ${oneLine(row.class, 24)}`); continue; }
    const base = { event: 'opened', id: row.id, at: utcSec(ctx.now()), type: snapType(row, row.class), unit: snapUnit(row), what: row.what || null, route: ctx.ap.route, asked: row.asked || null };
    if (!row.msgs.length) { appendEvent(ctx.sd, { ...base, class: null, nonce: null, q: null, msgs: [] }); continue; }
    const taken = row.msgs.find((m) => usedMsgs.has(m) && usedMsgs.get(m) !== row.id);
    if (taken) { voidGate(ctx, row.id, `message ${taken} is already gate ${usedMsgs.get(taken)}'s`); continue; }
    // Every message the row points at: a Slack one is read back and must carry the line
    // (one bad → the gate is void); a Telegram one is pinned (no fetch-by-id exists).
    const pinned = [];
    let bound = null;
    let why = null;
    let later = false;
    for (const ref of row.msgs) {
      const c = ctx.chans.find((x) => x.name === refChannel(ref));
      if (!c) { later = true; break; } // no such channel configured (yet): the row keeps blocking
      if (c.kind === 'telegram') { pinned.push(ref); continue; }
      let parent;
      try { parent = (await c.impl.fetchReplies(c, [refMid(ref)], ctx)).parents.get(refMid(ref)); } catch (e) { ctx.errors.push(redact(e.message, ctx.env)); later = true; break; }
      const v = judgeBinding(ctx, row, ref, parent);
      if (v.why) { why = v.why; break; }
      if (bound && (bound.ml.nonce !== v.ml.nonce || bound.q !== v.q)) { why = 'its messages disagree with each other'; break; }
      bound = bound || v;
      pinned.push(ref);
    }
    if (why) { voidGate(ctx, row.id, why); continue; }
    if (later) continue;
    appendEvent(ctx.sd, { ...base, class: bound ? bound.ml.cls : null, nonce: bound ? bound.ml.nonce : null, q: bound ? bound.q : null, msgs: pinned });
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
  const q = qFromOutbox(ctx.sd, ref);
  if (!q || !q.startsWith(ml.q16)) return { why: 'the question hash does not match what was sent' };
  return { ml, q };
}
const boundOk = (g, mid, ref, parent) => {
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
  if (ap.owner_ids.includes(v.user)) return 'owner';
  if (ap.client_ids.includes(v.user) && ap.client_may.includes(g.class) && CLIENT_DELEGABLE.includes(g.class)) return 'client';
  return null;
}
// The ONLY writer of an `answered` event. No proof → refused.
function record(ctx, g, a) {
  if (!a || !a.proof) throw new Error('record refuses a call without a channel proof');
  if (a.role !== 'owner' && a.role !== 'client') throw new Error('record refuses an unverified role');
  const ev = { event: 'answered', id: g.id, at: utcSec(ctx.now()), answer: answerWord(g.class, a.kind), reason: a.reason || '', user: a.user, source: `${a.role} via ${a.sourceRef}`, proof: a.proof, channel: a.channel, reply_id: a.reply_id };
  appendEvent(ctx.sd, ev);
  g.state = 'answered';
  g.answered = ev;
  return ev;
}
function answerFrom(reply, g) {
  if (reply.answer) return { kind: reply.answer, reason: '' };
  if (reply.data != null) { const m = String(reply.data).match(/^(yes|no|hold):(.+)$/); return m && m[2] === g.id ? { kind: m[1], reason: '' } : null; }
  return parseAnswer(reply.text);
}
async function judge(ctx, g, reply, c) {
  const v = c.impl.verify(reply);
  const role = roleOf(ctx.ap, g, v);
  const t = ctx.now();
  if (!role) {
    const who = v ? v.user : 'unknown (no proof)';
    alertOnce(ctx.sd, `ignored reply from unlisted user ${who} on gate ${g.id}`, `⚠️ ${ctx.cfg.project}: ignored reply from unlisted user ${who} on gate ${g.id}.`, t, ctx.env);
    return;
  }
  if ((g.held && g.held.reply_id === reply.reply_id) || (g.answered && g.answered.reply_id === reply.reply_id)) return;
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
  const sourceRef = `${c.kind}:${reply.answer || reply.data != null ? reply.mid : reply.reply_id}`;
  if (a.kind === 'hold') {
    if (g.state !== 'open') return;
    const ev = { event: 'held', id: g.id, at: utcSec(t), user: v.user, source: `${role} via ${sourceRef}`, proof: v.proof, channel: ch, reply_id: reply.reply_id };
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
  outboxOnce(ctx.sd, { id: g.id, channel: ch, kind: 'receipt', text: receipt }, t);
  try { await c.impl.receipt(c, reply.mid, `${receipt}\n${g.what ? `(${oneLine(g.what)})` : ''}`.trim()); } catch (e) { ctx.errors.push(redact(e.message, ctx.env)); }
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
    for (const reply of got.replies.sort((a, b) => a.ts - b.ts)) {
      const ref = `${c.name.split(':')[0]}:${reply.mid}`;
      const g = mine.find((x) => x.msgs.includes(ref));
      if (!g) continue;
      const parent = got.parents.get(reply.mid);
      if (g.class == null) { // a Telegram gate's first update fills the snapshot, then is judged
        const v = judgeBinding(ctx, rowFor(ctx, g.id) || { id: g.id, class: null }, ref, parent);
        if (v.why) { voidGate(ctx, g.id, v.why); g.state = 'void'; continue; }
        appendEvent(ctx.sd, { event: 'opened', id: g.id, at: utcSec(ctx.now()), class: v.ml.cls, nonce: v.ml.nonce, q: v.q, msgs: [ref] });
        Object.assign(g, { class: v.ml.cls, nonce: v.ml.nonce, q: v.q });
      }
      if (!boundOk(g, reply.mid, ref, parent)) continue;
      await judge(ctx, g, reply, c);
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
      const text = `🛑 Gate ${g.id} expired after 72h with no answer. Nothing happened. A new gate asks again when the work needs it.`;
      for (const ch of targets) {
        outboxOnce(ctx.sd, { id: g.id, channel: ch, kind: 'receipt', text }, t);
        const c = ctx.chans.find((x) => x.name === ch);
        const ref = g.msgs.find((m) => refChannel(m) === ch);
        if (c && ref) { try { await c.impl.receipt(c, refMid(ref), text); } catch (e) { ctx.errors.push(redact(e.message, ctx.env)); } }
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
      nonce: g.nonce || r.nonce, msgs: g.msgs.length ? g.msgs : r.msgs, predicted: null, predictor: null, unit: g.unit || '', what: g.what || r.what,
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
  for (const g of answered) {
    const a = g.answered;
    const row = `| ${a.at.slice(0, 10)} ${mark(g.id)}${g.class}) answered ${a.answer}: ${oneLine(g.what || '')} | yes / no <reason> / hold | ${oneLine(a.reason || '-')}`
      + ` · type=${g.type || TYPE_OF[g.class]} · answerer=owner · source=${a.source} · proof=${a.proof} · nonce=${g.nonce} · predicted=- · predictor=- · user=${a.user} · msg=${g.msgs.join(',')} · at=${a.at}`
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
  const ctx = { cwd, sd, cfg, ap, chans: bindChannels(ap, { env, baseUrl, fetchImpl }), now, env, snapshot: true, errors: [], recorded: [], tgMax: null };
  try {
    if (!ttlOnly) {
      await flush(ctx);
      await firstSight(ctx);
      await readReplies(ctx);
      if (ctx.tgMax != null) write0600(offsetPath(sd), `${ctx.tgMax + 1}\n`); // only after the store holds the answers
    }
    await ttlPass(ctx);
    await flush(ctx);
    project2rows(ctx);
  } finally { release(); }
  if (ctx.errors.length) alertOnce(sd, `channel-down ${new Date(now()).toISOString().slice(0, 10)}`, `⚠️ ${cfg.project}: channel-down ${new Date(now()).toISOString().slice(0, 10)} — ${[...new Set(ctx.errors)].join('; ')}. Gates stay open; the outbox retries every tick.`, now(), env);
  const v = gateView(cwd, sd);
  return { code: 0, recorded: ctx.recorded, errors: ctx.errors, line: redact(`poll: ${ctx.recorded.length} answer(s) recorded, ${v.blocking.length} gate(s) waiting${ctx.errors.length ? `, ${ctx.errors.length} channel error(s)` : ''}`, env) };
}
export const expire = (deps = {}) => poll({ ...deps, ttlOnly: true });

// ── reconcile (G2): after a state-tampered stop, re-verify every line after the baseline ──
export async function reconcile({ cwd = process.cwd(), baseline = null, dryRun = true, baseUrl = null, now = Date.now, env = process.env, fetchImpl = globalThis.fetch } = {}) {
  const sd = stateDir(cwd);
  let cfg;
  let ap;
  try { ({ cfg, ap } = loadApprover(cwd)); } catch (e) { cfg = { project: path.basename(cwd) }; ap = { route: 'owner', channels: [], owner_ids: [], client_ids: [], client_may: [] }; }
  const chans = bindChannels(ap, { env, baseUrl, fetchImpl });
  const ctx = { cwd, sd, cfg, ap, chans, now, env, errors: [] };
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
    if (!fetched.has(k)) { try { fetched.set(k, await c.impl.fetchReplies(c, [mid], ctx)); } catch (e) { fetched.set(k, { error: redact(e.message, env) }); } }
    return fetched.get(k);
  };
  for (const e of entries) {
    if (e.off < from) { accepted.push(e); continue; }
    const why = await verifyLine(ctx, e, project(accepted).gates, fetchOn);
    if (why) voids.push({ n: e.n, id: e.ev && typeof e.ev.id === 'string' ? e.ev.id : null, event: e.ev && e.ev.event, why: why.why, telegram: !!why.telegram });
    else accepted.push(e);
  }
  const lines = [`reconcile: ${okBase ? `lines after the begin-time baseline (${from} bytes)` : 'the WHOLE store (no usable baseline)'} — ${voids.length} line(s) ${dryRun ? 'would be' : 'are'} void`];
  for (const v of voids) lines.push(`  void line ${v.n}: ${v.event || '?'} ${v.id || '-'} — ${v.why}${v.telegram ? ' (a Telegram answer can never be re-verified: the gate is asked again)' : ''}`);
  if (!dryRun && voids.length) {
    const t = now();
    for (const v of voids) appendEvent(sd, { event: 'void', id: v.id, at: utcSec(t), why: `reconcile: ${v.why}`, line: v.n });
    // N1: re-read and prove every intended void took effect; otherwise throw, so that
    // `resume --confirm-approvers` leaves TAMPERED and STOP in place.
    const { voidLines } = project(readStore(sd));
    const lost = voids.filter((v) => !voidLines.has(v.n));
    if (lost.length) throw new GateError(2, `reconcile: ${lost.length} void(s) did not take effect (lines ${lost.map((v) => v.n).join(', ')}) — the answer store is not as written; TAMPERED and STOP stay`);
    alert(sd, `🛑 ${cfg.project}: reconcile voided ${voids.length} answer-store line(s) after a state-tampered stop: ${voids.map((v) => `${v.event} ${v.id}`).join(', ')}.`, t, env);
    const { gates } = project(readStore(sd));
    for (const v of voids.filter((x) => x.telegram && x.id)) {
      const g = gates.get(v.id);
      if (g && (g.state === 'open' || g.state === 'hold')) for (const ch of new Set(g.msgs.map(refChannel))) outboxAdd(sd, { id: g.id, channel: ch, kind: 'reminder', text: `⏰ ${cfg.project} asks again: ${oneLine(g.what || g.class)} (gate ${g.id}) — your earlier answer could not be re-verified. Reply yes, no <reason>, or hold.` }, t);
    }
    project2rows({ ...ctx, snapshot: false });
  }
  return { voids, lines, scope: okBase ? 'after-baseline' : 'whole' };
}
async function verifyLine(ctx, e, gates, fetchOn) {
  const ev = e.ev;
  if (!ev || typeof ev.event !== 'string') return { why: 'unparsable line' };
  // Nothing legitimate writes a void during a round: one after the baseline is never trusted (B2).
  if (ev.event === 'void') return { why: 'a void after the baseline is never trusted' };
  const g = gates.get(ev.id);
  const chanOf = (ref) => ctx.chans.find((c) => c.name === refChannel(String(ref)));
  if (ev.event === 'opened') {
    if (ev.class == null && ev.nonce == null && ev.q == null) return null; // grants nothing
    const msgs = Array.isArray(ev.msgs) ? ev.msgs : [];
    if (!msgs.length && !g) return { why: 'a bound snapshot with no message' };
    for (const ref of msgs) {
      const c = chanOf(ref);
      if (!c) return { why: `no configured channel for ${ref}` };
      if (c.kind === 'telegram') return { why: 'a Telegram message cannot be re-read', telegram: true };
      const got = await fetchOn(c, refMid(ref));
      if (got.error) return { why: `channel: ${got.error}` };
      const ml = machineLine(got.parents.get(refMid(ref)) && got.parents.get(refMid(ref)).bot ? got.parents.get(refMid(ref)).text : '');
      const cls = ev.class ?? (g && g.class);
      const nonce = ev.nonce ?? (g && g.nonce);
      const q = ev.q ?? (g && g.q);
      if (!ml || ml.id !== ev.id || ml.cls !== cls || ml.nonce !== nonce || !q || !String(q).startsWith(ml.q16)) return { why: 'the bot-authored message does not carry this snapshot' };
    }
    return null;
  }
  if ((ev.event === 'held' || ev.event === 'answered') && String(ev.channel || '').startsWith('telegram:')) return { why: 'a Telegram answer cannot be re-read', telegram: true };
  if (!g || !g.nonce) return { why: 'no verified snapshot for this gate' };
  if (ev.event === 'acted') return g.state === 'answered' && Number.isInteger(ev.round) ? null : { why: 'no verified answer to act on' };
  if (ev.event === 'expired') return g.state === 'open' && ctx.now() - (Date.parse(g.at) || ctx.now()) >= TTL_H * HOUR ? null : { why: 'not past its TTL' };
  if (ev.event !== 'held' && ev.event !== 'answered') return { why: `unknown event ${oneLine(ev.event, 20)}` };
  if (ev.event === 'held' ? g.state !== 'open' : !(g.state === 'open' || g.state === 'hold')) return { why: 'the gate was not in a state to take it' };
  const ch = String(ev.channel || '');
  const c = ctx.chans.find((x) => x.name === ch);
  const ref = g.msgs.find((m) => refChannel(m) === ch);
  if (!c || !ref) return { why: `no configured channel ${oneLine(ch, 40)} for this gate` };
  const got = await fetchOn(c, refMid(ref));
  if (got.error) return { why: `channel: ${got.error}` };
  if (!boundOk(g, refMid(ref), ref, got.parents.get(refMid(ref)))) return { why: 'the gate message no longer carries its snapshot' };
  const reply = got.replies.find((r) => r.reply_id === ev.reply_id);
  if (!reply) return { why: 'no such reply on the channel' };
  const v = c.impl.verify(reply);
  const role = roleOf(ctx.ap, g, v);
  if (!v || v.user !== ev.user || !role || ev.source !== `${role} via ${c.kind}:${reply.answer ? reply.mid : reply.reply_id}`) return { why: 'the sender is not an allowed approver' };
  const a = answerFrom(reply, g);
  if (!a) return { why: 'the reply is not an answer' };
  if (ev.event === 'held' ? a.kind !== 'hold' : (a.kind === 'hold' || ev.answer !== answerWord(g.class, a.kind))) return { why: 'the reply says something else' };
  return null;
}

// ── status ─────────────────────────────────────────────────────────────────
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

// ── CLI ────────────────────────────────────────────────────────────────────
export function helpText() {
  const lines = readFileSync(SELF, 'utf8').split('\n');
  return lines.slice(1, lines.findIndex((l) => l.startsWith('import '))).map((l) => l.replace(/^\/\/ ?/, '')).join('\n').trimEnd();
}
export async function main(argv = process.argv.slice(2)) {
  if (!argv.length || argv[0] === '--help' || argv[0] === '-h' || argv[0] === 'help') { console.log(helpText()); return argv.length ? 0 : 1; }
  const verb = argv[0];
  if (verb.startsWith('-')) throw new GateError(1, 'the verb comes first: gate.mjs open|poll|status|expire|reconcile …');
  const o = parseArgs(argv.slice(1));
  const cwd = process.cwd();
  const say = (l) => console.log(redact(l));
  switch (verb) {
    case 'open': { const r = await open({ class: o.class, what: o.what, does: o.does, yes: o.yes, no: o.no, type: o.type, unit: o.unit, link: o.link }, { cwd }); say(r.line); return r.code; }
    case 'poll': { const r = await poll({ cwd }); say(r.line); return r.code; }
    case 'expire': { if (o._.length || o.force) throw new GateError(1, 'expire takes no arguments here (the TTL pass); `expire --force <id>` is not built yet'); const r = await expire({ cwd }); say(r.line); return r.code; }
    case 'status': { for (const l of statusLines(cwd, o._[0] || null)) say(l); return 0; }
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
      throw new GateError(1, `unknown verb ${oneLine(verb, 30)} — gate.mjs open|poll|status|expire|reconcile (there is no answer or record verb: only the owner's channel reply answers a gate)`);
  }
}
const isEntryPoint = () => {
  if (!process.argv[1]) return false;
  try { return realpathSync(process.argv[1]) === realpathSync(SELF); } catch { return path.resolve(process.argv[1]) === SELF; }
};
if (isEntryPoint()) {
  main().then((c) => process.exit(c), (e) => { console.error(redact(`gate: ${e.message}`)); process.exit(e instanceof GateError ? e.code : 1); });
}
