// What a restarted Kiln makes of a saved run whose process is gone (Kiln Run It Again AC-LIVE-02,
// AC-HOLD-04; technical design, "Older runs"): how the run ended and whether the agent ever had its
// prompt, by what each agent's own records prove. The restarts themselves, with real processes, are
// in restart-settles-launches.integration.test.ts.

import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Receipt } from "../control/commands.js";
import { createGate } from "../live/gate.js";
import { sessionFiles } from "../session/claude-session.js";
import { readPendingLaunch, writePendingLaunch, type PendingLaunch } from "../state/pending-launch.js";
import { readSessionRecord, SCHEMA_VERSION, sessionStorageKey, type SessionRecord, type SessionRun } from "../state/records.js";
import { cutOffUnsent, firstOfSeries, KILN_STOPPED_FIRST, lostLaunch, pendingOf, settleGoneRun } from "./saved-sessions.js";

let root: string;
beforeEach(() => { root = mkdtempSync(join(tmpdir(), "kiln-saved-")); });
afterEach(() => { rmSync(root, { recursive: true, force: true }); });

const STARTED = "2026-12-18T15:00:00.000Z";
const PROMPT = "Run the delivery audit.";
const promptDigest = createHash("sha256").update(PROMPT).digest("hex");
const session = (run: Partial<SessionRun>, change: Partial<SessionRecord> = {}): SessionRecord => ({
  schemaVersion: SCHEMA_VERSION, sessionId: "s-1", kind: "phase", phaseId: "1", agentId: "claude_code", model: "opus", steps: [], sleeps: [],
  runs: [{ startedAt: STARTED, cause: "launch", control: { operationId: "op-1", attemptId: "try-1", promptDigest }, ...run }], ...change,
}) as unknown as SessionRecord;
async function settled(record: SessionRecord, cutOff: boolean | "outlived" = true, stoppedAudit = false): Promise<SessionRun> {
  await settleGoneRun({ stateDirectory: join(root, "state"), session: record, configFolder: join(root, "config"), cutOff, stoppedAudit });
  return readSessionRecord(join(root, "state"), sessionStorageKey(record), record.sessionId)!.runs.at(-1)!;
}
/** What Claude Code saved of the conversation. */
function conversation(...rows: Record<string, unknown>[]): void {
  mkdirSync(join(root, "config", "projects", "work"), { recursive: true, mode: 0o700 });
  writeFileSync(join(root, "config", "projects", "work", "s-1.jsonl"), rows.map(row => `${JSON.stringify({ sessionId: "s-1", ...row })}\n`).join(""), { mode: 0o600 });
}
/** The live attempt an earlier Kiln made for a launch, with nothing under way in it. */
function live(): NonNullable<SessionRun["live"]> {
  const directory = join(root, "gate");
  createGate(directory, { executionId: "e", activityId: "a", activityKey: "1", sessionId: "s-1", providerSessionId: "s-1", attemptId: "try-1" });
  return { attemptId: "try-1", gateDirectory: directory, configRoot: join(root, "config"), profile: "claude-code", agentVersion: "2.1.332", literalInput: true, messageContract: "unproven", hookContract: "unproven" };
}

