// The Accounts card's entries (Kiln Accounts and Usage AC-ACCT-01 to 06, AC-NEXT-01 to 03; the
// technical design's "The Accounts Card") built from real engine states: the engine against real
// Git with the stand-in claude, the Codex work stand-in and a Claude account reader whose reading
// the test sets, so each account's usage is supplied at the reader's boundary and the tags, the
// line on what happens next and the fallback in use come from the real route preview, launch
// decision and saved sessions.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { Hono } from "hono";
import { createHarness, landingSession, waitFor, type Harness, type ScenarioSession } from "../test-support/engine-harness.js";
import { codexWorkFixture } from "../test-support/codex-work-fixture.js";
import { prdDirectoryFiles } from "../test-support/fixture-documents.js";
import { reviewCodexFixtureWarning, writeModelDefaults, writeSettings } from "../test-support/model-choices.js";
import { ScriptedClaude, signedIn, usageRow, type ScriptedReading } from "../test-support/scripted-claude.js";
import type { AccountView } from "../account/claude-account.js";
import type { ClaudeInfoSource } from "../account/claude-info.js";
import { installInspectionRoutes } from "../control/server.js";
import { startLocalServer } from "../server/local-server.js";
import { MODEL_DEFAULTS_SCHEMA, modelDefaultsPath } from "../models/model-defaults.js";
import { prdTreeAtHead } from "./worktree-setup.js";
import { Engine } from "./engine.js";
import { readPlanAt, recordedPlan } from "./plan-reading.js";
import { buildSnapshot } from "./snapshot.js";
import { accountsView } from "./accounts.js";
import { billingCards } from "./billing-cards.js";
import type { AccountEntry } from "./accounts-view.js";

let harness: Harness | undefined;
let codex: ReturnType<typeof codexWorkFixture> | undefined;
afterEach(async () => { await harness?.cleanup(); harness = undefined; await codex?.sandbox.cleanup(); codex = undefined; });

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

const codexUsage = (percent: number) => ({ accountId: "proof-account", ordinaryUsageAllowed: true, rateLimits: {}, rateLimitsByLimitId: { codex: { limitId: "codex", primary: { usedPercent: percent, windowDurationMins: 300 }, secondary: { usedPercent: Math.min(percent, 30), windowDurationMins: 10080 } } } });
const weekly = (percent: number) => signedIn([usageRow("session", 20), usageRow("weekly_all", percent)]);

/** A run of the fixture PRD on Claude Code, with Codex installed at `codexPercent`. */
async function fixture(sessions: ScenarioSession[], claude: SetClaude, codexPercent = 10, files = prdDirectoryFiles()): Promise<Harness> {
  harness = await createHarness({ sessions, files, engineOptions: { claude } });
  const h = harness;
  codex = codexWorkFixture();
  Object.assign(h.tools, { codex: codex.options.executable });
  codex.configureEnvironment(h.env);
  codex.set({ dynamicRecord: true, stateDirectory: h.stateDirectory, usage: codexUsage(codexPercent) });
  h.engine.close();
  const prdTree = await prdTreeAtHead({ git: h.tools.git, env: h.env }, h.repository, h.engine.paths.prdDirectoryFromRoot);
  h.engine = new Engine({ prdTree: prdTree!, paths: h.engine.paths, record: h.engine.record, tools: h.tools, env: h.env, stateDirectory: h.stateDirectory, originRetryMs: 0, sleepReader: { next: async () => [] }, onTerminal: (event) => h.events.push(event), claude });
  const read = readPlanAt(h.repository, "docs/prds/customer-returns");
  if (!read.ok) throw new Error(read.problem);
  h.engine.record.plan = recordedPlan(read.plan);
  h.engine.modelChoicesChanged();
  await h.engine.refreshAgents();
  await waitFor(() => !h.engine.readers.claude_code.state.pending && !h.engine.readers.codex.state.pending);
  await reviewCodexFixtureWarning(h.engine, h.env);
  return h;
}

/** Applies settings just written, and reads each account again. */
async function applied(h: Harness, claude?: SetClaude, reading?: ScriptedReading) {
  if (claude && reading) { claude.reading = reading; await claude.refreshAccount(); }
  h.engine.modelChoicesChanged();
  await h.engine.refreshAgents();
  await h.engine.refreshBilling();
}

