// The question asked before going on without a fix (Kiln Follow Your Run UI AC-WAIVE-02; technical
// design, "What the question says"), worded from the engine's facts for each kind of work. That the
// facts are true of the work is proved in the engine's own tests.

import { describe, expect, it } from "vitest";
import { goingOnWords, type GoingOn } from "./going-on.js";

const checks = [{ name: "Phase doc closed", found: ["Not yet"] }, { name: "Everything committed", found: ["12 new files in src/store-credit/, not committed"] }];
const words = (facts: Partial<GoingOn>) => goingOnWords({ kind: "phase", name: "phase 3", checks, resume: false, ...facts });
const work = (more: Partial<NonNullable<GoingOn["phase"]>> = {}): NonNullable<GoingOn["phase"]> => ({ waiting: [], commits: 0, notPushed: false, uncommittedFiles: 0, notClosed: false, built: "something", place: "prd_folder", ...more });

describe("marking a phase done anyway", () => {
  it("names the checks passed over, the phases that start without it, and what the pull request will lack", () => {
    expect(words({ phase: work({ waiting: ["5", "7"], place: "own_folder", commits: 4, uncommittedFiles: 12, notClosed: true }), resume: true })).toEqual({
      title: "Mark phase 3 done with 2 checks waived?",
      lines: ["Kiln passes over two checks: Phase document closed and Everything committed.",
        "Phases 5 and 7 start without phase 3’s work.",
        "That work stays in phase 3’s own folder and will be missing from the final pull request (4 commits, 12 uncommitted files, its document not closed).",
        "To finish it instead, resume phase 3."],
      confirm: "Yes, mark it done",
    });
  });

  it.each<[string, Partial<NonNullable<GoingOn["phase"]>>, string[]]>([
    ["one waiting phase", { waiting: ["5"] }, ["Phase 5 starts from phase 3’s work as it is now.", "That work stays on the feature branch, in the PRD’s folder."]],
    ["work on the feature branch", { notPushed: true, uncommittedFiles: 1, notClosed: true }, ["Phase 3’s work stays on the feature branch, in the PRD’s folder.", "The final pull request will be missing commits that aren’t pushed and 1 uncommitted file.", "Its document stays without a Closed line."]],
    ["work already merged back", { place: "merged_back", waiting: ["5", "7"] }, ["Phases 5 and 7 start from phase 3’s work as it is now.", "That work is merged back into the feature branch."]],
    ["part of it merged back", { place: "own_folder", partMerged: true, commits: 1 }, ["Part of phase 3’s work is merged back into the feature branch.", "The rest stays in phase 3’s own folder and will be missing from the final pull request (1 commit)."]],
    ["part of it merged back and a phase waiting", { place: "own_folder", partMerged: true, uncommittedFiles: 2, waiting: ["5"] }, ["Phase 5 starts with only the part of phase 3’s work that is merged back.", "The rest stays in phase 3’s own folder and will be missing from the final pull request (2 uncommitted files)."]],
    ["nothing built", { built: "nothing", waiting: ["5"] }, ["Phase 5 starts without phase 3’s work.", "Phase 3 has built nothing: no commits and no uncommitted changes."]],
    ["work Kiln couldn't read", { built: "unknown", place: "own_folder" }, ["Phase 3’s work stays in phase 3’s own folder and will be missing from the final pull request.", "Kiln couldn’t read what phase 3 has built."]],
    ["phases that can't start yet", { waiting: ["5", "7"], later: true }, ["Phases 5 and 7 will start from phase 3’s work as it is now.", "That work stays on the feature branch, in the PRD’s folder."]],
    ["a folder and branch that are gone", { place: "gone", built: "unknown", waiting: ["5"], notClosed: true }, ["Phase 5 starts with only what phase 3 has merged back.", "Phase 3’s own folder and its branch are gone, so the final pull request has only what was merged back from them.", "Its document stays without a Closed line."]],
    ["a phase that is done", { done: true, waiting: ["5"] }, ["Phase 3 stays done."]],
    ["a done phase whose document is open again", { done: true, again: true }, ["Phase 3’s document is open again, so Kiln builds it again."]],
  ])("says where the work stands with %s", (_, phase, lines) => expect(words({ phase: work(phase) }).lines.slice(1)).toEqual(lines));
});

describe("a check that couldn't finish", () => {
  it("says so and why, with what an earlier check found missing", () => {
    expect(words({ unfinished: "origin didn’t answer", phase: work() })).toMatchObject({ title: "Mark phase 3 done without Kiln’s check?", lines: ["Kiln couldn’t finish checking: origin didn’t answer.", "It passes over that check, and what the one before it found missing: Phase document closed and Everything committed.", expect.any(String)] });
    expect(words({ unfinished: "It timed out.", checks: [], phase: work() }).lines.slice(0, 2)).toEqual(["Kiln couldn’t finish checking: It timed out.", "It goes on without that check."]);
  });
  it("says the run completes without a confirmed pull request", () => {
    expect(words({ kind: "pull_request", name: "the pull request", checks: [], unfinished: "GitHub didn’t answer", next: "The run is complete." }).lines.at(-1)).toBe("Kiln couldn’t confirm the pull request, and the run completes without one confirmed.");
  });
});

