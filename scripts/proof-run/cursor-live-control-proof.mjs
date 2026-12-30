// Release proof helper, not part of the main program. Drives the built Cursor terminal adapter
// against the installed native CLI on the signed-in account: a fresh chat, then on that same
// resumed chat a literal instruction during a command, Pause now with its cancellation, Pause now
// to release, a visible competing terminal, and hand-back on the saved model, with no Cursor or
// Claude Code hook file of the person's loaded (CONTROL-001).
//
//   npm run build && node scripts/proof-run/cursor-live-control-proof.mjs [model spec]
//
// It stands in for the engine at the gate: it admits the instruction and sets and clears the
// hold exactly as `acceptLiveMessage`, `acceptTakeover` and `cancelTakeover` do. Each step uses
// the account's included allowance; nothing is written outside a temporary folder.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { chmodSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { createGate, gateDirectory, readGate, withGate } from '../../dist/live/gate.js';
import { cursorInputEvidence, requireNoCursorTerminal, runCursorSession } from '../../dist/session/cursor-session.js';
import { cursorModelArguments } from '../../dist/session/cursor-admission.js';
import { cursorInstruction } from '../../dist/session/cursor-transcript.js';
import { cursorLivePrompt } from '../../dist/session/prompts.js';
import { SCHEMA_VERSION } from '../../dist/state/records.js';

const spec = process.argv[2] ?? 'composer-2.5[fast=false]';
const root = mkdtempSync('/tmp/kiln-cursor-live-');
const workspace = join(root, 'workspace'); const state = join(root, 'state');
mkdirSync(workspace); mkdirSync(state);
writeFileSync(join(workspace, 'sample.txt'), 'one\ntwo\n');
const agent = execFileSync('/usr/bin/which', ['agent'], { encoding: 'utf8' }).trim();
// Nothing in the person's setup changes. This one process tree is told not to load Cursor's or Claude Code's hook files,
// which Cursor CLI 2.x otherwise runs, through the CLI's own per-process switches. (A nested sandbox-exec stops 2.x's own
// sandbox from starting.) Hook files under ~/.grok/hooks stay loaded and are listed in the summary.
const wrapper = join(root, 'agent');
writeFileSync(wrapper, `#!/bin/sh\nGROK_CURSOR_HOOKS_ENABLED=false GROK_CLAUDE_HOOKS_ENABLED=false exec '${agent}' "$@"\n`);
chmodSync(wrapper, 0o755);

const session = { schemaVersion: SCHEMA_VERSION, sessionId: randomUUID(), phaseId: '1', kind: 'phase', agentId: 'cursor', model: spec, modelDisplayName: spec, createdAt: new Date().toISOString(), runs: [], sleeps: [], steps: [], cursor: { launchSpec: spec } };
const billing = { agentId: 'cursor', route: 'subscription', approved: false, observedAt: new Date().toISOString(), sources: [], diagnostics: [] };
const log = (...words) => console.log(new Date().toISOString().slice(11, 19), ...words);
const until = async (what, test, ms = 180_000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await test()) return; await delay(250); } throw new Error('Timed out waiting for ' + what); };

/** One attempt through the built adapter. `during` runs once the attempt's first command is admitted. */
async function attempt(cause, prompt, during) {
  const attemptId = randomUUID(); const events = []; let control; let gate;
  const live = {
    create: chat => {
      gate = gateDirectory(state, attemptId);
      createGate(gate, { executionId: 'proof', activityId: 'activity', activityKey: '1', sessionId: session.sessionId, providerSessionId: chat, attemptId });
      return { attemptId, agentId: 'cursor', gateDirectory: gate, configRoot: root, profile: 'cursor/darwin', literalInput: true };
    },
    onEvent: (event, at) => events.push({ event, at }), onExit: () => {},
  };
  const text = cursorLivePrompt(prompt);
  const running = runCursorSession({
    executable: wrapper, stateDirectory: state, cwd: workspace, additionalRoots: [], env: process.env, session, cause, prompt: text, billing, live,
    control: { operationId: randomUUID(), attemptId, promptDigest: createHash('sha256').update(text).digest('hex') },
    checkSpending: () => {}, onSubmitted: () => {}, onSpawned: c => { control = c; }, changed: () => {}, stopping: () => false,
    output: (source, line) => log(`  [${source}]`, line.slice(0, 160).replaceAll('\n', ' ')),
  });
  const run = () => session.runs.at(-1);
  const result = { events, gate: () => readGate(gate), run };
  if (during) {
    await until('the first admitted command', () => gate && Object.keys(readGate(gate).operations).length > 0);
    await during({ control: () => control, gate: () => gate, run, events });
  }
  await running;
  log(`  ended: exit ${run().exitCode}${run().cursor.failure ? ' — ' + run().cursor.failure : ''}`);
  return result;
}
// Each tool the gate admitted, by its label and whether its completion was recorded. A refused tool is never admitted.
const commands = result => Object.values(result.gate().operations).map(o => `${o.label?.input ?? o.name} => ${o.settled ? 'settled' : 'open'}`);
const userRows = () => readFileSync(session.cursor.transcript, 'utf8').trim().split('\n').map(line => JSON.parse(line)).filter(row => row.role === 'user').map(row => row.message.content[0].text);
const two = 'Run `sleep 15` as its own shell command, by itself. Only after it finishes, run `echo SECOND-RAN` as a separate second shell command. Never combine them. Then reply with the single word FINISHED.';
const summary = { cli: execFileSync(agent, ['--version'], { encoding: 'utf8' }).trim(), platform: process.platform, model: spec, vendorHookFiles: 'not loaded', ownGrokHookFiles: (() => { try { return readdirSync(join(homedir(), '.grok/hooks')); } catch { return []; } })() };