/** Writes every row's positions, for an ordered list of fallbacks the shared test helper doesn't write. */
function writeRows(h: Harness, use: "threshold" | "everything" | "never", first: object, fallbacks: object[]) {
  const rows = Object.fromEntries(["demanding", "standard", "mechanical", "requirements", "refining_design", "audits", "preflight", "pull_request"].map(row => [row, { first, fallbacks }]));
  const path = modelDefaultsPath(h.env);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, JSON.stringify({ schemaVersion: MODEL_DEFAULTS_SCHEMA, rows, fallback: { use, thresholds: { claude_code: 95, codex: 95, cursor: 95 } } }));
}

const accounts = (h: Harness) => buildSnapshot(h.engine).accounts;
/** Phase 1's landing session, held before its first response until the returned file exists. */
function heldLanding(): { session: ScenarioSession; release: string } {
  const release = join(mkdtempSync(join(tmpdir(), "kiln-accounts-")), "release");
  const session = landingSession("src/three.txt");
  session.actions.unshift({ waitForFile: release });
  return { session, release };
}
const entry = (h: Harness, agentId: string): AccountEntry => accounts(h).entries.find(one => one.agentId === agentId)!;
const order = (h: Harness) => accounts(h).entries.map(one => [one.agentId, one.tag, ...(one.slot ? [one.slot] : [])].join(" "));

