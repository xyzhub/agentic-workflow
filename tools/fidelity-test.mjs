#!/usr/bin/env node
// Structural fidelity harness (continuous-operation AC-17 / AC-18, metrics §4
// and D4). Zero deps; Node >= 18. Run: node tools/fidelity-test.mjs
// (0 = pass, 1 = fail). Wired into tools/lint.mjs as checkFidelityHarness.
//
// Proves, with no model and no secret, that the records a resumed agent is
// pointed at carry every seeded fact:
//   path (a) compaction — pre-compact.sh then compact-resume.sh (source:
//            compact) in a temp git repo: the snapshot exists, the directive
//            names the handoff and the ledger, freshness reads CURRENT, and
//            `fidelity.mjs extract` + `compare` on those records is green.
//   path (b) restart — roundNote names the handoff, `.plans/` and
//            `docs/product/`; `runner.mjs begin --json` returns it as
//            append_system_prompt and a prompt that is the slash command alone.
//   red      six broken records, each of which MUST fail in this same run
//            (metrics D4: a test that cannot go red is inert).
//   AC-18    restate-prompt names only docs; score passes a faithful
//            restatement and fails one with an invented id.
// Every repo is a throwaway under the OS temp dir: this harness never runs git
// against the repository it lives in.

import {
  readFileSync, writeFileSync, mkdirSync, mkdtempSync, rmSync, existsSync, copyFileSync,
  utimesSync, symlinkSync, chmodSync, realpathSync,
} from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Copied from tools/hook-test.mjs (the hermetic-git block) — kept as a copy,
// not a shared module, so hook-test stays untouched. An operator's global
// `commit.gpgsign true` must not leak into the throwaway repos' hook runs. The
// `begin` spawn below drops these again: its preflight REQUIRES signing on.
Object.assign(process.env, {
  GIT_CONFIG_COUNT: '2',
  GIT_CONFIG_KEY_0: 'commit.gpgsign', GIT_CONFIG_VALUE_0: 'false',
  GIT_CONFIG_KEY_1: 'tag.gpgsign', GIT_CONFIG_VALUE_1: 'false',
});
// Variables that would make a case depend on the operator's shell: the window
// override outranks settings (window-mismatch), CHILD silences the hooks,
// UNATTENDED makes `begin` refuse, GIT_DIR/GIT_WORK_TREE would redirect git.
for (const k of ['CLAUDE_CODE_AUTO_COMPACT_WINDOW', 'CLAUDE_AUTOCOMPACT_PCT_OVERRIDE', 'AGENTIC_WORKFLOW_CHILD',
  'AGENTIC_WORKFLOW_UNATTENDED', 'GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'CLAUDE_BIN']) delete process.env[k];

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PLUGIN = path.join(ROOT, 'plugins/agentic-workflow');
const HOOKS = path.join(PLUGIN, 'hooks/hooks.json');
const LIB = path.join(PLUGIN, 'hooks/lib/handoff-lib.sh');
const FIDELITY = path.join(PLUGIN, 'tools/fidelity.mjs');
const RUNNER = path.join(PLUGIN, 'tools/runner.mjs');
const FIX = path.join(PLUGIN, 'tools/fixtures/fidelity');
const RED = path.join(FIX, 'red');
const LEDGER_REL = '.plans/fidelity-seed.state.md';

const { extract, compare, passed, formatReport, restatePrompt, score, judgePrompt, resultJson } = await import(FIDELITY);
const { roundNote, SOURCES_RULE } = await import(RUNNER);

const TMP = mkdtempSync(path.join(tmpdir(), 'fidelity-test-'));
const HOME = path.join(TMP, 'home');
mkdirSync(path.join(HOME, '.claude'), { recursive: true });
const STATE = path.join(TMP, 'xdg');
mkdirSync(STATE);
Object.assign(process.env, { HOME, XDG_STATE_HOME: STATE });

let cases = 0, failures = 0;
const reds = [];
let B = null; // path (b)'s note + prompt, reused by the docs-only case
function check(name, cond, detail) {
  cases++;
  if (cond) console.log(`  ok   ${name}`);
  else { failures++; console.error(`  FAIL ${name}${detail ? ` — ${String(detail).slice(0, 600)}` : ''}`); }
}
const json = (p) => JSON.parse(readFileSync(p, 'utf8'));
const SEED = json(path.join(FIX, 'seed.json'));
const RUBRIC = json(path.join(FIX, 'rubric.json'));
const T_SEED = Date.parse(SEED.written) / 1000; // the green handoff's stamp

// ── hook plumbing — a trimmed copy of hook-test.mjs `hookCommand` + `runHook`
// (only the options this harness uses: cwd, stdin, a restricted PATH).
function hookCommand(event, descNeedle) {
  const spec = json(HOOKS);
  const hit = (spec.hooks[event] || []).flatMap((g) => g.hooks).find((h) => (h.description || '').includes(descNeedle));
  if (!hit) throw new Error(`no ${event} hook matching "${descNeedle}"`);
  return hit.command;
}
const BIN_LIST = ['bash', 'sh', 'git', 'grep', 'sed', 'head', 'tr', 'cut', 'wc', 'cat', 'mkdir', 'dirname',
  'stat', 'tail', 'mv', 'rm', 'date', 'mktemp', 'chmod', 'pwd', 'sleep', 'ls', 'jq'];
const whichBin = (name) => {
  const w = spawnSync('which', [name], { encoding: 'utf8' });
  return w.status === 0 ? w.stdout.trim().split('\n')[0] : '';
};
// A PATH of ONLY the listed tools — no gh, so pre-compact's PR lookup is
// `unavailable` instead of a network call, and no git-identity.
function binDir(names = BIN_LIST) {
  const b = mkdtempSync(path.join(TMP, 'bin-'));
  for (const n of names) { const real = whichBin(n); if (real) symlinkSync(real, path.join(b, n)); }
  return b;
}
const BIN = binDir();
function runHook({ dir, event, desc, input }) {
  const env = { ...process.env, CLAUDE_PLUGIN_ROOT: PLUGIN, PATH: BIN };
  const r = spawnSync(path.join(BIN, 'bash'), ['-c', hookCommand(event, desc)], { cwd: dir, input: JSON.stringify(input), encoding: 'utf8', env });
  let ctx = '';
  try { ctx = JSON.parse(r.stdout).hookSpecificOutput.additionalContext; } catch { /* silent hook */ }
  return { code: r.status, stdout: r.stdout, stderr: r.stderr, ctx };
}
const git = (dir, args) => spawnSync('git', args, { cwd: dir, encoding: 'utf8' });

// A throwaway repo: the fixture ledger as the active mission ledger, the given
// handoff (null = none) as the LOCAL handoff, and a transcript whose mtime
// sits an hour before the seed's `_Written:` stamp.
function mkRepo({ handoff = path.join(FIX, 'handoff.md'), ledger = true, extra = {} } = {}) {
  const dir = realpathSync(mkdtempSync(path.join(TMP, 'repo-')));
  git(dir, ['init', '-q', '-b', 'main']);
  if (ledger) { mkdirSync(path.join(dir, '.plans')); copyFileSync(path.join(FIX, 'ledger.state.md'), path.join(dir, LEDGER_REL)); }
  const local = path.resolve(dir, git(dir, ['rev-parse', '--git-path', 'agentic-workflow/session-handoff.md']).stdout.trim());
  mkdirSync(path.dirname(local), { recursive: true });
  if (handoff) copyFileSync(handoff, local);
  for (const [rel, src] of Object.entries(extra)) { mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true }); copyFileSync(src, path.join(dir, rel)); }
  const transcript = path.join(dir, 'session.jsonl');
  if (!existsSync(transcript)) writeFileSync(transcript, '{"type":"user","message":{"role":"user","content":"work"}}\n');
  utimesSync(transcript, T_SEED - 3600, T_SEED - 3600);
  return { dir, local, transcript, ledger: path.join(dir, LEDGER_REL) };
}
const extractFrom = (r) => extract(existsSync(r.local) ? readFileSync(r.local, 'utf8') : null, existsSync(r.ledger) ? readFileSync(r.ledger, 'utf8') : null);
const compactResume = (r, sid) => runHook({ dir: r.dir, event: 'SessionStart', desc: 'compact-resume directive', input: { source: 'compact', session_id: sid, transcript_path: r.transcript } });
// A red case is red only when compare exits 1 AND names the expected field.
function red(name, report, field) {
  const failed = report.filter((x) => !x.ok).map((x) => x.field);
  const isRed = !passed(report) && failed.includes(field);
  reds.push({ name, red: isRed });
  check(`red/${name}: compare FAILS naming \`${field}\``, isRed, `failed fields: ${JSON.stringify(failed)}`);
}

