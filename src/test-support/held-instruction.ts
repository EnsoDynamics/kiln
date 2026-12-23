// An instruction whose result Kiln can't tell (Kiln Run It Again, "What is held"), for the tests of
// what a run does while one is held and once Kiln stops waiting for it.

import { expect } from "vitest";
import type { InstructionOrigin } from "../control/held-instruction.js";
import type { Receipt } from "../control/commands.js";
import type { Engine } from "../engine/engine.js";
import { writePrdRecord } from "../state/records.js";

let count = 0;
/**
 * Leaves an instruction as a Kiln that lost track of it part-way does: carried out, with neither
 * its result nor what it did saved, so nothing on disk can say whether it finished.
 *
 *   const held = await holdInstruction(h.engine, h.stateDirectory);  // the person's change of the Audits model
 */
export async function holdInstruction(engine: Engine, stateDirectory: string, { action = "model", inputs = { audits: true, use_default: true }, origin = "command_line" }: { action?: string; inputs?: Record<string, unknown>; origin?: InstructionOrigin } = {}): Promise<Receipt> {
  const command_id = `held-${++count}`;
  const answer = engine.commands.submit({ command_id, execution_id: engine.record.executionId!, status_token: engine.controlView().token, action, inputs }, "caller", false, origin);
  expect(answer.ok, JSON.stringify(answer)).toBe(true);
  await engine.commands.settled(command_id);
  const receipt = engine.commands.all().find(one => one.command_id === command_id)!;
  expect(receipt.state, JSON.stringify(receipt)).toBe("completed");
  Object.assign(receipt, { state: "indeterminate", stage: "applying", outcome: null, reason: "Kiln lost track of it." });
  delete engine.record.controlApplied;
  writePrdRecord(stateDirectory, engine.record);
  engine.commands.checkpoint(receipt);
  return receipt;
}
