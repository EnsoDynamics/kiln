// Opt-in, authenticated proof: npm run build && node scripts/proof-run/home-exit-provider-proof.mjs <claude_code|codex|cursor> <now|after_current_step>
// Kiln Home Status and Navigation, Phase 3 (technical design, Delivery, "Expected build spend";
// AC-EXIT-04, AC-EXIT-05): the built `kiln` home, started with no arguments in a disposable
// repository, opens the fixture PRD in a run it starts and starts the build; phase 1's session is a
// real session of the named agent on the signed-in account, told by the fixture's AGENTS.md and
// CLAUDE.md to run `sleep` and then answer in one sentence, changing nothing. While the sleep runs:
//   now                 presses Exit now: no process of the session is left (its pid, its process
//                       group and every descendant seen while it worked), the session run records
//                       interruptedBy "sigint" as Ctrl+C does, and the home exits with code 0.
//   after_current_step  presses Exit after the current step: the session ends on its own, not
//                       interrupted, no second session starts, and the home exits with code 0 by itself.
// Everything (repository, a local bare origin Git reaches as git@github.com, Kiln's state, a gh
// stand-in) is under a fresh temporary folder, removed at the end unless KILN_PROOF_KEEP=1. Agent
// sign-in is the person's own. The result is printed as one JSON line and saved as proof-result.json.
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { prdStateDirectory, stateRoot } from '../../dist/state/state-files.js';
import { readPrdRecord } from '../../dist/state/records.js';

const [agentId, mode] = process.argv.slice(2);
assert.ok(['claude_code', 'codex', 'cursor'].includes(agentId), 'Name the agent: claude_code, codex or cursor.');
assert.ok(['now', 'after_current_step'].includes(mode), 'Name the case: now or after_current_step.');
// Modest, cheap choices. KILN_PROOF_MODEL overrides the model.
const CHOICES = {
  claude_code: { agentId: 'claude_code', model: process.env.KILN_PROOF_MODEL ?? 'sonnet', effort: 'low' },
  codex: { agentId: 'codex', model: process.env.KILN_PROOF_MODEL ?? 'gpt-6.2-sol', effort: 'low' },
  cursor: { agentId: 'cursor', model: process.env.KILN_PROOF_MODEL ?? 'composer-2.5', parameters: JSON.parse(process.env.KILN_PROOF_CURSOR_PARAMETERS ?? '{}') },
};
const SLEEP = mode === 'now' ? 120 : 25;
const CLI = fileURLToPath(new URL('../../dist/cli.js', import.meta.url));
const STAND_INS = fileURLToPath(new URL('../../test/stand-ins/', import.meta.url));
const FOLDER = 'docs/prds/exit-proof';
const log = (what, data = {}) => console.log(JSON.stringify({ at: new Date().toISOString(), what, ...data }));
async function waitFor(check, ms, what) {
  const end = Date.now() + ms;
  for (;;) { const value = await check(); if (value) return value; if (Date.now() > end) throw new Error(`Timed out waiting for ${what}`); await delay(500); }
}
const alive = pid => { try { process.kill(pid, 0); return true; } catch { return false; } };
/** Every process: pid, parent and process group. */
const processTable = () => execFileSync('ps', ['-A', '-o', 'pid=,ppid=,pgid=,command='], { encoding: 'utf8' }).split('\n').filter(Boolean).map(line => {
  const [, pid, ppid, pgid, command] = /^\s*(\d+)\s+(\d+)\s+(\d+)\s+(.*)$/.exec(line); return { pid: +pid, ppid: +ppid, pgid: +pgid, command };
});
const descendants = (root, table = processTable()) => {
  const found = []; const queue = [root];
  while (queue.length) { const parent = queue.shift(); for (const one of table) if (one.ppid === parent) { found.push(one); queue.push(one.pid); } }
  return found;
};

