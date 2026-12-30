// An instruction cut off part-way by Kiln being killed (Kiln Run It Again AC-HOLD-04, "What the
// saved record proves"): the Kiln started next settles it by what the run's record shows of its
// change, holds only one the record can't answer, and never carries one out again. Real engine,
// real Git and real processes; no paid model calls.

import { randomUUID } from "node:crypto";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import type { Receipt } from "../control/commands.js";
import { readGate } from "../live/gate.js";
import { rememberLocation } from "../state/repository-locations.js";
import type { PrdRecord } from "../state/records.js";
import { createHarness, waitFor, type Harness, type ScenarioSession } from "../test-support/engine-harness.js";
import { ASSUMPTIONS, DESIGN, PHASES, PRD } from "../test-support/fixture-documents.js";
import { leftApplying } from "../test-support/held-instruction.js";
import { killedApplying, recordsOf } from "../test-support/launch-failures.js";
import { gates } from "../test-support/parallel-run.js";
import type { Engine } from "./engine.js";
import { buildSnapshot } from "./snapshot.js";

let h: Harness;
afterEach(async () => { vi.restoreAllMocks(); await h?.cleanup(); });

const asking: ScenarioSession = { actions: [{ result: "Which table?" }, { exit: 0 }] };
const settled = (state: "completed" | "failed", outcome: string) => ({ state, stage: "settled", outcome, reason: state === "completed" ? null : expect.any(String), effects: { session: "not_started", plan: "not_advanced" } });
const NOT_APPLIED = settled("failed", "not_applied");
const COMPLETED = settled("completed", "completed");
const HELD = { state: "indeterminate", stage: "applying", outcome: null };
type Edit = (receipt: Receipt, record: PrdRecord) => void;
/** The mark an earlier Kiln left on any write of the record made while it applied the instruction. */
const marked: Edit = (receipt, record) => { record.controlApplied = { operationId: receipt.id, outcome: "completed" }; };

/** Each instruction as a killed Kiln left it: its inputs, what else its record held, and what the next Kiln makes of it. */
function expectEach(cases: [name: string, action: string, inputs: Record<string, unknown>, edit: Edit | undefined, expected: object][]): void {
  const before = structuredClone(h.engine.record); const calls = h.claudeCalls().length;
  for (const [name, action, inputs, edit, expected] of cases) {
    const receipt = leftApplying(h, action, inputs, (own, record) => {
      // Each starts from the same run, with only its own change to it.
      for (const key of Object.keys(record)) delete (record as unknown as Record<string, unknown>)[key];
      Object.assign(record, structuredClone(before)); edit?.(own, record);
    });
    const label = `${action}: ${name}`;
    expect(receipt, label).toMatchObject(expected);
    const held = expected === HELD;
    expect(h.engine.commands.blocked, label).toBe(held);
    // The page names one it holds, which the person then has Kiln stop waiting for.
    if (held) { expect(buildSnapshot(h.engine).heldInstruction, label).toMatchObject({ receiptId: receipt.id }); expect(h.engine.commands.release(receipt.id, receipt), label).toBe(true); }
  }
  expect(h.claudeCalls()).toHaveLength(calls);
}

