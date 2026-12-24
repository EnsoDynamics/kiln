// Mark complete at a requirements stage's Needs you (Kiln Requirements Stages AC-STAGE-04, waivers
// AC-WAIVE-02 to 04, AC-WAIVE-10): Check again keeps the stop and the time Kiln stopped, a recheck
// that still fails makes Mark complete usable, and marking it saves the waiver as the stage's and
// moves on to the next stage as a passing check would. Real engine, control journal and disposable
// Git; the scripted stand-in plays each session.
import { renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, expect, it } from "vitest";
import { createHarness, waitFor, type Harness } from "../test-support/engine-harness.js";
import { PRD } from "../test-support/fixture-documents.js";
import { buildSnapshot } from "../engine/snapshot.js";
import { recoveryRequest } from "../test-support/phase-recovery-request.js";
import type { Engine } from "../engine/engine.js";
import { requirementsStatus } from "../control/waiver-facts.js";
import { git } from "../test-support/git-repositories.js";
import { checkCounts } from "../engine/waivers.js";
import { recordedRequirementRows } from "../engine/run-facts.js";

let h: Harness;
afterEach(async () => { await h?.cleanup(); });

const folder = "count-boxes";
const dir = `docs/prds/${folder}`;
const prd = `${dir}/${folder}-prd.md`;
const report = (ran: string[], next: string) => ({ result: "```kiln-report\n" + JSON.stringify({
  kilnReport: 1, ran: ran.map(skill => ({ skill, title: skill })), finished: true,
  next: { kind: "requirements", skill: next, title: next, reaches: [] }, milestones: [], prdDirectory: dir, messages: [],
}) + "\n```" });

/** Puts a commit the feature branch lacks on origin's copy of it, so Kiln's push is rejected; returns that commit. */
function divergeOrigin(): string {
  const base = git(h.sandbox, h.origin, "rev-parse", "develop").trim();
  const tip = git(h.sandbox, h.origin, "commit-tree", base + "^{tree}", "-p", base, "-m", "remote edit").trim();
  git(h.sandbox, h.origin, "update-ref", `refs/heads/${h.engine.record.settings.featureBranch}`, tip);
  return tip;
}
const originTip = () => git(h.sandbox, h.origin, "rev-parse", `refs/heads/${h.engine.record.settings.featureBranch}`).trim();

let commandCount = 0;
/** Submits one journal instruction as a caller does, against the current status token, and waits for it to settle. */
async function submit(engine: Engine, action: string, inputs: Record<string, unknown> = {}) {
  const id = `stage-waiver-${++commandCount}`;
  engine.commands.submit({ command_id: id, execution_id: engine.record.executionId, status_token: engine.controlView().token, action, inputs }, "caller", true);
  await engine.commands.settled();
  return engine.commands.all().find(r => r.command_id === id)!;
}

