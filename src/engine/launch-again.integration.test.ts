// Launching a session again when its launch ended before it began (Kiln Run It Again, Phase 1:
// AC-RETRY-01 to AC-RETRY-04 and AC-HOLD-01 for an end the runner sees), through a whole build with
// real Git and real processes: each launch that fails is a stand-in agent Kiln started, whose
// identity read timed out, so Kiln ended it before sending it anything. No paid model calls.
// The audits, the plan push, a requirements stage and the other agents are in
// launch-again-other-steps.integration.test.ts; reopened conversations and interrupted waits in
// launch-again-reopened.integration.test.ts.

import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, expect, it } from "vitest";
import { statusProjection } from "../control/projection.js";
import { readWork } from "../control/private-state.js";
import { createHarness, landingSession, pullRequestSession, type Harness, type ScenarioSession } from "../test-support/engine-harness.js";
import { git } from "../test-support/git-repositories.js";
import { expectedEarlier, expectLaunchedAgain, failingLaunches, IDENTITY_FAILURE, instruct, processRunning, recordsOf, type IdentityOutcome } from "../test-support/launch-failures.js";
import { markComplete } from "../test-support/parallel-run.js";
import { recordedPullRequest } from "../test-support/recorded-pull-requests.js";
import { MERGE_KEY } from "../state/activity-keys.js";
import { readPrdRecord } from "../state/records.js";
import { stateRoot } from "../state/state-files.js";
import { readPlanAt, recordedPlan } from "./plan-reading.js";
import { buildSnapshot, type PhaseView } from "./snapshot.js";

let h: Harness;
let launches: ReturnType<typeof failingLaunches>;
/** What a person could have seen while the run went on: each stop and wait a change published. */
let published: Set<string>;
afterEach(async () => { await h.cleanup(); });

const TRIED = "Kiln tried again by itself: 3 launches ended before they began.";
const again: IdentityOutcome[] = ["fails", "ok"];
const never: IdentityOutcome[] = ["fails", "fails", "fails"];

const ready: ScenarioSession = { actions: [{ result: "Preflight: ready\n\n4 phases. The build runs to the end without stopping." }, { exit: 0 }] };
const phases = [landingSession("src/one.txt"), landingSession("src/two-b.txt"), landingSession("src/three.txt")];
const MARK_MERGED = fileURLToPath(new URL("../../test/stand-ins/gh-mark-merged.mjs", import.meta.url));
const KEY = "acme/acme-shop#218";
const merging: ScenarioSession = { actions: [{ bash: `git push -q origin HEAD:develop && node "${MARK_MERGED}" ${KEY} "$(git rev-parse HEAD)"` }, { result: "Merged #218." }, { exit: 0 }] };

/** Starts the fixture PRD, its preflight first, with the launches taking `outcomes` in turn, and runs until Kiln rests. */
async function run(outcomes: IdentityOutcome[], sessions: ScenarioSession[]): Promise<void> {
  launches = failingLaunches(outcomes);
  h = await createHarness({ sessions, preflight: true, engineOptions: { launchControls: launches.controls } });
  writeFileSync(h.scenarioPath, JSON.stringify({ sessions, preflightSessions: [ready] }));
  const read = readPlanAt(h.repository, "docs/prds/customer-returns");
  if (read.ok) h.engine.record.plan = recordedPlan(read.plan);
  published = new Set();
  h.engine.onChange(() => {
    const { needsYou, waiting } = buildSnapshot(h.engine);
    if (needsYou) published.add(`stop: ${needsYou.phaseId}`);
    if (waiting) published.add(`wait: ${waiting.phaseId}`);
  });
  expect(await h.engine.start({ refinementConfirmed: true })).toEqual({ ok: true });
  await h.engine.settled();
}
async function merge(): Promise<void> {
  h.useGithubOrigin();
  h.setPullRequestViews({ [KEY]: recordedPullRequest("open", { number: 218, base: "develop", url: "https://github.com/acme/acme-shop/pull/218", head: git(h.sandbox, h.engine.worktreePath, "rev-parse", "HEAD").trim() }) });
  expect((await h.engine.checkCompletedPlan()).status).toBe("awaiting_merge");
  expect(await instruct(h.engine, "merge", { via: "command_line" })).toMatchObject({ state: "completed", outcome: "merge_started" });
  await h.engine.settled();
}
const rows = (): PhaseView[] => buildSnapshot(h.engine).activities!;
/** The conversations `kiln status --detail full` reports for an activity, each with the launches made before it. */
const reported = (key: string) => (statusProjection(readWork(stateRoot(h.env), h.stateDirectory), h.engine, true) as unknown as { session_history: { phases: { phase_key: string; conversations: { earlier_launches: unknown }[] }[] } })
  .session_history.phases.find(one => one.phase_key === key)!.conversations.map(one => one.earlier_launches);