describe("each entry is tagged with its place in the run, the lead entry first (AC-ACCT-01, AC-ACCT-02)", () => {
  it("before Start: the first choice leads, the fallback is Fallback 1 while the threshold setting lets it be used, and an agent the run doesn't use is Not used by this run", async () => {
    const claude = new SetClaude(weekly(40));
    const h = await fixture([landingSession("src/three.txt")], claude);
    writeModelDefaults(h.env, {}, { enabled: true, threshold: 95 });
    await applied(h);
    expect(order(h)).toEqual(["claude_code first_choice", "codex fallback 1", "cursor not_used", "antigravity not_used"]);
    // Limit names (AC-ACCT-03): Claude Code's by kind, Codex's by window.
    expect(entry(h, "claude_code").limits.map(limit => limit.label)).toEqual(["5-hour", "Weekly"]);
    expect(entry(h, "codex").limits.map(limit => limit.label)).toEqual(["5-hour", "Weekly"]);
    // Marks only at the threshold setting (AC-NEXT-01).
    expect(entry(h, "claude_code").threshold).toBe(95);
    expect(entry(h, "codex")).toMatchObject({ threshold: 95, identity: expect.any(String), billingLine: expect.stringMatching(/^ChatGPT plan\./), billing: { agentId: "codex" } });

    // Fallbacks never used: the fallback has no place, and the run no longer uses Codex.
    writeModelDefaults(h.env, {}, { enabled: false, threshold: 95 });
    await applied(h);
    expect(order(h)).toEqual(["claude_code first_choice", "codex not_used", "cursor not_used", "antigravity not_used"]);
    expect(entry(h, "claude_code").threshold).toBeUndefined();
    expect(entry(h, "claude_code").limits.some(limit => limit.past)).toBe(false);
    expect(entry(h, "codex").headline).toMatchObject({ label: "5-hour", percent: 10 });
    // Cursor CLI isn't installed and the run doesn't need it: its entry says how to install it (AC-ACCT-01).
    expect(entry(h, "cursor")).toMatchObject({ tag: "not_used", usage: "none", limits: [], noAccount: { reason: "not_installed", remedy: expect.stringContaining("Install the Cursor CLI") } });
    expect(entry(h, "cursor")).not.toHaveProperty("problem");
  });

  it("under Always use configured fallbacks leads with Fallback 1, the first choice following, and with Fallback 2 when Fallback 1 can't be used, whose needed agent has an entry saying why", async () => {
    const claude = new SetClaude(weekly(40));
    const h = await fixture([landingSession("src/three.txt")], claude);
    writeRows(h, "everything", { agentId: "claude_code", family: "opus", effort: "medium" }, [{ agentId: "codex", family: "sol", effort: "high" }]);
    await applied(h);
    expect(order(h)).toEqual(["codex fallback 1", "claude_code first_choice", "cursor not_used", "antigravity not_used"]);

    // Cursor CLI isn't installed and is Fallback 1: it can't be used, so the run starts on Fallback 2.
    writeRows(h, "everything", { agentId: "claude_code", family: "opus", effort: "medium" }, [{ agentId: "cursor", model: "composer-2.5", parameters: {} }, { agentId: "codex", family: "sol", effort: "high" }]);
    await applied(h);
    expect(order(h)).toEqual(["codex fallback 2", "claude_code first_choice", "cursor fallback 1", "antigravity not_used"]);
    expect(entry(h, "cursor")).toMatchObject({ usage: "none", limits: [], problem: expect.stringContaining("Install the Cursor CLI") });
  });

  it("while One model for everything is in force, still lists every signed-in account, the one model's agent leading", async () => {
    const claude = new SetClaude(weekly(40));
    const h = await fixture([landingSession("src/three.txt")], claude);
    writeSettings(h.env, { mode: "one_model", oneModel: { agentId: "claude_code", family: "opus", effort: "medium" }, fallback: { use: "threshold", threshold: 95 } });
    await applied(h);
    expect(order(h)).toEqual(["claude_code first_choice", "codex not_used", "cursor not_used", "antigravity not_used"]);
    expect(entry(h, "codex")).toMatchObject({ usage: "read", limits: [{ label: "5-hour", percent: 10 }, { label: "Weekly", percent: 10 }], headline: { label: "5-hour", percent: 10 } });
    // The table names no other agent, so a choice made on the plan is what keeps its account in view (Kiln Follow Your Run UI AC-ACCOUNTS-01).
    expect(entry(h, "codex").shown).toBe("other");
    h.engine.record.settings.modelChoices.phases["3"] = { agentId: "codex", model: "gpt-6.1-sol", effort: "high" };
    expect(entry(h, "codex").shown).toBe("named");
    h.engine.record.settings.modelChoices.phases = {};
    // One model has no fallback, so no threshold is named (AC-NEXT-01).
    expect(accounts(h).entries.some(one => one.threshold !== undefined || one.limits.some(limit => limit.past))).toBe(false);
  });

  it("tags an account only a later activity can use Used later, and Not used by this run once the activities that can use it finish", async () => {
    const claude = new SetClaude(weekly(40));
    // Phase 2b is mechanical work, whose row alone lists Codex, as its fallback.
    const files = prdDirectoryFiles();
    files["phase-2b-store-credit.md"] = files["phase-2b-store-credit.md"]!.replace(/\n\n/, "\n\n**Model tier:** mechanical - repeats the card refund flow.\n\n");
    const { session: held, release } = heldLanding();
    held.actions.splice(2, 1, { write: { path: "src/four.txt", content: "work\n" } });
    const h = await fixture([landingSession("src/one.txt"), landingSession("src/two.txt"), landingSession("src/three.txt"), held], claude, 10, files);
    const claudeChoice = { agentId: "claude_code", family: "opus", effort: "medium" };
    const rows = Object.fromEntries(["demanding", "standard", "mechanical", "requirements", "refining_design", "audits", "preflight", "pull_request"]
      .map(row => [row, { first: claudeChoice, fallbacks: row === "mechanical" ? [{ agentId: "codex", family: "sol", effort: "high" }] : [] }]));
    const path = modelDefaultsPath(h.env);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, JSON.stringify({ schemaVersion: MODEL_DEFAULTS_SCHEMA, rows, fallback: { use: "threshold", thresholds: { claude_code: 95, codex: 95, cursor: 95 } } }));
    await applied(h);
    expect(order(h)).toEqual(["claude_code first_choice", "codex used_later", "cursor not_used", "antigravity not_used"]);
    await h.engine.start({ refinementConfirmed: true });
    await waitFor(() => buildSnapshot(h.engine).phases.find(row => row.id === "1")!.state === "implementing");
    expect(order(h)).toEqual(["claude_code in_use", "codex used_later", "cursor not_used", "antigravity not_used"]);
    // Phases 1, 2a and 2b land on Claude Code; Phase 3 is under way, and no activity left can use Codex.
    await waitFor(() => h.claudeCalls().length === 4, 60_000);
    expect(buildSnapshot(h.engine).phases.filter(row => ["1", "2a", "2b"].includes(row.id)).map(row => row.state)).toEqual(["done", "done", "done"]);
    expect(order(h)).toEqual(["claude_code in_use", "codex not_used", "cursor not_used", "antigravity not_used"]);
    writeFileSync(release, "");
    await h.engine.settled();
  });

  it("tags the agent of an activity waiting for usage In use now, leading", async () => {
    const claude = new SetClaude(weekly(40));
    const reset = Math.floor(Date.now() / 1000) + 3_600;
    const refused: ScenarioSession = { actions: [{ skill: "enso-method:implement-from-requirements" }, { text: "Building phase 1." }, { refuse: { rateLimitType: "five_hour", resetsAt: reset } }, { exit: 1 }] };
    const h = await fixture([refused], claude);
    writeModelDefaults(h.env, {}, { enabled: false, threshold: 95 });
    await applied(h);
    expect(order(h)).toEqual(["claude_code first_choice", "codex not_used", "cursor not_used", "antigravity not_used"]);
    await h.engine.start({ refinementConfirmed: true });
    await h.engine.settled();
    expect(h.engine.waitingPhaseKey()).toBe("1");
    expect(order(h)).toEqual(["claude_code in_use", "codex not_used", "cursor not_used", "antigravity not_used"]);
  });

  it("keeps a started activity on the fallback it started on when the settings no longer list it, and the agent holding that place gives it up", async () => {
    const claude = new SetClaude(weekly(97));
    const h = await fixture([landingSession("src/three.txt")], claude);
    writeModelDefaults(h.env, {}, { enabled: true, threshold: 95 });
    await applied(h);
    await h.engine.start({ refinementConfirmed: true });
    await waitFor(() => h.engine.startedSessionOf("1") !== undefined);
    await h.engine.settled();
    expect(h.engine.stoppedPhaseKey()).toBe("1");
    // Phase 1 is in Needs you on Codex, where it started (AC-NEXT-03): Codex is In use now and leads.
    expect(order(h)).toEqual(["codex in_use", "claude_code first_choice", "cursor not_used", "antigravity not_used"]);
    expect(entry(h, "claude_code").handedOver).toMatchObject({ activity: "phase 1", to: { agentId: "codex", agent: "Codex" }, limit: "Weekly" });

    // Codex leaves the settings: Claude Code is the first choice and Cursor CLI, not installed, Fallback 1.
    writeRows(h, "threshold", { agentId: "claude_code", family: "opus", effort: "medium" }, [{ agentId: "cursor", model: "composer-2.5", parameters: {} }]);
    await applied(h);
    // With nothing in use (a run paused between activities or held at the restart review), Phase 1 continues on Codex from Fallback 1, its saved decision's place,
    // and Cursor CLI, which holds Fallback 1 under the settings now in force, is tagged as if it held none.
    const paused = accountsView(h.engine, undefined, true, billingCards(h.engine));
    expect(paused.entries.map(one => [one.agentId, one.tag, one.slot ?? ""].join(" ").trim())).toEqual(["codex fallback 1", "claude_code first_choice", "cursor used_later", "antigravity not_used"]);
    // On the Paused page, the lead entry says how to switch accounts; no other entry does.
    expect(paused.entries[0]!.switchAccount).toBe(true);
    expect(paused.entries[1]!.switchAccount).toBeUndefined();
    expect(accounts(h).entries.some(one => one.switchAccount)).toBe(false);

    // Fallbacks turned off: phase 1 still continues on Codex from Fallback 1, the place it started on.
    writeModelDefaults(h.env, {}, { enabled: false, threshold: 95 });
    await applied(h);
    expect(accountsView(h.engine, undefined, true, billingCards(h.engine)).entries.map(one => [one.agentId, one.tag, one.slot ?? ""].join(" ").trim())).toEqual(["codex fallback 1", "claude_code first_choice", "cursor not_used", "antigravity not_used"]);

    // Once the reading falls back under the threshold, the line keeps only which activity started on which agent.
    claude.reading = weekly(40);
    await claude.refreshAccount();
    writeModelDefaults(h.env, {}, { enabled: true, threshold: 95 });
    await applied(h);
    expect(entry(h, "claude_code").handedOver).toEqual({ activity: "phase 1", to: { agentId: "codex", agent: "Codex" } });
  });
});