it("offers Mark complete once a recheck still fails at a stage's stop, keeps the stop's time, and moves on to the next stage on the waiver (AC-STAGE-04)", async () => {
  h = await createHarness({ sourceBrief: "# Count boxes\n", folder, sessions: [
    // The draft is committed, but the session leaves a file untracked: Everything committed fails.
    { actions: [{ write: { path: prd, content: PRD } }, { commit: "draft" }, { write: { path: "scratch.md", content: "Scratch.\n" } }, report(["prd-writing-standards"], "autonomous-prd-refinement"), { exit: 0 }] },
    // The next stage, launched once the first is marked complete.
    { actions: [{ result: "Not finished." }, { exit: 0 }] },
  ] });
  await h.engine.refreshAgents();
  await waitFor(() => buildSnapshot(h.engine).requirements!.plan.status === "failed", 20_000);
  expect(await h.engine.start()).toMatchObject({ ok: true });
  await h.engine.settled();
  const key = h.engine.stoppedPhaseKey()!;
  expect(key).toMatch(/^req-/);
  const stoppedAt = h.engine.record.phases[key]!.stop!.at;
  expect(h.engine.record.phases[key]!.stop).toMatchObject({ kind: "done_check", run: { origin: "stop" }, checks: [expect.objectContaining({ name: "Everything committed", passed: false })] });
  // Before a recheck the button shows, unusable, saying to check again first.
  expect(h.engine.markCompleteOffer()).toMatchObject({ offered: false });

  // Check again with the file still untracked keeps the stop and its time, with a recheck run.
  await new Promise(resolve => setTimeout(resolve, 5));
  expect(await h.engine.checkAgain()).toMatchObject({ ok: true, outcome: "still_stopped" });
  await h.engine.settled();
  const rechecked = h.engine.record.phases[key]!.stop!;
  expect(rechecked).toMatchObject({ at: stoppedAt, kind: "done_check", run: { origin: "recheck", finished: true }, checks: [expect.objectContaining({ name: "Everything committed", passed: false })] });
  expect(rechecked.checkedAt).not.toBe(stoppedAt);
  const offer = h.engine.markCompleteOffer();
  expect(offer).toMatchObject({ offered: true, checkRunId: rechecked.run!.id, nextActivity: null, failingChecks: 1 });
  expect(buildSnapshot(h.engine).needsYou?.markComplete).toMatchObject({ offered: true });
  // The sentence names the uncommitted work it leaves off the feature branch, and how the stage will show.
  const sentence = offer.offered ? offer.sentence.join(" ") : "";
  expect(sentence).toContain(`${h.engine.record.repositories[0]!.name} has work that isn’t committed and pushed`);
  expect(offer).toMatchObject({ resultingLabel: "Done · 1 check waived" });

  // Results that changed since that recheck are refused, as at a phase: nothing is waived.
  writeFileSync(join(h.engine.worktreePath, "more.md"), "More.\n");
  const changed = await submit(h.engine, "waive-and-advance", { check_run_id: offer.offered ? offer.checkRunId : "", via: "command_line" });
  expect(changed.outcome).toBe("check_results_changed");
  expect(h.engine.commands.all().find(r => r.command_id === changed.command_id)).toMatchObject({ changes: [expect.objectContaining({ check: "Everything committed", change: "newly_failing", subject: expect.stringContaining("more.md") })] });
  expect(h.engine.record.waivers ?? []).toEqual([]);
  expect(h.engine.record.phases[key]!.stop!.at).toBe(stoppedAt);

  // When Kiln's push of the waived stage is rejected, nothing is marked complete and the reason says why.
  const refusedOffer = h.engine.markCompleteOffer();
  divergeOrigin();
  const refused = await submit(h.engine, "waive-and-advance", { check_run_id: refusedOffer.offered ? refusedOffer.checkRunId : "", via: "command_line" });
  expect(refused).toMatchObject({ outcome: "mark_complete_failed", reason: expect.stringContaining("Kiln couldn't push the feature branch") });
  expect(h.engine.record.waivers ?? []).toEqual([]);
  expect(h.engine.record.phases[key]).toMatchObject({ stop: { at: stoppedAt } });
  expect(h.engine.record.phases[key]!.doneAt).toBeUndefined();
  git(h.sandbox, h.origin, "update-ref", "-d", `refs/heads/${h.engine.record.settings.featureBranch}`);

  // Mark complete on the latest recheck saves the waiver as the stage's and moves on to the next stage.
  const latest = h.engine.markCompleteOffer();
  expect(latest.offered).toBe(true);
  const marked = await submit(h.engine, "waive-and-advance", { check_run_id: latest.offered ? latest.checkRunId : "", via: "command_line", by: "ops-bot" });
  expect(marked.outcome).toBe("marked_complete");
  const waiver = h.engine.record.waivers![0]!;
  expect(waiver).toMatchObject({ activityKey: key, activityKind: "requirements", effect: "completed", source: { via: "command_line", by: "ops-bot" } });
  expect(waiver.items.map(item => item.check)).toEqual(["Everything committed", "Everything committed"]);
  // Each item records what it was checked against (AC-WAIVE-08).
  expect(waiver.items.every(item => item.against.length > 0)).toBe(true);
  expect(h.engine.record.phases[key]).toMatchObject({ waiverId: waiver.waiverId, doneAt: expect.any(String) });
  expect(h.engine.record.phases[key]!.stop).toBeUndefined();
  const row = buildSnapshot(h.engine).requirements!.rows.find(one => `req-${one.activityId}` === key)!;
  expect(row).toMatchObject({ state: "done", waivedChecks: 1, pushedSha: expect.any(String) });
  // Read from the record alone, as a later run shows this one's stages, the row still says it (Kiln Follow Your Run UI AC-PLAN-04).
  expect(recordedRequirementRows(h.engine.record, () => ({})).find(one => `req-${one.activityId}` === key)).toMatchObject({ state: "done", waivedChecks: 1 });
  // Kiln pushed the feature branch, and took the row from the stage's report.
  expect(originTip()).toBe(row.pushedSha);
  expect(h.engine.record.requirements!.standing).toMatchObject({ next: { skill: "autonomous-prd-refinement" } });
  expect(requirementsStatus({ requirements: buildSnapshot(h.engine).requirements })).toContain(`${row.title} · done · 1 check waived`);
  // The driver goes on: the next stage's session runs.
  await waitFor(() => h.claudeCalls().length >= 2, 20_000);
  await h.engine.settled();
  expect(h.engine.record.requirements!.stages).toHaveLength(2);
  // The waiver covers that stage only: the next stage stops on the same untracked files, with nothing waived.
  const next = h.engine.stoppedPhaseKey()!;
  expect(next).not.toBe(key);
  const nextStop = h.engine.record.phases[next]!.stop!;
  const committedRow = nextStop.checks.find(check => check.name === "Everything committed")!;
  expect(committedRow.passed).toBe(false);
  expect(committedRow.items!.some(item => item.waiver)).toBe(false);
  expect(checkCounts(nextStop.checks).waived).toBe(0);
  expect(h.engine.markCompleteOffer()).toMatchObject({ offered: false });
});

