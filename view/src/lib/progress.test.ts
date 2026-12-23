// What the progress screens say, from the snapshot (PRD AC-WATCH-01, AC-WATCH-02, AC-PR-05,
// AC-STOP-02, AC-STOP-03; assumptions UI-007).
process.env.TZ = "America/New_York";

import { describe, expect, it } from "vitest";
import type { Snapshot } from "../../../src/engine/snapshot.js";
import { completeRepositoriesSnapshot, completeSnapshot, needsYouCrashedSnapshot, needsYouMessageSnapshot, pausedSnapshot, RUNNING_NOW, runningSnapshot } from "../../../src/test-support/sample-snapshots.js";
import { commitsAcross, detailRows, endingFact, folderShown, headerTotals, modelAndEffort, needsYouCopy, pausedAfter, phaseOfTotal, repositoriesLine, repositoryCommitsLine } from "./progress.js";

const now = new Date(RUNNING_NOW);
type NeedsYou = NonNullable<Snapshot["needsYou"]>;
const without = (stop: NeedsYou, ...keys: (keyof NeedsYou)[]): NeedsYou => {
  const copy = { ...stop };
  for (const key of keys) delete copy[key];
  return copy;
};

describe("the bar's times (time totals AC-TOTAL-01 to 03; Kiln Follow Your Run UI AC-JOURNEY-01)", () => {
  const asOf = new Date(RUNNING_NOW).toISOString();
  const later = new Date(RUNNING_NOW + 5 * 60_000);

  it.each([["a session works", runningSnapshot, "running", "1h 45m", "30m"], ["the run is paused", pausedSnapshot, "waiting", "1h 40m", "35m"], ["it needs you", needsYouMessageSnapshot, "waiting", "1h 40m", "35m"]] as const)("advances one counter while %s, and says when the PRD started", (_, make, advancing, running, waiting) => {
    const snapshot = make();
    snapshot.feature.timing = { runningMs: 100 * 60_000, waitingMs: 30 * 60_000, asOf, advancing };
    expect(headerTotals(snapshot.feature, later)).toEqual({ running, waiting, since: "since 9:17 AM" });
  });

  it("dates a start on an earlier day", () => {
    const snapshot = runningSnapshot();
    snapshot.feature.startedAt = "2026-10-14T13:02:00Z";
    snapshot.feature.timing = { runningMs: 0, waitingMs: 0, asOf, advancing: "waiting" };
    expect(headerTotals(snapshot.feature, now)?.since).toBe("since Wed 9:02 AM");
  });

  it("gives a finished run's fixed totals with when it started", () => {
    const snapshot = completeSnapshot();
    snapshot.feature.timing = { runningMs: 280 * 60_000, waitingMs: 58 * 60_000, asOf: snapshot.feature.completedAt! };
    expect(headerTotals(snapshot.feature, later)).toEqual({ running: "4h 40m", waiting: "58m", since: "started 9:17 AM" });
  });

  it("counts from the first execution's start when the totals include earlier executions (AC-TOTAL-02)", () => {
    const snapshot = runningSnapshot();
    snapshot.feature.timingSince = "2026-10-14T13:02:00Z";
    snapshot.feature.timing = { runningMs: 0, waitingMs: 0, asOf, advancing: "waiting" };
    expect(headerTotals(snapshot.feature, now)?.since).toBe("since Wed 9:02 AM");
    const complete = completeSnapshot();
    complete.feature.timingSince = "2026-10-17T11:00:00Z";
    expect(headerTotals(complete.feature, later)?.since).toBe("started 7:00 AM");
  });

  it("has none before anything has run", () => {
    expect(headerTotals(runningSnapshot().feature, now)).toBeUndefined();
  });
});

it("names the pull request rather than a number (AC-PR-05)", () => {
  expect(phaseOfTotal(runningSnapshot(), "2b")).toBe("phase 2b of 5");
  expect(phaseOfTotal(runningSnapshot(), "pr")).toBe("the pull request");
});

