import type { Snapshot } from "../engine/snapshot.js";
import type { History } from "./history.js";
import { recentSavedOutput } from "./logs.js";
import { deadlineCheck, type SavedWork } from "./private-state.js";
import { errorFact, type ControlError } from "./result.js";
import { stepLabel } from "../state/records.js";

export interface ActivityObservation {
  observed_at: string | null;
  description: string | null;
  fragment?: unknown;
}

/** Dated saved facts survive clearing the current view at pause/completion. Reads never migrate. */
export function latestActivity(work: SavedWork, history: History, view?: Snapshot, retained?: ActivityObservation, deadline = Date.now() + 5000, only?: string): { activity: ActivityObservation; errors: ControlError[] } {
  let activity: ActivityObservation = { observed_at: null, description: null };
  const errors = [...history.errors];
  const observe = (at: string | undefined | null, description: string | null, fragment?: unknown) => {
    if (at && Number.isFinite(Date.parse(at)) && (!activity.observed_at || Date.parse(at) >= Date.parse(activity.observed_at))) activity = { observed_at: at, description, ...(fragment ? { fragment } : {}) };
  };
  const record = work.record;
  // `only`: one phase in progress's own activity, as its report beside the others gives it (Kiln Parallel Phases AC-CLI-01).
  if (only === undefined) observe(record.startedAt, "Run started.");
  observe(retained?.observed_at, retained?.description ?? null, retained?.fragment);
  for (let index = 0; index < history.sessions.length; index++) {
    if (Date.now() > deadline) { errors.push(errorFact("state_unavailable", "Remaining session activity was not scanned because the read deadline expired.")); break; }
    const { phase, id, record: session } = history.sessions[index]!;
    if (only !== undefined && phase !== only) continue;
    for (const run of session.runs) {
      observe(run.startedAt, "Session attempt started.");
      observe(run.endedAt, run.result?.text ?? "Session attempt ended.");
      observe(run.interruptedAt, "Session attempt interrupted.");
    }
    for (const step of session.steps) observe(step.startedAt, `${session.kind === "phase" ? stepLabel(step.name, record.phases[phase]?.parallel?.startedAt !== undefined) : step.name} started.`);
    observe(session.lastSkill?.at, session.lastSkill ? `${session.lastSkill.name} skill started.` : null);
    try {
      deadlineCheck(deadline);
      for (const line of recentSavedOutput(work, phase, id, 1, deadline)) observe(line.at, line.text, line.fragment);
    } catch { errors.push(errorFact("state_unavailable", `Latest saved output for ${phase}/${id} is unavailable.`)); }
  }
  observe(view?.current?.seenInSession?.at, view?.current?.seenInSession?.text ?? null);
  observe(view?.current?.latestLine?.at, view?.current?.latestLine?.text ?? null);
  for (const [key, facts] of Object.entries(record.phases)) {
    if (only !== undefined && key !== only) continue;
    observe(facts.doneAt, "Activity completed.");
    observe(facts.stop?.at, "Activity needs you.");
    observe(facts.wait?.since, "Waiting for usage.");
  }
  if (only !== undefined) return { activity, errors };
  observe(record.pause.activeSince, "Run paused.");
  observe(record.completedAt, "Run completed.");
  return { activity, errors };
}
