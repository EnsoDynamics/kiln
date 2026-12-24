// An account's threshold with phases in parallel (Kiln Parallel Phases AC-THRESH-01, AC-THRESH-02,
// AC-CARD-01), through the engine against real Git with the stand-in claude, the Codex work
// stand-in and a Claude account reader whose reading the test sets: two phases start together, the
// second counts the first on Claude Code and goes to its fallback, and the Accounts card shows both.

import { existsSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { RUN_KEY } from "../state/activity-keys.js";
import type { AccountView } from "../account/claude-account.js";
import type { ClaudeInfoSource } from "../account/claude-info.js";
import { auditKey } from "../audit/workflow.js";
import { codexWorkFixture } from "../test-support/codex-work-fixture.js";
import { startFixtureController } from "../test-support/controller-server.js";
import { waitFor as poll, type Harness } from "../test-support/engine-harness.js";
import { reviewCodexFixtureWarning, writeModelDefaults, writeSettings } from "../test-support/model-choices.js";
import { drivenRun, parallelSession, planOf } from "../test-support/parallel-run.js";
import { ScriptedClaude, signedIn, usageRow, type ScriptedReading } from "../test-support/scripted-claude.js";
import { closenessWords, handedOverLine, tagText } from "../../view/src/lib/accounts.js";
import { fallsBackWords } from "../models/thresholds.js";
import { Engine } from "./engine.js";
import { prdTreeAtHead } from "./worktree-setup.js";
import { buildSnapshot } from "./snapshot.js";

let harness: Harness | undefined;
let codex: ReturnType<typeof codexWorkFixture> | undefined;
afterEach(async () => { await harness?.cleanup(); harness = undefined; await codex?.sandbox.cleanup(); codex = undefined; });
const waitFor = (condition: () => boolean) => poll(condition, 60_000);
// The stand-in can reach its gate before Kiln records the first response that starts a session.
const waitForStarts = (engine: Engine, ...ids: string[]) => waitFor(() => ids.every(id => engine.startedSessionOf(id) !== undefined));

/** A Claude account reader that answers every reading at once with the reading the test set last. */
class SetClaude implements ClaudeInfoSource {
  account: AccountView | undefined;
  readonly models = new ScriptedClaude(() => new Date()).models;
  readonly modelListError = undefined;
  private readonly listeners = new Set<() => void>();
  constructor(public reading: ScriptedReading) {}
  refreshAccount(): Promise<void> {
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

const weekly = (percent: number) => signedIn([usageRow("session", 20), usageRow("weekly_all", percent)]);
const codexUsage = (percent: number) => ({ accountId: "proof-account", ordinaryUsageAllowed: true, rateLimits: {}, rateLimitsByLimitId: { codex: { limitId: "codex", primary: { usedPercent: percent, windowDurationMins: 300 } } } });

/** A parallel run whose Claude Code account reads Weekly at `percent`, with Codex as fallback at Kiln's 95. */
async function run(dependencies: string[], percent: number, options: { codexPercent?: number; atMost?: 2 | 3; auditCycles?: boolean; files?: Record<string, string>; extraFolders?: string[] } = {}) {
  const { codexPercent = 10, ...harnessOptions } = options;
  const claude = new SetClaude(weekly(percent));
  // Kiln's stop ends a session that waits at a gate sooner than its default half minute.
  const made = await drivenRun(dependencies, { ...harnessOptions, engineOptions: { claude, stopWaitMs: 500 } });
  const h = harness = made.h;
  codex = codexWorkFixture();
  Object.assign(h.tools, { codex: codex.options.executable });
  codex.configureEnvironment(h.env);
  codex.set({ dynamicRecord: true, stateDirectory: h.stateDirectory, usage: codexUsage(codexPercent), itemFirst: true, hang: true });
  h.engine.close();
  const prdTree = await prdTreeAtHead({ git: h.tools.git, env: h.env }, h.repository, h.engine.paths.prdDirectoryFromRoot);
  h.engine = new Engine({ prdTree: prdTree!, paths: h.engine.paths, record: h.engine.record, tools: h.tools, env: h.env, stateDirectory: h.stateDirectory, originRetryMs: 0, sleepReader: { next: async () => [] }, onTerminal: event => h.events.push(event), claude, stopWaitMs: 500 });
  writeModelDefaults(h.env, {}, { enabled: true, threshold: 95 });
  h.engine.modelChoicesChanged();
  await h.engine.refreshAgents();
  await waitFor(() => !h.engine.readers.claude_code.state.pending && !h.engine.readers.codex.state.pending);
  await reviewCodexFixtureWarning(h.engine, h.env);
  await h.engine.refreshBilling();
  return { ...made, h, claude };
}

describe("phases in parallel on one account", () => {
  it.each([
    [10, { headline: "Phase 4 starts on Codex", detail: "Claude Code’s weekly limit is at 92%. A second phase only starts there below 90%." }],
    [92, { headline: "Phase 4 still starts on Claude Code", detail: "Claude Code’s weekly limit is at 92%. Codex is used up. No other choice can take it." }],
  ] as const)("starts the second phase on an empty Codex account at %i percent and reports where the next phase starts", async (codexPercent, next) => {
    // Phase 3 waits for phase 1; phase 4 waits for no phase, so it is the one Kiln would start first if a place were free.
    const { h, gate, script } = await run(["None", "None", "1", "None"], 92, { codexPercent });
    const { engine } = h;
    script({ 1: [parallelSession("src/1.txt", { waits: gate.path("1") })], 2: [parallelSession("src/2.txt", { waits: gate.path("2") })] });
    // Before Start, with no phase on it, Phase 1 would meet Claude Code's own 95%.
    expect(engine.forecastAgent("1")).toBe("claude_code");
    // Forecast beside a phase already decided on Claude Code in the same pass, Phase 2 would meet 90% and go to Codex (carried forward from Phase 4).
    expect(engine.forecastAgent("2", ["claude_code"])).toBe("codex");
    // The accounts are about phase 1 as the next work, which nothing is in progress on yet (Kiln Follow Your Run UI AC-ACCOUNTS-01).
    expect(engine.accountsContext(RUN_KEY, false).subject).toMatchObject({ inUse: false });
    await engine.start({ refinementConfirmed: true });
    await gate.reached("1");
    await waitForStarts(engine, "1", "2");

    // The first of the two was measured against 95% and stayed; the second counted it and met 90%, which Weekly at 92% is past (AC-THRESH-01).
    expect(engine.startedSessionOf("1")).toMatchObject({ agentId: "claude_code" });
    expect(engine.startedSessionOf("1")!.launch?.fallback?.used).toBeFalsy();
    expect(engine.startedSessionOf("2")).toMatchObject({ agentId: "codex", launch: { fallback: { used: true, threshold: 90, limit: { agentId: "claude_code", label: "Weekly", percent: 92 } } } });

    await waitFor(() => engine.phasesInProgress().length === 2 && buildSnapshot(engine).accounts.entries.some(entry => entry.agentId === "codex" && entry.tag === "in_use"));
    const entries = buildSnapshot(engine).accounts.entries;
    const [claudeEntry, codexEntry] = entries;
    // Both accounts are In use, Claude Code first: phase 1, the earlier phase, is on it (AC-CARD-01).
    expect([claudeEntry!.agentId, codexEntry!.agentId]).toEqual(["claude_code", "codex"]);
    expect([tagText(claudeEntry!), tagText(codexEntry!)]).toEqual(["In use now", "In use now"]);
    expect(codexEntry).not.toHaveProperty("closeness");
    // With one phase on each, each marks its own 95%, and the line beneath gives the rule (AC-THRESH-02 rows 1 and 2).
    expect(claudeEntry).toMatchObject({ threshold: 95, phases: 1, rule: { own: 95, maximum: 2, phases: 1 } });
    expect(claudeEntry!.limits.find(limit => limit.label === "Weekly")).toMatchObject({ percent: 92, near: true });
    expect(claudeEntry!.limits.find(limit => limit.label === "Weekly")!.past).toBeUndefined();
    expect(fallsBackWords(claudeEntry!.rule!.own, claudeEntry!.rule)).toBe("Falls back at 90% while two phases are in progress on it · 95% for one");
    // Phase 4 would meet the lowered threshold on both accounts; Phase 2 names the figure it met.
    expect(closenessWords(claudeEntry!)).toEqual(next);
    // Phase 3 waits for phase 1, so phase 4 is the one the schedule starts next, and its row carries the fallback (Kiln Follow Your Run UI AC-PLAN-02).
    // With Codex at 92% too, nothing passes its first choice over for it.
    expect(engine.headsUps()).toMatchObject(codexPercent === 92 ? [] : [{ key: "4", forecast: { choice: { agentId: "codex" }, limit: { agent: "Claude Code", percent: 92 }, threshold: 90 } }]);
    expect(buildSnapshot(engine).phases.filter(row => row.model?.forecast).map(row => row.id)).toEqual(codexPercent === 92 ? [] : ["4"]);
    // Phase 2 has its place whether or not its agent has answered: phase 4 is still the next, at the figure beside one phase on each (AC-PLAN-02, AC-ACCOUNTS-02).
    const answered = engine.startedSessionOf.bind(engine);
    const unanswered = vi.spyOn(engine, "startedSessionOf").mockImplementation(key => key === "2" ? undefined : answered(key));
    const isBusy = engine.sessionBusy.bind(engine);
    const idle = vi.spyOn(engine, "sessionBusy").mockImplementation(key => key !== "2" && isBusy(key));
    expect(engine.headsUps().map(one => [one.key, one.forecast.threshold])).toEqual(codexPercent === 92 ? [] : [["4", 90]]);
    unanswered.mockRestore(); idle.mockRestore();
    expect(claudeEntry!.phasesHandedOver!.map(one => handedOverLine(one, new Date()))).toEqual(["Phase 2 started on Codex: Weekly was past the 90% it met."]);

    // Chosen One at a time while both still run, each account's own threshold stands and the tags stay (AC-THRESH-01, AC-CARD-01).
    expect(await engine.changeModel({ phase: "3" }, { agentId: "codex", model: "gpt-6.1-sol", effort: "low" })).toMatchObject({ ok: true });
    expect(await engine.changeSettings({ phasesRun: { choice: "one_at_a_time" } })).toMatchObject({ ok: true });
    const [claudeAfter, codexAfter] = buildSnapshot(engine).accounts.entries;
    expect(claudeAfter).toMatchObject({ agentId: "claude_code", threshold: 95 });
    expect(claudeAfter!.rule).toBeUndefined();
    expect([tagText(claudeAfter!), tagText(codexAfter!)]).toEqual(["In use now", "In use now"]);
    expect(engine.accountsContext(undefined, false).subject?.name).toBe("phase 3");
    // Until both are done, no phase starts: the rows, the heading and a pause of one alone all say so (Kiln Follow Your Run UI AC-SESSION-02, AC-PARALLEL-02).
    const turns = buildSnapshot(engine);
    expect(turns.phases.slice(2).map(row => row.waits)).toEqual(["3", "4"].map(() => ({ reason: "after", phases: ["1", "2"] })));
    expect(turns.workHeading).toEqual({ heading: "Two phases in progress", next: "Phase 3 starts when both are done" });
    expect(turns.work![0]!.pauseAlone!.line).toBe("Only phase 1. Phase 2 carries on. Phases 3 and 4 wait for it.");
    // Phase 3 starts on Codex by choice, so the Claude line names no fallback for it.
    expect(closenessWords(claudeAfter!)).toBeUndefined();
    expect(engine.forecastAgent("4")).toBe("claude_code");
    gate.open("1");
  });

  it("name, on the card's first line, the phase Kiln would start if a place were free, passing over one it would hold back for an account at its limit (AC-CARD-01)", async () => {
    // Phase 3 waits for phase 1. Phases 4 and 5 are independent, with a different account for 5.
    const { h, gate, script } = await run(["None", "None", "1", "None", "None"], 87, { codexPercent: 96 });
    const { engine } = h;
    script({ 1: [parallelSession("src/1.txt", { waits: gate.path("1") })], 2: [parallelSession("src/2.txt", { waits: gate.path("2") })] });
    await engine.start({ refinementConfirmed: true });
    await gate.reached("1", "2");
    await waitFor(() => engine.phasesInProgress().length === 2);
    expect(await engine.changeModel({ phase: "5" }, { agentId: "codex", model: "gpt-6.1-sol", effort: "low" })).toMatchObject({ ok: true });
    const subject = () => engine["nextBesidePlaces"](engine["unfinishedActivityKeys"](), new Set(engine.phasesInProgress()));
    // Every place held: phase 4 is the one Kiln would start if one came free.
    expect(subject()).toBe("4");
    const before = buildSnapshot(engine);
    expect(before.phases.find(row => row.id === "4")).toMatchObject({ state: "next", waits: { reason: "no_place" } });
    expect(closenessWords(before.accounts.entries[0]!)).toEqual({ headline: "3 points from its 90% mark", detail: "Phase 4 still starts there: no other choice can take it." });
    // Phase 2 waiting at Claude Code's limit: phase 4 waits for usage, so Next goes to phase 5 on Codex.
    engine.record.phases["2"]!.wait = { since: new Date().toISOString(), sessionId: engine.latestSession("2")!.sessionId, run: 1, checks: [], checkedAt: new Date().toISOString() };
    try {
      expect(subject()).toBe("5");
      const snapshot = buildSnapshot(engine);
      expect(snapshot.phases.find(row => row.id === "4")).toMatchObject({
        state: "planned", waits: { reason: "account_at_limit", agent: "Claude Code" },
      });
      expect(snapshot.phases.find(row => row.id === "5")).toMatchObject({ state: "next", waits: { reason: "no_place" } });
      expect(closenessWords(snapshot.accounts.entries[0]!)).toBeUndefined();
    } finally { delete engine.record.phases["2"]!.wait; }
    gate.open("1");
    gate.open("2");
  });

  it("keep a second phase on an account below the figure two phases meet, tag it In use by 2 phases, and cap the next phase at the figure beside one", async () => {
    const { h, gate, script } = await run(["None", "None", "None"], 87);
    const { engine } = h;
    script({ 1: [parallelSession("src/1.txt", { waits: gate.path("1") })], 2: [parallelSession("src/2.txt", { waits: gate.path("2") })] });
    await engine.start({ refinementConfirmed: true });
    await gate.reached("1", "2");
    await waitForStarts(engine, "1", "2");
    // Phase 2 counted phase 1 and met 90%, which Weekly at 87% is below (AC-THRESH-01).
    expect(engine.startedSessionOf("2")).toMatchObject({ agentId: "claude_code" });
    expect(engine.startedSessionOf("2")!.launch?.fallback?.used).toBeFalsy();

    await waitFor(() => engine.phasesInProgress().length === 2 && buildSnapshot(engine).accounts.entries[0]?.phases === 2);
    const [claudeEntry] = buildSnapshot(engine).accounts.entries;
    // Two phases on Claude Code: tagged with the count, the 90% in force marked, the rule from two (AC-CARD-01, AC-THRESH-02 rows 1 and 2).
    expect(claudeEntry).toMatchObject({ agentId: "claude_code", threshold: 90, rule: { own: 95, maximum: 2, phases: 2 } });
    expect(tagText(claudeEntry!)).toBe("In use by 2 phases");
    // Phase 3 would start beside at most one other, so it meets 90%, not 85%: it stays on Claude Code until Weekly passes 90 (row 3).
    expect(closenessWords(claudeEntry!)).toEqual({ headline: "3 points from falling back to Codex" });
    expect(engine.headsUp()).toBeUndefined();

    expect(await engine.changeSettings({ phasesRun: { choice: "one_at_a_time" } })).toMatchObject({ ok: true });
    const claudeAccount = () => buildSnapshot(engine).accounts.entries.find(entry => entry.agentId === "claude_code");
    expect(claudeAccount()).toMatchObject({ threshold: 95, phases: 2 });
    expect(claudeAccount()).not.toHaveProperty("rule");
    expect(await engine.changeSettings({ phasesRun: { choice: "in_parallel" } })).toMatchObject({ ok: true });
    for (const use of ["everything", "never"] as const) {
      writeSettings(h.env, { fallback: { use, threshold: 95 } });
      engine.modelChoicesChanged();
      expect(claudeAccount(), use).toMatchObject({ phases: 2 });
      expect(claudeAccount(), use).not.toHaveProperty("rule");
      expect(claudeAccount(), use).not.toHaveProperty("threshold");
    }
    gate.open("1");
    gate.open("2");
  });

  it("counts a waiting phase until another phase lands, then restores the account's own threshold", async () => {
    const { h, gate, script, done, claude } = await run(["None", "None", "1 and 2", "2"], 87);
    const { engine } = h;
    const reset = Math.ceil(Date.now() / 1000) + 3600;
    const wait = gate.path("2");
    script({
      1: [parallelSession("src/1.txt", { waits: gate.path("1") })],
      2: [{ actions: [{ touch: `${wait}.here` }, { waitForFile: wait }, { write: { path: "src/2.txt", content: "Unfinished work\n" } }, { refuse: { rateLimitType: "five_hour", resetsAt: reset } }, { exit: 1 }] }],
    });
    expect(await engine.start({ refinementConfirmed: true })).toEqual({ ok: true });
    await gate.reached("1", "2");
    // Neither unstarted phase could start today even if a place came free.
    expect(await engine.changeModel({ phase: "3" }, { agentId: "codex", model: "gpt-6.1-sol", effort: "low" })).toMatchObject({ ok: true });
    expect(engine.accountsContext(undefined, false).subject?.name).toBe("phase 3");
    expect(closenessWords(buildSnapshot(engine).accounts.entries[0]!)).toBeUndefined();
    claude.reading = signedIn([usageRow("session", 100, new Date(reset * 1000).toISOString()), usageRow("weekly_all", 87)]);
    gate.open("2");
    await waitFor(() => buildSnapshot(engine).inProgress?.some(one => one.waiting?.phaseId === "2") === true);
    const claudeAccount = () => buildSnapshot(engine).accounts.entries.find(entry => entry.agentId === "claude_code")!;
    expect(claudeAccount()).toMatchObject({ phases: 2, threshold: 90 });
    expect(tagText(claudeAccount())).toBe("In use by 2 phases");
    gate.open("1"); await done("1");
    expect(engine.phasesInProgress()).toEqual(["2"]);
    expect(claudeAccount()).toMatchObject({ threshold: 95, rule: { phases: 1 } });
    // A phase whose agent never answered is itself the next to start, and doesn't count itself (Kiln Follow Your Run UI AC-ACCOUNTS-02).
    const unanswered = vi.spyOn(engine, "startedSessionOf").mockReturnValue(undefined);
    expect(engine.accountsContext("2", false)).toMatchObject({ next: { name: "phase 2" }, nextMeets: { claude_code: 95 } });
    unanswered.mockRestore();
  });

  it("does not charge the first launch for a later phase forecast on the same account", async () => {
    const dependencies = ["None", "None"];
    const { h, gate, script } = await run(dependencies, 92, { files: planOf(dependencies, { 2: "**Model tier:** mechanical" }) });
    const { engine } = h;
    writeSettings(h.env, { rows: { mechanical: { fallbacks: [] } }, fallback: { use: "threshold", threshold: 95 } });
    engine.modelChoicesChanged();
    script({ 1: [parallelSession("src/1.txt", { waits: gate.path("1") })], 2: [parallelSession("src/2.txt", { waits: gate.path("2") })] });
    expect(await engine.start({ refinementConfirmed: true })).toEqual({ ok: true });
    await waitFor(() => engine.latestSession("1")?.runs.length === 1);
    expect(engine.latestSession("1")).toMatchObject({ agentId: "claude_code" });
    await gate.reached("1", "2");
    expect(engine.rowOf("2")).toBe("mechanical");
    await waitForStarts(engine, "2");
    expect(engine.startedSessionOf("2")).toMatchObject({ agentId: "claude_code" });
  });

  it("counts both earlier phases at a third launch on the same account", async () => {
    const { h, gate, script } = await run(["None", "None", "None"], 87, { atMost: 3 });
    const { engine } = h;
    script(Object.fromEntries(["1", "2", "3"].map(id => [id, [parallelSession(`src/${id}.txt`, { waits: gate.path(id) })]])));
    expect(await engine.start({ refinementConfirmed: true })).toEqual({ ok: true });
    await waitFor(() => engine.latestSession("3")?.runs.length === 1);
    expect(engine.latestSession("3")).toMatchObject({ agentId: "codex", launch: { fallback: { used: true, threshold: 85 } } });
    await gate.reached("1", "2");
  });

  it("with a later phase alone in progress, names the earlier one that starts next, and shows the later one's account in use after a restart (Kiln Follow Your Run UI AC-ACCOUNTS-01, AC-ACCOUNTS-02)", async () => {
    const dependencies = ["None", "1", "None"];
    const { h, gate, script, done } = await run(dependencies, 87, { files: planOf(dependencies, { 3: "**Model tier:** mechanical" }) });
    const { engine } = h;
    writeSettings(h.env, { rows: { mechanical: { first: { agentId: "codex", family: "sol", effort: "high" }, fallbacks: [] } }, fallback: { use: "threshold", threshold: 95 } });
    engine.modelChoicesChanged();
    script(Object.fromEntries(["1", "2", "3"].map(id => [id, [parallelSession(`src/${id}.txt`, { waits: gate.path(id) })]])));
    expect(await engine.start({ refinementConfirmed: true })).toEqual({ ok: true });
    await gate.reached("1");
    await waitForStarts(engine, "1", "3");
    expect(await engine.changeSettings({ phasesRun: { choice: "one_at_a_time" } })).toMatchObject({ ok: true });
    gate.open("1"); await done("1");
    await waitFor(() => engine.phasesInProgress().join() === "3");
    expect(engine.accountsContext(undefined, false).next?.name).toBe("phase 2");
    // A stop of the whole run is no work of its own: the phase in progress beside it uses its account (AC-ACCOUNTS-01).
    expect(engine.accountsContext(RUN_KEY, false).subject).toMatchObject({ name: "phase 3", inUse: true, agentId: "codex" });
    expect(closenessWords(buildSnapshot(engine).accounts.entries.find(entry => entry.agentId === "claude_code")!)).toEqual({ headline: "8 points from falling back to Codex" });
    await engine.stop("sigint");
    const reopened = h.reopenFromDisk();
    await reopened.decide({ review: true });
    expect(reopened.restartReview).toBeDefined();
    expect(reopened.accountsContext(undefined, false).subject).toMatchObject({ name: "phase 3", inUse: true, agentId: "codex" });
    expect(buildSnapshot(reopened).accounts.entries.filter(entry => entry.tag === "in_use").map(entry => entry.agentId)).toEqual(["codex"]);
  });

  it("orders tied accounts by plan order when the earlier phase started later", async () => {
    const { h, gate, script, done, claude } = await run(["None", "1", "None"], 87);
    const { engine } = h;
    script(Object.fromEntries(["1", "2", "3"].map(id => [id, [parallelSession(`src/${id}.txt`, { waits: gate.path(id) })]])));
    expect(await engine.start({ refinementConfirmed: true })).toEqual({ ok: true });
    await gate.reached("1", "3");
    claude.reading = weekly(92);
    await claude.refreshAccount();
    gate.open("1"); await done("1");
    await waitFor(() => engine.latestSession("2")?.runs.length === 1);
    expect(engine.latestSession("2")).toMatchObject({ agentId: "codex" });
    const entries = buildSnapshot(engine).accounts.entries.filter(entry => entry.tag === "in_use");
    expect(entries.map(entry => [entry.agentId, tagText(entry)])).toEqual([["codex", "In use now"], ["claude_code", "In use now"]]);
  });

  it("keeps a separate PRD's threshold while two phases use the same account", async () => {
    const { h, gate, script, claude } = await run(["None", "None"], 87, { extraFolders: ["other-returns"] });
    const { engine } = h;
    script({
      1: [parallelSession("src/1.txt", { waits: gate.path("1") }), parallelSession("src/other.txt", { waits: gate.path("other") })],
      2: [parallelSession("src/2.txt", { waits: gate.path("2") })],
    });
    expect(await engine.start({ refinementConfirmed: true })).toEqual({ ok: true });
    await gate.reached("1", "2");
    await waitForStarts(engine, "1", "2");
    expect(engine.accountsContext(undefined, false).thresholds?.claude_code).toBe(90);

    const other = await h.engineFor("other-returns");
    claude.reading = weekly(92);
    await claude.refreshAccount();
    expect(await other.changeSettings({ phasesRun: { choice: "in_parallel" } })).toMatchObject({ ok: true });
    expect(await other.start({ refinementConfirmed: true })).toEqual({ ok: true });
    await gate.reached("other");
    await waitForStarts(other, "1");
    expect(other.startedSessionOf("1")).toMatchObject({ agentId: "claude_code" });
    expect(other.accountsContext(undefined, false).thresholds?.claude_code).toBe(95);
    expect(engine.accountsContext(undefined, false).thresholds?.claude_code).toBe(90);
  });

  it.each([[87, "codex"], [88, "claude_code"]] as const)(
    "with Codex at %i percent, dispatches the next phase to %s when another phase is already on Codex",
    async (codexPercent, agentId) => {
      const dependencies = ["None", "None", "2"];
      const files = planOf(dependencies, { 1: "**Model tier:** mechanical", 2: "**Model tier:** demanding" });
      const { h, gate, script, done, claude } = await run(dependencies, 87, { codexPercent, files });
      const { engine } = h;
      writeSettings(h.env, {
        rows: {
          mechanical: { first: { agentId: "codex", family: "sol", effort: "low" }, fallbacks: [] },
          demanding: { fallbacks: [] },
        },
        fallback: { use: "threshold", thresholds: { claude_code: 95, codex: 93 } },
      });
      engine.modelChoicesChanged();
      script({
        2: [parallelSession("src/2.txt", { waits: gate.path("2") })],
        3: [parallelSession("src/3.txt", { waits: gate.path("3") })],
      });
      expect(await engine.start({ refinementConfirmed: true })).toEqual({ ok: true });
      await waitFor(() => existsSync(`${gate.path("2")}.here`) && engine.latestSession("1")?.runs.length === 1);
      expect(engine.latestSession("1")).toMatchObject({ agentId: "codex" });
      // Phase 3 starts after the Claude phase lands, with one phase on the fallback and none on Claude.
      claude.reading = weekly(97);
      gate.open("2"); await done("2");
      await waitFor(() => engine.latestSession("3")?.runs.length === 1);
      expect(engine.latestSession("3")).toMatchObject({ agentId, launch: { fallback: { used: agentId === "codex", threshold: 95 } } });
      if (agentId === "claude_code") expect(engine.latestSession("3")?.launch?.fallback?.reason).toContain("88%");
    },
  );

  it("measures a phase that runs alone and the following audit at the account's own threshold", async () => {
    const { h, gate, script, done } = await run(["None"], 92, {
      auditCycles: true, files: planOf(["None"], { 1: "**Attended:** the person signs in" }),
    });
    const { engine } = h;
    h.useGithubOrigin();
    script({ 1: [parallelSession("src/1.txt", { waits: gate.path("1") })] }, {
      auditSessions: [{ actions: [{ skill: "enso-method:delivery-audit" }, { touch: `${gate.path("audit")}.here` }, { waitForFile: gate.path("audit") }, { result: "Audit ended." }, { exit: 0 }] }],
    });
    const hosted = await startFixtureController({ engine, folderName: "customer-returns", featureName: "Customer returns", token: engine.record.token });
    try {
      expect(await engine.start({ refinementConfirmed: true })).toEqual({ ok: true });
      await waitFor(() => engine.startedSessionOf("1") !== undefined);
      expect(engine.startedSessionOf("1")).toMatchObject({ agentId: "claude_code" });
      await gate.reached("1");
      expect(buildSnapshot(engine).phases[0]?.runsAlone).toEqual({ reason: "attended" });
      gate.open("1"); await done("1");
      await waitFor(() => Boolean(engine.record.completionAudits?.activities.length));
      const [audit] = engine.record.completionAudits!.activities;
      expect(audit?.kind).toBe("delivery_audit");
      const key = auditKey(audit!);
      await waitFor(() => engine.latestSession(key)?.runs.length === 1);
      const launched = engine.latestSession(key)!;
      expect(launched.agentId).toBe("claude_code");
      expect(launched.launch?.candidates?.map(candidate => candidate.agentId)).toEqual(["claude_code", "codex"]);
      expect(launched.launch?.fallback).toBeUndefined();
      await gate.reached("audit");
      gate.open("audit");
    } finally {
      hosted.release();
      await hosted.server.close();
    }
  });
});