it("settles each instruction by what the run's record shows of its change, whatever an earlier Kiln marked, and holds only what it can't answer", async () => {
  h = await createHarness({ sessions: [asking] });
  await h.engine.start({ refinementConfirmed: true }); await h.engine.settled();
  const awake = h.engine.record.settings.keepAwake;
  const at = new Date().toISOString();
  const requested: Edit = (_receipt, record) => { record.pause = { requestedAt: at }; };
  const paused: Edit = (_receipt, record) => { record.pause = { activeSince: at }; };
  const both = (...edits: Edit[]): Edit => (receipt, record) => { for (const edit of edits) edit(receipt, record); };
  const several = { phases_run: "in_parallel", at_most: 3, keep_awake: !awake, test_hardening: false };
  const parallel: Edit = (_receipt, record) => { record.settings.phasesRun = { max: 3 }; };
  const rest: Edit = (_receipt, record) => { record.settings.keepAwake = !awake; record.settings.stepsOff = ["test_hardening"]; };
  const audits = { audits: true, use_default: true };
  const auditsSaved: Edit = (_receipt, record) => { record.settings.modelChoices.audits = "default"; };
  const named = { phase: "2b", agent_id: "claude_code", model: "opus", effort: "high" };
  const chose = (model: string): Edit => (_receipt, record) => { record.settings.modelChoices.phases["2b"] = { agentId: "claude_code", model, effort: "high" }; };
  const ledger = { repository: "acme-labs/ledger", folder: join(h.sandbox.root, "ledger") };
  const asked: Edit = (_receipt, record) => { record.phases["1"]!.stop!.locate = [{ kind: "where", repository: "acme-labs/ledger", searchedFrom: h.sandbox.root, checkouts: [], found: 0 }]; };
  const reviewed = { reviewed_receipt_ids: [randomUUID()], live_target: { executionId: h.engine.record.executionId!, activityId: randomUUID(), activityKey: "1", sessionId: recordsOf(h.engine, "1")[0]!.sessionId, providerSessionId: recordsOf(h.engine, "1")[0]!.sessionId, attemptId: randomUUID() } };

  expectEach([
    ["no pause was saved", "request-pause", {}, undefined, NOT_APPLIED],
    ["no pause was saved, though marked", "request-pause", {}, marked, NOT_APPLIED],
    ["the pause was saved", "request-pause", {}, requested, COMPLETED],
    ["the pause was saved, and the step ended since", "request-pause", {}, paused, COMPLETED],
    ["the pause is still set", "cancel-pause", {}, both(requested, marked), { ...NOT_APPLIED, reason: expect.stringContaining("still set") }],
    ["the run paused first", "cancel-pause", {}, both(paused, marked), { ...NOT_APPLIED, reason: expect.stringContaining("paused before") }],
    ["the pause is gone", "cancel-pause", {}, undefined, COMPLETED],
    ["the run is still paused", "continue", {}, both(paused, marked), NOT_APPLIED],
    ["nothing says it went on", "continue", {}, undefined, NOT_APPLIED],
    ["the pause ended in its own write", "continue", {}, marked, COMPLETED],
    ["nothing was saved", "settings", several, undefined, NOT_APPLIED],
    ["nothing was saved, though marked", "settings", several, marked, NOT_APPLIED],
    ["all was saved", "settings", several, both(parallel, rest, marked), COMPLETED],
    // An earlier Kiln saved them in up to three writes, marking each.
    ["only the first of an earlier Kiln's writes was", "settings", several, both(parallel, marked), HELD],
    ["they are as asked, with nothing to say this did it", "settings", several, both(parallel, rest), HELD],
    ["the choice wasn't saved", "model", audits, undefined, NOT_APPLIED],
    ["the choice was", "model", audits, both(auditsSaved, marked), COMPLETED],
    ["the choice is there, with nothing to say this did it", "model", audits, auditsSaved, HELD],
    ["another model is still chosen", "model", named, chose("sonnet"), NOT_APPLIED],
    ["the named model is chosen, with nothing to say this did it", "model", named, chose("opus"), HELD],
    ["it was also for every PRD on this computer", "model", { stage: "kiln:early", agent_id: "claude_code", model: "opus", effort: "high", remember: true }, undefined, HELD],
    ["an exit asks nothing of the next Kiln", "exit", {}, undefined, NOT_APPLIED],
    ["nor does its cancel", "cancel-exit", {}, undefined, NOT_APPLIED],
    ["its question is still open", "locate-repository", ledger, asked, NOT_APPLIED],
    ["its question was answered in its own write", "locate-repository", ledger, (receipt, record) => { record.controlApplied = { operationId: receipt.id, outcome: "located" }; }, settled("completed", "located")],
    ["no merge names it", "merge", { via: "command_line" }, undefined, NOT_APPLIED],
    ["the merge it opened names it", "merge", { via: "command_line" }, (receipt, record) => { record.afterDelivery = { merge: { operationId: receipt.id, requestedAt: at, via: "command_line", pullRequests: [], pressHeads: [] }, pullRequests: [] }; }, settled("completed", "merge_started")],
    ["its reviewed messages are kept, and nothing was sent", "carry-on", reviewed, undefined, settled("failed", "hand_back_not_started")],
    ["it reviewed none, and nothing was sent", "carry-on", {}, undefined, settled("failed", "dispatch_not_started")],
  ]);
  // The folder was remembered before the question was closed: the plan stop is still to check.
  rememberLocation(h.env, ledger.repository, ledger.folder, new Date());
  expectEach([["the folder was remembered with its question still open", "locate-repository", ledger, asked, HELD]]);
});

