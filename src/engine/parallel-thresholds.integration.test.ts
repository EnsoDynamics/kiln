// An account's threshold with phases in parallel (Kiln Parallel Phases AC-THRESH-01, AC-THRESH-02,
// AC-CARD-01), through the engine against real Git with the stand-in claude, the Codex work
// stand-in and a Claude account reader whose reading the test sets: two phases start together, the
// second counts the first on Claude Code and goes to its fallback, and the Accounts card shows both.

import { afterEach, describe, expect, it } from "vitest";
import type { AccountView } from "../account/claude-account.js";
import type { ClaudeInfoSource } from "../account/claude-info.js";
import { codexWorkFixture } from "../test-support/codex-work-fixture.js";
import { waitFor as poll, type Harness } from "../test-support/engine-harness.js";
import { reviewCodexFixtureWarning, writeModelDefaults } from "../test-support/model-choices.js";
import { drivenRun, parallelSession } from "../test-support/parallel-run.js";
import { ScriptedClaude, signedIn, usageRow, type ScriptedReading } from "../test-support/scripted-claude.js";
import { handedOverLine, nextLine, tagText } from "../../view/src/lib/accounts.js";
import { fallsBackWords } from "../models/thresholds.js";
import { Engine } from "./engine.js";
import { prdTreeAtHead } from "./worktree-setup.js";
import { buildSnapshot } from "./snapshot.js";

let harness: Harness | undefined;
let codex: ReturnType<typeof codexWorkFixture> | undefined;
afterEach(async () => { await harness?.cleanup(); harness = undefined; await codex?.sandbox.cleanup(); codex = undefined; });
const waitFor = (condition: () => boolean) => poll(condition, 60_000);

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

