// Opt-in, authenticated proof (Kiln Parallel Phases technical design, "Expected build spend"):
//   npm run build && node scripts/proof-run/parallel-phases-provider-proof.mjs
// Two phases with no dependency between them run at once on the installed Claude Code, with its
// installed Enso Method, in a disposable repository with a local bare origin. Both change the same
// lines, so the one that lands second has to bring in the first's work. Proves that a real session
// lands its phase by the method's steps and leaves its worktree and branch for Kiln to remove
// (AC-TREE-03, AC-MERGE-01, AC-MERGE-02). Optional steps are off, and the run is paused after the
// two phases, so no audit or pull request session starts.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { Engine } from '../../dist/engine/engine.js';
import { buildSnapshot } from '../../dist/engine/snapshot.js';
import { defaultSettings, prdTreeAtHead } from '../../dist/engine/worktree-setup.js';
import { startLocalServer } from '../../dist/server/local-server.js';
import { newPrdRecord } from '../../dist/state/new-record.js';

const root = realpathSync(mkdtempSync(join(tmpdir(), 'kiln-parallel-proof-')));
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
const prdTree = await prdTreeAtHead({ git: 'git', env: process.env }, repository, directory);
const started = Date.now(); const note = (text) => console.log(`${((Date.now() - started) / 1000).toFixed(0).padStart(4)}s  ${text}`);
const engine = new Engine({ paths, tools: { git: 'git', gh: 'gh', claude: 'claude' }, env: process.env, stateDirectory, record, ...(prdTree ? { prdTree } : {}), onTerminal: event => note(JSON.stringify(event)), sleepReader: { next: async () => [] } });
const until = async (what, condition, minutes) => { const deadline = Date.now() + minutes * 60_000; while (!condition()) { assert.ok(Date.now() < deadline, `Timed out waiting for ${what}`); assert.ok(engine.stoppedPhaseKey() === undefined && !record.billing?.hold, `Stopped: ${JSON.stringify(buildSnapshot(engine).needsYou?.checks ?? record.billing?.hold, null, 1)}`); await delay(500); } };
let server;
console.log(JSON.stringify({ root }));
try {
  for (let i = 0; i < 240 && (engine.installedAgents().some(id => engine.readers[id].state.pending) || engine.billing.busy); i++) await delay(250);
  await engine.refreshAgents();
  server = await startLocalServer({ engine, port: 0, folderName: 'greetings', featureName: 'Greetings', token: record.token });
  assert.equal((await engine.changeSettings({ phasesRun: { choice: 'in_parallel', atMost: 2 }, steps: { deliverableReview: false, testHardening: false, refactorPass: false } })).ok, true);
  const start = await engine.start({ refinementConfirmed: true }); assert.equal(start.ok, true, JSON.stringify(start));
  const running = () => Object.entries(record.phases).filter(([key, facts]) => ['1', '2'].includes(key) && facts.parallel?.startedAt && !facts.doneAt).map(([key]) => key);
  await until('both phases to run', () => running().length === 2, 30);
  const shown = buildSnapshot(engine).inProgress;
  assert.deepEqual(shown.map(one => one.key), ['1', '2']); note(`in progress: ${JSON.stringify(shown.map(({ key, state, workspace }) => ({ key, state, workspace })))}`);
  const folders = Object.fromEntries(['1', '2'].map(key => [key, engine.placeOf(key)]));
  assert.equal((await engine.pause()).ok, true);
  await until('both phases to land', () => ['1', '2'].every(key => record.phases[key]?.doneAt), 45);
  await engine.settled();

  const feature = record.settings.featureBranch; const tip = at(origin, 'rev-parse', feature);
  const file = at(origin, 'show', `${feature}:greetings.mjs`);
  for (const name of ['hello', 'formal', 'goodbye']) assert.match(file, new RegExp(`${name}:`));
  for (const key of ['1', '2']) {
    const facts = record.phases[key]; const pushed = facts.repositories.greetings.pushedSha;
    execFileSync('git', ['merge-base', '--is-ancestor', pushed, tip], { cwd: origin });
    assert.ok(facts.parallel.removedAt, `Phase ${key}'s workspace was removed by Kiln`);
    assert.equal(existsSync(folders[key].prdWorktree), false);
  }
  assert.equal(git('for-each-ref', '--format=%(refname:short)', 'refs/heads/wt'), '', 'No phase branch is left');
  assert.equal(at(origin, 'for-each-ref', '--format=%(refname:short)', 'refs/heads/wt'), '', 'No phase branch was pushed');
  assert.equal(at(record.settings.worktreePath, 'rev-parse', 'HEAD'), tip);
  execFileSync('npm', ['test', '--silent'], { cwd: record.settings.worktreePath, stdio: 'inherit' });
  const session = key => engine.latestSession(key);
  const result = { root, claude: execFileSync('claude', ['--version'], { encoding: 'utf8' }).trim(), minutes: Number(((Date.now() - started) / 60_000).toFixed(1)), phases: Object.fromEntries(['1', '2'].map(key => [key, { doneAt: record.phases[key].doneAt, commits: record.phases[key].repositories.greetings.commitCount, runs: session(key).runs.length, steps: session(key).steps.map(step => step.name), result: session(key).runs.at(-1).result?.text?.slice(0, 600) }])), log: at(origin, 'log', '--format=%h %s', feature) };
  writeFileSync(join(root, 'proof-result.json'), JSON.stringify(result, null, 2)); console.log(JSON.stringify(result, null, 2)); console.log('parallel phases provider proof passed');
} finally { await server?.close(); await engine.stop('sigint'); }
