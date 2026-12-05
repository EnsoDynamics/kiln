// Kiln Home Status and Navigation AC-BILL-05 and AC-BILL-06, as Phase 8 completes them: the
// Audits row before Start, and each planned audit row during a run, say where every choice stands
// for the audit it serves, so a choice the test audit would skip never reads as used; and a row
// that lists a skipped choice states its reason once, whatever the fallback policy. Driven through
// the engine against real Git, the stand-in claude and its real skill listing.

import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createHarness, landingSession, pullRequestSession, waitFor, type Harness } from "../test-support/engine-harness.js";
import { prdDirectoryFiles } from "../test-support/fixture-documents.js";
import { writeSettings } from "../test-support/model-choices.js";
import { readPlanAt, recordedPlan } from "./plan-reading.js";
import { buildSnapshot, type PhaseView } from "./snapshot.js";

let harness: Harness | undefined;
afterEach(async () => { await harness?.cleanup(); harness = undefined; });

const TEST_AUDIT_SKILL = "Enable exactly one test-audit skill for Claude Code.";

async function fixture(sessions = [landingSession("src/one.txt"), pullRequestSession()]): Promise<Harness> {
  harness = await createHarness({ sessions, files: prdDirectoryFiles() });
  const h = harness;
  const read = readPlanAt(h.repository, "docs/prds/customer-returns");
  if (!read.ok) throw new Error(read.problem);
  h.engine.record.plan = recordedPlan(read.plan);
  h.engine.modelChoicesChanged();
  await refreshed(h);
  return h;
}

async function refreshed(h: Harness): Promise<void> {
  await h.engine.refreshAgents();
  await waitFor(() => !h.engine.readers.claude_code.state.pending);
}

/** A second test-audit skill on Claude Code, so the test audit can't resolve its skill there while the delivery audit still can. */
async function twoTestAuditSkills(h: Harness): Promise<void> {
  const directory = join(h.sandbox.root, "claude-config", "skills", "enso-method:test-audit");
  mkdirSync(directory, { recursive: true });
  writeFileSync(join(directory, "SKILL.md"), "---\nname: enso-method:test-audit\n---\n");
  await refreshed(h);
  expect(h.engine.readers.claude_code.state.auditSkills).toEqual({ delivery_audit: true, test_audit: false });
}

const standings = (choices: { slot: number; standing: string }[] | undefined) => (choices ?? []).map(choice => [choice.slot, choice.standing]);

describe("the audit rows say where each choice stands for the test audit too (AC-BILL-05)", () => {
  it("never shows a choice the test audit would skip as used on the Audits row before Start", async () => {
    const h = await fixture();
    expect(standings(buildSnapshot(h.engine).settings.models.audits.choices)).toEqual([[0, "used"]]);
    await twoTestAuditSkills(h);
    const audits = buildSnapshot(h.engine).settings.models.audits;
    expect(standings(audits.choices)).toEqual([[0, "skipped"]]);
    expect(audits.choices![0]!.why).toBe(`For the test audit: ${TEST_AUDIT_SKILL} The delivery audit would use it.`);
    // Stated once: on the choice, not again as the row's problem.
    expect(audits.problem ?? "").not.toContain("test-audit skill");
  });

  it("reads each planned audit row during a run for its own audit's skill", async () => {
    const h = await fixture([{ actions: [{ result: "I think this is done." }] }, landingSession("src/one.txt"), pullRequestSession()]);
    expect(await h.engine.start({ refinementConfirmed: true })).toEqual({ ok: true });
    await h.engine.settled();
    expect(h.engine.stoppedPhaseKey()).toBe("1");
    await twoTestAuditSkills(h);
    const snapshot = buildSnapshot(h.engine);
    const planned = (id: string): PhaseView => snapshot.phases.concat(snapshot.activities ?? []).find(one => one.id === id)!;
    expect(standings(planned("planned-delivery-audit").model?.choices)).toEqual([[0, "used"]]);
    const test = planned("planned-test-audit").model!;
    expect(standings(test.choices)).toEqual([[0, "skipped"]]);
    expect(test.choices![0]!.why).toBe(TEST_AUDIT_SKILL);
    expect(test.problem ?? "").not.toContain("test-audit skill");
    // The Audits line in the run's settings serves both audits and says so for each.
    expect(snapshot.settings.models.audits.choices![0]).toMatchObject({ standing: "skipped", why: `For the test audit: ${TEST_AUDIT_SKILL} The delivery audit would use it.` });
  });
});

describe("a row that lists a skipped choice states its reason once, outside the fallback for everything (AC-BILL-06)", () => {
  it("drops the row's problem when its first choice is listed as skipped with the reason", async () => {
    const h = await fixture();
    // Codex isn't installed on the fixture computer: a Standard row whose first choice is Codex can't use it.
    writeSettings(h.env, { rows: { standard: { first: { agentId: "codex", family: "sol", effort: "high" }, fallback: { agentId: "claude_code", family: "opus", effort: "high" } } } });
    h.engine.modelChoicesChanged();
    const model = buildSnapshot(h.engine).phases.find(phase => phase.id === "3")!.model!;
    expect(model.choices![0]).toMatchObject({ slot: 0, standing: "skipped", why: expect.stringContaining("Codex is not on PATH.") });
    expect(model.problem).toBeUndefined();
  });
});