/** A parallel run at up to 2 at once whose Claude Code account reads Weekly at `percent`, with Codex as every row's fallback at Kiln's 95. */
async function run(dependencies: string[], percent: number) {
  const claude = new SetClaude(weekly(percent));
  // Kiln's stop ends a session that waits at a gate sooner than its default half minute.
  const made = await drivenRun(dependencies, { engineOptions: { claude, stopWaitMs: 500 } });
  const h = harness = made.h;
  codex = codexWorkFixture();
  Object.assign(h.tools, { codex: codex.options.executable });
  codex.configureEnvironment(h.env);
  codex.set({ dynamicRecord: true, stateDirectory: h.stateDirectory, usage: codexUsage(10) });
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
  it("start the first beside nothing and the second beside the first, so the second goes to the fallback; the card marks the threshold in force and says where the next phase starts", async () => {
    // Phase 3 waits for phase 1; phase 4 waits for no phase, so it is the one Kiln would start first if a place were free.
    const { h, gate, script } = await run(["None", "None", "1", "None"], 92);
    const { engine } = h;
    script({ 1: [parallelSession("src/1.txt", { waits: gate.path("1") })] });
    // Before Start, with no phase on it, Phase 1 would meet Claude Code's own 95%.
    expect(engine.forecastAgent("1")).toBe("claude_code");
    // Forecast beside a phase already decided on Claude Code in the same pass, Phase 2 would meet 90% and go to Codex (carried forward from Phase 4).
    expect(engine.forecastAgent("2", ["claude_code"])).toBe("codex");
    await engine.start({ refinementConfirmed: true });
    await gate.reached("1");
    await waitFor(() => engine.startedSessionOf("2") !== undefined);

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
    // With one phase on each, each marks its own 95%, and the line beneath gives the rule (AC-THRESH-02 rows 1 and 2).
    expect(claudeEntry).toMatchObject({ threshold: 95, phases: 1, rule: { own: 95, maximum: 2, phases: 1 } });
    expect(claudeEntry!.limits.find(limit => limit.label === "Weekly")).toMatchObject({ percent: 92, near: true });
    expect(claudeEntry!.limits.find(limit => limit.label === "Weekly")!.past).toBeUndefined();
    expect(fallsBackWords(claudeEntry!.rule!.own, claudeEntry!.rule)).toBe("Falls back at 90% while two phases are in progress on it · 95% for one");
    // The next phase, 4, would meet 90% beside phase 1, so it starts on Codex; phase 2 is named with the figure it met (rows 3 and 4).
    expect(nextLine(claudeEntry!, "")).toBe("Close to its threshold. The next phase starts on Codex: Weekly is past the 90% it would meet.");
    // Phase 3 waits for phase 1, so beside nothing on Claude Code it would meet 95%: no heads-up names a fallback for it.
    expect(engine.headsUp()).toBeUndefined();
    expect(claudeEntry!.phasesHandedOver!.map(one => handedOverLine(one, new Date()))).toEqual(["Phase 2 started on Codex: Weekly was past the 90% it met."]);

    // Chosen One at a time while both still run, each account's own threshold stands and the tags stay (AC-THRESH-01, AC-CARD-01).
    expect(await engine.changeModel({ phase: "3" }, { agentId: "codex", model: "gpt-6.1-sol", effort: "low" })).toMatchObject({ ok: true });
    expect(await engine.changeSettings({ phasesRun: { choice: "one_at_a_time" } })).toMatchObject({ ok: true });
    const [claudeAfter, codexAfter] = buildSnapshot(engine).accounts.entries;
    expect(claudeAfter).toMatchObject({ agentId: "claude_code", threshold: 95 });
    expect(claudeAfter!.rule).toBeUndefined();
    expect([tagText(claudeAfter!), tagText(codexAfter!)]).toEqual(["In use now", "In use now"]);
    expect(engine.accountsContext(undefined, false).subject?.name).toBe("phase 3");
    // Phase 3 starts on Codex by choice, so the Claude line names no fallback for it.
    expect(nextLine(claudeAfter!, "")).toBe("Close to its threshold.");
    expect(engine.forecastAgent("4")).toBe("claude_code");
    gate.open("1");
  });

  it("name, on the card's first line, the phase Kiln would start if a place were free, passing over one it would hold back for an account at its limit (AC-CARD-01)", async () => {
    // Phase 3 waits for phase 1. Phases 4 and 5 are independent, with a different account for 5.
    const { h, gate, script } = await run(["None", "None", "1", "None", "None"], 50);
    const { engine } = h;
    script({ 1: [parallelSession("src/1.txt", { waits: gate.path("1") })], 2: [parallelSession("src/2.txt", { waits: gate.path("2") })] });
    await engine.start({ refinementConfirmed: true });
    await gate.reached("1", "2");
    await waitFor(() => engine.phasesInProgress().length === 2);
    expect(await engine.changeModel({ phase: "5" }, { agentId: "codex", model: "gpt-6.1-sol", effort: "low" })).toMatchObject({ ok: true });
    const subject = () => engine["nextBesidePlaces"](engine["unfinishedActivityKeys"](), new Set(engine.phasesInProgress()));
    // Every place held: phase 4 is the one Kiln would start if one came free.
    expect(subject()).toBe("4");
    expect(buildSnapshot(engine).phases.find(row => row.id === "4")).toMatchObject({ state: "next", waits: { reason: "no_place" } });
    // Phase 2 waiting at Claude Code's limit: phase 4 waits for usage, so Next goes to phase 5 on Codex.
    engine.record.phases["2"]!.wait = { since: new Date().toISOString(), sessionId: engine.latestSession("2")!.sessionId, run: 1, checks: [], checkedAt: new Date().toISOString() };
    try {
      expect(subject()).toBe("5");
      const snapshot = buildSnapshot(engine);
      expect(snapshot.phases.find(row => row.id === "4")).toMatchObject({
        state: "planned", waits: { reason: "account_at_limit", agent: "Claude Code" },
      });
      expect(snapshot.phases.find(row => row.id === "5")).toMatchObject({ state: "next", waits: { reason: "no_place" } });
    } finally { delete engine.record.phases["2"]!.wait; }
    gate.open("1");
    gate.open("2");
  });

  it("keep a second phase on an account below the figure two phases meet, tag it In use by 2 phases, and cap the next phase at the figure beside one", async () => {
    const { h, gate, script } = await run(["None", "None", "None"], 87);
    const { engine } = h;
    script({ 1: [parallelSession("src/1.txt", { waits: gate.path("1") })], 2: [parallelSession("src/2.txt", { waits: gate.path("2") })] });
    await engine.start({ refinementConfirmed: true });
    await gate.reached("1");
    await gate.reached("2");
    // Phase 2 counted phase 1 and met 90%, which Weekly at 87% is below (AC-THRESH-01).
    expect(engine.startedSessionOf("2")).toMatchObject({ agentId: "claude_code" });
    expect(engine.startedSessionOf("2")!.launch?.fallback?.used).toBeFalsy();

    await waitFor(() => engine.phasesInProgress().length === 2 && buildSnapshot(engine).accounts.entries[0]?.phases === 2);
    const [claudeEntry] = buildSnapshot(engine).accounts.entries;
    // Two phases on Claude Code: tagged with the count, the 90% in force marked, the rule from two (AC-CARD-01, AC-THRESH-02 rows 1 and 2).
    expect(claudeEntry).toMatchObject({ agentId: "claude_code", threshold: 90, rule: { own: 95, maximum: 2, phases: 2 } });
    expect(tagText(claudeEntry!)).toBe("In use by 2 phases");
    // Phase 3 would start beside at most one other, so it meets 90%, not 85%: it stays on Claude Code until Weekly passes 90 (row 3).
    expect(nextLine(claudeEntry!, "")).toBe("Close to its threshold. Past it, the next phase starts on Codex.");
    expect(engine.headsUp()).toBeUndefined();
    gate.open("1");
    gate.open("2");
  });
});