describe("the accounts the next work would use say how close they are (Kiln Follow Your Run UI AC-ACCOUNTS-02)", () => {
  it("close: names where the next activity starts once this account is past its threshold; past: where it starts now, or that it stays", async () => {
    const claude = new SetClaude(weekly(84));
    const h = await fixture([landingSession("src/three.txt")], claude);
    writeModelDefaults(h.env, {}, { enabled: true, threshold: 95 });
    await applied(h);
    const before = entry(h, "claude_code");
    expect(before.closeness).toMatchObject({ state: "close", points: 11, mark: 95, limit: "Weekly", to: { agentId: "codex", agent: "Codex" } });
    expect(before.limits.find(limit => limit.label === "Weekly")).toMatchObject({ percent: 84, near: true });
    expect(before.limits.find(limit => limit.label === "Weekly")).not.toHaveProperty("past");

    // Phase 1 lands on Claude Code and phase 2b stops at Needs you, In use now; phase 3 follows it.
    await h.engine.start({ refinementConfirmed: true });
    await waitFor(() => h.engine.startedSessionOf("1") !== undefined);
    await h.engine.settled();
    expect(entry(h, "claude_code")).toMatchObject({ tag: "in_use", closeness: { state: "close", points: 11, limit: "Weekly", activity: "phase 3", to: { agentId: "codex" } } });

    // Past its threshold: the next phase starts on Codex now.
    await applied(h, claude, weekly(97));
    expect(entry(h, "claude_code").closeness).toEqual({ state: "past", mark: 95, percent: 97, limit: "Weekly", activity: "phase 3", fallback: true, to: { agentId: "codex", agent: "Codex" } });
    expect(entry(h, "claude_code").limits.find(limit => limit.label === "Weekly")).toMatchObject({ past: true });

    // Codex past its own threshold too: the fallback is skipped, so the next phase stays on Claude Code.
    codex!.set({ dynamicRecord: true, stateDirectory: h.stateDirectory, usage: codexUsage(98) });
    await applied(h);
    expect(entry(h, "claude_code").closeness).toEqual({ state: "past", mark: 95, percent: 97, limit: "Weekly", activity: "phase 3", fallback: true, usedUp: ["Codex"] });

    // Fallbacks never used: how far it is from its limit, with no mark and nowhere to go.
    writeModelDefaults(h.env, {}, { enabled: false, threshold: 95 });
    await applied(h);
    expect(entry(h, "claude_code").closeness).toEqual({ state: "close", points: 3, mark: 100, percent: 97, limit: "Weekly", activity: "phase 3", fallback: false });
    expect(entry(h, "claude_code").threshold).toBeUndefined();
  });

  it("past: says the next activity stays when a recovering attempt holds its pick, whatever the route preview would pick", async () => {
    const claude = new SetClaude(weekly(40));
    // Phase 1's session reported init, then exited before any response: a recovering attempt that keeps Claude Code.
    const h = await fixture([{ noTranscript: true, actions: [{ exit: 1 }] }, landingSession("src/three.txt")], claude);
    writeModelDefaults(h.env, {}, { enabled: true, threshold: 95 });
    await applied(h);
    await h.engine.start({ refinementConfirmed: true });
    await h.engine.settled();
    expect(h.engine.stoppedPhaseKey()).toBe("1");
    expect(h.engine.startedSessionOf("1")).toBeUndefined();
    // Claude Code now reads past its threshold with Codex well under its own: a new launch decision would start phase 1 on Codex.
    await applied(h, claude, weekly(97));
    // Phase 1's row names no fallback; the next phase's does, since phase 1 never answered (AC-PLAN-02).
    expect(h.engine.headsUp()).toMatchObject({ key: "2b", forecast: { choice: { agentId: "codex" } } });
    expect(entry(h, "claude_code").closeness).toEqual({ state: "past", mark: 95, percent: 97, limit: "Weekly", activity: "phase 1", fallback: true, settled: true });
  });

  it("past: says the next activity stays when its launch decision is held, whatever the route preview would pick; the running activity's agent In use now, leading (AC-ACCT-02)", async () => {
    const claude = new SetClaude(weekly(40));
    const { session, release } = heldLanding();
    const h = await fixture([session], claude);
    writeModelDefaults(h.env, {}, { enabled: true, threshold: 95 });
    await applied(h);
    expect(order(h)).toEqual(["claude_code first_choice", "codex fallback 1", "cursor not_used", "antigravity not_used"]);
    await h.engine.start({ refinementConfirmed: true });
    await waitFor(() => h.claudeCalls().length === 1);
    expect(order(h)).toEqual(["claude_code in_use", "codex fallback 1", "cursor not_used", "antigravity not_used"]);
    // Phase 1's launch decided on Claude Code, and its session hasn't responded yet. Claude Code now reads past its threshold
    // with Codex well under its own: a new launch decision would start phase 1 on Codex, but the held one keeps it.
    await applied(h, claude, weekly(97));
    expect(h.engine.startedSessionOf("1")).toBeUndefined();
    expect(entry(h, "claude_code").closeness).toEqual({ state: "past", mark: 95, percent: 97, limit: "Weekly", activity: "phase 1", fallback: true, settled: true });
    writeFileSync(release, "");
    await h.engine.settled();
  });

  it("says nothing when no work follows what is running", async () => {
    const claude = new SetClaude(weekly(40));
    const h = await fixture([landingSession("src/one.txt"), landingSession("src/two-b.txt"), landingSession("src/three.txt"), { actions: [{ result: "I need a decision." }] }], claude);
    writeModelDefaults(h.env, {}, { enabled: true, threshold: 95 });
    await applied(h);
    await h.engine.start({ refinementConfirmed: true });
    await h.engine.settled();
    // Every phase landed; the pull request session, the run's last activity, is in Needs you.
    expect(entry(h, "claude_code")).toMatchObject({ tag: "in_use", subject: "the pull request" });
    await applied(h, claude, weekly(97));
    expect(accounts(h).entries.some(one => one.closeness)).toBe(false);
    // Merge automatically puts the merge after it, which Kiln then starts by itself (Kiln Follow Your Run UI AC-ACCOUNTS-02).
    h.engine.record.settings.autoMerge = true;
    expect(entry(h, "claude_code").closeness).toMatchObject({ state: "past", activity: "the merge", to: { agentId: "codex" } });
  });

  it("says nothing on an account in use that the next work would not start on, however close it is", async () => {
    const claude = new SetClaude(weekly(97));
    const h = await fixture([landingSession("src/three.txt")], claude, 85);
    writeModelDefaults(h.env, {}, { enabled: true, threshold: 95 });
    await applied(h);
    await h.engine.start({ refinementConfirmed: true });
    await waitFor(() => h.engine.startedSessionOf("1") !== undefined);
    await h.engine.settled();
    // Phase 1 started on Codex at 85%. The next phase's first choice is Claude Code: once it reads under its threshold the next phase starts there whatever Codex reads.
    await applied(h, claude, weekly(40));
    expect(entry(h, "codex")).toMatchObject({ tag: "in_use", shown: "in_use" });
    expect(entry(h, "claude_code").shown).toBe("named");
    expect(entry(h, "codex").limits.find(limit => limit.label === "5-hour")).toMatchObject({ percent: 85, near: true });
    expect(accounts(h).entries.some(one => one.closeness)).toBe(false);
  });
});

