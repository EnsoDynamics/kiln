// Which ended launch Kiln makes again by itself, and what an earlier launch leaves for the session's
// details (Kiln Run It Again AC-RETRY-01, AC-RETRY-02).

import { describe, expect, it } from "vitest";
import type { SessionRecord, SessionRun } from "../state/records.js";
import { earlierLaunches, endedBeforeItBegan, lastLaunchFound, launchesLeft } from "./launch-again.js";

const run = (fields: Partial<SessionRun> = {}): SessionRun => ({ startedAt: "2026-12-22T17:04:00Z", endedAt: "2026-12-22T17:04:05Z", cause: "launch", handoff: "not_started", ...fields });
const session = (sessionId: string, runs: SessionRun[], after?: string) => ({ sessionId, runs, ...(after ? { relaunchOf: { sessionId: after, run: 0, reason: "ended_before_began" } } : {}) }) as unknown as SessionRecord;

describe("which ended launch is made again", () => {
  it("is one whose prompt never reached the agent", () => {
    expect(endedBeforeItBegan(run())).toBe(true);
    expect(endedBeforeItBegan(run({ spawnError: { code: "EAGAIN", message: "spawn claude EAGAIN" } }))).toBe(true);
  });
  it.each<[string, Partial<SessionRun>]>([
    ["is still running", { endedAt: undefined as unknown as string }],
    ["had its prompt", { handoff: "confirmed" }],
    ["may have had its prompt", { handoff: "send_intent" }],
    ["may have had its prompt, though nothing shows it did", { handoff: "unconfirmed_cleared" }],
    ["was saved by a Kiln that didn't record the send", { handoff: undefined as never }],
    ["was interrupted", { interruptedBy: "sleep" }],
    ["left a process running", { cleanupUnresolved: "Process 74410 is still running." }],
    ["reached a usage limit", { limitRefusal: { label: "5-hour" } as unknown as NonNullable<SessionRun["limitRefusal"]> }],
    ["was refused its model before any work", { preWorkRefusal: { reason: "model not offered" } as unknown as NonNullable<SessionRun["preWorkRefusal"]> }],
    ["was refused by the agent as it started", { launchRefusal: { kind: "access", message: "not signed in" } }],
    ["ran on a model Kiln didn't ask for", { codex: { verificationFailure: "Codex reported another model" } as unknown as NonNullable<SessionRun["codex"]> }],
    ["failed Codex's setup check", { spawnError: { code: "CODEX_PREFLIGHT", message: "codex refused the profile" } }],
  ])("isn't one that %s", (_, fields) => {
    expect(endedBeforeItBegan(run(fields))).toBe(false);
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
  it("are a reopened conversation's own runs, and stay with the run that began through later resumes", () => {
    const reopened = session("s1", [began(1, "first"), failed(1), failed(2), began(3), began(1, "later")]);
    expect(earlierLaunches(reopened, () => undefined)).toEqual(rows(1, 2));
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
