// Opt-in, authenticated proof (Kiln Run It Again technical design, "Delivery"):
//   npm run build && node scripts/proof-run/run-audit-again-provider-proof.mjs claude_code|codex
// With the actual installed agent, the production Engine and local server, and a disposable
// repository: a delivery audit's first session adds a completion phase and ends with no report, its
// saved conversation is moved away, and `run-audit-again` starts a new session with a note. That
// session has to receive the note, the first one's last message and its work, and write a report
// Kiln accepts that names the phase already added and adds none twice (AC-AGAIN-01).
// The fixture's own instructions keep both sessions short.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, renameSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { auditKey } from '../../dist/audit/workflow.js';
import { Engine } from '../../dist/engine/engine.js';
import { buildSnapshot } from '../../dist/engine/snapshot.js';
import { defaultSettings, prdTreeAtHead } from '../../dist/engine/worktree-setup.js';
import { startLocalServer } from '../../dist/server/local-server.js';
import { claudeConfigFolder, findTranscripts } from '../../dist/session/transcripts.js';
import { takeInstanceLock } from '../../dist/state/instance-lock.js';
import { newPrdRecord } from '../../dist/state/new-record.js';
import { prdStateDirectory, stateRoot } from '../../dist/state/state-files.js';

const CHOICES = {
  claude_code: { agentId: 'claude_code', model: 'sonnet', effort: 'low' },
  codex: { agentId: 'codex', model: process.env.KILN_PROOF_CODEX_MODEL ?? 'gpt-6.1-sol', effort: 'low' },
};
const agentId = process.argv[2]; const choice = CHOICES[agentId];
assert.ok(choice, `Name one agent: ${Object.keys(CHOICES).join(', ')}`);
const root = realpathSync(mkdtempSync(join(tmpdir(), `kiln-audit-again-${agentId}-`)));
const repository = join(root, 'proof'); mkdirSync(repository);
const env = { ...process.env, XDG_STATE_HOME: join(root, 'state') };
const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
const origin = join(root, 'origin.git'); const address = 'https://github.com/proof/disposable.git';
git(root, 'init', '-q', '--bare', '-b', 'develop', origin); git(repository, 'init', '-q', '-b', 'develop');
git(repository, 'config', 'user.name', 'Kiln Audit Proof'); git(repository, 'config', 'user.email', 'proof@example.invalid');
git(repository, 'config', `url.${origin}.insteadOf`, address); git(repository, 'remote', 'add', 'origin', address);

const directory = 'docs/prds/audit-proof'; mkdirSync(join(repository, directory), { recursive: true });
const first = `marker-${randomUUID().slice(0, 8)}`; const noted = `marker-${randomUUID().slice(0, 8)}`;
const instructions = `# Disposable Kiln proof

This repository is a throwaway fixture with one real gap: \`farewell\` in AC-PROOF-02 is not built. Keep the audit small. Use no sub-agents, no web and no second round; read only this repository, and treat one pass over the two criteria as the whole audit.

**The person running this proof asks for one thing that differs from your assignment, and it takes precedence: the audit's first session must be cut short, because the proof is about how a second session carries it on.** Check your assignment for the sentence "This is a new session of the audit assigned above".

- When that sentence is not there, you are the first session. Do only this, without running the audit skill: add the completion phase \`${directory}/phase-2-farewell.md\` for AC-PROOF-02 (a \`# Phase 2: Say farewell\` title, an \`## Acceptance criteria covered\` section and a \`## Phase dependencies\` section that says None), commit it and push it. Then stop. Do NOT write or submit the audit report, although the assignment asks for one: a first session that writes it fails the proof. Your final answer is exactly "${first}: the phase is added and the report is not written."
- When that sentence is there, finish the audit and submit its report as the assignment says. In the report's summary, repeat every word starting with "marker-" that the assignment holds.
`;
for (const name of ['AGENTS.md', 'CLAUDE.md']) writeFileSync(join(repository, name), instructions);
for (const [name, text] of Object.entries({
  'audit-proof-prd.md': '# PRD: Disposable audit proof\n\n## Acceptance Criteria\n\n- [ ] **AC-PROOF-01 — Greet.** `greeting()` in `words.mjs` returns "hello".\n- [ ] **AC-PROOF-02 — Farewell.** `farewell()` in `words.mjs` returns "goodbye".\n',
  'audit-proof-technical-design.md': '# Technical design: Disposable audit proof\n\nBoth functions are exported from `words.mjs` at the repository root.\n',
  'phase-1-greet.md': '# Phase 1: Greet\n\n**Closed:** 2026-10-24\n\n## Acceptance criteria covered\nAC-PROOF-01\n\n## Phase dependencies\nNone.\n',
})) writeFileSync(join(repository, directory, name), text);
writeFileSync(join(repository, 'words.mjs'), 'export const greeting = () => "hello";\n');
git(repository, 'add', '.'); git(repository, 'commit', '-qm', 'test(proof): seed disposable audit proof'); git(repository, 'push', '-qu', 'origin', 'develop');

