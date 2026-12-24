// Which ended launch Kiln makes again by itself, and what an earlier launch leaves for the session's
// details (Kiln Run It Again AC-RETRY-01, AC-RETRY-02).

import { describe, expect, it } from "vitest";
import type { SessionRecord, SessionRun } from "../state/records.js";
import { earlierLaunches, endedBeforeItBegan, failedUnsent, lastLaunchFound, launchesLeft, leftRunning } from "./launch-again.js";

const run = (fields: Partial<SessionRun> = {}): SessionRun => ({ startedAt: "2026-12-22T17:04:00Z", endedAt: "2026-12-22T17:04:05Z", cause: "launch", handoff: "not_started", ...fields });
const session = (sessionId: string, runs: SessionRun[], after?: string, reason: "ended_before_began" | "next_slot" | "none" = "ended_before_began") => ({ sessionId, runs, ...(after ? { relaunchOf: { sessionId: after, run: 0, ...(reason === "none" ? {} : { reason }) } } : {}) }) as unknown as SessionRecord;

describe("which ended launch is made again", () => {
  it("is one whose prompt never reached the agent", () => {
    expect(endedBeforeItBegan(run())).toBe(true);
    expect(endedBeforeItBegan(run({ interruptedBy: "sleep" }))).toBe(true);
    expect(endedBeforeItBegan(run({ spawnError: { code: "EAGAIN", message: "spawn claude EAGAIN" } }))).toBe(true);
  });
  it.each<[string, Partial<SessionRun>]>([
    ["is still running", { endedAt: undefined as unknown as string }],
    ["had its prompt", { handoff: "confirmed" }],
    ["may have had its prompt", { handoff: "send_intent" }],
    ["may have had its prompt, though nothing shows it did", { handoff: "unconfirmed_cleared" }],
    ["was saved by a Kiln that didn't record the send", { handoff: undefined as never }],
    ["was interrupted by a person", { interruptedBy: "sigint" }],
    ["was interrupted by Kiln", { interruptedBy: "kiln_stopped" }],
    ["slept after send intent", { interruptedBy: "sleep", handoff: "send_intent" }],
    ["left a process running", { cleanupUnresolved: "Process 74410 is still running." }],
    ["reached a usage limit", { limitRefusal: { label: "5-hour" } as unknown as NonNullable<SessionRun["limitRefusal"]> }],
    ["was refused its model before any work", { preWorkRefusal: { reason: "model not offered" } as unknown as NonNullable<SessionRun["preWorkRefusal"]> }],
    ["was refused by the agent as it started", { launchRefusal: { kind: "access", message: "not signed in" } }],
    ["ran on a model Kiln didn't ask for", { codex: { verificationFailure: "Codex reported another model" } as unknown as NonNullable<SessionRun["codex"]> }],
    ["failed Codex's setup check", { spawnError: { code: "CODEX_PREFLIGHT", message: "codex refused the profile" } }],
  ])("isn't one that %s", (_, fields) => {
    expect(endedBeforeItBegan(run(fields))).toBe(false);
  });
  it("is one Codex's check gave no answer to, which only a check Codex answered isn't", () => {
    expect(endedBeforeItBegan(run({ launchError: "Kiln's check of Codex before the launch got no answer. The server ended." }))).toBe(true);
  });
  it("waits for what it left running, whichever agent left it", () => {
    const codex = (cleanup: string, cleanupFailure?: string) => run({ codex: { cleanup, cleanupFailure } as unknown as NonNullable<SessionRun["codex"]> });
    const left: [SessionRun, string][] = [
      [run({ cleanupUnresolved: "Process 74410 is still running." }), "Process 74410 is still running."],
      [run({ cursor: { cleanupFailure: "Process 9 won't end." } as unknown as NonNullable<SessionRun["cursor"]> }), "Process 9 won't end."],
      [run({ antigravity: { cleanupFailure: "Process 8 won't end." } as unknown as NonNullable<SessionRun["antigravity"]> }), "Process 8 won't end."],
      [codex("unknown", "Process 7 won't end."), "Codex cleanup unresolved: Process 7 won't end."],
      [codex("unknown"), "Codex cleanup unresolved: tracked process cleanup is unknown"],
    ];
    for (const [one, reason] of left) { expect(leftRunning(one)).toBe(reason); expect(failedUnsent(one)).toBe(true); expect(endedBeforeItBegan(one)).toBe(false); }
    expect([run(), codex("tracked_processes_stopped")].map(leftRunning)).toEqual([undefined, undefined]);
  });
  it("is made at most three times", () => {
    expect([1, 2, 3].map(launchesLeft)).toEqual([true, true, false]);
  });
});

