// Work on Antigravity CLI through the real engine (Kiln Antigravity CLI, "Running a Session",
// "Reaching a Limit During Work", "How the account pays"): a phase launches on the picked model,
// lands and is judged by Kiln's own check; a refused model moves to the fallback; a used-up limit
// waits and resumes the same conversation; an account Google bills separately asks first. Real
// engine, real Git, the stand-in `agy` over ACP and the stand-in Claude Code.
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { landingSession, waitFor, type Harness, type HarnessOptions } from "../test-support/engine-harness.js";
import { ownSetup, plantOwnSetup, SIGN_IN_TOKEN, usageWith, type AgyFacts, type AgySession, type AgyStandIn } from "../test-support/agy-stand-in.js";
import { antigravityHarness, type AntigravityHarness } from "../test-support/antigravity-engine.js";
import { ScriptedClaude, signedIn, usageRow } from "../test-support/scripted-claude.js";
import { runPrdOn, writeSettings } from "../test-support/model-choices.js";
import { recoveryRequest } from "../test-support/phase-recovery-request.js";
import { modelDefaultsPath, type FamilyChoice } from "../models/model-defaults.js";
import { buildSnapshot } from "./snapshot.js";
import { statusProjection } from "../control/projection.js";
import { readWork } from "../control/private-state.js";
import { stateRoot } from "../state/state-files.js";
import type { Engine } from "./engine.js";

let h: Harness | undefined;
let agy: AgyStandIn;
afterEach(async () => { await h?.cleanup(); h = undefined; });

/** A phase's work as the stand-in `agy` does it: the skill read, the change, the closed phase, the commit and the push. */
const landing: AgySession = { turns: [[{ skill: "implement-from-requirements" }, { write: { path: "src/change.txt", content: "work\n" } }, { close: true }, { commit: "feat: the phase" }, { push: true }, { text: "Phase landed." }]] };

let facts: AntigravityHarness["facts"];
/** The harness's engine with the stand-in `agy` signed in; every activity on Gemini Neon at high unless `choose` is false. */
async function onAntigravity(sessions: AgySession[], change: AgyFacts = {}, options: Partial<HarnessOptions> & Pick<NonNullable<Parameters<typeof antigravityHarness>[2]>, "engine"> = {}, choose = true): Promise<Engine> {
  const made = await antigravityHarness(sessions, change, { ...options, choose });
  ({ h, agy, facts } = made);
  return made.engine;
}
const session = (engine: Engine, key = "1") => engine.latestSession(key)!;

const ROWS = ["demanding", "standard", "mechanical", "audits", "preflight", "pull_request"] as const;
const GEMINI_NEON: FamilyChoice = { agentId: "antigravity", family: "gemini-neon", effort: "high" };
/** Every kind of work on `first`, then on these fallbacks. */
async function rowsOn(engine: Engine, first: FamilyChoice, fallbacks: FamilyChoice[], use: "threshold" | "everything"): Promise<void> {
  writeSettings(h!.env, { mode: "recommended", fallback: { use }, rows: Object.fromEntries(ROWS.map(row => [row, { first, fallbacks }])) });
  engine.modelChoicesChanged();
  await engine.refreshAgents();
  await engine.refreshBilling();
}
const OPUS: FamilyChoice = { agentId: "claude_code", family: "opus", effort: "high" };
/** A turn that says something and ends once the test writes `flag`, with the phase not done. */
const unfinishedUntil = (flag: string) => [{ skill: "implement-from-requirements" }, { text: "Half way through the intake form." }, { waitForFile: flag }];
const finishing = [{ write: { path: "src/change.txt", content: "work\n" } }, { close: true }, { commit: "feat: the phase" }, { push: true }, { text: "Phase landed." }];
const sessionIds = (engine: Engine, key = "1") => engine.record.phases[key]?.sessionIds ?? [];
/** Antigravity CLI's entry on the Accounts card: what the next request would be billed to. */
const entry = (engine: Engine) => buildSnapshot(engine).agents.find(one => one.agentId === "antigravity")!.billing!;
const CANARY_KEY = "AIza-secret-canary";
const filesUnder = (folder: string): string[] => readdirSync(folder, { withFileTypes: true, recursive: true }).filter(one => one.isFile()).map(one => join(one.parentPath, one.name));
const allow = (engine: Engine) => engine.billingCommand("approval", { executionId: engine.record.executionId, readingId: entry(engine).next!.readingId, kind: "paid", approved: true });