describe("a launch an earlier Kiln left with no word of its handoff", () => {
  it("ended before it began when its process was never identified and Claude Code saved nothing, and counts as the first try", async () => {
    expect(await settled(session({ pid: 999_999, live: live() }))).toMatchObject({ handoff: "not_started", launchTry: 1, seriesId: "try-1", launchError: KILN_STOPPED_FIRST, endedAt: STARTED });
  });

  it.each<[string, () => Partial<SessionRun>]>([
    ["its process was identified, which came just before the prompt", () => ({ live: live(), processStartTime: "Fri Dec 18 10:00:00 2026" })],
    ["its prompt was recorded as submitted", () => ({ live: live(), control: { operationId: "op-1", attemptId: "try-1", promptDigest, submitted: true } })],
    ["its live attempt can't be read", () => ({ live: { ...live(), gateDirectory: join(root, "gone") } })],
    ["it has no live attempt", () => ({})],
    ["it reopened a conversation", () => ({ live: live(), cause: "resume" })],
  ])("may have had its prompt when %s", async (_why, run) => {
    const found = await settled(session({ pid: 999_999, ...run() }));
    expect(["not_started", "confirmed"]).not.toContain(found.handoff);
    expect([found.launchTry, found.interruptedBy]).toEqual([undefined, undefined]);
  });

  it("had its work when the conversation holds the prompt or an answer, or its own events do, and was cut off", async () => {
    conversation({ type: "user", message: { content: PROMPT }, timestamp: "2026-12-18T15:00:05.000Z" });
    expect(await settled(session({ pid: 999_999, live: live() }))).toMatchObject({ handoff: "confirmed", interruptedBy: "kiln_stopped" });
    conversation({ type: "assistant", message: { content: "Reading." }, timestamp: "2026-12-18T15:00:06.000Z" });
    expect(await settled(session({ pid: 999_999, live: live(), cause: "resume" }))).toMatchObject({ handoff: "confirmed" });
    // An answer from before this run says nothing of it.
    conversation({ type: "assistant", message: { content: "Earlier." }, timestamp: "2026-12-18T09:00:00.000Z" });
    expect((await settled(session({ pid: 999_999, live: live(), cause: "resume" }))).handoff).not.toBe("confirmed");
    rmSync(join(root, "config"), { recursive: true });
    const events = session({ pid: 999_999, live: live() }); const { events: path } = sessionFiles(join(root, "state"), events);
    mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, `${JSON.stringify({ at: "2026-12-18T15:20:00.000Z", event: { type: "assistant", message: { content: [] } } })}\n`);
    // It ended when it was last heard from, not when this Kiln looked.
    expect(await settled(events)).toMatchObject({ handoff: "confirmed", endedAt: "2026-12-18T15:20:00.000Z" });
  });

  it("is read from each other agent's own record of sending", async () => {
    const other = async (agentId: NonNullable<SessionRecord["agentId"]>, run: Record<string, unknown>) => (await settled(session(run as Partial<SessionRun>, { agentId }))).handoff;
    expect(await other("codex", { codex: { reconciliation: "settled" } })).toBe("not_started");
    expect(await other("codex", { codex: { reconciliation: "settled", dispatch: { state: "sent" } } })).toBe("confirmed");
    expect(await other("codex", { codex: { reconciliation: "pending", dispatch: { state: "sent" } } })).toBe("send_intent");
    expect(await other("antigravity", { antigravity: {} })).toBe("not_started");
    expect(await other("antigravity", { antigravity: { promptedAt: STARTED } })).toBe("confirmed");
    expect(await other("cursor", { cursor: {} })).toBe("not_started");
    expect(await other("cursor", { cursor: { inputAttemptedAt: STARTED, settled: true } })).toBe("confirmed");
  });
});

it("a launch this Kiln's record says was still being prepared never began, whatever its process was, and keeps what was found of it", async () => {
  expect(await settled(session({ pid: 999_999, processStartTime: "Fri Dec 18 10:00:00 2026", handoff: "preparing", launchTry: 2, seriesId: "try-0", cleanupUnresolved: "Process 999999 is still running." }))).toMatchObject({ handoff: "not_started", launchTry: 2, launchError: KILN_STOPPED_FIRST });
  expect((await settled(session({ handoff: "not_started", launchTry: 1, seriesId: "try-1", launchError: "It timed out." }))).launchError).toBe("It timed out.");
});

it("only a run still under way that had its work was cut off by Kiln's stop", async () => {
  expect((await settled(session({ handoff: "confirmed" }))).interruptedBy).toBe("kiln_stopped");
  expect((await settled(session({ handoff: "confirmed" }), false)).interruptedBy).toBeUndefined();
  expect(await settled(session({ handoff: "confirmed", interruptedBy: "sigint", interruptedAt: "2026-12-18T15:10:00.000Z" }))).toMatchObject({ interruptedBy: "sigint", endedAt: "2026-12-18T15:10:00.000Z" });
});

