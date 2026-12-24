// Every place a run says that something is working (Kiln Run It Again, "One predicate"), for the
// tests of what is shown while nothing runs.

import { statusProjection } from "../control/projection.js";
import { readWork } from "../control/private-state.js";
import { runLine } from "../control/run-line.js";
import { buildSnapshot } from "../engine/snapshot.js";
import { stateRoot } from "../state/state-files.js";
import type { Harness } from "./engine-harness.js";

/**
 * What the page, the home's line and `kiln status` say is working now, each named by where it says
 * so. A run with nothing running for it, and Kiln at no step of its own, says none.
 *
 *   saidWorking(h)  // ["row merge", "after delivery merge", "kiln status merge"]
 */
export function saidWorking(h: Pick<Harness, "engine" | "env" | "stateDirectory">): string[] {
  const { engine } = h;
  const view = buildSnapshot(engine); const line = runLine(engine, view);
  const status = statusProjection(readWork(stateRoot(h.env), h.stateDirectory), engine);
  const working = (state: string | undefined) => state === "running" || state === "implementing" || state === "working" || state === "pausing";
  const named = (where: string, rows: readonly { id: string; state: string | undefined }[] = []) => rows.filter(row => working(row.state)).map(row => `${where} ${row.id}`);
  return [
    ...named("row", [...view.phases, ...view.activities ?? []]),
    ...named("requirements row", view.requirements?.rows.map(row => ({ id: row.key, state: row.state }))),
    ...named("card", view.inProgress?.map(card => ({ id: card.phaseId, state: card.state }))),
    ...named("header of", view.inProgress?.map(card => ({ id: card.phaseId, state: card.headerState }))),
    ...named("after delivery", [{ id: "merge", state: view.afterDelivery?.merge?.state }, { id: "plan push", state: view.afterDelivery?.planPush?.state }]),
    ...named("kiln status", (status.progress as { key: string; state: string }[]).map(row => ({ id: row.key, state: row.state }))),
    ...(view.current ? [`current ${view.current.phaseId}`] : []),
    ...(line.working || line.going_on ? [`line ${(line.doing ?? line.going_on)?.text}`] : []),
  ];
}