describe("the first choice's entry says when the next work will start on a fallback (Kiln Follow Your Run UI AC-ACCOUNTS-02)", () => {
  it("before the activity starts, with the account it starts on saying how close it is too", async () => {
    const resetsAt = new Date(Date.now() + 3 * 86_400_000).toISOString();
    const claude = new SetClaude(signedIn([usageRow("session", 20), usageRow("weekly_all", 96, resetsAt)]));
    // Codex at 85%, close to its own threshold, so the lead entry has a line of its own.
    const h = await fixture([landingSession("src/three.txt")], claude, 85);
    writeModelDefaults(h.env, {}, { enabled: true, threshold: 95 });
    await applied(h);
    expect(h.engine.headsUp()).toMatchObject({ forecast: { choice: { agentId: "codex" } } });
    const view = accounts(h);
    // The card leads with Codex, Fallback 1, where the activity will start; the first choice follows with the line.
    expect(view.entries.map(one => one.agentId)).toEqual(["codex", "claude_code", "cursor", "antigravity"]);
    expect(view.entries[0]).toMatchObject({ tag: "fallback", slot: 1 });
    expect(view.entries[1]!.closeness).toEqual({ state: "past", mark: 95, percent: 96, limit: "Weekly", activity: "phase 1", fallback: true, to: { agentId: "codex", agent: "Codex" } });
    // Past its own mark too, phase 1 would go back to its first choice.
    expect(view.entries[0]!.closeness).toMatchObject({ state: "close", points: 10, limit: "5-hour", activity: "phase 1", to: { agentId: "claude_code" } });
    expect(view.entries.map(one => one.shown)).toEqual(["in_use", "named", "other", "other"]);
    expect(view.entries.some(one => one.handedOver)).toBe(false);
  });

  it("while the run is paused between steps, naming the activity that will start on the fallback", async () => {
    const resetsAt = new Date(Date.now() + 3 * 86_400_000).toISOString();
    const claude = new SetClaude(weekly(40));
    const { session, release } = heldLanding();
    const h = await fixture([session], claude);
    writeModelDefaults(h.env, {}, { enabled: true, threshold: 95 });
    await applied(h);
    await h.engine.start({ refinementConfirmed: true });
    await waitFor(() => h.claudeCalls().length === 1);
    expect(h.engine.pause()).toEqual({ ok: true });
    writeFileSync(release, "");
    await h.engine.settled();
    expect(h.engine.record.pause.activeSince).toBeDefined();
    await applied(h, claude, signedIn([usageRow("session", 20), usageRow("weekly_all", 96, resetsAt)]));
    const view = accounts(h);
    expect(view.entries.map(one => [one.agentId, one.tag, one.slot ?? null])).toEqual([["codex", "fallback", 1], ["claude_code", "first_choice", null], ["cursor", "not_used", null], ["antigravity", "not_used", null]]);
    expect(view.entries[1]!.closeness).toMatchObject({ state: "past", percent: 96, limit: "Weekly", activity: "phase 2b", to: { agentId: "codex", agent: "Codex" } });
    expect(view.entries[0]!.closeness).toBeUndefined();
    // On the Paused page the lead entry says how to switch accounts; no other entry does (AC-ACCT-05).
    expect(buildSnapshot(h.engine).feature.state).toBe("paused");
    expect(view.entries[0]!.switchAccount).toBe(true);
    expect(view.entries[1]!.switchAccount).toBeUndefined();
  });
});

