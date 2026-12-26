// The status `line` while a Pause now hold waits for its release after the session's process has
// ended (Kiln Home Status and Navigation AC-GROUP-03; technical design, "What a working line
// says"): the engine's facts a live run gives, its snapshot as the projection builds it. Reaching
// that moment through a real session needs a process that ends while its terminal still holds the
// conversation; the run line itself only maps these facts, which this checks.

import { expect, it } from "vitest";
import type { Engine } from "../engine/engine.js";
import type { Snapshot } from "../engine/snapshot.js";
import { runLine } from "./run-line.js";

const pausing = { feature: { state: "implementing", currentPhaseId: "3" }, phases: [{ id: "3", state: "implementing" }, { id: "4", state: "planned" }], liveControl: { pauseNow: { activityKey: "3", phase: "pausing" } } } as unknown as Snapshot;
const engine = (current: Engine["current"]) => ({ settingUp: false, heldForExit: false, exitHoldBy: undefined, record: { startedAt: "2026-11-20T09:00:00Z" }, current, workingSessions: 0, unconfirmedSessions: [], unconfirmed: () => undefined,
  latestSession: (key: string) => key === "3" ? { runs: [{ startedAt: "2026-12-03T10:00:00Z" }, { startedAt: "2026-12-04T08:15:00Z" }] } : undefined }) as unknown as Engine;

// Catches a "Pausing phase 3" line still counting as working with a running clock once the session's process has ended (Kiln Run It Again AC-LIVE-01).
it("stops reporting a Pausing line as working once its session process has ended, while keeping the running start while it runs", () => {
  expect(runLine(engine(undefined), pausing)).toEqual({ working: false, held: false, paused: true, words: { kind: "pausing", label: "Pausing phase 3" }, next: "phase 4",
    following: { title: "Phase 4", skill: "implement-from-requirements" } });
  // While the process runs, its own run's start and working: true.
  const running = { phaseKey: "3", session: { runs: [{ startedAt: "2026-12-04T08:20:00Z" }] } } as unknown as Engine["current"];
  const liveEngine = { ...engine(running), workingSessions: 1 } as unknown as Engine;
  expect(runLine(liveEngine, pausing)).toMatchObject({ working: true, paused: false, doing: { text: "Pausing phase 3", since: "2026-12-04T08:20:00Z" } });
  // When the pausing session's process can't be confirmed, it is not reported as working either.
  const unconfirmed = { phaseKey: "3", unconfirmed: { since: "2026-12-04T08:25:00Z", reason: "EPERM" }, session: { runs: [{ startedAt: "2026-12-04T08:20:00Z" }] } } as unknown as Engine["current"];
  const checkingEngine = { ...engine(unconfirmed), workingSessions: 0, unconfirmedSessions: [{ key: "3", sessionId: "s-3", unconfirmed: { since: "2026-12-04T08:25:00Z", reason: "EPERM" } }] } as unknown as Engine;
  expect(runLine(checkingEngine, pausing)).toMatchObject({ working: false, paused: false, unconfirmed: { since: "2026-12-04T08:25:00Z", reason: "EPERM" } });
});

// Catches a usage-limit wait's line without the limit, its reset or the time it began (AC-GROUP-03).
it("gives a run waiting for usage the limit it waits for, when that resets and when the wait began", () => {
  const waiting = { feature: { state: "waiting", currentPhaseId: "3" }, phases: [{ id: "3", state: "waiting" }, { id: "4", state: "planned" }],
    waiting: { phaseId: "3", since: "2026-12-04T09:30:00Z", limit: { label: "5-hour limit", resetsAt: "2026-12-04T12:00:00Z" } } } as unknown as Snapshot;
  expect(runLine(engine(undefined), waiting)).toMatchObject({ working: true, doing: { text: "Waiting for usage", since: "2026-12-04T09:30:00Z" }, limit: { label: "5-hour limit", resets_at: "2026-12-04T12:00:00Z" } });
  // The step the wait interrupted, and what follows it (Kiln Home Next Step AC-NEXT-04).
  expect(runLine(engine(undefined), waiting)).toMatchObject({ current: { title: "Phase 3", skill: "implement-from-requirements" }, following: { title: "Phase 4" } });
});

