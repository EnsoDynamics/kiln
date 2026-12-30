/**
 * The audit loops on the command line (Kiln Deliver When Audit Loops Run Out AC-CHOICE-01,
 * AC-STOP-05): the `kiln settings` loop flags as control inputs, and the lines `kiln status`
 * prints for where the run is and each kind's loops against its limit in force.
 *
 *   loopSettingInputs({ "test-audit-loops": "5" })   // { test_audit_loops: 5 }
 *   auditLoopsText(view)
 *   // "Delivery audit loop 2 · max 4\nAudit loops: delivery 2 (max 4) · test 0 (max 4)"
 */
import { ControlFailure } from "./result.js";
import type { AuditLoopsView } from "../engine/loop-view.js";
import { loopCountLine, positionText } from "../audit/audit-names.js";

export type { AuditLoopsView };

/** Every `kiln settings` flag that changes a setting; any one makes the command a changing one. */
export const SETTING_FLAGS = ["repository", "base-branch", "phases-run", "at-most", "keep-awake", "resume-after-usage-limit", "wait-at-early-review", "delivery-audit-loops", "test-audit-loops", "deliverable-review", "test-hardening", "refactor-pass", "save-as-defaults", "back-to-defaults"];

/** The optional step flags of `kiln settings`, each on or off (Kiln Optional Implementation Steps AC-BOT-01). */
export const STEP_FLAGS = { "deliverable-review": "deliverable_review", "test-hardening": "test_hardening", "refactor-pass": "refactor_pass" } as const;

/** A loop limit from the command line: a whole number of 0 or more, 0 skipping that audit, never clamped. */
export function loopCount(value: string | true | string[] | undefined, flag: string): number {
  const count = typeof value === "string" && /^(0|[1-9]\d*)$/.test(value) ? Number(value) : NaN;
  if (!Number.isSafeInteger(count)) throw new ControlFailure("invalid_input", `${flag} takes a whole number of 0 or more.`, 2);
  return count;
}

/** The `settings` control inputs for the step flags given, true for on; empty when none is. */
export function stepSettingInputs(flags: Record<string, string | true | string[]>): Record<string, boolean> {
  const inputs: Record<string, boolean> = {};
  for (const [flag, input] of Object.entries(STEP_FLAGS)) if (flags[flag] !== undefined) inputs[input] = flags[flag] === "on";
  return inputs;
}

/** The `settings` control inputs for the loop flags given; empty when none is. */
export function loopSettingInputs(flags: Record<string, string | true | string[]>): Record<string, unknown> {
  const inputs: Record<string, unknown> = {};
  if (flags["delivery-audit-loops"] !== undefined) inputs.delivery_audit_loops = loopCount(flags["delivery-audit-loops"], "--delivery-audit-loops");
  if (flags["test-audit-loops"] !== undefined) inputs.test_audit_loops = loopCount(flags["test-audit-loops"], "--test-audit-loops");
  return inputs;
}

/** Said once the pull request's session has started, when a change to either limit is refused (Kiln Follow Your Run UI AC-SETTINGS-01). */
export const LIMITS_SET = "The limits are set for this run, because the pull request’s session has started. Once Kiln offers new phases, a change is for the run those start.";

/** The position line, when the run is in its closing audits, then the loop counts; nothing marks a last loop. */
export function auditLoopsText(view: AuditLoopsView | null | undefined): string | undefined {
  if (!view) return undefined;
  const lines: string[] = [];
  if (view.position) lines.push(positionText(view.position));
  lines.push(loopCountLine(view));
  if (view.frozen) lines.push(LIMITS_SET);
  return lines.join("\n");
}

/** The optional steps' names in `kiln status` and `kiln settings`, as the settings list them. */
const STEP_TITLES: Record<string, string> = { deliverable_review: "Deliverable review", test_hardening: "Test hardening", refactor_pass: "Refactor pass" };

/**
 * `kiln settings`' line for the optional steps (Kiln Optional Implementation Steps AC-BOT-01).
 *
 *   stepsSettingLine({ deliverable_review: true, test_hardening: false, refactor_pass: true })
 *   // "Extra steps in each phase: Deliverable review on · Test hardening off · Refactor pass on"
 */
export function stepsSettingLine(on: Record<string, boolean>): string {
  return `Extra steps in each phase: ${Object.keys(STEP_TITLES).map(step => `${STEP_TITLES[step]} ${on[step] === false ? "off" : "on"}`).join(" · ")}`;
}

/**
 * `kiln status`' lines for what the page shows of the optional steps (AC-BOT-02): the steps that
 * are off, the current phase's steps when one is skipped or ran though asked to skip, and each
 * plan row's line. Undefined when there is nothing to say.
 *
 *   optionalStepsText({ optional_steps: { test_hardening: "off", … }, plan_models: [{ id: "2", skips: { line: "Skipping test hardening" } }] })
 *   // "Optional steps off: Test hardening\nPhase 2: Skipping test hardening"
 */
export function optionalStepsText(answer: { optional_steps?: unknown; steps?: unknown; plan_models?: unknown }): string | undefined {
  const lines: string[] = [];
  const off = Object.entries((answer.optional_steps ?? {}) as Record<string, string>).filter(([, state]) => state === "off").map(([step]) => STEP_TITLES[step] ?? step);
  if (off.length) lines.push(`Optional steps off: ${off.join(", ")}`);
  const steps = (answer.steps ?? []) as { name: string; state: string; asked_to_skip?: boolean }[];
  if (steps.some(step => step.state === "skipped" || step.asked_to_skip)) lines.push(`Steps: ${steps.map(step => step.state === "skipped" ? `${step.name} skipped` : step.asked_to_skip ? `${step.name} ${step.state}, asked to skip` : `${step.name} ${step.state}`).join(" · ")}`);
  for (const row of (answer.plan_models ?? []) as { id: string; kind?: string; title?: string; skips?: { line: string } | null; skipped_by_limit?: boolean }[]) {
    if (row.skips) lines.push(`Phase ${row.id}: ${row.skips.line}`);
    if (row.skipped_by_limit) lines.push(`${row.title}: skipped for this PRD (max 0)`);
  }
  return lines.length ? lines.join("\n") : undefined;
}