describe("the heading's read time and Refresh (AC-ACCT-06)", () => {
  it("reads the oldest entry's time, and says it is reading only while a Refresh's reads are in flight", async () => {
    const claude = new SetClaude(weekly(40));
    const h = await fixture([landingSession("src/three.txt")], claude);
    const view = accounts(h);
    const times = view.entries.map(one => one.readAt!).sort();
    expect(view.readAt).toBe(times[0]);
    expect(view.reading).toBe(false);
    codex!.set({ dynamicRecord: true, stateDirectory: h.stateDirectory, usage: codexUsage(10), usageDelayMs: 800 });
    const refresh = h.engine.beginRefresh();
    expect(accounts(h).reading).toBe(true);
    await waitFor(() => entry(h, "codex").reading === true);
    await refresh.done;
    expect(accounts(h).reading).toBe(false);
    expect(accounts(h).entries.every(one => one.reading === undefined)).toBe(true);
  });
});

describe("the account routes answer with the entries (AC-CLI-01)", () => {
  it("`kiln account` from the live controller carries every entry as the card shows it", async () => {
    const weeklyReset = new Date(Date.now() + 3 * 86_400_000).toISOString();
    const claude = new SetClaude(signedIn([usageRow("session", 20), usageRow("weekly_all", 84, weeklyReset)]));
    const h = await fixture([landingSession("src/three.txt")], claude);
    writeSettings(h.env, { fallback: { use: "threshold", threshold: 95 } });
    await applied(h);
    const app = new Hono();
    await installInspectionRoutes(app, () => h.engine, () => undefined);
    const answer = await (await app.request("http://localhost/api/control/v1/account")).json() as { data: { agent: string; accounts: Record<string, unknown>[] } };
    // Today's fields stay.
    expect(answer.data.agent).toBe("claude_code");
    expect(answer.data.accounts.map(one => [one.agent, one.tag, one.slot])).toEqual([["claude_code", "first_choice", null], ["codex", "fallback", 1], ["cursor", "not_used", null], ["antigravity", "not_used", null]]);
    expect(answer.data.accounts[0]).toMatchObject({ agent_name: "Claude Code", identity: "alex@acme-shop.dev", plan: "Max plan", threshold: 95, billing: "Claude subscription.", read_at: expect.any(String), failed: null,
      limits: [{ label: "5-hour", state: "read", percent: 20, resets_at: null }, { label: "Weekly", state: "read", percent: 84, resets_at: weeklyReset }] });
    // An account the run doesn't use is reported too, with its tag and its limits.
    writeSettings(h.env, { fallback: { use: "never", threshold: 95 } });
    await applied(h);
    const unused = await (await app.request("http://localhost/api/control/v1/account")).json() as { data: { accounts: Record<string, unknown>[] } };
    expect(unused.data.accounts.map(one => [one.agent, one.tag])).toEqual([["claude_code", "first_choice"], ["codex", "not_used"], ["cursor", "not_used"], ["antigravity", "not_used"]]);
    expect(unused.data.accounts[1]).toMatchObject({ agent_name: "Codex", identity: expect.any(String), usage: "read", read_at: expect.any(String),
      limits: [{ label: "5-hour", state: "read", percent: 10 }, { label: "Weekly", state: "read", percent: 10 }] });
    writeSettings(h.env, { fallback: { use: "threshold", threshold: 95 } });
    await applied(h);
    // The refresh option reads every account again: the answer holds the reading it took.
    claude.reading = weekly(88);
    const refreshed = await (await app.request("http://localhost/api/control/v1/account/refresh", { method: "POST" })).json() as { data: { accounts: { agent: string; limits: Record<string, unknown>[] }[] } };
    expect(refreshed.data.accounts.map(one => one.agent)).toEqual(["claude_code", "codex", "cursor", "antigravity"]);
    expect(refreshed.data.accounts[0]!.limits).toContainEqual(expect.objectContaining({ label: "Weekly", state: "read", percent: 88 }));
  });
});