it("settles an instruction given at a requirements review by where the requirements side is, and starts no build that was cut off", async () => {
  const folder = "count-boxes"; const dir = `docs/prds/${folder}`; const [name, phase] = Object.entries(PHASES)[0]!;
  const report = (next: object, milestones: string[], ran: string) => ({ result: `\`\`\`kiln-report\n${JSON.stringify({ kilnReport: 1, ran: [{ skill: ran, title: ran }], finished: true, next, milestones: milestones.map(one => ({ name: one, by: "this_session" })), prdDirectory: dir })}\n\`\`\`` });
  const write = (path: string, content: string) => ({ write: { path: `${dir}/${path}`, content } });
  h = await createHarness({ sourceBrief: "# Count boxes\n", folder, sessions: [
    { actions: [write(`${folder}-prd.md`, PRD), write("technical-design.md", DESIGN), write(`${folder}-technical-design-overview.html`, "<h1>Overview</h1>"), write(`${folder}-assumptions.md`, ASSUMPTIONS), write(name, phase), { commit: "requirements" },
      report({ kind: "build", skill: "build", title: "build", reaches: [] }, ["prd_refined", "design_ready", "requirements_finished"], "phase-split"), { exit: 0 }] },
    { actions: [write(`${folder}-stakeholder-review.html`, "<h1>Final review</h1>"), { commit: "review" }, report({ kind: "requirements", skill: "phase-split", title: "phase-split", reaches: [] }, ["review_made"], "stakeholder-review-package"), { exit: 0 }] },
  ] });
  expect(await h.engine.start()).toMatchObject({ ok: true });
  await waitFor(() => h.engine.reviewStop === "final", 60_000); await h.engine.settled();
  const at = (where: "early_review" | "stages" | "closed", outcome?: string): Edit => (receipt, record) => { record.requirements!.phase = where; if (outcome) record.controlApplied = { operationId: receipt.id, outcome }; };
  const text = "Staff need the date too."; const build = { refinement_confirmed: true };
  const base = { repository: "acme/api", base_branch: "main" }; const answer = { repository: "acme/api", folder: h.sandbox.root };
  const based = (branch: string): Edit => (_receipt, record) => { record.requirements!.repositories = [{ name: "api", address: "acme/api" }]; record.settings.bases = { api: branch }; };
  expectEach([
    ["the run is still at the early review", "continue", {}, at("early_review"), NOT_APPLIED],
    ["the run is still at the early review, though marked", "continue", {}, at("early_review", "completed"), NOT_APPLIED],
    ["the run went on in its own write", "continue", {}, at("stages", "advanced"), { ...settled("completed", "advanced"), effects: { session: "not_started", plan: "advanced" } }],
    ["the run is still at the final review", "start-build", build, marked, NOT_APPLIED],
    ["the requirements side is closed", "start-build", build, at("closed"), COMPLETED],
    ["a saved message names it", "feedback", { text }, (receipt, record) => { record.requirements!.feedback.push({ id: "m-1", text, at: new Date().toISOString(), state: "waiting", operationId: receipt.id }); }, settled("completed", "feedback_sent")],
    ["no message names it", "feedback", { text }, marked, NOT_APPLIED],
    // Another instruction may be applied while the check after a choice or an answer runs, and its mark replaces this one's.
    ["the base branch was saved", "settings", base, based("main"), COMPLETED],
    ["another base branch is saved", "settings", base, based("develop"), NOT_APPLIED],
    ["no answer was remembered", "locate-repository", answer, undefined, NOT_APPLIED],
    ["the answer was remembered", "locate-repository", answer, () => { rememberLocation(h.env, answer.repository, answer.folder, new Date()); }, settled("completed", "located")],
  ]);

  // Continue says it went on in the write that ends the early review, or the pause.
  const from = async (change: (record: PrdRecord) => void) => { change(h.engine.record); h.engine["save"](); await h.engine.refreshAgents(); };
  await from(record => { record.requirements!.phase = "early_review"; });
  expect(await killedApplying(h, "continue", {}, "saved")).toMatchObject({ state: "completed", outcome: "advanced" });
  await from(record => { record.pause = { activeSince: new Date().toISOString() }; });
  expect(await killedApplying(h, "continue", {}, "saved")).toMatchObject({ state: "completed", outcome: "completed" });
  await from(record => { record.requirements!.phase = "final_review"; });

  // Cut off as they began, neither is carried out by the next Kiln, which takes the same one again.
  expect(await killedApplying(h, "feedback", { text }, "begun")).toMatchObject(NOT_APPLIED);
  expect(h.engine.record.requirements!.feedback).toEqual([]);
  await h.engine.refreshAgents();
  expect(await killedApplying(h, "start-build", build, "begun")).toMatchObject(NOT_APPLIED);
  expect(await h.engine.prepare()).toEqual({ ok: true });
  await h.engine.decide({ review: true }); await h.engine.settled();
  expect(h.engine.reviewStop).toBe("final"); expect(h.engine.commands.blocked).toBe(false);
  expect(h.claudeCalls()).toHaveLength(2);
});