it("counts an unanswered skill check as an unsent launch, then sends only the resolved preflight", async () => {
  h = await createHarness({ sessions: [{ actions: [{ result: "Stopped here." }, { exit: 0 }] }], preflight: true });
  writeFileSync(h.scenarioPath, JSON.stringify({ sessions: [{ actions: [{ result: "Stopped here." }, { exit: 0 }] }], preflightSessions: [ready] }));
  let lost = false;
  h.engine.onChange(() => {
    if (!lost && h.engine.record.startedAt) {
      lost = true;
      h.env.KILN_STANDIN_SKILLS_DISCONNECT = "1";
    }
    if (lost && h.engine.commands.all().some(receipt => receipt.launch_try === 1 && receipt.state === "failed")) delete h.env.KILN_STANDIN_SKILLS_DISCONNECT;
  });
  expect(await h.engine.start({ refinementConfirmed: true })).toEqual({ ok: true });
  await h.engine.settled();
  const preflight = buildSnapshot(h.engine).activities!.find(one => one.kind === "preflight")!;
  expect(preflight.preflight?.outcome, JSON.stringify([preflight, buildSnapshot(h.engine).needsYou])).toBe("ready");
  expect(preflight.details?.earlierLaunches).toHaveLength(1);
  expect(h.claudeCalls().filter(call => call.prompt.includes("governing PRD at"))[0]!.prompt).toContain("build-preflight/SKILL.md");
  expect(h.claudeCalls().some(call => call.prompt.includes("{{skillPath:"))).toBe(false);
});

it("launches a new session, with no stop, though Claude Code's model list or its sign-in got no answer (AC-RETRY-01)", async () => {
  h = await createHarness({ sessions: [landingSession("src/one.txt"), { actions: [{ result: "Stopped here." }, { exit: 0 }] }] });
  const [list, signIn] = ["models.json", "sign-in.json"].map(name => join(h.sandbox.root, name)) as [string, string];
  writeFileSync(list, JSON.stringify({ fail: "models: request timed out", modelsOnly: true }));
  writeFileSync(signIn, "Error: connect ETIMEDOUT");
  const runs = (key: string) => h.engine.record.phases[key]?.sessionIds.length ? recordsOf(h.engine, key).flatMap(one => one.runs) : [];
  const stops = new Set<string>(); let unreadSignIn = 0;
  // Phase 1's first launch gets no model list. Phase 2b is launched while the sign-in can't be read, which its own check then can.
  h.engine.onChange(() => {
    const { needsYou } = buildSnapshot(h.engine); if (needsYou) stops.add(`${needsYou.phaseId}: ${needsYou.kind}`);
    if (h.engine.record.startedAt && !runs("1")[0]?.endedAt) h.env.KILN_STANDIN_MODELS = list; else delete h.env.KILN_STANDIN_MODELS;
    if (runs("1")[1]?.handoff !== "confirmed" || h.engine.record.phases["2b"]?.sessionIds.length) delete h.env.KILN_STANDIN_ACCOUNT;
    else if (!h.env.KILN_STANDIN_ACCOUNT) { h.env.KILN_STANDIN_ACCOUNT = signIn; void h.engine.readers.claude_code.refresh(); }
    if (h.engine.record.phases["1"]?.doneAt && !h.engine.record.phases["2b"]?.sessionIds.length && h.engine.readers.claude_code.state.unanswered) unreadSignIn += 1;
  });
  expect(await h.engine.start({ refinementConfirmed: true })).toEqual({ ok: true });
  await h.engine.settled();
  expect(runs("1")).toMatchObject([{ launchTry: 1, handoff: "not_started", launchError: expect.stringContaining("Couldn’t load Claude Code’s models") }, { launchTry: 2, handoff: "confirmed" }]);
  expect(unreadSignIn).toBeGreaterThan(0);
  expect(runs("2b")).toMatchObject([{ launchTry: 1, handoff: "confirmed" }]);
  expect([...stops]).toEqual(["2b: done_check"]);
  // Started again with no list ever read, there is no model to launch the next phase on, which stops it.
  h.engine.close(); h.env.KILN_STANDIN_MODELS = list; const next = h.reopenFromDisk();
  await next.prepare(); await next.decide();
  await markComplete(next); await next.settled();
  expect(buildSnapshot(next).needsYou, JSON.stringify(buildSnapshot(next).needsYou?.checks)).toMatchObject({ phaseId: "3", kind: "selection" });
  expect(h.claudeCalls()).toHaveLength(2);
});