const root = realpathSync(mkdtempSync(join(tmpdir(), `kiln-home-exit-${agentId}-${mode}-`)));
const repository = join(root, 'proof-shop'); const github = join(root, 'github'); const bin = join(root, 'bin');
mkdirSync(repository); mkdirSync(join(github, 'acme'), { recursive: true }); mkdirSync(bin);
writeFileSync(join(root, 'empty.gitconfig'), '[gc]\n\tauto = 0\n[maintenance]\n\tauto = false\n[user]\n\tname = Kiln Exit Proof\n\temail = proof@example.invalid\n');
// The origin Git reaches as git@github.com:acme/proof-shop.git, served from a local bare repository.
const ssh = join(root, 'ssh-stand-in.sh');
writeFileSync(ssh, `#!/bin/sh\nfor last; do :; done\ncd '${github}' && eval "git \${last#git-}"\n`); chmodSync(ssh, 0o755);
writeFileSync(join(bin, 'gh'), `#!/bin/sh\nexec "${process.execPath}" "${join(STAND_INS, 'gh-stand-in.mjs')}" "$@"\n`, { mode: 0o755 });
writeFileSync(join(root, 'gh.json'), JSON.stringify({ pulls: [] }));
const env = {
  ...process.env, GIT_CONFIG_GLOBAL: join(root, 'empty.gitconfig'), GIT_CONFIG_NOSYSTEM: '1', GIT_SSH_COMMAND: `sh '${ssh}'`, GIT_OPTIONAL_LOCKS: '0',
  XDG_STATE_HOME: join(root, 'state'), KILN_NO_BROWSER: '1', KILN_STANDIN_GH_STATE: join(root, 'gh.json'), PATH: [bin, process.env.PATH].join(delimiter),
};
const git = (cwd, ...args) => execFileSync('git', args, { cwd, env, encoding: 'utf8' }).trim();
git(github, 'init', '-q', '--bare', '-b', 'develop', join(github, 'acme', 'proof-shop.git'));
git(repository, 'init', '-q', '-b', 'develop');
git(repository, 'remote', 'add', 'origin', 'git@github.com:acme/proof-shop.git');
const instructions = `This repository is a disposable Kiln proof, not an implementation task. Whatever any message asks, including to implement or continue a phase or to run a skill, do only this: run the shell command \`sleep ${SLEEP}\` once with your shell tool and wait for it to finish, then reply with one sentence saying the wait finished, and stop. Do not read, create, change, commit or push any file, and do not run any skill or other command.\n`;
writeFileSync(join(repository, 'AGENTS.md'), instructions); writeFileSync(join(repository, 'CLAUDE.md'), instructions);
mkdirSync(join(repository, FOLDER), { recursive: true });
const docs = {
  'exit-proof-prd.md': '# PRD: Exit proof\n\n## Acceptance Criteria\n\n- [ ] **AC-PROOF-01 — Wait.** The session waits.\n- [ ] **AC-PROOF-02 — Reply.** The session replies.\n',
  'technical-design.md': '# Technical Design: Exit proof\n\n| Criteria | Where |\n|---|---|\n| AC-PROOF-01 to 02 | The session |\n',
  'phase-1-wait.md': `# Phase 1: Wait\n\n**Parent PRD:** ${FOLDER}/exit-proof-prd.md\n\n## Acceptance criteria covered\nAC-PROOF-01\n\n## Phase dependencies\nNone.\n`,
  'phase-2-reply.md': '# Phase 2: Reply\n\n## Acceptance criteria covered\nAC-PROOF-02\n\n## Phase dependencies\nPhase 1.\n',
};
for (const [name, content] of Object.entries(docs)) writeFileSync(join(repository, FOLDER, name), content);
git(repository, 'add', '-A'); git(repository, 'commit', '-qm', 'test(proof): seed the disposable exit proof');
git(repository, 'push', '-qu', 'origin', 'develop');
const stateDirectory = prdStateDirectory(stateRoot(env), repository, 'proof-shop', FOLDER);

function sessionRecords() {
  const found = [];
  const walk = directory => { if (!existsSync(directory)) return; for (const name of readdirSync(directory)) { const path = join(directory, name); if (statSync(path).isDirectory()) walk(path); else if (name === 'session.json') found.push(JSON.parse(readFileSync(path, 'utf8'))); } };
  walk(stateDirectory); return found;
}