// Catches a working line that names its stage by the run's words with no skill, or names the build after it without one (Kiln Home Next Step AC-NEXT-04).
it("names a running requirements stage by its skill and title, then the stage after it, and the build after the last", () => {
  const stage = (rows: object[]) => ({ feature: { state: "implementing" }, phases: [], settings: {}, requirements: { rows, plan: { status: "read", readAt: "2026-12-01T00:00:00Z" } } }) as unknown as Snapshot;
  const refining = stage([{ key: "a#1", title: "Write the PRD", skill: "prd-writing-standards", state: "done" }, { key: "b#1", title: "Pass 2 of the technical design refinement", skill: "autonomous-design-refinement", state: "running" },
    { key: "c#1", title: "Phase plan", skill: "phase-split", state: "planned" }, { key: "build", title: "Build", state: "planned" }]);
  expect(runLine(engine(undefined), refining)).toMatchObject({ current: { title: "Pass 2 of the technical design refinement", skill: "autonomous-design-refinement" }, following: { title: "Phase plan", skill: "phase-split" } });
  const planning = stage([{ key: "c#1", title: "Phase plan", skill: "phase-split", state: "running" }, { key: "build", title: "Build", state: "planned" }]);
  expect(runLine(engine(undefined), planning).following).toEqual({ title: "Build", skill: "implement-from-requirements" });
});

// Catches a run carrying on its setup after Start that isn't working, or that says something else (AC-GROUP-05).
it("counts a run setting up after Start as working, saying so since Start", () => {
  const settingUp = { ...engine(undefined), settingUp: true } as unknown as Engine;
  const view = { feature: { state: "not_started", settingUp: true }, phases: [{ id: "1", state: "planned" }] } as unknown as Snapshot;
  expect(runLine(settingUp, view)).toEqual({ working: true, held: false, paused: false, words: { kind: "setting_up", label: "Setting up the worktree…" }, doing: { text: "Setting up the worktree…", since: "2026-11-20T09:00:00Z" } });
});

// Catches phases a restart interrupted read as Not running on the home screen, and a wait's line without the phases it names (Kiln Parallel Phases AC-PAGE-03).
it("places phases a restart interrupted as paused, and names the phases waiting in the working line, as the run's header does", () => {
  const several = (kind: string, feature: string) => ({ feature: { state: feature, currentPhaseId: "3" }, phases: [{ id: "3", state: "implementing" }, { id: "4", state: "implementing" }], settings: {},
    inProgress: [{ phaseId: "3" }, { phaseId: "4" }], parallelHeader: { state: { kind, phases: ["3", "4"], inProgress: 2 }, maximum: 2, addition: { kind: "nothing_else" } },
    waiting: { phaseId: "3", since: "2026-12-04T09:30:00Z", limit: { label: "5-hour limit" } } }) as unknown as Snapshot;
  expect(runLine(engine(undefined), several("interrupted", "paused"))).toMatchObject({ working: false, paused: true, header: { label: "Interrupted", subject: "Phases 3 and 4", additions: ["up to 2 at once", "nothing else can start yet"] } });
  expect(runLine(engine(undefined), several("waiting", "waiting"))).toMatchObject({ working: true, paused: false, doing: { text: "Waiting for usage · Phases 3 and 4 · up to 2 at once · nothing else can start yet" }, limit: { label: "5-hour limit" } });
});

// Catches status runLine missing the "Working your feedback in" copy or the build/review next step (AC-FINAL-03, AC-STAGE-05).
it("names Working your feedback in and the chosen next step while final-review feedback runs", () => {
  const snap = (afterFinalFeedback: "review" | "build") => ({
    feature: { state: "implementing", currentPhaseId: "req-fb-1" },
    phases: [],
    settings: {},
    requirements: {
      rows: [{ key: "kiln:feedback#1", activityId: "fb-1", title: "Applying your feedback", task: "feedback", state: "running" }],
      plan: { status: "read" },
      afterFinalFeedback,
    },
  }) as unknown as Snapshot;
  expect(runLine(engine(undefined), snap("build"))).toMatchObject({
    working: true,
    doing: { text: "Working your feedback in" },
    next: "build",
    current: { title: "Working your feedback in" },
    following: { title: "Build", skill: "implement-from-requirements" },
  });
  expect(runLine(engine(undefined), snap("review"))).toMatchObject({
    working: true,
    doing: { text: "Working your feedback in" },
    next: "final stakeholder review",
    current: { title: "Working your feedback in" },
    following: { title: "Final stakeholder review" },
  });
});