describe("a row's Details", () => {
  it("lists Details as the mockups do: when it ran, model and effort, worktree, branch, commits and session", () => {
    expect(detailRows(runningSnapshot().phases[2]!.details!, now).map((row) => `${row.term} ${row.value}`)).toEqual([
      "Ran 10:09 to 10:57 AM",
      "Model Opus 5.5 · medium effort",
      "Worktree ~/devel/acme-shop-kiln/customer-returns",
      "Branch feature/customer-returns",
      "Commits 4 · latest 5d81b37",
      "Session 9b0e3d72-1c5a-4f6e-b8d2-3a7c6e0f9d15",
    ]);
  });

  it("says a phase that stopped before committing has no commits yet (AC-WATCH-01)", () => {
    const details = { ...runningSnapshot().phases[2]!.details!, commitCount: 0 };
    delete details.latestCommit;
    expect(detailRows(details, now).find((row) => row.term === "Commits")?.value).toBe("None yet for this phase");
    expect(detailRows({ ...details, agentId: "cursor", providerSessionId: "chat-1" }, now)).toContainEqual({ term: "Cursor conversation", value: "chat-1", mono: true });
  });
});

describe("the model and effort", () => {
  it("shows a model that takes no effort on its own (UI-011 item 2)", () => {
    expect(modelAndEffort("Opus 5.5", "xhigh")).toBe("Opus 5.5 · extra high effort");
    expect(modelAndEffort("Haiku 4.5", undefined)).toBe("Haiku 4.5");
  });
});

describe("Paused", () => {
  it("names the phase it paused after: the Done phase that finished last", () => {
    expect(pausedAfter(pausedSnapshot())?.id).toBe("2a");
  });
});