it("holds a launch for billing approval, not as a launch that failed, though Claude Code's model list got no answer either (AC-RETRY-01)", async () => {
  h = await createHarness({ sessions: [landingSession("src/one.txt")] });
  const list = join(h.sandbox.root, "models.json"); writeFileSync(list, JSON.stringify({ fail: "models: request timed out", modelsOnly: true }));
  h.engine.onChange(() => {
    if (h.engine.record.phases["1"]?.doneAt) Object.assign(h.env, { KILN_STANDIN_MODELS: list, KILN_STANDIN_API_ORG: "fixture-api-org", ANTHROPIC_API_KEY: "offline-test-credential" });
  });
  expect(await h.engine.start({ refinementConfirmed: true })).toEqual({ ok: true });
  await h.engine.settled();
  expect(h.engine.record.billing!.hold).toMatchObject({ phaseKey: "2b", action: "launch" });
  expect(h.engine.record.phases["2b"]!.sessionIds.length ? recordsOf(h.engine, "2b").flatMap(one => one.runs) : []).toEqual([]);
  expect(h.claudeCalls()).toHaveLength(1);
});

it("starts every kind of session of a build again, with no stop shown and each earlier launch listed", async () => {
  await run([...again, ...again, ...again, "ok", ...again, ...again], [...phases, pullRequestSession(218), merging]);
  expect(h.engine.record.completedAt, JSON.stringify(buildSnapshot(h.engine).needsYou)).toBeDefined();
  await merge();
  expect(h.engine.record.afterDelivery!.merge!.doneAt).toBeDefined();

  const preflight = rows().find(one => one.kind === "preflight")!;
  expect(preflight.preflight).toMatchObject({ outcome: "ready" });
  for (const key of [preflight.id, "1", "2b", "pr", MERGE_KEY]) {
    expectLaunchedAgain(h.engine, key);
    expect(reported(key), key).toEqual([[], expectedEarlier(h.engine, key)]);
    expect((key === MERGE_KEY ? buildSnapshot(h.engine).phases : rows()).find(one => one.id === key)!.details!.earlierLaunches, key).toEqual(expectedEarlier(h.engine, key));
  }
  // A session that began on its first launch lists none.
  expect(rows().find(one => one.id === "3")!.details).not.toHaveProperty("earlierLaunches");
  // Nothing a person had to see, nothing left running, and each agent had its prompt once.
  expect([...published]).toEqual([]);
  expect(launches.pids).toHaveLength(11);
  expect(launches.pids.filter(processRunning)).toEqual([]);
  expect(h.claudeCalls()).toHaveLength(6);
  expect(h.engine.commands.all().filter(one => one.state === "in_progress")).toEqual([]);
  expect(h.engine.commands.blocked).toBe(false);
}, 120_000);