describe("the account routes while the run's folder is missing (AC-CLI-01)", () => {
  it("answers with every entry as the setup panel's Accounts card shows them, and the refresh option rereads them", async () => {
    const claude = new SetClaude(weekly(84));
    const h = await fixture([{ actions: [{ result: "I need a decision." }] }], claude);
    await h.engine.start({ refinementConfirmed: true });
    await h.engine.settled();
    rmSync(h.engine.worktreePath, { recursive: true, force: true });
    expect(await h.engine.folderGuard({ gather: true })).toBe(false);
    expect(buildSnapshot(h.engine).feature.state).toBe("folder_missing");
    const app = new Hono();
    await installInspectionRoutes(app, () => h.engine, () => undefined);
    type Answer = { errors: unknown[]; data: { accounts: { agent: string; tag: string; read_at: string; limits: Record<string, unknown>[] }[] } | null };
    const answer = await (await app.request("http://localhost/api/control/v1/account")).json() as Answer;
    expect(answer.errors).toEqual([]);
    expect(answer.data!.accounts.map(one => [one.agent, one.tag])).toEqual(accounts(h).entries.map(one => [one.agentId, one.tag]));
    expect(answer.data!.accounts[0]!.limits).toContainEqual(expect.objectContaining({ label: "Weekly", state: "read", percent: 84 }));
    const before = answer.data!.accounts.find(one => one.agent === "codex")!.read_at;
    const refreshed = await (await app.request("http://localhost/api/control/v1/account/refresh", { method: "POST" })).json() as Answer;
    expect(refreshed.data!.accounts.map(one => [one.agent, one.tag])).toEqual(accounts(h).entries.map(one => [one.agentId, one.tag]));
    expect(refreshed.data!.accounts.find(one => one.agent === "codex")!.read_at > before).toBe(true);
  });
});

