// Opt-in, authenticated proof (Kiln Run It Again technical design, "Delivery"):
//   npm run build && node scripts/proof-run/launch-again-provider-proof.mjs claude_code|codex|cursor|antigravity
// With the actual installed agent, the production Engine and a disposable repository, a launch Kiln
// ends before its prompt is sent leaves nothing that stops the next launch in the same folder
// (AC-RETRY-01, AC-RETRY-04), for a new session and for a reopened conversation. The first launch
// of each really starts the agent; only the read of its process's identity is made to fail. The
// agent is told to use no tools, and each turn is one short sentence: the preflight's, where the
// `build-preflight` skill is installed, and the phase's two.
// Cursor CLI needs an account on a plan Kiln has qualified; on any other, Kiln holds the launch and the
// proof ends with that reason.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { chmodSync, mkdirSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { earlierLaunches } from '../../dist/engine/launch-again.js';
import { Engine } from '../../dist/engine/engine.js';
import { defaultSettings, prdTreeAtHead } from '../../dist/engine/worktree-setup.js';
import { parseCursorSpec } from '../../dist/models/cursor-choice.js';
import { processStartTime } from '../../dist/platform/process-start-time.js';
import { readOutputLines } from '../../dist/session/claude-session.js';
import { LAUNCH_CONTROLS } from '../../dist/session/launch-end.js';
import { newPrdRecord } from '../../dist/state/new-record.js';

const CHOICES = {
  claude_code: { agentId: 'claude_code', model: 'sonnet', effort: 'low' },
  codex: { agentId: 'codex', model: process.env.KILN_PROOF_CODEX_MODEL ?? 'gpt-6.1-sol', effort: 'low' },
  cursor: parseCursorSpec('composer-2.5[fast=false]'),
  antigravity: { agentId: 'antigravity', model: 'gemini-neon', effort: 'high' },
};
const choice = CHOICES[process.argv[2]];
assert.ok(choice, `Name one agent: ${Object.keys(CHOICES).join(', ')}`);
const agentId = process.argv[2];
const root = realpathSync(mkdtempSync(join(tmpdir(), `kiln-launch-again-${agentId}-`)));
const repository = join(root, 'proof'); const stateDirectory = join(root, 'state', 'proof'); const bin = join(root, 'bin');
for (const folder of [repository, stateDirectory, bin]) mkdirSync(folder, { recursive: true });
const git = (...args) => execFileSync('git', args, { cwd: repository, encoding: 'utf8' }).trim();
git('init', '-q', '--bare', '-b', 'develop', join(root, 'origin.git')); git('init', '-q', '-b', 'develop');
git('config', 'user.name', 'Kiln Launch Proof'); git('config', 'user.email', 'proof@example.invalid');
git('remote', 'add', 'origin', join(root, 'origin.git'));
const directory = 'docs/prds/launch-proof'; mkdirSync(join(repository, directory), { recursive: true });
const instructions = 'This is a disposable Kiln proof, not an implementation task. For this whole conversation, including any message that asks you to implement or continue a phase, do not run skills or tools, change files, commit, push or implement anything. Answer in one short sentence and stop. When a message contains a word starting with "marker-", repeat that word exactly in your answer.\n';
for (const name of ['AGENTS.md', 'CLAUDE.md', 'GEMINI.md']) writeFileSync(join(repository, name), instructions);
writeFileSync(join(repository, directory, 'launch-proof-prd.md'), '# PRD: Disposable launch proof\n\n## Acceptance Criteria\n\n- [ ] **AC-PROOF-01** Answer.\n');
writeFileSync(join(repository, directory, 'launch-proof-technical-design.md'), '# Technical design: Disposable launch proof\n\nConversation only.\n');
writeFileSync(join(repository, directory, 'phase-1-answer.md'), '# Phase 1: Answer\n\n## Acceptance criteria covered\nAC-PROOF-01\n');
git('add', '.'); git('commit', '-qm', 'test(proof): seed disposable launch proof'); git('push', '-qu', 'origin', 'develop');

const env = { ...process.env, XDG_STATE_HOME: join(root, 'xdg'), PATH: `${bin}${delimiter}${process.env.PATH}` };
if (agentId === 'cursor') {
  // The real CLI, told through its own switches not to load the person's Cursor or Claude Code hook files.
  const agent = execFileSync('/usr/bin/which', ['agent'], { encoding: 'utf8' }).trim();
  writeFileSync(join(bin, 'agent'), `#!/bin/sh\nGROK_CURSOR_HOOKS_ENABLED=false GROK_CLAUDE_HOOKS_ENABLED=false exec '${agent}' "$@"\n`); chmodSync(join(bin, 'agent'), 0o755);
}
const paths = { mainCheckoutPath: repository, repositoryName: 'proof', folderName: 'launch-proof', prdDirectoryFromRoot: directory, featureName: 'Disposable launch proof' };
const settings = defaultSettings(paths, { branches: new Map([['develop', git('rev-parse', 'HEAD')]]), defaultBranch: 'develop' });
Object.assign(settings, { keepAwake: false, resumeAfterUsageLimit: false });
const record = newPrdRecord({ ...paths, github: 'proof/disposable', settings });
record.settings.modelChoices.phases['1'] = choice;