it("saves settings given together in one write that says so, and no other write says an instruction was applied", async () => {
  h = await createHarness({ sessions: [asking] });
  await h.engine.start({ refinementConfirmed: true }); await h.engine.settled();
  const awake = h.engine.record.settings.keepAwake; const calls = h.claudeCalls().length;
  const several = { phases_run: "in_parallel", at_most: 3, keep_awake: !awake, delivery_audit_loops: 4, test_hardening: false };
  expect(await killedApplying(h, "settings", several, "begun")).toMatchObject(NOT_APPLIED);
  expect(h.engine.record.settings).toMatchObject({ keepAwake: awake }); expect(h.engine.record.settings.phasesRun).toBeUndefined();

  // Another phase's write lands while this one is applied, and Kiln is killed before it saves its own change.
  const { changeSettings } = h.engine;
  vi.spyOn(h.engine, "changeSettings").mockImplementation(function (this: void, ...given: Parameters<Engine["changeSettings"]>) { h.engine["save"](); return changeSettings.apply(h.engine, given); });
  const beside = await killedApplying(h, "settings", several, "saved");
  expect(h.engine.record.controlApplied?.operationId).not.toBe(beside.id);
  expect(beside).toMatchObject(NOT_APPLIED);
  expect(h.engine.record.settings).toMatchObject({ keepAwake: awake });

  expect(await killedApplying(h, "settings", several, "saved")).toMatchObject(COMPLETED);
  expect(h.engine.record.settings).toMatchObject({ phasesRun: { max: 3 }, keepAwake: !awake, auditLoops: { deliveryLimit: 4 }, stepsOff: ["test_hardening"] });
  // Loop limits and steps with no other setting are saved together too, and a model choice in a write of its own.
  expect(await killedApplying(h, "settings", { delivery_audit_loops: 5, test_hardening: true }, "saved")).toMatchObject(COMPLETED);
  expect(h.engine.record.settings).toMatchObject({ auditLoops: { deliveryLimit: 5 } }); expect(h.engine.record.settings.stepsOff).toBeUndefined();
  expect(await killedApplying(h, "model", { audits: true, use_default: true }, "saved")).toMatchObject(COMPLETED);
  expect(h.engine.commands.blocked).toBe(false);
  expect(h.claudeCalls()).toHaveLength(calls);
});

it.skipIf(process.platform !== "darwin")("settles a Pause now cut off before the session was asked, and holds one whose gate it can't read", async () => {
  h = await createHarness({ sessions: [] });
  h.env.KILN_STANDIN_VERSION = "2.1.311";
  const gate = gates(h);
  writeFileSync(h.scenarioPath, JSON.stringify({ sessions: [{ actions: [{ touch: `${gate.path("one")}.here` }, { waitForFile: gate.path("one") }, { result: "Done." }, { exit: 0 }] }] }));
  await h.engine.start({ refinementConfirmed: true });
  await gate.reached("one");
  await waitFor(() => h.engine.controlView().controls.find(one => one.name === "take-over")!.available);
  const target = h.engine.liveTarget()!;
  expect(await killedApplying(h, "take-over", { target }, "begun")).toMatchObject({ ...NOT_APPLIED, reason: expect.stringContaining("wasn't asked to pause") });
  expect(h.engine.commands.blocked).toBe(false);
  const { gateDirectory } = recordsOf(h.engine, "1")[0]!.runs[0]!.live!;
  expect(readGate(gateDirectory).held).toBeUndefined();
  expect(h.engine.record.liveControl).toBeUndefined();

  writeFileSync(join(gateDirectory, "gate.json"), "{");
  expect(leftApplying(h, "take-over", { target })).toMatchObject(HELD);
  expect(h.engine.commands.blocked).toBe(true);
});
