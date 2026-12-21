// The actions Antigravity CLI asked permission for and Kiln refused, on the stop a person and a
// caller read (Kiln Antigravity CLI AC-RUN-03; technical design, "The refusal record"): the
// snapshot's needsYou.refusedActions and the control API's stop.refusedActions, for any stop but
// a preflight's, with the controller running and stopped.
//
// Each stop here is reached through the engine against real Git with the stand-in claude; the
// refusals are then written into that session's saved runs, as an Antigravity CLI run records
// them. What a run records is proved with the session driver; the page's block is in
// view/src/screens/antigravity-refused-actions-screens.test.ts.

import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as auditAdmission from "../audit/admission.js";
import { AuditRefusal } from "../audit/contracts.js";
import { auditKey } from "../audit/workflow.js";
import { readWork } from "../control/private-state.js";
import { cacheSnapshot, inspectionSnapshot, statusProjection } from "../control/projection.js";
import { writeSessionRecord, type RefusedAction } from "../state/records.js";
import { stateRoot } from "../state/state-files.js";
import { startFixtureController } from "../test-support/controller-server.js";
import { createHarness, landingSession, pullRequestSession, type Harness, type ScenarioSession } from "../test-support/engine-harness.js";
import { git } from "../test-support/git-repositories.js";
import type { LocalServer } from "../server/local-server.js";
import { readPlanAt, recordedPlan } from "./plan-reading.js";
import { buildSnapshot } from "./snapshot.js";

let harness: Harness | undefined; let server: LocalServer | undefined; let release: (() => void) | undefined;
afterEach(async () => { vi.restoreAllMocks(); await server?.close(); server = undefined; release?.(); release = undefined; await harness?.cleanup(); harness = undefined; });

const PUSH: RefusedAction = { tool: "run_command", action: "git push origin prd/customer-returns", at: "2026-12-17T15:31:02Z" };
const CONFIG: RefusedAction = { tool: "write_file", action: "write_file ~/.gitconfig", at: "2026-12-17T15:40:00Z" };

/** Writes the refusals into the latest run of the activity's saved session, as an Antigravity CLI run records them. */
function recordRefusals(h: Harness, key: string, refusals: RefusedAction[]): void {
  const session = h.engine.latestSession(key)!;
  session.agentId = "antigravity";
  session.antigravity = { family: "gemini-neon", base: "gemini-4-neon", group: "gemini", skills: [] };
  session.runs.at(-1)!.antigravity = { refusals, followUps: refusals.length, commands: [], processOwner: "owner-1" };
  writeSessionRecord(h.stateDirectory, session);
}

const pageStop = (h: Harness) => buildSnapshot(h.engine).needsYou!;
/** The control API's stop details with the controller running, then with it stopped: from what the controller last saved of the page, or with none of that, from the saved session itself. */
const apiStops = (h: Harness) => [statusProjection(readWork(stateRoot(h.env), h.stateDirectory), h.engine), statusProjection(readWork(stateRoot(h.env), h.stateDirectory))].map(answer => answer.stop as { reason: string; refusedActions?: RefusedAction[] });

/** A phase session that closes and commits its work, then ends without pushing: Kiln stops on Pushed. */
const unpushedSession = (): ScenarioSession => ({
  actions: [{ skill: "enso-method:implement-from-requirements" }, { write: { path: "src/intake.txt", content: "intake\n" } }, { close: true }, { commit: "feat: intake" }, { result: "Done; the push was refused here." }, { exit: 0 }],
});

