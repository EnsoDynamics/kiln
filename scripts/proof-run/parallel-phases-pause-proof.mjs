// Opt-in, authenticated proof (Kiln Parallel Phases technical design, "Expected build spend"):
//   npm run build && node scripts/proof-run/parallel-phases-pause-proof.mjs
// Two phases with no dependency between them run at once in a disposable repository with a local
// bare origin: phase 1 on the installed Claude Code, phase 2 on the installed Codex, each with its
// installed Enso Method. While both run, the run's Pause now is pressed on the page's route. Proves
// that the Claude Code phase pauses, that the Codex phase, which can't be paused part way, finishes
// its phase and merges back under the pause, that the run comes to rest paused, and that Resume on
// the paused phase ends the run pause and lands it (AC-STOP-02, AC-STOP-03). Optional steps are
// off, and the run is set to pause after the two phases, so no audit or pull request starts.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { Engine } from '../../dist/engine/engine.js';
import { buildSnapshot } from '../../dist/engine/snapshot.js';
import { defaultSettings, prdTreeAtHead } from '../../dist/engine/worktree-setup.js';
import { startLocalServer } from '../../dist/server/local-server.js';
import { newPrdRecord } from '../../dist/state/new-record.js';

const root = realpathSync(mkdtempSync(join(tmpdir(), 'kiln-parallel-pause-proof-')));
const repository = join(root, 'greetings'); const stateDirectory = join(root, 'state', 'greetings');
mkdirSync(repository); mkdirSync(stateDirectory, { recursive: true });
const at = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
const git = (...args) => at(repository, ...args);
const origin = join(root, 'origin.git');
git('init', '-q', '--bare', '-b', 'develop', origin); git('init', '-q', '-b', 'develop');
git('config', 'user.name', 'Kiln Parallel Proof'); git('config', 'user.email', 'proof@example.invalid');
git('remote', 'add', 'origin', origin);
const directory = 'docs/prds/greetings'; mkdirSync(join(repository, directory), { recursive: true });
const seed = (path, text) => writeFileSync(join(repository, path), text);
seed('greetings.mjs', 'export const greetings = {\n  hello: (name) => `Hello, ${name}.`,\n};\n');
seed('greetings.test.mjs', "import assert from 'node:assert/strict';\nimport { greetings } from './greetings.mjs';\nassert.equal(greetings.hello('Ada'), 'Hello, Ada.');\nconsole.log('ok');\n");
seed('package.json', `${JSON.stringify({ name: 'greetings', private: true, type: 'module', scripts: { test: 'node greetings.test.mjs' } }, null, 2)}\n`);
seed('README.md', '# Greetings\n\nRun the tests with `npm test`. No credentials or services are needed, and there is no CI.\n');
seed(`${directory}/greetings-prd.md`, '# PRD: Greetings\n\n## Acceptance Criteria\n\n- [ ] **AC-GREET-01 — Greets formally.** `greetings.formal("Ada")` returns "Good day, Ada.".\n- [ ] **AC-GREET-02 — Says goodbye.** `greetings.goodbye("Ada")` returns "Goodbye, Ada.".\n');
seed(`${directory}/greetings-technical-design.md`, '# Technical design: Greetings\n\nEach greeting is one entry of the `greetings` object in `greetings.mjs`, added after the last one, with its assertion added at the end of `greetings.test.mjs` above the final line. Tests: `npm test`. No external access.\n');
for (const [id, slug, title] of [['1', 'formal', 'Formal greeting'], ['2', 'goodbye', 'Goodbye']]) seed(`${directory}/phase-${id}-${slug}.md`, `# Phase ${id}: ${title}\n\n**Parent PRD:** ${directory}/greetings-prd.md\n**Technical design:** ${directory}/greetings-technical-design.md\n\n## Acceptance criteria covered\nAC-GREET-0${id}\n\n## Phase dependencies\nNone\n`);
git('add', '-A'); git('commit', '-qm', 'docs(greetings): seed disposable parallel proof'); git('push', '-qu', 'origin', 'develop');
const base = git('rev-parse', 'HEAD');

