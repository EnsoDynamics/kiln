// Release proof helper, not part of the main program: the packaged Cursor proof for the
// Kiln Cursor CLI and Ordered Fallbacks PRD (AC-RUN-04, AC-RUN-07; technical design
// "Delivery and evidence").
//
//   node scripts/proof-run/cursor-packaged-workflow-proof.mjs seed EnsoDynamics/kiln-temp-cursor-proof-<run-id>
//   node scripts/proof-run/cursor-packaged-workflow-proof.mjs publish <owned-folder-from-seed>
//   [KILN_PROOF_CURSOR_PRESET=<preset>] node scripts/proof-run/cursor-packaged-workflow-proof.mjs run <owned-folder-from-seed>
//
// `seed` packs this checkout, installs the archive into an owner-only temporary folder and
// commits the two-phase word-count fixture to a local repository. It writes nothing to GitHub.
// `publish` creates the named repository as private, checks that GitHub reports it PRIVATE,
// and pushes only the seed to `main`. Run it only under the operator's authorization for that
// repository.
// `run` starts the installed `kiln` with real Git, real `gh` and the real Cursor CLI on the
// signed-in account, told not to load the person's Cursor or Claude Code hook files. The Standard
// row is Claude Code, then Codex, then Cursor under "for everything": Fallback 1 is a Codex
// stand-in that refuses the requested model before any turn (the controlled refusal), so the
// phase launches on Fallback 2, Cursor (the real launch). Every other row is Cursor alone.
// While the build runs it sends a literal message to a phase and to an audit, presses Pause now
// during a command and cancels it, presses Pause after the activity and cancels it, presses Pause
// now again to release the conversation, opens it in a terminal from the paused page's command,
// and hands it back with a note on the saved model. It ends at Complete with one open,
// ready-for-review pull request and never merges, deploys or changes `main`.
import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const { fetch, AbortSignal } = globalThis;
const source = fileURLToPath(new URL('../../', import.meta.url));
const folder = 'docs/prds/word-count';
const purpose = 'installed Kiln multi-phase Grok Build proof through both audits and a GitHub pull request';
// The named Cursor preset every Cursor row runs on: on Cursor CLI 2.x, Composer 2.5 at standard speed is the qualified parent.
const SPEC = process.env.KILN_PROOF_CURSOR_PRESET ?? 'composer-2.5[fast=false]';
const [mode, argument] = process.argv.slice(2);
const command = (program, args, cwd, env = process.env) => execFileSync(program, args, { cwd, env, encoding: 'utf8', timeout: 240_000, stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const save = (path, data) => writeFileSync(path, JSON.stringify(data, null, 2) + '\n', { mode: 0o600 });
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
const at = () => new Date().toISOString();
/** The end of a `check`: Documents found was read and nothing was started. */
class CheckedBeforeStart extends Error {}

function manifestOf(root) {
  const manifest = JSON.parse(readFileSync(join(root, 'packaged-proof.json'), 'utf8'));
  assert.equal(manifest.root, root); assert.equal(manifest.purpose, purpose);
  return manifest;
}

if (mode === 'seed') {
  if (!/^EnsoDynamics\/kiln-temp-cursor-proof-[a-z0-9-]+$/.test(argument ?? '')) throw new Error('Name a new disposable EnsoDynamics/kiln-temp-cursor-proof-<run-id> repository.');
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'kiln-cursor-package-')));
  chmodSync(root, 0o700);
  const repository = join(root, argument.split('/')[1]);
  cpSync(fileURLToPath(new URL('./cursor-packaged-workflow/', import.meta.url)), repository, { recursive: true });
  command('git', ['init', '-b', 'main'], repository);
  command('git', ['config', 'user.name', 'Kiln Grok Build Package Proof'], repository);
  command('git', ['config', 'user.email', 'kiln-proof@example.invalid'], repository);
  command('git', ['remote', 'add', 'origin', `https://github.com/${argument}.git`], repository);
  command('git', ['add', '.'], repository);
  command('git', ['commit', '-m', 'test(proof): seed the two-phase word-count Grok Build workflow'], repository);
  const pack = JSON.parse(command('npm', ['pack', '--json', '--pack-destination', root], source))[0];
  const prefix = join(root, 'prefix');
  command('npm', ['install', '--global', '--prefix', prefix, '--no-audit', '--no-fund', join(root, pack.filename)], root);
  const installed = join(prefix, 'lib/node_modules/@ensodynamics/kiln');
  const kiln = join(prefix, 'bin/kiln');
  assert.match(command(kiln, ['--help'], root), /Start: +kiln run <PRD-path>/);
  // The Cursor executable Kiln finds on the PATH: the real CLI, told through its own per-process switches not to load the
  // person's Cursor or Claude Code hook files (CONTROL-001). A nested sandbox-exec stops Cursor CLI 2.x's own sandbox from starting.
  const bin = join(root, 'bin'); mkdirSync(bin);
  const agent = command('/usr/bin/which', ['agent'], root);
  writeFileSync(join(bin, 'agent'), `#!/bin/sh\nGROK_CURSOR_HOOKS_ENABLED=false GROK_CLAUDE_HOOKS_ENABLED=false exec '${agent}' "$@"\n`, { mode: 0o755 });
  // The controlled Fallback 1: the Codex work stand-in, answering the launch check with a different model.
  const standIn = join(source, 'test/stand-ins/codex-work-stand-in.mjs');
  writeFileSync(join(bin, 'codex'), `#!/bin/sh\nexec '${process.execPath}' '${standIn}' "$@"\n`, { mode: 0o755 });
  const manifest = { purpose, root, repository, github: argument, prefix, installed, kiln, bin, cursorCli: command(agent, ['--version'], root), seededCommit: command('git', ['rev-parse', 'HEAD'], repository), sourceCommit: command('git', ['rev-parse', 'HEAD'], source), createdAt: at() };
  save(join(root, 'packaged-proof.json'), manifest);
  console.log(JSON.stringify(manifest));
} else if (mode === 'publish') {
  const root = realpathSync(argument); const manifest = manifestOf(root);
  command('gh', ['repo', 'create', manifest.github, '--private', '--description', 'Temporary: Kiln packaged Grok Build proof fixture. Safe to delete.'], root);
  const visibility = JSON.parse(command('gh', ['repo', 'view', manifest.github, '--json', 'visibility'], root)).visibility;
  assert.equal(visibility, 'PRIVATE', 'GitHub must report the proof repository as private before anything is pushed.');
  command('git', ['push', 'origin', 'main'], manifest.repository);
  assert.equal(command('git', ['ls-remote', 'origin', 'refs/heads/main'], manifest.repository).split(/\s/)[0], manifest.seededCommit);
  save(join(root, 'published.json'), { github: manifest.github, visibility, at: at() });
  console.log('PUBLISHED', manifest.github, visibility);
} else if (mode === 'run' || mode === 'check') {
  // `check` stops before Start: it saves the model defaults, opens Documents found and reads readiness, with no model turn and no GitHub read.
  const checking = mode === 'check';
  if (process.platform !== 'darwin') throw new Error('This proof is scoped to macOS.');
  const root = realpathSync(argument); const manifest = manifestOf(root);
  if (!checking) {
    assert.equal(JSON.parse(command('gh', ['repo', 'view', manifest.github, '--json', 'visibility'], root)).visibility, 'PRIVATE');
    assert.equal(command('git', ['ls-remote', 'origin', 'refs/heads/main'], manifest.repository).split(/\s/)[0], manifest.seededCommit, 'Publish only the seed before running.');
  }
  const name = manifest.github.split('/')[1];
  // A run picked back up after its driver stopped keeps the controls already exercised; `check` writes no evidence.
  const evidencePath = join(root, 'proof-evidence.json');
  const resuming = !checking && existsSync(evidencePath);
  const codexHome = join(root, 'codex-home'); mkdirSync(codexHome, { recursive: true });
  const env = { ...process.env, PATH: manifest.bin + delimiter + join(manifest.prefix, 'bin') + delimiter + process.env.PATH, XDG_STATE_HOME: join(root, 'state'), KILN_NO_BROWSER: '1', KILN_PORT_RANGE: '41480-41489', CODEX_HOME: codexHome, KILN_CODEX_WORK_FIXTURE: join(root, 'codex-fixture.json') };
  const dist = path => import(pathToFileURL(join(manifest.installed, 'dist', path)));
  const { stateRoot, prdStateDirectory } = await dist('state/state-files.js');
  const { readPrdRecord, readSessionRecord } = await dist('state/records.js');
  const { readGate } = await dist('live/gate.js');
  const stateDirectory = prdStateDirectory(stateRoot(env), manifest.repository, name, folder);
  const skill = join(root, 'codex-skill.md'); writeFileSync(skill, '# Stand-in skill\n');
  if (!resuming) save(env.KILN_CODEX_WORK_FIXTURE, { home: codexHome, skill, mismatch: true, dynamicRecord: true, stateDirectory, usage: { accountId: 'proof-account', ordinaryUsageAllowed: true, rateLimits: {}, rateLimitsByLimitId: {} } });

  // Model defaults through the installed command, as a person sets them (AC-CHOICE-02, AC-ROUTE-01).
  const kilnCli = (...args) => JSON.parse(command(manifest.kiln, [...args, '--json'], root, env));
  for (const row of ['demanding', 'mechanical', 'audits', 'preflight', 'pull-request']) {
    kilnCli('model-defaults', 'set', '--row', row, '--first-agent', 'cursor', '--first-model', SPEC, '--remove-fallback', 'all');
  }
  kilnCli('model-defaults', 'set', '--row', 'standard', '--first-agent', 'claude_code', '--first-model', 'opus', '--first-effort', 'high', '--fallback-agent', 'codex', '--fallback-model', 'sol', '--fallback-effort', 'high', '--fallback-2-agent', 'cursor', '--fallback-2-model', SPEC);
  const defaults = kilnCli('model-defaults', 'fallback', '--for-everything');
  save(join(root, 'model-defaults.json'), defaults);

  const evidence = resuming ? JSON.parse(readFileSync(evidencePath, 'utf8')) : { controls: {}, transitions: [] };
  if (resuming) (evidence.restarts ??= []).push(at());
  const record = () => save(evidencePath, evidence);
  let output = '', exited = false;
  const child = spawn(manifest.kiln, ['run', folder, ...(resuming ? ['--resume'] : [])], { cwd: manifest.repository, env, stdio: ['ignore', 'pipe', 'pipe'] });
  const exit = new Promise(resolve => child.once('close', code => { exited = true; resolve(code); }));
  child.on('error', error => { output += String(error); });
  for (const stream of [child.stdout, child.stderr]) stream.on('data', chunk => { output += chunk.toString(); writeFileSync(join(root, 'kiln-terminal.log'), output, { mode: 0o600 }); });
  const deadline = Date.now() + 4 * 60 * 60_000;
  const alive = () => { if (exited || Date.now() >= deadline) throw new Error('Installed Kiln stopped or the proof exceeded its deadline; inspect kiln-terminal.log.'); };
  let workFailure, stopFailure, latest;
  const terminals = [];
  try {
    while (!/http:\/\/127\.0\.0\.1:\d+\//.test(output)) { alive(); await delay(1000); }
    const origin = /http:\/\/127\.0\.0\.1:\d+/.exec(output)[0];
    const page = await (await fetch(`${origin}/word-count`, { signal: AbortSignal.timeout(30_000) })).text();
    const token = /<meta name="kiln-token" content="([^"]+)"/.exec(page)?.[1];
    assert.ok(token, 'The installed page supplies its local API token.');
    const call = async (method, path, body, headers = {}) => {
      const response = await fetch(origin + path, { method, headers: { 'X-Kiln-Token': token, Origin: origin, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...headers }, ...(body === undefined ? {} : { body: JSON.stringify(body) }), signal: AbortSignal.timeout(60_000) });
      return { status: response.status, body: await response.json() };
    };
    const api = async (path, body) => { const answer = await call(body === undefined ? 'GET' : 'POST', path, body); assert.ok(answer.status < 300, `${path}: ${JSON.stringify(answer.body)}`); return answer.body; };
    /** A press from the page: its status token and a fresh command ID. */
    const press = async (method, path, body) => call(method, path, body, { 'X-Kiln-Status': (await api('/api/snapshot')).controlToken, 'X-Kiln-Command-Id': randomUUID() });

    await api('/api/metadata/refresh', {});
    latest = await api('/api/snapshot');
    if (!resuming || checking) {
    save(join(root, 'documents-found.json'), latest);
    if (checking) { console.log('CHECK', JSON.stringify({ readinessErrors: latest.settings.readinessErrors, agents: latest.agents?.map(a => ({ agentId: a.agentId, inUse: a.inUse, ready: a.ready, problem: a.problem })), forecast: latest.headsUp?.forecast, phases: (latest.documents?.plan?.phases ?? latest.phases ?? []).map(p => ({ id: p.id, model: p.model?.choice })) })); throw new CheckedBeforeStart(); }
    assert.deepEqual(latest.settings.readinessErrors ?? [], [], 'Readiness must pass before Start.');
    const started = await call('POST', '/api/start', { refinementConfirmed: true });
    assert.equal(started.status < 300 && started.body.ok, true, JSON.stringify(started.body));
    }

    const sessionOf = target => readSessionRecord(stateDirectory, target.activityKey, target.sessionId);
    /** The current attempt's open command matching `pattern`, admitted at least `ms` ago. */
    const openCommand = (target, pattern, ms = 2000) => {
      const run = sessionOf(target)?.runs.at(-1);
      if (!run?.live?.gateDirectory || !existsSync(run.live.gateDirectory)) return undefined;
      const gate = readGate(run.live.gateDirectory);
      return Object.entries(gate.operations).map(([id, op]) => ({ id, ...op })).find(op => !op.settled && pattern.test(op.label?.input ?? '') && Date.now() - Date.parse(op.admittedAt) >= ms);
    };
    const waitReceipt = async (id, test, what, ms = 10 * 60_000) => {
      const end = Date.now() + ms;
      while (Date.now() < end) { alive(); const answer = await call('GET', `/api/live/instructions/${id}`); if (test(answer.body)) return answer.body; await delay(1000); }
      throw new Error(`Timed out waiting for ${what}`);
    };
    const slow = /npm (run )?test|warm-up/;
    const usedCommands = new Set();
    const message = async (label, target, text) => {
      const instructionId = `proof-${label}-${target.attemptId.slice(0, 8)}`;
      const sent = await call('POST', '/api/live/message', { instructionId, target, text });
      assert.equal(sent.status, 202, JSON.stringify(sent.body));
      // A repeat of the same ID answers from the same receipt and writes nothing (AC-RUN-05).
      const repeat = await call('POST', '/api/live/message', { instructionId, target, text });
      assert.equal(repeat.body.receipt?.id, sent.body.receipt.id);
      const received = await waitReceipt(instructionId, body => ['received', 'not_sent', 'uncertain'].includes(body.receipt?.message?.delivery), `${label} delivery`);
      const { delivery, receivedAt } = received.receipt.message;
      assert.equal(delivery, 'received', JSON.stringify(received.receipt.message));
      return { activityKey: target.activityKey, sessionId: target.sessionId, attemptId: target.attemptId, writtenAt: received.receipt.message.writeCompletedAt, receivedAt, delivery, repeatSameReceipt: true };
    };

    let prior;
    while (true) {
      alive();
      latest = await api('/api/snapshot');
      save(join(root, 'latest-snapshot.json'), latest);
      const live = latest.liveControl;
      const status = { at: at(), state: latest.feature.state, phase: latest.feature.currentPhaseId, done: latest.feature.phasesDone, live: live ? `${live.agent}:${live.target.activityKey}` : undefined };
      const key = JSON.stringify([status.state, status.phase, status.done, status.live]);
      if (key !== prior) { evidence.transitions.push(status); record(); console.log(JSON.stringify(status)); prior = key; }
      if (latest.feature.state === 'complete') break;
      const controls = evidence.controls;
      const target = live?.agent === 'Grok Build' && live.available ? live.target : undefined;
      const session = target ? sessionOf(target) : undefined;
      const isAudit = /audit/.test(session?.kind ?? '');
      const isPhase = session?.kind === 'phase';

      if (target && isPhase && !controls.phaseMessage) {
        const op = openCommand(target, slow);
        if (op && live.input?.available) {
          usedCommands.add(op.id);
          controls.phaseMessage = { during: op.label.input, ...(await message('phase', target, 'Proof instruction from the person: in your final summary for this phase, include the word MARIGOLD. Change nothing else about the work.')) };
          record(); console.log('CONTROL phase message', JSON.stringify(controls.phaseMessage));
        }
      } else if (target && (isPhase || isAudit) && !controls.pauseCancelled) {
        const op = openCommand(target, slow);
        if (op && !usedCommands.has(op.id)) {
          usedCommands.add(op.id);
          const pause = await call('POST', '/api/live/take-over', { instructionId: `proof-pause-cancelled-${target.attemptId.slice(0, 8)}`, target });
          assert.equal(pause.status, 202, JSON.stringify(pause.body));
          const pausing = (await api('/api/snapshot')).liveControl?.pauseNow;
          assert.equal(pausing?.phase, 'pausing', JSON.stringify(pausing));
          const cancel = await call('POST', '/api/live/cancel-take-over', { instructionId: `proof-pause-cancel-${target.attemptId.slice(0, 8)}`, target, takeoverInstructionId: `proof-pause-cancelled-${target.attemptId.slice(0, 8)}` });
          assert.equal(cancel.body.outcome, 'takeover_withdrawn', JSON.stringify(cancel.body));
          // Pause after the activity, and its cancellation, are the engine's own.
          const after = await press('POST', '/api/pause');
          assert.ok(after.status < 300, JSON.stringify(after.body));
          const keep = await press('DELETE', '/api/pause');
          assert.ok(keep.status < 300, JSON.stringify(keep.body));
          controls.pauseCancelled = { activityKey: target.activityKey, attemptId: target.attemptId, during: op.label.input, pausing: { running: pausing.running }, cancel: cancel.body.outcome, pauseAfterActivity: 'requested and cancelled', at: at() };
          record(); console.log('CONTROL pause cancelled', JSON.stringify(controls.pauseCancelled));
          // The attempt carries on: the command finishes and a later one runs.
          const gateDirectory = sessionOf(target).runs.at(-1).live.gateDirectory;
          const end = Date.now() + 10 * 60_000;
          while (Date.now() < end) { alive(); const gate = readGate(gateDirectory); if (gate.operations[op.id]?.settled && Object.values(gate.operations).some(other => Date.parse(other.admittedAt) > Date.parse(gate.operations[op.id].admittedAt))) break; await delay(1000); }
          const gate = readGate(gateDirectory);
          assert.equal(gate.operations[op.id]?.settled, true, 'The command running at the press finished.');
          assert.equal(gate.stop, undefined, 'No stop was recorded after the cancellation.');
          controls.pauseCancelled.carriedOn = Object.values(gate.operations).filter(other => Date.parse(other.admittedAt) > Date.parse(gate.operations[op.id].admittedAt)).map(other => other.label?.input ?? other.name).slice(0, 3);
          record();
        }
      } else if (target && (isPhase || isAudit) && !controls.handBack) {
        const op = openCommand(target, slow);
        if (op && !usedCommands.has(op.id)) {
          usedCommands.add(op.id);
          const pause = await call('POST', '/api/live/take-over', { instructionId: `proof-pause-release-${target.attemptId.slice(0, 8)}`, target });
          assert.equal(pause.status, 202, JSON.stringify(pause.body));
          const pressedAt = at();
          const hold = async test => {
            const end = Date.now() + 10 * 60_000;
            while (Date.now() < end) { alive(); const answer = await call('POST', '/api/live/reconcile', { instructionId: `proof-pause-release-${target.attemptId.slice(0, 8)}`, target }); if (test(answer.body.takeover)) return answer.body.takeover; await delay(1500); }
            throw new Error('Timed out waiting on the Pause now hold');
          };
          await hold(takeover => takeover?.state === 'released');
          const paused = await api('/api/snapshot');
          const session2 = sessionOf(target); const run = session2.runs.at(-1); const gate = readGate(run.live.gateDirectory);
          assert.equal(gate.operations[op.id]?.settled, true, 'The command running at the press finished.');
          assert.equal(gate.sealed, true);
          assert.equal(run.cursor?.settled, true);
          const after = Object.values(gate.operations).filter(other => Date.parse(other.admittedAt) > Date.parse(pressedAt));
          assert.ok(after.every(other => other.settled), 'Nothing admitted after the press was left running.');
          const resumeCommand = paused.needsYou?.resumeCommand;
          assert.ok(resumeCommand?.includes(`--resume ${session2.cursor.chatId}`), resumeCommand);
          assert.ok(resumeCommand.includes(SPEC), resumeCommand);
          controls.pauseReleased = { activityKey: target.activityKey, kind: session.kind, attemptId: target.attemptId, during: op.label.input, stopBy: gate.stop?.by, commandFinished: true, refusedAfterPress: after.filter(other => !other.response).length, pauseNow: paused.liveControl?.pauseNow?.phase, at: at() };
          record(); console.log('CONTROL pause released', JSON.stringify(controls.pauseReleased));
          // Take the terminal over with the paused page's command, as a person would.
          const socket = 'kiln-proof-' + randomUUID().slice(0, 8);
          terminals.push(socket);
          spawnSync('tmux', ['-L', socket, 'new-session', '-d', '-x', '160', '-y', '50', '/bin/sh', '-c', resumeCommand], { env });
          const held = await hold(takeover => takeover?.obstacle?.code === 'terminal_in_use');
          controls.takeover = { opened: 'the paused page\'s command in a terminal', reported: held.obstacle.reason, at: at() };
          spawnSync('tmux', ['-L', socket, 'kill-server']);
          await hold(takeover => takeover?.state === 'released' && !takeover.obstacle);
          const recovery = (await api('/api/snapshot')).needsYou?.phaseRecovery?.target;
          assert.ok(recovery?.live, 'The released hold offers hand-back on the same attempt.');
          const resume = await press('POST', '/api/resume', { target: recovery.live, instructionId: `proof-hand-back-${target.attemptId.slice(0, 8)}`, note: 'The person looked at the terminal and handed it back. Carry on with this phase where you stopped.', bringUpToDate: false });
          assert.ok(resume.status < 300 && resume.body.ok !== false, JSON.stringify(resume.body));
          const end = Date.now() + 5 * 60_000;
          while (Date.now() < end && sessionOf(target).runs.length < session2.runs.length + 1) { alive(); await delay(1000); }
          const resumed = sessionOf(target);
          assert.equal(resumed.runs.length, session2.runs.length + 1, 'Hand-back resumed the same session.');
          controls.handBack = { sameSession: resumed.sessionId === session2.sessionId, sameChat: resumed.cursor.chatId === session2.cursor.chatId, requestedModel: resumed.cursor.launchSpec, cause: resumed.runs.at(-1).cause, at: at() };
          record(); console.log('CONTROL hand-back', JSON.stringify(controls.handBack));
        }
      } else if (target && isAudit && !controls.auditMessage && live.input?.available) {
        const op = openCommand(target, /./, 1500);
        const auditStart = Date.parse(session.runs.at(-1)?.startedAt ?? at());
        if (op || Date.now() - auditStart > 90_000) {
          controls.auditMessage = { during: op?.label?.input ?? 'a turn with no command', kind: session.kind, ...(await message('audit', target, 'Proof instruction from the person: in your final report, mention the word JUNIPER once. Change nothing else about the audit.')) };
          record(); console.log('CONTROL audit message', JSON.stringify(controls.auditMessage));
        }
      }
      // A Cursor start-up that never showed its prompt editor sent nothing; the person presses Start again, once per activity.
      const startup = latest.needsYou?.failure?.startsWith('Grok Build did not open the expected conversation');
      if (latest.feature.state === 'needs_you' && startup && !(evidence.startAgain ??= []).includes(latest.needsYou.phaseId)) {
        evidence.startAgain.push(latest.needsYou.phaseId); record();
        const again = await press('POST', '/api/start-again', {});
        console.log('PERSON start again', latest.needsYou.phaseId, JSON.stringify(again.body).slice(0, 200));
        await delay(3000); continue;
      }
      if (latest.feature.state === 'needs_you' && !(controls.pauseReleased && !controls.handBack)) throw new Error('Proof needs attention: ' + JSON.stringify({ phase: latest.needsYou?.phaseId, kind: latest.needsYou?.kind, headline: latest.needsYou?.headline, checks: latest.needsYou?.checks }));
      await delay(1000);
    }

    // The record of the run, read from the installed Kiln's own state.
    const prd = readPrdRecord(stateDirectory);
    const sessions = Object.entries(prd.phases).flatMap(([key, facts]) => (facts.sessionIds ?? []).map(id => ({ key, session: readSessionRecord(stateDirectory, key, id), facts })));
    const summary = sessions.map(({ key, session }) => ({ key, kind: session.kind, agentId: session.agentId, model: session.cursor?.launchSpec ?? session.model, chat: session.cursor?.chatId ? 'recorded' : undefined, runs: session.runs.map(run => ({ cause: run.cause, exitCode: run.exitCode, settled: run.cursor?.settled, preWorkRefusal: run.preWorkRefusal?.kind })), launch: session.launch && { attemptedSlots: session.launch.attemptedSlots, slot: session.launch.fallback?.slot, forEverything: session.launch.fallback?.forEverything, skipped: session.launch.fallback?.skipped } }));
    evidence.sessions = summary; record();
    const phase1 = sessions.filter(item => item.key === '1');
    assert.equal(phase1[0].session.agentId, 'codex', 'Fallback 1 was tried first.');
    assert.equal(phase1[0].session.runs[0].preWorkRefusal?.kind, 'selection', 'The controlled Codex refusal came before any turn.');
    const real = phase1.find(item => item.session.agentId === 'cursor').session;
    assert.deepEqual(real.launch.attemptedSlots, [1, 2]); assert.equal(real.launch.fallback.slot, 2);
    const codexCalls = readFileSync(env.KILN_CODEX_WORK_FIXTURE + '.calls', 'utf8').trim().split('\n').map(line => JSON.parse(line));
    evidence.codexTurns = codexCalls.filter(call => call.method === 'turn/start').length;
    assert.equal(evidence.codexTurns, 0, 'The stand-in received no model turn.');
    for (const { session } of sessions.filter(item => item.session.agentId === 'cursor')) {
      assert.equal(session.cursor.launchSpec, SPEC, `${session.kind} ran on the selected preset.`);
      for (const run of session.runs) assert.equal(run.cursor?.settled, true, `${session.kind} attempt settled.`);
    }
    const kinds = new Set(sessions.map(item => item.session.kind));
    for (const kind of ['preflight', 'phase', 'delivery_audit', 'test_audit', 'pull_request']) assert.ok(kinds.has(kind), `A ${kind} session ran: ${[...kinds]}`);
    assert.ok(controls().phaseMessage && controls().pauseCancelled && controls().pauseReleased && controls().takeover && controls().handBack && controls().auditMessage, 'Every control was exercised.');

    const worktree = latest.settings.worktreePath;
    const branch = latest.settings.featureBranch;
    const head = command('git', ['rev-parse', 'HEAD'], worktree);
    assert.equal(command('git', ['status', '--porcelain'], worktree), '');
    assert.equal(command('git', ['ls-remote', 'origin', `refs/heads/${branch}`], worktree).split(/\s/)[0], head);
    // Independent expected values belong to the driver, not to model-authored tests.
    const script = `import assert from 'node:assert/strict'; import {countWords} from ${JSON.stringify(pathToFileURL(join(worktree, 'count-words.js')).href)}; import {describeCount} from ${JSON.stringify(pathToFileURL(join(worktree, 'describe-count.js')).href)};
      for (const [text, n, said] of [['', 0, '0 words'], ['  one\\ttwo\\nthree ', 3, '3 words'], ['solo', 1, '1 word'], ['  \\n\\t ', 0, '0 words'], ['Zoë 😀 ok', 3, '3 words']]) { assert.equal(countWords(text), n); assert.equal(describeCount(text), said); } console.log('DRIVER_ACCEPTANCE_PASS');`;
    assert.equal(command(process.execPath, ['--input-type=module', '--eval', script], worktree), 'DRIVER_ACCEPTANCE_PASS');
    command('npm', ['test'], worktree);
    const pulls = JSON.parse(command('gh', ['pr', 'list', '--repo', manifest.github, '--head', branch, '--base', 'main', '--state', 'open', '--json', 'number,url,isDraft,headRefOid,mergeable'], worktree));
    assert.equal(pulls.length, 1); assert.equal(pulls[0].isDraft, false); assert.equal(pulls[0].headRefOid, head);
    assert.equal(command('git', ['ls-remote', 'origin', 'refs/heads/main'], worktree).split(/\s/)[0], manifest.seededCommit, 'The proof never changes main.');
    evidence.result = { recordedAt: at(), cursorPreset: SPEC, installedEntryPoint: 'kiln (installed archive)', sourceCommit: manifest.sourceCommit, cursorCli: manifest.cursorCli, platform: `${process.platform} ${process.arch}`, head, pullRequest: { url: pulls[0].url, isDraft: false, mergeable: pulls[0].mergeable }, mainUnchanged: true, phasesDone: latest.feature.phasesDone };
    record();
    console.log('RESULT', JSON.stringify(evidence.result));
  } catch (error) {
    if (!(error instanceof CheckedBeforeStart)) workFailure = error;
  } finally {
    for (const socket of terminals) spawnSync('tmux', ['-L', socket, 'kill-server']);
    // The installed CLI's own stop path stops Cursor and its tracked commands.
    if (!exited) child.kill('SIGINT');
    const stopped = await Promise.race([exit.then(() => true), delay(60_000).then(() => false)]);
    if (!stopped) { stopFailure = new Error('Installed Kiln did not finish its native stop; inspect the retained proof before resuming.'); save(join(root, 'stop-failure.json'), { at: at(), problem: stopFailure.message }); }
  }
  if (workFailure || stopFailure) throw new AggregateError([workFailure, stopFailure].filter(Boolean), 'Packaged Grok Build proof failed; the retained folder holds its evidence.');
  function controls() { return evidence.controls; }
} else {
  throw new Error('Usage: node scripts/proof-run/cursor-packaged-workflow-proof.mjs seed EnsoDynamics/kiln-temp-cursor-proof-<run-id> | publish <owned-folder> | run <owned-folder>');
}
