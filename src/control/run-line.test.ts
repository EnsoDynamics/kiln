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
const engine = (current: Engine["current"]) => ({ settingUp: false, heldForExit: false, exitHoldBy: undefined, record: { startedAt: "2026-11-20T09:00:00Z" }, current,
  latestSession: (key: string) => key === "3" ? { runs: [{ startedAt: "2026-12-03T10:00:00Z" }, { startedAt: "2026-12-04T08:15:00Z" }] } : undefined }) as unknown as Engine;

// Catches a "Pausing phase 3" line with no time once the session's process ended.
it("gives a Pausing line the start of the paused activity's latest session run once its process has ended", () => {
  expect(runLine(engine(undefined), pausing)).toEqual({ working: true, held: false, paused: false, next: "phase 4", doing: { text: "Pausing phase 3", since: "2026-12-04T08:15:00Z" } });
  // While the process runs, its own run's start.
  const running = { phaseKey: "3", session: { runs: [{ startedAt: "2026-12-04T08:20:00Z" }] } } as unknown as Engine["current"];
  expect(runLine(engine(running), pausing).doing).toEqual({ text: "Pausing phase 3", since: "2026-12-04T08:20:00Z" });
});

// Catches a usage-limit wait's line without the limit, its reset or the time it began (AC-GROUP-03).
it("gives a run waiting for usage the limit it waits for, when that resets and when the wait began", () => {
  const waiting = { feature: { state: "waiting", currentPhaseId: "3" }, phases: [{ id: "3", state: "waiting" }, { id: "4", state: "planned" }],
    waiting: { phaseId: "3", since: "2026-12-04T09:30:00Z", limit: { label: "5-hour limit", resetsAt: "2026-12-04T12:00:00Z" } } } as unknown as Snapshot;
  expect(runLine(engine(undefined), waiting)).toMatchObject({ working: true, doing: { text: "Waiting for usage", since: "2026-12-04T09:30:00Z" }, limit: { label: "5-hour limit", resets_at: "2026-12-04T12:00:00Z" } });
});

// Catches a run carrying on its setup after Start that isn't working, or that says something else (AC-GROUP-05).
it("counts a run setting up after Start as working, saying so since Start", () => {
  const settingUp = { ...engine(undefined), settingUp: true } as unknown as Engine;
  const view = { feature: { state: "not_started" }, phases: [{ id: "1", state: "planned" }] } as unknown as Snapshot;
  expect(runLine(settingUp, view)).toEqual({ working: true, held: false, paused: false, doing: { text: "Setting up the worktree…", since: "2026-11-20T09:00:00Z" } });
});