it("marks a stage whose conversation can't be reopened complete from the hand-back page, without pushing when the push is what it waives (AC-STAGE-04)", async () => {
  const stages = [["prd-writing-standards", "Write the PRD"], ["autonomous-prd-refinement", "Refine the PRD", "prd_refined"], ["phase-split", "Phase plan", "requirements_finished"]];
  const plan = "```kiln-plan\n" + JSON.stringify({ kilnPlan: 1, stages: stages.map(([skill, title, reaches]) => ({ skill, title, reaches: reaches ? [reaches] : [] })), reviewSkill: { skill: "stakeholder-review-package", title: "Stakeholder review" } }) + "\n```";
  h = await createHarness({ sourceBrief: "# Count boxes\n", folder, planSessions: [{ actions: [{ result: plan }, { exit: 0 }] }], sessions: [
    { actions: [{ result: "Not finished." }, { exit: 0 }] },
    // Resume reopens nothing: the conversation can't be reopened.
    { noInit: true, actions: [] },
  ] });
  await h.engine.refreshAgents();
  await waitFor(() => buildSnapshot(h.engine).requirements!.plan.status === "read", 20_000);
  expect(await h.engine.start()).toMatchObject({ ok: true });
  await h.engine.settled();
  const key = h.engine.stoppedPhaseKey()!;
  writeFileSync(join(h.engine.worktreePath, "notes.md"), "Notes.\n");
  expect(await h.engine.resume(recoveryRequest(h.engine))).toMatchObject({ ok: true });
  await h.engine.settled();
  const stoppedAt = h.engine.record.phases[key]!.stop!.at;
  expect(h.engine.record.phases[key]!.stop!.kind).toBe("not_resumable");
  // The work is committed, but origin's branch has moved on: only Kiln's push fails.
  git(h.sandbox, h.engine.worktreePath, "add", "notes.md");
  git(h.sandbox, h.engine.worktreePath, "commit", "-qm", "notes");
  const remote = divergeOrigin();
  expect(await h.engine.checkAgain(recoveryRequest(h.engine, "verify"))).toMatchObject({ ok: true, outcome: "still_stopped" });
  await h.engine.settled();
  expect(h.engine.record.phases[key]!.stop).toMatchObject({ at: stoppedAt, kind: "not_resumable", run: { origin: "recheck" } });
  const offer = h.engine.markCompleteOffer();
  expect(offer).toMatchObject({ offered: true, failingChecks: 1, items: [expect.objectContaining({ check: "Pushed" })] });
  // Nothing is uncommitted, so what it leaves behind is the push (Kiln Follow Your Run UI AC-WAIVE-02).
  expect(offer.offered && offer.sentence.join(" ")).toContain("commits aren’t pushed.");
  const marked = await submit(h.engine, "waive-and-advance", { check_run_id: offer.offered ? offer.checkRunId : "", via: "browser" });
  expect(marked.outcome).toBe("marked_complete");
  expect(h.engine.record.waivers).toEqual([expect.objectContaining({ activityKey: key, activityKind: "requirements", items: [expect.objectContaining({ check: "Pushed" })] })]);
  // The push was the item waived, so Kiln left origin's branch as it was.
  expect(originTip()).toBe(remote);
  expect(h.engine.record.phases[key]).toMatchObject({ doneAt: expect.any(String) });
  expect(h.engine.record.phases[key]!.stop).toBeUndefined();
  // A stage marked complete with no report leaves the standing unknown: the next session finds where the PRD stands.
  expect(h.engine.record.requirements!.standing).toMatchObject({ unknown: true });
  // Its row stays in the plan and says what was waived, on this page and read from the record alone (Kiln Follow Your Run UI AC-PLAN-04).
  const mine = <T extends { activityId?: string }>(all: readonly T[]) => all.filter(row => `req-${row.activityId}` === key);
  expect(mine(buildSnapshot(h.engine).requirements!.rows)).toEqual([expect.objectContaining({ state: "done", waivedChecks: 1 })]);
  // Its entry of the plan isn't listed a second time, as still to do.
  const keys = buildSnapshot(h.engine).requirements!.rows.map(row => row.key);
  expect(keys.filter(one => one === "prd-writing-standards#1")).toHaveLength(1);
  expect(new Set(keys).size).toBe(keys.length);
  expect(mine(recordedRequirementRows(h.engine.record, () => ({})))).toEqual([expect.objectContaining({ state: "done", waivedChecks: 1 })]);
});

