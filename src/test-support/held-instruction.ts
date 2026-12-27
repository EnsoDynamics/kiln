// An instruction whose result Kiln can't tell (Kiln Run It Again, "What is held"), for the tests of
// what a run does while one is held and once Kiln stops waiting for it.

import { createHash, randomUUID } from "node:crypto";
import { expect } from "vitest";
import type { InstructionOrigin } from "../control/held-instruction.js";
import { validateInstruction, type Receipt } from "../control/commands.js";
import type { Engine } from "../engine/engine.js";
import { buildSnapshot } from "../engine/snapshot.js";
import { readPrdRecord, writePrdRecord, type PrdRecord } from "../state/records.js";
import { waitFor, type Harness } from "./engine-harness.js";
import { saidWorking } from "./working-marks.js";

let count = 0;
/**
 * Leaves an instruction as a Kiln that lost track of it part-way does: carried out, with neither
 * its result nor what it did saved, so nothing on disk can say whether it finished.
 *
 * `fixed` takes a setting the run no longer lets change, whose answer is lost just the same.
 *
 *   const held = await holdInstruction(h.engine, h.stateDirectory);  // the person's change of the Audits model
 */
export async function holdInstruction(engine: Engine, stateDirectory: string, { action = "model", inputs = { audits: true, use_default: true }, origin = "command_line", fixed = false }: { action?: string; inputs?: Record<string, unknown>; origin?: InstructionOrigin; fixed?: boolean } = {}): Promise<Receipt> {
  // A session can reach its script's gate before Kiln has settled its launch, which refuses any other instruction meanwhile.
  await waitFor(() => !engine.commands.writing);
  const command_id = `held-${++count}`;
  const answer = engine.commands.submit({ command_id, execution_id: engine.record.executionId!, status_token: engine.controlView().token, action, inputs }, "caller", false, origin);
  expect(answer.ok, JSON.stringify(answer)).toBe(true);
  await engine.commands.settled(command_id);
  const receipt = engine.commands.all().find(one => one.command_id === command_id)!;
  if (!(fixed && receipt.outcome === "setting_fixed")) expect(receipt.state, JSON.stringify(receipt)).toBe("completed");
  Object.assign(receipt, { state: "indeterminate", stage: "applying", outcome: null, reason: "Kiln lost track of it." });
  delete engine.record.controlApplied;
  writePrdRecord(stateDirectory, engine.record);
  engine.commands.checkpoint(receipt);
  return receipt;
}

/**
 * Saves an instruction as a Kiln killed while it applied it does, with no process and nothing of its
 * change saved, then has the Kiln started next, now `h.engine`, read it: that instruction as it
 * settled it. `edit` changes the rest of what was saved first. Cheaper than `killedApplying`, for
 * what a restarted Kiln makes of a saved record.
 *
 *   const pause = leftApplying(h, "request-pause", {});  // state "failed", outcome "not_applied"
 */
export function leftApplying(h: Harness, action: string, inputs: Record<string, unknown>, edit?: (receipt: Receipt, record: PrdRecord) => void): Receipt {
  const command_id = `left-applying-${++count}`; const at = new Date().toISOString();
  const execution_id = h.engine.record.executionId!;
  const instruction = validateInstruction({ command_id, execution_id, status_token: h.engine.controlView().token, action, inputs: structuredClone(inputs) }, true);
  const receipt: Receipt = {
    source: "caller", origin: "command_line", version: 1, sequence: Math.max(0, ...h.engine.commands.all().map(one => one.sequence)) + 1, id: randomUUID(), command_id, execution_id,
    digest: createHash("sha256").update(JSON.stringify(instruction)).digest("hex"), instruction, target: h.engine.controlView().target, accepted_at: at, updated_at: at,
    state: "in_progress", stage: "applying", outcome: null, reason: null, effects: { reply: "not_applicable", session: "not_started", plan: "not_advanced" }, reply_text: null, acknowledged_by: null,
  };
  h.engine.commands.checkpoint(receipt);
  const record = readPrdRecord(h.stateDirectory)!;
  edit?.(receipt, record);
  writePrdRecord(h.stateDirectory, record);
  return h.reopenFromDisk().commands.all().find(one => one.command_id === command_id)!;
}

/** An instruction any run answers, a finished one too, and that leaves its settings as they were: once new phases are accepted, that they are fixed. */
const unchanged = (engine: Engine) => ({ action: "settings", inputs: { keep_awake: engine.record.settings.keepAwake }, fixed: true });

/** Has the run lose track of one instruction, then stops waiting for it as the page does (Kiln Run It Again AC-HOLD-03). */
export async function stopWaitingFor(engine: Engine, stateDirectory: string): Promise<void> {
  await release(engine, await holdInstruction(engine, stateDirectory, unchanged(engine)));
}

async function release(engine: Engine, held: Receipt): Promise<void> {
  const answer = engine.commands.submit({ command_id: `${held.command_id}-released`, execution_id: engine.record.executionId!, status_token: engine.controlView().token, action: "stop-waiting", inputs: {} }, "caller", false, "browser");
  expect(answer.ok, JSON.stringify(answer)).toBe(true);
  await engine.commands.settled(`${held.command_id}-released`);
  await engine.settled();
  expect(engine.commands.all().find(one => one.id === held.id)).toMatchObject({ state: "failed", outcome: "not_finished" });
}

/**
 * Has a run that waits at its restart review lose track of an instruction, then starts Kiln on it
 * again: what it left unfinished reads as interrupted, and nothing says it works, while that
 * instruction is held or once Kiln stops waiting for it, which brings the review back (Kiln Run It
 * Again AC-LIVE-02, AC-HOLD-03).
 */
export async function heldAcrossRestart(h: Harness): Promise<void> {
  const { activityKey } = buildSnapshot(h.engine).restartReview!;
  expect(saidWorking(h)).toEqual([]);
  const held = await holdInstruction(h.engine, h.stateDirectory, unchanged(h.engine));
  await h.engine.stop("sigint");
  h.reopenFromDisk(); await h.engine.refreshAgents();
  expect(await h.engine.prepare()).toEqual({ ok: true });
  await h.engine.decide({ review: true }); await h.engine.settled();
  const page = buildSnapshot(h.engine);
  expect(page).toMatchObject({ heldInstruction: { receiptId: held.id } }); expect(page.restartReview).toBeUndefined();
  expect(saidWorking(h)).toEqual([]);
  const rows = [...page.activities ?? page.phases, ...(page.requirements?.rows ?? []).map(row => ({ ...row, id: `req-${row.activityId}` }))];
  expect(rows.find(row => row.id === activityKey)).toMatchObject({ state: "next", interrupted: true });
  await release(h.engine, held);
  expect(buildSnapshot(h.engine)).toMatchObject({ restartReview: { activityKey } });
  expect(saidWorking(h)).toEqual([]);
}
