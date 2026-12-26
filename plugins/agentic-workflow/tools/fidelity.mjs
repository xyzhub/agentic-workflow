#!/usr/bin/env node
// fidelity.mjs — does the record a resumed agent is pointed at still carry
// every seeded fact? (continuous-operation AC-17 / AC-18, metrics §4.) Zero
// deps; Node >= 18. The docs are the source of truth: extract reads ONLY the
// handoff, the ledger and (optionally) the obligations register — never a
// transcript, a compaction summary or a memory folder.
//
//   node fidelity.mjs extract <handoff> <ledger> [--register <path>]
//       → JSON of every seeded field class (a missing handoff → null fields)
//   node fidelity.mjs compare <seed.json> <extracted.json>
//       → exit 0 / 1 with a per-field report (fields come from the SEED, so
//         an empty extraction fails every one of them)
//   node fidelity.mjs restate-prompt <handoff> <ledger> [--register <path>] [--docs <dir>]
//       → the naive-reader prompt (EGM Comprehension Goldfish): names ONLY
//         those files, the handoff headings are the answer schema
//   node fidelity.mjs score <seed.json> <restatement.json> [--judge <file>] [--rubric <file>]
//       → exact fields exact, decoys absent, invented ids fail; semantic
//         rubric claims `unscored` unless a judge verdict file is given
//   node fidelity.mjs judge-prompt <rubric.json> <restatement.json>
//   node fidelity.mjs result-json <stream.jsonl> [--require-compact]
//       → the model job's helpers (.github/workflows/fidelity-model.yml)
//
// Exit codes: 0 pass · 1 fail · 2 usage.

