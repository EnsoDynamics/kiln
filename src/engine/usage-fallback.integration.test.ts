// The usage fallback (Kiln Phase Model Tiers, Phase 4: AC-FALLBACK-02 to AC-FALLBACK-04, with
// AC-PICK-06 and AC-PICK-07 for the fallback), through the engine against real Git with the
// stand-in claude, the Codex work stand-in and a Claude account reader whose reading the test
// sets: the usage reading is supplied at the reader's boundary, since an account can't be brought
// to the threshold on demand, and the session the decision names runs for real on the stand-ins.

import { installCursorPicker } from "../test-support/cursor-picker-fixture.js";
import { mkdirSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { claudeAttemptSettled } from "../session/claude-session.js";
import { createHarness, landingSession, pullRequestSession, waitFor, type Harness, type HarnessOptions, type ScenarioSession } from "../test-support/engine-harness.js";
import { codexWorkFixture } from "../test-support/codex-work-fixture.js";
import { prdDirectoryFiles } from "../test-support/fixture-documents.js";
import { reviewCodexFixtureWarning, writeModelDefaults, writeSettings } from "../test-support/model-choices.js";
import { failingLaunches, IDENTITY_FAILURE } from "../test-support/launch-failures.js";
import { saveSettings } from "../models/model-defaults-edit.js";
import { recoveryRequest } from "../test-support/phase-recovery-request.js";
import { question, submit } from "../test-support/stopped-run.js";
import { ScriptedClaude, signedIn, usageRow, type ScriptedReading } from "../test-support/scripted-claude.js";
import type { AccountView } from "../account/claude-account.js";
import type { ClaudeInfoSource } from "../account/claude-info.js";
import { prdTreeAtHead } from "./worktree-setup.js";
import { Engine, type EngineOptions } from "./engine.js";
import { readPlanAt, recordedPlan } from "./plan-reading.js";
import { buildSnapshot, type PhaseView } from "./snapshot.js";
import { claudeCommand, codexCommand } from "./terminal-commands.js";
import { accountFacts, cacheSnapshot, handoffProjection, inspectionSnapshot, statusProjection } from "../control/projection.js";
import { readHistory } from "../control/history.js";
import { readWork } from "../control/private-state.js";
import { sessionDirectory, writePrdRecord, writeSessionRecord } from "../state/records.js";
import { fallbackStory } from "../../view/src/lib/models.js";
import { stateRoot } from "../state/state-files.js";

let harness: Harness | undefined;
let codex: ReturnType<typeof codexWorkFixture> | undefined;
afterEach(async () => { await harness?.cleanup(); harness = undefined; await codex?.sandbox.cleanup(); codex = undefined; });

const DIRECTORY = "docs/prds/customer-returns";

/** A Claude account reader that answers every reading at once with the reading the test set last. */
class SetClaude implements ClaudeInfoSource {
  account: AccountView | undefined;
  refreshModels?: () => Promise<void>;
  models: ClaudeInfoSource["models"] = new ScriptedClaude(() => new Date()).models;
  modelListError: string | undefined;
  asked = 0;
  private readonly listeners = new Set<() => void>();
  constructor(public reading: ScriptedReading) {}
  refreshAccount(): Promise<void> {
    this.asked++;
    const startedAt = new Date().toISOString();
    return new Promise(resolve => setImmediate(() => {
      const updatedAt = new Date().toISOString();
      this.account = { limits: [], ...this.reading, startedAt, updatedAt, limitsObservedAt: updatedAt };
      for (const listener of this.listeners) listener();
      resolve();
    }));
  }
  onChange(listener: () => void): () => void { this.listeners.add(listener); return () => this.listeners.delete(listener); }
}

/** Codex's usage reading with one counted window at this percent. */
const codexUsage = (percent: number) => ({ accountId: "proof-account", ordinaryUsageAllowed: true, rateLimits: {}, rateLimitsByLimitId: { codex: { limitId: "codex", primary: { usedPercent: percent, windowDurationMins: 300 } } } });

async function fixture(sessions: ScenarioSession[], claude: ClaudeInfoSource, options: { withCodex?: boolean; codexPercent?: number; codexSkills?: string[]; missingSkills?: string[]; engineOptions?: Partial<EngineOptions>; harness?: Pick<HarnessOptions, "extraFolders" | "preflight" | "files"> } = {}): Promise<Harness> {
  harness = await createHarness({ sessions, files: prdDirectoryFiles(), ...options.harness, engineOptions: { claude, ...options.engineOptions } });
  const h = harness;
  if (options.withCodex) {
    codex = codexWorkFixture();
    Object.assign(h.tools, { codex: codex.options.executable });
    codex.configureEnvironment(h.env);
    codex.set({ dynamicRecord: true, stateDirectory: h.stateDirectory, usage: codexUsage(options.codexPercent ?? 10), missingSkills: options.missingSkills, ...(options.codexSkills ? { additionalSkills: options.codexSkills } : {}) });
    h.engine.close();
    const prdTree = await prdTreeAtHead({ git: h.tools.git, env: h.env }, h.repository, h.engine.paths.prdDirectoryFromRoot);
    h.engine = new Engine({ prdTree: prdTree!, paths: h.engine.paths, record: h.engine.record, tools: h.tools, env: h.env, stateDirectory: h.stateDirectory, originRetryMs: 0, sleepReader: { next: async () => [] }, onTerminal: (event) => h.events.push(event), claude, ...options.engineOptions });
  }
  const read = readPlanAt(h.repository, DIRECTORY);
  if (!read.ok) throw new Error(read.problem);
  h.engine.record.plan = recordedPlan(read.plan);
  h.engine.modelChoicesChanged();
  await h.engine.refreshAgents();
  await waitFor(() => !h.engine.readers.claude_code.state.pending && (!options.withCodex || !h.engine.readers.codex.state.pending));
  if (options.withCodex) await reviewCodexFixtureWarning(h.engine, h.env);
  return h;
}

async function applyChoices(engine: Engine) {
  engine.modelChoicesChanged();
  await engine.refreshBilling();
}

const row = (engine: Engine, id: string): PhaseView => { const snapshot = buildSnapshot(engine); return [...(snapshot.activities ?? []), ...snapshot.phases].find(one => one.id === id)!; };
const weekly = (percent: number) => signedIn([usageRow("session", 20), usageRow("weekly_all", percent)]);

describe("Kiln decides only as it launches an activity that hasn't started (AC-FALLBACK-02, AC-FALLBACK-03)", () => {
  it.each([
    ["available", undefined],
    ["fallback", undefined],
    ["fallback off", undefined],
    ["unreadable", "Couldn’t load Claude Code’s models"],
    ["missing Opus", "Claude Code doesn't offer Opus on this account."],
  ] as const)("checks the new list after an account switch during launch (%s)", async (outcome, problem) => {
    const claude = new SetClaude(weekly(20));
    const fallback = outcome === "fallback";
    const h = await fixture([landingSession("src/one.txt")], claude, { withCodex: fallback, codexPercent: 99 });
    const opus = { agentId: "claude_code" as const, family: "opus", effort: "medium" };
    writeModelDefaults(h.env, fallback ? { standard: { first: { agentId: "codex", family: "sol", effort: "high" }, fallback: opus } } : {}, { enabled: outcome !== "fallback off", threshold: 95 });
    await applyChoices(h.engine);
    // With thresholds the first list wins the race. Without them the readiness check sees
    // the account first. In both cases the replacement list arrives on a later turn.
    claude.reading = { ...weekly(20), orgId: "other-org" };
    const auth = join(h.sandbox.root, "new-account.json");
    writeFileSync(auth, JSON.stringify({ loggedIn: true, authMethod: "claude.ai", apiProvider: "firstParty", orgId: claude.reading.orgId, email: claude.reading.email, subscriptionType: "max" }));
    const original = claude.models!;
    let replaced = false;
    claude.refreshModels = async () => {
      if (claude.account?.orgId !== claude.reading.orgId) {
        if (outcome === "fallback off") await new Promise<void>(resolve => setImmediate(resolve));
        return;
      }
      await new Promise<void>(resolve => setImmediate(resolve));
      h.env.KILN_STANDIN_ACCOUNT = auth;
      replaced = true;
      if (outcome === "unreadable") {
        claude.models = undefined;
        claude.modelListError = "Couldn’t load Claude Code’s models: timed out after 30 seconds";
      } else if (outcome === "missing Opus") claude.models = original.filter(model => model.value !== "opus");
    };
    const stops = new Set<string>();
    h.engine.onChange(() => {
      const stop = h.engine.record.phases["1"]?.stop;
      if (stop) stops.add(stop.kind);
    });
    expect(await h.engine.start({ refinementConfirmed: true })).toEqual({ ok: true });
    await waitFor(() => h.engine.isPhaseDone("1") || h.engine.stoppedPhaseKey() !== undefined);
    expect(claude.account?.orgId).toBe(claude.reading.orgId);
    expect(replaced).toBe(true);
    if (problem) {
      expect([...stops]).toEqual(["selection"]);
      expect(h.engine.record.phases["1"]?.stop?.checks[0]?.facts[0]).toContain(problem);
      expect(h.engine.record.phases["1"]?.sessionIds).toEqual([]);
      return;
    }
    expect([...stops], JSON.stringify(h.engine.latestSession("1")?.launch)).toEqual([]);
    expect(h.engine.startedSessionOf("1")).toMatchObject({ agentId: "claude_code", model: "opus" });
    if (fallback) expect(h.engine.startedSessionOf("1")?.launch?.fallback?.used).toBe(true);
    expect(h.engine.isPhaseDone("1")).toBe(true);
  });

  it("launches on the fallback when the first choice's account reads at or above the threshold, says so, and decides again for the next launch", async () => {
    const claude = new SetClaude(weekly(97));
    const h = await fixture([landingSession("src/three.txt")], claude, { withCodex: true });
    writeModelDefaults(h.env, {}, { enabled: true, threshold: 95 });
    await applyChoices(h.engine);
    // The heads-up before Start: Phase 1 would launch on its fallback on the latest readings (AC-FALLBACK-04).
    expect(h.engine.headsUp()).toMatchObject({ key: "1", forecast: { choice: { agentId: "codex", model: "gpt-6.1-sol", effort: "high" }, limit: { agent: "Claude Code", label: "Weekly", percent: 97 }, threshold: 95 } });
    // The decision reads usage for the launch itself: a scheduled reading at 97% is replaced by the fresh one.
    claude.reading = weekly(98);
    const asked = claude.asked;

    await h.engine.start({ refinementConfirmed: true });
    await waitFor(() => h.engine.startedSessionOf("1") !== undefined || h.engine.stoppedPhaseKey() !== undefined);
    const first = h.engine.sessionRecord("1", h.engine.record.phases["1"]!.sessionIds[0]!)!;
    // The phase launched on Codex · GPT Sol · high, with the decision saved on the session before its process started.
    expect(first).toMatchObject({ agentId: "codex", model: "gpt-6.1-sol", effort: "high", launch: { from: "model_defaults", fallback: { used: true, limit: { agentId: "claude_code", label: "Weekly", percent: 98 }, threshold: 95, first: { agentId: "claude_code", model: "opus", effort: "medium" } } } });
    expect(claude.asked).toBeGreaterThan(asked);
    expect(first.runs[0]?.codex?.firstResponseAt).toBeDefined();
    expect(h.engine.startedSessionOf("1")?.sessionId).toBe(first.sessionId);
    // No Claude Code session ran for it.
    expect(h.claudeCalls().filter(call => call.args.includes("--model"))).toEqual([]);
    // The terminal printed one line as it started on the fallback.
    const lines = h.events.filter(event => event.kind === "message" && event.text.includes("started on the fallback"));
    expect(lines).toEqual([{ kind: "message", text: expect.stringMatching(/^Phase 1 started on the fallback \(Fallback 1\), Codex · GPT-6\.1-Sol · high: Claude Code's Weekly read 98%, at or above the 95% threshold, so it didn't start on Claude Code · Opus 5\.5 · medium\. It finishes on Codex\.$/) }]);
    // Its row shows Running on, then Ran on, with the fallback's choice and the Fallback tag; its phase detail keeps the facts.
    const shown = row(h.engine, "1");
    expect(shown.model).toMatchObject({ choice: { agent: "Codex", model: "gpt-6.1-sol", effort: "high" }, fallback: { used: true, limit: { agent: "Claude Code", label: "Weekly", percent: 98 }, threshold: 95, first: { agent: "Claude Code", modelName: "Opus 5.5", effort: "medium" }, from: "model_defaults" } });
    expect(["running_on", "ran_on"]).toContain(shown.model?.state);
    expect(shown.details?.fallback).toMatchObject({ used: true, threshold: 95, limit: { agent: "Claude Code", label: "Weekly", percent: 98 }, first: { agent: "Claude Code", modelName: "Opus 5.5" } });

    // Phase 1 stopped at Needs you (the stand-in doesn't close it). Having started, it keeps the fallback's choice whatever the readings (AC-PICK-04).
    await h.engine.settled();
    expect(h.engine.stoppedPhaseKey()).toBe("1");
    // The stopped session's facts name what it started on, with no place to change it (AC-PICK-06).
    expect(buildSnapshot(h.engine).needsYou?.choiceSource).toBe("Started on Codex · GPT-6.1-Sol · high, which it finishes on.");
    // A launch check failing for a later session of it (a carry-on or Start again) names what it started on, and no place to change it.
    const launchStopFact = (h.engine as unknown as { launchStopFact(key: string, message: string): string }).launchStopFact.bind(h.engine);
    expect(launchStopFact("1", "Codex isn't signed in. Run codex login.")).toBe("Codex isn't signed in. Run codex login. It started on Codex · GPT-6.1-Sol · high, which it finishes on.");
    claude.reading = weekly(40);
    await claude.refreshAccount();
    expect(h.engine.launchChoice("1")).toMatchObject({ agentId: "codex", model: "gpt-6.1-sol" });
    // The next activity decides on its own: no heads-up while Claude Code is under the threshold, and one on Phase 2b once it isn't.
    expect(h.engine.headsUp()).toBeUndefined();
    claude.reading = weekly(96);
    await claude.refreshAccount();
    expect(h.engine.headsUp()).toMatchObject({ key: "2b", forecast: { choice: { agentId: "codex" }, limit: { percent: 96 } } });
    expect(row(h.engine, "2b").model?.forecast).toMatchObject({ choice: { agent: "Codex" }, threshold: 95 });
    expect(row(h.engine, "1").model?.forecast).toBeUndefined();
    expect(row(h.engine, "1").model?.fallback?.used).toBe(true);
  });

  it("stays on the first choice when the fallback can't take it, and the row says why while the activity is current", async () => {
    const claude = new SetClaude(weekly(97));
    // Codex isn't installed: the fallback's launch checks fail.
    const h = await fixture([landingSession("src/one.txt")], claude);
    writeModelDefaults(h.env, {}, { enabled: true, threshold: 95 });
    await applyChoices(h.engine);
    expect(h.engine.headsUp()).toBeUndefined();
    await h.engine.start({ refinementConfirmed: true });
    await waitFor(() => h.engine.isPhaseDone("1") || h.engine.stoppedPhaseKey() !== undefined);
    const session = h.engine.sessionRecord("1", h.engine.record.phases["1"]!.sessionIds[0]!)!;
    expect(session).toMatchObject({ agentId: "claude_code", model: "opus", launch: { from: "model_defaults", fallback: { used: false, limit: { agentId: "claude_code", label: "Weekly", percent: 97 }, threshold: 95, reason: expect.stringContaining("Codex is not on PATH") } } });
    expect(h.events.some(event => event.kind === "message" && event.text.includes("started on the fallback"))).toBe(false);
    // Once finished, its row drops the note and its phase detail keeps it.
    await waitFor(() => h.engine.isPhaseDone("1"));
    const done = row(h.engine, "1");
    expect(done.model?.state).toBe("ran_on");
    expect(done.model?.fallback).toBeUndefined();
    expect(done.details?.fallback).toMatchObject({ used: false, reason: expect.stringContaining("Codex is not on PATH") });
  });

  it("reads nothing and launches on the first choice with the switch off, whatever the usage", async () => {
    const claude = new SetClaude(weekly(99));
    const h = await fixture([landingSession("src/one.txt")], claude, { withCodex: true });
    writeModelDefaults(h.env, {}, { enabled: false, threshold: 95 });
    await applyChoices(h.engine);
    expect(h.engine.headsUp()).toBeUndefined();
    await h.engine.start({ refinementConfirmed: true });
    await waitFor(() => h.engine.isPhaseDone("1") || h.engine.stoppedPhaseKey() !== undefined);
    const session = h.engine.sessionRecord("1", h.engine.record.phases["1"]!.sessionIds[0]!)!;
    expect(session).toMatchObject({ agentId: "claude_code", model: "opus", launch: { from: "model_defaults" } });
    expect(session.launch?.fallback).toBeUndefined();
  });

  it("never sends a first choice that can't be used to the fallback: the selection stop applies (AC-PICK-06)", async () => {
    const claude = new SetClaude(weekly(99));
    const h = await fixture([landingSession("src/one.txt")], claude, { withCodex: true });
    writeModelDefaults(h.env, { standard: { first: { agentId: "claude_code", family: "opus", effort: "ultra" } } }, { enabled: true, threshold: 95 });
    await applyChoices(h.engine);
    expect(h.engine.headsUp()).toBeUndefined();
    h.engine.record.startedAt = new Date().toISOString();
    h.engine.record.executionId ??= "fallback-selection-proof";
    await (h.engine as unknown as { launchReadiness(key: string): Promise<boolean> }).launchReadiness("1");
    expect(h.engine.record.phases["1"]?.stop).toMatchObject({ kind: "selection" });
    expect(codex!.calls().some(call => call.method === "thread/start")).toBe(false);
  });

  it("uses the fallback's own reading: at or above the threshold there, the launch stays on the first choice", async () => {
    const claude = new SetClaude(weekly(97));
    const h = await fixture([landingSession("src/one.txt")], claude, { withCodex: true, codexPercent: 96 });
    writeModelDefaults(h.env, {}, { enabled: true, threshold: 95 });
    await applyChoices(h.engine);
    expect(h.engine.headsUp()).toBeUndefined();
    await h.engine.start({ refinementConfirmed: true });
    await waitFor(() => h.engine.isPhaseDone("1") || h.engine.stoppedPhaseKey() !== undefined);
    const session = h.engine.sessionRecord("1", h.engine.record.phases["1"]!.sessionIds[0]!)!;
    expect(session).toMatchObject({ agentId: "claude_code", launch: { fallback: { used: false, reason: "Fallback 1 (GPT-6.1-Sol): Codex's codex · primary read 96%, at or above the 95% threshold." } } });
  });
});

describe("recovery after a quota exit with incomplete pre-work evidence", () => {
  it("retains the same attempt when a later reading crosses the threshold", async () => {
    const claude = new SetClaude(signedIn([usageRow("session", 40)]));
    const refused: ScenarioSession = { actions: [{ refuse: { rateLimitType: "five_hour", resetsAt: Math.floor(Date.now() / 1000) + 3_600 } }, { exit: 1 }] };
    const h = await fixture([refused], claude, { withCodex: true });
    writeModelDefaults(h.env, {}, { enabled: true, threshold: 95 });
    await applyChoices(h.engine);
    await h.engine.start({ refinementConfirmed: true }); await h.engine.settled();
    const first = h.engine.latestSession("1")!;
    expect(first.runs[0]?.limitRefusal).toBeDefined();
    expect(first.runs[0]?.preWorkRefusal).toBeUndefined();
    claude.reading = signedIn([usageRow("session", 100)]);
    await claude.refreshAccount(); await h.engine.settled();
    expect(h.engine.waitingPhaseKey()).toBe("1");
    expect(h.engine.record.phases["1"]!.sessionIds).toEqual([first.sessionId]);
    // This attempt keeps its account; the phase after it would start on the fallback (Kiln Follow Your Run UI AC-PLAN-02).
    expect(h.engine.headsUp()).toMatchObject({ key: "2b", forecast: { choice: { agentId: "codex" } } });
    expect(codex!.calls().filter(call => call.method === "turn/start")).toHaveLength(0);
  });

  it("resumes the original conversation on a reply even after the threshold changes", async () => {
    const claude = new SetClaude(weekly(20));
    const refused: ScenarioSession = { actions: [{ refuse: { rateLimitType: "five_hour" } }, { exit: 1 }] };
    const h = await fixture([refused, { actions: [{ text: "Received the reply." }, { exit: 0 }] }], claude, { withCodex: true });
    expect(await h.engine.changeSettings({ resumeAfterUsageLimit: false })).toEqual({ ok: true });
    writeModelDefaults(h.env, {}, { enabled: true, threshold: 95 });
    await applyChoices(h.engine);
    await h.engine.start({ refinementConfirmed: true }); await h.engine.settled();
    const session = h.engine.latestSession("1")!;
    claude.reading = weekly(98);
    await claude.refreshAccount();
    // This attempt keeps its account; the phase after it would start on the fallback (Kiln Follow Your Run UI AC-PLAN-02).
    expect(h.engine.headsUp()).toMatchObject({ key: "2b", forecast: { choice: { agentId: "codex" } } });
    cacheSnapshot(h.engine, inspectionSnapshot(h.engine));
    writeSettings(h.env, { mode: "one_model", oneModel: { agentId: "codex", family: "sol", effort: "high" } });
    const offline = await handoffProjection(readWork(stateRoot(h.env), h.stateDirectory), session.sessionId, h.env);
    expect(offline.data).toMatchObject({ resume_command: expect.stringContaining(session.sessionId) });
    h.engine.modelChoicesChanged();
    expect(await h.engine.resume({ ...recoveryRequest(h.engine), note: "Carry on." })).toMatchObject({ ok: true });
    await h.engine.settled();
    expect(h.engine.record.phases["1"]!.sessionIds).toEqual([session.sessionId]);
    expect(h.engine.latestSession("1")!.runs).toHaveLength(2);
    expect(codex!.calls().filter(call => call.method === "turn/start")).toHaveLength(0);
  });
});

describe("a Codex first choice falls back to Claude Code (AC-FALLBACK-02, AC-FALLBACK-03, AC-PICK-06)", () => {
  const CODEX_FIRST = { standard: { first: { agentId: "codex" as const, family: "sol", effort: "high" }, fallback: { agentId: "claude_code" as const, family: "sonnet", effort: "high" } } };
  const blocked = { accountId: "proof-account", ordinaryUsageAllowed: false, rateLimits: {}, rateLimitsByLimitId: { codex: { limitId: "codex", primary: { usedPercent: 10, windowDurationMins: 300 } } } };

  it("treats Codex's ordinary-usage block as at the threshold and starts on Claude Code, which reads Ran on with the Fallback tag", async () => {
    const claude = new SetClaude(weekly(20));
    const h = await fixture([landingSession("src/one.txt")], claude, { withCodex: true });
    codex!.set({ dynamicRecord: true, stateDirectory: h.stateDirectory, usage: blocked });
    writeModelDefaults(h.env, CODEX_FIRST, { enabled: true, threshold: 95 });
    await applyChoices(h.engine);
    await h.engine.refreshAgents();
    await h.engine.start({ refinementConfirmed: true });
    await waitFor(() => h.engine.isPhaseDone("1") || h.engine.stoppedPhaseKey() !== undefined);
    const session = h.engine.sessionRecord("1", h.engine.record.phases["1"]!.sessionIds[0]!)!;
    expect(session).toMatchObject({ agentId: "claude_code", model: "sonnet", launch: { fallback: { used: true, limit: { agentId: "codex", label: "ordinary usage blocked" }, threshold: 95, first: { agentId: "codex", model: "gpt-6.1-sol" } } } });
    expect(session.launch!.fallback!.limit!.percent).toBeUndefined();
    expect(codex!.calls().some(call => call.method === "thread/start")).toBe(false);
    expect(h.engine.isPhaseDone("1")).toBe(true);
    expect(row(h.engine, "1").model).toMatchObject({ state: "ran_on", choice: { agent: "Claude Code" }, fallback: { used: true, limit: { agent: "Codex", label: "ordinary usage blocked" } } });
    expect(h.events.filter(event => event.kind === "message" && event.text.startsWith("Phase 1 started on the fallback"))).toEqual([{ kind: "message", text: "Phase 1 started on the fallback (Fallback 1), Claude Code · Sonnet 5.5 · high: Codex: ordinary usage blocked, so it didn't start on Codex · GPT-6.1-Sol · high. It finishes on Claude Code." }]);
  });

  it("stops a launch on the fallback refused before any response, naming the fallback as where its choice came from, and prints no start line", async () => {
    const claude = new SetClaude(weekly(20));
    const refused: ScenarioSession = { actions: [{ refuse: { rateLimitType: "five_hour", resetsAt: Math.floor(Date.now() / 1000) + 3_600 } }, { exit: 1 }] };
    const h = await fixture([refused], claude, { withCodex: true });
    codex!.set({ dynamicRecord: true, stateDirectory: h.stateDirectory, usage: blocked });
    expect(await h.engine.changeSettings({ resumeAfterUsageLimit: false })).toEqual({ ok: true });
    writeModelDefaults(h.env, CODEX_FIRST, { enabled: true, threshold: 95 });
    await applyChoices(h.engine);
    await h.engine.refreshAgents();
    await h.engine.start({ refinementConfirmed: true }); await h.engine.settled();
    expect(h.engine.stoppedPhaseKey()).toBe("1");
    expect(h.engine.startedSessionOf("1")).toBeUndefined();
    expect(h.engine.latestSession("1")).toMatchObject({ agentId: "claude_code", launch: { fallback: { used: true } } });
    expect(buildSnapshot(h.engine).needsYou?.choiceSource).toBe("The fallback, from the Standard row's Fallback column in Model defaults. Change it in Model defaults.");
    // The stop also carries the fallback's agent, model and effort, which its Needs you line names.
    expect(buildSnapshot(h.engine).needsYou).toMatchObject({ agent: "Claude Code", model: h.engine.latestSession("1")!.modelDisplayName, effort: "high" });
    expect(h.engine.latestSession("1")).toMatchObject({ model: "sonnet" });
    expect(h.events.some(event => event.kind === "message" && event.text.includes("started on the fallback"))).toBe(false);
    // The phase goes on in the conversation the refused launch opened, so the row keeps showing its agent, and Change says why it can't (Kiln Follow Your Run UI AC-PLAN-02).
    expect(row(h.engine, "1").model).toMatchObject({ state: "will_run_on", choice: { agentId: "claude_code" }, change: { available: false, reason: expect.stringContaining("goes on in the conversation Kiln already opened") } });
  });
});

describe("a fallback whose launch check fails after the decision (AC-PICK-06, \"found at launch\")", () => {
  it("stops naming the check, that the choice was the fallback, where it came from and where to change it", async () => {
    const claude = new SetClaude(weekly(97));
    const h = await fixture([landingSession("src/one.txt")], claude, { withCodex: true });
    writeModelDefaults(h.env, {}, { enabled: true, threshold: 95 });
    await applyChoices(h.engine);
    // The decision's own checks pass; the check just before the launch then fails on the fallback's agent,
    // as when Codex signs out between the two. Only that later check is replaced, and only for the decided fallback.
    const engine = h.engine as unknown as { selectionIssue(key: string | undefined, ignorePending?: boolean): string | undefined; decisions: Map<string, { choice: { agentId: string } }> };
    const original = engine.selectionIssue.bind(h.engine);
    engine.selectionIssue = (key, ignorePending) => key !== undefined && engine.decisions.get(key)?.choice.agentId === "codex" ? "Codex isn't signed in. Run codex login." : original(key, ignorePending);
    await h.engine.start({ refinementConfirmed: true }); await h.engine.settled();
    expect(h.engine.stoppedPhaseKey()).toBe("1");
    expect(h.engine.latestSession("1")).toBeUndefined();
    const facts = buildSnapshot(h.engine).needsYou!.checks.flatMap(check => check.facts.map(fact => typeof fact === "string" ? fact : (fact as { text: string }).text));
    expect(facts).toContain("Codex isn't signed in. Run codex login. This launch was on Codex · GPT-6.1-Sol · high. Chosen from: The fallback, from the Standard row's Fallback column in Model defaults. Change it in Model defaults.");
    expect(codex!.calls().some(call => call.method === "thread/start")).toBe(false);
    expect(h.claudeCalls()).toEqual([]);
    // Check again launches again: the decision names the fallback once more and the same check fails, so the stop names it again.
    await h.engine.checkAgain(recoveryRequest(h.engine, "verify")).catch(() => undefined); await h.engine.settled();
    expect(h.engine.stoppedPhaseKey()).toBe("1");
    expect(stopFacts(h.engine)).toContain("Codex isn't signed in. Run codex login. This launch was on Codex · GPT-6.1-Sol · high. Chosen from: The fallback, from the Standard row's Fallback column in Model defaults. Change it in Model defaults.");
    // Once the PRD has models of its own, a change is made on its Models tab, wherever the stop says so (Kiln Follow Your Run UI AC-MODELS-06).
    expect(saveSettings(h.engine.settingsPaths, "this_prd", { fallback: { use: "everything" } }, h.engine.modelContext.lists)).toMatchObject({ ok: true });
    h.engine.modelChoicesChanged();
    const now = "The fallback, from the Standard row's Fallback column in Model defaults. Change it on this PRD's Models tab.";
    expect(stopFacts(h.engine)).toContain(`Codex isn't signed in. Run codex login. This launch was on Codex · GPT-6.1-Sol · high. Chosen from: ${now}`);
    expect(h.engine.launchSourceOf("1", { from: "model_defaults", fallback: { used: true } } as never)).toBe(now);
  });

  it("names the first choice at a launch on it, and at a Check again that still fails, its next launch's choice", async () => {
    const claude = new SetClaude(weekly(20));
    const h = await fixture([landingSession("src/one.txt")], claude);
    const engine = h.engine as unknown as { selectionIssue(key: string | undefined, ignorePending?: boolean): string | undefined };
    const original = engine.selectionIssue.bind(h.engine);
    // Claude Code signs out after the readiness checks Start ran; only the check at launch, and at Check again, sees it.
    let signedOut = false;
    engine.selectionIssue = (key, ignorePending) => signedOut && key === "1" ? "Claude Code isn't signed in. Run claude auth login." : original(key, ignorePending);
    expect(await h.engine.start({ refinementConfirmed: true })).toMatchObject({ ok: true });
    signedOut = true;
    await h.engine.settled();
    expect(h.engine.stoppedPhaseKey()).toBe("1");
    expect(stopFacts(h.engine)).toContain("Claude Code isn't signed in. Run claude auth login. This launch was on Claude Code · Opus 5.5 · medium. Chosen from: Model defaults. Change it in Model defaults, or on its row in the plan.");
    await h.engine.checkAgain(recoveryRequest(h.engine, "verify")).catch(() => undefined); await h.engine.settled();
    expect(stopFacts(h.engine)).toContain("Claude Code isn't signed in. Run claude auth login. Its next launch runs on Claude Code · Opus 5.5 · medium. Chosen from: Model defaults. Change it in Model defaults, or on its row in the plan.");
    expect(h.claudeCalls()).toEqual([]);
  });
});

describe("a launch again on an activity that hasn't started, whose choice can't be used (AC-PICK-06, \"known before launch\")", () => {
  /** Phase 1's first session ended before any conversation began, then Model defaults moved to a model Claude Code doesn't offer. */
  async function stoppedThenUnusable() {
    const claude = new SetClaude(weekly(20));
    const h = await fixture([{ noInit: true, actions: [] }, landingSession("src/one.txt")], claude);
    expect(await h.engine.start({ refinementConfirmed: true })).toMatchObject({ ok: true }); await h.engine.settled();
    expect(h.engine.stoppedPhaseKey()).toBe("1");
    expect(h.engine.startedSessionOf("1")).toBeUndefined();
    expect(h.engine.startAgainControl()).toMatchObject({ offered: true, available: true });
    writeModelDefaults(h.env, { standard: { first: { agentId: "claude_code", family: "mythos", effort: "high" } } });
    await applyChoices(h.engine);
    return h;
  }
  const MYTHOS_STOP = /^Phase 1 runs on Claude Code · Mythos · high from Model defaults \(Standard row\): .* Change the Standard row in Model defaults\.$/;

  it("Start again stops on the selection stop naming the choice, and nothing launches until the choice is one the agent offers", async () => {
    const h = await stoppedThenUnusable();
    expect(await h.engine.startAgain()).toMatchObject({ ok: true }); await h.engine.settled();
    expect(h.engine.record.phases["1"]!.stop).toMatchObject({ kind: "selection", checks: [{ name: "Agent selection and readiness", passed: false }] });
    expect(stopFacts(h.engine)).toEqual([expect.stringMatching(MYTHOS_STOP)]);
    expect(buildSnapshot(h.engine).needsYou).toMatchObject({ phaseId: "1" });
    expect(h.engine.current).toBeUndefined();
    expect(h.claudeCalls()).toHaveLength(1);
    // Back on a model the agent offers, Check again resolves again and the run launches it.
    writeModelDefaults(h.env, {});
    await applyChoices(h.engine);
    expect(await h.engine.checkAgain(recoveryRequest(h.engine, "verify"))).toMatchObject({ ok: true });
    await waitFor(() => h.engine.isPhaseDone("1")); await h.engine.settled();
    expect(h.engine.record.phases["1"]!.sessionIds).toHaveLength(2);
  });

  it("Send reply & continue stops on the selection stop naming the choice, and the reply launches nothing", async () => {
    const claude = new SetClaude(weekly(20));
    // Phase 1's session reported init, then exited before any response, and kept no transcript to reopen.
    const h = await fixture([{ noTranscript: true, actions: [{ exit: 1 }] }, landingSession("src/one.txt")], claude);
    await h.engine.start({ refinementConfirmed: true }); await h.engine.settled();
    expect(h.engine.stoppedPhaseKey()).toBe("1");
    expect(h.engine.startedSessionOf("1")).toBeUndefined();
    expect(h.engine.carryOnControl()).toMatchObject({ offered: true });
    writeModelDefaults(h.env, { standard: { first: { agentId: "claude_code", family: "mythos", effort: "high" } } });
    await applyChoices(h.engine);
    expect(await h.engine.carryOn({ ...recoveryRequest(h.engine), note: "The import is merged now." })).toMatchObject({ ok: true });
    await h.engine.settled();
    expect(h.engine.record.phases["1"]!.stop).toMatchObject({ kind: "selection" });
    expect(stopFacts(h.engine)).toEqual([expect.stringMatching(MYTHOS_STOP)]);
    expect(h.engine.current).toBeUndefined();
    expect(h.claudeCalls()).toHaveLength(1);
  });

  it("Start again through the controller settles its receipt as not started, with the stop naming the choice", async () => {
    const h = await stoppedThenUnusable();
    const id = "start-again-unusable";
    h.engine.commands.submit({ command_id: id, execution_id: h.engine.record.executionId!, status_token: h.engine.controlView().token, action: "start-again", inputs: {} }, "caller", true);
    await h.engine.commands.settled(); await h.engine.settled();
    expect(h.engine.commands.all().find(receipt => receipt.command_id === id)).toMatchObject({ state: "failed", outcome: "dispatch_not_started", reason: stopFacts(h.engine)[0] });
    expect(stopFacts(h.engine)).toEqual([expect.stringMatching(MYTHOS_STOP)]);
    expect(h.claudeCalls()).toHaveLength(1);
  });
});

/** Every fact of the stop's checks, as text. */
function stopFacts(engine: Engine): string[] {
  return buildSnapshot(engine).needsYou!.checks.flatMap(check => check.facts.map(fact => typeof fact === "string" ? fact : (fact as { text: string }).text));
}

describe("an activity that started on the fallback and goes on in a new session (AC-FALLBACK-03)", () => {
  const CODEX_FIRST = { standard: { first: { agentId: "codex" as const, family: "sol", effort: "high" }, fallback: { agentId: "claude_code" as const, family: "sonnet", effort: "high" } } };
  const blocked = { accountId: "proof-account", ordinaryUsageAllowed: false, rateLimits: {}, rateLimitsByLimitId: { codex: { limitId: "codex", primary: { usedPercent: 10, windowDurationMins: 300 } } } };

  it("keeps the card's started-on-the-fallback facts while the carry-on runs, and the Fallback tag once it Ran on", async () => {
    const claude = new SetClaude(weekly(20));
    const stuck: ScenarioSession = { noTranscript: true, actions: [{ text: "Building." }, { write: { path: "src/partial.txt", content: "half\n" } }, { commit: "wip: intake" }, { result: "Blocked: waiting on the import." }] };
    const landing = landingSession("src/one.txt");
    const carryOn: ScenarioSession = { actions: [{ text: "Carrying on." }, { touch: "carry-on-running" }, { sleepFor: 1500 }, ...landing.actions] };
    const h = await fixture([stuck, carryOn], claude, { withCodex: true });
    codex!.set({ dynamicRecord: true, stateDirectory: h.stateDirectory, usage: blocked });
    writeModelDefaults(h.env, CODEX_FIRST, { enabled: true, threshold: 95 });
    await applyChoices(h.engine);
    await h.engine.refreshAgents();
    await h.engine.start({ refinementConfirmed: true }); await h.engine.settled();
    const first = h.engine.startedSessionOf("1")!;
    expect(first).toMatchObject({ agentId: "claude_code", launch: { fallback: { used: true } } });
    expect(buildSnapshot(h.engine).needsYou?.carryOn).toMatchObject({ available: true });
    const view = h.engine.controlView();
    const answer = h.engine.commands.submit({ command_id: "carry-fallback", execution_id: h.engine.record.executionId!, status_token: view.token, action: "carry-on", inputs: { message: "The import is merged." } }, "caller", true);
    expect(answer.ok, JSON.stringify(answer.errors)).toBe(true);
    // While the carry-on session is current, its card still says the activity started on the fallback.
    await waitFor(() => h.engine.current?.session !== undefined && h.engine.current.session.sessionId !== first.sessionId && h.engine.current.processRunning === true);
    const second = h.engine.current!.session!;
    expect(second.launch).toBeUndefined();
    expect(buildSnapshot(h.engine).current?.fallback).toMatchObject({ used: true, threshold: 95, limit: { agent: "Codex", label: "ordinary usage blocked" }, first: { agent: "Codex" } });
    await h.engine.commands.settled(); await h.engine.settled();
    expect(h.engine.isPhaseDone("1")).toBe(true);
    // Its Ran on row, read from the carry-on session, keeps the Fallback tag of the session that started it.
    expect(row(h.engine, "1").model).toMatchObject({ state: "ran_on", choice: { agent: "Claude Code" }, fallback: { used: true, limit: { agent: "Codex", label: "ordinary usage blocked" } } });
  });
});

describe("a first launch Codex refuses (AC-PICK-06, \"found at launch\")", () => {
  it("names the choice, where it came from and where to change it, at the stop and at Check again", async () => {
    const claude = new SetClaude(weekly(20));
    const h = await fixture([landingSession("src/one.txt")], claude, { withCodex: true });
    // Codex answers the launch with another model than the one Kiln asked for: the launch settings check refuses it.
    codex!.set({ dynamicRecord: true, stateDirectory: h.stateDirectory, usage: codexUsage(10), mismatch: true });
    writeModelDefaults(h.env, { standard: { first: { agentId: "codex", family: "sol", effort: "high" }, fallback: { agentId: "claude_code", family: "sonnet", effort: "high" } } });
    await applyChoices(h.engine);
    await h.engine.start({ refinementConfirmed: true }); await h.engine.settled();
    expect(h.engine.stoppedPhaseKey()).toBe("1");
    const stop = buildSnapshot(h.engine).needsYou!;
    expect(stop.checks.map(check => check.name)).toContain("Codex launch settings");
    expect(stopFacts(h.engine)).toEqual(expect.arrayContaining([expect.stringMatching(/ This launch was on Codex · GPT-6\.1-Sol · high\. Chosen from: Model defaults\. Change it in Model defaults, or on its row in the plan\.$/)]));
    expect(h.claudeCalls()).toEqual([]);
    // Check again probes Codex again; still refused, the probe's row names the choice its next launch runs on.
    await h.engine.checkAgain(recoveryRequest(h.engine, "verify")).catch(() => undefined); await h.engine.settled();
    expect(h.engine.stoppedPhaseKey()).toBe("1");
    expect(stopFacts(h.engine)).toEqual(expect.arrayContaining([expect.stringMatching(/ Its next launch runs on Codex · GPT-6\.1-Sol · high\. Chosen from: Model defaults\. Change it in Model defaults, or on its row in the plan\.$/)]));
  });
});

describe("a phase that started on the fallback and whose session split it (AC-FALLBACK-03)", () => {
  it("keeps the fallback facts in its first child's phase detail", async () => {
    const claude = new SetClaude(weekly(20));
    const child = "# Phase 1a: Intake form\n\n## Acceptance criteria covered\nAC-RET-01\n\n## Phase dependencies\nNone.\n";
    const split: ScenarioSession = { actions: [{ text: "Splitting Phase 1." }, { split: [{ id: "1a", slug: "intake-form", title: "Intake form" }, { id: "1b", slug: "intake-email", title: "Intake email" }] }, { write: { path: `${DIRECTORY}/phase-1a-intake-form.md`, content: child } }, { commit: "docs: split phase 1" }, { push: true }, { result: "Split Phase 1; 1a is next." }] };
    const h = await fixture([split], claude, { withCodex: true });
    // Codex's ordinary usage is blocked, so Phase 1, first on Codex, starts on its Claude Code fallback.
    codex!.set({ dynamicRecord: true, stateDirectory: h.stateDirectory, usage: { accountId: "proof-account", ordinaryUsageAllowed: false, rateLimits: {}, rateLimitsByLimitId: { codex: { limitId: "codex", primary: { usedPercent: 10, windowDurationMins: 300 } } } } });
    writeModelDefaults(h.env, { standard: { first: { agentId: "codex", family: "sol", effort: "high" }, fallback: { agentId: "claude_code", family: "sonnet", effort: "high" } } }, { enabled: true, threshold: 95 });
    await applyChoices(h.engine);
    await h.engine.refreshAgents();
    await h.engine.start({ refinementConfirmed: true }); await h.engine.settled();
    expect(h.engine.record.plan?.find(phase => phase.id === "1")?.splitInto).toEqual(["1a", "1b"]);
    expect(h.engine.startedSessionOf("1")).toMatchObject({ agentId: "claude_code", launch: { fallback: { used: true } } });
    // 1a is shown with Phase 1's facts, so its detail keeps what the session that started it decided.
    expect(row(h.engine, "1a").details?.fallback).toMatchObject({ used: true, threshold: 95, limit: { agent: "Codex", label: "ordinary usage blocked" }, first: { agent: "Codex" } });
    // The page finds what Phase 1's Resume meets under the child it shows (Kiln Cursor CLI and Ordered Fallbacks AC-SPEND-04).
    const snapshot = buildSnapshot(h.engine);
    expect(snapshot.needsYou?.phaseId).toBe("1a");
    expect(snapshot.resumes).toContainEqual({ activityKey: "1a", billingPermits: true });
  });
});

describe("a pull request session that started on the fallback (AC-FALLBACK-03)", () => {
  /** A run whose pull request session, first on Codex by the Audits row, starts on its Claude Code fallback because Codex's ordinary usage is blocked. */
  async function fallbackPullRequest(pullRequest: ScenarioSession): Promise<Harness> {
    const claude = new SetClaude(weekly(20));
    const h = await fixture([landingSession("src/one.txt"), landingSession("src/two-b.txt"), landingSession("src/three.txt"), pullRequest], claude, { withCodex: true });
    codex!.set({ dynamicRecord: true, stateDirectory: h.stateDirectory, usage: { accountId: "proof-account", ordinaryUsageAllowed: false, rateLimits: {}, rateLimitsByLimitId: { codex: { limitId: "codex", primary: { usedPercent: 10, windowDurationMins: 300 } } } } });
    writeModelDefaults(h.env, { audits: { first: { agentId: "codex", family: "sol", effort: "high" }, fallback: { agentId: "claude_code", family: "sonnet", effort: "high" } } }, { enabled: true, threshold: 95 });
    await applyChoices(h.engine);
    await h.engine.refreshAgents();
    await h.engine.start({ refinementConfirmed: true }); await h.engine.settled();
    expect(h.engine.startedSessionOf("pr")).toMatchObject({ agentId: "claude_code", launch: { fallback: { used: true } } });
    return h;
  }
  const FACTS = { used: true, threshold: 95, limit: { agent: "Codex", label: "ordinary usage blocked" }, first: { agent: "Codex" } };

  it("keeps the fallback facts in its phase detail once it stopped", async () => {
    const h = await fallbackPullRequest({ actions: [{ result: "I couldn't open the pull request." }] });
    expect(h.engine.stoppedPhaseKey()).toBe("pr");
    const pr = row(h.engine, "pr");
    expect(pr.model).toMatchObject({ state: "running_on", choice: { agent: "Claude Code" }, fallback: { used: true } });
    expect(pr.details?.fallback).toMatchObject(FACTS);
  });

  it("keeps the fallback facts in its phase detail once it finished", async () => {
    const h = await fallbackPullRequest(pullRequestSession());
    expect(h.engine.record.completedAt).toBeDefined();
    const pr = row(h.engine, "pr");
    expect(pr.model).toMatchObject({ state: "ran_on", choice: { agent: "Claude Code" }, fallback: { used: true } });
    expect(pr.details?.fallback).toMatchObject(FACTS);
  });
});

describe("an audit whose skill doesn't resolve on the agent the decision named (AC-PICK-06, \"found at launch\")", () => {
  it("stops naming the decided choice, where it came from and where to change it", async () => {
    const claude = new SetClaude(weekly(20));
    const h = await fixture([], claude, { withCodex: true, missingSkills: ["delivery-audit"] });
    // Let Codex answer from the launch folder. A missing working directory would fail the check itself.
    mkdirSync(h.engine.sessionFolder, { recursive: true });
    // An audit that last ran on Claude Code, now decided onto Codex, where its skill can't be resolved.
    const key = "audit-a1";
    const audit = { activityId: "a1", kind: "delivery_audit", skill: { name: "delivery-audit", path: "/skills/delivery-audit/SKILL.md" } };
    h.engine.record.phases[key] = { sessionIds: ["s1"] } as unknown as (typeof h.engine.record.phases)[string];
    const engine = h.engine as unknown as {
      auditActivity(key: string): unknown; sessionRecord(key: string, id: string): unknown;
      decisions: Map<string, unknown>; skillForDecision(key: string, decided: unknown): Promise<boolean>;
    };
    engine.auditActivity = (one) => one === key ? audit : undefined;
    engine.sessionRecord = (one, id) => one === key && id === "s1" ? { sessionId: "s1", agentId: "claude_code", model: "opus", modelDisplayName: "Opus 5.5", runs: [] } : undefined;
    const decided = { choice: { agentId: "codex", model: "gpt-6.1-sol", modelName: "GPT-6.1-Sol", effort: "high" }, launch: { from: "model_defaults" } };
    engine.decisions.set(key, decided);
    expect(await engine.skillForDecision(key, decided)).toBe(false);
    const facts = h.engine.record.phases[key]!.stop!.checks.flatMap(check => check.facts.map(fact => typeof fact === "string" ? fact : (fact as { text: string }).text));
    expect(facts).toEqual([expect.stringMatching(/^Cannot resolve one enabled installed delivery-audit source in .*found 0\. This launch was on Codex · GPT-6\.1-Sol · high\. Chosen from: Model defaults\. Change the Audits row in Model defaults, or on this PRD's Models tab to change it for this PRD alone, or use Change on an audit's row in the plan\.$/)]);
  });
});

describe("`kiln handoff` with Kiln not running (AC-PICK-07)", () => {
  const CODEX_FIRST = { standard: { first: { agentId: "codex" as const, family: "sol", effort: "high" }, fallback: { agentId: "claude_code" as const, family: "sonnet", effort: "high" } } };
  const offline = async (h: Harness, selector?: string) => (await handoffProjection(readWork(stateRoot(h.env), h.stateDirectory), selector, h.env)).data as Record<string, unknown>;

  it("gives a stop with no saved session the agent and fresh-session command of its current choice, resolved now", async () => {
    const claude = new SetClaude(weekly(20));
    const h = await fixture([landingSession("src/one.txt")], claude, { withCodex: true });
    // Phase 1 stops at a launch check before any session exists.
    const engine = h.engine as unknown as { selectionIssue(key: string | undefined, ignorePending?: boolean): string | undefined };
    const original = engine.selectionIssue.bind(h.engine);
    let signedOut = false;
    engine.selectionIssue = (key, ignorePending) => signedOut && key === "1" ? "Claude Code isn't signed in. Run claude auth login." : original(key, ignorePending);
    expect(await h.engine.start({ refinementConfirmed: true })).toMatchObject({ ok: true });
    signedOut = true;
    await h.engine.settled();
    expect(h.engine.stoppedPhaseKey()).toBe("1");
    expect(h.engine.latestSession("1")).toBeUndefined();
    // Kiln saves its last snapshot and stops.
    cacheSnapshot(h.engine, inspectionSnapshot(h.engine));
    const folder = h.engine.sessionFolder;
    h.engine.close();
    expect(await offline(h)).toMatchObject({ session_id: null, phase_key: "1", agent: "claude_code", fresh_session_instructions: { command: claudeCommand(folder) } });
    // `kiln model-defaults` moves Phase 1 to Codex with no controller: the handoff names Codex and its command.
    writeModelDefaults(h.env, CODEX_FIRST);
    expect(await offline(h)).toMatchObject({ session_id: null, phase_key: "1", agent: "codex", fresh_session_instructions: { command: codexCommand(folder), prompt: expect.any(String) } });
  });

  it("on a computer without Claude Code, resolves a Claude Code first choice to its fallback, so an unchanged Codex choice isn't treated as moved", async () => {
    const claude = new SetClaude(weekly(20));
    const h = await fixture([landingSession("src/one.txt")], claude, { withCodex: true });
    // Codex refuses the first launch's settings, leaving a Codex session on Phase 1, which hasn't started.
    codex!.set({ dynamicRecord: true, stateDirectory: h.stateDirectory, usage: codexUsage(10), mismatch: true });
    writeModelDefaults(h.env, CODEX_FIRST);
    await applyChoices(h.engine);
    await h.engine.start({ refinementConfirmed: true }); await h.engine.settled();
    expect(h.engine.stoppedPhaseKey()).toBe("1");
    const session = h.engine.latestSession("1")!;
    expect(session).toMatchObject({ agentId: "codex", effort: "high" });
    expect(h.engine.startedSessionOf("1")).toBeUndefined();
    // The snapshot Kiln saved last, on a computer where Claude Code isn't installed and nothing needs it: no Claude Code entry.
    const snapshot = inspectionSnapshot(h.engine);
    cacheSnapshot(h.engine, { ...snapshot, agents: snapshot.agents.filter(entry => entry.agentId !== "claude_code") });
    const folder = h.engine.sessionFolder;
    h.engine.close();
    // Model defaults now puts the Standard row first on Claude Code, falling back to the same Codex choice the session ran on.
    writeModelDefaults(h.env, { standard: { first: { agentId: "claude_code", family: "opus", effort: "high" }, fallback: { agentId: "codex", family: "sol", effort: "high" } } });
    const handoff = await offline(h, session.sessionId);
    expect(handoff.reason).not.toEqual(expect.stringContaining("isn't reopened"));
    expect(handoff).toMatchObject({ agent: "codex", fresh_session_instructions: { command: codexCommand(folder) } });
  });
});

describe("each launch is decided on its own, for every phase, and only a usable fallback takes it (AC-FALLBACK-02, AC-AGENTS-02)", () => {
  /** Phase 1's landing session, held after its first response until the test creates the gate file. */
  const gatedLanding = (gate: string): ScenarioSession => ({ actions: [{ text: "Building phase 1." }, { waitForFile: gate }, ...landingSession("src/one.txt").actions] });
  const CODEX_FIRST = { standard: { first: { agentId: "codex" as const, family: "sol", effort: "high" }, fallback: { agentId: "claude_code" as const, family: "sonnet", effort: "high" } } };
  const blocked = { accountId: "proof-account", ordinaryUsageAllowed: false, rateLimits: {}, rateLimitsByLimitId: { codex: { limitId: "codex", primary: { usedPercent: 10, windowDurationMins: 300 } } } };

  it("falls back for a phase the person changed by hand, naming the changed choice as the first", async () => {
    const claude = new SetClaude(weekly(97));
    const h = await fixture([landingSession("src/one.txt")], claude, { withCodex: true });
    writeModelDefaults(h.env, {}, { enabled: true, threshold: 95 });
    await applyChoices(h.engine);
    expect(await h.engine.changeModel({ phase: "1" }, { agentId: "claude_code", model: "sonnet", effort: "high" })).toEqual({ ok: true });
    await h.engine.start({ refinementConfirmed: true });
    await waitFor(() => h.engine.startedSessionOf("1") !== undefined || h.engine.stoppedPhaseKey() !== undefined);
    const first = h.engine.sessionRecord("1", h.engine.record.phases["1"]!.sessionIds[0]!)!;
    expect(first).toMatchObject({ agentId: "codex", model: "gpt-6.1-sol", effort: "high", launch: { from: "changed", fallback: { used: true, limit: { agentId: "claude_code", label: "Weekly", percent: 97 }, threshold: 95, first: { agentId: "claude_code", model: "sonnet", effort: "high" } } } });
    expect(h.claudeCalls().filter(call => call.args.includes("--model"))).toEqual([]);
    await h.engine.settled();
  });

  it("returns the next activity to its first choice once that account is back under the threshold", async () => {
    const claude = new SetClaude(weekly(20));
    const gate = join(tmpdir(), `kiln-fallback-gate-${process.pid}-${Date.now()}`);
    const h = await fixture([gatedLanding(gate)], claude, { withCodex: true });
    codex!.set({ dynamicRecord: true, stateDirectory: h.stateDirectory, usage: blocked });
    writeModelDefaults(h.env, CODEX_FIRST, { enabled: true, threshold: 95 });
    await applyChoices(h.engine);
    await h.engine.refreshAgents();
    await h.engine.start({ refinementConfirmed: true });
    // Codex's ordinary usage is blocked: Phase 1 starts on Claude Code, its fallback.
    await waitFor(() => h.engine.startedSessionOf("1") !== undefined);
    expect(h.engine.latestSession("1")).toMatchObject({ agentId: "claude_code", model: "sonnet", launch: { fallback: { used: true, limit: { agentId: "codex", label: "ordinary usage blocked" } } } });
    // Codex's account frees up while Phase 1 runs; Phase 2b's launch reads it fresh and starts on its first choice.
    codex!.set({ dynamicRecord: true, stateDirectory: h.stateDirectory, usage: codexUsage(10) });
    writeFileSync(gate, "");
    await waitFor(() => h.engine.latestSession("2b") !== undefined);
    await h.engine.settled();
    expect(h.engine.isPhaseDone("1")).toBe(true);
    const next = h.engine.latestSession("2b")!;
    expect(next).toMatchObject({ agentId: "codex", model: "gpt-6.1-sol", effort: "high", launch: { from: "model_defaults" } });
    expect(next.launch?.fallback?.used).not.toBe(true);
    expect(h.claudeCalls().filter(call => call.args.includes("--model"))).toHaveLength(1);
  });

  it("leaves the fallback unused while its agent doesn't offer the fallback's model, saying why", async () => {
    const claude = new SetClaude(weekly(97));
    const h = await fixture([landingSession("src/one.txt")], claude, { withCodex: true });
    writeModelDefaults(h.env, { standard: { fallback: { agentId: "codex", family: "astra", effort: "high" } } }, { enabled: true, threshold: 95 });
    await applyChoices(h.engine);
    await h.engine.start({ refinementConfirmed: true });
    await waitFor(() => h.engine.isPhaseDone("1") || h.engine.stoppedPhaseKey() !== undefined);
    const session = h.engine.sessionRecord("1", h.engine.record.phases["1"]!.sessionIds[0]!)!;
    expect(session).toMatchObject({ agentId: "claude_code", model: "opus", launch: { fallback: { used: false, limit: { agentId: "claude_code", label: "Weekly", percent: 97 }, threshold: 95, reason: "Fallback 1 (GPT Astra): Codex doesn't offer a GPT Astra model on this account." } } });
    expect(codex!.calls().some(call => call.method === "thread/start")).toBe(false);
    await h.engine.settled();
  });

  it("says on the current row why the fallback wasn't used, while its session runs", async () => {
    const claude = new SetClaude(weekly(97));
    const gate = join(tmpdir(), `kiln-fallback-gate-${process.pid}-${Date.now()}`);
    // Codex isn't installed: the fallback's launch checks fail.
    const h = await fixture([gatedLanding(gate)], claude);
    writeModelDefaults(h.env, {}, { enabled: true, threshold: 95 });
    await applyChoices(h.engine);
    await h.engine.start({ refinementConfirmed: true });
    await waitFor(() => h.engine.startedSessionOf("1") !== undefined);
    expect(row(h.engine, "1").model).toMatchObject({ state: "running_on", choice: { agent: "Claude Code" }, fallback: { used: false, limit: { agent: "Claude Code", label: "Weekly", percent: 97 }, threshold: 95, reason: expect.stringContaining("Codex is not on PATH") } });
    writeFileSync(gate, "");
    await waitFor(() => h.engine.isPhaseDone("1") || h.engine.stoppedPhaseKey() !== undefined);
    await h.engine.settled();
  });

  it("never sends a launch the account refuses to the fallback: with the switch on and usage under the threshold, the run stops", async () => {
    const claude = new SetClaude(weekly(20));
    const h = await fixture([landingSession("src/one.txt")], claude, { withCodex: true });
    // Codex answers the launch with another model than the one Kiln asked for.
    codex!.set({ dynamicRecord: true, stateDirectory: h.stateDirectory, usage: codexUsage(10), mismatch: true });
    writeModelDefaults(h.env, CODEX_FIRST, { enabled: true, threshold: 95 });
    await applyChoices(h.engine);
    await h.engine.start({ refinementConfirmed: true }); await h.engine.settled();
    expect(h.engine.stoppedPhaseKey()).toBe("1");
    expect(buildSnapshot(h.engine).needsYou!.checks.map(check => check.name)).toContain("Codex launch settings");
    expect(h.engine.record.phases["1"]!.sessionIds.map(id => h.engine.sessionRecord("1", id)!.agentId)).toEqual(["codex"]);
    expect(h.engine.latestSession("1")!.launch?.fallback?.used).not.toBe(true);
    expect(h.claudeCalls()).toEqual([]);
  });

  it("requires approval for a metered fallback and matching usage when the policy uses a threshold", async () => {
    const claude = new SetClaude(weekly(20));
    const h = await fixture([landingSession("src/one.txt")], claude, { withCodex: true });
    h.env.KILN_STANDIN_API_ORG = "fixture-api-org"; h.env.ANTHROPIC_API_KEY = "fallback-billing-canary";
    codex!.set({ dynamicRecord: true, stateDirectory: h.stateDirectory, usage: blocked });
    writeModelDefaults(h.env, Object.fromEntries((["demanding", "standard", "mechanical", "audits"] as const).map(row => [row, CODEX_FIRST.standard])), { enabled: true, threshold: 95 });
    await applyChoices(h.engine);
    await h.engine.refreshAgents(); await h.engine.refreshBilling();
    await waitFor(() => !h.engine.billing.pending && !h.engine.readers.codex.state.pending && !h.engine.readers.claude_code.state.pending);
    expect(h.engine.billing.view).toMatchObject({ canLaunch: false, next: { route: "metered" } });
    expect(await h.engine.start({ refinementConfirmed: true })).toMatchObject({ ok: true });
    await waitFor(() => h.engine.latestSession("1") !== undefined); await h.engine.settled();
    // The fallback's billing isn't approved: the launch stays on Codex, saying why, and no Claude Code session runs.
    const stayed = h.engine.sessionRecord("1", h.engine.record.phases["1"]!.sessionIds[0]!)!;
    expect(stayed).toMatchObject({ agentId: "codex", launch: { fallback: { used: false, limit: { agentId: "codex", label: "ordinary usage blocked" }, reason: expect.stringMatching(/billing/i) } } });
    expect(h.claudeCalls()).toEqual([]);
    // Approval covers this API payer. The usage reading still belongs to the subscription account.
    const decide = (key: string) => (h.engine as unknown as { decideLaunch(key: string, endsWait: boolean): Promise<{ choice: { agentId: string; model: string }; launch: { fallback?: { used: boolean; reason?: string } } } | undefined> }).decideLaunch(key, false);
    expect(await decide("2b")).toMatchObject({ choice: { agentId: "codex" }, launch: { fallback: { used: false, reason: stayed.launch!.fallback!.reason } } });
    await h.engine.refreshBilling(); await waitFor(() => !h.engine.billing.pending);
    await h.engine.billingCommand("approval", { executionId: h.engine.record.executionId, readingId: h.engine.billing.view.next!.readingId, kind: "paid", approved: true });
    expect(h.engine.billing.view).toMatchObject({ canLaunch: true });
    expect(await decide("2b")).toMatchObject({ choice: { agentId: "codex" }, launch: { fallback: { used: false, reason: expect.stringContaining("usage couldn't be read") } } });
    expect(h.engine.spendingTargets().find(route => route.activity === "Phase 2b" && route.agentId === "claude_code")?.skipped).toContain("usage couldn't be read");
    writeSettings(h.env, { rows: { standard: CODEX_FIRST.standard }, fallback: { use: "everything" } });
    await applyChoices(h.engine);
    expect(await decide("2b")).toMatchObject({ choice: { agentId: "claude_code", model: "sonnet" }, launch: { fallback: { used: true, slot: 1, forEverything: true } } });
    expect(h.claudeCalls()).toEqual([]);
  });
});

describe("a fallback used for everything that can't start (Kiln Follow Your Run UI AC-WAIVE-01)", () => {
  it("still stops the work at Check again, whose own choice then goes on past it", async () => {
    const gate = join(tmpdir(), `kiln-fallback-everything-${process.pid}-${Date.now()}`);
    const h = await fixture([{ actions: [{ text: "Building phase 1." }, { waitForFile: gate }, ...landingSession("src/one.txt").actions] }], new SetClaude(weekly(10)), { withCodex: true });
    await applyChoices(h.engine);
    await h.engine.start({ refinementConfirmed: true });
    await waitFor(() => h.engine.startedSessionOf("1") !== undefined);
    // Set while phase 1 runs, on a computer whose Codex is gone since.
    delete (h.engine as unknown as { options: { tools: { codex?: string } } }).options.tools.codex;
    writeSettings(h.env, { fallback: { use: "everything" } });
    await applyChoices(h.engine);
    writeFileSync(gate, "");
    await waitFor(() => h.engine.record.phases["2b"]?.stop !== undefined);
    await h.engine.settled();
    const { at } = h.engine.record.phases["2b"]!.stop!;
    expect(h.engine.record.phases["2b"]!.stop).toMatchObject({ kind: "selection" });
    await submit(h.engine, "check-again");
    await h.engine.settled();
    // The same stop, checked by the person, not one Kiln recorded anew.
    expect(h.engine.record.phases["2b"]!.stop).toMatchObject({ at, run: { origin: "recheck", askedBy: "person" } });
    expect(await submit(h.engine, "waive-and-advance", { check_run_id: question(h.engine).checkRunId, via: "browser" })).toMatchObject({ outcome: "marked_complete" });
    expect(h.engine.record.phases["2b"]!.doneAt).toBeDefined();
  });
});

describe("the switch is one for the whole computer, read at each launch (AC-FALLBACK-01)", () => {
  /** Phase 1's landing session, held after its first response until the test creates the gate file. */
  const gatedLanding = (gate: string): ScenarioSession => ({ actions: [{ text: "Building phase 1." }, { waitForFile: gate }, ...landingSession("src/one.txt").actions] });

  it("turned on during a run, takes the run's next launch to the fallback", async () => {
    const claude = new SetClaude(weekly(97));
    const gate = join(tmpdir(), `kiln-fallback-gate-${process.pid}-${Date.now()}`);
    const h = await fixture([gatedLanding(gate)], claude, { withCodex: true });
    // The switch is off as the run starts: Phase 1 launches on its first choice, whatever the usage.
    writeModelDefaults(h.env, {}, { enabled: false, threshold: 95 });
    await applyChoices(h.engine);
    await h.engine.start({ refinementConfirmed: true });
    await waitFor(() => h.engine.startedSessionOf("1") !== undefined);
    expect(h.engine.latestSession("1")).toMatchObject({ agentId: "claude_code", model: "opus" });
    expect(h.engine.latestSession("1")!.launch?.fallback).toBeUndefined();
    expect(h.engine.headsUp()).toBeUndefined();
    // Turned on in Model defaults while Phase 1 runs, as the page or another Kiln writes it: nothing tells this run but the file.
    writeModelDefaults(h.env, {}, { enabled: true, threshold: 95 });
    await waitFor(() => h.engine.headsUp()?.key === "2b");
    writeFileSync(gate, "");
    await waitFor(() => h.engine.latestSession("2b") !== undefined);
    expect(h.engine.latestSession("2b")).toMatchObject({ agentId: "codex", model: "gpt-6.1-sol", effort: "high", launch: { fallback: { used: true, limit: { agentId: "claude_code", label: "Weekly", percent: 97 }, threshold: 95 } } });
    // Phase 1, already started, stayed on Claude Code.
    expect(h.engine.sessionRecord("1", h.engine.record.phases["1"]!.sessionIds[0]!)).toMatchObject({ agentId: "claude_code" });
    await h.engine.settled();
  });

  it("applies to every PRD on the computer: another PRD's engine sees it on, and off once it's turned off", async () => {
    const claude = new SetClaude(weekly(97));
    const h = await fixture([], claude, { withCodex: true, harness: { extraFolders: ["store-pickup"] } });
    // Switched on once, for the computer, with nothing set on either PRD.
    writeModelDefaults(h.env, {}, { enabled: true, threshold: 95 });
    await applyChoices(h.engine);
    expect(h.engine.headsUp()).toMatchObject({ key: "1", forecast: { choice: { agentId: "codex" } } });
    const other = await h.engineFor("store-pickup");
    const read = readPlanAt(h.repository, "docs/prds/store-pickup");
    if (!read.ok) throw new Error(read.problem);
    other.record.plan = recordedPlan(read.plan);
    await applyChoices(other);
    await other.refreshAgents();
    await reviewCodexFixtureWarning(other, h.env);
    await waitFor(() => !other.readers.claude_code.state.pending && !other.readers.codex.state.pending);
    expect(other.record.settings.modelChoices.phases).toEqual({});
    expect(other.headsUp()).toMatchObject({ key: "1", forecast: { choice: { agentId: "codex", model: "gpt-6.1-sol", effort: "high" }, limit: { agent: "Claude Code", percent: 97 }, threshold: 95 } });
    // Until the person turns it off: then neither PRD falls back.
    writeModelDefaults(h.env, {}, { enabled: false, threshold: 95 });
    expect(other.headsUp()).toBeUndefined();
    expect(h.engine.headsUp()).toBeUndefined();
  });
});

describe("the heads-up on a planned audit or Preflight row (AC-FALLBACK-04)", () => {
  /** Phase 3's landing session, held after its first response until the test creates the gate file. */
  const gatedLast = (gate: string): ScenarioSession => ({ actions: [{ text: "Building phase 3." }, { waitForFile: gate }, ...landingSession("src/three.txt").actions] });
  // The Codex stand-in offers GPT Sol at high and low only, so the Audits fallback is set to GPT Sol · low:
  // apart from every tier's fallback (GPT Sol or Astra · high), so only the Audits row can give it.
  const AUDITS = { audits: { fallback: { agentId: "codex" as const, family: "sol", effort: "low" } } };
  const AUDITS_FALLBACK = { agentId: "codex", model: "gpt-6.1-sol", effort: "low" };

  it("names the planned Delivery audit row, on the Audits fallback, while the last phase runs", async () => {
    const claude = new SetClaude(weekly(20));
    const gate = join(tmpdir(), `kiln-fallback-gate-${process.pid}-${Date.now()}`);
    const files = prdDirectoryFiles();
    for (const file of ["phase-1-return-intake.md", "phase-2b-store-credit.md"]) {
      files[file] = files[file]!.replace("\n", "\n**Closed:** 2026-10-10\n");
    }
    const h = await fixture([gatedLast(gate)], claude, { withCodex: true, harness: { files } });
    writeModelDefaults(h.env, AUDITS, { enabled: true, threshold: 95 });
    await applyChoices(h.engine);
    await h.engine.start({ refinementConfirmed: true });
    await waitFor(() => h.engine.startedSessionOf("3") !== undefined);
    expect(h.claudeCalls()).toHaveLength(1);
    expect(h.engine.latestSession("3")).toMatchObject({ agentId: "claude_code" });
    expect(h.engine.headsUp()).toBeUndefined();
    // Claude Code reads 97% and Codex is ready: the next activity is the delivery audit, which would launch on the Audits fallback.
    claude.reading = weekly(97);
    await claude.refreshAccount();
    expect(h.engine.headsUp()).toEqual({ key: "audit-planned", forecast: { observedAt: expect.any(String), slot: 1, choice: expect.objectContaining({ ...AUDITS_FALLBACK, agent: "Codex" }), limit: expect.objectContaining({ agent: "Claude Code", label: "Weekly", percent: 97 }), threshold: 95 } });
    const snapshot = buildSnapshot(h.engine);
    const rows = [...(snapshot.activities ?? []), ...snapshot.phases];
    expect(rows.filter(one => one.model?.forecast).map(one => one.id)).toEqual(["planned-delivery-audit"]);
    expect(rows.find(one => one.id === "planned-delivery-audit")!.model).toMatchObject({ choice: { agent: "Claude Code", model: "opus", effort: "high" }, forecast: { choice: { agent: "Codex", model: "gpt-6.1-sol", effort: "low" }, threshold: 95 } });
    writeFileSync(gate, "");
    await waitFor(() => h.engine.isPhaseDone("3") || h.engine.stoppedPhaseKey() !== undefined);
  });

  it("names the planned Preflight row before Start, on the Audits fallback", async () => {
    const claude = new SetClaude(weekly(97));
    const h = await fixture([], claude, { withCodex: true, codexSkills: ["build-preflight"], harness: { preflight: true } });
    writeModelDefaults(h.env, AUDITS, { enabled: true, threshold: 95 });
    await applyChoices(h.engine);
    await h.engine.refreshAgents();
    await waitFor(() => !h.engine.readers.claude_code.state.pending && !h.engine.readers.codex.state.pending);
    expect(h.engine.headsUp()).toEqual({ key: "preflight-planned", forecast: { observedAt: expect.any(String), slot: 1, choice: expect.objectContaining({ ...AUDITS_FALLBACK, agent: "Codex" }), limit: expect.objectContaining({ agent: "Claude Code", label: "Weekly", percent: 97 }), threshold: 95 } });
    const snapshot = buildSnapshot(h.engine);
    expect(snapshot.preflight?.planned?.model).toMatchObject({ choice: { agent: "Claude Code", model: "opus", effort: "high" }, forecast: { choice: { agent: "Codex", model: "gpt-6.1-sol", effort: "low" }, threshold: 95 } });
    // The first phase carries its own beside it, before the start too (Kiln Follow Your Run UI AC-PLAN-02).
    expect(snapshot.phases.filter(one => one.model?.forecast)).toMatchObject([{ id: "1", model: { forecast: { choice: { agentId: "codex" }, threshold: 95 } } }]);
  });

  it("names the first phase while the preflight ahead of it was launched and hasn't answered (Kiln Follow Your Run UI AC-PLAN-02)", async () => {
    const claude = new SetClaude(weekly(20));
    const gate = join(tmpdir(), `kiln-fallback-preflight-${process.pid}-${Date.now()}`);
    const h = await fixture([], claude, { withCodex: true, codexSkills: ["build-preflight"], harness: { preflight: true } });
    writeFileSync(h.scenarioPath, JSON.stringify({ sessions: [{ actions: [{ result: "I need a decision." }, { exit: 0 }] }], preflightSessions: [{ actions: [{ waitForFile: gate }, { result: "Preflight: ready" }, { exit: 0 }] }] }));
    writeModelDefaults(h.env, AUDITS, { enabled: true, threshold: 95 });
    await applyChoices(h.engine);
    await h.engine.start({ refinementConfirmed: true });
    await waitFor(() => h.claudeCalls().length === 1);
    claude.reading = weekly(97);
    await claude.refreshAccount();
    expect(h.engine.headsUp()).toMatchObject({ key: "1", forecast: { choice: { agentId: "codex" } } });
    writeFileSync(gate, "");
    await h.engine.settled();
  });
});

describe("ordered dispatch through Start", () => {
  it("reconciles an interrupted save with the provider transcript before authorizing another launch", async () => {
    const h = await fixture([{ actions: [{ skill: "implement-from-requirements" }, { exit: 0 }] }], new SetClaude(weekly(20)));
    expect((await h.engine.start({ refinementConfirmed: true })).ok).toBe(true);
    await h.engine.settled();
    const session = h.engine.latestSession("1")!;
    const run = session.runs[0]!;
    expect(run.pid).toBeGreaterThan(0);
    // The crash below happens after the child exited, so wait until its live gate has let go of its processes, which on a
    // slow machine comes after the run settles.
    await waitFor(() => claudeAttemptSettled(h.engine.latestSession("1")!.runs[0]!));
    // The child exited and kept its transcript. Restore only the local facts that a crash would lose.
    delete run.endedAt;
    delete session.firstResponseAt;
    delete h.engine.record.phases["1"]!.startedSessionId;
    writeSessionRecord(h.stateDirectory, session);
    writePrdRecord(h.stateDirectory, h.engine.record);
    const restored = h.reopenFromDisk();
    const start = await restored.readStart("1");
    expect(start, restored.unknownStarts.get("1")).toBe(process.platform === "win32" ? "unknown" : "started");
    if (process.platform !== "win32") {
      expect(restored.startedSessionOf("1")?.sessionId).toBe(session.sessionId);
      expect(restored.latestSession("1")!.runs[0]?.endedAt).toEqual(expect.any(String));
    }
    expect(h.claudeCalls()).toHaveLength(1);
  });

  it("uses the same dated, account-bound Grok Build limit in the forecast and dispatch", async () => {
    const h = await fixture([], new SetClaude(weekly(20)), { withCodex: true });
    const bin = join(h.sandbox.root, "bin");
    Object.assign(h.tools, { cursor: installCursorPicker(bin) });
    h.env.PATH = bin + delimiter + h.env.PATH;
    Object.assign(h.env, { KILN_CURSOR_FIXTURE: "personal", KILN_CURSOR_FIXTURE_COMPOSER: "1" });
    await h.engine.refreshAgents();
    // Composer 2.5, the model Cursor's reported limit counts for.
    const first = { agentId: "cursor", model: "composer-2.5", parameters: { fast: false } };
    const path = writeModelDefaults(h.env, {});
    writeFileSync(path, JSON.stringify({ schemaVersion: 4, fallback: { use: "threshold", threshold: 95 },
      rows: { standard: { first, fallbacks: [{ agentId: "codex", family: "sol", effort: "high" }] } } }));
    expect(await h.engine.loadCursorChoices([first])).toBeUndefined();
    await applyChoices(h.engine);
    // The Cursor reading arrives with the billing inspection, which can still be under way when the choices settle.
    await waitFor(() => !h.engine.billing.pending);
    const snapshot = buildSnapshot(h.engine);
    const route = snapshot.agents.find(a => a.agentId === "cursor")?.spendingRoutes?.find(r => r.activity === "Phase 1");
    expect(route?.meter, route?.billing.next?.readinessError ?? h.engine.modelsProblem)
      .toMatchObject({ label: "Grok Build models", percent: 97, observedAt: expect.any(String) });
    expect(h.engine.headsUp()?.forecast).toMatchObject({ slot: 1, choice: { agentId: "codex" }, limit: { label: "Grok Build models", percent: 97 } });
    expect(await h.engine.start({ refinementConfirmed: true })).toEqual({ ok: true });
    await h.engine.settled();
    expect(h.engine.latestSession("1")).toMatchObject({ agentId: "codex", launch: { attemptedSlots: [1], fallback: { slot: 1, limit: { agentId: "cursor", label: "Grok Build models", percent: 97 } } } });
    expect(codex!.calls().filter(call => call.method === "turn/start")).toHaveLength(1);
  });

  it("holds Start for a permitted primary missing the skill for a planned audit", async () => {
    const h = await fixture([], new SetClaude(weekly(5)), { withCodex: true, missingSkills: ["test-audit"] });
    writeModelDefaults(h.env, { audits: { first: { agentId: "codex", family: "sol", effort: "high" }, fallback: { agentId: "claude_code", family: "opus", effort: "high" } } }, { enabled: false, threshold: 95 });
    await applyChoices(h.engine);
    expect(h.engine.billing.forTarget(h.engine.billingTarget("codex", "")).canLaunch).toBe(true);
    expect(await h.engine.start({ refinementConfirmed: true })).toMatchObject({ ok: false, reason: expect.stringMatching(/test audit.*test-audit/i) });
    expect(h.claudeCalls()).toHaveLength(0);
    expect(codex!.calls().filter(call => call.method === "turn/start")).toHaveLength(0);
  });

  it("retains the Claude attempt when the quota response reports input tokens", async () => {
    const first: ScenarioSession = { actions: [{ replay: "usage-limit/controlled-with-tokens.jsonl" }, { exit: 1 }] };
    const h = await fixture([first], new SetClaude(weekly(1)), { withCodex: true });
    writeModelDefaults(h.env, {}, { enabled: true, threshold: 95 });
    await applyChoices(h.engine);
    expect((await h.engine.start({ refinementConfirmed: true })).ok).toBe(true);
    await h.engine.settled();
    const session = h.engine.latestSession("1")!;
    expect(session.runs[0]?.limitRefusal).toBeDefined();
    expect(session.runs[0]?.preWorkRefusal).toBeUndefined();
    expect(h.engine.record.phases["1"]!.sessionIds).toEqual([session.sessionId]);
    expect(codex!.calls().filter(call => call.method === "turn/start")).toHaveLength(0);
  });

  it("makes a launch again on the choice it began with, though that agent's usage passed the threshold in between (Kiln Run It Again AC-RETRY-01)", async () => {
    const claude = new SetClaude(weekly(10)); const launches = failingLaunches(["fails"]);
    const h = await fixture([landingSession("src/one.txt")], claude, { withCodex: true, engineOptions: { launchControls: launches.controls, launchBackoffMs: [300, 300] } });
    writeModelDefaults(h.env, {}, { enabled: true, threshold: 95 });
    await applyChoices(h.engine);
    const session = (at: number) => { const id = h.engine.record.phases["1"]?.sessionIds[at]; return id === undefined ? undefined : h.engine.sessionRecord("1", id); };
    expect(await h.engine.start({ refinementConfirmed: true })).toEqual({ ok: true });
    await waitFor(() => session(0)?.runs[0]?.endedAt !== undefined);
    claude.reading = weekly(97); await claude.refreshAccount();
    expect(session(1)).toBeUndefined();
    await h.engine.settled();
    const [first, second] = [session(0)!, session(1)!];
    expect(first).toMatchObject({ agentId: "claude_code", model: "opus", effort: "medium" });
    expect(second.runs[0]).toMatchObject({ launchTry: 2, handoff: "confirmed" });
    for (const same of ["agentId", "model", "effort", "launch"] as const) expect(second[same], same).toEqual(first[same]);
    // The activity that started next went to the fallback, so the threshold had been passed.
    expect(h.engine.latestSession("2b"), JSON.stringify(Object.keys(h.engine.record.phases))).toMatchObject({ agentId: "codex", launch: { fallback: { used: true, limit: { percent: 97 } } } });
  });

  it("advances past a settled Codex fallback that rejected the requested model without a turn, listing the launch of it that ended before it began (Kiln Run It Again AC-RETRY-02)", async () => {
    const h = await fixture([{ actions: [{ text: "Running the fallback." }, { exit: 0 }] }], new SetClaude(weekly(10)), { withCodex: true, engineOptions: { launchControls: failingLaunches(["fails"]).controls, launchBackoffMs: [20, 20] } });
    codex!.set({ dynamicRecord: true, stateDirectory: h.stateDirectory, mismatch: true, usage: codexUsage(10) });
    const path = writeModelDefaults(h.env, {});
    const spec = { first: { agentId: "cursor", model: "composer-2.5", parameters: { fast: false } },
      fallbacks: [{ agentId: "codex", family: "sol", effort: "high" }, { agentId: "claude_code", family: "opus", effort: "high" }] };
    writeFileSync(path, JSON.stringify({ schemaVersion: 4, fallback: { use: "everything" }, rows:
      Object.fromEntries(["demanding", "standard", "mechanical", "audits", "preflight", "pull_request"].map(row => [row, spec])) }));
    await applyChoices(h.engine);
    expect(await h.engine.start({ refinementConfirmed: true })).toEqual({ ok: true });
    await h.engine.settled();
    const ids = h.engine.record.phases["1"]?.sessionIds ?? [];
    expect(ids, JSON.stringify(buildSnapshot(h.engine).needsYou?.checks)).toHaveLength(3);
    const [failed, refused] = [h.engine.sessionRecord("1", ids[0]!)!, h.engine.sessionRecord("1", ids[1]!)!];
    expect(failed.runs).toMatchObject([{ launchTry: 1, handoff: "not_started", launchError: expect.stringContaining(IDENTITY_FAILURE) }]);
    expect(refused.runs[0]).toMatchObject({ launchTry: 2, preWorkRefusal: { kind: "selection" }, codex: { cleanup: "tracked_processes_stopped" } });
    expect(h.engine.sessionRecord("1", ids[2]!)).toMatchObject({ agentId: "claude_code", launch: { decisionId: refused.launch!.decisionId, attemptedSlots: [1, 2], fallback: { slot: 2, skipped: [expect.stringContaining("different-model")] } } });
    // The refused launch didn't end before it began, so only the one before it is listed.
    const earlier = [{ at: failed.runs[0]!.endedAt, found: expect.stringContaining(IDENTITY_FAILURE) }];
    expect(buildSnapshot(h.engine).needsYou!.earlierLaunches).toEqual(earlier);
    const { session_history: history } = statusProjection(readWork(stateRoot(h.env), h.stateDirectory), h.engine, true) as unknown as { session_history: { phases: { phase_key: string; conversations: { session_id: string; earlier_launches: unknown }[] }[] } };
    expect(history.phases.find(one => one.phase_key === "1")!.conversations.map(one => one.earlier_launches)).toContainEqual(earlier);
    expect(codex!.calls().filter(call => call.method === "turn/start")).toHaveLength(0);
    expect(h.claudeCalls()).toHaveLength(1);
  });

  it.each<[string, object, string]>([
    ["Codex", { agentId: "codex", family: "sol", effort: "high" }, "got no answer"],
    ["Claude Code", { agentId: "claude_code", family: "opus", effort: "low" }, "models: request timed out"],
  ])("launches on the only fallback though %s's check of it got no answer, and again once that launch has failed (Kiln Run It Again AC-RETRY-01)", async (agent, fallback, found) => {
    const claude = new SetClaude(weekly(10));
    const h = await fixture([{ actions: [{ text: "Running the fallback." }, { exit: 0 }] }], claude, { withCodex: true, engineOptions: { launchBackoffMs: [20, 20] } });
    const answering = { dynamicRecord: true, stateDirectory: h.stateDirectory, usage: codexUsage(10) };
    const spec = { first: { agentId: "cursor", model: "composer-2.5", parameters: { fast: false } }, fallbacks: [fallback] };
    writeFileSync(writeModelDefaults(h.env, {}), JSON.stringify({ schemaVersion: 4, fallback: { use: "everything" }, rows:
      Object.fromEntries(["demanding", "standard", "mechanical", "audits", "preflight", "pull_request"].map(row => [row, spec])) }));
    await applyChoices(h.engine);
    // Break the check for the phase, after Kiln has checked for an optional preflight skill.
    const runs = () => (h.engine.record.phases["1"]?.sessionIds ?? []).flatMap(id => h.engine.sessionRecord("1", id)?.runs ?? []);
    let failing: boolean | undefined;
    h.engine.onChange(() => {
      if (failing === undefined && h.engine.current?.phaseKey === "1") { failing = true; codex!.set({ ...answering, endsAt: { check: "config/read" } }); claude.modelListError = "models: request timed out"; void h.engine.readers.claude_code.refresh(); }
      if (failing && runs()[0]?.endedAt) { failing = false; codex!.set(answering); claude.modelListError = undefined; }
    });
    expect(await h.engine.start({ refinementConfirmed: true })).toEqual({ ok: true });
    await h.engine.settled();
    expect(runs(), JSON.stringify(buildSnapshot(h.engine).needsYou?.checks)).toMatchObject([{ launchTry: 1, handoff: "not_started", launchError: expect.stringContaining(found) }, { launchTry: 2, handoff: "confirmed" }]);
    expect(h.engine.latestSession("1")).toMatchObject({ agentId: agent === "Codex" ? "codex" : "claude_code", launch: { attemptedSlots: [1], fallback: { slot: 1 } } });
  });

  /** A Codex fallback refuses the model before work; Kiln dies as it decides the next position, and is reopened at the stop. */
  async function refusedThenRestarted(fallbacks: object[]) {
    const h = await fixture([{ actions: [{ text: "Running the fallback." }, { exit: 0 }] }], new SetClaude(weekly(10)), { withCodex: true });
    codex!.set({ dynamicRecord: true, stateDirectory: h.stateDirectory, mismatch: true, usage: codexUsage(10) });
    const path = writeModelDefaults(h.env, {});
    writeFileSync(path, JSON.stringify({ schemaVersion: 4, fallback: { use: "everything" }, rows: Object.fromEntries(["demanding", "standard", "mechanical", "audits", "preflight", "pull_request"]
      .map(row => [row, { first: { agentId: "cursor", model: "composer-2.5", parameters: { fast: false } }, fallbacks }])) }));
    await applyChoices(h.engine);
    // Kiln dies just as it decides the position after the refusal: that decision never returns and nothing more is written.
    const running = h.engine as unknown as { decideLaunch: (...args: unknown[]) => Promise<unknown> };
    const decide = running.decideLaunch.bind(running);
    let stalled = false;
    running.decideLaunch = async (...args: unknown[]) => { if (args[2]) { stalled = true; return new Promise(() => {}); } return decide(...args); };
    expect(await h.engine.start({ refinementConfirmed: true })).toEqual({ ok: true });
    await waitFor(() => stalled, 30_000);
    const ids = h.engine.record.phases["1"]?.sessionIds ?? [];
    expect(ids).toHaveLength(1);
    const refused = h.engine.sessionRecord("1", ids[0]!)!;
    expect(refused.runs[0]).toMatchObject({ endedAt: expect.any(String), preWorkRefusal: { kind: "selection" } });
    const reopened = h.reopenFromDisk();
    await applyChoices(reopened);
    await reopened.prepare();
    // The ended refusal settles at its stop after the restart. Codex would now take the model.
    expect(await reopened.decide()).toMatchObject({ kind: "needs_you", phaseKey: "1" });
    codex!.set({ dynamicRecord: true, stateDirectory: h.stateDirectory, usage: codexUsage(10) });
    const agents = () => reopened.record.phases["1"]!.sessionIds.map(id => reopened.sessionRecord("1", id)!);
    return { h, reopened, refused, agents };
  }

  it("after a restart between a settled refusal and the next position, continues the same decision and never relaunches the refused position (AC-ROUTE-03)", async () => {
    const { h, reopened, refused, agents } = await refusedThenRestarted([{ agentId: "codex", family: "sol", effort: "high" }, { agentId: "claude_code", family: "opus", effort: "high" }]);
    // Check again continues the same decision past the position it refused rather than deciding afresh.
    expect(await reopened.checkAgain(recoveryRequest(reopened, "verify"))).toMatchObject({ ok: true });
    await waitFor(() => (reopened.record.phases["1"]?.sessionIds.length ?? 0) === 2, 30_000);
    await reopened.settled();
    // The new session is linked to the refused one, which leads its details to any launch before that (Kiln Run It Again AC-RETRY-02).
    expect(agents()[1]).toMatchObject({ agentId: "claude_code", launch: { decisionId: refused.launch!.decisionId, attemptedSlots: [1, 2], fallback: { slot: 2 } }, relaunchOf: { sessionId: refused.sessionId, run: 0, reason: "next_slot" } });
    // The refused Codex position was not tried again.
    expect(agents().map(one => one.agentId)).toEqual(["codex", "claude_code"]);
    // Check again's own launch-settings probe opens a Codex thread, but no Codex work ever started.
    expect(codex!.calls().filter(call => call.method === "turn/start")).toHaveLength(0);
    expect(h.claudeCalls()).toHaveLength(1);
  });

  it("after that restart, stops with the refusal when no later position is left, and the next launch decides afresh (AC-ROUTE-03)", async () => {
    const { reopened, refused, agents } = await refusedThenRestarted([{ agentId: "codex", family: "sol", effort: "high" }]);
    await reopened.checkAgain(recoveryRequest(reopened, "verify"));
    await reopened.settled();
    expect(reopened.record.phases["1"]!.stop?.checks.flatMap(check => check.facts ?? []).join(" ")).toContain(refused.runs[0]!.preWorkRefusal!.reason);
    expect(agents()).toHaveLength(1);
    expect(agents()[0]!.launch!.dispatchEnded).toBe(true);
    expect(codex!.calls().filter(call => call.method === "turn/start")).toHaveLength(0);
  });

  it("uses the second authorized alternative in Always, but holds when another activity requires the declined route", async () => {
    const h = await fixture([{ actions: [{ text: "Work on the permitted route." }, { exit: 0 }] }], new SetClaude(weekly(100)), { withCodex: true });
    h.env.ANTHROPIC_API_KEY = "offline-test-credential";
    const path = writeModelDefaults(h.env, {});
    const claude = { agentId: "claude_code", family: "opus", effort: "high" };
    const codexChoice = { agentId: "codex", family: "sol", effort: "high" };
    const candidates = { first: { agentId: "cursor", model: "composer-2.5", parameters: { fast: false } }, fallbacks: [claude, codexChoice] };
    const rows = { standard: candidates, demanding: candidates, mechanical: candidates, audits: candidates, preflight: candidates, pull_request: candidates };
    const save = async (requireClaude: boolean) => {
      writeFileSync(path, JSON.stringify({ schemaVersion: 4, fallback: { use: "everything", threshold: 95 },
        rows: { ...rows, ...(requireClaude ? { pull_request: { first: claude, fallbacks: [] } } : {}) } }));
      await applyChoices(h.engine);
    };
    await save(true);
    const delivery = h.engine.spendingTargets().filter(route => route.activity === "the pull request session");
    expect(delivery).toMatchObject([{ agentId: "claude_code", required: true }]);
    expect(h.engine.billing.forTarget(h.engine.billingTarget("claude_code", "")).canLaunch).toBe(false);
    const held = await h.engine.start({ refinementConfirmed: true });
    expect(held).toMatchObject({ ok: false, reason: expect.stringMatching(/pull request/i) });
    expect(h.claudeCalls()).toHaveLength(0);
    await save(false);
    const routes = h.engine.spendingTargets().filter(route => route.activity === "Phase 1");
    expect(routes).toMatchObject([{ slot: 1, skipped: expect.any(String) }, { slot: 2, agentId: "codex" }]);
    expect((await h.engine.start({ refinementConfirmed: true })).ok).toBe(true);
    await h.engine.settled();
    expect(h.engine.latestSession("1")).toMatchObject({ agentId: "codex", launch: { attemptedSlots: [2], fallback: { forEverything: true, slot: 2, skipped: [expect.stringContaining("Fallback 1")] } } });
    expect(codex!.calls().filter(call => call.method === "turn/start")).toHaveLength(1);
    expect(h.claudeCalls()).toHaveLength(0);
  });

  it("starts slot 2 once across concurrent starts and retains the skipped slot after restart", async () => {
    const h = await fixture([], new SetClaude(weekly(97)), { withCodex: true });
    const path = writeModelDefaults(h.env, {});
    writeFileSync(path, JSON.stringify({ schemaVersion: 4, fallback: { use: "threshold", threshold: 95 },
      rows: { standard: { fallbacks: [{ agentId: "cursor", model: "composer-2.5", parameters: { fast: false } }, { agentId: "codex", family: "sol", effort: "high" }] } } }));
    await applyChoices(h.engine);
    expect(h.engine.headsUp()?.forecast).toMatchObject({ slot: 2, skipped: [expect.stringContaining("Fallback 1")] });
    const starts = await Promise.all([h.engine.start({ refinementConfirmed: true }), h.engine.start({ refinementConfirmed: true })]);
    expect(starts.map(start => start.ok).sort()).toEqual([false, true]);
    await h.engine.settled();
    const session = h.engine.latestSession("1")!;
    expect(session.launch).toMatchObject({ decisionId: expect.any(String), attemptedSlots: [2], fallback: { slot: 2, skipped: [expect.stringContaining("Grok Build")] } });
    expect(codex!.calls().filter(call => call.method === "turn/start")).toHaveLength(1);
    expect(h.engine.record.phases["1"]!.sessionIds).toEqual([session.sessionId]);
    // AC-ROUTE-04: terminal inspection (`kiln status --json`) names the agent, model, position and why Fallback 1 gave way, before and after a restart.
    const inspected = (engine: Engine) => {
      const snapshot = statusProjection(readWork(stateRoot(h.env), h.stateDirectory), engine) as unknown as { plan_models: { id: string; model: unknown }[]; progress: { key: string; model: unknown }[] };
      return [snapshot.plan_models.find(row => row.id === "1")?.model, snapshot.progress.find(row => row.key === "1")?.model];
    };
    const decided = { choice: { agentId: "codex", agent: "Codex", modelName: expect.any(String) }, fallback: { used: true, slot: 2, skipped: session.launch!.fallback!.skipped } };
    expect(inspected(h.engine)).toMatchObject([decided, decided]);
    const restored = h.reopenFromDisk();
    expect(restored.detailsLaunchRoute("1")?.fallback).toMatchObject({ slot: 2, skipped: session.launch!.fallback!.skipped });
    expect(inspected(restored)).toMatchObject([decided, decided]);
  });

  it("opens the remaining positions only after a correlated zero-token quota refusal settles", async () => {
    const first: ScenarioSession = { actions: [{ replay: "usage-limit/controlled-before-work.jsonl" }, { exit: 1 }] };
    const h = await fixture([first], new SetClaude(weekly(1)), { withCodex: true });
    writeModelDefaults(h.env, {}, { enabled: true, threshold: 95 });
    await applyChoices(h.engine);
    expect((await h.engine.start({ refinementConfirmed: true })).ok).toBe(true);
    await h.engine.settled();
    const ids = h.engine.record.phases["1"]!.sessionIds;
    if (process.platform === "win32") {
      // This Claude interface cannot establish child settlement on Windows.
      expect(ids).toHaveLength(1);
      expect(h.engine.latestSession("1")!.runs[0]?.preWorkRefusal).toBeUndefined();
      expect(codex!.calls().filter(call => call.method === "turn/start")).toHaveLength(0);
      return;
    }
    expect(ids).toHaveLength(2);
    const refused = h.engine.sessionRecord("1", ids[0]!)!;
    const fallback = h.engine.sessionRecord("1", ids[1]!)!;
    expect(refused.runs[0]).toMatchObject({ endedAt: expect.any(String), preWorkRefusal: { kind: "quota" } });
    expect(fallback).toMatchObject({ agentId: "codex", launch: { decisionId: refused.launch!.decisionId, attemptedSlots: [0, 1], fallback: { slot: 1 } } });
    expect(codex!.calls().filter(call => call.method === "turn/start")).toHaveLength(1);
    // AC-ROUTE-03: a Start repeated after the first was accepted, and again after a restart, launches nothing new.
    expect(await h.engine.start({ refinementConfirmed: true })).toMatchObject({ ok: false, reason: expect.stringMatching(/already started/) });
    await h.engine.settled();
    expect(h.engine.record.phases["1"]!.sessionIds).toEqual(ids);
    const restored = h.reopenFromDisk();
    await restored.refreshAgents();
    await waitFor(() => !restored.readers.claude_code.state.pending && !restored.readers.codex.state.pending);
    expect(await restored.start({ refinementConfirmed: true })).toMatchObject({ ok: false, reason: expect.stringMatching(/already started/) });
    await restored.settled();
    expect(restored.record.phases["1"]!.sessionIds).toEqual(ids);
    expect(restored.sessionRecord("1", ids[1]!)!.runs).toHaveLength(1);
    expect(h.claudeCalls()).toHaveLength(1);
    expect(codex!.calls().filter(call => call.method === "turn/start")).toHaveLength(1);
  });

  // AC-ROUTE-05: a threshold route returns to its first choice whenever a fresh reading allows. A metered first choice
  // the person hasn't accepted may be passed over at Start, but a launch that returns to it holds for billing, unbilled.
  it("holds a launch that returns to an unaccepted metered first choice, sending nothing to it", async () => {
    const claude = new SetClaude(weekly(97));
    const h = await fixture([landingSession("src/one.txt")], claude, { withCodex: true });
    // The API payer is the organization the usage reading belongs to, so the reading applies to the first choice.
    h.env.KILN_STANDIN_API_ORG = "org-alex"; h.env.ANTHROPIC_API_KEY = "return-billing-canary";
    writeModelDefaults(h.env, { audits: { first: { agentId: "codex", family: "sol", effort: "high" }, fallback: { agentId: "claude_code", family: "opus", effort: "high" } } }, { enabled: true, threshold: 95 });
    await applyChoices(h.engine);
    await h.engine.refreshAgents(); await h.engine.refreshBilling();
    await waitFor(() => !h.engine.billing.pending && !h.engine.readers.codex.state.pending && !h.engine.readers.claude_code.state.pending);
    // At 97% the review passes the first choice over for billing and Start may go ahead on the fallback.
    expect(h.engine.spendingTargets().filter(route => route.activity === "Phase 1")).toMatchObject([
      { agentId: "claude_code", slot: 0, required: false, skipped: expect.stringMatching(/billing/i) }, { agentId: "codex", slot: 1 }]);
    // The account is back under the threshold when Phase 1 launches: the launch returns to Claude Code and holds for billing.
    claude.reading = weekly(20);
    expect(await h.engine.start({ refinementConfirmed: true })).toEqual({ ok: true });
    await h.engine.settled();
    expect(h.engine.record.billing?.hold).toMatchObject({ phaseKey: "1", action: "launch", observed: { agentId: "claude_code", route: "metered", approved: false },
      checks: [{ name: "Billing approval", passed: false }] });
    expect(h.claudeCalls()).toEqual([]);
    expect(codex!.calls().filter(call => call.method === "turn/start")).toHaveLength(0);
  });

  // AC-ROUTE-03: the remaining positions open only after a definitive refusal, before any model or tool work, on an attempt
  // that has ended and settled, under a policy that allows them. Anything else recovers with the agent that was attempted.
  const REFUSAL = { replay: "usage-limit/controlled-before-work.jsonl" };
  it.each([
    ["dies on a signal after the refusal (a lost connection)", [REFUSAL, { killSelf: "SIGKILL" }], { enabled: true, threshold: 95 }],
    ["had a tool permission denied before the refusal", [{ rejected: { command: "rm -rf build" } }, REFUSAL, { exit: 1 }], { enabled: true, threshold: 95 }],
    ["ran a tool before the refusal", [{ skill: "implement-from-requirements" }, REFUSAL, { exit: 1 }], { enabled: true, threshold: 95 }],
    ["has a child still running in its process group when it exits", [REFUSAL, { lingeringChild: 4000 }, { exit: 1 }], { enabled: true, threshold: 95 }],
    ["was refused definitively under Never", [REFUSAL, { exit: 1 }], { enabled: false, threshold: 95 }],
  ] as const)("keeps a Claude attempt that %s, and launches no fallback", async (name, actions, policy) => {
    if (process.platform === "win32") return;
    const h = await fixture([{ actions: actions.map(action => ({ ...action })) }], new SetClaude(weekly(1)), { withCodex: true });
    writeModelDefaults(h.env, {}, policy);
    await applyChoices(h.engine);
    expect((await h.engine.start({ refinementConfirmed: true })).ok).toBe(true);
    await h.engine.settled();
    const ids = h.engine.record.phases["1"]!.sessionIds;
    expect(ids, name).toHaveLength(1);
    const run = h.engine.sessionRecord("1", ids[0]!)!.runs[0]!;
    expect(run.limitRefusal, name).toBeDefined();
    if (policy.enabled) expect(run.preWorkRefusal, name).toBeUndefined();
    else expect(run.preWorkRefusal, name).toMatchObject({ kind: "quota" });
    expect(h.claudeCalls()).toHaveLength(1);
    expect(codex!.calls().filter(call => call.method === "turn/start")).toHaveLength(0);
  });
});

// AC-CHOICE-03: a run history saved before ordered fallbacks, whose phase started on its one fallback, keeps its meaning.
// The record holds no slot, skipped positions, candidates or attempt list; reading it leaves the file as it was.
describe("a saved run history from before ordered fallbacks (AC-CHOICE-03)", () => {
  it("still shows the phase ran on the fallback, its first choice, limit and threshold, without rewriting the record", async () => {
    const h = await fixture([landingSession("src/one.txt")], new SetClaude(weekly(97)), { withCodex: true });
    writeModelDefaults(h.env, {}, { enabled: true, threshold: 95 });
    await applyChoices(h.engine);
    expect((await h.engine.start({ refinementConfirmed: true })).ok).toBe(true);
    await h.engine.settled();
    const sessionId = h.engine.record.phases["1"]!.sessionIds[0]!;
    const file = join(sessionDirectory(h.stateDirectory, "1", sessionId), "session.json");
    // Rewrite the session as schema 28 saved it: the fallback decision without any ordered-fallback field.
    const saved = JSON.parse(readFileSync(file, "utf8")) as { schemaVersion: number; launch: Record<string, unknown> & { fallback: Record<string, unknown> } };
    saved.schemaVersion = 28;
    for (const field of ["candidates", "attemptedSlots", "decisionId", "settingsRevision"]) delete saved.launch[field];
    for (const field of ["slot", "skipped"]) delete saved.launch.fallback[field];
    expect(saved.launch.fallback).toEqual({ used: true, limit: { agentId: "claude_code", label: "Weekly", percent: 97 }, threshold: 95, first: { agentId: "claude_code", model: "opus", modelName: "Opus 5.5", effort: "medium" } });
    writeFileSync(file, JSON.stringify(saved, null, 2));
    const before = readFileSync(file, "utf8");

    const restored = h.reopenFromDisk();
    expect(restored.startedSessionOf("1")).toMatchObject({ sessionId, agentId: "codex", model: "gpt-6.1-sol" });
    const shown = row(restored, "1");
    const fallback = { used: true, limit: { agent: "Claude Code", label: "Weekly", percent: 97 }, threshold: 95, first: { agent: "Claude Code", modelName: "Opus 5.5", effort: "medium" } };
    expect(shown.model).toMatchObject({ choice: { agent: "Codex", model: "gpt-6.1-sol" }, fallback });
    expect(shown.details?.fallback).toMatchObject(fallback);
    expect(shown.details?.fallback?.slot).toBeUndefined();
    expect(fallbackStory(shown.details?.fallback, "phase", "Codex")).toEqual({ heading: "This phase started on the fallback",
      body: expect.stringMatching(/97% when the phase began, at or above your 95% threshold\. The first choice was Claude Code · Opus 5\.5 · medium\. The phase finishes on Codex\.$/) });
    expect(readFileSync(file, "utf8")).toBe(before);
  });
});

// AC-ROUTE-02: once every fallback is skipped or refused, the outcome is explicit. Under Threshold a blocked first choice
// keeps its own wait or stop; once a launch was refused, exhausting the remaining positions stops with that refusal.
describe("exhausting the configured fallbacks (AC-ROUTE-02)", () => {
  it.each([true, false])("keeps the first choice's own usage outcome when every fallback was skipped under Threshold (resume after limit: %s)", async (resumeAfterUsageLimit) => {
    const refused: ScenarioSession = { actions: [{ refuse: { rateLimitType: "seven_day", resetsAt: Math.floor(Date.now() / 1000) + 3_600 } }, { exit: 1 }] };
    const h = await fixture([refused], new SetClaude(weekly(100)), { withCodex: true, codexPercent: 96 });
    expect(await h.engine.changeSettings({ resumeAfterUsageLimit })).toEqual({ ok: true });
    writeModelDefaults(h.env, {}, { enabled: true, threshold: 95 });
    await applyChoices(h.engine);
    expect((await h.engine.start({ refinementConfirmed: true })).ok).toBe(true);
    await h.engine.settled();
    const ids = h.engine.record.phases["1"]!.sessionIds;
    expect(ids).toHaveLength(1);
    expect(h.engine.sessionRecord("1", ids[0]!)).toMatchObject({ agentId: "claude_code", launch: { fallback: { used: false, limit: { agentId: "claude_code", percent: 100 }, reason: expect.stringMatching(/^Fallback 1 \(GPT-6\.1-Sol\): .*read 96%/) } } });
    if (resumeAfterUsageLimit) {
      expect(h.engine.waitingPhaseKey()).toBe("1");
      expect(h.engine.record.phases["1"]!.stop).toBeUndefined();
    } else {
      expect(h.engine.waitingPhaseKey()).toBeUndefined();
      expect(h.engine.stoppedPhaseKey()).toBe("1");
      expect(h.engine.record.phases["1"]!.stop?.kind).not.toBe("selection");
    }
    expect(h.claudeCalls()).toHaveLength(1);
    expect(codex!.calls().filter(call => call.method === "thread/start" || call.method === "turn/start")).toHaveLength(0);
  });

  it("stops with the refusal once the first choice and its only fallback were both refused before work, and relaunches neither", async () => {
    if (process.platform === "win32") return;
    const first: ScenarioSession = { actions: [{ replay: "usage-limit/controlled-before-work.jsonl" }, { exit: 1 }] };
    const h = await fixture([first], new SetClaude(weekly(1)), { withCodex: true });
    codex!.set({ dynamicRecord: true, stateDirectory: h.stateDirectory, mismatch: true, usage: codexUsage(10) });
    writeModelDefaults(h.env, {}, { enabled: true, threshold: 95 });
    await applyChoices(h.engine);
    expect((await h.engine.start({ refinementConfirmed: true })).ok).toBe(true);
    await h.engine.settled();
    const ids = h.engine.record.phases["1"]!.sessionIds;
    expect(ids).toHaveLength(2);
    expect(h.engine.sessionRecord("1", ids[0]!)!.runs[0]).toMatchObject({ preWorkRefusal: { kind: "quota" } });
    const codexAttempt = h.engine.sessionRecord("1", ids[1]!)!;
    expect(codexAttempt).toMatchObject({ agentId: "codex", launch: { attemptedSlots: [0, 1], fallback: { slot: 1 } }, runs: [{ preWorkRefusal: { kind: "selection" } }] });
    // The refused fallback's stop stands, naming the refusal and the choice it refused, for the person to recover.
    expect(h.engine.stoppedPhaseKey()).toBe("1");
    const stop = h.engine.record.phases["1"]!.stop!;
    expect(stop.kind).toBe("selection");
    expect(stop.checks.flatMap(check => check.facts ?? []).join(" ")).toMatch(/Codex refused the recorded model.*no work was dispatched\. This launch was on Codex · GPT-6\.1-Sol · high\. Chosen from: The fallback/);
    expect(h.engine.startedSessionOf("1")).toBeUndefined();
    expect(h.claudeCalls()).toHaveLength(1);
    expect(codex!.calls().filter(call => call.method === "turn/start")).toHaveLength(0);
  });
});

// AC-USAGE-01 and AC-USAGE-02: a Cursor first choice on Composer 2.5 with a Codex fallback under the threshold policy.
// The controlled `agent usage --json` reads Cursor's limit for its own models at 97% unless the test changes it; anything
// Kiln can't tie to this account and the last five minutes is unknown, which keeps the first choice.
// Cursor execution qualifies only on macOS, so elsewhere every Cursor route is skipped.
describe.skipIf(process.platform !== "darwin")("the Grok Build limit reading behind a threshold decision", () => {
  const FIRST = { agentId: "cursor", model: "composer-2.5", parameters: { fast: false } };
  const REPORT = (percent: number, changes: Record<string, unknown> = {}) => JSON.stringify({ status: "ok", plan: "Pro", period: "monthly", usedPercent: percent, resetsAt: "2026-12-15T16:44:36Z", payAsYouGo: { mode: "disabled" }, partialFailure: null, ...changes });
  afterEach(() => { vi.useRealTimers(); });

  async function cursorFirst(env: Record<string, string> = {}, panel?: string) {
    const h = await fixture([], new SetClaude(weekly(20)), { withCodex: true });
    const bin = join(h.sandbox.root, "bin");
    Object.assign(h.tools, { cursor: installCursorPicker(bin) });
    const panelFile = join(h.sandbox.root, "usage-report.json");
    if (panel !== undefined) writeFileSync(panelFile, panel);
    // Cursor's skills are read from HOME: point it at the sandbox, whose .claude holds the fixture's skills, not the developer's own.
    symlinkSync(h.env.CLAUDE_CONFIG_DIR!, join(h.sandbox.root, ".claude"));
    Object.assign(h.env, { HOME: h.sandbox.root, PATH: bin + delimiter + h.env.PATH, KILN_CURSOR_FIXTURE: "personal", KILN_CURSOR_FIXTURE_COMPOSER: "1", KILN_CURSOR_TEST_ROOT: h.sandbox.root, KILN_CURSOR_USAGE_REPORT: panelFile, ...env });
    await h.engine.refreshAgents();
    writeFileSync(writeModelDefaults(h.env, {}), JSON.stringify({ schemaVersion: 4, fallback: { use: "threshold", threshold: 95 },
      rows: { standard: { first: FIRST, fallbacks: [{ agentId: "codex", family: "sol", effort: "high" }] } } }));
    expect(await h.engine.loadCursorChoices([FIRST])).toBeUndefined();
    await applyChoices(h.engine);
    await waitFor(() => !h.engine.billing.pending);
    const route = phaseRoute(h)!;
    expect(route.skipped, "a qualified preset").toBeUndefined();
    return { h, panelFile, spec: route.model };
  }
  const phaseRoute = (h: Harness) => buildSnapshot(h.engine).agents.find(a => a.agentId === "cursor")?.spendingRoutes?.find(r => r.activity === "Phase 1");
  const decide = (h: Harness) => (h.engine as unknown as { decideLaunch(key: string, endsWait: boolean): Promise<{ choice: { agentId: string }; launch: { fallback?: { used?: boolean } } }> }).decideLaunch("1", false);
  /** The account facts' reading for the Cursor model, as `kiln account --json` gives it. */
  const modelUsage = (h: Harness, spec: string) => {
    const history = readHistory(readWork(stateRoot(h.env), h.stateDirectory));
    try {
      const facts = accountFacts(readWork(stateRoot(h.env), h.stateDirectory), buildSnapshot(h.engine), true, history) as { agent: string; model_usage?: { model: string; usage: unknown }[]; other_agents: { agent: string; model_usage?: { model: string; usage: unknown }[] }[] };
      const cursor = facts.agent === "cursor" ? facts : facts.other_agents.find(entry => entry.agent === "cursor");
      return cursor?.model_usage?.find(entry => entry.model === spec)?.usage;
    } finally { history.dispose(); }
  };

  it.each([
    ["names a partial failure", {}, REPORT(99, { partialFailure: { reason: "billing unavailable" } })],
    ["gives no percent", {}, REPORT(99, { usedPercent: null })],
    ["can't be read", { KILN_CURSOR_USAGE_FAILS: "1" }, undefined],
  ] as const)("treats usage as unknown and keeps the Grok Build first choice when the usage report %s", async (_, env, panel) => {
    const { h, spec } = await cursorFirst({ ...env }, panel);
    expect(phaseRoute(h)?.meter).toBeUndefined();
    expect(h.engine.headsUp()?.forecast?.slot ?? 0).toBe(0);
    expect(modelUsage(h, spec)).toMatchObject({ value: null, observed_at: null, reason: "Applicable usage unknown." });
    expect(await decide(h)).toMatchObject({ choice: { agentId: "cursor" } });
    expect(codex!.calls().filter(call => call.method === "turn/start")).toHaveLength(0);
  });

  it("reads an explicit 0% as a known reading, never as unknown", async () => {
    const { h, spec } = await cursorFirst({}, REPORT(0));
    const meter = phaseRoute(h)?.meter;
    expect(meter).toMatchObject({ label: "Grok Build models", percent: 0, observedAt: expect.any(String) });
    expect(modelUsage(h, spec)).toMatchObject({ value: { label: "Grok Build models", percent: 0 }, observed_at: meter!.observedAt, reason: null });
    expect(h.engine.cursorUsage(spec)).toMatchObject({ percent: 0 });
    const reading = h.engine.accountReadings().find(one => one.agentId === "cursor")!;
    expect(reading.limits).toEqual([expect.objectContaining({ label: "Grok Build models", percent: 0 })]);
    expect(reading.limits[0]!.state).not.toBe("unknown");
    expect(await decide(h)).toMatchObject({ choice: { agentId: "cursor" } });
  });

  it("treats usage as unknown when another account signs in while the usage is read", async () => {
    const { h, spec } = await cursorFirst({}, REPORT(97));
    expect(phaseRoute(h)?.meter).toMatchObject({ percent: 97 });
    // Another account signs in during the next account reading's usage read: that attempt gives no reading.
    const switched = join(tmpdir(), `kiln-cursor-switch-${process.pid}-${Date.now()}`);
    Object.assign(h.env, { KILN_CURSOR_USAGE_SWITCH_USER: switched, KILN_CURSOR_FIXTURE_USER_FILE: switched });
    await h.engine.readers.cursor.readCursorAccount();
    expect(phaseRoute(h)?.meter).toBeUndefined();
    expect(h.engine.headsUp()?.forecast?.slot ?? 0).toBe(0);
    expect(modelUsage(h, spec)).toMatchObject({ value: null, reason: "Applicable usage unknown." });
    // The 97% isn't shown as current: the limit reads Unknown, with when the attempt failed and when the last good reading was.
    const reading = h.engine.accountReadings().find(one => one.agentId === "cursor")!;
    expect(reading).toMatchObject({ status: "failed", failed: { at: reading.readAt, lastGoodAt: expect.any(String) }, plan: "Pro",
      limits: [{ label: "Grok Build models", state: "unknown" }] });
    expect(reading.limits.some(limit => limit.percent !== undefined)).toBe(false);
  });

  it("shows a known reading with its time, stops using it once it is older than the schedule's interval plus two minutes, and decides on a fresh one at launch", async () => {
    const { h, panelFile, spec } = await cursorFirst({}, REPORT(97));
    const meter = phaseRoute(h)?.meter;
    expect(meter).toMatchObject({ label: "Grok Build models", percent: 97, observedAt: expect.any(String) });
    expect(modelUsage(h, spec)).toMatchObject({ value: { label: "Grok Build models", percent: 97 }, observed_at: meter!.observedAt, reason: null });
    expect(h.engine.headsUp()?.forecast).toMatchObject({ slot: 1, limit: { label: "Grok Build models", percent: 97 } });
    expect(h.engine.cursorUsage(spec)).toMatchObject({ percent: 97 });
    vi.useFakeTimers({ toFake: ["Date"] });
    // A reading is still current a minute past the five-minute interval.
    vi.setSystemTime(Date.parse(meter!.observedAt) + 6 * 60_000);
    expect(h.engine.cursorUsage(spec)).toMatchObject({ percent: 97 });
    vi.setSystemTime(Date.parse(meter!.observedAt) + 7 * 60_000 + 1000);
    expect(h.engine.cursorUsage(spec)).toBeUndefined();
    expect(h.engine.headsUp()?.forecast?.slot ?? 0).toBe(0);
    vi.useRealTimers();
    // The account drops to 10% between the forecast and the launch: the launch reads it again and stays on Cursor.
    writeFileSync(panelFile, REPORT(10));
    const fresh = await decide(h);
    expect(fresh).toMatchObject({ choice: { agentId: "cursor" } });
    expect(fresh.launch.fallback).toBeUndefined();
    expect(phaseRoute(h)?.meter).toMatchObject({ percent: 10 });
    // Back at 97%, the launch reads that and turns to the fallback (whose own launch checks fail outside a run here).
    writeFileSync(panelFile, REPORT(97));
    expect(await decide(h)).toMatchObject({ launch: { fallback: { limit: { agentId: "cursor", label: "Grok Build models", percent: 97 }, threshold: 95 } } });
  });
});

describe("each choice is measured against its own agent's threshold (Kiln Accounts and Usage AC-THRESH-02, AC-THRESH-04)", () => {
  type Decided = { choice: { agentId: string }; launch: { fallback?: { used: boolean; slot?: number; threshold?: number; limit?: { agentId: string; percent?: number }; skipped?: string[] } } };
  const decide = (h: Harness, key: string) => (h.engine as unknown as { decideLaunch(key: string, endsWait: boolean): Promise<Decided> }).decideLaunch(key, false);

  // Cursor execution qualifies only on macOS, so elsewhere the Cursor fallback is skipped as not ready before its threshold is read.
  it.skipIf(process.platform !== "darwin")("keeps a first choice on Claude Code at 90% under its 95, and skips a fallback on Grok Build at 82% under its 80, in the preview and the launch", async () => {
    const claude = new SetClaude(weekly(90));
    const h = await fixture([landingSession("src/three.txt")], claude, { withCodex: true });
    const bin = join(h.sandbox.root, "bin");
    Object.assign(h.tools, { cursor: installCursorPicker(bin) });
    h.env.PATH = bin + delimiter + h.env.PATH;
    Object.assign(h.env, { KILN_CURSOR_FIXTURE: "personal", KILN_CURSOR_FIXTURE_COMPOSER: "1" });
    // The catalog offers Composer 2.5, which Cursor's reported limit counts for.
    h.env.KILN_CURSOR_TEST_ROOT = h.sandbox.root;
    // Cursor finds the method's skills under HOME, so the sandbox's own skills stand in for the person's, as configureCursorOnly
    // does: a machine with the Enso Method installed would otherwise pass this on its real skills, and a clean one fail.
    h.env.HOME = h.sandbox.root;
    symlinkSync(h.env.CLAUDE_CONFIG_DIR!, join(h.sandbox.root, ".claude"));
    h.env.KILN_CURSOR_USAGE_REPORT = join(h.sandbox.root, "cursor-usage.json");
    writeFileSync(h.env.KILN_CURSOR_USAGE_REPORT, JSON.stringify({ status: "ok", plan: "Pro", period: "monthly", usedPercent: 82, resetsAt: "2026-12-15T16:44:36Z", payAsYouGo: { mode: "disabled" }, partialFailure: null }));
    await h.engine.refreshAgents();
    const cursor = { agentId: "cursor", model: "composer-2.5", parameters: { fast: false } };
    // Claude Code at Kiln's 95, which the file doesn't hold, and Cursor CLI at 80.
    writeFileSync(writeModelDefaults(h.env, {}), JSON.stringify({ schemaVersion: 5, fallback: { use: "threshold", thresholds: { cursor: 80 } },
      rows: { standard: { fallbacks: [cursor, { agentId: "codex", family: "sol", effort: "high" }] } } }));
    expect(await h.engine.loadCursorChoices([cursor])).toBeUndefined();
    await applyChoices(h.engine);
    await waitFor(() => !h.engine.billing.pending);
    expect(h.engine.fallbackThresholds).toEqual({ claude_code: 95, codex: 95, cursor: 80, antigravity: 95 });

    // Claude Code at 90% keeps the activity: no forecast, the first choice used, and the launch on it with no fallback.
    expect(h.engine.headsUp()).toBeUndefined();
    expect(row(h.engine, "1").model?.choices?.[0]).toMatchObject({ slot: 0, standing: "used" });
    expect(row(h.engine, "1").model?.choices?.[1]).toMatchObject({ slot: 1, standing: "skipped", why: "Grok Build's Grok Build models read 82%, at or above the 80% threshold." });
    const kept = await decide(h, "1");
    expect(kept.choice.agentId).toBe("claude_code");
    expect(kept.launch.fallback).toBeUndefined();

    // Past Claude Code's own 95, the list opens; Cursor CLI at 82% is skipped on its own 80, and Codex takes the activity.
    claude.reading = weekly(97);
    await claude.refreshAccount();
    expect(h.engine.headsUp()?.forecast).toMatchObject({ slot: 2, choice: { agentId: "codex" }, limit: { agent: "Claude Code", percent: 97 }, threshold: 95,
      skipped: [expect.stringContaining("Grok Build's Grok Build models read 82%, at or above the 80% threshold.")] });
    await h.engine.start({ refinementConfirmed: true });
    await waitFor(() => h.engine.startedSessionOf("1") !== undefined || h.engine.stoppedPhaseKey() !== undefined);
    const session = h.engine.sessionRecord("1", h.engine.record.phases["1"]!.sessionIds[0]!)!;
    expect(session).toMatchObject({ agentId: "codex", launch: { fallback: { used: true, slot: 2, limit: { agentId: "claude_code", percent: 97 }, threshold: 95,
      skipped: [expect.stringMatching(/^Fallback 1 \(.*\): Grok Build's Grok Build models read 82%, at or above the 80% threshold\.$/)] } } });
  });

  it("records the threshold of the agent whose limit opened the list, and every line that names it says that one", async () => {
    const claude = new SetClaude(weekly(85));
    const h = await fixture([landingSession("src/three.txt")], claude, { withCodex: true });
    // Claude Code at 90 and Codex at Kiln's 95: a 92% reading on Claude Code is past its own threshold, not Codex's.
    writeSettings(h.env, { fallback: { use: "threshold", thresholds: { claude_code: 90 } } });
    await applyChoices(h.engine);
    // Below it, the fallback in the choice list is used once Claude Code reaches its own 90%.
    expect(row(h.engine, "1").model?.choices?.[1]).toMatchObject({ slot: 1, why: "used if Claude Code reaches 90% of its limit" });
    claude.reading = weekly(92);
    await claude.refreshAccount();
    expect(h.engine.headsUp()).toMatchObject({ key: "1", forecast: { choice: { agentId: "codex" }, limit: { agent: "Claude Code", percent: 92 }, threshold: 90 } });
    expect(row(h.engine, "1").model?.forecast).toMatchObject({ threshold: 90 });
    // The choice list names the first choice's own threshold, not Codex's.
    expect(row(h.engine, "1").model?.choices?.[0]).toMatchObject({ slot: 0, standing: "skipped", why: "Claude Code's Weekly read 92%, at or above the 90% threshold." });
    await h.engine.start({ refinementConfirmed: true });
    await waitFor(() => h.engine.startedSessionOf("1") !== undefined || h.engine.stoppedPhaseKey() !== undefined);
    const session = h.engine.sessionRecord("1", h.engine.record.phases["1"]!.sessionIds[0]!)!;
    // The saved decision keeps one number, that agent's threshold.
    expect(session).toMatchObject({ agentId: "codex", launch: { fallback: { used: true, limit: { agentId: "claude_code", percent: 92 }, threshold: 90 } } });
    expect(h.events.filter(event => event.kind === "message" && event.text.includes("started on the fallback"))).toEqual([{ kind: "message",
      text: expect.stringContaining("Claude Code's Weekly read 92%, at or above the 90% threshold") }]);
    const shown = row(h.engine, "1");
    expect(shown.model?.fallback).toMatchObject({ used: true, threshold: 90, limit: { agent: "Claude Code", percent: 92 } });
    expect(shown.details?.fallback).toMatchObject({ used: true, threshold: 90 });
    // The card of the activity that started on the fallback names the same.
    expect(buildSnapshot(h.engine).current?.fallback).toMatchObject({ used: true, threshold: 90 });
  });
});
