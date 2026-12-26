// What Kiln says about an instruction it can't tell the result of (Kiln Run It Again AC-HOLD-03):
// where it came from, for receipts saved by any Kiln, and the lines a terminal and a refusal carry.

import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Instruction, Receipt } from "./commands.js";
import { givenWords, heldBy, heldRefusal, heldText, instructionWords, originOf } from "./held-instruction.js";

const AT = new Date(2026, 9, 17, 12, 4).toISOString();
beforeEach(() => { vi.useFakeTimers({ now: new Date(2026, 9, 17, 16, 0) }); });
afterEach(() => { vi.useRealTimers(); });
const receipt = (instruction: Partial<Instruction>, more: Partial<Receipt> = {}) => ({ id: "receipt-1", accepted_at: AT, ...more, instruction: { action: "model", inputs: { audits: true, use_default: true }, ...instruction } }) as Receipt;

it("gives an instruction saved before origins were recorded the one its own inputs name, and otherwise source unknown", () => {
  expect(originOf(receipt({}, { origin: "kiln" }))).toBe("kiln");
  expect(originOf(receipt({ action: "merge", inputs: { via: "browser" } }))).toBe("browser");
  expect(originOf(receipt({ action: "exit", inputs: { via: "command_line" } }))).toBe("command_line");
  expect(originOf(receipt({}))).toBe("unknown");
});

it("says where and when it was given, with a Mark complete's name beside the command line", () => {
  const given = (origin: Receipt["origin"], inputs = {}) => givenWords(heldBy(receipt({ action: "waive-and-advance", inputs }, origin ? { origin } : {})));
  expect(given("browser")).toBe("given from this run’s page at 12:04 PM");
  expect(given("command_line", { by: "Alex" })).toBe("given from the command line (Alex) at 12:04 PM");
  expect(given("kiln")).toBe("started by Kiln at 12:04 PM");
  expect(given(undefined)).toBe("given at 12:04 PM, source unknown");
  expect(heldRefusal(receipt({}, { origin: "command_line" }))).toContain("“Change the Audits model” finished (given from the command line at 12:04 PM)");
  // Once that day is over, a refusal or kiln status names it.
  vi.setSystemTime(new Date(2026, 9, 18, 9, 0));
  expect(given("command_line")).toBe("given from the command line on Oct 17 at 12:04 PM");
});

it("says how the wait ends: stop waiting for it, or its process ending when one may still be carrying it out", () => {
  expect(heldRefusal(receipt({}))).toContain("Stop waiting for it, on the run’s page or with kiln stop-waiting");
  const behind = heldRefusal(receipt({}), "Process 4242 may still be running.");
  expect(behind).toContain("Process 4242 may still be running. Kiln settles this instruction by itself once that process has ended.");
  expect(behind).not.toContain("kiln stop-waiting");
});

it("names the model or the phase an instruction was for, and leaves out a step that is no phase", () => {
  expect(instructionWords({ action: "model", inputs: { phase: "2b", use_default: true } }).label).toBe("Change Phase 2b’s model");
  expect(instructionWords({ action: "resume", inputs: {}, phase: "2b" }).label).toBe("Resume for Phase 2b");
  expect(instructionWords({ action: "resume", inputs: {}, phase: "pr" }).label).toBe("Resume");
  // Run again reads as the button that was pressed (AC-PAGE-03).
  expect(instructionWords({ action: "run-audit-again", inputs: {} }, JSON.stringify({ audit: { kind: "test_audit" } }))).toEqual({ label: "Run the test audit again", whether: "a session started" });
  expect(heldRefusal(receipt({ action: "run-audit-again", inputs: {} }, { target: JSON.stringify({ audit: { kind: "delivery_audit" } }) }))).toContain("“Run the delivery audit again” finished");
});

it("says in kiln status what can be done about it: stop waiting, why not, or the next start when no Kiln is running", () => {
  const held_instruction = heldBy(receipt({}, { origin: "browser" }));
  const status = (more: Record<string, unknown>) => heldText({ controller: "reachable", held_instruction, controls: [], ...more });
  expect(status({ controls: [{ name: "stop-waiting", available: true, reason: null }] })).toMatch(/^Held instruction: model, given from this run’s page at 12:04 PM\..+kiln stop-waiting records it as not finished/);
  const alone = status({ controls: [{ name: "stop-waiting", available: false, reason: "Process 4242 may still be running." }] });
  expect(alone).toContain("Process 4242 may still be running. kiln exit still works.");
  expect(alone).not.toContain("kiln stop-waiting");
  expect(status({ controller: "stopped" })).toContain("The next kiln run settles it if it can.");
  expect(status({ held_instruction: null, check_failed: { reason: "The plan could not be read." } })).toBe("Could not check the run: The plan could not be read. kiln check-again reads it again; nothing starts until that succeeds.");
  expect(status({ held_instruction: null, check_failed: null })).toBeUndefined();
});