describe("a series a Kiln stopped in the middle of", () => {
  const link = (sessionId: string) => ({ sessionId, run: 0, reason: "ended_before_began" as const });
  const run = { seriesId: "try-1", launchTry: 1, handoff: "not_started" as const };
  const first = session(run), second = session({ ...run, launchTry: 2 }, { sessionId: "s-2", relaunchOf: link("s-1") }), third = session({ ...run, launchTry: 3 }, { sessionId: "s-3", relaunchOf: link("s-2") });
  const records: Record<string, SessionRecord> = { "s-1": first, "s-2": second, "s-3": third };

  it("finds its first session through the ones its launches made, and no further than the series", () => {
    expect(firstOfSeries(third, "try-1", id => records[id]).sessionId).toBe("s-1");
    expect(firstOfSeries(third, "try-1", id => id === "s-1" ? undefined : records[id]).sessionId).toBe("s-2");
    const later = session({ ...run, seriesId: "try-9" }, { sessionId: "s-4", relaunchOf: link("s-3") });
    expect(firstOfSeries(later, "try-9", id => records[id]).sessionId).toBe("s-4");
  });

  it("goes on with what it was to send only when the saved copy is whole and still its own", () => {
    const state = join(root, "state"); const expected = { executionId: "e", phaseKey: "1", seriesId: "try-1" };
    writePendingLaunch(state, first, { ...expected, cause: "launch", prompt: PROMPT, target: "Phase 1" });
    expect(pendingOf(state, first, expected)?.prompt).toBe(PROMPT);
    for (const other of [{ executionId: "e2" }, { phaseKey: "2" }, { seriesId: "try-9" }]) expect(pendingOf(state, first, { ...expected, ...other })).toBeUndefined();
    expect(pendingOf(state, { ...first, model: "sonnet" }, expected)).toBeUndefined();
    const path = join(dirname(sessionFiles(state, first).events), "pending-launch.json");
    writeFileSync(path, JSON.stringify({ ...readPendingLaunch(state, first), prompt: "Something else." }));
    expect(pendingOf(state, first, expected)).toBeUndefined();
  });
});

it("counts a launch that was sent but whose run was never saved as the try its instruction says, with what it was to send", () => {
  const receipt = { id: "op-2", attempt_id: "try-2", series_id: "series-1", launch_try: 2, updated_at: STARTED } as unknown as Receipt;
  const pending = { cause: "limit_resume", prompt: PROMPT } as unknown as PendingLaunch;
  expect(lostLaunch(receipt, session({}), pending)).toMatchObject({ cause: "limit_resume", launchTry: 2, seriesId: "series-1", handoff: "not_started", endedAt: STARTED, launchError: KILN_STOPPED_FIRST, control: { operationId: "op-2", attemptId: "try-2", promptDigest } });
});

describe("a person's Resume of an audit that Kiln was stopped in (AC-PAGE-01)", () => {
  const audit = (run: Partial<SessionRun>, change: Partial<SessionRecord> = {}) => session({ cause: "person_resume", ...run }, { kind: "delivery_audit", activityId: "d1", ...change } as Partial<SessionRecord>);
  it.each<[SessionRecord["kind"], boolean | "outlived"]>([["delivery_audit", true], ["test_audit", true], ["delivery_audit", "outlived"]])("was interrupted before it was sent anything (%s, %s)", async (kind, cutOff) => {
    const run = await settled(audit({ handoff: "preparing" }, { kind }), cutOff, true);
    expect(run).toMatchObject({ handoff: "not_started", interruptedBy: "kiln_stopped" });
    expect(cutOffUnsent(run)).toBe(true);
  });
  it("was interrupted when its message may have arrived", async () => {
    const run = await settled(audit({ handoff: "send_intent" }, { agentId: "antigravity" }), true, true);
    expect(run).toMatchObject({ handoff: "unconfirmed_cleared", interruptedBy: "kiln_stopped" });
    expect(cutOffUnsent(run)).toBe(false);
  });
  it.each<[string, SessionRecord, boolean | "outlived"]>([
    ["the agent refused it", audit({ handoff: "not_started", launchRefusal: { kind: "reopen", message: "No conversation found" } }), true],
    ["it couldn't be started", audit({ handoff: "not_started", spawnError: { code: "ENOENT", message: "No such file" } }), true],
    ["its end was already recorded", audit({ handoff: "not_started", launchError: "It exited." }), false],
    ["it worked on to its own end after Kiln had gone", audit({ handoff: "confirmed" }), "outlived"],
    ["Kiln reopened it by itself", audit({ handoff: "preparing", cause: "resume" }), true],
  ])("wasn't interrupted when %s", async (_why, record, cutOff) => {
    expect((await settled(record, cutOff, true)).interruptedBy).toBeUndefined();
  });
  it("isn't recorded so for a step with no stopped audit's page, whose page says why the launch failed", async () => {
    expect(await settled(audit({ handoff: "preparing" }))).toMatchObject({ handoff: "not_started", launchError: KILN_STOPPED_FIRST });
    expect((await settled(audit({ handoff: "preparing" }))).interruptedBy).toBeUndefined();
  });
});
