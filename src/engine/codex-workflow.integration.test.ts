import { recoveryRequest } from "../test-support/phase-recovery-request.js";
import { terminalOffer } from "../test-support/terminal-offers.js";
// Real engine, private process pipes, saved provider-shaped history, Git and browser.
// The deterministic peer covers failures beside the separate real Codex workflow proof.
import { appendFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { delimiter, dirname, join } from "node:path";
import { createHash } from "node:crypto";
import { afterEach, expect, it, vi } from "vitest";
import { git } from "../test-support/git-repositories.js";
import { createHarness, waitFor, type Harness } from "../test-support/engine-harness.js";
import { codexWorkFixture } from "../test-support/codex-work-fixture.js";
import { prdTreeAtHead } from "./worktree-setup.js";
import { Engine } from "./engine.js";
import { buildSnapshot } from "./snapshot.js";
import { codexResumeCommand } from "./terminal-commands.js";
import { cacheSnapshot, handoffProjection, inspectionSnapshot } from "../control/projection.js";
import { readWork } from "../control/private-state.js";
import { stateRoot } from "../state/state-files.js";
import { readPrdRecord, readSessionRecord, writePrdRecord, writeSessionRecord } from "../state/records.js";
import { startLocalServer, type LocalServer } from "../server/local-server.js";
import { launchChrome, type HeadlessChrome } from "../test-support/headless-chrome.js";
import type { EngineOptions } from "./engine.js";
import { sessionFiles } from "../session/claude-session.js";
import { appendJsonLine } from "../state/state-files.js";
import { CodexOutputReader } from "../session/codex-output.js";
import { instruct } from "../test-support/launch-failures.js";
import { LAUNCH_CONTROLS } from "../session/launch-end.js";
import { processListStandIn } from "../test-support/process-list-stand-in.js";
import { CODEX_CHOICE, runPrdOn } from "../test-support/model-choices.js";
import { prdDirectoryFiles } from "../test-support/fixture-documents.js";

let h: Harness;
let f: ReturnType<typeof codexWorkFixture>;
let server: LocalServer | undefined;
let chrome: HeadlessChrome | undefined;
afterEach(async () => { vi.unstubAllEnvs(); await chrome?.close(); chrome = undefined; await server?.close(); server = undefined; await h?.cleanup(); await f?.sandbox.cleanup(); });

async function setup(value: Record<string, unknown> = {}, engineOptions: Partial<EngineOptions> = {}, files?: Record<string, string>) {
  h = await createHarness({ sessions: [], claude: join("missing", "claude"), ...(files ? { files } : {}) });
  f = codexWorkFixture();
  Object.assign(h.tools, { codex: f.options.executable });
  f.configureEnvironment(h.env);
  f.set({ dynamicRecord: true, stateDirectory: h.stateDirectory, ...value });
  h.engine.close();
  const prdTree = await prdTreeAtHead({ git: h.tools.git, env: h.env }, h.repository, h.engine.paths.prdDirectoryFromRoot);
  h.engine = new Engine({ prdTree: prdTree!, paths: h.engine.paths, record: h.engine.record, tools: h.tools, env: h.env, stateDirectory: h.stateDirectory, originRetryMs: 0, sleepReader: { next: async () => [] }, ...engineOptions });
  await runPrdOn(h.engine);
  expect(h.engine.selectionError).toBeUndefined();
}
const set = (value: Record<string, unknown>) => f.set({ dynamicRecord: true, stateDirectory: h.stateDirectory, ...value });

it("shows a refused first launch at Needs you without scanning nonexistent history", async () => {
  await setup({ badReviewer: true });
  await h.engine.start({ refinementConfirmed: true }); await h.engine.settled();
  const session = h.engine.latestSession("1")!;
  expect(session.runs[0]?.codex?.dispatch).toBeUndefined();
  // Refused before any item the model issued: the activity hasn't started (Kiln Phase Model Tiers AC-PICK-04, AC-PICK-06).
  expect(session.firstResponseAt).toBeUndefined();
  expect(h.engine.record.phases["1"]!.startedSessionId).toBeUndefined();
  expect(buildSnapshot(h.engine)).toMatchObject({ feature: { state: "needs_you" }, needsYou: { kind: "selection", resumeOffered: false, checks: [{ facts: [expect.stringContaining("protected launch profile")] }] } });
  expect(f.calls().some(call => ["turn/start", "thread/read", "thread/turns/list"].includes(call.method ?? ""))).toBe(false);
  server = await startLocalServer({ engine: h.engine, port: 0, folderName: "customer-returns", featureName: "Customer returns", token: h.engine.record.token });
  chrome = await launchChrome();
  const page = await chrome.open(server.address);
  await page.waitFor(`document.body.textContent.includes('no work was dispatched')`);
  const text = await page.evaluate<string>(`document.body.textContent`);
  expect(text).toContain("Needs you");
  expect(text).not.toContain("NOW IMPLEMENTING");
  expect(page.problems).toEqual([]); await page.close();
  // Existing Check again retries a selection stop with a new tracked session.
  set({});
  expect(await h.engine.checkAgain()).toMatchObject({ ok: true }); await h.engine.settled();
  const retried = h.engine.latestSession("1")!;
  expect(retried.sessionId).not.toBe(session.sessionId);
  expect(h.engine.record.phases["1"]!.sessionIds).toEqual([session.sessionId, retried.sessionId]);
  expect(retried.runs[0]?.codex?.terminal?.status).toBe("completed");
  expect(f.calls().filter(call => call.method === "turn/start")).toHaveLength(1);
  expect(buildSnapshot(h.engine).needsYou?.checks.some(check => check.name === "Agent process cleanup and dispatch")).toBe(false);
});

it.each(["not_dispatched", "dispatched", "cleanup_unknown"])("reconciles an older rejected launch receipt safely after restart: %s", async mode => {
  await setup({ badReviewer: true });
  await h.engine.start({ refinementConfirmed: true }); await h.engine.settled();
  const session = h.engine.latestSession("1")!;
  const run = session.runs[0]!;
  if (mode === "dispatched") { run.codex!.dispatch = { at: run.startedAt, previousTurnIds: [] }; run.handoff = "send_intent"; }
  if (mode === "cleanup_unknown") run.codex!.cleanup = "unknown";
  writeSessionRecord(h.stateDirectory, session);
  // Reproduce the older version's saved implementing state and uncertain receipt.
  delete h.engine.record.phases["1"]!.stop;
  writePrdRecord(h.stateDirectory, h.engine.record);
  const receipt = structuredClone(h.engine.commands.all().at(-1)!);
  receipt.state = "indeterminate"; receipt.stage = "dispatching"; receipt.outcome = null;
  receipt.effects.session = "unknown";
  const hash = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
  writeFileSync(join(h.stateDirectory, "controls", hash(receipt.execution_id), `${hash(receipt.command_id)}.json`), JSON.stringify({ checksum: hash(receipt), receipt }));
  // Conversation calls only: the reopened engine's own agent-metadata reads may land meanwhile.
  const conversation = () => f.calls().filter(call => ["turn/start", "thread/read", "thread/turns/list"].includes(call.method ?? ""));
  const calls = conversation().length;
  h.reopenFromDisk();
  expect(h.engine.commands.blocked).toBe(mode !== "not_dispatched");
  if (mode === "not_dispatched") {
    expect(h.engine.commands.all().at(-1)).toMatchObject({ state: "failed", outcome: "dispatch_not_started", effects: { session: "not_started" } });
    expect((await h.engine.decide()).kind).toBe("needs_you");
    expect(buildSnapshot(h.engine).feature.state).toBe("needs_you");
  }
  expect(conversation()).toHaveLength(calls);
  if (mode === "dispatched") {
    // Its process is gone, so the instruction holds nothing up, and Kiln never says it had or hadn't arrived (Kiln Run It Again AC-HOLD-01).
    expect(await h.engine.prepare()).toEqual({ ok: true });
    expect(h.engine.commands.all().at(-1)).toMatchObject({ state: "failed", outcome: "dispatch_unconfirmed", effects: { session: "unknown" } });
    expect(h.engine.commands.blocked).toBe(false);
    expect(f.calls().filter(call => call.method === "turn/start")).toEqual([]);
  }
});


it("ends a launch whose dispatch Codex never answered as not confirmed, makes it once, and takes the next instruction (Kiln Run It Again AC-RETRY-04, AC-HOLD-01)", async () => {
  await setup({ dropDispatch: true });
  await h.engine.start({ refinementConfirmed: true }); await h.engine.settled();
  expect(h.engine.phaseSessions("1")).toHaveLength(1);
  expect(h.engine.latestSession("1")!.runs).toMatchObject([{ handoff: "send_intent", endedAt: expect.any(String) }]);
  expect(f.calls().filter(call => call.method === "turn/start")).toHaveLength(1);
  expect(h.engine.commands.all().at(-1)).toMatchObject({ state: "failed", outcome: "dispatch_unconfirmed", effects: { session: "unknown" }, reason: expect.any(String) });
  expect(h.engine.commands.blocked).toBe(false);
  expect(buildSnapshot(h.engine)).toMatchObject({ feature: { state: "needs_you" }, needsYou: { phaseId: "1" } });
  expect(await instruct(h.engine, "settings", { keep_awake: false })).toMatchObject({ state: "completed" });
});

it("starts with only Codex, streams/saves native output, fixes the agent, and resumes the original pair after restart", async () => {
  const usage = { accountId: "proof-account", ordinaryUsageAllowed: true, rateLimitsByLimitId: { codex: { credits: { balance: "50", hasCredits: true, unlimited: false } } } };
  await setup({ deltas: true, usage });
  const initial = h.engine.billing.forTarget({ agentId: "codex", model: "" });
  expect(initial.canLaunch).toBe(true);
  expect(initial.next?.spending?.charges[0]?.required).toBe("subscription");
  expect(initial.decisions).toEqual([]);
  const partials: string[] = [];
  h.engine.onPartial((_id, partial) => partials.push(partial.text));
  expect(await h.engine.start({ refinementConfirmed: true })).toEqual({ ok: true });
  await h.engine.settled();
  const session = h.engine.latestSession("1")!;
  expect(session).toMatchObject({ agentId: "codex", model: "gpt-6.1-sol", effort: "high", conversation: { threadId: expect.any(String) } });
  expect(session.initModel).toBeUndefined();
  // The first item the model issued starts the activity on its Codex choice (Kiln Phase Model Tiers AC-PICK-04).
  expect(session.firstResponseAt).toBeDefined();
  expect(session.runs[0]?.codex?.firstResponseAt).toBe(session.firstResponseAt);
  expect(h.engine.record.phases["1"]!.startedSessionId).toBe(session.sessionId);
  expect(session.codex?.launchIntent.writableRoots).toEqual([h.engine.workspaceFolder]);
  expect(buildSnapshot(h.engine).needsYou).toMatchObject({ agent: "Codex", resumeOffered: true, requested: { effort: "high" }, observed: [expect.objectContaining({ effort: "high" })], cleanupWarning: expect.stringContaining("Independently detached") });
  expect(h.engine.outputLines(session).some(line => line.source === "codex" && line.text.includes("Fixture final"))).toBe(true);
  expect(partials).toContain("Fixture streaming");
  expect(h.claudeCalls()).toEqual([]);
  // Refusing a switch of the PRD's agent after Start (Codex support AC-AGENT-02) was replaced by per-activity choices (Kiln Phase Model Tiers AC-KEEP-01).
  await runPrdOn(h.engine, { ...CODEX_CHOICE, effort: "low" });
  expect(session.runs[0]?.billing).toMatchObject({ agentId: "codex", email: "proof@example.invalid", accountId: "proof-account", credits: [{ balance: "50", scope: "workspace" }] });
  expect(readPrdRecord(h.stateDirectory)?.billing?.lastLaunch?.codex).toEqual(session.runs[0]?.billing);
  set({ email: "next@example.test", accountId: "next-workspace" });
  h.reopenFromDisk(); await h.engine.refreshAgents();
  expect(buildSnapshot(h.engine).agents.find(entry => entry.inUse)?.billing?.lastLaunch?.email).toBe("proof@example.invalid");
  expect(buildSnapshot(h.engine).agents.find(entry => entry.inUse)?.billing?.next?.email).toBe("next@example.test");
  expect((await h.engine.decide()).kind).toBe("needs_you");
  const replacement = h.engine.billing.forTarget({ agentId: "codex", model: "" });
  expect(replacement.next?.spending?.charges[0]).toMatchObject({ payer: "next@example.test", required: "subscription" });
  expect(replacement.decisions).toEqual([]);
  expect(await h.engine.resume({ ...recoveryRequest(h.engine), note: "Keep the saved context." })).toMatchObject({ ok: true }); await h.engine.settled();
  const resumed = h.engine.latestSession("1")!;
  expect(resumed.sessionId).toBe(session.sessionId);
  expect(resumed.conversation?.threadId).toBe(session.conversation?.threadId);
  expect(resumed.runs).toHaveLength(2);
  expect(resumed.runs[0]?.billing?.email).toBe("proof@example.invalid");
  expect(resumed.runs[1]?.billing).toMatchObject({ email: "next@example.test", accountId: "next-workspace" });
  expect(resumed.runs[1]?.billing?.credits).toBeUndefined();
  expect(readPrdRecord(h.stateDirectory)?.billing?.lastLaunch?.codex).toEqual(resumed.runs[1]?.billing);
  expect(resumed.runs[1]?.codex?.requested).toEqual({ model: session.model, effort: "high" });
  const dispatches = f.calls().filter(call => call.method === "turn/start");
  expect(JSON.stringify(dispatches[1]?.params?.input)).toMatch(/Keep the saved context.*carry on/is);
  expect(codexResumeCommand("/tmp/with a ' quote", resumed)).toContain("codex resume");
  expect(codexResumeCommand("C:\\with ' quote", resumed, "win32")).toContain("with '' quote");
});

it("resumes a saved Codex thread after restart when both servers cannot read the account", async () => {
  await setup();
  expect(await h.engine.start({ refinementConfirmed: true })).toEqual({ ok: true });
  await h.engine.settled();
  const original = h.engine.latestSession("1")!;
  set({ accountReadError: true, stallFirstWorkAccountRead: true });
  h.reopenFromDisk();
  await h.engine.refreshAgents();
  // The terminal resume is offered as Kiln's own Resume is, though the account can't be read (AC-SPEND-04).
  await h.engine.refreshBilling();
  expect(h.engine.billing.forTarget({ agentId: "codex", model: "" }).canLaunch).toBe(false);
  expect(buildSnapshot(h.engine).needsYou?.resumeCommand).toContain(original.conversation!.threadId);
  // So does kiln handoff, with Kiln running and with Kiln not running. Its history read runs the `codex` on the
  // terminal's PATH, here the stand-in, and starts a server of its own, whose account read the stall would hold.
  set({ accountReadError: true });
  const work = () => readWork(stateRoot(h.env), h.stateDirectory);
  const terminal = { ...h.env, PATH: dirname(f.options.executable) + delimiter + (h.env.PATH ?? "") };
  expect((await handoffProjection(work(), original.sessionId, terminal, h.engine)).data).toMatchObject({ resumable: true, resume_command: expect.stringContaining(original.conversation!.threadId!) });
  cacheSnapshot(h.engine, inspectionSnapshot(h.engine));
  expect((await handoffProjection(work(), original.sessionId, terminal)).data).toMatchObject({ resumable: true, resume_command: expect.stringContaining(original.conversation!.threadId!) });
  // A Codex sign-out still withholds it.
  set({ signedOut: true });
  await h.engine.refreshBilling();
  expect(buildSnapshot(h.engine).needsYou?.resumeCommand).toBeUndefined();
  set({ accountReadError: true });
  await h.engine.refreshBilling();
  expect(buildSnapshot(h.engine).needsYou?.resumeCommand).toContain(original.conversation!.threadId);
  set({ accountReadError: true, stallFirstWorkAccountRead: true });
  expect(await h.engine.resume(recoveryRequest(h.engine))).toMatchObject({ ok: true });
  await h.engine.settled();
  const resumed = h.engine.latestSession("1")!;
  expect(resumed.sessionId).toBe(original.sessionId);
  expect(resumed.runs[0]?.billing?.email).toBe("proof@example.invalid");
  expect(resumed.runs[1]?.billing?.email).toBeUndefined();
  expect(resumed.runs[1]?.codex?.terminal?.status).toBe("completed");
  expect(h.engine.billing.forTarget({ agentId: "codex", model: "" }).canLaunch).toBe(false);
  const turns = f.calls().filter(call => call.method === "turn/start");
  expect(turns.map(turn => turn.params?.threadId)).toEqual([original.conversation!.threadId, original.conversation!.threadId]);

  // Metadata still sees ChatGPT, but the process about to submit sees API-key authentication.
  set({ workApiKey: true });
  expect(await h.engine.resume(recoveryRequest(h.engine))).toMatchObject({ ok: true });
  await h.engine.settled();
  const refused = h.engine.latestSession("1")!;
  expect(refused.conversation?.threadId).toBe(original.conversation!.threadId);
  expect(refused.runs.at(-1)?.codex?.failure).toContain("Sign in to Codex with ChatGPT");
  expect(f.calls().filter(call => call.method === "turn/start")).toEqual(turns);
});

// A credit-only seat with credits to spend is the Business seat most like separate billing (Kiln Cursor CLI and Ordered Fallbacks AC-SPEND-01).
// It has no included allowance, so Codex may say included usage isn't allowed.
it("starts and resumes on a ChatGPT Business workspace seat with no spending decision", async () => {
  const usage = { accountId: "proof-account", ordinaryUsageAllowed: false, rateLimitsByLimitId: { codex: { credits: { balance: "50", hasCredits: true, unlimited: false } } } };
  await setup({ planType: "self_serve_business_usage_based", usage });
  expect(await h.engine.start({ refinementConfirmed: true })).toEqual({ ok: true });
  await h.engine.settled();
  await h.engine.resume({ ...recoveryRequest(h.engine), note: "Carry on." }); await h.engine.settled();
  expect(h.engine.latestSession("1")?.runs).toHaveLength(2);
  expect(f.calls().filter(call => call.method === "turn/start")).toHaveLength(2);
  expect(h.engine.record.billing?.lastLaunch?.codex).toMatchObject({ route: "subscription", plan: "self_serve_business_usage_based", spending: { permitted: true, charges: [{ required: "subscription", route: "ChatGPT workspace credits" }] } });
  expect(h.engine.record.billing?.spending?.decisions ?? []).toEqual([]);
  expect(h.engine.record.billing?.hold).toBeUndefined();
  expect(buildSnapshot(h.engine).accounts.entries.find(entry => entry.agentId === "codex")?.plan).toBe("Business");
});

it("permits explicit resume without a confinement audit obligation", async () => {
  await setup(); await h.engine.start({ refinementConfirmed: true }); await h.engine.settled();
  const session = h.engine.latestSession("1")!;
  const raw = join(f.home, "sessions", `${session.conversation!.threadId}.jsonl`);
  writeFileSync(raw, readFileSync(raw, "utf8") + "{broken}\n");
  await h.engine.checkAgain(recoveryRequest(h.engine, "verify")); await h.engine.settled();
  expect(buildSnapshot(h.engine).needsYou?.resumeOffered).toBe(true);
  await h.engine.resume({ ...recoveryRequest(h.engine), note: "Repair the recorded work." }); await h.engine.settled();
  expect(h.engine.latestSession("1")?.runs).toHaveLength(2);
  const input = JSON.stringify(f.calls().filter(call => call.method === "turn/start").at(-1)?.params?.input);
  expect(input).toContain("Repair the recorded work");
  expect(input).not.toContain("workspace check is inconclusive");
});

it("refreshes terminal recovery messages and separate observed settings on Check again without dispatch or duplicates", async () => {
  await setup(); await h.engine.start({ refinementConfirmed: true }); await h.engine.settled();
  const session = h.engine.latestSession("1")!;
  const threadId = session.conversation!.threadId!;
  const historyPath = f.file + "." + threadId + ".history";
  const history = JSON.parse(readFileSync(historyPath, "utf8"));
  history.push({ id: "manual-turn", status: "completed", startedAt: 1792780000, items: [{ id: "manual-message", type: "agentMessage", text: "Manual recovery work is saved." }] });
  writeFileSync(historyPath, JSON.stringify(history));
  const raw = (type: string, payload: unknown) => appendFileSync(join(f.home, "sessions", `${threadId}.jsonl`), JSON.stringify({ type, timestamp: "2026-10-23T18:26:40Z", payload }) + "\n");
  raw("event_msg", { type: "task_started", turn_id: "manual-turn" });
  raw("turn_context", { turn_id: "manual-turn", model: "manual-model", effort: "low", cwd: h.engine.worktreePath });
  raw("event_msg", { type: "task_complete", turn_id: "manual-turn" });
  await h.engine.checkAgain(recoveryRequest(h.engine, "verify")); await h.engine.settled();
  expect(buildSnapshot(h.engine).needsYou).toMatchObject({ requested: { effort: "high" }, recoveryObserved: [{ turnId: "manual-turn", model: "manual-model", effort: "low" }] });
  expect(session.runs).toHaveLength(1);
  const recovered = h.engine.outputLines(session).filter(line => line.itemId === "manual-message");
  expect(recovered).toEqual([expect.objectContaining({ source: "codex", threadId, turnId: "manual-turn", timestampSource: "turn", text: "Manual recovery work is saved." })]);
  await h.engine.checkAgain(recoveryRequest(h.engine, "verify")); await h.engine.settled();
  expect(h.engine.outputLines(session).filter(line => line.itemId === "manual-message")).toHaveLength(1);
  expect(f.calls().filter(call => call.method === "turn/start")).toHaveLength(1);
  const output = h.engine.outputLines(session);
  const reader = new CodexOutputReader(session, output.length, output);
  for (const line of reader.read({ method: "item/completed", params: { threadId: "browser-child", turnId: "child-turn", item: { id: "child-message", type: "agentMessage", text: "Saved child review." } } }, "2026-10-23T18:26:40Z", "recovery").lines) appendJsonLine(sessionFiles(h.stateDirectory, session).output, line);
  h.reopenFromDisk();
  expect(h.engine.latestSession("1")?.codex?.recoveryObserved).toMatchObject([{ turnId: "manual-turn", model: "manual-model" }]);
  server = await startLocalServer({ engine: h.engine, port: 0, folderName: "customer-returns", featureName: "Customer returns", token: h.engine.record.token });
  chrome = await launchChrome();
  const page = await chrome.open(server.address + "/phase/1", { width: 360 });
  // What the subagent said is folded under the action before it, shown with the command output (Kiln Follow Your Run UI AC-SESSION-01).
  await page.waitFor(`document.querySelector('[data-output-entry]')`);
  await page.evaluate(`[...document.querySelectorAll('button')].find(b=>b.textContent==='With command output').click()`);
  await page.waitFor(`document.body.textContent.includes('Saved child review.')`);
  const visible = () => page.evaluate<string>(`document.body.innerText`);
  expect(await visible()).toContain("Codex conversation details");
  expect(await visible()).not.toContain("Observed recovery turn manual-turn");
  expect(await visible()).toContain("Independently detached");
  await page.evaluate(`document.querySelector(".codex-facts summary").click()`);
  await page.waitFor(`document.body.innerText.includes("Observed recovery turn manual-turn")`);
  const text = await page.evaluate<string>(`document.body.textContent`);
  for (const expected of ["Codex conversation", "Requested:", "Effective configuration:", "Observed turn", "Observed recovery turn manual-turn", "Manual recovery work is saved.", "browser-child", "turn time", "recovered now; its own time is unavailable", "Unobserved — no reliable activity evidence", "Activity observed; completion unobserved", "Independently detached"]) expect(text).toContain(expected);
  expect(text).not.toContain("Last message from Claude");
  expect(await page.evaluate(`document.documentElement.scrollWidth <= window.innerWidth`)).toBe(true);
  expect(page.problems).toEqual([]); await page.close();
});

it("shows independent work and cleanup failures in the browser and blocks continuation until cleanup is reconciled", async () => {
  await setup({ observedMismatch: true, backgroundListError: true });
  await h.engine.start({ refinementConfirmed: true }); await h.engine.settled();
  const snapshot = buildSnapshot(h.engine);
  expect(snapshot.needsYou).toMatchObject({ agent: "Codex", resumeOffered: false, failure: expect.stringContaining("observed turn"), cleanupFailure: expect.stringContaining("inventory failure") });
  expect(f.calls().filter(call => call.method === "turn/start")).toHaveLength(1);
  server = await startLocalServer({ engine: h.engine, port: 0, folderName: "customer-returns", featureName: "Customer returns", token: h.engine.record.token });
  chrome = await launchChrome();
  for (const width of [1280, 360]) {
    const page = await chrome.open(server.address, { width });
    await page.waitFor(`document.body.textContent.includes('Cleanup failed:')`);
    const text = await page.evaluate<string>(`document.body.textContent`);
    expect(text).toContain("observed turn"); expect(text).toContain("inventory failure");
    expect(text).toContain("Independently detached"); expect(text).toContain("Check background servers or jobs");
    expect(text).toContain("Codex said last"); expect(text).not.toContain("Claude Code session");
    expect(await page.evaluate(`document.documentElement.scrollWidth <= window.innerWidth`)).toBe(true);
    expect(page.problems).toEqual([]); await page.close();
  }
  set({}); await h.engine.checkAgain(recoveryRequest(h.engine, "verify")); await h.engine.settled();
  expect(buildSnapshot(h.engine).needsYou?.cleanupFailure).toBeUndefined();
  expect(buildSnapshot(h.engine).needsYou?.resumeOffered).toBe(true);
  expect(f.calls().filter(call => call.method === "turn/start")).toHaveLength(1);
});

/** Closes Kiln and starts it again over what it saved: what its start decides. */
async function startAgain(): Promise<string> {
  const { paths } = h.engine; h.engine.close();
  const prdTree = await prdTreeAtHead({ git: h.tools.git, env: h.env }, h.repository, paths.prdDirectoryFromRoot);
  h.engine = new Engine({ prdTree: prdTree!, paths, record: readPrdRecord(h.stateDirectory)!, tools: h.tools, env: h.env, stateDirectory: h.stateDirectory, originRetryMs: 0, sleepReader: { next: async () => [] }, processWatchMs: 50 });
  await h.engine.prepare();
  return (await h.engine.decide({ review: true })).kind;
}

/** Closes these phases in the plan, pushed as their sessions would have. */
function closePhases(...names: string[]): void {
  const files = names.map(name => join(h.engine.worktreePath, h.engine.paths.prdDirectoryFromRoot, name));
  for (const path of files) writeFileSync(path, readFileSync(path, "utf8").replace(/^(#.*)\n/, "$1\n**Closed:** 2026-10-24\n"));
  git(h.sandbox, h.engine.worktreePath, "add", ...files);
  git(h.sandbox, h.engine.worktreePath, "commit", "-q", "-m", "feat(proof): finish the work");
  git(h.sandbox, h.engine.worktreePath, "push", "-q", "-u", "origin", h.engine.record.settings.featureBranch);
}

it.skipIf(process.platform === "win32").each(["the same Kiln", "a Kiln started again meanwhile", "a stop with another cause, which it keeps"])("offers Resume by itself once the process list that hid a session's cleanup can be read: %s", async kiln => {
  await setup({}, { processWatchMs: 50, launchControls: { ...LAUNCH_CONTROLS, rereadMs: 0 } });
  const list = processListStandIn(h.stateDirectory); vi.stubEnv("NODE_OPTIONS", list.nodeOptions);
  const release = join(h.stateDirectory, "review-finished"); set({ pendingChild: release });
  await h.engine.start({ refinementConfirmed: true });
  await waitFor(() => existsSync(release + ".observed"));
  list.become("failing"); writeFileSync(release, "review complete"); await h.engine.settled();
  const stopped = buildSnapshot(h.engine).needsYou!;
  expect(stopped.resumeOffered).toBe(false);
  expect(stopped.checks.find(check => check.name === "Agent process cleanup and dispatch")?.facts).toEqual([expect.stringContaining("Kiln keeps looking by itself")]);
  if (kiln === "a Kiln started again meanwhile") expect(await startAgain()).toBe("needs_you");
  const other = kiln.startsWith("a stop") ? h.engine.record.phases["1"]!.stop! : undefined;
  if (other) other.checks = [{ name: "Another cause", passed: false, facts: ["Only the person can settle this."] }];
  const kept = structuredClone(other);
  const looks = list.looks(); await waitFor(() => list.looks() >= looks + 2);
  expect(buildSnapshot(h.engine).needsYou?.resumeOffered).toBe(false);
  list.become("readable");
  await waitFor(() => !buildSnapshot(h.engine).needsYou?.checks.some(check => check.name === "Agent process cleanup and dispatch"));
  const after = buildSnapshot(h.engine).needsYou!;
  if (other) await waitFor(() => buildSnapshot(h.engine).needsYou!.resumeOffered);
  else expect(after.resumeOffered).toBe(true);
  expect(buildSnapshot(h.engine).needsYou!.cleanupFailure).toBeUndefined();
  if (other) expect(h.engine.record.phases["1"]!.stop).toEqual(kept);
  // Kiln only looked: no turn was started.
  expect(f.calls().filter(call => call.method === "turn/start")).toHaveLength(1);
});

it.skipIf(process.platform === "win32")("goes on by itself from a stop only an unread process list held, trying again when that check fails", async () => {
  await setup({}, { processWatchMs: 50, launchControls: { ...LAUNCH_CONTROLS, rereadMs: 0 } });
  const list = processListStandIn(h.stateDirectory); vi.stubEnv("NODE_OPTIONS", list.nodeOptions);
  const release = join(h.stateDirectory, "review-finished"); set({ pendingChild: release });
  await h.engine.start({ refinementConfirmed: true });
  await waitFor(() => existsSync(release + ".observed"));
  closePhases("phase-1-return-intake.md", "phase-2b-store-credit.md", "phase-3-returns-dashboard.md");
  git(h.sandbox, h.repository, "merge", "-q", "--no-ff", "--no-edit", h.engine.record.settings.featureBranch);
  git(h.sandbox, h.repository, "push", "-q", "origin", "develop");
  list.become("failing"); writeFileSync(release, "review complete"); await h.engine.settled();
  expect(buildSnapshot(h.engine).needsYou!.checks.filter(check => !check.passed).map(check => check.name)).toEqual(["Agent process cleanup and dispatch"]);
  // A state folder that can't be written is the real cause, which can't be timed to this one check.
  const check = vi.spyOn(h.engine, "checkAgain").mockRejectedValueOnce(new Error("disk full"));
  // Nor can too many open files, for the first look's read of the session's record.
  const { latestSession } = h.engine; let unreadable = true;
  vi.spyOn(h.engine, "latestSession").mockImplementation(key => {
    if (unreadable && new Error().stack!.includes("unreadCleanup")) { unreadable = false; throw new Error("EMFILE: too many open files"); }
    return latestSession.call(h.engine, key);
  });
  list.become("readable");
  await waitFor(() => buildSnapshot(h.engine).feature.state === "complete");
  expect(check).toHaveBeenCalledTimes(2); expect(unreadable).toBe(false);
  expect(f.calls().filter(call => call.method === "turn/start")).toHaveLength(1);
});

it.skipIf(process.platform === "win32")("shows the next phase for review, and starts nothing, when the list can be read only after a restart and the work was finished", async () => {
  await setup({}, { processWatchMs: 50, launchControls: { ...LAUNCH_CONTROLS, rereadMs: 0 } });
  const list = processListStandIn(h.stateDirectory); vi.stubEnv("NODE_OPTIONS", list.nodeOptions);
  const release = join(h.stateDirectory, "review-finished"); set({ pendingChild: release });
  await h.engine.start({ refinementConfirmed: true });
  await waitFor(() => existsSync(release + ".observed"));
  closePhases("phase-1-return-intake.md");
  list.become("failing"); writeFileSync(release, "review complete"); await h.engine.settled();
  expect(await startAgain()).toBe("needs_you"); expect(h.engine.restartReview).toBeUndefined();
  list.become("readable");
  await waitFor(() => h.engine.restartReview !== undefined); await h.engine.settled();
  expect(h.engine.record.phases["1"]).toMatchObject({ doneAt: expect.any(String) });
  expect(h.engine.restartReview).toMatchObject({ action: "start", activityKey: "2b" });
  expect(f.calls().filter(call => call.method === "turn/start")).toHaveLength(1);
});

it("removes resume actions for unavailable conversations while retaining the fresh prompt and failed evidence", async () => {
  await setup(); await h.engine.start({ refinementConfirmed: true }); await h.engine.settled();
  const check = async () => { await h.engine.checkAgain(recoveryRequest(h.engine, "verify")); await h.engine.settled(); return buildSnapshot(h.engine).needsYou; };
  // A conversation Codex still lists after its file has gone can't be resumed either; put back, it can.
  set({ lostThreadFile: true });
  expect(await check()).toMatchObject({ resumeOffered: false, resumeError: expect.stringContaining("no longer has this conversation's file") });
  set({}); expect(await check()).toMatchObject({ resumeOffered: true });
  set({ missingThread: true }); await check();
  expect(buildSnapshot(h.engine).needsYou).toMatchObject({ resumeOffered: false, freshSessionCommand: expect.stringContaining("codex"), resumeError: expect.stringContaining("cannot be opened") });
  expect(buildSnapshot(h.engine).needsYou?.resumeCommand).toBeUndefined();
  expect(readPrdRecord(h.stateDirectory)!.completedAt).toBeUndefined();
});

it("keeps the note that Claude Code isn't installed on a row while its launch is under way (Kiln Phase Model Tiers AC-DEFAULT-04)", async () => {
  // Codex runs the turn and the model issues nothing, so Phase 1's session runs with no response yet.
  await setup({ hang: true });
  // Phase 1 is not changed for this PRD, so the Standard row's Claude Code first choice gives way to its Codex Fallback column choice.
  // The Audits line and the Preflight row name a choice the stand-in's Codex offers, as Start checks them too (the Preflight
  // row's own Codex choice is GPT Sol · medium, an effort the stand-in's GPT Sol doesn't offer; the Pull request row's is
  // GPT Sol · high, which it does; Kiln Preflight and Pull Request Models AC-SPLIT-01).
  const offered = { agentId: "codex" as const, model: "gpt-6.1-sol", effort: "high" };
  delete h.engine.record.settings.modelChoices.kept;
  h.engine.modelChoicesChanged();
  expect(buildSnapshot(h.engine).settings.models.audits).toMatchObject({
    claudeCodeMissing: true, substituteSlot: 1, savedPrimary: { agentId: "claude_code", family: "opus", effort: "high" },
  });
  h.engine.record.settings.modelChoices.audits = { ...offered }; h.engine.record.settings.modelChoices.preflight = { ...offered }; h.engine.modelChoicesChanged();
  // The row as it reads the moment the launch decision is saved, before its session exists.
  const decisions = (h.engine as unknown as { decisions: Map<string, unknown> }).decisions;
  let decided: unknown;
  const unsubscribe = h.engine.onChange(() => { if (decided === undefined && decisions.has("1") && !h.engine.record.phases["1"]?.sessionIds.length) decided = buildSnapshot(h.engine).phases.find(row => row.id === "1")!.model; });
  const starting = h.engine.start({ refinementConfirmed: true });
  await waitFor(() => f.calls().some(call => call.method === "turn/start"));
  unsubscribe();
  expect(decided).toMatchObject({ state: "will_run_on", claudeCodeMissing: true, from: "model_defaults", choice: { agentId: "codex" } });
  // The launch itself runs on the Standard row's Fallback column choice, Codex · GPT Sol · high, not the model's default effort (AC-PICK-01).
  expect(f.calls().filter(call => call.method === "turn/start").map(call => [call.params?.model, call.params?.effort])).toEqual([["gpt-6.1-sol", "high"]]);
  // Then while its session runs with no response yet.
  expect(h.engine.startedSessionOf("1")).toBeUndefined();
  // Its Session tab gives no command while Kiln has the conversation (Kiln Follow Your Run UI AC-SESSION-03).
  expect(terminalOffer(h.engine, "1")).toEqual({ kind: "later", line: "Kiln can’t pause this session. The command shows here once it needs you, so two sessions never work on it at once." });
  const phase = buildSnapshot(h.engine).phases.find(row => row.id === "1")!;
  expect(phase.model).toMatchObject({ state: "will_run_on", claudeCodeMissing: true, from: "model_defaults", choice: { agentId: "codex" } });
  const savedRoute = { claudeCodeMissing: true, substituteSlot: 1, savedPrimary: { agentId: "claude_code", family: "opus", effort: "medium" } };
  expect(phase.details).toMatchObject(savedRoute);
  await h.engine.stop("sigint"); await starting.catch(() => undefined); await h.engine.settled();
  h.reopenFromDisk();
  expect(buildSnapshot(h.engine).phases.find(row => row.id === "1")?.details).toMatchObject(savedRoute);
});

it("interrupts a live Codex turn and checks before automatically resuming the same conversation", async () => {
  // The model issued an item, so the phase has started and keeps its conversation (Kiln Phase Model Tiers AC-PICK-04).
  await setup({ hang: true, itemFirst: true }); await h.engine.start({ refinementConfirmed: true });
  await waitFor(() => f.calls().some(call => call.method === "turn/start"));
  const report = await h.engine.stop("sigint"); await h.engine.settled();
  expect(report.grey).toContain("Independently detached");
  const original = h.engine.latestSession("1")!;
  expect(original.runs[0]).toMatchObject({ interruptedBy: "sigint", codex: { cleanup: "tracked_processes_stopped" } });
  set({}); h.reopenFromDisk(); await h.engine.refreshAgents();
  expect((await h.engine.decide()).kind).toBe("resume");
  await h.engine.continue();
  expect(h.engine.latestSession("1")?.conversation?.threadId).toBe(original.conversation?.threadId);
  expect(h.engine.latestSession("1")?.runs).toHaveLength(2);
});

it("treats tool-only activity after sleep as interrupted, checks, and recovers the same Codex conversation", async () => {
  let reported = false;
  await setup({ command: "pwd", toolOnlyFirst: true }, { sleepCheckMs: 3_600_000, sleepReader: { next: async () => {
    if (reported || !f?.calls().some(call => call.method === "turn/start")) return [];
    reported = true;
    return [{ at: new Date(Date.now() - 600_000).toISOString(), seconds: 600 }];
  } } });
  await h.engine.start({ refinementConfirmed: true }); await h.engine.settled();
  const session = h.engine.latestSession("1")!;
  expect(session.runs).toHaveLength(2);
  expect(session.runs[0]).toMatchObject({ interruptedBy: "sleep", codex: { modelActivityAt: [], terminal: { status: "completed" } } });
  expect(session.runs[1]).toMatchObject({ cause: "resume", codex: { modelActivityAt: [expect.any(String)] } });
  expect(h.engine.outputLines(session).some(line => line.text.includes("Command completed; exit 0"))).toBe(true);
  const calls = f.calls();
  expect(h.engine.record.phases["1"]?.codexAudits).toBeUndefined();
  expect(calls.filter(call => call.method === "thread/resume")).toEqual([expect.objectContaining({ params: expect.objectContaining({ threadId: session.conversation!.threadId }) })]);
});

it("follows a phase's own split through fresh Codex conversations and the final PR session using real Git", async () => {
  await setup();
  const program = `
    const fs=require('node:fs'), path=require('node:path'), cp=require('node:child_process');
    const fixture=JSON.parse(fs.readFileSync(process.env.KILN_CODEX_WORK_FIXTURE,'utf8'));
    const prd=JSON.parse(fs.readFileSync(path.join(fixture.stateDirectory,'prd.json'),'utf8'));
    const [key,facts]=Object.entries(prd.phases).reverse().find(([key,facts])=>facts.sessionIds.length && !facts.doneAt);
    const dir='docs/prds/customer-returns';
    if(key==='pr') {
      fs.writeFileSync(process.env.KILN_STANDIN_GH_STATE,JSON.stringify({pulls:[{repo:'acme/acme-shop',number:219,title:'Codex workflow',url:'https://github.com/acme/acme-shop/pull/219',isDraft:false,isCrossRepository:false,headRefName:prd.settings.featureBranch,baseRefName:'develop',additions:4,deletions:0,commits:[{oid:'proof'}]}]}));
    } else {
      let files;
      if(key==='1') {
        files=['phase-1-return-intake.md','phase-1a-intake-form.md','phase-1b-intake-submit.md'];
        fs.writeFileSync(path.join(dir,files[0]),'# Phase 1: Return intake — split into 1a–1b\\n\\n## Split into\\n\\n| Phase | What it does |\\n|---|---|\\n| [1a](phase-1a-intake-form.md) | Form |\\n| [1b](phase-1b-intake-submit.md) | Submit |\\n');
        fs.writeFileSync(path.join(dir,files[1]),'# Phase 1a: Intake form\\n**Closed:** 2026-10-23\\n\\n## Acceptance criteria covered\\nAC-RET-01\\n\\n## Phase dependencies\\nNone.\\n');
        fs.writeFileSync(path.join(dir,files[2]),'# Phase 1b: Intake submit\\n\\n## Acceptance criteria covered\\nAC-RET-01\\n\\n## Phase dependencies\\n1a\\n');
      } else {
        files=[fs.readdirSync(dir).find(name=>name.startsWith('phase-'+key+'-'))];
        const name=path.join(dir,files[0]);fs.writeFileSync(name,fs.readFileSync(name,'utf8').replace(/^(#.*)\\n/,'$1\\n**Closed:** 2026-10-23\\n'));
      }
      const run=(...args)=>cp.execFileSync('git',args,{encoding:'utf8'});
      run('add',...files.map(name=>path.join(dir,name)));run('commit','-m','feat(proof): land '+key);run('push','-u','origin',prd.settings.featureBranch);
    }
  `;
  const command = `${JSON.stringify(process.execPath)} -e '${program.replaceAll("'", "'\\''")}'`;
  set({ command, delayMs: 250 });
  expect(await h.engine.start({ refinementConfirmed: true })).toEqual({ ok: true });
  await waitFor(() => f.calls().some(call => call.method === "turn/start"));
  await runPrdOn(h.engine, { ...CODEX_CHOICE, effort: "low" });
  await h.engine.settled();
  expect(buildSnapshot(h.engine).feature.state).toBe("complete");
  expect(h.engine.record.pullRequests?.[0]?.number).toBe(219);
  const sessions = ["1", "1b", "2b", "3", "pr"].map(key => h.engine.latestSession(key)!);
  expect(sessions.every(session => session.agentId === "codex")).toBe(true);
  expect(new Set(sessions.map(session => session.conversation?.threadId)).size).toBe(5);
  expect(sessions[0]?.effort).toBe("high");
  expect(sessions.slice(1).map(session => session.runs[0]?.codex?.requested.effort)).toEqual(["low", "low", "low", "low"]);
  expect(h.engine.record.plan?.find(phase => phase.id === "1")?.splitInto).toEqual(["1a", "1b"]);
  expect(f.calls().filter(call => call.method === "turn/start")).toHaveLength(5);
  expect(h.claudeCalls()).toEqual([]);
});

// AC-MODEL-01/03: schema-valid provider refusal, not an actual entitlement/quota proof.
it("keeps a submitted turn's conversation and model for a reply after an access refusal", async () => {
  const error = { message: "The requested model is unavailable on this account.", codexErrorInfo: "unauthorized", additionalDetails: null };
  await setup({ terminalError: error }); await h.engine.start({ refinementConfirmed: true }); await h.engine.settled();
  const original = h.engine.latestSession("1")!;
  expect(buildSnapshot(h.engine).feature.state).toBe("needs_you");
  expect(original.runs[0]?.codex?.terminal).toEqual(expect.objectContaining({ status: "failed", error }));
  expect(h.engine.outputLines(original).some(line => line.source === "exit" && line.text.includes(error.message))).toBe(true);
  await runPrdOn(h.engine, { ...CODEX_CHOICE, effort: "low" }); writePrdRecord(h.stateDirectory, h.engine.record);
  h.reopenFromDisk(); await h.engine.refreshAgents();
  // The server accepted turn/start. Its later authorization error does not establish zero work.
  expect(await h.engine.resume({ ...recoveryRequest(h.engine), note: "Keep the original requested model." })).toMatchObject({ ok: true }); await h.engine.settled();
  const relaunched = h.engine.latestSession("1")!;
  expect(buildSnapshot(h.engine).feature.state).toBe("needs_you");
  expect(relaunched.sessionId).toBe(original.sessionId);
  expect(relaunched.conversation?.threadId).toBe(original.conversation?.threadId);
  expect(relaunched.runs).toHaveLength(2);
  expect(relaunched.runs[1]).toMatchObject({ cause: "person_resume", codex: { terminal: { status: "failed", error } } });
  expect(f.calls().filter(call => call.method === "thread/start")).toHaveLength(1);
  expect(f.calls().filter(call => call.method === "thread/resume")).toHaveLength(1);
  expect(f.calls().filter(call => call.method === "turn/start").map(call => [call.params?.model, call.params?.effort])).toEqual([["gpt-6.1-sol", "high"], ["gpt-6.1-sol", "high"]]);
  expect(JSON.stringify(f.calls().filter(call => call.method === "turn/start").at(-1)?.params)).toContain("Keep the original requested model.");
  expect(h.claudeCalls()).toEqual([]);
  server = await startLocalServer({ engine: h.engine, port: 0, folderName: "customer-returns", featureName: "Customer returns", token: h.engine.record.token });
  chrome = await launchChrome(); const page = await chrome.open(server.address);
  try { await page.waitFor(`document.body.textContent.includes(${JSON.stringify(error.message)})`); expect(page.problems).toEqual([]); }
  finally { await page.close(); }
});

// AC-WORK-03: a stopped request must be visible where the person recovers the work.
it("shows the full stopped Codex question at Needs you and keeps prior edits recoverable", async () => {
  await setup({ request: "item/tool/requestUserInput", hang: true });
  let seededBeforeDispatch = false;
  h.engine.onChange(() => {
    const attempt = h.engine.latestSession("1")?.runs[0]?.codex;
    if (!seededBeforeDispatch && attempt?.intentAt && !attempt.dispatch) {
      writeFileSync(join(h.engine.worktreePath, "prior-work.txt"), "Keep this work.\n");
      seededBeforeDispatch = true;
    }
  });
  await h.engine.start({ refinementConfirmed: true }); await h.engine.settled();
  expect(seededBeforeDispatch).toBe(true);
  const session = h.engine.latestSession("1")!;
  expect(buildSnapshot(h.engine).feature.state).toBe("needs_you");
  expect(session.runs[0]?.codex?.humanRequests).toMatchObject([{ method: "item/tool/requestUserInput", stopped: true, request: { questions: [{ question: "Need a person" }] } }]);
  expect(readSessionRecord(h.stateDirectory, "1", session.sessionId)?.runs[0]?.codex?.humanRequests).toEqual(session.runs[0]?.codex?.humanRequests);
  expect(readFileSync(join(h.engine.worktreePath, "prior-work.txt"), "utf8")).toBe("Keep this work.\n");
  expect(f.calls().filter(call => call.method === "turn/start")).toHaveLength(1);
  server = await startLocalServer({ engine: h.engine, port: 0, folderName: "customer-returns", featureName: "Customer returns", token: h.engine.record.token });
  chrome = await launchChrome(); const page = await chrome.open(server.address, { width: 360 });
  try {
    // The question stands on the stopped work's card (Kiln Follow Your Run UI AC-STOP-01), and what Codex sent on its session's page.
    await page.waitFor(`document.querySelector('[data-question]')?.textContent.trim() === 'Need a person'`);
    expect(await page.evaluate(`document.querySelector('[data-work-card]').textContent`)).not.toContain("requestUserInput");
    await page.navigate(`location.href = ${JSON.stringify(`${server.address}/phase/1`)}`);
    await page.waitFor(`document.querySelector('.codex-facts pre')`);
    const request = await page.evaluate<string>(`document.querySelector('.codex-facts pre').textContent`);
    expect(JSON.parse(request)).toMatchObject({ questions: [{ question: "Need a person" }] });
    expect(await page.evaluate(`document.querySelector('.codex-facts').textContent`)).toContain("needs a person");
    expect(page.problems).toEqual([]);
  } finally { await page.close(); }
});

// AC-COMPAT-01: mixed providers overlap in separate worktrees of the same repository.
it("isolates simultaneous Claude and Codex PRDs, worktrees, settings and saved output", async () => {
  h = await createHarness({ extraFolders: ["second-prd"], sessions: [{ actions: [
    { write: { path: "claude-only.txt", content: "Claude work\n" } },
    { text: "Claude-only result" }, { waitForFile: "release-mixed-test" }, { result: "Claude-only result" },
  ] }] });
  f = codexWorkFixture(); Object.assign(h.tools, { codex: f.options.executable }); f.configureEnvironment(h.env);
  const other = await h.engineFor("second-prd");
  try {
    h.engine.close();
    const prdTree = await prdTreeAtHead({ git: h.tools.git, env: h.env }, h.repository, h.engine.paths.prdDirectoryFromRoot);
    h.engine = new Engine({ prdTree: prdTree!, paths: h.engine.paths, record: h.engine.record, tools: h.tools, env: h.env, stateDirectory: h.stateDirectory, originRetryMs: 0, sleepReader: { next: async () => [] } });
    const program = "const fs=require('node:fs');fs.writeFileSync('codex-only.txt','Codex work\\n');setInterval(()=>{if(fs.existsSync('release-mixed-test'))process.exit(0)},20);setTimeout(()=>process.exit(2),20000)";
    set({ command: `${JSON.stringify(process.execPath)} -e '${program.replaceAll("'", "'\\''")}'` });
    await runPrdOn(h.engine);
    const claudeChoices = structuredClone(other.record.settings.modelChoices);
    expect(await other.start({ refinementConfirmed: true })).toEqual({ ok: true });
    expect(await h.engine.start({ refinementConfirmed: true })).toEqual({ ok: true });
    await waitFor(() => existsSync(join(other.worktreePath, "claude-only.txt")) && existsSync(join(h.engine.worktreePath, "codex-only.txt")));
    expect(h.engine.current).toBeDefined(); expect(other.current).toBeDefined();
    await runPrdOn(h.engine, { ...CODEX_CHOICE, effort: "low" });
    writeFileSync(join(other.worktreePath, "release-mixed-test"), "release");
    writeFileSync(join(h.engine.worktreePath, "release-mixed-test"), "release");
    await Promise.all([h.engine.settled(), other.settled()]);
    const codexSession = h.engine.latestSession("1")!, claudeSession = other.latestSession("1")!;
    expect(codexSession.agentId).toBe("codex"); expect(claudeSession.agentId).toBe("claude_code");
    expect(codexSession.sessionId).not.toBe(claudeSession.sessionId);
    expect(h.engine.worktreePath).not.toBe(other.worktreePath);
    expect(readFileSync(join(h.engine.worktreePath, "codex-only.txt"), "utf8")).toBe("Codex work\n");
    expect(readFileSync(join(other.worktreePath, "claude-only.txt"), "utf8")).toBe("Claude work\n");
    expect(existsSync(join(other.worktreePath, "codex-only.txt"))).toBe(false);
    expect(existsSync(join(h.engine.worktreePath, "claude-only.txt"))).toBe(false);
    expect(other.record.settings.modelChoices).toEqual(claudeChoices);
    expect(h.engine.record.settings.modelChoices.kept).toEqual({ ...CODEX_CHOICE, effort: "low" });
    expect(codexSession.effort).toBe("high"); expect(claudeSession.model).toBe("opus");
    expect(h.engine.outputLines(codexSession).some(line => line.source === "codex" && line.text === "Fixture final turn-1")).toBe(true);
    expect(other.outputLines(claudeSession).some(line => line.source === "claude" && line.text === "Claude-only result")).toBe(true);
    expect(h.engine.outputLines(codexSession).some(line => line.text.includes("Claude-only result"))).toBe(false);
    expect(other.outputLines(claudeSession).some(line => line.source === "codex")).toBe(false);
    expect(buildSnapshot(h.engine).needsYou?.agent).toBe("Codex");
    expect(buildSnapshot(other).needsYou?.agent).toBe("Claude Code");
    expect(h.claudeCalls()[0]?.cwd).toBe(other.worktreePath);
    expect(readPrdRecord(h.stateDirectory)?.settings.modelChoices.kept?.agentId).toBe("codex");
  } finally {
    if (existsSync(other.worktreePath)) writeFileSync(join(other.worktreePath, "release-mixed-test"), "release");
    if (existsSync(h.engine.worktreePath)) writeFileSync(join(h.engine.worktreePath, "release-mixed-test"), "release");
    await Promise.all([h.engine.settled(), other.settled()]); other.close();
  }
});


it("finishes already-merged Codex work before a final conversation, but never excuses missing recorded history", async () => {
  await setup(); await h.engine.start({ refinementConfirmed: true }); await h.engine.settled();
  const count = f.calls().filter(call => call.method === "turn/start").length;
  const dir = join(h.engine.worktreePath, h.engine.paths.prdDirectoryFromRoot);
  const files = ["phase-1-return-intake.md", "phase-2b-store-credit.md", "phase-3-returns-dashboard.md"];
  for (const file of files) {
    const path = join(dir, file);
    writeFileSync(path, readFileSync(path, "utf8").replace(/^(#.*)\n/, "$1\n**Closed:** 2026-10-24\n"));
  }
  git(h.sandbox, h.engine.worktreePath, "add", ...files.map(file => join(dir, file)));
  git(h.sandbox, h.engine.worktreePath, "commit", "-q", "-m", "feat(proof): finish merged work");
  git(h.sandbox, h.engine.worktreePath, "push", "-q", "origin", h.engine.record.settings.featureBranch);
  git(h.sandbox, h.repository, "merge", "-q", "--no-ff", "--no-edit", h.engine.record.settings.featureBranch);
  git(h.sandbox, h.repository, "push", "-q", "origin", "develop");
  expect(h.engine.latestSession("pr")).toBeUndefined();
  await h.engine.checkAgain(recoveryRequest(h.engine, "verify")); await h.engine.settled();
  expect(buildSnapshot(h.engine).feature.state).toBe("complete");
  expect(h.engine.record.mergedBranches?.[0]?.repository).toBe("acme-shop");
  expect(f.calls().filter(call => call.method === "turn/start")).toHaveLength(count);
  h.engine.record.phases.pr!.sessionIds.push("missing-recorded-final-session");
});

// AC-SPEND-01 and AC-RUN-07: a controlled paid transition on the ChatGPT subscription. After the
// first turn the account reloads credits and can draw them; the next activities dispatch on
// the subscription with no Kiln spending decision or hold.
it("dispatches every later Codex activity with no new acknowledgement after the account reloads credits", async () => {
  const usage = (credits: Record<string, unknown>) => ({ accountId: "proof-account", ordinaryUsageAllowed: true, rateLimits: {}, rateLimitsByLimitId: { codex: { limitId: "codex", primary: { usedPercent: 40, windowDurationMins: 300 }, credits } } });
  const program = `
    const fs=require('node:fs'), path=require('node:path'), cp=require('node:child_process');
    const fixture=JSON.parse(fs.readFileSync(process.env.KILN_CODEX_WORK_FIXTURE,'utf8'));
    const prd=JSON.parse(fs.readFileSync(path.join(fixture.stateDirectory,'prd.json'),'utf8'));
    const [key]=Object.entries(prd.phases).reverse().find(([key,facts])=>facts.sessionIds.length && !facts.doneAt);
    const dir='docs/prds/customer-returns';
    if(key==='pr') {
      fs.writeFileSync(process.env.KILN_STANDIN_GH_STATE,JSON.stringify({pulls:[{repo:'acme/acme-shop',number:220,title:'Codex credits',url:'https://github.com/acme/acme-shop/pull/220',isDraft:false,isCrossRepository:false,headRefName:prd.settings.featureBranch,baseRefName:'develop',additions:4,deletions:0,commits:[{oid:'proof'}]}]}));
    } else {
      const name=path.join(dir,fs.readdirSync(dir).find(name=>name.startsWith('phase-'+key+'-')));
      fs.writeFileSync(name,fs.readFileSync(name,'utf8').replace(/^(#.*)\\n/,'$1\\n**Closed:** 2026-10-23\\n'));
      const run=(...args)=>cp.execFileSync('git',args,{encoding:'utf8'});
      run('add',name);run('commit','-m','feat(proof): land '+key);run('push','-u','origin',prd.settings.featureBranch);
    }
  `;
  const command = `${JSON.stringify(process.execPath)} -e '${program.replaceAll("'", "'\\''")}'`;
  await setup({ command, delayMs: 250, usage: usage({ hasCredits: false, balance: "0" }) });
  expect(await h.engine.start({ refinementConfirmed: true })).toEqual({ ok: true });
  await waitFor(() => f.calls().some(call => call.method === "turn/start"));
  set({ command, delayMs: 250, usage: usage({ hasCredits: true, balance: "25" }) });
  await h.engine.settled();
  expect(buildSnapshot(h.engine).feature.state).toBe("complete");
  const sessions = ["1", "2b", "3", "pr"].map(key => h.engine.latestSession(key)!);
  expect(sessions.every(session => session.agentId === "codex")).toBe(true);
  expect(f.calls().filter(call => call.method === "turn/start")).toHaveLength(4);
  // The later launches read the reloaded balance, and still needed nothing from the person.
  expect(h.engine.record.billing?.lastLaunch?.codex).toMatchObject({ route: "subscription", approved: true, credits: [{ balance: "25", hasCredits: true }], spending: { permitted: true, charges: [{ required: "subscription", route: "ChatGPT personal credits" }] } });
  expect(h.engine.record.billing?.spending?.decisions ?? []).toEqual([]);
  expect(h.engine.record.billing?.hold).toBeUndefined();
});

// Catches a Codex run starting a conversation for a phase cancelled in its plan (Kiln Home Next Step AC-READ-01, AC-WORK-01).
it("starts no Codex conversation for a cancelled leaf, and builds the eligible ones through to the pull request", async () => {
  const files = prdDirectoryFiles();
  await setup({}, {}, { ...files, "phase-2b-store-credit.md": files["phase-2b-store-credit.md"]!.replace(/^(# Phase .*\n)/, "$1**Cancelled:** 2026-12-01 — store credit dropped\n") });
  const program = `
    const fs=require('node:fs'), path=require('node:path'), cp=require('node:child_process');
    const fixture=JSON.parse(fs.readFileSync(process.env.KILN_CODEX_WORK_FIXTURE,'utf8'));
    const prd=JSON.parse(fs.readFileSync(path.join(fixture.stateDirectory,'prd.json'),'utf8'));
    const [key]=Object.entries(prd.phases).reverse().find(([key,facts])=>facts.sessionIds.length && !facts.doneAt);
    const dir='docs/prds/customer-returns';
    if(key==='pr') {
      fs.writeFileSync(process.env.KILN_STANDIN_GH_STATE,JSON.stringify({pulls:[{repo:'acme/acme-shop',number:220,title:'Codex workflow',url:'https://github.com/acme/acme-shop/pull/220',isDraft:false,isCrossRepository:false,headRefName:prd.settings.featureBranch,baseRefName:'develop',additions:4,deletions:0,commits:[{oid:'proof'}]}]}));
    } else {
      const file=path.join(dir,fs.readdirSync(dir).find(name=>name.startsWith('phase-'+key+'-')));
      fs.writeFileSync(file,fs.readFileSync(file,'utf8').replace(/^(#.*)\\n/,'$1\\n**Closed:** 2026-10-23\\n'));
      const run=(...args)=>cp.execFileSync('git',args,{encoding:'utf8'});
      run('add',file);run('commit','-m','feat(proof): land '+key);run('push','-u','origin',prd.settings.featureBranch);
    }
  `;
  set({ command: `${JSON.stringify(process.execPath)} -e '${program.replaceAll("'", "'\\''")}'`, delayMs: 250 });
  expect(await h.engine.start({ refinementConfirmed: true })).toEqual({ ok: true });
  await h.engine.settled();
  expect(buildSnapshot(h.engine).feature.state).toBe("complete");
  expect(h.engine.latestSession("2b")).toBeUndefined();
  expect(["1", "3", "pr"].map(key => h.engine.latestSession(key)?.agentId)).toEqual(["codex", "codex", "codex"]);
  expect(f.calls().filter(call => call.method === "turn/start")).toHaveLength(3);
  expect(h.claudeCalls()).toEqual([]);
});