describe("the refused actions on a stop (AC-RUN-03)", () => {
  it("names them on a phase's stop, on the page and in the control API, and nothing when none was refused", async () => {
    harness = await createHarness({ sessions: [unpushedSession(), landingSession("src/credit.txt")] });
    const h = harness;
    await h.engine.start({ refinementConfirmed: true });
    await h.engine.settled();
    expect(h.engine.record.phases["1"]!.stop!.kind).toBe("done_check");

    // Nothing refused: no field at all, on the page or for a caller.
    expect(pageStop(h)).not.toHaveProperty("refusedActions");
    for (const stop of apiStops(h)) { expect(stop.reason).toBe("done_check"); expect(stop).not.toHaveProperty("refusedActions"); }

    recordRefusals(h, "1", [PUSH, CONFIG]);
    expect(pageStop(h).refusedActions).toEqual([PUSH, CONFIG]);
    const [live, saved] = apiStops(h);
    expect(live!.refusedActions).toEqual([PUSH, CONFIG]);
    expect(saved!.refusedActions).toEqual([PUSH, CONFIG]);
    // The next `kiln run` reads the same from the saved session.
    expect(buildSnapshot(h.reopenFromDisk()).needsYou!.refusedActions).toEqual([PUSH, CONFIG]);
  });

  it("names them on an audit's stop", async () => {
    const files = {
      "proof-prd.md": "# PRD: Audit value\n\n## Acceptance Criteria\n- [ ] **AC-PROOF-01 — Return value.** The exported function returns 42.\n",
      "technical-design.md": "# Design\nExport value from value.mjs. Test using node value.test.mjs.\n",
      "phase-1-value.md": "# Phase 1: Return value\n\n**Closed:** 2026-10-24\n\n## Acceptance criteria covered\nAC-PROOF-01\n\n## Phase dependencies\nNone.\n",
      "value.mjs": "export const value = () => 42;\n",
      "value.test.mjs": "import {value} from './value.mjs'; import assert from 'node:assert/strict'; assert.equal(value(),42);\n",
    };
    const sessions = [pullRequestSession()];
    harness = await createHarness({ folder: "proof", files, sessions, auditCycles: true });
    const h = harness;
    h.useGithubOrigin();
    writeFileSync(join(h.repository, ".gitignore"), ".proof/\n"); git(h.sandbox, h.repository, "add", "--", ".gitignore"); git(h.sandbox, h.repository, "commit", "-m", "test(audit): ignore transient requests"); git(h.sandbox, h.repository, "push", "origin", "develop");
    writeFileSync(h.scenarioPath, JSON.stringify({ sessions, auditSessions: [{ actions: [{ auditReport: { noReport: true } }, { result: "Audit ended." }, { exit: 0 }] }] }));
    const hosted = await startFixtureController({ engine: h.engine, folderName: "proof", featureName: "Audit value", token: h.engine.record.token });
    server = hosted.server; release = hosted.release;
    // The audit ends with nothing Kiln can accept, so it stops for a person.
    vi.spyOn(auditAdmission, "submitAudit").mockRejectedValue(new AuditRefusal("evidence_unavailable", "The audit's evidence could not be read.", 503));
    await h.engine.start({ refinementConfirmed: true });
    await h.engine.settled();
    const key = auditKey(h.engine.record.completionAudits!.activities.at(-1)!);
    expect(buildSnapshot(h.engine)).toMatchObject({ feature: { state: "needs_you" }, needsYou: { phaseId: key } });
    expect(pageStop(h)).not.toHaveProperty("refusedActions");

    recordRefusals(h, key, [PUSH]);
    expect(pageStop(h).refusedActions).toEqual([PUSH]);
    // This run has a controller, which saves what the page shows for a caller to read once it stops; save it again now the session holds the refusal.
    cacheSnapshot(h.engine, inspectionSnapshot(h.engine));
    for (const stop of apiStops(h)) expect(stop.refusedActions).toEqual([PUSH]);
  });

  it("never names them on a preflight's stop", async () => {
    const report = "Preflight: 1 item needs you\n\n1. The cloud sign-in expires in 8 hours. Run `aws sso login --profile app-dev`.";
    const sessions = [landingSession("src/one.txt")];
    harness = await createHarness({ sessions, preflight: true });
    const h = harness;
    writeFileSync(h.scenarioPath, JSON.stringify({ sessions, preflightSessions: [{ actions: [{ skill: "enso-method:build-preflight" }, { result: report }, { exit: 0 }] }] }));
    // `kiln run` passes Start the plan Documents found showed, which Start saves; the harness's engine has none.
    const read = readPlanAt(h.repository, "docs/prds/customer-returns");
    if (read.ok) h.engine.record.plan = recordedPlan(read.plan);
    await h.engine.start({ refinementConfirmed: true });
    await h.engine.settled();
    const key = h.engine.preflightStopKey()!;
    expect(key).toMatch(/^preflight-/);

    // A refused action doesn't override a preflight's report, and its stop shows the report's items alone.
    recordRefusals(h, key, [PUSH]);
    expect(h.engine.latestSession(key)!.runs.at(-1)!.antigravity!.refusals).toEqual([PUSH]);
    const stop = pageStop(h);
    expect(stop).toMatchObject({ kind: "preflight", preflight: { headline: "Preflight: 1 item needs you" } });
    expect(stop).not.toHaveProperty("refusedActions");
    const stops = apiStops(h);
    for (const one of stops) { expect(one.reason).toBe("preflight"); expect(one).not.toHaveProperty("refusedActions"); }
    // With the controller stopped the saved session was read, refusal and all, and is known to be a preflight's.
    expect(stops[1]).toMatchObject({ message_complete: true });
    expect(h.engine.latestSession(key)!.kind).toBe("preflight");
  });
});