describe("a phase on Antigravity CLI", () => {
  it("launches on the picked model's base and effort, shows its steps, and is Done only by Kiln's own check (AC-CHOOSE-05, AC-RUN-01, AC-RUN-02, AC-RUN-04, AC-RUN-05)", async () => {
    // The weekly Claude and GPT limit is used up: a Gemini model doesn't draw on it, so the phase starts on Antigravity rather than its fallback (AC-LIMIT-02).
    const engine = await onAntigravity([landing, landing], { usage: usageWith({ "3p-weekly": 0 }) }, { sessions: [landingSession()] }, false);
    await rowsOn(engine, GEMINI_NEON, [OPUS], "threshold");
    expect(await engine.start({ refinementConfirmed: true })).toEqual({ ok: true });
    await waitFor(() => engine.record.phases["1"]?.doneAt !== undefined, 60_000);
    const first = engine.phaseSessions("1")[0]!;
    // The family and the base model it resolved to are both recorded, with the model's group of limits.
    expect(first).toMatchObject({ agentId: "antigravity", model: "gemini-neon", effort: "high", antigravity: { family: "gemini-neon", base: "gemini-4-neon", group: "gemini", conversationId: expect.any(String) } });
    expect(first.runs[0]!.antigravity).toMatchObject({ confirmed: { model: "gemini-4-neon", effort: "high", mode: "auto" }, promptedAt: expect.any(String) });
    // The session read the skill's file, which is the step people see (AC-RUN-05).
    expect(first.steps.map(step => step.name)).toEqual(["Build", "Commit", "Push"]);
    // Every prompt says nobody can answer or approve, and Kiln's session never loads cmux's hooks into the person's setup (AC-RUN-02, AC-RUN-04).
    const prompt = agy.prompts()[0]!;
    expect(prompt).toMatchObject({ model: "gemini-4-neon", thought_level: "high", mode: "auto", resumed: false });
    // The note is on the prompt once.
    expect(prompt.text.split("Nobody can answer questions or approve actions in this session.")).toHaveLength(2);
    expect(agy.runs().filter(run => run.args[0] === "acp").every(run => run.hooks === "1")).toBe(true);
    // No Claude Code session ran: Antigravity CLI did the work.
    expect(h!.claudeCalls()).toEqual([]);
  }, 120_000);

  it("names a pick that isn't Antigravity's own default at launch and again at Resume, and sets nothing but the model, effort and mode (AC-CHOOSE-05, AC-BILL-03)", async () => {
    const engine = await onAntigravity([{ turns: [[{ skill: "implement-from-requirements" }, { text: "Half way through the intake form." }], finishing] }, landing], {}, {}, false);
    await runPrdOn(engine, { agentId: "antigravity", model: "gemini-neon", effort: "medium" });
    expect(await engine.start({ refinementConfirmed: true })).toEqual({ ok: true });
    await engine.settled();
    expect(engine.record.phases["1"]!.stop).toBeDefined();
    const first = session(engine);
    expect(first).toMatchObject({ agentId: "antigravity", model: "gemini-neon", effort: "medium", antigravity: { family: "gemini-neon", base: "gemini-4-neon" } });
    expect(first.runs[0]!.antigravity).toMatchObject({ confirmed: { model: "gemini-4-neon", effort: "medium", mode: "auto" } });
    expect(agy.prompts()[0]).toMatchObject({ resumed: false, model: "gemini-4-neon", thought_level: "medium", mode: "auto" });
    await engine.resume(recoveryRequest(engine));
    await waitFor(() => engine.record.phases["1"]?.doneAt !== undefined, 60_000);
    // The resumed conversation came back on Antigravity's own default, and Kiln named the pick again before its prompt.
    expect(agy.prompts()[1]).toMatchObject({ conversation: first.antigravity!.conversationId, resumed: true, model: "gemini-4-neon", thought_level: "medium", mode: "auto" });
    const asked = (conversation: string) => agy.configs().filter(one => one.conversation === conversation).map(one => [one.resumed, one.configId, one.value]);
    expect(asked(first.antigravity!.conversationId!)).toEqual([[false, "model", "gemini-4-neon"], [false, "thought_level", "medium"], [false, "mode", "auto"], [true, "model", "gemini-4-neon"], [true, "thought_level", "medium"], [true, "mode", "auto"]]);
    // No other Antigravity setting is touched, in any conversation of the run (AC-BILL-03: the person's own setting decides AI credits).
    expect(new Set(agy.configs().map(one => one.configId))).toEqual(new Set(["model", "thought_level", "mode"]));
  }, 120_000);

  it("runs a phase set to Gemini Hydrogen on Gemini 4 Hydrogen, never on Antigravity's own default (AC-CHOOSE-05)", async () => {
    const engine = await onAntigravity([landing], {}, {}, false);
    await runPrdOn(engine, { agentId: "antigravity", model: "gemini-hydrogen", effort: "high" });
    expect(await engine.start({ refinementConfirmed: true })).toEqual({ ok: true });
    await waitFor(() => engine.record.phases["1"]?.doneAt !== undefined, 60_000);
    expect(session(engine)).toMatchObject({ agentId: "antigravity", model: "gemini-hydrogen", antigravity: { base: "gemini-4-hydrogen" } });
    expect(session(engine).runs[0]!.antigravity).toMatchObject({ confirmed: { model: "gemini-4-hydrogen", effort: "high", mode: "auto" } });
    expect(agy.prompts()[0]).toMatchObject({ model: "gemini-4-hydrogen", thought_level: "high", mode: "auto" });
  }, 120_000);

  it.each([
    ["on", { useG1Credits: true, toolPermission: "request-review" }, "Google AI Ultra plan. AI credits are on."],
    ["unknown", { toolPermission: "request-review" }, "Google AI Ultra plan. Kiln couldn't read whether AI credits are on."],
  ] as [string, Record<string, unknown>, string][])("starts on another agent at Antigravity CLI's threshold with AI credits %s: the threshold decides where an activity starts (AC-BILL-03)", async (_credits, config, line) => {
    const engine = await onAntigravity([], { usage: usageWith({ "gemini-weekly": 0.03 }), config }, { sessions: [landingSession()] }, false);
    await rowsOn(engine, GEMINI_NEON, [OPUS], "threshold");
    expect(buildSnapshot(engine).accounts.entries.find(one => one.agentId === "antigravity")!.billingLine).toBe(line);
    expect(await engine.start({ refinementConfirmed: true })).toEqual({ ok: true });
    // Where the phase starts is decided before its session opens.
    await waitFor(() => sessionIds(engine).length > 0, 60_000);
    expect(session(engine)).toMatchObject({ agentId: "claude_code", launch: { fallback: { used: true, slot: 1, limit: { agentId: "antigravity", label: "Weekly · Gemini", percent: 97 }, threshold: 95 } } });
    await waitFor(() => engine.record.phases["1"]?.doneAt !== undefined, 60_000);
    expect(agy.prompts()).toEqual([]);
  }, 120_000);

  it("leaves the person's own Antigravity setup and sign-in untouched, and keeps no copy of the sign-in, through readings and a phase (AC-RUN-04)", async () => {
    const engine = await onAntigravity([landing, landing]);
    const home = agy.env.HOME;
    const planted = plantOwnSetup(home);
    const program = readFileSync(agy.executable, "utf8");
    const before = ownSetup(home);
    expect(Object.keys(before).sort()).toEqual(planted.sort());
    await engine.readers.antigravity.refresh();
    await engine.refreshBilling(true);
    expect(await engine.start({ refinementConfirmed: true })).toEqual({ ok: true });
    await waitFor(() => engine.record.phases["1"]?.doneAt !== undefined, 60_000);
    await engine.readers.antigravity.refresh();
    // Every Antigravity Kiln reached was the installed program, and the person's own folders are as they were.
    expect(agy.runs().length).toBeGreaterThan(0);
    expect(readFileSync(agy.executable, "utf8")).toBe(program);
    // Only the commands that read and the ACP sessions: nothing that changes a setting or deletes a conversation.
    const FORMS = [/^--version$/, /^models$/, /^usage --json$/, /^-p \/config --output-format json --log-file \S+$/, /^-p \/skills --output-format json$/, /^acp --gemini-dir \S+$/, /^acp --add-dir \S+$/];
    expect(agy.runs().map(run => run.args.join(" ")).filter(line => !FORMS.some(form => form.test(line)))).toEqual([]);
    // The sign-in reaches `agy` in no argument and no environment variable: `agy` finds it for itself.
    expect(JSON.stringify(agy.runs())).not.toContain(SIGN_IN_TOKEN);
    expect(ownSetup(home)).toEqual(before);
    // Nothing Kiln keeps or shows holds the sign-in.
    expect(filesUnder(h!.stateDirectory).filter(file => readFileSync(file, "utf8").includes(SIGN_IN_TOKEN))).toEqual([]);
    expect(JSON.stringify(buildSnapshot(engine))).not.toContain(SIGN_IN_TOKEN);
  }, 120_000);

  it("starts on another agent when a Gemini limit reads at Antigravity CLI's threshold, and sends Antigravity no prompt (AC-LIMIT-02, AC-PROOF-02)", async () => {
    const engine = await onAntigravity([], { usage: usageWith({ "gemini-weekly": 0.03 }) }, { sessions: [landingSession()] }, false);
    await rowsOn(engine, GEMINI_NEON, [OPUS], "threshold");
    expect(await engine.start({ refinementConfirmed: true })).toEqual({ ok: true });
    await waitFor(() => engine.record.phases["1"]?.doneAt !== undefined, 60_000);
    expect(session(engine)).toMatchObject({ agentId: "claude_code", launch: { fallback: { used: true, slot: 1, limit: { agentId: "antigravity", label: "Weekly · Gemini", percent: 97 }, threshold: 95 } } });
    expect(agy.prompts()).toEqual([]);
  }, 120_000);

  it("starts on Antigravity CLI, Fallback 1, when the Claude Code first choice reads at its threshold, reading Antigravity's own usage (AC-LIMIT-02, AC-PROOF-02)", async () => {
    // Claude Code's weekly limit reads 97% at every reading; Antigravity's limits read as the stand-in reports them, well below.
    const claude = new ScriptedClaude(() => new Date());
    claude.queue(...Array.from({ length: 200 }, () => signedIn([usageRow("session", 20), usageRow("weekly_all", 97)])));
    const engine = await onAntigravity([landing, landing], {}, { sessions: [], engine: { claude } }, false);
    await rowsOn(engine, OPUS, [GEMINI_NEON], "threshold");
    expect(await engine.start({ refinementConfirmed: true })).toEqual({ ok: true });
    await waitFor(() => engine.record.phases["1"]?.doneAt !== undefined, 60_000);
    expect(session(engine)).toMatchObject({ agentId: "antigravity", model: "gemini-neon", launch: { attemptedSlots: [1], fallback: { used: true, slot: 1, limit: { agentId: "claude_code", percent: 97 }, threshold: 95 } } });
    expect(agy.prompts().length).toBeGreaterThan(0);
    expect(h!.claudeCalls()).toEqual([]);
  }, 120_000);

  it("does a phase in always-approve mode where the computer can't run Antigravity's terminal sandbox, says so on the account, and goes back to auto mode once it can (AC-RUN-02)", async () => {
    const engine = await onAntigravity([{ turns: [[{ skill: "implement-from-requirements" }, { text: "Half way through the intake form." }], finishing] }, landing], { noSandbox: "AppArmor restricts unprivileged user namespaces (kernel.apparmor_restrict_unprivileged_userns = 1; fix: …)" });
    const account = () => buildSnapshot(engine).accounts!.entries.find(one => one.agentId === "antigravity")!;
    expect(account().sandboxProblem).toBe("AppArmor restricts unprivileged user namespaces");
    expect(await engine.start({ refinementConfirmed: true })).toEqual({ ok: true });
    await engine.settled();
    expect(agy.prompts()[0]).toMatchObject({ model: "gemini-4-neon", thought_level: "high", mode: "default" });
    expect(agy.prompts()[0]!.args).toContain("--dangerously-skip-permissions");
    // Only the sessions that do work carry the flag: a reading's plan session never does.
    expect(agy.runs().filter(one => one.args.includes("--gemini-dir")).some(one => one.args.includes("--dangerously-skip-permissions"))).toBe(false);
    // The sandbox is turned on while the phase is stopped: the resume's own reading finds it, with no Refresh.
    agy.setFacts(facts({}));
    await engine.resume(recoveryRequest(engine));
    await waitFor(() => engine.record.phases["1"]?.doneAt !== undefined, 60_000);
    expect(agy.prompts()[1]).toMatchObject({ resumed: true, mode: "auto" });
    expect(agy.prompts()[1]!.args).not.toContain("--dangerously-skip-permissions");
    expect(account()).not.toHaveProperty("sandboxProblem");
  }, 120_000);

  it("moves to the next fallback when Antigravity CLI, running as one, refuses the model, and sends it no prompt (AC-CHOOSE-05)", async () => {
    const engine = await onAntigravity([], { refuseConfig: "model" }, { sessions: [landingSession()] }, false);
    // Everything runs on the fallbacks; the first choice is a Cursor CLI this computer doesn't have.
    await rowsOn(engine, { agentId: "cursor", model: "composer-2.5", parameters: { fast: false } }, [GEMINI_NEON, OPUS], "everything");
    expect(await engine.start({ refinementConfirmed: true })).toEqual({ ok: true });
    await waitFor(() => engine.record.phases["1"]?.doneAt !== undefined, 60_000);
    const [refused, ran] = sessionIds(engine).map(id => engine.sessionRecord("1", id)!);
    expect(refused).toMatchObject({ agentId: "antigravity", launch: { attemptedSlots: [1], fallback: { slot: 1 } } });
    expect(refused!.runs[0]).toMatchObject({ preWorkRefusal: { kind: "selection", reason: expect.stringContaining("Unknown model ID: gemini-4-neon") } });
    expect(refused!.runs[0]!.antigravity?.promptedAt).toBeUndefined();
    expect(ran).toMatchObject({ agentId: "claude_code", launch: { decisionId: refused!.launch!.decisionId, attemptedSlots: [1, 2], fallback: { slot: 2 } } });
    expect(agy.prompts()).toEqual([]);
    expect(h!.claudeCalls()).toHaveLength(1);
  }, 120_000);

  it("stops with Antigravity CLI's answer when the first choice reads back another model, and never runs on that model (AC-CHOOSE-05)", async () => {
    const engine = await onAntigravity([landing], { readsBack: { model: "gemini-4-hydrogen" } });
    expect(await engine.start({ refinementConfirmed: true })).toEqual({ ok: true });
    await engine.settled();
    expect(engine.record.phases["1"]!.stop).toMatchObject({ kind: "done_check" });
    expect(sessionIds(engine)).toHaveLength(1);
    expect(session(engine).runs[0]).toMatchObject({ preWorkRefusal: { kind: "selection", reason: expect.stringContaining("gemini-4-hydrogen") } });
    expect(JSON.stringify(buildSnapshot(engine).needsYou)).toContain("gemini-4-hydrogen");
    expect(agy.prompts()).toEqual([]);
  }, 120_000);

  it("pauses after the phase on Antigravity CLI: the phase finishes on its own conversation and the next doesn't start (AC-CTRL-01, AC-PROOF-03)", async () => {
    const engine = await onAntigravity([]);
    const flag = join(h!.sandbox.root, "turn-ends");
    agy.setSessions([{ turns: [[{ skill: "implement-from-requirements" }, { waitForFile: flag }, ...finishing]] }, landing]);
    expect(await engine.start({ refinementConfirmed: true })).toEqual({ ok: true });
    await waitFor(() => agy.prompts().length === 1, 60_000);
    expect(engine.pause()).toEqual({ ok: true });
    writeFileSync(flag, "");
    await engine.settled();
    expect(engine.record.phases["1"]?.doneAt).toBeDefined();
    expect(engine.record.pause.activeSince).toBeDefined();
    expect(engine.controlRunState()).toBe("paused");
    // The next phase never started: Antigravity CLI got the one prompt.
    expect(agy.prompts()).toHaveLength(1);
    expect(engine.record.phases["2"]?.sessionIds ?? []).toEqual([]);
  }, 120_000);

  it("waits when a limit of the model's pair is used up, names it as the Accounts card does, and resumes the same conversation on the same model once neither Gemini limit is at 100% (AC-LIMIT-02, AC-LIMIT-04)", async () => {
    const engine = await onAntigravity([]);
    const flag = join(h!.sandbox.root, "turn-ends");
    agy.setSessions([{ turns: [unfinishedUntil(flag), finishing] }, landing]);
    expect(await engine.start({ refinementConfirmed: true })).toEqual({ ok: true });
    await waitFor(() => agy.prompts().length === 1, 60_000);
    // The 5-hour Gemini limit runs out during the turn; Antigravity says nothing of it, and the turn just ends.
    agy.setFacts(facts({ usage: usageWith({ "gemini-5h": 0 }) }));
    writeFileSync(flag, "");
    await waitFor(() => engine.waitingPhaseKey() === "1", 60_000);
    const first = session(engine);
    expect(first.runs[0]!.limitRefusal).toMatchObject({ agentId: "antigravity", rateLimitType: "antigravity_gemini_5h", label: "5-hour · Gemini", resetsAt: expect.stringContaining("2099-01-01T05:00:00"), account: { email: "sam@example.com" } });
    expect(buildSnapshot(engine).waiting).toMatchObject({ phaseId: "1", limit: { agentId: "antigravity", label: "5-hour · Gemini", resetsAt: expect.stringContaining("2099-01-01T05:00:00") } });
    // A reading with the Gemini limit still at 100% keeps waiting, and shows the limit at 100% until its reset beside Resume now, with the countdown to a minute after it.
    await engine.readers.antigravity.refresh();
    expect(engine.waitingPhaseKey()).toBe("1");
    expect(agy.prompts()).toHaveLength(1);
    expect(buildSnapshot(engine).waiting!.limit).toMatchObject({ account: { percent: 100, atLimitUntil: expect.stringContaining("2099-01-01T05:00:00") }, automaticResume: { label: "5-hour · Gemini", at: "2099-01-01T05:01:00.000Z" } });
    // The weekly Gemini limit fills during the wait: the countdown moves to its later reset, as the engine schedules it.
    agy.setFacts(facts({ usage: usageWith({ "gemini-5h": 0, "gemini-weekly": 0 }) }));
    await engine.readers.antigravity.refresh();
    expect(buildSnapshot(engine).waiting!.limit.automaticResume).toEqual({ label: "Weekly · Gemini", at: "2099-01-07T00:01:00.000Z" });
    // The Claude and GPT pair at 100% says nothing about a Gemini session: with neither Gemini limit at 100% the wait ends.
    // By then the family has a newer model and the report no longer lists this session's: it keeps its limits and its model.
    agy.setFacts(facts({ usage: usageWith({ "3p-weekly": 0, "3p-5h": 0 }, { gemini: "Gemini 5 Neon, Gemini 4 Hydrogen", other: "Claude Opus 5.5" }),
      models: "gemini-5-neon-high\tGemini 5 Neon (High)\ngemini-4-neon-high\tGemini 4 Neon (High)\ngemini-4-hydrogen-high\tGemini 4 Hydrogen (High)\nclaude-opus-5-5-high\tClaude Opus 5.5 (High)\n" }));
    await engine.readers.antigravity.refresh();
    await waitFor(() => engine.record.phases["1"]?.doneAt !== undefined, 60_000);
    const resumed = session(engine);
    expect(resumed.sessionId).toBe(first.sessionId);
    expect(resumed.runs[1]).toMatchObject({ cause: "limit_resume", antigravity: { confirmed: { model: "gemini-4-neon", effort: "high", mode: "auto" } } });
    const [, second] = agy.prompts();
    expect(second).toMatchObject({ conversation: first.antigravity!.conversationId, resumed: true, model: "gemini-4-neon", thought_level: "high", mode: "auto" });
    expect(second!.text).toContain("the 5-hour Gemini usage limit");
    expect(h!.claudeCalls()).toEqual([]);
  }, 180_000);

  it("waits when Antigravity says its quota is reached while its report still shows a little left, whatever AI credits read, and resumes by itself once the limit resets (AC-LIMIT-04)", async () => {
    const config = { useG1Credits: undefined, toolPermission: "request-review" };
    const engine = await onAntigravity([], { config });
    const flag = join(h!.sandbox.root, "turn-ends");
    // The 5-hour limit resets in four hours, as the message says; the report rounds down to 99% used until then.
    const reset = new Date(Date.now() + 4 * 3_600_000);
    const usage = (remaining: number, resetsAt: Date) => {
      const report = usageWith({ "gemini-5h": remaining }) as { groups: { buckets: { id: string; reset_time?: string }[] }[] };
      report.groups[0]!.buckets.find(bucket => bucket.id === "gemini-5h")!.reset_time = resetsAt.toISOString();
      return report;
    };
    const quota = "⚠️ Individual quota reached. Please upgrade your subscription to increase your limits. Resets in 3h59m58s.";
    agy.setSessions([{ turns: [[...unfinishedUntil(flag), { text: quota }], finishing] }]);
    expect(await engine.start({ refinementConfirmed: true })).toEqual({ ok: true });
    await waitFor(() => agy.prompts().length === 1, 60_000);
    agy.setFacts(facts({ config, usage: usage(0.0057645, reset) }));
    writeFileSync(flag, "");
    await waitFor(() => engine.waitingPhaseKey() === "1", 60_000);
    expect(session(engine).runs[0]!.limitRefusal).toMatchObject({ rateLimitType: "antigravity_gemini_5h", label: "5-hour · Gemini", resetsAt: reset.toISOString(), reported: { percent: expect.closeTo(99.42, 1) } });
    // Another reading of the same 99% keeps waiting, and the screen shows the limit as used up until its reset.
    await engine.readers.antigravity.refresh();
    expect(engine.waitingPhaseKey()).toBe("1");
    expect(agy.prompts()).toHaveLength(1);
    const shown = buildSnapshot(engine);
    expect(shown.waiting!.limit).toMatchObject({ label: "5-hour · Gemini", account: { percent: 100, atLimitUntil: reset.toISOString() }, automaticResume: { label: "5-hour · Gemini", at: new Date(reset.getTime() + 60_000).toISOString() } });
    // Kiln says the limit is used up; Antigravity's message isn't shown as something the agent said.
    expect(shown.work!.find(card => card.key === "1")!.said?.text ?? "").not.toContain("quota reached");
    expect(engine.outputLines(session(engine)).find(line => line.text === quota)?.source).toBe("stderr");
    // The limit's next window has begun: Kiln resumes the same conversation by itself.
    agy.setFacts(facts({ config, usage: usage(1, new Date(reset.getTime() + 5 * 3_600_000)) }));
    await engine.readers.antigravity.refresh();
    await waitFor(() => engine.record.phases["1"]?.doneAt !== undefined, 60_000);
    expect(session(engine).runs[1]).toMatchObject({ cause: "limit_resume" });
    expect(agy.prompts()[1]).toMatchObject({ resumed: true });
    expect(agy.prompts()[1]!.text).toContain("the 5-hour Gemini usage limit");
  }, 180_000);

  it("waits for the message's own reset when the quota message comes before an error and no limit has that reset, and resumes at once on another account (AC-LIMIT-04)", async () => {
    const engine = await onAntigravity([], { usage: usageWith({ "gemini-5h": 0.0057645 }) });
    agy.setSessions([{ turns: [[{ skill: "implement-from-requirements" }, { text: "⚠️ Individual quota reached. Resets in 2h." }, { error: { code: -32603, message: "stream closed" } }], finishing] }]);
    expect(await engine.start({ refinementConfirmed: true })).toEqual({ ok: true });
    await waitFor(() => engine.waitingPhaseKey() === "1", 60_000);
    const refusal = session(engine).runs[0]!.limitRefusal!;
    expect(refusal).toMatchObject({ label: "A usage limit", resetsAt: expect.any(String), reported: {} });
    await engine.readers.antigravity.refresh();
    expect(engine.waitingPhaseKey()).toBe("1");
    expect(agy.prompts()).toHaveLength(1);
    expect(buildSnapshot(engine).waiting!.limit.automaticResume).toEqual({ label: "A usage limit", at: new Date(Date.parse(refusal.resetsAt!) + 60_000).toISOString() });
    // The message was about the account signed in then: one with usage left ends the wait.
    agy.setFacts(facts({ signIn: { email: "robin@example.com", authMethod: "consumer" } }));
    await engine.readers.antigravity.refresh();
    await waitFor(() => engine.record.phases["1"]?.doneAt !== undefined, 60_000);
    expect(session(engine).runs[1]).toMatchObject({ cause: "limit_resume" });
  }, 120_000);

  it("names the other Gemini limit still at 100% on the waiting screen once the stopping limit's reset has passed (AC-LIMIT-04)", async () => {
    // The 5-hour limit's reset time has already passed while it still reads 100%, as a reading late after a reset can.
    const passed = (remaining: Parameters<typeof usageWith>[0]) => {
      const usage = usageWith(remaining) as { groups: { buckets: { id: string; reset_time?: string }[] }[] };
      usage.groups[0]!.buckets.find(bucket => bucket.id === "gemini-5h")!.reset_time = "2026-01-01T05:00:00Z";
      return usage;
    };
    const engine = await onAntigravity([]);
    const flag = join(h!.sandbox.root, "turn-ends");
    agy.setSessions([{ turns: [unfinishedUntil(flag), finishing] }]);
    expect(await engine.start({ refinementConfirmed: true })).toEqual({ ok: true });
    await waitFor(() => agy.prompts().length === 1, 60_000);
    agy.setFacts(facts({ usage: passed({ "gemini-5h": 0 }) }));
    writeFileSync(flag, "");
    await waitFor(() => engine.waitingPhaseKey() === "1", 60_000);
    expect(buildSnapshot(engine).waiting!.limit).toMatchObject({ label: "5-hour · Gemini", resetPassed: true });
    expect(buildSnapshot(engine).waiting!.limit.blockingLimit).toBeUndefined();
    // The weekly Gemini limit fills during the wait: it keeps the session waiting, and the screen names it with its reset.
    agy.setFacts(facts({ usage: passed({ "gemini-5h": 0, "gemini-weekly": 0 }) }));
    await engine.readers.antigravity.refresh();
    expect(engine.waitingPhaseKey()).toBe("1");
    expect(buildSnapshot(engine).waiting!.limit).toMatchObject({ blockingLimit: { label: "Weekly · Gemini", resetsAt: expect.stringContaining("2099-01-07T00:00:00") }, automaticResume: { label: "Weekly · Gemini", at: "2099-01-07T00:01:00.000Z" } });
    expect(agy.prompts()).toHaveLength(1);
  }, 120_000);

  it("waits again when Kiln's own resume is refused on a newly signed-in account, and stops at Needs you when the same account refuses it again (AC-LIMIT-04)", async () => {
    const engine = await onAntigravity([]);
    const [flag, second, third] = ["turn-ends", "second-ends", "third-ends"].map(name => join(h!.sandbox.root, name));
    const refused = (until: string) => [{ waitForFile: until }, { error: { code: -32603, message: "RESOURCE_EXHAUSTED: quota" } }];
    // The last refusal comes as Antigravity's own message, which is no response: it counts as refused again too.
    agy.setSessions([{ turns: [unfinishedUntil(flag!), refused(second!), [{ waitForFile: third! }, { text: "⚠️ Individual quota reached. Resets in 4h7m34s." }]] }]);
    expect(await engine.start({ refinementConfirmed: true })).toEqual({ ok: true });
    await waitFor(() => agy.prompts().length === 1, 60_000);
    agy.setFacts(facts({ usage: usageWith({ "gemini-5h": 0 }) }));
    writeFileSync(flag!, "");
    await waitFor(() => engine.waitingPhaseKey() === "1", 60_000);
    // Another account, with usage left, signs in: Kiln resumes by itself, and that account's limit is used up before any response.
    const robin = { email: "robin@example.com", authMethod: "consumer" };
    agy.setFacts(facts({ signIn: robin }));
    await engine.readers.antigravity.refresh();
    await waitFor(() => agy.prompts().length === 2, 60_000);
    agy.setFacts(facts({ signIn: robin, usage: usageWith({ "gemini-5h": 0 }) }));
    writeFileSync(second!, "");
    await waitFor(() => session(engine).runs[1]?.limitRefusal !== undefined && engine.waitingPhaseKey() === "1", 60_000);
    expect(session(engine).runs[1]!.limitRefusal).toMatchObject({ account: { email: "robin@example.com" } });
    expect(engine.record.phases["1"]!.stop).toBeUndefined();
    // The same account refuses the next resume in turn: that is refused again, and the activity stops at Needs you.
    agy.setFacts(facts({ signIn: robin }));
    await engine.readers.antigravity.refresh();
    await waitFor(() => agy.prompts().length === 3, 60_000);
    agy.setFacts(facts({ signIn: robin, usage: usageWith({ "gemini-5h": 0 }) }));
    writeFileSync(third!, "");
    await waitFor(() => engine.record.phases["1"]?.stop !== undefined, 60_000);
    expect(engine.waitingPhaseKey()).toBeUndefined();
    expect(engine.record.phases["1"]!.stop!.limit).toMatchObject({ label: "5-hour · Gemini", refusedAgainAt: session(engine).runs[2]!.startedAt });
  }, 180_000);

  it("stops at Needs you, naming the limit, when a turn ends in an error with the limit used up and resuming by itself is off, AI credits or not (AC-LIMIT-04)", async () => {
    // At launch the usage report places no model, so the session's group of limits is recorded from the reading at the turn's end.
    const engine = await onAntigravity([], { usage: usageWith({}, { gemini: "Gemini 4 Hydrogen", other: "Claude Opus 5.5" }) });
    expect(await engine.changeSettings({ resumeAfterUsageLimit: false })).toEqual({ ok: true });
    const flag = join(h!.sandbox.root, "turn-ends");
    agy.setSessions([{ turns: [[{ skill: "implement-from-requirements" }, { waitForFile: flag }, { error: { code: -32603, message: "RESOURCE_EXHAUSTED: quota" } }], finishing] }]);
    expect(await engine.start({ refinementConfirmed: true })).toEqual({ ok: true });
    await waitFor(() => agy.prompts().length === 1, 60_000);
    expect(session(engine).antigravity!.group).toBeNull();
    agy.setFacts(facts({ usage: usageWith({ "gemini-5h": 0 }), config: { useG1Credits: true, toolPermission: "request-review" } }));
    writeFileSync(flag, "");
    await engine.settled();
    expect(session(engine).antigravity!.group).toBe("gemini");
    expect(session(engine).runs[0]!.limitRefusal).toMatchObject({ agentId: "antigravity", label: "5-hour · Gemini" });
    // The setting is off: no wait, and nothing more is sent.
    expect(engine.waitingPhaseKey()).toBeUndefined();
    expect(engine.record.phases["1"]!.stop).toBeDefined();
    expect(JSON.stringify(buildSnapshot(engine).needsYou)).toContain("5-hour · Gemini");
    // Beside Resume, the amber line: the limit at 100% until its reset.
    expect(buildSnapshot(engine).needsYou!.limit).toMatchObject({ agentId: "antigravity", account: { percent: 100, atLimitUntil: expect.stringContaining("2099-01-01T05:00:00") } });
    expect(agy.prompts()).toHaveLength(1);
  }, 120_000);

  it("stops as any unfinished session does when the turn ends normally with AI credits on (AC-LIMIT-04)", async () => {
    const engine = await onAntigravity([{ turns: [[{ text: "I stopped early." }]] }], { usage: usageWith({ "gemini-5h": 0.5 }) });
    // Read at the turn's end: the Gemini limit at 100% with AI credits on, where the session would have gone on with credits.
    const flag = join(h!.sandbox.root, "turn-ends");
    agy.setSessions([{ turns: [unfinishedUntil(flag)] }]);
    expect(await engine.start({ refinementConfirmed: true })).toEqual({ ok: true });
    await waitFor(() => agy.prompts().length === 1, 60_000);
    agy.setFacts(facts({ usage: usageWith({ "gemini-5h": 0 }), config: { useG1Credits: true, toolPermission: "request-review" } }));
    writeFileSync(flag, "");
    await engine.settled();
    expect(engine.waitingPhaseKey()).toBeUndefined();
    expect(engine.record.phases["1"]!.stop).toMatchObject({ kind: "done_check" });
    expect(session(engine).runs[0]!.limitRefusal).toBeUndefined();
  }, 120_000);

  it("asks before a Gemini API key pays for anything, and runs once the person allows it for this run (AC-BILL-01, AC-BILL-02)", async () => {
    const engine = await onAntigravity([landing, landing], { signIn: { email: "sam@example.com", authMethod: "api-key" }, tier: null });
    // The key itself, as the person's shell would hold it for Antigravity.
    Object.assign(h!.env, { GEMINI_API_KEY: CANARY_KEY });
    await engine.refreshBilling(true);
    expect(entry(engine).next?.spending).toMatchObject({ permitted: false, charges: [{ required: "paid", payer: "Gemini API key", route: "Gemini API key" }] });
    // The Accounts entry warns who bills and offers the choice for this run (AC-BILL-02).
    const card = buildSnapshot(engine).billingCards.find(one => one.agentId === "antigravity");
    expect(card).toMatchObject({ agent: "Antigravity CLI", title: "Gemini API", billed: "separate", held: true,
      separate: { terms: "Google bills this Gemini API key for each request, from the first one. No spending limit is known.", canAccept: true, usedBy: expect.arrayContaining([{ activity: "the pull request session", as: "First choice" }]) } });
    const refused = await engine.start({ refinementConfirmed: true });
    expect(refused).toMatchObject({ ok: false, reason: expect.stringContaining("Allow separate charges in the Gemini API card.") });
    expect(agy.runs().some(run => run.args[0] === "acp")).toBe(false);
    await allow(engine);
    expect(await engine.start({ refinementConfirmed: true })).toEqual({ ok: true });
    await waitFor(() => engine.record.phases["1"]?.doneAt !== undefined, 60_000);
    expect(session(engine).runs[0]!.billing).toMatchObject({ route: "metered", approved: true });
    // Kiln holds nothing of the key itself (AC-RUN-04).
    expect(filesUnder(h!.stateDirectory).filter(file => readFileSync(file, "utf8").includes(CANARY_KEY))).toEqual([]);
  }, 120_000);

  it("passes over Antigravity CLI as a fallback while its separate billing hasn't been allowed (AC-BILL-02)", async () => {
    const engine = await onAntigravity([landing], { signIn: { email: "sam@example.com", authMethod: "api-key" }, tier: null }, { sessions: [landingSession()] }, false);
    await rowsOn(engine, { agentId: "cursor", model: "composer-2.5", parameters: { fast: false } }, [GEMINI_NEON, OPUS], "everything");
    expect(await engine.start({ refinementConfirmed: true })).toEqual({ ok: true });
    await waitFor(() => engine.record.phases["1"]?.doneAt !== undefined, 60_000);
    expect(sessionIds(engine)).toHaveLength(1);
    expect(session(engine)).toMatchObject({ agentId: "claude_code", launch: { fallback: { slot: 2, skipped: [expect.stringContaining("Antigravity CLI")] } } });
    expect(agy.prompts()).toEqual([]);
  }, 120_000);

  it("carries a started conversation on through a switched account and an unread plan, and holds it before any request a Gemini API key would pay for (AC-BILL-01)", async () => {
    const engine = await onAntigravity([{ turns: [[{ text: "Which mapping should I use?" }], [{ text: "Still unsure." }], finishing] }, landing]);
    expect(await engine.start({ refinementConfirmed: true })).toEqual({ ok: true });
    await engine.settled();
    const first = session(engine);
    expect(engine.record.phases["1"]!.stop).toBeDefined();
    // Another Google account signs in, and its plan can't be read: the conversation carries on at Resume.
    agy.setFacts(facts({ signIn: { email: "robin@example.com", authMethod: "consumer" }, tier: null }));
    await engine.resume(recoveryRequest(engine)); await engine.settled();
    expect(session(engine).runs).toHaveLength(2);
    expect(agy.prompts()[1]).toMatchObject({ conversation: first.antigravity!.conversationId, resumed: true });
    // A Gemini API key is signed in now: nothing more is sent until the person allows it, and the conversation is kept.
    agy.setFacts(facts({ signIn: { email: "robin@example.com", authMethod: "api-key" }, tier: null }));
    await engine.resume(recoveryRequest(engine)); await engine.settled();
    expect(agy.prompts()).toHaveLength(2);
    expect(engine.record.billing!.hold).toMatchObject({ sessionId: first.sessionId, observed: { route: "metered" } });
    expect(existsSync(agy.conversationPath(first.antigravity!.conversationId!))).toBe(true);
    await allow(engine);
    await engine.resume(recoveryRequest(engine));
    await waitFor(() => engine.record.phases["1"]?.doneAt !== undefined, 60_000);
    expect(session(engine).sessionId).toBe(first.sessionId);
    expect(agy.prompts()[2]).toMatchObject({ conversation: first.antigravity!.conversationId, resumed: true });
    expect(session(engine).runs[2]!.billing).toMatchObject({ route: "metered", approved: true });
  }, 180_000);

  it("starts a run without a pick on a computer with Antigravity CLI and neither Claude Code nor Codex, and saves no choice (AC-CHOOSE-06)", async () => {
    const engine = await onAntigravity([landing], {}, { claude: "/nonexistent/kiln-test/claude" }, false);
    await engine.refreshAgents();
    expect(await engine.start({ refinementConfirmed: true })).toEqual({ ok: true });
    await waitFor(() => engine.record.phases["1"]?.doneAt !== undefined, 60_000);
    expect(session(engine)).toMatchObject({ agentId: "antigravity", model: "gemini-neon", effort: "high" });
    expect(agy.prompts()[0]).toMatchObject({ model: "gemini-4-neon", thought_level: "high", mode: "auto" });
    expect(existsSync(modelDefaultsPath(h!.env))).toBe(false);
  }, 120_000);

  it("names the fallback Antigravity CLI ran as, and why, on the phase's details (AC-RUN-05)", async () => {
    const engine = await onAntigravity([landing], {}, { sessions: [landingSession()] }, false);
    await rowsOn(engine, { agentId: "cursor", model: "composer-2.5", parameters: { fast: false } }, [GEMINI_NEON, OPUS], "everything");
    expect(await engine.start({ refinementConfirmed: true })).toEqual({ ok: true });
    await waitFor(() => engine.record.phases["1"]?.doneAt !== undefined, 60_000);
    expect(session(engine)).toMatchObject({ agentId: "antigravity", launch: { fallback: { used: true, slot: 1 } } });
    const details = buildSnapshot(engine).phases.find(one => one.id === "1")!.details;
    expect(details).toMatchObject({ agent: "Antigravity CLI", model: "Gemini 4 Neon", effort: "high", fallback: { used: true, slot: 1, forEverything: true, first: { agent: "Cursor CLI" } } });
    expect(h!.claudeCalls()).toEqual([]);
  }, 120_000);

  it("shows the running session on Antigravity CLI as it happens: the current card, the plan and the control API (AC-RUN-05)", async () => {
    const engine = await onAntigravity([]);
    const flag = join(h!.sandbox.root, "turn-ends");
    agy.setSessions([{ turns: [[{ skill: "implement-from-requirements" }, { text: "Half way through the intake form." }, { write: { path: "src/intake.txt", content: "half\n" } }, { waitForFile: flag }, ...finishing]] }]);
    expect(await engine.start({ refinementConfirmed: true })).toEqual({ ok: true });
    // While the turn is still under way, its message is the card's latest line.
    await waitFor(() => engine.latestSession("1") !== undefined && engine.outputLines(session(engine)).some(line => line.source === "tool"), 60_000);
    // While the turn is still under way, its message and its action are the session's lines, in order.
    expect(engine.outputLines(session(engine)).filter(line => line.text).map(line => [line.source, line.text.replace(/ \S*\/src\//, " <worktree>/src/")])).toEqual([
      ["skill", "Skill implement-from-requirements"], ["antigravity", "Half way through the intake form."], ["tool", "edit_file <worktree>/src/intake.txt"]]);
    // The current phase's card names Antigravity CLI with the model and effort, and its progress step.
    const page = buildSnapshot(engine);
    expect(page.current).toMatchObject({ phaseId: "1", agentId: "antigravity", agent: "Antigravity CLI", model: "Gemini 4 Neon", effort: "high", requested: { model: "gemini-neon", effort: "high" }, effective: { model: "gemini-4-neon", effort: "high" } });
    expect(page.current!.steps[0]).toMatchObject({ name: "Build", state: "current" });
    // The plan's rows: the phase running on it, and a later one that will.
    const on = { agentId: "antigravity", agent: "Antigravity CLI", model: "gemini-neon", modelName: "Gemini 4 Neon", effort: "high" };
    expect(page.activities!.find(one => one.id === "1")!.model).toMatchObject({ state: "running_on", choice: on });
    expect(page.activities!.find(one => one.id === "3")!.model).toMatchObject({ state: "will_run_on", choice: on });
    expect(page.mergeAgent).toBe("Antigravity CLI");
    // The control API (`kiln status`) says the same.
    const status = statusProjection(readWork(stateRoot(h!.env), h!.stateDirectory), engine) as unknown as { agent: string; model: unknown; plan_models: { id: string; model: unknown }[]; progress: { key: string; model: unknown }[] };
    expect(status).toMatchObject({ agent: "antigravity", model: { model: "gemini-neon", effort: "high" } });
    expect(status.plan_models.find(one => one.id === "1")!.model).toMatchObject({ state: "running_on", choice: on });
    expect(status.plan_models.find(one => one.id === "3")!.model).toMatchObject({ state: "will_run_on", choice: on });
    expect(status.progress.find(one => one.key === "1")!.model).toMatchObject({ state: "running_on", choice: on });
    writeFileSync(flag, "");
    await waitFor(() => engine.record.phases["1"]?.doneAt !== undefined, 60_000);
  }, 120_000);
});
