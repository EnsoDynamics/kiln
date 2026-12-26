// Deterministic failure injection over the verified 0.162.1 work protocol; not inference proof.
import { randomUUID } from 'node:crypto';
import { spawnSync, spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const file = process.env.KILN_CODEX_WORK_FIXTURE;
const read = () => JSON.parse(readFileSync(file, 'utf8'));
const log = value => appendFileSync(file + '.calls', JSON.stringify(value) + '\n');
const send = value => process.stdout.write(JSON.stringify(value) + '\n');
if (process.argv.includes('--version')) { console.log('codex-cli ' + (read().version ?? '0.162.1')); process.exit(0); }
if (process.argv.includes('sandbox')) { console.log('MXC_OK'); process.exit(0); }
let threadId = 'work-parent';
let turnId;
let accountReads = 0;
const workServer = process.argv.some(arg => arg.startsWith('shell_environment_policy.set.KILN_CODEX_PROCESS_OWNER='));
let tool;
let backgroundCleaned = false;
const threadPath = () => join(read().home, 'sessions', `${threadId}.jsonl`);
const raw = (type, payload) => appendFileSync(threadPath(), JSON.stringify({ type, timestamp: new Date().toISOString(), payload }) + '\n');
const historyFile = () => file + (read().dynamicRecord ? '.' + threadId : '') + '.history';
const history = () => existsSync(historyFile()) ? JSON.parse(readFileSync(historyFile(), 'utf8')) : [];
const complete = (status, error) => {
  const turns = history(); const turn = turns.find(turn => turn.id === turnId); if (!turn) return;
  turn.status = status; if (error) turn.error = error; writeFileSync(historyFile(), JSON.stringify(turns)); raw('event_msg', { type: 'task_complete', turn_id: turnId });
  send({ method: 'turn/completed', params: { threadId, turn } });
};
const saved = () => {
  const fixture = read();
  // `recordsUnder`: a session whose id the test can't know, such as a plan read; the one record under that folder.
  if (fixture.recordsUnder) for (const id of readdirSync(fixture.recordsUnder)) { const path = join(fixture.recordsUnder, id, 'session.json'); if (existsSync(path)) return JSON.parse(readFileSync(path, 'utf8')); }
  if (!fixture.dynamicRecord) return JSON.parse(readFileSync(fixture.recordPath, 'utf8'));
  const prd = JSON.parse(readFileSync(join(fixture.stateDirectory, 'prd.json'), 'utf8'));
  for (const [key, facts] of Object.entries(prd.phases).reverse()) {
    for (const id of [...facts.sessionIds].reverse()) {
      const record = JSON.parse(readFileSync(join(fixture.stateDirectory, key, id, 'session.json'), 'utf8'));
      if (!record.runs.at(-1)?.endedAt) return record;
    }
  }
  throw new Error('No active durable record');
};
/**
 * A scripted turn, step by step:
 *   { touch: path }, { waitForFile: path }: a hold the test can see and release.
 *   { childThread: id }: a subagent thread the parent spawns (thread/started).
 *   { spawnInHistory: id }: a subagent the parent spawned that only the parent's saved history names.
 *   { text }: a commentary message on the parent thread.
 *   { command, thread?, startedAtMs?, historyOnly? }: a command item, on a child thread when `thread`
 *   is set, saved to that thread's history; with `historyOnly`, never sent live, as when the
 *   connection missed it and only Codex's saved history has it.
 */
async function runScript(steps, parent, turn) {
  const historyOf = thread => file + (read().dynamicRecord ? '.' + thread : '') + '.history';
  for (const step of steps) {
    if (step.touch) writeFileSync(step.touch, '');
    else if (step.waitForFile) { while (!existsSync(step.waitForFile)) await new Promise(resolve => setTimeout(resolve, 25)); }
    else if (step.childThread) send({ method: 'thread/started', params: { thread: { id: step.childThread, parentThreadId: parent } } });
    else if (step.spawnInHistory) {
      const turns = JSON.parse(readFileSync(historyOf(parent), 'utf8'));
      turns.find(one => one.id === turn).items.push({ type: 'collabAgentToolCall', id: 'spawn-' + step.spawnInHistory, receiverThreadIds: [step.spawnInHistory] });
      writeFileSync(historyOf(parent), JSON.stringify(turns));
    }
    else if (step.text) send({ method: 'item/completed', params: { threadId: parent, turnId: turn, item: { id: 'note-' + randomUUID(), type: 'agentMessage', phase: 'commentary', text: step.text } } });
    else if (step.command) {
      const thread = step.thread ?? parent; const itemTurn = step.thread ? 'turn-' + step.thread : turn;
      const item = { type: 'commandExecution', id: 'scripted-' + randomUUID(), command: step.command, cwd: process.cwd(), status: 'completed', aggregatedOutput: '', exitCode: 0, ...(step.startedAtMs ? { startedAtMs: step.startedAtMs } : {}) };
      const turns = existsSync(historyOf(thread)) ? JSON.parse(readFileSync(historyOf(thread), 'utf8')) : [];
      let saved = turns.find(one => one.id === itemTurn);
      if (!saved) { saved = { id: itemTurn, status: 'completed', items: [], itemsView: 'full' }; turns.push(saved); }
      saved.items.push(item); writeFileSync(historyOf(thread), JSON.stringify(turns));
      if (!step.historyOnly) {
        send({ method: 'item/started', params: { threadId: thread, turnId: itemTurn, item: { ...item, status: 'inProgress', aggregatedOutput: null, exitCode: null } } });
        send({ method: 'item/completed', params: { threadId: thread, turnId: itemTurn, item } });
      }
    }
  }
}
createInterface({ input: process.stdin }).on('line', async line => {
  const message = JSON.parse(line); log(message);
  if (!message.method) return;
  if (message.method === 'account/rateLimits/read' && read().usageDelayMs) await new Promise(resolve => setTimeout(resolve, read().usageDelayMs));
  if (message.method === 'thread/read' && read().historyReadWait) {
    const gate = read().historyReadWait;
    let claimed = false; try { writeFileSync(gate + '.claimed', '', { flag: 'wx' }); claimed = true; } catch (error) { if (error.code !== 'EEXIST') throw error; }
    if (claimed) while (!existsSync(gate)) await new Promise(resolve => setTimeout(resolve, 25));
  }
  const fixture = read(); const params = message.params ?? {};
  // `endsAt`: the server ends instead of answering this method: the one Kiln checks Codex with (`check`), or the one that does the work (`work`).
  if (fixture.endsAt?.[workServer ? 'work' : 'check'] === message.method) process.exit(1);
  let result;
  const model = { model: 'gpt-6.1-sol', displayName: 'GPT-6.1-Sol', description: 'Verified contract fixture', supportedReasoningEfforts: [{ reasoningEffort: 'high' }, { reasoningEffort: 'low' }], defaultReasoningEffort: 'low' };
  switch (message.method) {
    case 'initialize': result = { codexHome: fixture.home, platformOs: process.platform === 'win32' ? 'windows' : 'macos', platformFamily: process.platform === 'win32' ? 'windows' : 'unix', userAgent: 'codex-cli/0.162.1' }; break;
    case 'model/list': result = { data: [model], nextCursor: null }; break;
    case 'account/read':
      if (++accountReads === 1 && fixture.stallFirstWorkAccountRead && workServer) return;
      if (fixture.accountReadError) { send({ id: message.id, error: { code: -32603, message: 'Fixture account read unavailable' } }); return; }
      result = { account: fixture.signedOut ? null : { type: fixture.apiKey || (fixture.workApiKey && workServer) ? 'apiKey' : 'chatgpt', email: fixture.email ?? 'proof@example.invalid', planType: fixture.planType ?? 'pro' }, workspaceRouting: { chatgptAccountId: fixture.accountId ?? 'proof-account' } }; break;
    case 'account/rateLimits/read':
      if (fixture.usageError) { send({ id: message.id, error: { code: -32603, message: 'Fixture usage unavailable' } }); return; }
      result = fixture.usage ?? { accountId: fixture.accountId ?? 'proof-account', ordinaryUsageAllowed: fixture.ordinaryUsageAllowed ?? null, rateLimits: {}, rateLimitsByLimitId: {} }; break;
    case 'configRequirements/read': result = { requirements: fixture.requirements ?? null }; break;
    case 'config/read': if (fixture.configError) break; result = { config: { model_provider: fixture.provider ?? null, forced_login_method: fixture.forcedLogin ?? null, hooks: null } }; break;
    case 'skills/list': {
      const additional = fixture.additionalSkills ?? [];
      const audits = ['delivery-audit', 'test-audit'].filter(name => !additional.includes(name) && !fixture.missingSkills?.includes(name));
      const names = ['implement-from-requirements','deliverable-review','test-hardening','refactor-pass','implementation-lifecycle','engineering-principles','pre-commit-validation','continuation-prompt','phase-split', ...audits, ...additional];
      // `skillDir`: each skill at its own `<skillDir>/<name>/SKILL.md`, so a read names which skill it opens.
      const skillPath = name => fixture.skillDir ? join(fixture.skillDir, name, 'SKILL.md') : fixture.skill;
      result = { data: params.cwds.map(cwd => ({ cwd, skills: names.map(name => ({ name: 'enso-method:' + name, path: skillPath(name), enabled: true })) })) };
      break;
    }
    case 'windowsSandbox/readiness': result = { status: fixture.windowsReadiness ?? 'ready' }; break;
    case 'thread/start': case 'thread/resume': {
      if (fixture.threadError) { send({ id: message.id, error: { code: -32603, message: fixture.threadError } }); return; }
      if (fixture.missingThread && message.method === 'thread/resume') break;
      // The launch-settings probe (waivers "Check Runs"): an ephemeral thread, never saved, with no launch intent.
      if (message.method === 'thread/start' && params.ephemeral === true) {
        const sandbox = { type: 'workspaceWrite', writableRoots: params.config.sandbox_workspace_write.writable_roots.filter(root => root !== params.cwd), networkAccess: true };
        result = { model: fixture.mismatch ? 'different-model' : params.model, reasoningEffort: params.config.model_reasoning_effort, modelProvider: 'openai', cwd: params.cwd, approvalPolicy: 'on-request', approvalsReviewer: fixture.badReviewer ? 'user' : 'auto_review', sandbox, instructionSources: [fixture.skill], thread: { id: randomUUID(), ephemeral: true, path: null } };
        break;
      }
      if (message.method === 'thread/start' && !saved().runs.at(-1)?.codex?.intentAt) throw new Error('No durable launch intent');
      threadId = params.threadId ?? (fixture.dynamicRecord ? randomUUID() : threadId);
      mkdirSync(join(fixture.home, 'sessions'), { recursive: true });
      if (!existsSync(threadPath())) { raw('session_meta', { id: threadId }); raw('world_state', { full: true, state: { environments: { environments: { local: { shell: 'sh' } } } } }); }
      // Recorded codex-cli 0.162.1 contract: cwd is implicit, so it is omitted.
      const sandbox = { type: 'workspaceWrite', writableRoots: params.config.sandbox_workspace_write.writable_roots.filter(root => root !== params.cwd), networkAccess: true };
      result = { model: fixture.mismatch ? 'different-model' : params.model, reasoningEffort: params.config.model_reasoning_effort, modelProvider: 'openai', cwd: params.cwd, approvalPolicy: 'on-request', approvalsReviewer: fixture.badReviewer ? 'user' : 'auto_review', sandbox, instructionSources: [fixture.skill], thread: { id: threadId, sessionId: 'tree-parent', ephemeral: false, path: threadPath() } };
      if (fixture.unreadableRoot) result.sandbox.writableRoots = [join(fixture.home, "missing")];
      if (fixture.badRoots) result.sandbox.writableRoots = [fixture.home];
      if (fixture.omitRoots) result.sandbox.writableRoots = [];
      break;
    }
    case 'thread/turns/list':
      // Codex 0.179.0's answer for a conversation in its index whose file has gone, which thread/read still finds.
      if (fixture.lostThreadFile) { send({ id: message.id, error: { code: -32600, message: `invalid paginated history lineage for ${params.threadId}: missing source rollout` } }); return; }
      if (fixture.pendingChild && params.threadId === 'required-reviewer') {
        writeFileSync(fixture.pendingChild + '.observed', 'child inventory read');
        result = { data: [{ id: 'review-turn', status: existsSync(fixture.pendingChild) ? 'completed' : 'inProgress', items: [] }], nextCursor: null };
        break;
      }
      threadId = params.threadId; if (history().length) result = { data: history(), nextCursor: null }; break;
    case 'thread/list': result = { data: fixture.pendingChild && !params.archived ? [{ id: 'required-reviewer' }] : [], nextCursor: null }; break;
    case 'thread/loaded/list': result = { data: fixture.loadedThreads ?? [threadId], nextCursor: fixture.loadedCursor ?? null }; break;
    case 'thread/backgroundTerminals/list':
      if (fixture.backgroundListHang) return;
      if (fixture.backgroundListError) { send({ id: message.id, error: { code: -32603, message: 'Fixture background inventory failure' } }); return; }
      result = { data: fixture.backgroundTerminals && (!backgroundCleaned || fixture.backgroundSurvivesClean) ? [{ processId: 'terminal-1', osPid: tool?.pid ?? null }] : [], nextCursor: null }; break;
    case 'thread/backgroundTerminals/clean':
      if (fixture.backgroundCleanError) { send({ id: message.id, error: { code: -32603, message: 'Fixture background cleanup failure' } }); return; }
      backgroundCleaned = true;
      if (tool && !fixture.backgroundSurvivesClean) { try { tool.kill(); } catch { /* Already gone. */ } }
      result = {}; break;
    case 'thread/read': threadId = params.threadId; if (fixture.missingThread || !existsSync(threadPath())) { send({ id: message.id, error: { code: -32600, message: 'thread not found' } }); return; } result = { thread: { id: threadId, path: threadPath(), status: { type: 'idle' } } }; break;
    case 'turn/start': {
      const record = saved();
      if (record.conversation?.threadId !== threadId || !record.runs.at(-1).codex.dispatch) throw new Error('Identity and dispatch intent must be saved before work');
      const attempt = record.runs.at(-1);
      if (attempt.cause === 'limit_resume') {
        const consumed = record.codex?.usageRecovery?.consumed;
        if (!consumed?.fingerprint || consumed.fingerprint !== attempt.codex.automaticUsageEvidence?.fingerprint || consumed.accountId !== attempt.codex.account.accountId) throw new Error('Automatic usage permission must be durably consumed before dispatch');
      }
      // `turnStartError`: Codex answers the prompt with this error, having begun no turn.
      if (fixture.turnStartError && !fixture.turnBeforeStartError) { send({ id: message.id, error: fixture.turnStartError }); return; }
      turnId = `turn-${history().length + 1}`;
      const turn = { id: turnId, status: 'inProgress', items: [], itemsView: 'full' };
      writeFileSync(historyFile(), JSON.stringify([...history(), turn]));
      raw('event_msg', { type: 'task_started', turn_id: turnId });
      raw('turn_context', { turn_id: turnId, model: fixture.observedMismatch ? 'observed-other' : params.model, effort: params.effort, cwd: process.cwd() });
      send({ method: 'turn/started', params: { threadId, turn } });
      // `turnBeforeStartError`: the turn above did begin, though the prompt is then answered with `turnStartError`.
      if (fixture.turnStartError) { send({ id: message.id, error: fixture.turnStartError }); return; }
      if (fixture.dropDispatch) { process.exit(1); }
      result = { turn: { ...turn } };
      const finish = () => {
        if (fixture.preparationRelease && turnId === 'turn-1' && !existsSync(fixture.preparationRelease)) {
          setTimeout(finish, 25);
          return;
        }
        const error = fixture.usageRefusal ? { message: 'Allowance exhausted; prose reset is not structured evidence.', codexErrorInfo: 'usageLimitExceeded', additionalDetails: 'Try again tomorrow.' } : fixture.terminalError;
        if (error || fixture.retryError) send({ method: 'error', params: { threadId, turnId, error: error ?? fixture.retryError, willRetry: !error } });
        const commands = fixture.preparationRelease && turnId === 'turn-1'
          ? ['git diff --quiet HEAD && git rev-parse HEAD && ./validate', 'touch "$KILN_TEST_REPAIR"', 'git diff --quiet HEAD && git rev-parse HEAD && ./validate'] : fixture.command ? [fixture.command] : [];
        for (const [index, command] of commands.entries()) {
          const callId = 'command-' + turnId + (index ? '-' + index : '');
          raw('response_item', { type: 'function_call', name: 'exec_command', call_id: callId, arguments: JSON.stringify({ cmd: command, workdir: process.cwd() }) });
          const startedAtMs = Date.now();
          const item = { type: 'commandExecution', id: callId, command, cwd: process.cwd(), status: 'inProgress', aggregatedOutput: null, exitCode: null };
          send({ method: 'item/started', params: { threadId, turnId, item } });
          // Fixture programs and retained command evidence use POSIX shell syntax on every host.
          const result = spawnSync('sh', ['-c', command], { cwd: process.cwd(), env: process.env, encoding: 'utf8' });
          Object.assign(item, { status: result.status === 0 ? 'completed' : 'failed', aggregatedOutput: result.stdout + result.stderr, exitCode: result.status });
          const turns = history(); turns.find(turn => turn.id === turnId).items.push(item); writeFileSync(historyFile(), JSON.stringify(turns));
          raw('response_item', { type: 'function_call_output', call_id: callId, output: result.stdout + result.stderr });
          raw('event_msg', { type: 'item_completed', started_at_ms: startedAtMs, thread_id: threadId, turn_id: turnId, item: { type: 'CommandExecution', id: callId, command: ['/bin/sh', '-c', command], cwd: process.cwd(), status: item.status } });
          send({ method: 'item/completed', params: { threadId, turnId, item } });
        }
        if ((!error || fixture.modelBeforeRefusal) && !(fixture.toolOnlyFirst && history().length === 1)) {
          if (fixture.deltas) send({ method: 'item/agentMessage/delta', params: { threadId, turnId, itemId: 'final-' + turnId, delta: 'Fixture streaming' } });
          const item = { id: 'final-' + turnId, type: 'agentMessage', phase: 'final_answer', text: fixture.finalText ?? 'Fixture final ' + turnId, ...(fixture.asyncQuestions ? { questions: [{ question: 'Need a person' }] } : {}) };
          send({ method: 'item/completed', params: { threadId, turnId, item, completedAtMs: Date.now() } });
        }
        complete(error || fixture.terminalFailure ? 'failed' : 'completed', error);
      };
      // On the first turn the model issues a reasoning item first, so the activity has started (Kiln Phase Model Tiers, "When an Activity Starts").
      if (fixture.itemFirst && history().length === 1) {
        const item = { type: 'reasoning', id: 'reasoning-' + turnId, summary: [], content: [], startedAtMs: Date.now() };
        send({ method: 'item/started', params: { threadId, turnId, item } });
        const turns = history(); turns.find(turn => turn.id === turnId)?.items.push(item); writeFileSync(historyFile(), JSON.stringify(turns));
      }
      if (fixture.request) send({ id: 'human-request', method: fixture.request, params: { threadId, turnId, itemId: 'approval', questions: [{ question: 'Need a person' }] } });
      if (fixture.toolProcess) {
        const program = fixture.doubleFork
          ? `const {spawn}=require('node:child_process'); const {writeFileSync}=require('node:fs'); const child=spawn(process.execPath,['-e','setInterval(()=>{},1000)'],{detached:process.platform!=='win32',stdio:${fixture.inheritPipes ? "['ignore','inherit','inherit']" : "'ignore'"}}); writeFileSync(${JSON.stringify(file + '.tool')},String(child.pid)); child.unref();`
          : 'setInterval(()=>{},1000)';
        tool = spawn(process.execPath, ['-e', program], { detached: process.platform !== 'win32', stdio: fixture.inheritPipes ? ['ignore', 'inherit', 'inherit'] : 'ignore' });
        if (!fixture.doubleFork) writeFileSync(file + '.tool', String(tool.pid));
        tool.unref();
      }
      // `script` runs once, on the first turn that starts, before the turn's final message.
      if (fixture.script && !existsSync(file + '.script-ran')) {
        writeFileSync(file + '.script-ran', '');
        const parent = threadId; const turn = turnId;
        setTimeout(() => void runScript(fixture.script, parent, turn).then(() => { threadId = parent; turnId = turn; finish(); }), 50);
      } else if (fixture.earlyTerminal) finish();
      else if (!fixture.hang) setTimeout(finish, fixture.delayMs ?? 50);
      break;
    }
    case 'turn/interrupt': complete('interrupted'); result = {}; break;
    default: if (message.id === undefined) return;
  }
  if (message.id !== undefined) send(result === undefined ? { id: message.id, error: { code: -32601, message: 'Fixture refusal ' + message.method } } : { id: message.id, result });
});
process.stdin.on('end', () => process.exit(0));