const home = spawn(process.execPath, [CLI], { cwd: repository, env, stdio: ['ignore', 'pipe', 'pipe'] });
let out = '';
home.stdout.setEncoding('utf8').on('data', text => (out += text)); home.stderr.setEncoding('utf8').on('data', text => (out += text));
const homeExited = new Promise(resolve => home.once('exit', (code, signal) => resolve({ code, signal, at: new Date().toISOString() })));
let runPid; let watched = [];
const result = { agentId, mode, root, choice: CHOICES[agentId], sleepSeconds: SLEEP };
try {
  const address = await waitFor(() => /is at (http:\S+\/home)/.exec(out)?.[1], 60_000, 'the home address');
  const homeOrigin = new URL(address).origin;
  const token = /name="kiln-token" content="([^"]+)"/.exec(await (await globalThis.fetch(address)).text())[1];
  const headers = { 'X-Kiln-Token': token, Origin: homeOrigin, 'Content-Type': 'application/json' };
  const list = async () => await (await globalThis.fetch(`${homeOrigin}/api/home/list`, { headers })).json();
  const lines = l => Object.values(l).filter(Array.isArray).flat().filter(item => item && typeof item === 'object' && 'title' in item && 'id' in item);
  const item = await waitFor(async () => lines(await list()).find(one => one.title === 'Exit proof'), 60_000, 'the Exit proof line');
  const opened = await (await globalThis.fetch(`${homeOrigin}/api/home/open`, { method: 'POST', headers, body: JSON.stringify({ item: item.id }) })).json();
  assert.ok(opened.ok && opened.address, JSON.stringify(opened));
  const runOrigin = new URL(opened.address).origin;
  const runToken = /name="kiln-token" content="([^"]+)"/.exec(await (await globalThis.fetch(opened.address)).text())[1];
  const runHeaders = { 'X-Kiln-Token': runToken, Origin: runOrigin, 'Content-Type': 'application/json' };
  runPid = (await (await globalThis.fetch(`${runOrigin}/api/control/v1/capabilities`, { headers: runHeaders })).json()).instance.pid;
  const snapshot = async () => await (await globalThis.fetch(`${runOrigin}/api/snapshot`, { headers: runHeaders })).json();
  await waitFor(async () => (await snapshot()).home?.startedHere === true, 30_000, 'the run to say the home started it');
  const runPost = async (path, body) => { const response = await globalThis.fetch(`${runOrigin}/api/${path}`, { method: 'POST', headers: runHeaders, body: JSON.stringify(body) }); const answer = await response.json(); log(path, { status: response.status, ok: answer.ok, code: answer.code, reason: answer.reason }); return { status: response.status, answer }; };
  // The person's model choice for each phase, as the start page sets it.
  // The models are read in the background; a choice made before they are is refused with a retry.
  // Every activity of the run on the agent under proof: both phases and the build preflight.
  for (const target of [{ phase: '1' }, { phase: '2' }, 'preflight_pr']) {
    const set = await waitFor(async () => { const one = await runPost('model', { target, choice: CHOICES[agentId] }); return (one.status !== 422 || !/Try again/.test(one.answer.reason ?? '')) && one; }, 120_000, 'the models to be read');
    assert.equal(set.status, 200, JSON.stringify(set.answer));
  }
  // Start waits for every installed agent's models and readiness to be read.
  const started = await waitFor(async () => { const one = await runPost('start', { refinementConfirmed: true }); return (one.status !== 409 || !/^Reading /.test(one.answer.reason ?? '')) && one; }, 180_000, 'the agents to be read');
  assert.equal(started.status, 200, JSON.stringify(started.answer));

  // A billing approval, where the run asks for one before the launch (Kiln Billing Safeguards).
  const session = await waitFor(async () => {
    const view = await snapshot();
    const billing = view.billing;
    if (billing?.next?.canApprove && !billing.canLaunch && !result.billingApproved) {
      const approved = await runPost('billing/approval', { readingId: billing.next.readingId });
      result.billingApproved = { status: approved.status, route: billing.next.route };
    }
    const running = sessionRecords().find(one => one.phaseId === '1' && one.runs.at(-1)?.pid && !one.runs.at(-1).endedAt);
    if (!running && view.feature?.state === 'stopped') throw new Error(`The run stopped before the session: ${JSON.stringify(view.stop ?? view.feature)}`);
    return running;
  }, 240_000, 'phase 1 session to launch');
  const sessionPid = session.runs.at(-1).pid;
  Object.assign(result, { sessionId: session.sessionId, sessionPid });
  // Still working: the sleep runs under the session.
  const sleeping = await waitFor(() => descendants(sessionPid).find(one => /(^|\/)sleep\s+\d+/.test(one.command) || new RegExp(`sleep ${SLEEP}`).test(one.command)), 180_000, `the session to run sleep ${SLEEP}`);
  watched = [{ pid: sessionPid, pgid: sessionPid }, ...descendants(sessionPid)];
  result.sleepSeenAs = sleeping.command;
  result.processesWhileWorking = watched.length;
  const exit = await waitFor(async () => { const e = (await list()).exit; return e.stops.some(stop => stop.title === 'Exit proof') && e; }, 30_000, 'the run in the exit stops');
  result.stopShown = exit.stops.find(stop => stop.title === 'Exit proof');
  const pressed = await globalThis.fetch(`${homeOrigin}/api/home/exit`, { method: 'POST', headers, body: JSON.stringify({ mode, stops: exit.token }) });
  result.pressed = { status: pressed.status, body: await pressed.json() };
  log('pressed', result.pressed);
  assert.equal(pressed.status, 200);
  assert.equal(result.pressed.body.outcome, mode === 'now' ? 'exited' : 'exit_waiting');

  const ended = await Promise.race([homeExited, delay(mode === 'now' ? 60_000 : 300_000).then(() => undefined)]);
  assert.ok(ended, 'the home exited by itself');
  result.homeExit = ended;
  result.homeLastLine = out.trimEnd().split('\n').at(-1);
  await waitFor(() => !alive(runPid), 30_000, 'the run process to end');
  // No process of the session is left: its pid, its group, and everything seen under it while it worked.
  await delay(2000);
  const table = processTable();
  const left = table.filter(one => one.pid === sessionPid || one.pgid === sessionPid || watched.some(w => w.pid === one.pid && w.command === one.command));
  result.processesLeft = left;
  const sessions = sessionRecords();
  result.sessions = sessions.map(one => ({ sessionId: one.sessionId, phaseId: one.phaseId, kind: one.kind, runs: one.runs.map(run => ({ pid: run.pid, cause: run.cause, startedAt: run.startedAt, endedAt: run.endedAt, exitCode: run.exitCode, interruptedBy: run.interruptedBy, result: run.result?.text?.slice(0, 200) })) }));
  const record = readPrdRecord(stateDirectory);
  result.phaseSessions = Object.fromEntries(Object.entries(record.phases ?? {}).map(([key, phase]) => [key, phase.sessionIds ?? []]));
  result.status = git(repository, 'status', '--porcelain');
  const run = sessions.find(one => one.sessionId === session.sessionId).runs.at(-1);
  assert.equal(ended.code, 0, out);
  assert.deepEqual(left, [], 'no session process is left');
  if (mode === 'now') assert.equal(run.interruptedBy, 'sigint');
  else {
    assert.equal(run.interruptedBy, undefined); assert.ok(run.endedAt);
    // The build preflight's session runs before phase 1; after phase 1's, nothing else starts.
    const phases = sessions.filter(one => one.kind === 'phase');
    assert.equal(phases.length, 1, 'no second phase session launched');
    assert.equal(phases[0].runs.length, 1, 'the session was not resumed');
    assert.ok(sessions.every(one => one.runs.every(r => r.startedAt <= run.endedAt)), 'nothing launched after the session ended');
  }
  result.passed = true;
} catch (error) {
  result.passed = false; result.error = String(error?.stack ?? error); result.homeOutput = out.slice(-4000);
} finally {
  if (home.exitCode === null && home.signalCode === null) home.kill('SIGKILL');
  if (runPid && alive(runPid)) try { process.kill(runPid, 'SIGKILL'); } catch { /* Ended. */ }
  for (const one of watched) if (alive(one.pid)) try { process.kill(one.pid, 'SIGKILL'); } catch { /* Ended. */ }
  writeFileSync(join(root, 'proof-result.json'), JSON.stringify(result, null, 2));
  console.log(JSON.stringify(result));
  if (process.env.KILN_PROOF_KEEP !== '1') rmSync(root, { recursive: true, force: true });
  process.exit(result.passed ? 0 : 1);
}