describe("the Needs you screen's copy", () => {
  const settings = runningSnapshot().settings;
  const base = needsYouMessageSnapshot().needsYou!;
  const copyOf = (change: Partial<NeedsYou>) => needsYouCopy({ ...base, ...change }, settings, now);

  it("reads as drawn for a session that ended with a message, or crashed with none (AC-STOP-02)", () => {
    expect(needsYouCopy(base, settings, now)).toMatchObject({ headline: "Phase 2b ended before it was done.", line: "Kiln doesn’t try to interpret why. This is how the session ended.", firstStep: "resume", freshLink: true, sideHeading: "Why Kiln stopped" });
    expect(needsYouCopy({ ...base, phaseId: "pr" }, settings, now, true).finishText).toBe("Each changed repository needs a ready pull request from feature/customer-returns into its intended base, or proof that its current feature commit is already merged into that base.");
    expect(needsYouCopy(needsYouCrashedSnapshot().needsYou!, settings, now).line).toBe("The session exited with an error and no final message. These are the last lines it wrote.");
    expect(endingFact(base)).toBe("exit 0");
  });

  it("says how a session with no final message ended: exit 0, or a signal from something else", () => {
    const noMessage = without(base, "finalMessage");
    expect(needsYouCopy({ ...noMessage, exitCode: 0 }, settings, now).line).toBe("The session exited with no final message. These are the last lines it wrote.");
    expect(needsYouCopy({ ...noMessage, exitCode: 0, stoppedByHook: true }, settings, now).line).toBe("A hook stopped the session before it gave a final message. These are the last lines it wrote, ending with the hook’s reason.");
    const signalled = without(noMessage, "exitCode");
    expect(needsYouCopy({ ...signalled, signal: "SIGKILL" }, settings, now).line).toBe("The session was ended by SIGKILL with no final message. These are the last lines it wrote.");
    expect(endingFact({ ...signalled, signal: "SIGKILL" })).toBe("SIGKILL");
  });

  it("says no session ran when a check stops a phase no Kiln session worked on", () => {
    const noSession = without(without(without(base, "finalMessage"), "exitCode"), "sessionId");
    expect(needsYouCopy({ ...noSession, kind: "done_check" }, settings, now)).toMatchObject({ headline: "Phase 2b hasn’t passed its checks.", line: "No Kiln session ran this phase. Kiln checked it and found what’s under Why Kiln stopped.", showFacts: false, firstStep: "fresh", freshLink: false });
    for (const phaseId of ["pr", "audit-a1"]) expect(needsYouCopy({ ...noSession, phaseId, kind: "done_check" }, settings, now).line).not.toContain("No Kiln session ran this phase");
  });

  it("says a phase stopped only on Kiln's record is done, naming the session that finished it", () => {
    const noSession = without(without(without(base, "finalMessage"), "exitCode"), "sessionId");
    expect(needsYouCopy({ ...noSession, phaseId: "2a", kind: "done_check", bookkeeping: { finishedBy: "2" } }, settings, now)).toMatchObject({ headline: "Phase 2a is done. Only Kiln’s record of it is out of date.", line: expect.stringMatching(/^Phase 2’s session built and closed it, and Kiln accepted it then\./), showFacts: false, firstStep: "none", freshLink: false });
    // A phase whose own session finished it, with that session's ending on record.
    expect(needsYouCopy({ ...base, kind: "done_check", bookkeeping: { finishedBy: "2b" } }, settings, now).line).toMatch(/^Its own session built and closed it/);
  });

  it("uses UI-007 item 1's lines for the pull request", () => {
    expect(copyOf({ phaseId: "pr", kind: "pull_request_check", rowsAreCompletionChecks: true })).toMatchObject({
      headline: "The pull-request session ended before it was done.",
      finishTitle: "Open the pull request with Claude, the way you normally would",
      finishText: "Kiln accepts a ready pull request from feature/customer-returns into develop, or proof that its current feature commit is already merged into that base.",
      checkAgainText: "Kiln checks GitHub and the worktrees. When every changed repository has a ready pull request or verified prior integration, the feature is complete.",
      sideHeading: "Completion checks",
      footnote: "This is the check Kiln runs after the pull-request session.",
    });
  });

  it("labels the rows saved at a stop Why Kiln stopped, and keeps wording that calls them the completion checks until they are (AC-STOPCHECK-01, 03)", () => {
    const atStop = copyOf({});
    expect(atStop).toMatchObject({ sideHeading: "Why Kiln stopped", footnote: "" });
    expect(atStop.finishText).toBe("Finish it however you like. It doesn’t matter how the phase gets closed, committed and pushed.");
    const checked = copyOf({ rowsAreCompletionChecks: true });
    expect(checked).toMatchObject({ sideHeading: "Completion checks", footnote: "This is the same check Kiln runs after every phase. Later phases wait until it passes." });
    expect(checked.finishText).toContain("Kiln only looks at the three checks this page lists");
    expect(copyOf({ phaseId: "pr", kind: "pull_request_check" }).footnote).toBe("");
    // Footnotes about Check again itself, not the rows, stay at the stop.
    expect(copyOf({ phaseId: "audit-proof", resumeOffered: true }).footnote).toBe("Check again checks completion. To continue unfinished audit work, press Resume; your reply is optional.");
    expect(copyOf({ kind: "selection" }).footnote).toBe("Check again refreshes the selected agent before starting a new session.");
  });

  it("distinguishes checking audit completion from resuming unfinished work without a reply", () => {
    expect(copyOf({ phaseId: "audit-proof", resumeOffered: true }).footnote).toBe("Check again checks completion. To continue unfinished audit work, press Resume; your reply is optional.");
    expect(copyOf({ phaseId: "audit-proof", resumeOffered: false }).footnote).toBe("A successful process exit does not establish an audit result.");
  });

  it("uses UI-007 item 2's lines for a session that can't be resumed: no facts row, the fresh session as step 1, no link", () => {
    expect(copyOf({ kind: "not_resumable", stoppedAt: "2026-10-17T15:30:00Z" })).toMatchObject({
      headline: "Phase 2b ended before it was done.",
      line: "Kiln was interrupted at 11:30 AM while this session was working, and couldn’t resume it. These are the last lines it wrote.",
      showFacts: false,
      firstStep: "fresh",
      freshLink: false,
    });
    expect(copyOf({ kind: "not_resumable", stoppedAt: "2026-10-17T15:30:00Z", stoppedAtIsLastOutput: true }).line).toBe(
      "Kiln was interrupted while this session was working, and couldn’t resume it. Its last output was at 11:30 AM. These are the last lines it wrote.",
    );
  });

  it("uses UI-007 item 3's lines for a broken plan: no session, steps to fix the plan and check again", () => {
    expect(copyOf({ kind: "plan", phaseId: "3" })).toMatchObject({
      headline: "Phase 3 hasn’t started.",
      line: "Kiln read the phase plan and found the problem under Why Kiln stopped.",
      showFacts: false,
      firstStep: "none",
      finishTitle: "Fix the phase plan",
      checkAgainText: "Kiln reads the plan again. If it reads, Kiln starts phase 3, or pauses first if you pressed Pause.",
    });
    expect(copyOf({ kind: "plan", phaseId: "pr" }).headline).toBe("The pull request hasn’t started.");
  });

  it("uses UI-007 item 4's lines when claude couldn't be started or restarted", () => {
    const neverRan = without(base, "resumeCommand", "finalMessage");
    const spawnError = { code: "ENOENT", message: "spawn claude ENOENT" };
    expect(needsYouCopy({ ...neverRan, spawnError }, settings, now)).toMatchObject({ line: "Kiln couldn’t start this session. This is the error it got.", firstStep: "fresh", freshLink: false });
    expect(copyOf({ spawnError })).toMatchObject({ line: "Kiln couldn’t restart this session. These are the last lines it wrote, ending with the error it got.", firstStep: "resume", freshLink: true });
    expect(endingFact({ ...base, spawnError })).toBe("ENOENT");
  });
});

