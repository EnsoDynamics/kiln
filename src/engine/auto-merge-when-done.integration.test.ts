// Auto merge when done (Kiln After Delivery AC-MERGE-10, AC-MERGE-11) with real Git, a local bare
// origin, scripted provider sessions and the gh stand-in replaying GitHub's recorded answers. No paid
// model calls. With the setting on, the build's end starts the merge session the button starts, with
// no press; a refusal a press would get is kept with its reason. The hold for a critical finding is
// proved where a delivery with one is built, in items-for-a-person.integration.test.ts.
import { afterEach, describe, expect, it } from "vitest";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { createHarness, landingSession, pullRequestSession, waitFor, type Harness, type ScenarioSession } from "../test-support/engine-harness.js";
import { git } from "../test-support/git-repositories.js";
import { holdInstruction } from "../test-support/held-instruction.js";
import { instruct } from "../test-support/launch-failures.js";
import { recordedPullRequest } from "../test-support/recorded-pull-requests.js";
import { runLine } from "../control/run-line.js";
import { buildSnapshot } from "./snapshot.js";
import { MERGE_KEY } from "../state/activity-keys.js";
import type { ModelView } from "./activity-models.js";

let h: Harness | undefined;
/** The merge model Settings showed before Start (AC-MERGE-10). */
let planned: ModelView | undefined;
afterEach(async () => { await h?.cleanup(); h = undefined; });

const MARK_MERGED = fileURLToPath(new URL("../../test/stand-ins/gh-mark-merged.mjs", import.meta.url));
const KEY = "acme/acme-shop#218";
const SUMMARY = "Brought develop into the branch; no conflicts. Unit tests pass. Pushed and merged #218.";
const merging: ScenarioSession = { actions: [{ bash: `git push -q origin HEAD:develop && node "${MARK_MERGED}" ${KEY} "$(git rev-parse HEAD)"` }, { result: SUMMARY }, { exit: 0 }] };
const mergeCalls = () => h!.claudeCalls().filter(call => call.prompt.includes("You are merging the finished work"));

/**
 * The pull request session, which also has GitHub show #218 open at the head it opened it on, so the
 * reading at the build's end finds it as a real run would. Without `shown`, the stand-in shows it open
 * at a head nobody pushed, so the worktree check a press gets refuses the start.
 */
function pullRequestShown(shown: boolean): ScenarioSession {
  const session = pullRequestSession(218);
  if (!shown) return session;
  const view = join(h!.repository, "..", "open-view.json");
  writeFileSync(view, JSON.stringify(recordedPullRequest("open", { number: 218, base: "develop", url: "https://github.com/acme/acme-shop/pull/218", head: "HEAD_SHA" })));
  const write = `const fs=require("fs"),p=process.env.KILN_STANDIN_GH_STATE,s=JSON.parse(fs.readFileSync(p,"utf8"));s.views={...s.views,${JSON.stringify(KEY)}:JSON.parse(fs.readFileSync(process.argv[1],"utf8").replace("HEAD_SHA",process.argv[2]))};fs.writeFileSync(p,JSON.stringify(s))`;
  return { actions: [session.actions[0]!, { bash: `node -e '${write}' "${view}" "$(git rev-parse HEAD)"` }, ...session.actions.slice(1)] };
}

/** A one-phase PRD, so each test builds only what it needs before the build's end. */
const files = {
  "value-prd.md": "# PRD: Value\n\n## Acceptance Criteria\n- [ ] **AC-VALUE-01 — Return value.** The exported function returns 42.\n",
  "technical-design.md": "# Design\nExport value from value.mjs.\n",
  "phase-1-value.md": "# Phase 1: Return value\n\n## Acceptance criteria covered\nAC-VALUE-01\n\n## Phase dependencies\nNone.\n",
};