describe("the page's one Refresh answers with the entries (AC-ACCT-06)", () => {
  it("`POST /api/metadata/refresh` rereads every installed agent and answers with `accounts` beside `settings` and `agents`", async () => {
    const claude = new SetClaude(weekly(40));
    const h = await fixture([landingSession("src/three.txt")], claude);
    const server = await startLocalServer({ engine: h.engine, port: 0, folderName: "customer-returns", featureName: "Customer returns", token: h.engine.record.token });
    try {
      claude.reading = weekly(88);
      const origin = new URL(server.address).origin;
      const response = await fetch(`${origin}/api/metadata/refresh`, { method: "POST", headers: { origin, "X-Kiln-Token": h.engine.record.token } });
      expect(response.status).toBe(200);
      const body = await response.json() as { settings: unknown; agents: unknown; accounts: { reading: boolean; readAt: string; entries: AccountEntry[] } };
      expect(body.settings).toBeDefined();
      expect(body.agents).toBeDefined();
      expect(body.accounts.reading).toBe(false);
      expect(body.accounts.entries.map(one => one.agentId)).toEqual(["claude_code", "codex", "cursor", "antigravity"]);
      // The answer holds the reading this Refresh took.
      expect(body.accounts.entries[0]!.limits.find(limit => limit.label === "Weekly")).toMatchObject({ percent: 88, near: true });
    } finally { await server.close(); }
  });
});