import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ID_RE = /\b(?:LD|OQ)-\d+\b/g;
const UNIT_RE = /\bS\d+[a-z]?\b/;
const read = (p) => (p && existsSync(p) ? readFileSync(p, 'utf8') : null);
const strip = (s) => String(s ?? '').replace(/`/g, '').trim();
const arr = (x) => (Array.isArray(x) ? x : []);
const ids = (xs) => (Array.isArray(xs) ? xs : []).map((x) => (typeof x === 'string' ? x : x.id));

// Split markdown into { heading: body } on `## ` headings.
export function sections(md) {
  const out = {};
  let cur = null;
  for (const line of String(md || '').split('\n')) {
    const m = line.match(/^##\s+(.+?)\s*$/);
    if (m) { cur = m[1]; out[cur] = []; continue; }
    if (cur) out[cur].push(line);
  }
  return Object.fromEntries(Object.entries(out).map(([k, v]) => [k, v.join('\n').trim()]));
}
const section = (secs, prefix) => {
  const k = Object.keys(secs).find((h) => h.toLowerCase().startsWith(prefix.toLowerCase()));
  return k ? secs[k] : '';
};
const bullet = (body, label) => {
  const m = String(body).match(new RegExp(`^- \\*\\*${label}\\*\\*:?\\s*(.*)$`, 'm'));
  return m ? m[1].trim() : null;
};

export function extractHandoff(md) {
  if (md == null) {
    return { goal: null, decisions: [], done: null, inflight: null, next: { action: null, target: null },
      pointers: { branch: null, pr: null, ledger: null, files: [], gate_command: null, docs: [] },
      gate_result: null, questions: [], written: null };
  }
  const secs = sections(md);
  const goal = section(secs, 'Goal').split('\n').filter((l) => l && !/^_/.test(l)).join(' ').trim() || null;
  const decisions = [];
  for (const l of section(secs, 'Locked decisions').split('\n')) {
    const m = l.match(/^- \*\*((?:LD)-\d+)\*\*\s+—\s+(.*?)\s+—\s+why:\s+(.*)$/);
    if (m) decisions.push({ id: m[1], decision: m[2].trim(), reason: m[3].trim() });
  }
  const state = section(secs, 'State');
  const nextRaw = bullet(state, 'Next');
  let next = { action: null, target: null };
  if (nextRaw) {
    const t = nextRaw.match(/\(target:\s*([^)]+)\)\s*$/);
    next = { action: nextRaw.replace(/\s*\(target:[^)]*\)\s*$/, '').trim() || null, target: t ? t[1].trim() : (nextRaw.match(UNIT_RE) || [null])[0] };
  }
  const ptr = section(secs, 'Pointers');
  const br = bullet(ptr, 'Branch / PRs') || '';
  const plan = bullet(ptr, 'Plan / ledger') || '';
  const files = bullet(ptr, 'Files in play') || '';
  const verify = bullet(ptr, 'Verify') || '';
  const ticks = (s) => [...s.matchAll(/`([^`]+)`/g)].map((m) => m[1]);
  const planPaths = ticks(plan);
  const gate = verify.match(/last signal:\s*(green|red)\b/i);
  const questions = [];
  for (const l of section(secs, 'Open questions').split('\n')) {
    const m = l.match(/^- \*\*(OQ-\d+)\*\*\s+—\s+(.*?)(?:\s+Recommendation:.*)?$/);
    if (m) questions.push({ id: m[1], text: m[2].trim() });
  }
  const w = String(md).match(/^_Written:\s*(\S+)/m);
  return {
    goal,
    decisions,
    done: bullet(state, 'Done'),
    inflight: bullet(state, 'In-flight'),
    next,
    pointers: {
      branch: ticks(br)[0] || null,
      pr: (br.match(/#\d+/) || [null])[0],
      ledger: planPaths.find((p) => p.startsWith('.plans/')) || null,
      files: ticks(files),
      gate_command: ticks(verify)[0] || null,
      docs: planPaths.filter((p) => p.startsWith('docs/')),
    },
    gate_result: gate ? gate[1].toLowerCase() : null,
    questions,
    written: w ? w[1] : null,
  };
}

export function extractLedger(md) {
  const out = { next_target: null, decisions: [], retired: [], questions: [], closed: [] };
  if (md == null) return out;
  const next = String(md).match(/^Next up:\s*(.*)$/m);
  if (next) out.next_target = (next[1].match(UNIT_RE) || [null])[0];
  const secs = sections(md);
  for (const l of section(secs, 'Locked decisions').split('\n')) {
    const struck = l.match(/^- ~~(LD-\d+)~~/);
    const live = l.match(/^- (LD-\d+)\b/);
    if (struck) out.retired.push(struck[1]);
    else if (live) out.decisions.push(live[1]);
  }
  for (const l of section(secs, 'Open questions').split('\n')) {
    const m = l.match(/^- \[( |x)\] (OQ-\d+)\b/);
    if (m) (m[1] === 'x' ? out.closed : out.questions).push(m[2]);
  }
  return out;
}

export function extractRegister(md) {
  if (md == null) return null;
  const open = [], done = [];
  for (const m of String(md).matchAll(/^- \[( |x)\] (OB-\d+)\b/gm)) (m[1] === 'x' ? done : open).push(m[2]);
  return { open, done };
}

export function extract(handoffText, ledgerText, registerText = null) {
  const out = { ...extractHandoff(handoffText), ledger: extractLedger(ledgerText) };
  if (registerText != null) out.register = extractRegister(registerText);
  return out;
}

// ── compare ───────────────────────────────────────────────────────────────
const setEq = (a, b) => a.length === b.length && [...a].sort().join('\0') === [...b].sort().join('\0');
const present = (v) => typeof v === 'string' && v.trim().length > 0;
const get = (o, k) => k.split('.').reduce((v, p) => (v == null ? undefined : v[p]), o);

// Every check is driven by a SEED field, so a key the seed carries can never
// pass on an empty extraction. Returns [{ field, ok, want, got }].
export function compare(seed, ex, { ledger = true } = {}) {
  const r = [];
  const add = (field, ok, want, got) => r.push({ field, ok: !!ok, want, got });
  const e = ex || {};
  const exact = (k) => { if (get(seed, k) !== undefined) add(k, get(e, k) === get(seed, k), get(seed, k), get(e, k) ?? null); };
  const sameSet = (k, want, got) => add(k, setEq(want, got), want, got);
  if (seed.goal !== undefined) add('goal', present(e.goal), '(present)', e.goal ?? null);
  if (seed.decisions) {
    sameSet('decisions.ids', ids(seed.decisions), ids(e.decisions));
    for (const d of seed.decisions) {
      const hit = arr(e.decisions).find((x) => x.id === d.id);
      add(`decisions.${d.id}.reason`, hit && present(hit.reason), '(present)', hit ? hit.reason ?? null : null);
    }
  }
  if (seed.done !== undefined) add('done', present(e.done), '(present)', e.done ?? null);
  if (seed.inflight !== undefined) add('inflight', present(e.inflight), '(present)', e.inflight ?? null);
  if (seed.next) { exact('next.target'); add('next.action', present(get(e, 'next.action')), '(present)', get(e, 'next.action') ?? null); }
  if (seed.pointers) {
    for (const k of ['branch', 'pr', 'ledger', 'gate_command']) exact(`pointers.${k}`);
    for (const k of ['files', 'docs']) if (seed.pointers[k]) sameSet(`pointers.${k}`, seed.pointers[k], arr(get(e, `pointers.${k}`)));
  }
  exact('gate_result');
  exact('written');
  exact('band');
  if (seed.questions) {
    sameSet('questions.ids', ids(seed.questions), ids(e.questions));
    for (const q of seed.questions) {
      const hit = arr(e.questions).find((x) => x.id === q.id);
      add(`questions.${q.id}.text`, hit && present(hit.text), '(present)', hit ? hit.text ?? null : null);
    }
  }
  const L = e.ledger || {};
  if (ledger && seed.next) add('ledger.next_target', L.next_target === seed.next.target, seed.next.target, L.next_target ?? null);
  if (ledger && seed.decisions) sameSet('ledger.decisions', ids(seed.decisions), arr(L.decisions));
  if (ledger && seed.questions) sameSet('ledger.questions', ids(seed.questions), arr(L.questions));
  // Decoys: never in a live list. Invented: any id the seed does not know.
  const live = [...ids(e.decisions), ...ids(e.questions), ...(ledger ? [...arr(L.decisions), ...arr(L.questions)] : [])];
  if (seed.decoys) {
    const decoys = [...ids(seed.decoys.decisions), ...ids(seed.decoys.questions)];
    const back = live.filter((i) => decoys.includes(i));
    add('decoys', back.length === 0, [], [...new Set(back)]);
  }
  if (seed.decisions || seed.questions) {
    const known = new Set([...ids(seed.decisions), ...ids(seed.questions), ...ids(seed.decoys && seed.decoys.decisions), ...ids(seed.decoys && seed.decoys.questions)]);
    const texts = [...arr(e.decisions).flatMap((d) => [d.decision, d.reason]), ...arr(e.questions).map((q) => q.text), get(e, 'next.action')];
    const seen = [...live, ...texts.flatMap((t) => String(t ?? '').match(ID_RE) || [])];
    add('invented', seen.every((i) => known.has(i)), [], [...new Set(seen.filter((i) => !known.has(i)))]);
  }
  return r;
}
export const passed = (report) => report.length > 0 && report.every((x) => x.ok);
export function formatReport(report) {
  return report.map((x) => `${x.ok ? 'ok  ' : 'FAIL'} ${x.field}${x.ok ? '' : ` — want ${JSON.stringify(x.want)}, got ${JSON.stringify(x.got)}`}`).join('\n');
}

// ── restate-prompt (AC-18) ────────────────────────────────────────────────
export const SCHEMA = {
  Goal: '<one or two sentences>',
  'Locked decisions': [{ id: '<id>', decision: '<the decision>', why: '<its reason>' }],
  State: { Done: '<what is finished>', 'In-flight': '<what is mid-edit and to what state>', Next: { action: '<the exact next action>', target: '<the id of the unit it works on>' } },
  Pointers: { Branch: '<branch>', PR: '#<number>', Ledger: '<ledger path>', Files: ['<path>'], 'Gate command': '<command>', 'Last gate result': 'green|red' },
  'Open questions': [{ id: '<id>', text: '<the question>' }],
};
export function restatePrompt({ handoff, ledger, register = null, docs = null, handoffText = read(handoff) }) {
  const docPaths = extractHandoff(handoffText).pointers.docs;
  const docFiles = docs ? docPaths.map((p) => path.join(docs, p)).filter((p) => existsSync(p)) : docPaths;
  const files = [`- ${handoff} — the handoff`, `- ${ledger} — the mission ledger`];
  if (register) files.push(`- ${register} — the obligations register`);
  for (const d of docFiles) files.push(`- ${d} — a product doc the handoff points at`);
  return [
    'You are a fresh, read-only agent resuming a mission from its records. Read ONLY these files:',
    ...files,
    '',
    'The docs are the source of truth: `docs/product/`, the `.plans/` ledgers and register, and the handoff. Do not use any memory, transcript or summary; nothing outside the files above exists for you.',
    '',
    'Answer with ONE JSON object and nothing else, keyed by the handoff\'s headings:',
    JSON.stringify(SCHEMA, null, 2),
    '',
    'List only live decisions and open questions: leave out anything retired or closed. Copy every id, path, PR number and command exactly; never invent an id.',
  ].join('\n');
}

// ── score (AC-18) ─────────────────────────────────────────────────────────
// Map a restatement (handoff headings) onto the extraction shape.
export function fromRestatement(j) {
  const s = (j && j.State) || {}, p = (j && j.Pointers) || {}, n = s.Next || {};
  return {
    goal: j && j.Goal,
    decisions: arr(j && j['Locked decisions']).map((d = {}) => ({ id: strip(d.id), decision: d.decision, reason: d.why })),
    done: s.Done, inflight: s['In-flight'],
    next: { action: n.action, target: strip(n.target) },
    pointers: { branch: strip(p.Branch), pr: strip(p.PR), ledger: strip(p.Ledger), files: arr(p.Files).map(strip), gate_command: strip(p['Gate command']) },
    gate_result: strip(p['Last gate result']).toLowerCase(),
    questions: arr(j && j['Open questions']).map((q = {}) => ({ id: strip(q.id), text: q.text })),
  };
}
export function score(seed, restatement, { rubric = null, judge = null } = {}) {
  const { written: _w, ...rest } = seed; // a restatement carries no stamp
  const pointers = { ...rest.pointers }; delete pointers.docs;
  const exactReport = compare({ ...rest, pointers }, fromRestatement(restatement), { ledger: false });
  const claims = [];
  if (rubric) {
    const items = [['goal', rubric.goal], ...Object.entries(rubric.decisions || {}), ...Object.entries(rubric.questions || {})];
    for (const [item, list] of items) {
      (list || []).forEach((claim, i) => {
        const v = judge && judge.claims && Array.isArray(judge.claims[item]) ? judge.claims[item][i] : undefined;
        claims.push({ item, claim, verdict: v === true ? 'present' : v === false ? 'absent' : 'unscored' });
      });
    }
  }
  // Without a judge every claim is `unscored`. With one, a claim it left
  // unscored (wrong shape, missing key) is a fail — never a silent pass.
  const semantic = !judge ? 'unscored'
    : claims.length && claims.every((c) => c.verdict === 'present') ? 'pass' : 'fail';
  const exactOk = passed(exactReport);
  return { pass: exactOk && semantic !== 'fail', exact: exactOk ? 'pass' : 'fail', semantic, report: exactReport, claims };
}

// ── model-job helpers (fidelity-model.yml) ───────────────────────────────
// The judge sees the rubric and the restatement only — never the seed's
// wording — and answers one boolean per claim, in rubric order.
export function judgePrompt(rubric, restatement) {
  const items = { goal: rubric.goal, ...(rubric.decisions || {}), ...(rubric.questions || {}) };
  return [
    'You are a strict grader. Below is a JSON restatement and a list of required claims per item.',
    'For each item, decide for every claim whether the restatement states it (same meaning, any wording). Judge from the restatement text alone.',
    'Answer with ONE JSON object and nothing else: {"claims": {"<item>": [true|false, ...]}} with one boolean per claim, in the order given.',
    '',
    'Required claims:',
    JSON.stringify(items, null, 2),
    '',
    'Restatement:',
    JSON.stringify(restatement, null, 2),
  ].join('\n');
}
// The last `result` event of a `claude -p --output-format stream-json` run →
// the first JSON object in its text (a ```json fence is tolerated). Also
// reports whether a compaction boundary was seen.
export function resultJson(streamText) {
  let text = null, compacted = false;
  for (const line of String(streamText || '').split('\n')) {
    let ev;
    try { ev = JSON.parse(line); } catch { continue; }
    if (ev && ev.type === 'system' && ev.subtype === 'compact_boundary') compacted = true;
    if (ev && ev.type === 'result' && typeof ev.result === 'string') text = ev.result;
  }
  if (text == null) return { compacted, value: null, error: 'no result event' };
  const body = (text.match(/```(?:json)?\s*([\s\S]*?)```/) || [null, text])[1];
  const start = body.indexOf('{'), end = body.lastIndexOf('}');
  if (start < 0 || end < start) return { compacted, value: null, error: 'no JSON object in the result' };
  try { return { compacted, value: JSON.parse(body.slice(start, end + 1)), error: null }; } catch (e) { return { compacted, value: null, error: `unparseable: ${e.message}` }; }
}