describe("across repositories (multi-repo AC-PRS-03, AC-ADD-03, AC-SPACE-05)", () => {
  it("lists Details as Complete draws them: no single worktree or branch, the commits by repository", () => {
    const rows = detailRows(completeRepositoriesSnapshot().phases[0]!.details!, now);
    expect(rows.map((row) => `${row.term} ${row.value}`)).toEqual(["Ran 9:17 to 10:09 AM", "Model Opus 5.5 · high effort", "Commits 3 in 2 repositories", "Session 4f2a9c1e-7b3d-4c8a-a5e6-1d9f0b2c7e34"]);
    expect(rows[2]!.repositories!.map((repository) => repository.name)).toEqual(["product", "returns-api"]);
    expect(repositoryCommitsLine(1, "3e8b2f1d4a07")).toBe("1 commit · latest 3e8b2f1");
    expect(commitsAcross(0, 0)).toBe("None yet for this phase");
  });

  it("counts the repositories under the workspace folder, with the ones sessions added", () => {
    const rows = completeRepositoriesSnapshot().repositories;
    expect(repositoriesLine(rows)).toBe("4 repositories, one added in phase 2b");
    expect(repositoriesLine(rows.slice(0, 3))).toBe("3 repositories");
    expect(repositoriesLine([...rows, { ...rows[3]!, name: "search", addedInPhase: "3" }])).toBe("5 repositories, two added in phases 2b and 3");
    expect(repositoriesLine([...rows, { ...rows[3]!, name: "search" }])).toBe("5 repositories, two added in phase 2b");
    expect(folderShown("~/devel/acme/.worktrees/customer-returns")).toEqual(["~/devel/acme/.worktrees/", "customer-returns/"]);
  });
});

it("tells a stop of a run with early merges to finish with artifact evidence", () => {
  const stop = needsYouMessageSnapshot().needsYou!;
  expect(needsYouCopy(stop, completeSnapshot().settings, now, false, true).finishText).toContain("artifact verification evidence");
});
