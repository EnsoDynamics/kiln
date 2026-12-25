// The Models tab's rows whose work is over (Kiln Follow Your Run UI AC-MODELS-04; technical design
// "Rows That Are Over"): which rows no work can use any more, and the choices saved when each came
// to that, which the row shows from then on. No Node imports, so the page can use the types.

import type { FallbackUse, FamilyChoice, ModelMode } from "./model-defaults.js";
import { DEFAULTS_ROWS, type DefaultsRow } from "./model-rows.js";
import type { Thresholds } from "./thresholds.js";

/** One row's choices when it became over. Under One for everything that is the one model, with no fallback. */
export interface RowOver { first: FamilyChoice; fallbacks: FamilyChoice[]; at: string; /** Kept while the session that closes the row was being launched: the row isn't over until that session runs. */ launching?: true }
/** How models were picked once every row was over. */
export interface AllOver { mode: ModelMode; oneModel: FamilyChoice; use: FallbackUse; thresholds: Thresholds; at: string }
export interface ModelRowsOver { rows: Partial<Record<DefaultsRow, RowOver>>; all?: AllOver }

/** The choices in force, as a row that becomes over saves them. */
export interface ChoicesInForce {
  mode: ModelMode;
  oneModel: FamilyChoice;
  rows: Record<DefaultsRow, { first: FamilyChoice; fallbacks: FamilyChoice[] }>;
  use: FallbackUse;
  thresholds: Thresholds;
}

/** What decides whether a row is over, each read from the record. */
export interface RowsOverMoments {
  /** The build has started, the run started from finished documents, or it goes on after an earlier run. */
  requirementsOver: boolean;
  buildOver: boolean;
  /** The latest preflight reported ready or was marked done, or the build is over, and going on would run no other. */
  preflightOver: boolean;
  mergeStarted: boolean;
}

/**
 * The rows no work that can still run would use, in the table's own keys.
 *
 *   rowsOver({ requirementsOver: true, buildOver: false, preflightOver: true, mergeStarted: false })  // ["preflight", "requirements", "refining_design"]
 */
export function rowsOver(moments: RowsOverMoments): DefaultsRow[] {
  const over: Record<DefaultsRow, boolean> = {
    requirements: moments.requirementsOver, refining_design: moments.requirementsOver,
    demanding: moments.buildOver, standard: moments.buildOver, mechanical: moments.buildOver, audits: moments.buildOver,
    preflight: moments.preflightOver, pull_request: moments.mergeStarted,
  };
  return DEFAULTS_ROWS.filter(row => over[row]);
}

/**
 * The saved choices brought to the rows now over: a row that became over takes the choices in
 * force, one that opened again loses its own, and one already over keeps what it had.
 *
 *   savedRowsOver(undefined, ["preflight"], inForce, now)  // { rows: { preflight: { first, fallbacks, at: now } } }
 */
export function savedRowsOver(saved: ModelRowsOver | undefined, over: readonly DefaultsRow[], inForce: ChoicesInForce, at: string): ModelRowsOver | undefined {
  const rows = Object.fromEntries(over.map(row => [row, saved?.rows[row] ?? { ...shownChoices(inForce, row), at }])) as ModelRowsOver["rows"];
  const every = DEFAULTS_ROWS.every(row => over.includes(row));
  if (!over.length) return undefined;
  return { rows, ...(every ? { all: saved?.all ?? { mode: inForce.mode, oneModel: inForce.oneModel, use: inForce.use, thresholds: inForce.thresholds, at } } : {}) };
}

/** The choices a row's work would run on now. */
export function shownChoices(inForce: ChoicesInForce, row: DefaultsRow): Omit<RowOver, "at"> {
  return inForce.mode === "one_model" ? { first: inForce.oneModel, fallbacks: [] } : { first: inForce.rows[row].first, fallbacks: inForce.rows[row].fallbacks };
}

/** What a run that goes on after an earlier one starts with: the two Requirements rows' saved choices. */
export function carriedRowsOver(saved: ModelRowsOver | undefined): ModelRowsOver | undefined {
  const { requirements, refining_design } = saved?.rows ?? {};
  return requirements || refining_design ? { rows: { ...(requirements ? { requirements } : {}), ...(refining_design ? { refining_design } : {}) } } : undefined;
}

export function assertRowsOver(value: unknown): void {
  if (value === undefined) return;
  const v = value as Partial<ModelRowsOver>;
  const choice = (one: unknown) => typeof (one as { agentId?: unknown } | undefined)?.agentId === "string";
  const rowOk = ([row, one]: [string, RowOver | undefined]) => DEFAULTS_ROWS.includes(row as DefaultsRow) && choice(one?.first) && Array.isArray(one?.fallbacks) && one.fallbacks.every(choice) && Number.isFinite(Date.parse(one.at));
  if (!v || typeof v !== "object" || typeof v.rows !== "object" || !v.rows || !Object.entries(v.rows).every(rowOk) || v.all !== undefined && (!["recommended", "one_model"].includes(v.all.mode) || !choice(v.all.oneModel) || !Number.isFinite(Date.parse(v.all.at)))) throw new Error("Malformed choices of the Models rows that are over.");
}
