export type ParallelMaximum = 2 | 3;
export type PhasesRunChoice = "one_at_a_time" | "in_parallel";
export type PhasesRunSetting = { max: ParallelMaximum };
export type PhasesRunChange = { choice?: PhasesRunChoice; atMost?: ParallelMaximum };
export type PhasesRunView = { choice: "one_at_a_time" } | { choice: "in_parallel"; atMost: ParallelMaximum };

export function isParallelMaximum(value: unknown): value is ParallelMaximum {
  return value === 2 || value === 3;
}

export function phasesRunOf(setting: PhasesRunSetting | undefined): PhasesRunView {
  return setting === undefined ? { choice: "one_at_a_time" } : { choice: "in_parallel", atMost: setting.max };
}

export function phasesRunChangeProblem(change: { choice?: unknown; atMost?: unknown }): string | undefined {
  const { choice, atMost } = change;
  if (choice === undefined && atMost === undefined) return "Set choice, atMost, or both.";
  if (choice !== undefined && choice !== "one_at_a_time" && choice !== "in_parallel") return "Phases run takes one_at_a_time or in_parallel.";
  if (atMost !== undefined && !isParallelMaximum(atMost)) return "The number of phases at once is 2 or 3.";
  if (choice === "one_at_a_time" && atMost !== undefined) return "Only more than one phase at once takes a number.";
  return undefined;
}
