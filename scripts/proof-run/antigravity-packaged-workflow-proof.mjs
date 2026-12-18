// Release proof helper, not part of the main program: the packaged Antigravity CLI proof for the
// Kiln Antigravity CLI PRD (AC-PROOF-01, AC-PROOF-02; technical design "Delivery", Proof).
//
//   node scripts/proof-run/antigravity-packaged-workflow-proof.mjs seed EnsoDynamics/kiln-temp-antigravity-proof-<run-id>
//   node scripts/proof-run/antigravity-packaged-workflow-proof.mjs publish <owned-folder-from-seed>
//   node scripts/proof-run/antigravity-packaged-workflow-proof.mjs check <owned-folder>   # readiness only, no model turn
//   node scripts/proof-run/antigravity-packaged-workflow-proof.mjs run <owned-folder>
//   node scripts/proof-run/antigravity-packaged-workflow-proof.mjs away <another-owned-folder>
//
// `seed` packs this checkout, installs the archive into an owner-only temporary folder and commits the
// two-phase word-count fixture to a local repository. It writes nothing to GitHub. `publish` creates the
// named repository as private, checks that GitHub reports it PRIVATE, and pushes only the seed to `main`.
//
// `run` starts the installed `kiln` with real Git, real `gh` and the real Antigravity CLI on the signed-in
// account, every activity on Gemini Neon at high effort. The Standard row's first choice is a Codex
// stand-in whose usage reads 97% (the simulated reading), so phase 1 starts on its fallback, Antigravity
// CLI, at the 95% threshold. While the build runs it sends a phase a message asking the agent to put a
// question, and writes a second message at the first one's Received, which answers it; presses Pause now
// during a command and cancels it, and Pause after the activity and cancels it; presses Pause now to
// release the conversation; opens the paused page's command in Antigravity's full-screen terminal (in a
// private tmux server); and hands it back with a note. It also messages an audit. It ends at Complete
// with one open, ready-for-review pull request and never merges, deploys or changes `main`.
//
// `away` runs a second seeded and published fixture with every row on Antigravity CLI first and Claude
// Code (Sonnet) as its fallback, while Antigravity's usage reads 97% of the weekly Gemini limit (a
// recorded real reading with that one fraction changed). It requires phase 1 to start on Claude Code as
// Fallback 1 with the reason recorded, then stops Kiln through its own Ctrl+C path.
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
const purpose = 'installed Kiln multi-phase Antigravity CLI proof through both audits and a GitHub pull request';
const FAMILY = 'gemini-neon';
const EFFORT = 'high';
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
  if (!/^EnsoDynamics\/kiln-temp-antigravity-proof-[a-z0-9-]+$/.test(argument ?? '')) throw new Error('Name a new disposable EnsoDynamics/kiln-temp-antigravity-proof-<run-id> repository.');
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'kiln-antigravity-package-')));
  chmodSync(root, 0o700);
  const repository = join(root, argument.split('/')[1]);
  cpSync(fileURLToPath(new URL('./antigravity-packaged-workflow/', import.meta.url)), repository, { recursive: true });
  command('git', ['init', '-b', 'main'], repository);
  command('git', ['config', 'user.name', 'Kiln Antigravity Package Proof'], repository);
  command('git', ['config', 'user.email', 'kiln-proof@example.invalid'], repository);
  command('git', ['remote', 'add', 'origin', `https://github.com/${argument}.git`], repository);
  command('git', ['add', '.'], repository);
  command('git', ['commit', '-m', 'test(proof): seed the two-phase word-count Antigravity CLI workflow'], repository);
  const pack = JSON.parse(command('npm', ['pack', '--json', '--pack-destination', root], source))[0];
  const prefix = join(root, 'prefix');
  command('npm', ['install', '--global', '--prefix', prefix, '--no-audit', '--no-fund', join(root, pack.filename)], root);
  const installed = join(prefix, 'lib/node_modules/@ensodynamics/kiln');
  const kiln = join(prefix, 'bin/kiln');
  assert.match(command(kiln, ['--help'], root), /Start: +kiln run <PRD-path>/);
  const bin = join(root, 'bin'); mkdirSync(bin);
  // The `agy` Kiln finds on the PATH is the real program. Only `away` sets KILN_PROOF_AGY_USAGE, which
  // answers `agy usage` from a file: the simulated reading. Every other command, sessions included, is real.
  // The program itself, never a wrapper that finds `agy` on the PATH again (cmux's would find this shim and loop).
  const agy = command('/usr/bin/which', ['-a', 'agy'], root).split('\n').find(path => !/cmux agy wrapper/.test(readFileSync(path, 'utf8').slice(0, 200)));
  assert.ok(agy, 'Antigravity CLI is installed.');
  writeFileSync(join(bin, 'agy'), `#!/bin/sh\nif [ -n "$KILN_PROOF_AGY_USAGE" ] && [ "$1" = usage ]; then cat "$KILN_PROOF_AGY_USAGE"; exit 0; fi\nexec '${agy}' "$@"\n`, { mode: 0o755 });
  // The Codex stand-in: its usage reading is the simulated one that moves phase 1 to Antigravity CLI.
  const standIn = join(source, 'test/stand-ins/codex-work-stand-in.mjs');
  writeFileSync(join(bin, 'codex'), `#!/bin/sh\nexec '${process.execPath}' '${standIn}' "$@"\n`, { mode: 0o755 });
  const manifest = { purpose, root, repository, github: argument, prefix, installed, kiln, bin, agyVersion: command(agy, ['--version'], root), seededCommit: command('git', ['rev-parse', 'HEAD'], repository), sourceCommit: command('git', ['rev-parse', 'HEAD'], source), createdAt: at() };
  save(join(root, 'packaged-proof.json'), manifest);
  console.log(JSON.stringify(manifest));
} else if (mode === 'publish') {
  const root = realpathSync(argument); const manifest = manifestOf(root);
  command('gh', ['repo', 'create', manifest.github, '--private', '--description', 'Temporary: Kiln packaged Antigravity CLI proof fixture. Safe to delete.'], root);
  const visibility = JSON.parse(command('gh', ['repo', 'view', manifest.github, '--json', 'visibility'], root)).visibility;
  assert.equal(visibility, 'PRIVATE', 'GitHub must report the proof repository as private before anything is pushed.');
  command('git', ['push', 'origin', 'main'], manifest.repository);
  assert.equal(command('git', ['ls-remote', 'origin', 'refs/heads/main'], manifest.repository).split(/\s/)[0], manifest.seededCommit);
  save(join(root, 'published.json'), { github: manifest.github, visibility, at: at() });
  console.log('PUBLISHED', manifest.github, visibility);
} else if (mode === 'run' || mode === 'check' || mode === 'away') {
  const checking = mode === 'check';
  const away = mode === 'away';
  if (process.platform !== 'darwin') throw new Error('This proof is scoped to macOS.');
  const root = realpathSync(argument); const manifest = manifestOf(root);
  if (!checking) {
    assert.equal(JSON.parse(command('gh', ['repo', 'view', manifest.github, '--json', 'visibility'], root)).visibility, 'PRIVATE');
    assert.equal(command('git', ['ls-remote', 'origin', 'refs/heads/main'], manifest.repository).split(/\s/)[0], manifest.seededCommit, 'Publish only the seed before running.');
  }
  const name = manifest.github.split('/')[1];
  const evidencePath = join(root, away ? 'away-evidence.json' : 'proof-evidence.json');
  const resuming = !checking && !away && existsSync(evidencePath);
  const codexHome = join(root, 'codex-home'); mkdirSync(codexHome, { recursive: true });
  const env = { ...process.env, PATH: manifest.bin + delimiter + join(manifest.prefix, 'bin') + delimiter + process.env.PATH, XDG_STATE_HOME: join(root, 'state'), KILN_NO_BROWSER: '1', KILN_PORT_RANGE: '41490-41499', CODEX_HOME: codexHome, KILN_CODEX_WORK_FIXTURE: join(root, 'codex-fixture.json') };
  if (away) {
    // A real reading, with only the weekly Gemini limit's remaining fraction changed to 0.03 (97% used).
    const real = JSON.parse(command('agy', ['usage', '--json'], root));
    const groups = real.command.data.groups.map(group => ({ ...group, buckets: group.buckets.map(bucket => bucket.id === 'gemini-weekly' ? { ...bucket, remaining_fraction: 0.03 } : bucket) }));
    env.KILN_PROOF_AGY_USAGE = join(root, 'simulated-agy-usage.json');
    save(env.KILN_PROOF_AGY_USAGE, { ...real, response: real.response.replace(/(Gemini Models\tWeekly Limit Remaining\t)\d+%/, '$13%'), command: { ...real.command, data: { ...real.command.data, groups } } });
  }
  const dist = path => import(pathToFileURL(join(manifest.installed, 'dist', path)));
  const { stateRoot, prdStateDirectory } = await dist('state/state-files.js');
  const { readPrdRecord, readSessionRecord } = await dist('state/records.js');
  const { readGate } = await dist('live/gate.js');
  const stateDirectory = prdStateDirectory(stateRoot(env), manifest.repository, name, folder);
  const skill = join(root, 'codex-skill.md'); writeFileSync(skill, '# Stand-in skill\n');
  const codexUsage = percent => ({ accountId: 'proof-account', ordinaryUsageAllowed: true, rateLimits: {}, rateLimitsByLimitId: { codex: { limitId: 'codex', primary: { usedPercent: percent, windowDurationMins: 300 } } } });
  // `mismatch` makes the stand-in refuse any launch before a turn, so nothing can ever run on it.
  if (!resuming) save(env.KILN_CODEX_WORK_FIXTURE, { home: codexHome, skill, mismatch: true, dynamicRecord: true, stateDirectory, usage: codexUsage(away ? 0 : 97) });

  // Model defaults through the installed command, as a person sets them (AC-CHOOSE-01).
  const kilnCli = (...args) => JSON.parse(command(manifest.kiln, [...args, '--json'], root, env));
  const rows = ['demanding', 'standard', 'mechanical', 'audits', 'preflight', 'pull-request'];
  for (const row of rows) {
    if (away) kilnCli('model-defaults', 'set', '--row', row, '--first-agent', 'antigravity', '--first-model', FAMILY, '--first-effort', EFFORT, '--fallback-agent', 'claude_code', '--fallback-model', 'sonnet', '--fallback-effort', 'high');
    else if (row === 'standard') kilnCli('model-defaults', 'set', '--row', row, '--first-agent', 'codex', '--first-model', 'sol', '--first-effort', 'high', '--fallback-agent', 'antigravity', '--fallback-model', FAMILY, '--fallback-effort', EFFORT);
    else kilnCli('model-defaults', 'set', '--row', row, '--first-agent', 'antigravity', '--first-model', FAMILY, '--first-effort', EFFORT, '--remove-fallback', 'all');
  }
  kilnCli('model-defaults', 'fallback', '--at-threshold', '--threshold', '95');
  save(join(root, away ? 'away-model-defaults.json' : 'model-defaults.json'), kilnCli('model-defaults'));

  const evidence = resuming ? JSON.parse(readFileSync(evidencePath, 'utf8')) : { controls: {}, transitions: [] };
  if (resuming) (evidence.restarts ??= []).push(at());
  const record = () => save(evidencePath, evidence);
  let output = '', exited = false;
  const logName = away ? 'kiln-away-terminal.log' : 'kiln-terminal.log';
  const child = spawn(manifest.kiln, ['run', folder, ...(resuming ? ['--resume'] : [])], { cwd: manifest.repository, env, stdio: ['ignore', 'pipe', 'pipe'] });
  const exit = new Promise(resolve => child.once('close', code => { exited = true; resolve(code); }));
  child.on('error', error => { output += String(error); });
  for (const stream of [child.stdout, child.stderr]) stream.on('data', chunk => { output += chunk.toString(); writeFileSync(join(root, logName), output, { mode: 0o600 }); });
  const deadline = Date.now() + 4 * 60 * 60_000;
  const alive = () => { if (exited || Date.now() >= deadline) throw new Error(`Installed Kiln stopped or the proof exceeded its deadline; inspect ${logName}.`); };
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
    const entry = latest.agents?.find(agent => agent.agentId === 'antigravity');
    // The Accounts card's entry as the run saw it: plan, AI credits and the four limits (AC-LIMIT-01, AC-BILL-03).
    evidence.accountEntry = entry && { installed: entry.installed, readinessErrors: entry.readinessErrors, plan: entry.account?.plan, accountKind: entry.account?.accountKind, aiCredits: entry.account?.aiCredits, limits: entry.account?.limits?.map(limit => ({ label: limit.label ?? limit.name, percent: limit.percent ?? limit.usedPercent, overThreshold: limit.overThreshold })), models: entry.models?.map(model => ({ value: model.value, group: model.group, efforts: model.efforts })) };
    if (!checking) record();
    if (!resuming || checking) {
      save(join(root, away ? 'away-documents-found.json' : 'documents-found.json'), latest);
      if (checking) { console.log('CHECK', JSON.stringify({ readinessErrors: latest.settings.readinessErrors, accountEntry: evidence.accountEntry, agents: latest.agents?.map(a => ({ agentId: a.agentId, inUse: a.inUse, readinessErrors: a.readinessErrors })), forecast: latest.headsUp?.forecast })); throw new CheckedBeforeStart(); }
      assert.deepEqual(latest.settings.readinessErrors ?? [], [], 'Readiness must pass before Start.');
      const started = await call('POST', '/api/start', { refinementConfirmed: true });
      assert.equal(started.status < 300 && started.body.ok, true, JSON.stringify(started.body));
    }

    const sessionOf = target => readSessionRecord(stateDirectory, target.activityKey, target.sessionId);
    const sessionsOf = key => (readPrdRecord(stateDirectory).phases[key]?.sessionIds ?? []).map(id => readSessionRecord(stateDirectory, key, id));

    if (away) {
      // Phase 1 must start on Claude Code, Fallback 1, because Antigravity CLI's reading is at its threshold.
      const end = Date.now() + 45 * 60_000;
      let launched;
      while (Date.now() < end) {
        alive();
        latest = await api('/api/snapshot');
        if (latest.feature.state === 'needs_you') throw new Error('Away proof needs attention: ' + JSON.stringify({ phase: latest.needsYou?.phaseId, headline: latest.needsYou?.headline }));
        launched = sessionsOf('1').find(session => session.runs?.length);
        if (launched && launched.runs.at(-1)?.startedAt) break;
        await delay(2000);
      }
      assert.ok(launched, 'Phase 1 launched.');
      const preflight = Object.entries(readPrdRecord(stateDirectory).phases).filter(([key]) => /preflight/.test(key)).flatMap(([key]) => sessionsOf(key));
      evidence.away = { recordedAt: at(), phase1: { agentId: launched.agentId, model: launched.model, launch: launched.launch && { attemptedSlots: launched.launch.attemptedSlots, slot: launched.launch.fallback?.slot, reason: launched.launch.fallback?.reason ?? launched.launch.fallback } }, preflight: preflight.map(session => ({ agentId: session.agentId, slot: session.launch?.fallback?.slot })), antigravityUsage: 'simulated: weekly Gemini at 97%, threshold 95', agyVersion: manifest.agyVersion, platform: `${process.platform} ${process.arch}` };
      record();
      assert.equal(launched.agentId, 'claude_code', 'Phase 1 started on another agent.');
      assert.equal(launched.launch?.fallback?.slot, 1, 'Phase 1 started on Fallback 1.');
      assert.equal(sessionsOf('1').filter(session => session.agentId === 'antigravity').length, 0, 'No Antigravity session ran phase 1.');
      // Let the fallback session work for a minute before Kiln is stopped: it must still be running, not failed.
      await delay(60_000); alive();
      const run = sessionOf({ activityKey: '1', sessionId: launched.sessionId }).runs.at(-1);
      evidence.away.phase1.runningAfterAMinute = run.exitCode === undefined && run.endedAt === undefined;
      assert.ok(evidence.away.phase1.runningAfterAMinute, JSON.stringify(run));
      record();
      console.log('AWAY', JSON.stringify(evidence.away));
    } else {
      /** The current attempt's open command matching `pattern`, admitted at least `ms` ago. */
      const openCommand = (target, pattern, ms = 2000) => {
        const run = sessionOf(target)?.runs.at(-1);
        if (!run?.live?.gateDirectory || !existsSync(run.live.gateDirectory)) return undefined;
        const gate = readGate(run.live.gateDirectory);
        return Object.entries(gate.operations).map(([id, op]) => ({ id, ...op })).find(op => !op.settled && ['Bash', 'run_command'].includes(op.name) && pattern.test(op.label?.input ?? '') && Date.now() - Date.parse(op.admittedAt) >= ms);
      };
      const waitReceipt = async (id, test, what, ms = 10 * 60_000, every = 500) => {
        const end = Date.now() + ms;
        while (Date.now() < end) { alive(); const answer = await call('GET', `/api/live/instructions/${id}`); if (test(answer.body)) return answer.body; await delay(every); }
        throw new Error(`Timed out waiting for ${what}`);
      };
      const slow = /npm (run )?test|warm-up/;
      const usedCommands = new Set();
      const send = async (label, target, text) => {
        const instructionId = `proof-${label}-${target.attemptId.slice(0, 8)}`;
        const sent = await call('POST', '/api/live/message', { instructionId, target, text });
        assert.equal(sent.status, 202, JSON.stringify(sent.body));
        // A repeat of the same ID answers from the same receipt and writes nothing.
        const repeat = await call('POST', '/api/live/message', { instructionId, target, text });
        assert.equal(repeat.body.receipt?.id, sent.body.receipt.id);
        return instructionId;
      };
      /** A message's settled receipt; `observe` records any outcome instead of requiring Received. */
      const settled = async (label, instructionId, observe = false, every = 500) => {
        const received = await waitReceipt(instructionId, body => ['received', 'not_sent', 'uncertain'].includes(body.receipt?.message?.delivery), `${label} delivery`, 10 * 60_000, every);
        const { delivery, receivedAt, writeCompletedAt } = received.receipt.message;
        if (!observe) assert.equal(delivery, 'received', JSON.stringify(received.receipt.message));
        return { writtenAt: writeCompletedAt, receivedAt, delivery, repeatSameReceipt: true };
      };
      const hold = async (instructionId, target, test) => {
        const end = Date.now() + 10 * 60_000;
        while (Date.now() < end) { alive(); const answer = await call('POST', '/api/live/reconcile', { instructionId, target }); if (test(answer.body.takeover)) return answer.body.takeover; await delay(1500); }
        throw new Error('Timed out waiting on the Pause now hold');
      };
      const pane = socket => spawnSync('tmux', ['-L', socket, 'capture-pane', '-p'], { encoding: 'utf8' }).stdout ?? '';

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
        const target = live?.agent === 'Antigravity' && live.available ? live.target : undefined;
        const session = target ? sessionOf(target) : undefined;
        const isAudit = /audit/.test(session?.kind ?? '');
        const isPhase = session?.kind === 'phase';

        if (target && isPhase && !controls.phaseMessages) {
          const op = openCommand(target, slow);
          if (op && live.input?.available) {
            usedCommands.add(op.id);
            // The first message asks for a question. Kiln admits one instruction at a time and reads the account
            // before writing each message (about 6 seconds for agy), so the second is sent the moment the first
            // starts its write: the earliest it can be accepted. It waits in Kiln only if the first hasn't read
            // Received by the time its own read ends; the outcome is recorded, not required (technical design,
            // Delivery: Proof).
            const first = await send('phase-question', target, 'Proof instruction from the person: before you go on, use your ask_question tool to ask me one question: should your final summary for this phase include the word MARIGOLD or the word TULIP? Change nothing else about the work.');
            await waitReceipt(first, body => !!body.receipt?.message?.writeStartedAt || ['received', 'not_sent', 'uncertain'].includes(body.receipt?.message?.delivery), 'first message write', 60_000, 50);
            const second = await send('phase-answer', target, 'MARIGOLD. Include the word MARIGOLD in your final summary for this phase, and change nothing else about the work.');
            let waited = false;
            const watchWaiting = (async () => { while (!waited) { const one = await call('GET', `/api/live/instructions/${second}`).catch(() => undefined); const m = one?.body?.receipt?.message; if (m?.waiting) waited = true; else if (m?.writeCompletedAt || ['received', 'not_sent', 'uncertain'].includes(m?.delivery)) return; await delay(100); } })();
            const firstReceipt = await settled('first phase message', first, false, 100);
            const secondReceipt = await settled('second phase message', second, true, 100);
            await watchWaiting;
            secondReceipt.waitedInKiln = waited;
            if (secondReceipt.writtenAt) secondReceipt.writtenAfterFirstReceivedMs = Date.parse(secondReceipt.writtenAt) - Date.parse(firstReceipt.receivedAt);
            const gate = readGate(sessionOf(target).runs.at(-1).live.gateDirectory);
            const asked = Object.values(gate.operations).filter(other => other.name === 'ask_question').map(other => ({ admittedAt: other.admittedAt, settled: other.settled }));
            controls.phaseMessages = { activityKey: target.activityKey, attemptId: target.attemptId, during: op.label.input, first: firstReceipt, second: secondReceipt, questionsAsked: asked, at: at() };
            record(); console.log('CONTROL phase messages', JSON.stringify(controls.phaseMessages));
          }
        } else if (target && (isPhase || isAudit) && !controls.pauseCancelled) {
          const op = openCommand(target, slow);
          if (op && !usedCommands.has(op.id)) {
            usedCommands.add(op.id);
            const id = `proof-pause-cancelled-${target.attemptId.slice(0, 8)}`;
            const pause = await call('POST', '/api/live/take-over', { instructionId: id, target });
            assert.equal(pause.status, 202, JSON.stringify(pause.body));
            const pausing = (await api('/api/snapshot')).liveControl?.pauseNow;
            assert.equal(pausing?.phase, 'pausing', JSON.stringify(pausing));
            const cancel = await call('POST', '/api/live/cancel-take-over', { instructionId: `proof-pause-cancel-${target.attemptId.slice(0, 8)}`, target, takeoverInstructionId: id });
            assert.equal(cancel.body.outcome, 'takeover_withdrawn', JSON.stringify(cancel.body));
            const after = await press('POST', '/api/pause');
            assert.ok(after.status < 300, JSON.stringify(after.body));
            const keep = await press('DELETE', '/api/pause');
            assert.ok(keep.status < 300, JSON.stringify(keep.body));
            controls.pauseCancelled = { activityKey: target.activityKey, kind: session.kind, attemptId: target.attemptId, during: op.label.input, pausing: { running: pausing.running }, cancel: cancel.body.outcome, pauseAfterActivity: 'requested and cancelled', at: at() };
            record(); console.log('CONTROL pause cancelled', JSON.stringify(controls.pauseCancelled));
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
            const id = `proof-pause-release-${target.attemptId.slice(0, 8)}`;
            const pause = await call('POST', '/api/live/take-over', { instructionId: id, target });
            assert.equal(pause.status, 202, JSON.stringify(pause.body));
            const pressedAt = at();
            await hold(id, target, takeover => takeover?.state === 'released');
            const paused = await api('/api/snapshot');
            const held = sessionOf(target); const run = held.runs.at(-1); const gate = readGate(run.live.gateDirectory);
            assert.equal(gate.operations[op.id]?.settled, true, 'The command running at the press finished.');
            assert.equal(gate.sealed, true);
            const after = Object.entries(gate.operations).filter(([, other]) => Date.parse(other.admittedAt) > Date.parse(pressedAt));
            const resumeCommand = paused.needsYou?.resumeCommand;
            assert.ok(resumeCommand?.includes(`--conversation ${held.antigravity.conversationId}`), resumeCommand);
            assert.ok(resumeCommand.includes(`--model ${held.antigravity.base}-${EFFORT}`), resumeCommand);
            controls.pauseReleased = { activityKey: target.activityKey, kind: held.kind, attemptId: target.attemptId, during: op.label.input, stopBy: gate.stop?.by, commandFinished: true, announcedAfterPress: after.map(([, other]) => ({ name: other.name, cut: other.cut, stopped: other.stopped })), stoppedCommands: paused.liveControl?.pauseNow?.stoppedCommands, pauseNow: paused.liveControl?.pauseNow?.phase, at: at() };
            record(); console.log('CONTROL pause released', JSON.stringify(controls.pauseReleased));
            // Take over with the paused page's command in Antigravity's full-screen terminal, as a person would.
            const socket = 'kiln-proof-' + randomUUID().slice(0, 8);
            terminals.push(socket);
            spawnSync('tmux', ['-L', socket, 'new-session', '-d', '-x', '160', '-y', '50', '/bin/sh', '-c', resumeCommand], { env });
            let screen = '';
            const opened = Date.now() + 90_000;
            while (Date.now() < opened) {
              screen = pane(socket);
              // The folder-trust question is the person's own answer about the throwaway worktree.
              if (/Do you trust the contents of this project\?/.test(screen)) { spawnSync('tmux', ['-L', socket, 'send-keys', 'Enter']); await delay(3000); continue; }
              if (/Gemini 4 Neon|Neon/.test(screen) && !/Do you trust/.test(screen) && /word|count|phase/i.test(screen)) break;
              await delay(1500);
            }
            writeFileSync(join(root, 'takeover-screen.txt'), screen, { mode: 0o600 });
            const found = await hold(id, target, takeover => takeover?.obstacle?.code === 'terminal_in_use');
            controls.takeover = { opened: "the paused page's command in Antigravity's full-screen terminal", showedConversation: /word|count|phase/i.test(screen), modelShown: /Gemini 4 Neon[^\n]*/.exec(screen)?.[0]?.trim(), reported: found.obstacle.reason, at: at() };
            record(); console.log('CONTROL takeover', JSON.stringify(controls.takeover));
            // Exit Antigravity in that terminal, then hand back.
            spawnSync('tmux', ['-L', socket, 'send-keys', 'C-c']); await delay(1000);
            spawnSync('tmux', ['-L', socket, 'send-keys', 'C-c']); await delay(3000);
            spawnSync('tmux', ['-L', socket, 'kill-server']);
            await hold(id, target, takeover => takeover?.state === 'released' && !takeover.obstacle);
            const recovery = (await api('/api/snapshot')).needsYou?.phaseRecovery?.target;
            assert.ok(recovery?.live, 'The released hold offers hand-back on the same attempt.');
            const resume = await press('POST', '/api/resume', { target: recovery.live, instructionId: `proof-hand-back-${target.attemptId.slice(0, 8)}`, note: 'The person looked at the terminal and handed it back. Carry on with this activity where you stopped.', bringUpToDate: false });
            assert.ok(resume.status < 300 && resume.body.ok !== false, JSON.stringify(resume.body));
            const end = Date.now() + 5 * 60_000;
            while (Date.now() < end && sessionOf(target).runs.length < held.runs.length + 1) { alive(); await delay(1000); }
            const resumed = sessionOf(target);
            assert.equal(resumed.runs.length, held.runs.length + 1, 'Hand-back resumed the same session.');
            controls.handBack = { sameSession: resumed.sessionId === held.sessionId, sameConversation: resumed.antigravity.conversationId === held.antigravity.conversationId, base: resumed.antigravity.base, cause: resumed.runs.at(-1).cause, at: at() };
            record(); console.log('CONTROL hand-back', JSON.stringify(controls.handBack));
          }
        } else if (target && isAudit && !controls.auditMessage && live.input?.available) {
          const op = openCommand(target, /./, 1500);
          const auditStart = Date.parse(session.runs.at(-1)?.startedAt ?? at());
          if (op || Date.now() - auditStart > 90_000) {
            const id = await send('audit', target, 'Proof instruction from the person: in your final report, mention the word JUNIPER once. Change nothing else about the audit.');
            controls.auditMessage = { during: op?.label?.input ?? 'a turn with no command', kind: session.kind, ...(await settled('audit message', id)) };
            record(); console.log('CONTROL audit message', JSON.stringify(controls.auditMessage));
          }
        }
        // A stop after the proof's own interruptions (a question its message asked, or work Ctrl+C cut short) is
        // answered as a person would: Resume with a note, once for each activity, and recorded.
        const resumes = (evidence.personResumes ??= []);
        if (latest.feature.state === 'needs_you' && !(controls.pauseReleased && !controls.handBack) && !resumes.some(one => one.phase === latest.needsYou?.phaseId)) {
          const one = { phase: latest.needsYou?.phaseId, kind: latest.needsYou?.kind, headline: latest.needsYou?.headline, checks: latest.needsYou?.checks?.filter(check => !check.passed).map(check => check.name), at: at() };
          const resumed = await press('POST', '/api/resume', { ...(latest.needsYou?.phaseRecovery?.target ? { target: latest.needsYou.phaseRecovery.target } : {}), note: 'If you asked me a question: MARIGOLD, include the word MARIGOLD in your final summary. Then finish this activity where it stopped, as your instructions say.', bringUpToDate: false });
          one.answer = { status: resumed.status, ok: resumed.body.ok, reason: resumed.body.reason };
          resumes.push(one); record(); console.log('PERSON resume with a note', JSON.stringify(one));
          await delay(3000); continue;
        }
        if (latest.feature.state === 'needs_you' && !(controls.pauseReleased && !controls.handBack)) throw new Error('Proof needs attention: ' + JSON.stringify({ phase: latest.needsYou?.phaseId, kind: latest.needsYou?.kind, headline: latest.needsYou?.headline, checks: latest.needsYou?.checks, failure: latest.needsYou?.failure }));
        await delay(1000);
      }

      // The record of the run, read from the installed Kiln's own state.
      const prd = readPrdRecord(stateDirectory);
      const sessions = Object.entries(prd.phases).flatMap(([key, facts]) => (facts.sessionIds ?? []).map(id => ({ key, session: readSessionRecord(stateDirectory, key, id) })));
      evidence.sessions = sessions.map(({ key, session }) => ({ key, kind: session.kind, agentId: session.agentId, family: session.antigravity?.family, base: session.antigravity?.base, group: session.antigravity?.group, effort: session.effort, conversation: session.antigravity?.conversationId ? 'recorded' : undefined, runs: session.runs.map(run => ({ cause: run.cause, exitCode: run.exitCode, version: run.antigravity?.version, confirmed: run.antigravity?.confirmed, refusals: run.antigravity?.refusals?.length ?? 0, followUps: run.antigravity?.followUps ?? 0, preWorkRefusal: run.preWorkRefusal?.kind })), launch: session.launch && { attemptedSlots: session.launch.attemptedSlots, slot: session.launch.fallback?.slot, skipped: session.launch.fallback?.skipped } }));
      record();
      for (const { session } of sessions) {
        assert.equal(session.agentId, 'antigravity', `${session.kind} ran on Antigravity CLI.`);
        assert.equal(session.antigravity.family, FAMILY, `${session.kind} ran on ${FAMILY}.`);
        assert.equal(session.antigravity.group, 'gemini', `${session.kind} drew on the Gemini limits.`);
        for (const run of session.runs.filter(run => run.antigravity?.confirmed)) assert.equal(run.antigravity.confirmed.effort, EFFORT);
      }
      const phase1 = sessions.find(item => item.key === '1').session;
      assert.equal(phase1.launch?.fallback?.slot, 1, 'Phase 1 started on Fallback 1, Antigravity CLI.');
      const codexCalls = existsSync(env.KILN_CODEX_WORK_FIXTURE + '.calls') ? readFileSync(env.KILN_CODEX_WORK_FIXTURE + '.calls', 'utf8').trim().split('\n').filter(Boolean).map(line => JSON.parse(line)) : [];
      evidence.codexTurns = codexCalls.filter(one => one.method === 'turn/start').length;
      assert.equal(evidence.codexTurns, 0, 'The Codex stand-in received no model turn.');
      const kinds = new Set(sessions.map(item => item.session.kind));
      for (const kind of ['preflight', 'phase', 'delivery_audit', 'test_audit', 'pull_request']) assert.ok(kinds.has(kind), `A ${kind} session ran: ${[...kinds]}`);
      const c = evidence.controls;
      assert.ok(c.phaseMessages && c.pauseCancelled && c.pauseReleased && c.takeover && c.handBack && c.auditMessage, 'Every control was exercised.');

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
      evidence.result = { recordedAt: at(), model: `${FAMILY} at ${EFFORT}`, installedEntryPoint: 'kiln (installed archive)', sourceCommit: manifest.sourceCommit, agyVersion: manifest.agyVersion, platform: `${process.platform} ${process.arch}`, head, pullRequest: { url: pulls[0].url, isDraft: false, mergeable: pulls[0].mergeable }, mainUnchanged: true, phasesDone: latest.feature.phasesDone };
      record();
      console.log('RESULT', JSON.stringify(evidence.result));
    }
  } catch (error) {
    if (!(error instanceof CheckedBeforeStart)) workFailure = error;
  } finally {
    for (const socket of terminals) spawnSync('tmux', ['-L', socket, 'kill-server']);
    // The installed CLI's own stop path stops Antigravity and what its sessions left running.
    if (!exited) child.kill('SIGINT');
    const stopped = await Promise.race([exit.then(() => true), delay(60_000).then(() => false)]);
    if (!stopped) { stopFailure = new Error('Installed Kiln did not finish its native stop; inspect the retained proof before resuming.'); save(join(root, 'stop-failure.json'), { at: at(), problem: stopFailure.message }); }
  }
  if (workFailure || stopFailure) throw new AggregateError([workFailure, stopFailure].filter(Boolean), 'Packaged Antigravity CLI proof failed; the retained folder holds its evidence.');
} else {
  throw new Error('Usage: node scripts/proof-run/antigravity-packaged-workflow-proof.mjs seed EnsoDynamics/kiln-temp-antigravity-proof-<run-id> | publish <owned-folder> | check <owned-folder> | run <owned-folder> | away <owned-folder>');
}
