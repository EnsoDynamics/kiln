// `kiln status` with no Kiln running reads the last Kiln's saved snapshot, and one that was killed
// saved its sessions as running (Kiln Run It Again AC-LIVE-01). Catches any of them still said to run.

import { describe, expect, it } from "vitest";
import { headerLine } from "../engine/run-words.js";
import type { Snapshot } from "../engine/snapshot.js";
import { parallelStatusText } from "./client.js";
import { afterDeliveryFacts, afterDeliveryText } from "./delivered-facts.js";
import { offlineView } from "./offline-view.js";
import { requirementsStatus, statusPause } from "./waiver-facts.js";

const unconfirmed = { since: "2026-12-23T06:00:00.000Z", reason: "The computer's process list couldn't be read." };
const saved = (view: Record<string, unknown>): Snapshot => ({ feature: { state: "implementing" }, phases: [], ...view }) as unknown as Snapshot;
const inProgress = (phaseId: string, headerState: string, state = "working") => ({ phaseId, key: phaseId, state, headerState, ...(state === "working" ? { current: { sessionId: `s-${phaseId}`, steps: [{ name: "Build", state: "current" }] } } : {}) });

describe("a saved snapshot with no Kiln running", () => {
  it.each(["running", "unconfirmed"])("says a merge or a push of the plan it saved as %s was interrupted, and leaves any other state", state => {
    const text = (after: Record<string, unknown>) => {
      const { afterDelivery } = offlineView(saved({ afterDelivery: { pullRequests: [{ repository: "acme-shop", number: 218, state: "open" }], ...after } }));
      return afterDeliveryText(afterDeliveryFacts({ completedAt: "2026-12-23T05:00:00Z", afterDelivery: {} } as unknown as Parameters<typeof afterDeliveryFacts>[0], afterDelivery) as unknown as Parameters<typeof afterDeliveryText>[0], false);
    };
    expect(text({ merge: { state, pullRequests: [] } })).toBe("Merging, interrupted: resume with kiln continue.");
    expect(text({ planPush: { state, key: "plan-push-1" } })).toBe("Pushing the plan, interrupted: resume with kiln continue.");
    expect(text({ merge: { state: "stopped", pullRequests: [] } })).toBe("Merging: the merge session stopped before merging; it needs you.");
    expect(text({ merge: { state: "waiting", pullRequests: [] } })).toBe("Merging: the merge session is waiting for usage.");
  });

  it("says the activity and the requirements stage it was on were interrupted, and keeps every other row", () => {
    const view = offlineView(saved({
      phases: [{ id: "1", state: "done" }, { id: "2", state: "implementing", unconfirmed }], activities: [{ id: "2", state: "implementing", unconfirmed }, { id: "3", state: "needs_you" }], current: { sessionId: "s", unconfirmed },
      requirements: { rows: [{ key: "a", title: "Draft the PRD", state: "done" }, { key: "b", title: "Refine the PRD", state: "running", unconfirmed, startedAt: "2026-12-23T05:00:00Z" }, { key: "c", title: "Write the design", state: "planned" }] },
    }));
    expect(view.phases).toEqual([{ id: "1", state: "done" }, { id: "2", state: "next", interrupted: true }]);
    expect(view.activities).toEqual([{ id: "2", state: "next", interrupted: true }, { id: "3", state: "needs_you" }]);
    expect(view.current).toEqual({ sessionId: "s" });
    expect(requirementsStatus({ requirements: view.requirements })).toBe("Requirements stages\nDraft the PRD · done\nRefine the PRD · interrupted\nWrite the design · planned");
  });

  it("ranks the header again over phases side by side, a stopped one before those interrupted", () => {
    const status = (view: Snapshot) => parallelStatusText({ header: { ...headerLine(view)!, subject: headerLine(view)!.subject ?? null, stopped_at: null }, phases_in_progress: (view.inProgress ?? []).map(one => ({ phase_id: one.phaseId, header_state: one.headerState, title: null })) });
    const both = offlineView(saved({ phases: [{ id: "1", title: "Labels" }, { id: "2", title: "Refunds" }], inProgress: [inProgress("1", "running"), inProgress("2", "unconfirmed")], parallelHeader: { state: { kind: "running", phases: ["1"], inProgress: 2, title: "Labels" }, maximum: 2 } }));
    expect(status(both)).toBe("Run: Interrupted · Phases 1 and 2 · up to 2 at once\n  Phase 1 · interrupted · --phase 1\n  Phase 2 · interrupted · --phase 2");
    // As a restart leaves one it hasn't picked up: no session of its own, and the steps its last one reached.
    expect(both.inProgress![0]).toEqual({ phaseId: "1", key: "1", state: "interrupted", headerState: "interrupted", steps: [{ name: "Build", state: "current" }] });

    const stoppedAt = "2026-12-23T05:30:00Z";
    const one = offlineView(saved({ inProgress: [inProgress("1", "running"), inProgress("2", "needs_you", "needs_you")], parallelHeader: { state: { kind: "needs_you", phases: ["2"], inProgress: 2, stoppedAt } } }));
    expect(one.parallelHeader!.state).toEqual({ kind: "needs_you", phases: ["2"], inProgress: 2, stoppedAt });

    // One phase in progress: the builder lists no `inProgress` and gives the header no state, so the words come from the run's own state.
    const one1 = (view: Record<string, unknown>) => offlineView(saved({ phases: [{ id: "1", title: "Labels", state: "implementing" }, { id: "2", title: "Refunds", state: "planned" }], parallelHeader: { maximum: 2, addition: { kind: "runs_alone", phase: "1" } }, ...view }));
    const alone = one1({ feature: { state: "implementing", currentPhaseId: "1" } });
    expect(status(alone)).toMatch(/^Run: Interrupted · Phase 1 · Labels · up to 2 at once/);
    expect(headerLine(alone)!.label).toBe("Interrupted");
    expect(one1({ feature: { state: "implementing" } }).parallelHeader!.state).toEqual(alone.parallelHeader!.state);
    // So is the phase a preflight ran ahead of, whose key is never named as a phase.
    expect(one1({ feature: { state: "implementing", currentPhaseId: "preflight-7f3a" } }).parallelHeader!.state).toEqual(alone.parallelHeader!.state);
    // A pause still under way was cut off too; one that had finished, a wait and a stop stand as they were saved.
    const pausing = { feature: { state: "needs_you", currentPhaseId: "1" }, liveControl: { pauseNow: { phase: "pausing" } } };
    expect(one1(pausing).parallelHeader!.state).toEqual(alone.parallelHeader!.state);
    for (const view of [{ ...pausing, liveControl: { pauseNow: { phase: "paused", releasedAt: stoppedAt } } }, ...["waiting", "needs_you", "paused"].map(state => ({ feature: { state, currentPhaseId: "1" } }))]) expect(one1(view).parallelHeader!.state, JSON.stringify(view)).toBeUndefined();

    const wholeRun = { state: { kind: "needs_you", phases: [], inProgress: 2, runStop: { title: "Billing needs a decision", stoppedAt } } };
    expect(offlineView(saved({ inProgress: [inProgress("1", "running")], parallelHeader: wholeRun })).parallelHeader).toEqual(wholeRun);
  });

  it("says a pause that was still ending its session was interrupted, and one that had finished is paused", () => {
    const live = (phase: string, state: string) => statusPause({ state, pauseNow: { phase }, takeover: { target: { activityKey: "1" } } });
    expect(live("pausing", "current")).toEqual({ activityKey: "1", phase: "pausing" });
    expect(live("pausing", "stale")).toEqual({ activityKey: "1", phase: "interrupted" });
    expect(live("paused", "stale")).toEqual({ activityKey: "1", phase: "paused" });
  });

  it("clears preparation.active, strips current.deliveryActivity, and turns merging/pushing row lines into merge/push", () => {
    const view = offlineView(saved({
      phases: [{ id: "merge", kind: "merge", title: "Merge", file: "Claude Code · Opus 5.5 · merging #218 into develop", state: "implementing" }, { id: "plan-push-1", kind: "plan_push", title: "Push the plan", file: "pushing this PRD’s documents to develop from ~/w", state: "implementing" }],
      activities: [{ id: "merge", kind: "merge", title: "Merge", file: "Claude Code · Opus 5.5 · merging #218 into develop", state: "implementing" }, { id: "plan-push-1", kind: "plan_push", title: "Push the plan", file: "pushing this PRD’s documents to develop from ~/w", state: "implementing" }],
      current: { sessionId: "s", deliveryActivity: { kind: "implementing", label: "Implementing", repository: "acme-shop", environment: "dev" } },
      continuation: { preparation: { phaseId: "1", stage: "preparation", active: true, checks: [] } },
    }));
    expect(view.continuation?.preparation?.active).toBe(false);
    expect(view.current).toEqual({ sessionId: "s" });
    expect(view.phases[0]!.file).toBe("Claude Code · Opus 5.5 · merge #218 into develop");
    expect(view.phases[1]!.file).toBe("push this PRD’s documents to develop from ~/w");
    expect(view.activities![0]!.file).toBe("Claude Code · Opus 5.5 · merge #218 into develop");
    expect(view.activities![1]!.file).toBe("push this PRD’s documents to develop from ~/w");
  });
});
