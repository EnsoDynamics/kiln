/**
 * The takeover record (Kiln Parallel Phases, "Data Models"): a hold per activity in place of one,
 * and the run's Pause now beside them. Each hold is admitted, stopped, cancelled and handed back
 * on its own; the run pause holds the run until a hand-back of any phase or its Cancel.
 *
 *   const control = migrateLiveControl({ version: 1, revision: 3, takeover: hold });
 *   // { version: 2, revision: 3, holds: { [hold.target.activityKey]: hold } }
 *   setHold(record, hold); holdOn(record, "3"); dropHold(record, "3");
 */
import { validLiveTarget, type TakeoverHold } from "./target.js";

/** The run's Pause now: the instruction that wrote it, the phases it held, and those it lets finish. */
export interface RunPause {
  operationId: string;
  instructionId: string;
  requestedAt: string;
  /** The phases the run wrote a hold on, fixed when the instruction was admitted. */
  held: string[];
  /** The running phases whose agent can't take a hold, as on Codex, with why: each finishes its phase. */
  finishing: { phase: string; reason: string }[];
}

export interface LiveControl {
  version: 2;
  revision: number;
  holds: Record<string, TakeoverHold>;
  run?: RunPause;
}

interface Holder { liveControl?: LiveControl | undefined }

/** Version 1's one hold becomes the one entry of `holds`; version 2 is read as it is. */
export function migrateLiveControl(raw: unknown): LiveControl | undefined {
  if (raw === undefined) return undefined;
  const old = raw as { version?: number; revision?: number; takeover?: TakeoverHold };
  if (old.version === 1 && old.takeover?.target) return { version: 2, revision: old.revision ?? 1, holds: { [old.takeover.target.activityKey]: old.takeover } };
  return raw as LiveControl;
}

/** Whether a saved takeover record can be trusted: every hold names this execution's attempt, and the run pause is whole. */
export function liveControlProblem(control: LiveControl, executionId: string | undefined): string | undefined {
  const malformed = "Malformed takeover authority; no effects authorized.";
  if (control.version !== 2 || !Number.isSafeInteger(control.revision) || !control.holds || typeof control.holds !== "object" || Array.isArray(control.holds)) return malformed;
  for (const [key, hold] of Object.entries(control.holds)) {
    if (!validLiveTarget(hold?.target) || hold.target.activityKey !== key || hold.target.executionId !== executionId || !hold.operationId || !hold.instructionId || !Number.isFinite(Date.parse(hold.requestedAt)) || !["pending", "released"].includes(hold.state)) return malformed;
  }
  const run = control.run;
  if (run && (typeof run.operationId !== "string" || !run.operationId || typeof run.instructionId !== "string" || !run.instructionId || !Number.isFinite(Date.parse(run.requestedAt)) || !Array.isArray(run.held) || !run.held.every(key => typeof key === "string") || !Array.isArray(run.finishing) || !run.finishing.every(one => typeof one?.phase === "string" && typeof one.reason === "string"))) return malformed;
  return undefined;
}

export const holdOn = (holder: Holder, key: string | undefined): TakeoverHold | undefined => key === undefined ? undefined : holder.liveControl?.holds[key];

/** Every hold, oldest request first. */
export const allHolds = (holder: Holder): TakeoverHold[] => Object.values(holder.liveControl?.holds ?? {}).sort((a, b) => a.requestedAt.localeCompare(b.requestedAt));

/** A Pause now hold, not a delivery recovery, on the activity. */
export const pauseHoldOn = (holder: Holder, key: string | undefined): TakeoverHold | undefined => { const hold = holdOn(holder, key); return hold && hold.kind !== "delivery_recovery" ? hold : undefined; };

export function setHold(holder: Holder, hold: TakeoverHold): void {
  holder.liveControl ??= { version: 2, revision: 1, holds: {} };
  holder.liveControl.holds[hold.target.activityKey] = hold;
}

/** Removes the activity's hold; the record goes once no hold and no run pause is left. */
export function dropHold(holder: Holder, key: string): void {
  if (!holder.liveControl) return;
  delete holder.liveControl.holds[key];
  tidy(holder);
}

/** Ends the run's Pause now. The holds it wrote stay, each with its own Resume. */
export function endRunPause(holder: Holder): void {
  if (!holder.liveControl?.run) return;
  delete holder.liveControl.run;
  tidy(holder);
}

function tidy(holder: Holder): void {
  if (holder.liveControl && !Object.keys(holder.liveControl.holds).length && !holder.liveControl.run) delete holder.liveControl;
}

/** "3", "3 and 4", "3, 4 and 5". */
export function listed(items: readonly string[]): string {
  return items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`;
}