/** A run with Auto merge when done switched on before Start, built to its end. */
async function builtWithAutoMerge(shown: boolean, after: ScenarioSession[] = []): Promise<Harness> {
  h = await createHarness({ folder: "value", files, sessions: [] });
  h.useGithubOrigin();
  writeFileSync(h.scenarioPath, JSON.stringify({ sessions: [landingSession("src/value.mjs"), pullRequestShown(shown), ...after] }));
  // Before Start, as Documents found and Start the build save it (AC-MERGE-10).
  expect(await h.engine.changeSettings({ autoMerge: true })).toEqual({ ok: true });
  planned = buildSnapshot(h.engine).settings.autoMerge?.mergeModel;
  expect(buildSnapshot(h.engine).settings.autoMerge).toMatchObject({ on: true, canChange: true, mergeModel: { state: "will_run_on" } });
  expect(await h.engine.start({ refinementConfirmed: true })).toEqual({ ok: true });
  await h.engine.settled();
  expect(h.engine.record.completedAt, JSON.stringify(buildSnapshot(h.engine).needsYou)).toBeDefined();
  await waitFor(() => h!.engine.record.afterDelivery?.autoMerge !== undefined);
  return h;
}

describe("Auto merge when done (Kiln After Delivery AC-MERGE-10, AC-MERGE-11)", () => {
  it("starts the merge session itself when the build finishes, with no press, and shows Merged", async () => {
    await builtWithAutoMerge(true, [merging]);
    // Kiln's own start: the activity says so, and no command recorded a press (AC-MERGE-02).
    expect(h!.engine.record.afterDelivery!.autoMerge).toMatchObject({ outcome: "started" });
    expect(h!.engine.record.afterDelivery!.merge).toMatchObject({ via: "auto", pullRequests: [{ repository: "acme-shop", number: 218 }] });
    expect(h!.engine.record.controlApplied?.outcome).not.toBe("merge_started");
    await waitFor(() => !!h!.engine.record.afterDelivery?.merge?.closedAt);
    await h!.engine.settled();
    // The same one merge session a press starts, on the merge's route, confirmed from GitHub (AC-MERGE-03, AC-MERGE-04).
    expect(mergeCalls()).toHaveLength(1);
    expect(h!.engine.latestSession(MERGE_KEY)).toMatchObject({ kind: "merge" });
    expect(h!.engine.record.afterDelivery!.pullRequests[0]).toMatchObject({ state: "merged" });
    const page = buildSnapshot(h!.engine);
    expect(page.afterDelivery).toMatchObject({ merge: { state: "done", via: "auto", summary: SUMMARY }, autoMerge: { outcome: "started" } });
    // The Merged line names what the session ran on, the merge model Settings named before Start.
    const ran = h!.engine.latestSession(MERGE_KEY)!;
    const shown = page.phases.find(row => row.id === MERGE_KEY)?.model?.choice;
    expect(shown).toMatchObject({ agentId: "claude_code", effort: ran.effort });
    // What the lines show, agent · model name · effort: the merged row and the planned merge model agree.
    expect(shown).toMatchObject({ agent: planned?.choice?.agent, modelName: planned?.choice?.modelName, effort: planned?.choice?.effort });
    // Fixed once the pull request is open; the finished page's button is the way to merge (MERGE-004).
    expect(page.settings.autoMerge).toEqual({ on: true, canChange: false, reason: "The pull request is open, so this is fixed." });
    expect(await h!.engine.changeSettings({ autoMerge: false })).toMatchObject({ ok: false, reason: "The pull request is open, so Auto merge when done is fixed. Merge with Claude Code on the finished page merges it." });
    // Decided once: a later drive end starts nothing more.
    await h!.engine.continue();
    expect(mergeCalls()).toHaveLength(1);
  });

  it("keeps the reason when the start is refused as a press would be, and leaves Merge with {agent} to the person", async () => {
    await builtWithAutoMerge(false);
    const decision = h!.engine.record.afterDelivery!.autoMerge!;
    expect(decision.outcome).toBe("refused");
    expect(decision.reason).toMatch(/^Kiln can't start the merge in acme-shop's worktree, .+: Git could not bring in pull request #218's head/);
    expect(h!.engine.record.afterDelivery!.merge).toBeUndefined();
    expect(mergeCalls()).toHaveLength(0);
    expect(buildSnapshot(h!.engine).afterDelivery?.autoMerge).toEqual(decision);
    // Decided once: a later drive end doesn't decide again.
    await h!.engine.continue(); await h!.engine.settled();
    expect(h!.engine.record.afterDelivery!.autoMerge).toEqual(decision);
    expect(mergeCalls()).toHaveLength(0);
    // A run Kiln stopped before it decided decides at the next `kiln run` (AC-MERGE-11), with no page open.
    delete h!.engine.record.afterDelivery!.autoMerge;
    h!.reopen();
    // A plan check a page started makes the start busy; Kiln decides once it ends.
    void h!.engine.checkCompletedPlan();
    await h!.engine.continue();
    await waitFor(() => h!.engine.record.afterDelivery?.autoMerge !== undefined);
    expect(h!.engine.record.afterDelivery!.autoMerge).toMatchObject({ outcome: "refused", reason: decision.reason });
  });

  it("starts no merge once Kiln stops waiting for an instruction, across a restart with --resume, until Resume Kiln or Merge is pressed (Kiln Run It Again AC-HOLD-03)", async () => {
    await builtWithAutoMerge(false, [merging]);
    const waits = () => {
      const page = buildSnapshot(h!.engine);
      expect(page).toMatchObject({ feature: { state: "complete" }, restartReview: { activityKey: MERGE_KEY, action: "start" } });
      expect(runLine(h!.engine, page)).toMatchObject({ working: false, paused: true });
      expect(h!.engine.record.afterDelivery).not.toHaveProperty("autoMerge"); expect(h!.engine.record.afterDelivery).not.toHaveProperty("merge");
      expect(mergeCalls()).toHaveLength(0);
    };
    // Kiln had not decided yet when it lost track of an instruction.
    const undecided = async () => {
      await holdInstruction(h!.engine, h!.stateDirectory, { action: "settings", inputs: { keep_awake: false } });
      delete h!.engine.record.afterDelivery!.autoMerge; h!.engine["save"]();
    };
    await undecided();
    expect(await instruct(h!.engine, "stop-waiting")).toMatchObject({ outcome: "stopped_waiting" });
    await h!.engine.settled(); waits();
    // The page checks for new phases as it opens, after which Kiln would decide.
    await h!.engine.checkCompletedPlan(); waits();
    const engine = h!.reopenFromDisk();
    expect(await engine.prepare()).toEqual({ ok: true });
    await engine.decide({ resume: true }); await engine.continue(); waits();
    // A press of Merge that is refused leaves the rest as it was.
    expect(await instruct(engine, "merge")).toMatchObject({ state: "failed" }); waits();
    expect(await instruct(engine, "continue")).toMatchObject({ state: "completed" });
    await waitFor(() => engine.record.afterDelivery?.autoMerge !== undefined);
    expect(engine.record.afterDelivery!.autoMerge).toMatchObject({ outcome: "refused" });
    expect(engine.record.restartReviewBarrier).toBeUndefined(); expect(buildSnapshot(engine).restartReview).toBeUndefined();

    // Merge, pressed while the same review waits, is the person's own start. While the instruction is held, its reason names it.
    h!.setPullRequestViews({ [KEY]: recordedPullRequest("open", { number: 218, base: "develop", url: "https://github.com/acme/acme-shop/pull/218", head: git(h!.sandbox, engine.worktreePath, "rev-parse", "HEAD").trim() }) });
    await engine.checkCompletedPlan();
    await undecided();
    expect(engine.mergeControl()).toMatchObject({ offered: true, available: false, reason: expect.stringMatching(/^Kiln can’t tell whether “.+” finished/) });
    expect(await instruct(engine, "stop-waiting")).toMatchObject({ outcome: "stopped_waiting" });
    await engine.settled(); waits();
    expect(await instruct(engine, "merge")).toMatchObject({ outcome: "merge_started" });
    await waitFor(() => !!engine.record.afterDelivery?.merge?.closedAt);
    expect(engine.record.afterDelivery).toMatchObject({ merge: { via: "browser" }, pullRequests: [{ state: "merged" }] });
    expect(engine.record.restartReviewBarrier).toBeUndefined(); expect(mergeCalls()).toHaveLength(1);
  });
});