const paths = { mainCheckoutPath: repository, repositoryName: 'greetings', folderName: 'greetings', prdDirectoryFromRoot: directory, featureName: 'Greetings' };
const settings = defaultSettings(paths, { branches: new Map([['develop', base]]), defaultBranch: 'develop' });
Object.assign(settings, { keepAwake: false, resumeAfterUsageLimit: false });
const record = newPrdRecord({ ...paths, github: 'proof/greetings', featureName: 'Greetings', settings });
record.settings.modelChoices.kept = { agentId: 'claude_code', model: 'sonnet', effort: 'medium' };
record.settings.modelChoices.phases['2'] = { agentId: 'codex', model: process.env.KILN_PROOF_CODEX_MODEL ?? 'gpt-6.1-sol', effort: 'medium' };
const prdTree = await prdTreeAtHead({ git: 'git', env: process.env }, repository, directory);
const started = Date.now(); const note = (text) => console.log(`${((Date.now() - started) / 1000).toFixed(0).padStart(4)}s  ${text}`);
const engine = new Engine({ paths, tools: { git: 'git', gh: 'gh', claude: 'claude', codex: 'codex' }, env: process.env, stateDirectory, record, ...(prdTree ? { prdTree } : {}), onTerminal: event => note(JSON.stringify(event)), sleepReader: { next: async () => [] } });
const until = async (what, condition, minutes) => { const deadline = Date.now() + minutes * 60_000; while (!(await condition())) { assert.ok(Date.now() < deadline, `Timed out waiting for ${what}`); assert.ok(!record.billing?.hold, `Billing hold: ${JSON.stringify(record.billing?.hold)}`); await delay(500); } };
let server;
console.log(JSON.stringify({ root }));
try {
  for (let i = 0; i < 240 && (engine.installedAgents().some(id => engine.readers[id].state.pending) || engine.billing.busy); i++) await delay(250);
  await engine.refreshAgents();
  server = await startLocalServer({ engine, port: 0, folderName: 'greetings', featureName: 'Greetings', token: record.token });
  const origin_ = new URL(server.address).origin;
  const post = async (path, body, phase) => { const response = await globalThis.fetch(`${origin_}/api/${path}`, { method: 'POST', headers: { Origin: origin_, 'X-Kiln-Token': record.token, 'Content-Type': 'application/json', ...(phase ? { 'X-Kiln-Phase': phase } : {}) }, body: JSON.stringify(body) }); return { status: response.status, body: await response.json() }; };
  assert.equal((await engine.changeSettings({ phasesRun: { choice: 'in_parallel', atMost: 2 }, steps: { deliverableReview: false, testHardening: false, refactorPass: false } })).ok, true);
  const start = await engine.start({ refinementConfirmed: true }); assert.equal(start.ok, true, JSON.stringify(start));
  await until('phase 1 under live control and phase 2 running on Codex', () => engine.forPhase('1', () => engine.liveView()?.available === true) && engine.latestSession('2')?.agentId === 'codex' && engine.latestSession('2')?.runs.length > 0 && !record.phases['2']?.doneAt && buildSnapshot(engine).pause.runOffer?.available === true, 30);
  const offer = buildSnapshot(engine).pause.runOffer;
  note(`run's Pause now offered over ${JSON.stringify(offer.targets.map(one => one.activityKey))}`);
  assert.deepEqual(offer.targets.map(one => one.activityKey), ['1']);
  // Pause after these phases first, so no audit or pull request starts once both have landed.
  assert.equal(engine.pause().ok, true);
  const pressed = await post('live/pause-run', { instructionId: 'proof-run-pause', targets: offer.targets });
  assert.equal(pressed.status, 202, JSON.stringify(pressed.body));
  assert.deepEqual(record.liveControl.run.held, ['1']);
  assert.equal(record.liveControl.run.finishing[0].phase, '2');
  const pausing = buildSnapshot(engine).pause.run;
  note(`pausing panel: ${JSON.stringify({ rows: pausing.rows, finishingFirst: pausing.finishingFirst })}`);
  assert.match(pausing.finishingFirst, /^Phase 2 finishes first: Codex can't be paused part way/);
  await until('the run to come to rest', async () => { await engine.reconcileTakeover(); return buildSnapshot(engine).pause.run?.phase === 'paused'; }, 45);
  assert.ok(record.phases['2'].doneAt, 'The Codex phase finished and merged back under the pause');
  assert.ok(engine.forPhase('1', () => engine.liveView()?.pauseNow?.phase) === 'paused');
  const paused = buildSnapshot(engine).pause.run;
  note(`paused panel: ${JSON.stringify(paused.rows)}`);
  assert.equal(engine.record.phases['3'], undefined);

  // Resume on the paused Claude Code phase ends the run pause, and it carries on to land.
  await until('Resume to be offered on phase 1', () => engine.controlView('1').controls.some(one => one.name === 'resume' && one.available), 5);
  const target = engine.forPhase('1', () => engine.phaseRecoveryView()?.target);
  const resumed = await post('resume', { target }, '1');
  assert.equal(resumed.body.ok, true, JSON.stringify(resumed.body));
  assert.equal(record.liveControl?.run, undefined);
  await until('phase 1 to land', () => record.phases['1']?.doneAt, 45);
  await engine.settled();

  const feature = record.settings.featureBranch; const tip = at(origin, 'rev-parse', feature);
  const file = at(origin, 'show', `${feature}:greetings.mjs`);
  for (const name of ['hello', 'formal', 'goodbye']) assert.match(file, new RegExp(`${name}:`));
  for (const key of ['1', '2']) { execFileSync('git', ['merge-base', '--is-ancestor', record.phases[key].repositories.greetings.pushedSha, tip], { cwd: origin }); assert.ok(record.phases[key].parallel.removedAt); }
  execFileSync('npm', ['test', '--silent'], { cwd: record.settings.worktreePath, stdio: 'inherit' });
  const session = key => engine.latestSession(key);
  const result = { root, claude: execFileSync('claude', ['--version'], { encoding: 'utf8' }).trim(), codex: execFileSync('codex', ['--version'], { encoding: 'utf8' }).trim(), minutes: Number(((Date.now() - started) / 60_000).toFixed(1)), pausing: { rows: pausing.rows, finishingFirst: pausing.finishingFirst }, paused: paused.rows, phases: Object.fromEntries(['1', '2'].map(key => [key, { agent: session(key).agentId, doneAt: record.phases[key].doneAt, runs: session(key).runs.length }])), log: at(origin, 'log', '--format=%h %s', feature) };
  writeFileSync(join(root, 'proof-result.json'), JSON.stringify(result, null, 2)); console.log(JSON.stringify(result, null, 2)); console.log('parallel phases pause proof passed');
} finally { await server?.close(); await engine.stop('sigint'); }