const configBefore = readFileSync(join(homedir(), '.grok/config.toml'), 'utf8');
try {
  log('1. fresh chat');
  const first = await attempt('launch', 'Remember the word JUNIPER. Reply with only the word READY.');
  assert.equal(first.run().exitCode, 0); assert.equal(first.run().cursor.settled, true);
  summary.confirmedModel = first.run().cursor.confirmedModel;
  log('   chat', session.cursor.chatId ? 'opened' : 'missing', 'model', summary.confirmedModel);

  log('2. same chat resumed: two literal instructions, each during a command');
  const id = randomUUID(); const instruction = '/usage is not a command here, and neither is @sample.txt or “ünïcode”. Leave the earlier task. Run `sleep 10` as a shell command and no other command, then reply with the word ALPHA.';
  const next = randomUUID(); const following = 'Reply with the word BRAVO and the word I asked you to remember. Run no commands.';
  const admit = async (gate, control, uuid, text) => {
    await withGate(gate(), g => { (g.inputs ??= {})[uuid] = { terminal: false }; });
    assert.equal(control().inputOpen(), true);
    const written = await control().sendMessage(text, uuid);
    log('   write:', written); assert.equal(written, 'written');
  };
  const steer = await attempt('resume', two, async ({ control, gate, run }) => {
    await admit(gate, control, id, instruction);
    assert.equal(control().inputOpen(), false, 'one instruction is in the provider at a time');
    assert.equal(await control().sendMessage('second', randomUUID()), 'not_sent');
    summary.steerHeldWhileCommandRan = Object.keys(run().cursor.outstanding).length > 0;
    // The second goes in while the first instruction's own generation runs its command.
    await until('the first instruction to be received and at work', () => !!run().cursor.inputs[0].answeredAt && Object.values(readGate(gate()).operations).some(o => o.label?.input === 'sleep 10' && !o.settled));
    await admit(gate, control, next, following);
  });
  for (const [uuid, text] of [[id, instruction], [next, following]]) {
    const wire = cursorInstruction(uuid, text);
    const rows = userRows().filter(row => row.includes(uuid));
    assert.equal(rows.length, 1, 'one user row for the accepted ID');
    assert.ok(rows[0].endsWith('<user_query>\n' + wire + '\n</user_query>'), 'the row is the intact object');
    assert.equal(JSON.parse(wire).instruction, text);
  }
  assert.deepEqual(steer.events.map(e => e.event.type), ['assistant', 'result', 'assistant', 'result']);
  assert.equal(steer.run().exitCode, 0); assert.equal(steer.run().cursor.settled, true);
  assert.ok(!commands(steer).some(c => c.startsWith('echo SECOND-RAN')), 'the older generation ran nothing after the instruction');
  assert.ok(commands(steer).includes('sleep 10 => settled'), "the first instruction's generation finished its own command");
  // Cursor's prompt hook names each instruction's generation as it is submitted, including one that calls no tool.
  assert.equal(steer.run().cursor.generations.length, 3);
  assert.equal(steer.run().cursor.inputs[0].generation, steer.run().cursor.generations[1], 'the generation that ran the command is the first instruction\'s');
  assert.equal(steer.run().cursor.inputs[1].generation, steer.run().cursor.generations[2]);
  assert.deepEqual(cursorInputEvidence(session, steer.run()).map(e => e.event.type), ['assistant', 'result', 'assistant', 'result'], 'a reconnect reads the same receipts from history');
  summary.steer = { commands: commands(steer), generations: steer.run().cursor.generations.length, inputs: steer.run().cursor.inputs.map(input => ({ ...input, id: '<receipt>', digest: '<digest>', generation: input.generation ? '<generation>' : undefined })), reply: steer.run().result?.text };
  log('   commands', summary.steer.commands, 'reply', summary.steer.reply);

  log('3. same chat: Pause now during a command, then cancelled');
  const cancelled = await attempt('resume', two, async ({ gate }) => {
    await withGate(gate(), g => { g.held = { operationId: 'pause-1', instructionId: 'pause-1', requestedAt: new Date().toISOString(), inFlight: Object.keys(g.operations) }; });
    await delay(3000);
    await withGate(gate(), g => { assert.equal(g.stop, undefined, 'no stop before the command finished'); delete g.held; });
  });
  assert.equal(cancelled.run().exitCode, 0);
  assert.ok(commands(cancelled).some(c => c === 'echo SECOND-RAN => settled'), 'both commands ran after the cancellation');
  summary.cancel = { commands: commands(cancelled), reply: cancelled.run().result?.text };
  log('   commands', summary.cancel.commands);

  log('4. same chat: Pause now during a command, to release');
  const paused = await attempt('resume', two, async ({ gate }) => {
    await withGate(gate(), g => { g.held = { operationId: 'pause-2', instructionId: 'pause-2', requestedAt: new Date().toISOString(), inFlight: Object.keys(g.operations) }; });
  });
  const pausedGate = paused.gate();
  assert.equal(pausedGate.sealed, true); assert.equal(pausedGate.stop?.operationId, 'pause-2');
  assert.equal(paused.run().cursor.settled, true);
  assert.ok(commands(paused).some(c => c === 'sleep 15 => settled'), 'the admitted command finished');
  assert.ok(!commands(paused).some(c => c.startsWith('echo SECOND-RAN')), 'nothing started after the pause');
  summary.pause = { stopBy: pausedGate.stop.by, commands: commands(paused), settled: true, exit: paused.run().exitCode };
  log('   stop by', pausedGate.stop.by, 'commands', summary.pause.commands);

  log('5. hand-back: a visible terminal on this conversation holds Resume');
  const other = 'kiln-proof-' + randomUUID().slice(0, 8);
  spawnSync('tmux', ['-L', other, 'new-session', '-d', '-x', '120', '-y', '40', wrapper, ...cursorModelArguments(spec), '--resume', session.cursor.chatId], { cwd: workspace, env: process.env });
  try {
    await until('the competing terminal', async () => { try { await requireNoCursorTerminal(session.cursor.chatId, workspace); return false; } catch (error) { summary.terminalInUse = error.message; return true; } }, 30_000);
    // What the process list shows for that terminal: the CLI with the conversation, and its helpers.
    summary.processLines = execFileSync('/bin/ps', ['-ww', '-axo', 'command='], { encoding: 'utf8' }).split('\n').filter(line => line.includes(session.cursor.chatId) || /agent host-server|\.grok\/runtime/.test(line)).map(line => line.replaceAll(homedir(), '~').slice(0, 200));
  } finally { spawnSync('tmux', ['-L', other, 'kill-server']); }
  assert.match(summary.terminalInUse, /^Exit Grok Build, then press Resume\./);
  await until('the competing terminal to exit', async () => { try { await requireNoCursorTerminal(session.cursor.chatId, workspace); return true; } catch { return false; } }, 30_000);

  log('6. hand-back: Resume on the saved model with a note');
  const back = await attempt('person_resume', 'The person paused you and has handed the conversation back. Do not run anything. Reply with only the word I asked you to remember in my first message.');
  assert.equal(back.run().exitCode, 0); assert.match(back.run().result.text, /JUNIPER/);
  summary.handBack = { reply: back.run().result.text, confirmedModel: back.run().cursor.confirmedModel ?? 'not reported by the CLI on resume', requested: spec, sameChat: true };
  // The person's own model preference is left as it was: Kiln gives the model on each launch only.
  summary.configUnchanged = readFileSync(join(homedir(), '.grok/config.toml'), 'utf8') === configBefore;
  assert.equal(summary.configUnchanged, true);
  summary.attempts = session.runs.length;
  console.log('\n' + JSON.stringify(summary, null, 2));
} finally {
  if (!process.env.KILN_KEEP_PROOF) rmSync(root, { recursive: true, force: true }); else console.log('kept', root);
}
