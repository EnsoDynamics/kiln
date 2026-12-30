// What the progress screens say, from the snapshot (PRD AC-WATCH-01, AC-WATCH-02, AC-PR-05,
// AC-STOP-02, AC-STOP-03; assumptions UI-007).
process.env.TZ = "America/New_York";

import { describe, expect, it } from "vitest";
import type { Snapshot } from "../../../src/engine/snapshot.js";
import { completeRepositoriesSnapshot, completeSnapshot, needsYouMessageSnapshot, pausedSnapshot, RUNNING_NOW, runningSnapshot } from "../../../src/test-support/sample-snapshots.js";
import { commitsAcross, detailRows, endingFact, folderShown, headerTotals, modelAndEffort, pausedAfter, phaseOfTotal, repositoriesLine, repositoryCommitsLine } from "./progress.js";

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
    expect(detailRows({ ...details, agentId: "cursor", providerSessionId: "chat-1" }, now)).toContainEqual({ term: "Grok Build conversation", value: "chat-1", mono: true });
  });
});

describe("the model and effort", () => {
  it("shows a model that takes no effort on its own (UI-011 item 2)", () => {
    expect(modelAndEffort("Opus 5.5", "xhigh")).toBe("Opus 5.5 · extra high effort");
    expect(modelAndEffort("Haiku 4.5", undefined)).toBe("Haiku 4.5");
  });
});

describe("Paused", () => {
  it("names what finished once the pause was chosen, or the one phase it was chosen for (Kiln Follow Your Run UI AC-PAUSE-03)", () => {
    const at = (requestedAt: string | undefined, change: object = {}) => { const snapshot = pausedSnapshot(); snapshot.pause = { ...snapshot.pause, ...change }; if (requestedAt) snapshot.pause.requestedAt = requestedAt; else delete snapshot.pause.requestedAt; return pausedAfter(snapshot); };
    expect(pausedAfter(pausedSnapshot())).toEqual({ name: "phase 2a", doneAt: "2026-10-17T14:57:00Z" });
    // Nothing has finished since it was chosen: an earlier phase isn't what the person paused after.
    expect(at("2026-10-17T14:58:00Z")).toBeUndefined();
    const several = pausedSnapshot();
    several.pause.requestedAt = "2026-10-17T14:20:00Z";
    several.phases = several.phases.map(phase => phase.id === "2b" ? { ...phase, state: "done", doneAt: "2026-10-17T15:10:00Z" } : phase);
    expect(pausedAfter(several)).toEqual({ name: "phases 2a and 2b", doneAt: "2026-10-17T15:10:00Z", several: true });
    several.pause.requestedFor = "2b";
    expect(pausedAfter(several)).toEqual({ name: "phase 2b", doneAt: "2026-10-17T15:10:00Z" });
    // A preflight that ran before the pause took hold is never named.
    const preflight = { id: "preflight-1", kind: "preflight" as const, title: "Preflight", file: "", state: "done" as const, doneAt: "2026-10-17T15:00:00Z", finishedByPerson: false };
    const before = pausedSnapshot();
    before.pause.requestedAt = "2026-10-17T14:58:00Z"; before.activities = [preflight, ...before.phases];
    expect(pausedAfter(before)).toBeUndefined();
  });
});

it("says how a stopped session ended, on its own page (AC-STOP-02)", () => {
  const base = needsYouMessageSnapshot().needsYou!;
  const signalled = without(base, "exitCode");
  expect([base, { ...signalled, signal: "SIGKILL" }, { ...base, spawnError: { code: "ENOENT", message: "spawn claude ENOENT" } }].map(endingFact)).toEqual(["exit 0", "SIGKILL", "ENOENT"]);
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