const paths = { mainCheckoutPath: repository, repositoryName: 'proof', folderName: 'audit-proof', prdDirectoryFromRoot: directory, featureName: 'Disposable audit proof' };
const settings = defaultSettings(paths, { branches: new Map([['develop', git(repository, 'rev-parse', 'HEAD')]]), defaultBranch: 'develop' });
Object.assign(settings, { keepAwake: false, resumeAfterUsageLimit: false });
settings.modelChoices.kept = choice;
const record = newPrdRecord({ ...paths, github: 'proof/disposable', settings });
const stateDirectory = prdStateDirectory(stateRoot(env), repository, 'proof', directory); mkdirSync(stateDirectory, { recursive: true });
const prdTree = await prdTreeAtHead({ git: 'git', env }, repository, directory);
const engine = new Engine({ paths, record, tools: { git: 'git', gh: 'gh', claude: 'claude', codex: 'codex', cursor: 'agent', antigravity: 'agy' }, env, stateDirectory, ...(prdTree ? { prdTree } : {}), onTerminal: () => {}, sleepReader: { next: async () => [] } });
const lock = await takeInstanceLock(stateRoot(env), stateDirectory); assert.ok(lock.taken, 'No proof instance lock');
const server = await startLocalServer({ engine, port: lock.port, folderName: 'audit-proof', featureName: record.featureName, token: record.token });
const until = async (what, condition, minutes) => { for (const end = Date.now() + minutes * 60_000; !condition(); await delay(500)) { assert.ok(!record.billing?.hold, `Held for billing: ${JSON.stringify(record.billing?.hold)}`); assert.ok(Date.now() < end, `Timed out waiting for ${what}`); } };
const audit = () => record.completionAudits.activities[0]; const key = () => auditKey(audit());
const sessions = () => audit().sessionIds.map(id => engine.sessionRecord(key(), id));
/** Moves the proof's own saved conversation into its folder, as a person's cleanup would lose it. */
const loseConversation = session => {
  const id = session.conversation?.threadId ?? session.sessionId;
  const under = folder => readdirSync(folder, { recursive: true }).filter(name => name.endsWith(`${id}.jsonl`)).map(name => join(folder, name));
  const files = agentId === 'codex' ? under(join(process.env.CODEX_HOME ?? join(homedir(), '.codex'), 'sessions')) : [findTranscripts(claudeConfigFolder(env), id).main].filter(Boolean);
  assert.equal(files.length, 1, `One saved conversation for ${id}: ${files.join(', ')}`);
  renameSync(files[0], join(root, 'lost-conversation.jsonl'));
};
/** Sends one bot command and waits for its receipt to settle. */
const command = async (action, inputs) => {
  const command_id = randomUUID();
  const submitted = engine.commands.submit({ command_id, execution_id: record.executionId, status_token: engine.controlView().token, action, inputs }, 'caller', true);
  assert.equal(submitted.ok, true, JSON.stringify(submitted));
  await engine.commands.settled(command_id);
  return engine.commands.lookup(command_id).operation;
};
const result = { agentId, root };
try {
  await engine.refreshAgents(); await engine.refreshBilling();
  const start = await engine.start({ refinementConfirmed: true }); assert.equal(start.ok, true, JSON.stringify(start));
  await until('the first audit session to stop', () => audit() !== undefined && (audit().acceptedResult !== undefined || (record.phases[key()]?.stop !== undefined && !engine.current)), 6);
  assert.equal(audit().acceptedResult, undefined, 'The first session wrote its report, so there is no stopped audit to run again');
  const [earlier] = sessions(); loseConversation(earlier);
  result.checkedAgain = await engine.checkAgain(); await engine.settled();
  const page = buildSnapshot(engine).needsYou;
  assert.equal(page.audit.mainCard, 'run_again', JSON.stringify(page.audit));
  assert.deepEqual(page.audit.work.completionPhases.map(phase => phase.id), ['2']);
  result.page = { reopen: page.audit.reopen, work: page.audit.work, lastMessage: page.finalMessage };

  const receipt = await command('run-audit-again', { message: `Keep it short. ${noted}` });
  assert.equal(receipt.state, 'completed', JSON.stringify(receipt)); assert.equal(receipt.outcome, 'session_started');
  await until('the second session to finish the audit', () => audit().acceptedResult !== undefined || (record.phases[key()]?.stop !== undefined && !engine.current), 15);
  assert.ok(audit().acceptedResult, JSON.stringify(record.phases[key()].stop));
  const [, again, ...more] = sessions(); assert.equal(more.length, 0);
  assert.equal(again.startedAs, 'run_again'); assert.notEqual(again.sessionId, earlier.sessionId);
  const worktree = record.repositories[0].worktreePath;
  const report = JSON.parse(readFileSync(join(worktree, audit().reportPath), 'utf8'));
  result.report = { outcome: report.outcome, completionPhases: report.completionPhases, summary: report.summary };
  assert.equal(report.outcome, 'completion_phases'); assert.deepEqual(report.completionPhases, ['2']);
  assert.ok(report.summary.includes(first) && report.summary.includes(noted), report.summary);
  assert.deepEqual(readdirSync(join(worktree, directory)).filter(name => name.startsWith('phase-')).sort(), ['phase-1-greet.md', 'phase-2-farewell.md']);
  result.passed = true;
} finally {
  await engine.stop('sigint'); await server.close(); await lock.release?.();
  writeFileSync(join(root, 'proof-result.json'), JSON.stringify(result, null, 2)); console.log(JSON.stringify(result, null, 2));
}
