// The kinds of work a model is chosen for, as every surface names and groups them (Kiln Follow
// Your Run UI AC-MODELS-01). The keys are the ones saved files hold; `kiln model-defaults` keeps
// its own row names. No Node imports, so the page draws the table from the same lists.

export type DefaultsRow = "demanding" | "standard" | "mechanical" | "audits" | "preflight" | "pull_request" | "requirements" | "refining_design";
export const DEFAULTS_ROWS: DefaultsRow[] = ["demanding", "standard", "mechanical", "audits", "preflight", "pull_request", "requirements", "refining_design"];
/** What a PRD's Models tab holds: a choice for each kind of work, and how they are picked. */
export const MODELS_KEYS = [...DEFAULTS_ROWS, "mode", "one_model", "fallback", "thresholds"] as const;
export type ModelsKey = (typeof MODELS_KEYS)[number];
/** The rows as the table, the stops and the refusals name them. */
export const ROW_NAMES: Record<DefaultsRow, string> = { demanding: "Demanding", standard: "Standard", mechanical: "Mechanical", audits: "Audits", preflight: "Preflight", pull_request: "Final pull request", requirements: "Requirements stages", refining_design: "Refining the design" };

/** What is beneath each row's name: when the work runs, or what it is. */
export const ROW_HELP: Record<DefaultsRow, string> = {
  requirements: "PRD, design and both reviews", refining_design: "Until it is ready to build",
  demanding: "Hard, or costly if wrong", standard: "Most phases", mechanical: "Repeats what is already built",
  preflight: "Access check before phase 1", audits: "Delivery audit and test audit", pull_request: "Opening and merging it",
};

/** The table's three groups and their rows, in order. */
export const MODEL_GROUPS: readonly { name: string; help?: string; rows: readonly DefaultsRow[] }[] = [
  { name: "Requirements", rows: ["requirements", "refining_design"] },
  { name: "Building the phases", help: "Each phase is planned as one of these three", rows: ["demanding", "standard", "mechanical"] },
  { name: "Checks and delivery", rows: ["preflight", "audits", "pull_request"] },
];

/** A row's places, in order. */
export const POSITION_NAMES = ["First choice", "Fallback 1", "Fallback 2"] as const;