describe("the launches a session's details list", () => {
  const failed = (launchTry: number, seriesId = "a") => run({ seriesId, launchTry, endedAt: `2026-12-22T17:0${launchTry}:00Z`, launchError: `Failure ${launchTry}` });
  const began = (launchTry: number, seriesId = "a") => run({ seriesId, launchTry, handoff: "confirmed" });
  const rows = (...tries: number[]) => tries.map(one => ({ at: `2026-12-22T17:0${one}:00Z`, found: `Failure ${one}` }));

  it("are the sessions a new session followed, back to the first launch", () => {
    const records = new Map([session("s1", [failed(1)]), session("s2", [failed(2)], "s1")].map(one => [one.sessionId, one]));
    expect(earlierLaunches(session("s3", [began(3)], "s2"), id => records.get(id))).toEqual(rows(1, 2));
    // One whose record is gone leaves the others.
    expect(earlierLaunches(session("s3", [began(3)], "s2"), id => id === "s2" ? records.get(id) : undefined)).toEqual(rows(2));
  });
  it("are those before a move to the next choice too, without the launch that was refused", () => {
    const refused = { ...failed(2), preWorkRefusal: { reason: "model not offered" } as unknown as NonNullable<SessionRun["preWorkRefusal"]> };
    const records = new Map([session("s1", [failed(1)]), session("s2", [refused], "s1"), session("s3", [{ ...failed(1, "b"), endedAt: "2026-12-22T17:03:00Z", launchError: "Failure 3" }], "s2", "next_slot")].map(one => [one.sessionId, one]));
    expect(earlierLaunches(session("s4", [began(2, "b")], "s3"), id => records.get(id))).toEqual(rows(1, 3));
    // The first launch on the next choice lists them as well.
    expect(earlierLaunches(session("s4", [began(1, "b")], "s2", "next_slot"), id => records.get(id))).toEqual(rows(1));
    // A session started at the end of a usage wait starts the step anew.
    expect(earlierLaunches(session("s4", [began(1, "b")], "s1", "none"), id => records.get(id))).toEqual([]);
    // One that left a process running, which Kiln waited for, is among them.
    expect(earlierLaunches(session("s3", [began(2)], "s1"), () => session("s1", [{ ...failed(1), cleanupUnresolved: "Process 74410 is still running." }]))).toEqual(rows(1));
  });
  it("are a reopened conversation's own runs, and stay with the run that began through later resumes", () => {
    const reopened = session("s1", [began(1, "first"), failed(1), failed(2), began(3), began(1, "later")]);
    expect(earlierLaunches(reopened, () => undefined)).toEqual(rows(1, 2));
    const held = session("s1", [began(1, "first"), failed(1), began(1, "after billing"), began(1, "later")]);
    expect(earlierLaunches(held, () => undefined)).toEqual(rows(1));
  });
  it("are none while no launch has begun, and none for a session that began at once", () => {
    expect(earlierLaunches(session("s2", [failed(2)], "s1"), () => session("s1", [failed(1)]))).toEqual([]);
    expect(earlierLaunches(session("s1", [began(1)]), () => undefined)).toEqual([]);
  });
  it("end, for a last launch that failed too, in what Kiln found and how many launches it made", () => {
    expect(lastLaunchFound(failed(3))).toBe("Failure 3. Kiln tried again by itself: 3 launches ended before they began.");
    expect(lastLaunchFound(failed(1))).toBe("Failure 1");
  });
});
