// The merge's own part of its card, stage by stage (Kiln Follow Your Run UI AC-MERGE-01 to AC-MERGE-03):
// what it says a press would do, why it isn't offered, what GitHub last said, and what is left once merged.
import { describe, expect, it } from "vitest";
import { githubSaid, mergedReading, mergedSnapshot, mergeSnapshot, mergingSnapshot, openReading, severalSnapshot, sixChecks, SUMMARY, without } from "../test-support/merge-samples.js";
import { completeWaivedSnapshot } from "../test-support/sample-snapshots.js";
import { githubRead, githubRows, mergeCard } from "./merge-card.js";
import type { Snapshot } from "./snapshot.js";

const READ = "2026-10-17T19:58:00Z", LATER = "2026-10-17T20:01:00Z";
const said = (rows: ReturnType<typeof githubRows>) => rows.map(row => `${row.done ? "✓" : "·"} ${row.title}${row.line ? `: ${row.line}` : ""}`);
const rowsOf = (more: Parameters<typeof githubSaid>[0]) => said(githubRows({ base: "develop" }, openReading({ github: githubSaid(more) })));

describe("the card while the pull request waits", () => {
  it("offers the merge and says in a sentence what it would do", () => {
    const card = mergeCard(mergeSnapshot(), "Claude");
    expect(card).toMatchObject({ eyebrow: "final pull request", title: "#218 is ready to merge", waitingSince: "2026-10-17T18:55:00Z",
      merge: { stage: "waiting", press: { label: "Merge with Claude", available: true }, checkNow: true, sentence: "Every phase is done. Claude brings develop in, runs the tests, waits for the checks on GitHub and merges, which may start a deployment." } });
    const audited = { ...mergeSnapshot(), activities: [{ kind: "delivery_audit", state: "done" }] } as unknown as Snapshot;
    expect(mergeCard(audited, "Codex").merge).toMatchObject({ press: { label: "Merge with Codex" }, sentence: expect.stringMatching(/^Every phase and audit is done\. Codex brings/) });
  });

  it("keeps the press with its reason when Kiln can't start it now", () => {
    expect(mergeCard(mergeSnapshot({ offer: { kind: "offered", available: false, reason: "Kiln is closing." } }), "Claude").merge.press).toEqual({ label: "Merge with Claude", available: false, reason: "Kiln is closing." });
  });

  it("says a closed one was closed, with how to go on and no press, and offers it again once it is reopened", () => {
    const closed = mergeCard(mergeSnapshot({ pullRequests: [openReading({ state: "closed" })] }), "Claude");
    expect(closed.title).toBe("#218 was closed without merging");
    expect(closed.merge).toMatchObject({ stage: "waiting", checkNow: true, sentence: expect.stringContaining("Reopen it on GitHub and the merge comes back."), pulls: [{ heading: "#218", rows: [{ key: "closed", done: false }] }] });
    expect(closed.merge.press).toBeUndefined();
    expect(mergeCard(mergeSnapshot(), "Claude").merge.press?.available).toBe(true);
  });

  it("says why Kiln didn't merge by itself, held for a critical finding or refused", () => {
    expect(mergeCard(mergeSnapshot({ autoMerge: { at: READ, outcome: "held" } }), "Claude").merge.held).toBe("Merge automatically is on, but the last audit reported a critical finding, so Kiln waits for you. Read it below, then merge when you’re satisfied.");
    expect(mergeCard(mergeSnapshot({ autoMerge: { at: READ, outcome: "refused", reason: "GitHub couldn’t be read." } }), "Claude").merge.held).toBe("Merge automatically is on, but Kiln couldn’t start the merge session: GitHub couldn’t be read.");
    expect(mergeCard(mergeSnapshot(), "Claude").merge.held).toBeUndefined();
    // Still said while GitHub can't be read, unless the line in the merge's place already gives the reason; never beside a closed one.
    const unreadable = { offer: { kind: "unreadable" as const, available: false, line: "GitHub couldn’t be read. Check now reads it again." } };
    expect(mergeCard(mergeSnapshot({ ...unreadable, autoMerge: { at: READ, outcome: "held" } }), "Claude").merge.held).toContain("a critical finding");
    expect(mergeCard(mergeSnapshot({ ...unreadable, autoMerge: { at: READ, outcome: "refused", reason: "GitHub couldn’t be read." } }), "Claude").merge.held).toBeUndefined();
    expect(mergeCard(mergeSnapshot({ pullRequests: [openReading({ state: "closed" })], autoMerge: { at: READ, outcome: "held" } }), "Claude").merge.held).toBeUndefined();
  });

  it("for several, gives the order their descriptions state, and names what is merged already", () => {
    const both = severalSnapshot();
    delete both.afterDelivery!.merge;
    both.afterDelivery!.pullRequests = both.afterDelivery!.pullRequests.map(one => ({ ...without(one, "mergedAt", "mergeCommit"), state: "open" as const }));
    both.afterDelivery!.offer.available = true;
    expect(mergeCard(both, "Claude")).toMatchObject({ title: "#42 and #218 are ready to merge", merge: { sentence: expect.stringContaining("For each pull request in this order, #42, then #218, Claude brings its base branch in") } });
    both.afterDelivery!.pullRequests = both.afterDelivery!.pullRequests.map(one => without(one, "order"));
    expect(mergeCard(both, "Claude").merge.sentence).toContain("following any order their descriptions state");
    const partly = severalSnapshot();
    delete partly.afterDelivery!.merge;
    expect(mergeCard(partly, "Claude")).toMatchObject({ title: "#218 is ready to merge", merge: { sentence: expect.stringMatching(/^#42 is already merged\. Claude brings develop in/) } });
  });
});

describe("the card while it merges and once it is merged", () => {
  it("names what it merges, in order, and that Kiln started it by itself", () => {
    expect(mergeCard(mergingSnapshot(), "Claude")).toMatchObject({ eyebrow: "merge", title: "Merge #218 into develop", merge: { stage: "merging" } });
    expect(mergeCard(mergingSnapshot(), "Claude").merge.startedByKiln).toBeUndefined();
    expect(mergeCard(severalSnapshot(), "Claude")).toMatchObject({ title: "Merge #42, then #218", merge: { pulls: [{ heading: "acme-payments #42" }, { heading: "Before acme-shop #218 merges" }] } });
    const auto = mergingSnapshot();
    auto.afterDelivery = { ...auto.afterDelivery!, autoMerge: { at: "2026-10-17T19:02:00Z", outcome: "started" }, merge: { ...auto.afterDelivery!.merge!, via: "auto" } };
    expect(mergeCard(auto, "Claude").merge.startedByKiln).toBe("2026-10-17T19:02:00Z");
  });

  it("keeps the session's summary and says nothing is left, and that Kiln merged by itself when it did", () => {
    const card = mergeCard(mergedSnapshot(), "Claude");
    expect(card).toMatchObject({ eyebrow: "merge · finished", title: "#218 is merged into develop", merge: { stage: "merged", summary: SUMMARY, nothingLeft: "Nothing is left for Kiln to do on this PRD. Exit Kiln at the top of the page stops it; the worktree stays until you remove it." } });
    expect(card.waitingSince).toBeUndefined();
    expect(card.merge.mergedByKiln).toBeUndefined();
    const auto = mergedSnapshot();
    auto.afterDelivery!.merge!.via = "auto";
    expect(mergeCard(auto, "Claude").merge.mergedByKiln).toBe("Kiln merged it when the build finished, because Merge automatically was on.");
    // Merged on GitHub by a person: no session, so no summary.
    expect(mergeCard(mergeSnapshot({ pullRequests: [mergedReading()] }), "Claude").merge).toMatchObject({ stage: "merged", nothingLeft: expect.any(String) });
    // A run Continue started says so too; one whose new phases are still being made ready doesn't.
    const after = (state: string) => mergeCard({ ...mergedSnapshot(), continuation: { acceptance: { state } } } as unknown as Snapshot, "Claude").merge.nothingLeft;
    expect(after("active")).toMatch(/^Nothing is left for Kiln to do on this PRD\..* the worktree stays until you remove it\.$/);
    expect([after("preparing"), after("blocked")]).toEqual([undefined, undefined]);
    // With new phases to continue to, the worktree still stays.
    const more = mergedSnapshot();
    more.continuation = { check: { result: { status: "new_phases", added: [{ id: "6", title: "Store credit" }], changed: [] } } } as unknown as NonNullable<Snapshot["continuation"]>;
    expect(mergeCard(more, "Claude").merge.nothingLeft).toMatch(/Continue is under the pull request\. The worktree stays until you remove it\.$/);
  });

  it("with no pull request, says the work was merged already, or that none was confirmed, and never that one waits or is merged", () => {
    const merged = { ...without(mergedSnapshot(), "pullRequests", "afterDelivery"), mergedBranches: [{ repository: "acme-shop", head: "feature/customer-returns", base: "develop" }] } as unknown as Snapshot;
    expect(mergeCard(merged, "Claude")).toMatchObject({ title: "The work is already merged into develop", merge: { pulls: [], lines: ["acme-shop: feature/customer-returns is already merged into develop."] } });
    const waived = completeWaivedSnapshot();
    delete waived.pullRequests;
    waived.waivers = [{ activityKey: "pr" }] as unknown as NonNullable<Snapshot["waivers"]>;
    const card = mergeCard(waived, "Claude");
    expect(card.title).toBe("Finished without a confirmed pull request");
    expect(JSON.stringify(card)).not.toMatch(/ready to merge|is merged|Nothing is left/);
  });
});

describe("what GitHub says of a pull request", () => {
  it("says how far behind it is and whether it conflicts", () => {
    expect(rowsOf({ checks: { rows: [], readAt: READ } })).toEqual(["· Up to date with develop: 3 commits behind, no conflicts", "· Merged: Not yet"]);
    expect(rowsOf({ behind: { commits: 1, readAt: READ }, conflicts: true })[0]).toBe("· Up to date with develop: 1 commit behind, and it conflicts with develop");
    expect(rowsOf({ behind: { commits: 0, readAt: READ } })[0]).toBe("✓ Up to date with develop: No conflicts");
    // Kiln read it before it read these: it says so, and an earlier Kiln's conflict still shows.
    const old = without(openReading(), "github");
    expect(said(githubRows({ base: "develop" }, old))[0]).toBe("· Up to date with develop: Not read yet");
    expect(said(githubRows({ base: "develop" }, { ...old, conflicts: true }))[0]).toBe("· Up to date with develop: It conflicts with develop");
  });

  it("counts its checks, and has no line for a pull request without any", () => {
    expect(rowsOf({})[1]).toBe("✓ Checks on GitHub: All 6 passed");
    expect(rowsOf({ checks: { rows: sixChecks(["running", "running"]), readAt: READ } })[1]).toBe("· Checks on GitHub: 4 passed, 2 running");
    expect(rowsOf({ checks: { rows: sixChecks(["failed", "failed"]), readAt: READ } })[1]).toBe("· Checks on GitHub: 4 passed, 2 failed");
  });

  it("marks what blocks the merge and what is still running apart from what hasn't happened yet", () => {
    const marks = (more: Parameters<typeof githubSaid>[0]) => githubRows({ base: "develop" }, openReading({ github: githubSaid(more) })).map(row => row.mark);
    expect(marks({})).toEqual([undefined, undefined, undefined]);
    expect(marks({ conflicts: true, checks: { rows: sixChecks(["running"]), readAt: READ } })).toEqual(["problem", "running", undefined]);
    expect(marks({ checks: { rows: sixChecks(["failed", "running"]), readAt: READ } })).toEqual([undefined, "problem", undefined]);
  });

  it("keeps what it last read with its time when GitHub doesn't answer, saying so once for the pull request or beside the one line it is about", () => {
    const whole = openReading({ github: githubSaid({ failure: { at: LATER, problem: "HTTP 502", of: ["state", "behind", "checks"] } }) });
    expect(githubRead(whole)).toEqual({ at: READ, failedAt: LATER, problem: "HTTP 502" });
    expect(githubRows({ base: "develop" }, whole).map(row => row.read)).toEqual([undefined, undefined, undefined]);
    const checks = openReading({ github: githubSaid({ failure: { at: LATER, problem: "HTTP 403", of: ["checks"] } }) });
    expect(githubRead(checks)).toEqual({ at: READ });
    expect(githubRows({ base: "develop" }, checks)[1]).toMatchObject({ line: "All 6 passed", read: { at: READ, failedAt: LATER } });
    // Never read at all.
    expect(githubRead(undefined, { at: LATER, problem: "HTTP 502" })).toEqual({ failedAt: LATER, problem: "HTTP 502" });
  });

  it("once merged, gives when and as what, and the checks as they stood", () => {
    expect(githubRows({ base: "develop" }, mergedReading())).toMatchObject([{ title: "No conflicts with develop", done: true }, { line: "All 6 passed" }, { title: "Merged", done: true, line: "Merged into develop", at: "2026-10-17T19:34:00Z", after: "a1b2c3d" }]);
    expect(githubRows({ base: "develop" }, mergedReading({ github: githubSaid({ checks: { rows: sixChecks(["running"]), readAt: READ } }) }))[1]!.line).toBe("5 passed, 1 still running when Kiln last read it");
    expect(said(githubRows({ base: "develop" }, without(mergedReading(), "github")))).toEqual(["✓ Merged: Merged into develop"]);
  });
});