// Catches a line that says a run works, or on what, when no session of it can be checked, and one that says it doesn't while another can (Kiln Run It Again AC-LIVE-01).
it("says why it can't check a run's session, without what it does, unless another of its sessions is confirmed", () => {
  const unconfirmed = { since: "2026-12-04T09:00:00Z", reason: "ps timed out", lastConfirmedAt: "2026-12-04T08:59:55Z" };
  const session = { runs: [{ startedAt: "2026-12-04T08:15:00Z" }] };
  const unchecked = (working: number) => ({ ...engine({ phaseKey: "3", session } as unknown as Engine["current"]), workingSessions: working, unconfirmedSessions: [{ key: "3", sessionId: "s-3", unconfirmed }], unconfirmed: (key: string) => key === "3" ? unconfirmed : undefined,
    forPhase: () => ({ session: { runs: [{ startedAt: "2026-12-04T08:40:00Z" }] } }) }) as unknown as Engine;
  const alone = { feature: { state: "implementing", currentPhaseId: "3" }, current: { phaseId: "3", unconfirmed }, phases: [{ id: "3", state: "implementing" }, { id: "4", state: "planned" }], settings: {} } as unknown as Snapshot;
  const line = runLine(unchecked(0), alone);
  expect(line).toMatchObject({ working: false, paused: false, unconfirmed: { since: unconfirmed.since, reason: "ps timed out" } });
  expect([line.doing, line.current]).toEqual([undefined, undefined]);
  const beside = { ...alone, phases: [{ id: "3", state: "implementing" }, { id: "4", state: "implementing" }], inProgress: [{ key: "3", phaseId: "3", headerState: "unconfirmed" }, { key: "4", phaseId: "4", headerState: "running" }],
    parallelHeader: { state: { kind: "running", phases: ["4"], inProgress: 2 }, maximum: 2 } } as unknown as Snapshot;
  const other = runLine(unchecked(1), beside);
  expect(other).toMatchObject({ working: true, doing: { text: "Running phase 4 · up to 2 at once", since: "2026-12-04T08:40:00Z" } });
  expect(other.unconfirmed).toBeUndefined();
});

// Catches a run whose step works on behind a held instruction reading as one with nothing under way, which the home screen would then cut off (Kiln Run It Again AC-HOLD-02).
it("says which step goes on while the run itself waits for the person, and nothing goes on once an exit's wait is over or no step does", () => {
  const session = { runs: [{ startedAt: "2026-12-04T08:15:00Z" }] };
  const held = { feature: { state: "needs_you", underlyingState: "implementing", currentPhaseId: "3" }, phases: [{ id: "3", state: "implementing" }, { id: "4", state: "planned" }], settings: {}, heldInstruction: { receiptId: "r-1" } } as unknown as Snapshot;
  const behind = (change: object) => ({ ...engine({ phaseKey: "3", session } as unknown as Engine["current"]), phaseWorking: true, workingBehindWait: true, ...change }) as unknown as Engine;
  const line = runLine(behind({}), held);
  expect(line).toMatchObject({ working: false, going_on: { text: "Running phase 3", since: "2026-12-04T08:15:00Z" } });
  expect(line.doing).toBeUndefined();
  expect(runLine(behind({ heldForExit: true }), held).going_on).toBeUndefined();
  expect(runLine(behind({ phaseWorking: false, workingBehindWait: false }), held).going_on).toBeUndefined();
  // Beside phases that stopped or wait to start, the one that works is the one named.
  const beside = { ...held, feature: { state: "needs_you", underlyingState: "needs_you" }, phases: [{ id: "3", state: "needs_you" }, { id: "4", state: "implementing" }],
    inProgress: [{ key: "3", phaseId: "3", headerState: "needs_you" }, { key: "4", phaseId: "4", headerState: "running" }] } as unknown as Snapshot;
  const other = { ...behind({}), current: undefined, forPhase: () => ({ session: { runs: [{ startedAt: "2026-12-04T08:40:00Z" }] } }) } as unknown as Engine;
  expect(runLine(other, beside).going_on).toEqual({ text: expect.stringContaining("phase 4"), since: "2026-12-04T08:40:00Z" });
});