it("goes on past a stage whose check ran under a billing hold, and says a review that waits comes next, whatever pause was asked for (Kiln Follow Your Run UI AC-WAIVE-01, AC-WAIVE-02)", async () => {
  const review = `${dir}/${folder}-stakeholder-review.html`;
  const refined = { result: "```kiln-report\n" + JSON.stringify({ kilnReport: 1, ran: [{ skill: "autonomous-prd-refinement", title: "Refine the PRD" }], finished: true, next: { kind: "requirements", skill: "technical-design-writing-standards", title: "Technical design", reaches: [] }, milestones: [{ name: "prd_refined", by: "this_session" }], prdDirectory: dir, messages: [] }) + "\n```" };
  h = await createHarness({ sourceBrief: "# Count boxes\n", folder, sessions: [
    { actions: [{ write: { path: prd, content: PRD } }, { commit: "refined" }, { write: { path: "scratch.md", content: "Scratch.\n" } }, refined, { exit: 0 }] },
    { actions: [{ result: "Not finished." }, { exit: 0 }] },
  ] });
  const { engine } = h;
  await engine.refreshAgents();
  await waitFor(() => buildSnapshot(engine).requirements!.plan.status === "failed", 20_000);
  expect(await engine.start()).toMatchObject({ ok: true });
  await engine.settled();
  const key = engine.stoppedPhaseKey()!;
  const asked = async () => { await submit(engine, "check-again"); const offer = engine.markCompleteOffer(); if (!offer.offered) throw new Error(offer.reason); return offer; };
  expect((await asked()).sentence.at(-1)).toBe("Kiln then runs another session to make the review page, which is missing.");
  writeFileSync(join(engine.worktreePath, review), "<h1>Review</h1>");
  git(h.sandbox, engine.worktreePath, "add", review); git(h.sandbox, engine.worktreePath, "commit", "-qm", "by hand");
  expect((await asked()).sentence.at(-1)).toBe("The review then waits for you.");
  engine.record.pause.requestedAt = new Date().toISOString();
  expect((await asked()).sentence.join(" ")).not.toContain("set to pause");
  // Resumed on credentials nobody approved, the stage is held, and what the person checks there is what they go on past.
  h.env.KILN_STANDIN_API_ORG = "test-api-organization"; h.env.ANTHROPIC_AUTH_TOKEN = "changed-credential-canary";
  await submit(engine, "resume");
  await engine.settled();
  expect(engine.record.billing?.hold?.phaseKey).toBe(key);
  const offer = await asked();
  expect(await submit(engine, "waive-and-advance", { check_run_id: offer.checkRunId, via: "browser" })).toMatchObject({ outcome: "marked_complete" });
  await engine.settled();
  expect(engine.record.phases[key]!.doneAt).toBeDefined();
  expect(engine.record.billing?.hold).toBeUndefined();
}, 60_000);