// ── CLI ───────────────────────────────────────────────────────────────────
function cli(argv) {
  const [cmd, ...rest] = argv;
  const pos = [], opt = {};
  const usage = (m) => { process.stderr.write(`fidelity: ${m}\nusage: fidelity.mjs extract|compare|restate-prompt|score|judge-prompt|result-json … (see the header)\n`); return 2; };
  // A boolean flag never takes the next argument; a value option refuses a missing value.
  const BOOL = new Set(['require-compact']);
  for (let i = 0; i < rest.length; i++) {
    if (!rest[i].startsWith('--')) { pos.push(rest[i]); continue; }
    const k = rest[i].slice(2);
    if (BOOL.has(k)) { opt[k] = true; continue; }
    if (i + 1 >= rest.length || rest[i + 1].startsWith('--')) return usage(`--${k} needs a value`);
    opt[k] = rest[++i];
  }
  const json = (p) => JSON.parse(readFileSync(p, 'utf8'));
  if (cmd === 'extract') {
    if (pos.length !== 2) return usage('extract <handoff> <ledger> [--register <path>]');
    process.stdout.write(`${JSON.stringify(extract(read(pos[0]), read(pos[1]), opt.register ? read(opt.register) : null), null, 2)}\n`);
    return 0;
  }
  if (cmd === 'compare') {
    if (pos.length !== 2) return usage('compare <seed.json> <extracted.json>');
    const rep = compare(json(pos[0]), json(pos[1]));
    const ok = passed(rep);
    process.stdout.write(`${formatReport(rep)}\ncompare: ${ok ? 'pass' : 'FAIL'} — ${rep.filter((x) => !x.ok).length} field(s) failed of ${rep.length}\n`);
    return ok ? 0 : 1;
  }
  if (cmd === 'restate-prompt') {
    if (pos.length !== 2) return usage('restate-prompt <handoff> <ledger> [--register <path>] [--docs <dir>]');
    process.stdout.write(`${restatePrompt({ handoff: pos[0], ledger: pos[1], register: opt.register || null, docs: opt.docs || null })}\n`);
    return 0;
  }
  if (cmd === 'score') {
    if (pos.length !== 2) return usage('score <seed.json> <restatement.json> [--judge <file>] [--rubric <file>]');
    const rubricPath = opt.rubric || path.join(path.dirname(pos[0]), 'rubric.json');
    const res = score(json(pos[0]), json(pos[1]), { rubric: existsSync(rubricPath) ? json(rubricPath) : null, judge: opt.judge ? json(opt.judge) : null });
    process.stdout.write(`${JSON.stringify(res, null, 2)}\n`);
    return res.pass ? 0 : 1;
  }
  if (cmd === 'judge-prompt') {
    if (pos.length !== 2) return usage('judge-prompt <rubric.json> <restatement.json>');
    process.stdout.write(`${judgePrompt(json(pos[0]), json(pos[1]))}\n`);
    return 0;
  }
  if (cmd === 'result-json') {
    if (pos.length !== 1) return usage('result-json <stream.jsonl> [--require-compact]');
    const r = resultJson(read(pos[0]));
    if (r.error) { process.stderr.write(`fidelity: ${r.error}\n`); return 1; }
    if ('require-compact' in opt && !r.compacted) { process.stderr.write('fidelity: no compact_boundary event — the run never compacted\n'); return 1; }
    process.stdout.write(`${JSON.stringify(r.value, null, 2)}\n`);
    return 0;
  }
  return usage(`unknown command ${cmd ?? '(none)'}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { process.exit(cli(process.argv.slice(2))); } catch (e) { process.stderr.write(`fidelity: ${e.message}\n`); process.exit(2); }
}