/** The next `failing` identity reads of the phase's own launches fail as a busy computer's would; `launched` is every process Kiln started. */
let failing = 0; const launched = [];
const launchControls = { ...LAUNCH_CONTROLS, readIdentity: async (pid, options) => {
  if (!launched.includes(pid)) launched.push(pid);
  if (failing > 0 && engine.current?.phaseKey === '1') { failing--; throw new Error('Process identity lookup failed: it took longer than 5 seconds'); }
  return processStartTime(pid, options);
} };
const running = pid => { for (const one of [pid, -pid]) try { process.kill(one, 0); return true; } catch (error) { if (error.code !== 'ESRCH') return true; } return false; };
const prdTree = await prdTreeAtHead({ git: 'git', env }, repository, directory);
const tools = { git: 'git', gh: 'gh', claude: 'claude', codex: 'codex', cursor: 'agent', antigravity: 'agy' };
const engine = new Engine({ paths, record, tools, env, stateDirectory, launchControls, ...(prdTree ? { prdTree } : {}), onTerminal: () => {}, sleepReader: { next: async () => [] } });
const until = async (what, condition, minutes) => { for (const end = Date.now() + minutes * 60_000; !condition(); await delay(200)) { assert.ok(!record.billing?.hold, `Held for billing: ${JSON.stringify(record.billing?.hold)}`); assert.ok(Date.now() < end, `Timed out waiting for ${what}`); } };
const sessions = () => (record.phases['1']?.sessionIds ?? []).map(id => engine.sessionRecord('1', id));
const stopped = () => record.phases['1']?.stop !== undefined && !engine.isStarting('1') && !engine.current;
const result = { agentId, root };
try {
  await engine.refreshAgents(); await engine.refreshBilling();

  // A new session: Kiln ends the first launch's agent unsent, and the second, in the same folder, has its work.
  failing = 1;
  const start = await engine.start({ refinementConfirmed: true }); assert.equal(start.ok, true, JSON.stringify(start));
  await until('the phase to answer and stop', stopped, 5);
  const [first, second, ...more] = sessions();
  assert.equal(more.length, 0); assert.ok(second, JSON.stringify(first?.runs));
  const [unsent] = first.runs;
  assert.equal(unsent.handoff, 'not_started'); assert.ok(unsent.endedAt); assert.match(unsent.launchError, /sent nothing and ended the process/);
  assert.equal(running(unsent.pid), false, 'Nothing is left of the first launch');
  assert.equal(second.workingDirectory, first.workingDirectory);
  assert.equal(second.runs[0].handoff, 'confirmed', JSON.stringify(second.runs[0])); assert.equal(second.runs[0].launchTry, 2);
  result.newSession = { firstLaunchPid: unsent.pid, found: unsent.launchError, secondBegan: true, details: earlierLaunches(second, id => engine.sessionRecord('1', id)) };
  assert.equal(result.newSession.details.length, 1);

  // The same conversation reopened with a reply: again the first launch is ended unsent and the second is answered.
  failing = 1;
  const marker = `marker-${randomUUID().slice(0, 8)}`; const command_id = randomUUID();
  const submitted = engine.commands.submit({ command_id, execution_id: record.executionId, status_token: engine.controlView().token, action: 'reply', inputs: { message: `Repeat this word: ${marker}` } }, 'caller', true);
  assert.equal(submitted.ok, true, JSON.stringify(submitted));
  await engine.commands.settled(command_id);
  const receipt = engine.commands.lookup(command_id).operation;
  assert.equal(receipt.state, 'completed', JSON.stringify(receipt)); assert.equal(receipt.effects.session, 'resumed');
  await until('the reply to be answered', stopped, 5);
  const reopened = engine.sessionRecord('1', second.sessionId); const runs = reopened.runs.slice(-2);
  assert.equal(sessions().length, 2, 'The conversation was reopened, not replaced');
  assert.deepEqual(runs.map(run => [run.launchTry, run.handoff]), [[1, 'not_started'], [2, 'confirmed']]);
  assert.equal(running(runs[0].pid), false, 'Nothing is left of the reopening Kiln ended');
  const answered = `${runs[1].result?.text ?? ''}\n${readOutputLines(stateDirectory, reopened).filter(line => line.at >= runs[1].startedAt).map(line => line.text).join('\n')}`;
  result.reopened = { firstLaunchPid: runs[0].pid, secondBegan: true, answered: answered.includes(marker) };
  assert.equal(result.reopened.answered, true, answered.slice(0, 400));
  result.passed = true;
} finally {
  await engine.stop('sigint');
  result.leftRunning = launched.filter(running);
  writeFileSync(join(root, 'proof-result.json'), JSON.stringify(result, null, 2)); console.log(JSON.stringify(result, null, 2));
}
assert.deepEqual(result.leftRunning, []);