it("says what really follows a review or feedback session it goes on past, by the page and the report it left (Kiln Follow Your Run UI AC-WAIVE-02)", async () => {
  const review = `${dir}/${folder}-stakeholder-review.html`;
  const finished = { result: "```kiln-report\n" + JSON.stringify({ kilnReport: 1, ran: [{ skill: "phase-split", title: "Plan the phases" }], finished: true, next: { kind: "build", skill: "build", title: "Build", reaches: [] }, milestones: [{ name: "prd_refined", by: "this_session" }, { name: "requirements_finished", by: "this_session" }], prdDirectory: dir, messages: [] }) + "\n```" };
  const ends = { actions: [{ result: "Not finished." }, { exit: 0 }] };
  h = await createHarness({ sourceBrief: "# Count boxes\n", folder, sessions: [
    { actions: [{ write: { path: prd, content: PRD } }, { write: { path: `${dir}/phase-1-count.md`, content: "# Phase 1: Count\n\n## Acceptance criteria covered\nAC-RET-01\n\n## Phase dependencies\nNone\n" } }, { commit: "requirements" }, { bash: 'mv "$CLAUDE_CONFIG_DIR/skills/using-the-enso-method" "$CLAUDE_CONFIG_DIR/entry-skill-away"' }, finished, { exit: 0 }] },
    ends, ends, ends,
  ] });
  const { engine } = h;
  await engine.refreshAgents();
  await waitFor(() => buildSnapshot(engine).requirements!.plan.status === "failed", 20_000);
  expect(await engine.start()).toMatchObject({ ok: true });
  await engine.settled();
  const state = engine.record.requirements!;
  expect(state.stages.map(stage => stage.task)).toEqual(["stage", "review"]);
  const worktree = engine.worktreePath;
  const commit = (path: string, content: string) => { writeFileSync(join(worktree, path), content); git(h.sandbox, worktree, "add", path); git(h.sandbox, worktree, "commit", "-qm", "by hand"); };
  const next = async () => { await submit(engine, "check-again"); const offer = engine.markCompleteOffer(); if (!offer.offered) throw new Error(offer.reason); return offer.sentence.at(-1); };

  // The review's session couldn't start, so the page it was for is still missing.
  expect(engine.record.phases[`req-${state.stages[1]!.activityId}`]!.sessionIds).toEqual([]);
  expect(await next()).toBe("Kiln then runs another session to make the review page, which is missing.");
  renameSync(join(h.env.CLAUDE_CONFIG_DIR!, "entry-skill-away"), join(h.env.CLAUDE_CONFIG_DIR!, "skills", "using-the-enso-method"));
  await submit(engine, "check-again");
  await engine.settled();
  expect(engine.record.phases[`req-${state.stages[1]!.activityId}`]!.sessionIds).toHaveLength(1);
  expect(await next()).toBe("Kiln then runs another session to make the review page, which is missing.");
  // The page is there now, and only a file left behind keeps the review stopped.
  commit(review, "<h1>Review</h1>");
  writeFileSync(join(worktree, "scratch.md"), "Scratch.\n");
  expect(await next()).toBe("The final review then waits for you.");
  // The file it left is work the session itself can still finish.
  const left = engine.markCompleteOffer();
  expect(left.offered && left.sentence).toContainEqual(expect.stringMatching(/^To finish it instead, resume /));
  state.afterFinalFeedback = "build";
  expect(await next()).toBe("Kiln then starts the build.");
  delete state.afterFinalFeedback;
  // A review Kiln doesn't stop at: the early one, with the wait off.
  const standing = state.standing as Extract<NonNullable<typeof state.standing>, { milestones: unknown }>;
  const milestones = standing.milestones;
  standing.milestones = milestones.filter(one => one.name === "prd_refined");
  expect(await next()).toBe("The review then waits for you.");
  engine.record.settings.waitAtEarlyReview = false;
  expect(await next()).toBe("Kiln then goes on with the requirements.");
  standing.milestones = milestones; delete engine.record.settings.waitAtEarlyReview;
  commit(prd, `${PRD}\nEdited by hand.\n`);
  expect(await next()).toBe("Kiln then runs another session to refresh the review page, which is out of date.");

  // Feedback whose session leaves no report: another session finds where the work stands.
  commit(review, "<h1>Review, again</h1>");
  await next();
  const offer = engine.markCompleteOffer();
  await submit(engine, "waive-and-advance", { check_run_id: offer.offered ? offer.checkRunId : "", via: "browser" });
  await engine.settled();
  expect(engine.reviewStop).toBe("final");
  expect(await engine.addFeedback("Count crates.")).toMatchObject({ ok: true });
  await engine.settled();
  expect(state.stages.at(-1)).toMatchObject({ task: "feedback" });
  expect(await next()).toBe("Kiln then runs another requirements session, because this one left no report it can use.");
  const feedback = engine.markCompleteOffer();
  await submit(engine, "waive-and-advance", { check_run_id: feedback.offered ? feedback.checkRunId : "", via: "browser" });
  await engine.settled();
  expect(state.stages.at(-1)).toMatchObject({ task: "stage" });
}, 60_000);