it("stops after the third launch with what Kiln found, and ends a preflight as No report instead", async () => {
  await run([...never, ...never, "ok", "ok", "ok", ...never, "ok", ...never], [...phases, pullRequestSession(218)]);

  // The preflight ended as No report with what Kiln found, and the run went on to phase 1 (AC-RETRY-03).
  const preflight = rows().find(one => one.kind === "preflight")!;
  expect(preflight).toMatchObject({ state: "done", preflight: { outcome: "no_report" } });
  expect(JSON.stringify(preflight.preflight)).toContain(IDENTITY_FAILURE);
  expect(JSON.stringify(preflight.preflight)).toContain(TRIED);
  expect(recordsOf(h.engine, preflight.id).map(one => one.runs[0]!.launchTry)).toEqual([1, 2, 3]);
  expect([...published]).toEqual(["stop: 1"]);

  /** The stop on an activity's page after its three launches, whose instruction settled with the reason. */
  const stoppedAt = (key: string, kind: string) => {
    const { feature, needsYou } = buildSnapshot(h.engine);
    expect(needsYou).toMatchObject({ phaseId: key, kind, launchFailure: { launches: 3, error: expect.stringContaining(IDENTITY_FAILURE) } });
    expect(feature.state).toBe("needs_you");
    expect(h.engine.controlRunState()).toBe("needs_you");
    expect(recordsOf(h.engine, key).map(one => one.runs.map(attempt => [attempt.launchTry, attempt.handoff, typeof attempt.endedAt]))).toEqual([[[1, "not_started", "string"]], [[2, "not_started", "string"]], [[3, "not_started", "string"]]]);
    const settled = h.engine.commands.all().at(-1)!;
    expect(settled).toMatchObject({ state: "failed", outcome: "dispatch_not_started", effects: { session: "not_started" }, reason: expect.stringContaining(TRIED) });
    expect(h.engine.commands.blocked).toBe(false);
  };
  stoppedAt("1", "done_check");
  expect(buildSnapshot(h.engine).needsYou!.case).toBe("could_not_start");

  // The next instruction is taken and starts a series of its own, and the run finishes its phases (AC-HOLD-01).
  expect(await instruct(h.engine, "start-again")).toMatchObject({ state: "completed", effects: { session: "started" } });
  await h.engine.settled();
  expect(recordsOf(h.engine, "1").at(-1)!.runs[0]).toMatchObject({ launchTry: 1, handoff: "confirmed" });
  stoppedAt("pr", "pull_request_check");

  // A person opens the pull request, Check again starts the session that writes its description, and the merge's launches then end the same way.
  h.setPulls([{ number: 218, title: "Returns", url: "https://github.com/acme/acme-shop/pull/218", isDraft: false, isCrossRepository: false, headRefName: h.engine.record.settings.featureBranch, baseRefName: "develop", additions: 1, deletions: 0, commits: [{}] }]);
  expect(await instruct(h.engine, "check-again")).toMatchObject({ state: "completed" });
  await h.engine.settled();
  expect(h.engine.record.completedAt, JSON.stringify(buildSnapshot(h.engine).needsYou)).toBeDefined();
  await merge();
  stoppedAt(MERGE_KEY, "merge_check");
  expect(launches.pids.filter(processRunning)).toEqual([]);

  // Reset is taken there as anywhere, and forgets the run (AC-HOLD-01).
  const { executionId } = h.engine.record;
  expect(h.engine.resetControl()).toEqual({ available: true });
  expect(await instruct(h.engine, "reset")).toMatchObject({ state: "completed", outcome: "reset" });
  const fresh = readPrdRecord(h.stateDirectory)!;
  expect(fresh.executionId).not.toBe(executionId);
  expect(fresh.startedAt).toBeUndefined(); expect(fresh.phases).toEqual({});
}, 120_000);