describe("each other kind of work", () => {
  const one = [{ name: "Report present", found: ["None"] }];
  it("says how an audit counts and which repositories' work the pull request will lack", () => {
    const audit = { kind: "audit", name: "the delivery audit", checks: one, next: "The test audit starts next." } as const;
    expect(words({ ...audit, audit: "report" }).lines).toEqual(["Kiln passes over one check: Report present.", "Kiln counts the audit as its report says.", "The test audit starts next."]);
    expect(words({ ...audit, audit: "no_report", repositories: ["web", "api"] }).lines.slice(1, 3)).toEqual(["Kiln can’t read a report from this audit, so it can’t tell what the audit found, and counts it as passed.", "web and api have work that isn’t committed and pushed. It will be missing from the final pull request."]);
  });

  it("gives a stage, a pull request and a preflight what comes next", () => {
    expect(words({ kind: "stage", name: "requirements stage 4", checks: one, next: "Stage 5 starts next." })).toMatchObject({ title: "Mark requirements stage 4 done with 1 check waived?", lines: [expect.any(String), "Stage 5 starts next."] });
    const unpushed = { kind: "stage", name: "requirements stage 4", checks: one, notPushed: true } as const;
    expect(words({ ...unpushed, resume: true }).lines.slice(1)).toEqual([expect.stringContaining("aren’t pushed"), "To finish it instead, resume requirements stage 4."]);
    expect(words({ ...unpushed, resume: false }).lines.slice(1)).toEqual([expect.stringContaining("aren’t pushed")]);
    expect(words({ kind: "pull_request", name: "the pull request", checks: one, next: "The run is complete." }).lines.at(-1)).toBe("The run is complete.");
    expect(words({ kind: "pull_request", name: "the final pull request", checks: one, repositories: ["web"], resume: true }).lines).toContain("To finish it instead, resume the final pull request.");
    expect(words({ kind: "preflight", name: "the preflight", checks: [{ name: "Preflight", found: ["Sign in to npm", "Free 4 GB"] }], next: "Phase 1 starts." })).toEqual({ title: "Mark the preflight done with 2 items still open?", lines: ["Phase 1 starts."], confirm: "Yes, mark it done" });
  });

  it("names the document Kiln builds each phase from, and the ones it leaves out, for a phase plan", () => {
    const plan = [{ id: "4", from: "phase-4-labels.md", leftOut: ["phase-4-shipping.md"] }, { id: "6", leftOut: [] }, { id: "7", leftOut: ["phase-7.md"] }];
    expect(words({ kind: "plan", name: "the phase plan", plan, next: "Phase 4 starts next." })).toEqual({ title: "Carry on without fixing it?", confirm: "Yes, carry on", lines: [
      "Kiln builds phase 4 from phase-4-labels.md and leaves phase-4-shipping.md out.", "Kiln leaves phase 6 out: it has no document.", "Kiln leaves phase-7.md out.",
      "The delivery audit can still find what that leaves missing.", "Phase 4 starts next."] });
    // Nothing is left out, so nothing can be missing for it.
    expect(words({ kind: "plan", name: "the phase plan", plan: [{ id: "4", from: "phase-4.md", leftOut: [] }] }).lines).toEqual(["Kiln builds phase 4 from phase-4.md as it is."]);
  });

  it("names both problems of a plan, says a phase that is done isn't built again, and says the same under a phase's or an audit's own check", () => {
    const plan = [{ id: "2", from: "phase-2.md", leftOut: ["phase-2-old.md"], built: true as const }, { id: "4", from: "phase-4.md", leftOut: [] }];
    const said = ["Kiln leaves phase-2-old.md out. Phase 2 is already done, so Kiln doesn’t build it again.", "Kiln builds phase 4 from phase-4.md as it is."];
    expect(words({ kind: "plan", name: "the phase plan", plan }).lines).toEqual([...said, "The delivery audit can still find what that leaves missing."]);
    expect(words({ plan, phase: work() }).lines).toEqual([expect.any(String), "Phase 3’s work stays on the feature branch, in the PRD’s folder.", ...said, "The delivery audit can still find what that leaves missing."]);
    // The audits are what would find it, so nothing after one can.
    expect(words({ kind: "audit", name: "the test audit", audit: "report", plan, next: "Kiln then opens the final pull request." }).lines.slice(2)).toEqual([...said, "Kiln then opens the final pull request."]);
  });

  it("names the phases a repository Kiln can't add leaves out, and the check itself when no document is", () => {
    const plan = (rows: NonNullable<GoingOn["plan"]>) => words({ kind: "plan", name: "the phase plan", checks: one, plan: rows }).lines;
    expect(plan([{ id: "4", leftOut: [], repository: true }])).toEqual(["Kiln leaves phase 4 out and counts it as closed, because it can’t add a repository the phase needs.", "The delivery audit can still find what that leaves missing."]);
    expect(plan([{ id: "4", leftOut: [], repository: true }, { id: "5", leftOut: [], repository: true }, { id: "6", leftOut: [] }])).toEqual(["Kiln leaves phases 4 and 5 out and counts them as closed, because it can’t add a repository they need.", "Kiln leaves phase 6 out: it has no document.", "The delivery audit can still find what that leaves missing."]);
    expect(plan([])).toEqual(["Kiln passes over one check: Report present."]);
  });

  it("says an audit that couldn't be made ready counts as passed without running, and that held items stay open", () => {
    expect(words({ kind: "readiness", name: "the delivery audit", checks: one, audit: "no_report" })).toMatchObject({ title: "Carry on without fixing it?", lines: [expect.any(String), "Kiln counts the delivery audit as passed without running it, and can’t tell what it would have found."] });
    expect(words({ kind: "readiness", name: "the test audit", checks: one, audit: "no_report", mayStopAgain: true, next: "Kiln then opens the final pull request." }).lines.slice(2)).toEqual(["If Kiln can’t read the work it covers, the run stops here again.", "Kiln then opens the final pull request."]);
    expect(words({ kind: "hold", name: "the pull request", checks: [{ name: "Items", found: ["a", "b"] }] })).toEqual({ title: "Continue with 2 items still open?", confirm: "Yes, continue", lines: ["Kiln records each item as waived, never as settled. The items stay open and are listed under For you, each marked Waived."] });
  });
});