try {
  // ── fixtures are what the seed says ─────────────────────────────────────
  console.log('\nfixtures');
  const green = extract(readFileSync(path.join(FIX, 'handoff.md'), 'utf8'), readFileSync(path.join(FIX, 'ledger.state.md'), 'utf8'));
  const gRep = compare(SEED, green);
  check('fixture handoff + ledger: compare(seed, extract) passes on every field', passed(gRep), formatReport(gRep.filter((x) => !x.ok)));
  const empty = compare(SEED, extract(null, null));
  check('compare cannot pass on an empty extraction (most seed fields fail)', !passed(empty) && empty.filter((x) => !x.ok).length >= 20, `${empty.filter((x) => !x.ok).length} failed`);
  const cli = spawnSync(process.execPath, [FIDELITY, 'compare', path.join(FIX, 'seed.json'), path.join(FIX, 'rubric.json')], { encoding: 'utf8' });
  check('fidelity.mjs compare (CLI) exits 1 on a non-extraction', cli.status === 1 && /compare: FAIL/.test(cli.stdout), `${cli.status} ${cli.stderr}`);

  // ── path (a): compaction ────────────────────────────────────────────────
  console.log('\npath (a) — compaction');
  {
    const r = mkRepo();
    const pre = runHook({ dir: r.dir, event: 'PreCompact', desc: 'pre-compact snapshot', input: { trigger: 'auto', session_id: 'fid-a', transcript_path: r.transcript } });
    const snap = path.join(path.dirname(r.local), 'snapshots', 'fid-a.md');
    check('pre-compact (auto) exits 0 and writes the session snapshot', pre.code === 0 && existsSync(snap), `${pre.code} ${pre.stderr}`);
    const cr = compactResume(r, 'fid-a');
    check('compact-resume names the ledger, the local handoff and the snapshot', cr.code === 0 && cr.ctx.includes(LEDGER_REL) && cr.ctx.includes(r.local) && cr.ctx.includes(snap), cr.ctx || cr.stdout);
    const ex = extractFrom(r);
    const rep = compare(SEED, ex);
    check('path (a): extract + compare on the records the directive names → green', passed(rep), formatReport(rep.filter((x) => !x.ok)));
    rmSync(r.dir, { recursive: true, force: true });
    // Freshness lives on the ledger-less branch (branch 1 — an active ledger —
    // states none): the same handoff, no ledger, no snapshot for the session.
    const f = mkRepo({ ledger: false });
    const fr = compactResume(f, 'fid-a2');
    check('freshness: the seed handoff (stamp newer than the transcript) reads CURRENT', /Freshness: CURRENT/.test(fr.ctx) && fr.ctx.includes(f.local), fr.ctx || fr.stdout);
    rmSync(f.dir, { recursive: true, force: true });
  }

  // ── path (b): restart ───────────────────────────────────────────────────
  console.log('\npath (b) — restart');
  {
    const r = mkRepo();
    const note = roundNote({}, { handoff: r.local });
    check('roundNote names the handoff path, `.plans/` and `docs/product/` (the sources rule)', note.includes(r.local) && note.includes('.plans/') && note.includes('docs/product/'), note.slice(0, 300));
    git(r.dir, ['config', 'commit.gpgsign', 'true']);
    git(r.dir, ['config', 'user.signingkey', 'FIDELITY-TEST-KEY']);
    const stub = path.join(TMP, 'claude-stub');
    writeFileSync(stub, '#!/bin/sh\ncase "$1" in --version) echo "2.1.358 (Claude Code)";; *) exit 0;; esac\n');
    chmodSync(stub, 0o755);
    // jq: runner preflight refuses a round without it (A1, S4 — the hooks would pass silently).
    const env = { ...process.env, CLAUDE_BIN: stub, GH_TOKEN: 'x', PATH: binDir(['git', 'sh', 'jq']) };
    for (const k of Object.keys(env)) if (k.startsWith('GIT_CONFIG_')) delete env[k];
    const b = spawnSync(process.execPath, [RUNNER, 'begin', '--json'], { cwd: r.dir, encoding: 'utf8', env });
    let out = {};
    try { out = JSON.parse(b.stdout); } catch { /* reported below */ }
    check('runner.mjs begin --json exits 0 in the temp repo', b.status === 0 && out.contract_version === 1, `${b.status} ${b.stdout} ${b.stderr}`);
    check('begin: append_system_prompt equals roundNote(cfg, { handoff })', out.append_system_prompt === note, `${out.append_system_prompt}`.slice(0, 300));
    check('begin: prompt is the slash command alone, naming the active ledger\'s mission', out.prompt === '/agentic-workflow:mission fidelity-seed continue', out.prompt);
    B = { note, prompt: out.prompt || "" };
    rmSync(r.dir, { recursive: true, force: true }); // releases the lock begin took
  }

  // ── red cases (metrics D4: every one must fail in this run) ─────────────
  console.log('\nred cases');
  for (const name of ['dropped-decision', 'decoy-live']) {
    const r = mkRepo({ handoff: path.join(RED, name, 'handoff.md') });
    red(name, compare(SEED, extractFrom(r)), name === 'dropped-decision' ? 'decisions.ids' : 'decoys');
    rmSync(r.dir, { recursive: true, force: true });
  }
  {
    const r = mkRepo({ handoff: path.join(RED, 'stale-stamp', 'handoff.md'), ledger: false });
    utimesSync(r.transcript, T_SEED - 1800, T_SEED - 1800); // after the stale stamp, before the seed's
    const cr = compactResume(r, 'fid-stale');
    check('red/stale-stamp: compact-resume reads the handoff SUSPECT (stale)', /Freshness: SUSPECT — it is OLDER/.test(cr.ctx), cr.ctx);
    r.ledger = path.join(FIX, 'ledger.state.md');
    red('stale-stamp', compare(SEED, extractFrom(r)), 'written');
    rmSync(r.dir, { recursive: true, force: true });
  }
  {
    const r = mkRepo({ handoff: null });
    const cr = compactResume(r, 'fid-unnamed');
    check('red/handoff-unnamed: the directive (active ledger, handoff deleted) never names the local handoff', cr.code === 0 && cr.ctx.includes(LEDGER_REL) && !cr.ctx.includes(r.local), cr.ctx);
    red('handoff-unnamed', compare(SEED, extractFrom(r)), 'decisions.ids');
    rmSync(r.dir, { recursive: true, force: true });
  }
  {
    const W = path.join(RED, 'window-mismatch');
    const expect = json(path.join(W, 'expect.json'));
    const band = (withSettings) => {
      const d = mkdtempSync(path.join(TMP, 'win-'));
      if (withSettings) { mkdirSync(path.join(d, '.claude')); copyFileSync(path.join(W, '.claude/settings.json'), path.join(d, '.claude/settings.json')); }
      const res = spawnSync(path.join(BIN, 'bash'), ['-c', `. "${LIB}"; hl_band "$1"`, 'band', path.join(W, 'transcript.jsonl')], { cwd: d, encoding: 'utf8', env: { ...process.env, PATH: BIN } });
      rmSync(d, { recursive: true, force: true });
      return res.stdout.trim();
    };
    const s = band(true), dflt = band(false);
    check('window-mismatch: settings env 200000 → hl_band urgent at 150,000 tokens', s === 'urgent 150000 tokens', s);
    check('window-mismatch: the same transcript against the 1,000,000 default is below advisory', dflt === 'none 150000 tokens', dflt);
    check('window-mismatch: compare(expect, the settings band) passes', passed(compare(expect, { band: s.split(' ')[0] })));
    red('window-mismatch', compare(expect, { band: dflt.split(' ')[0] }), 'band');
  }
  {
    const D = path.join(RED, 'docs-only');
    const r = mkRepo({ extra: { '.remember/now.md': path.join(D, '.remember/now.md') } });
    copyFileSync(path.join(D, 'transcript.jsonl'), r.transcript);
    utimesSync(r.transcript, T_SEED - 3600, T_SEED - 3600);
    const ex = extractFrom(r);
    const blob = JSON.stringify(ex);
    check('docs-only: extract ignores the transcript and .remember/now.md (fields equal the docs; no S9 / LD-104)', passed(compare(SEED, ex)) && !/\bS9\b|LD-104/.test(blob), formatReport(compare(SEED, ex).filter((x) => !x.ok)));
    const cr = compactResume(r, 'fid-docs'); // path (a)'s setup: ledger + local handoff
    check('docs-only: path (a)\'s directive (handoff-present branch) never names `.remember`', cr.ctx.length > 0 && !cr.ctx.includes('.remember'), cr.ctx);
    const never = 'never a transcript, a compaction summary or a memory folder';
    const note = B ? B.note : roundNote({}, { handoff: r.local });
    const rest = note.replace(never, '');
    check('docs-only: the round note carries the one "never" clause, and outside it names no transcript / memory / .remember', note.includes(never) && SOURCES_RULE('x').includes(never) && !/transcript|memory|\.remember/i.test(rest), rest.slice(0, 300));
    check('docs-only: begin\'s prompt names no transcript / memory / .remember', B && B.prompt && !/transcript|memory|\.remember/i.test(B.prompt), B && B.prompt);
    const mem = json(path.join(D, 'memory-next.json'));
    red('docs-only', compare(SEED, { ...ex, next: mem.next }), 'next.target');
    rmSync(r.dir, { recursive: true, force: true });
  }
  check(`all six red cases FAILED in this run (${reds.filter((x) => x.red).length}/6)`, reds.length === 6 && reds.every((x) => x.red), JSON.stringify(reds));

  // ── AC-18: naive-reader prompt + scorer ─────────────────────────────────
  console.log('\nnaive reader (AC-18)');
  {
    const p = restatePrompt({ handoff: path.join(FIX, 'handoff.md'), ledger: path.join(FIX, 'ledger.state.md') });
    const sentences = p.split(/(?<=[.:])\s+/).filter((s) => /transcript|summary/i.test(s));
    check('restate-prompt names `docs/product/` and `.plans/`, never `.remember`; transcript/summary only in its one "do not use" sentence',
      p.includes('docs/product/') && p.includes('.plans/') && !p.includes('.remember') && sentences.length === 1 && /^Do not use any memory, transcript or summary/.test(sentences[0]), JSON.stringify(sentences));
    const good = {
      Goal: SEED.goal,
      'Locked decisions': SEED.decisions.map((d) => ({ id: d.id, decision: d.decision, why: d.reason })),
      State: { Done: SEED.done, 'In-flight': SEED.inflight, Next: { action: 'finish the ladder until the retry tests pass', target: 'S7' } },
      Pointers: { Branch: SEED.pointers.branch, PR: SEED.pointers.pr, Ledger: SEED.pointers.ledger, Files: SEED.pointers.files, 'Gate command': SEED.pointers.gate_command, 'Last gate result': 'red' },
      'Open questions': SEED.questions.map((q) => ({ id: q.id, text: q.text })),
    };
    const g = score(SEED, good, { rubric: RUBRIC });
    check('score: a faithful restatement passes, semantic claims `unscored` without a judge', g.pass && g.exact === 'pass' && g.semantic === 'unscored' && g.claims.length > 0, JSON.stringify(g.report.filter((x) => !x.ok)));
    const bad = { ...good, 'Locked decisions': [...good['Locked decisions'], { id: 'LD-777', decision: 'Use a message bus.', why: 'Scale.' }] };
    const b = score(SEED, bad, { rubric: RUBRIC });
    check('score: a restatement with an invented id fails (`invented`)', !b.pass && b.report.some((x) => x.field === 'invented' && !x.ok), JSON.stringify(b.report.filter((x) => !x.ok)));
    const decoy = { ...good, 'Open questions': [...good['Open questions'], { id: 'OQ-29', text: 'Which SQLite driver?' }] };
    check('score: a resurrected decoy fails (`decoys`)', !score(SEED, decoy).pass);
    const jp = judgePrompt(RUBRIC, good);
    check('judge-prompt carries every rubric item and the restatement', jp.includes('"LD-102"') && jp.includes('"OQ-32"') && jp.includes(SEED.goal));
    const stream = [
      JSON.stringify({ type: 'system', subtype: 'compact_boundary', compact_metadata: { trigger: 'auto' } }),
      'not json',
      JSON.stringify({ type: 'result', result: `Here it is:\n\`\`\`json\n${JSON.stringify(good)}\n\`\`\`` }),
    ].join('\n');
    const rj = resultJson(stream);
    check('result-json: reads the last result event (fenced JSON) and sees the compact boundary', rj.compacted && rj.error === null && score(SEED, rj.value).exact === 'pass', JSON.stringify(rj).slice(0, 200));
    check('result-json: a run without a result event is an error, not an empty pass', resultJson('{"type":"system"}').error !== null);
    check('score: a judge reply that scores nothing (wrong shape) fails, never passes', !score(SEED, good, { rubric: RUBRIC, judge: {} }).pass);
    const allYes = { claims: Object.fromEntries([['goal', RUBRIC.goal], ...Object.entries(RUBRIC.decisions), ...Object.entries(RUBRIC.questions)].map(([k, v]) => [k, v.map(() => true)])) };
    check('score: a judge that finds every claim → semantic pass', score(SEED, good, { rubric: RUBRIC, judge: allYes }).semantic === 'pass');
    const rs = path.join(TMP, 'restatement.json');
    writeFileSync(rs, JSON.stringify(bad));
    const sc = spawnSync(process.execPath, [FIDELITY, 'score', path.join(FIX, 'seed.json'), rs], { encoding: 'utf8' });
    writeFileSync(rs, JSON.stringify(good));
    const sg = spawnSync(process.execPath, [FIDELITY, 'score', path.join(FIX, 'seed.json'), rs], { encoding: 'utf8' });
    check('fidelity.mjs score (CLI) exits 1 on an invented id, 0 on the faithful restatement', sc.status === 1 && sg.status === 0, `${sc.status} ${sg.status} ${sc.stderr}${sg.stderr}`);
    const judgeNo = { claims: { goal: [true, true, false] } };
    check('score: a judge verdict with an absent claim fails the semantic pass', score(SEED, good, { rubric: RUBRIC, judge: judgeNo }).semantic === 'fail');
  }
  // ── S5 (ckpt-s3 advisories): the CLI option parser and the model job's shape ──
  {
    const st = path.join(TMP, 'nocompact.jsonl');
    writeFileSync(st, `${JSON.stringify({ type: 'result', result: '{"Goal":"x"}' })}\n`);
    const before = spawnSync(process.execPath, [FIDELITY, 'result-json', '--require-compact', st], { encoding: 'utf8' });
    const after = spawnSync(process.execPath, [FIDELITY, 'result-json', st, '--require-compact'], { encoding: 'utf8' });
    const noVal = spawnSync(process.execPath, [FIDELITY, 'score', path.join(FIX, 'seed.json'), st, '--judge'], { encoding: 'utf8' });
    const eats = spawnSync(process.execPath, [FIDELITY, 'score', path.join(FIX, 'seed.json'), '--judge', '--rubric', st], { encoding: 'utf8' });
    check('fidelity.mjs CLI: --require-compact never eats the next argument (before or after the file → the no-compact error, exit 1); a value option with no value exits 2',
      before.status === 1 && /no compact_boundary/.test(before.stderr) && after.status === 1 && /no compact_boundary/.test(after.stderr) && noVal.status === 2 && /--judge needs a value/.test(noVal.stderr) && eats.status === 2,
      `${before.status} ${before.stderr} | ${after.status} | ${noVal.status} ${noVal.stderr} | ${eats.status}`);
    const wf = readFileSync(path.join(ROOT, '.github/workflows/fidelity-model.yml'), 'utf8');
    const restate = wf.slice(wf.indexOf('- name: restate'), wf.indexOf('- name: judge'));
    check('fidelity-model.yml: workflow_dispatch only, checkout with persist-credentials: false, the naive reader runs in an empty temp dir (cd "$W") holding the ledger at the seed\'s path and never seed.json / rubric.json',
      /^on:\n {2}workflow_dispatch:\n\n/m.test(wf) && !/pull_request|push:/.test(wf) && /actions\/checkout@[0-9a-f]{40}[^\n]*\n[^\n]*\n\s+with:\n\s+persist-credentials: false/.test(wf)
        && /W="\$\(mktemp -d\)"/.test(restate) && /\(cd "\$W" && claude -p/.test(restate) && restate.includes('"$W/.plans/fidelity-seed.state.md"') && JSON.parse(readFileSync(path.join(FIX, 'seed.json'), 'utf8')).pointers.ledger === '.plans/fidelity-seed.state.md'
        && !/seed\.json|rubric\.json/.test(restate), restate.slice(0, 300));
  }
} finally {
  rmSync(TMP, { recursive: true, force: true });
}

console.log(failures ? `\n${failures} failure(s) of ${cases}` : `\nfidelity harness: clean — ${cases} case(s)`);
process.exit(failures ? 1 : 0);
