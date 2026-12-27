// The Settings tab's rows (Kiln Follow Your Run UI AC-SETTINGS-01, AC-DEFAULTS-01 to 04; technical
// design "Settings" and "The Person's Defaults"): each row's value, whether it can change and why
// not, and what counts as different from the person's saved settings. The engine reads the facts and
// refuses by this function; the page draws it. No Node imports: the page uses the names and words.

import type { AuditLoopSettings } from "../state/audit-loops.js";
import type { OptionalStep } from "../state/optional-steps.js";
import type { PhasesRunView } from "../state/phases-run.js";
import type { SavedSettings } from "../state/settings-defaults.js";

/** The rows in the PRD's order. */
export const SETTING_ROWS = ["early_review", "final_review", "pull_request", "phases_at_once", "extra_steps", "early_merges", "delivery_audit_loops", "test_audit_loops", "resume_after_usage_limit", "keep_awake", "branch"] as const;
export type SettingRowKey = (typeof SETTING_ROWS)[number];
/** The rows a person's defaults can hold (AC-DEFAULTS-04 lists the rest). */
export const SAVABLE_ROWS = ["early_review", "phases_at_once", "delivery_audit_loops", "test_audit_loops", "resume_after_usage_limit", "keep_awake"] as const;
export type SavableRowKey = (typeof SAVABLE_ROWS)[number];

export const SETTING_ROW_NAMES: Record<SettingRowKey, string> = {
  early_review: "Early stakeholder review", final_review: "Final stakeholder review", pull_request: "Final pull request",
  phases_at_once: "How many phases to build at once", extra_steps: "Extra steps in each phase", early_merges: "Allow early merges",
  delivery_audit_loops: "Max delivery audit loops", test_audit_loops: "Max test audit loops",
  resume_after_usage_limit: "Resume after a usage limit", keep_awake: "Keep this computer awake", branch: "Branch",
};

/** The PRD's settings the rows are read from. */
export interface SettingValues {
  waitAtEarlyReview: boolean;
  autoMerge: boolean;
  /** Merge automatically is for the run the offered new phases start, never for the finished one. */
  autoMergeNextRun?: true;
  phasesRun: PhasesRunView;
  stepsOff: readonly OptionalStep[];
  earlyMerges: boolean;
  auditLoops: AuditLoopSettings;
  resumeAfterUsageLimit: boolean;
  keepAwake: boolean;
}

/** Where the requirements stand: done before Kiln's run, or where this run is with its two reviews. */
export type RequirementsStanding =
  | { before: true; /** An earlier run of Kiln's on the same PRD did them, so they read Done, not Done before Kiln. */ byKiln?: true }
  | { before?: undefined; refined: boolean; /** `working`: feedback is being worked in; `refreshing`: the review is made again after Recheck the documents; `before`: a person did it by hand before Kiln's run; `stops_again` and `refreshes_again`: its feedback sent the PRD back to an earlier stage, and Kiln stops at it again or only refreshes it. */ early: "ahead" | "stops_again" | "refreshes_again" | "here" | "working" | "refreshing" | "before" | "passed"; final: "ahead" | "here" | "working" | "refreshing" | "done" };

/** The moments the rows turn on, each read from the record (technical design, "Rows and When They Can Change"). */
export interface SettingMoments {
  requirements: RequirementsStanding;
  runStarted: boolean;
  /** The session that opens the final pull request has started, or the run completed without one. */
  buildOver: boolean;
  /** Its session's done check passed, or the run completed without one. */
  pullRequestOpen: boolean;
  mergeStarted: boolean;
  /** Every pull request of the run is merged, or the run completed with none. */
  merged: boolean;
  /** Merge automatically was on and Kiln left the merge to the person. */
  mergeHeld?: true;
  /** Kiln is launching the session a moment waits for: its rows are closed until the launch ends. */
  launching?: "pull_request" | "merge";
  /** The merge Kiln goes on to waits because Kiln exits first. */
  mergeWaitsForExit?: true;
  /** A finished run's offer of new phases: open to the person, or accepted and being started. */
  newPhases?: "offered" | "accepted";
  /** Those new phases have branches to start from, so the offer has the **Start from** control. */
  startFrom?: true;
  /** A Start that failed partway had already set a repository up: the branch and its folders are fixed, and with `bases` every base too. */
  branchFixed?: "names" | "bases";
  /** At the final review, and while its feedback is worked in, something in the list of repositories is still open: a base branch, a question about a checkout, a branch name to free or the offer to bring the branch up to date (Kiln Start the Build Repositories AC-LIST-02, AC-HOLD-02, AC-TAKEN-02, AC-SETUP-04). */
  repositoriesOpen?: true;
  /** Kiln is setting the run up: nothing changes until it is done. */
  settingUp?: boolean;
  /** Keep this computer awake isn't shown on a cloud server. */
  cloud?: boolean;
  /** The loops of each audit already run in this execution: the lowest its limit can be set to. */
  loopFloor: { delivery: number; test: number };
}

export interface SettingRowView {
  endedBy?: { label?: string; branch: string };
  key: SettingRowKey;
  /** `true` and `false` for a switch or a review's wait, a number for an audit limit, the phases at once as 1, 2 or 3, the steps that are off for the extra steps; none for Branch and the final review. */
  value?: boolean | number | readonly OptionalStep[];
  /** What the row offers, in order; an audit limit has only its lowest. */
  choices?: readonly (boolean | number | OptionalStep)[];
  minimum?: number;
  canChange: boolean;
  /** Why it can't change, as the row shows it; on the Branch row that can change, why its branch and folders can't. */
  reason?: string;
  /** The mark beside the reason: a person for something waiting for them, a check for something done. */
  mark?: "person" | "done";
}

/** What every row says once the offer of new phases was accepted, and while Kiln sets a run up: neither says what was chosen. */
export const NEW_PHASES_ACCEPTED = "Set until the new phases start";
export const SETTING_RUN_UP = "Kiln is setting the run up";
/** What the Branch row says of the branch and folders a Start that failed partway had already made. */
export const BRANCH_MADE = "Set when Kiln made the branch";
/** When a repository's base branch was set, as its row says it; `session`: with the repository, which a requirements session added. */
export const BASE_SET = { run_start: "Set when the run started", build_start: "Set when you pressed Start the build", session: "Set when a session added it" } as const;
export type BaseSet = keyof typeof BASE_SET;
/** What the Final pull request row says while the merge waits for Kiln to exit first. */
export const MERGE_AFTER_EXIT = "The merge waits until Kiln is opened again";
/** What decides the branch of the new phases: the offer's own control, or without one nothing but the base. */
export const BRANCH_BY_START_FROM = "Start from, beside the new phases, decides it";
export const BRANCH_CUT_FROM_BASE = "The new phases start on a new branch from the base";
/** What the rows a launch closes say until it ends, on both tabs. */
export const LAUNCHING: Record<NonNullable<SettingMoments["launching"]>, string> = { pull_request: "The final pull request is starting", merge: "The merge is starting" };
const STEPS: readonly OptionalStep[] = ["deliverable_review", "test_hardening", "refactor_pass"];

/** Whether the run the rows are about merges automatically: a finished run doesn't once its offer of new phases is gone. */
const mergesAutomatically = (values: SettingValues, moments: SettingMoments): boolean => values.autoMerge && (!values.autoMergeNextRun || moments.newPhases !== undefined);

/**
 * Every row in the PRD's order. The rows of work that is over say so and stay in their place.
 *
 *   settingRows(values, moments).find(row => row.key === "phases_at_once")  // { key: "phases_at_once", value: 1, choices: [1, 2, 3], canChange: true }
 */
export function settingRows(values: SettingValues, moments: SettingMoments): SettingRowView[] {
  const { requirements, newPhases: offer } = moments;
  const autoMerge = mergesAutomatically(values, moments);
  const done = (reason: string): Pick<SettingRowView, "canChange" | "reason" | "mark"> => ({ canChange: false, reason, mark: "done" });
  const person = (reason: string): Pick<SettingRowView, "canChange" | "reason" | "mark"> => ({ canChange: false, reason, mark: "person" });
  const fixed = (reason: string): Pick<SettingRowView, "canChange" | "reason" | "mark"> => ({ canChange: false, reason });
  // An accepted offer fixes every row until the run it starts; while one is open the rows are judged for that run.
  const open = (otherwise: () => Pick<SettingRowView, "canChange" | "reason" | "mark"> | undefined): Pick<SettingRowView, "canChange" | "reason" | "mark"> =>
    offer === "accepted" ? fixed(NEW_PHASES_ACCEPTED) : offer === "offered" ? { canChange: true } : otherwise() ?? { canChange: true };
  const build = () => open(() => moments.buildOver ? done("Done") : moments.launching === "pull_request" ? fixed(LAUNCHING.pull_request) : undefined);
  const running = () => open(() => moments.mergeStarted ? fixed("Set when the merge started") : moments.launching === "merge" ? fixed(LAUNCHING.merge) : undefined);

  const early = (): Pick<SettingRowView, "canChange" | "reason" | "mark"> => {
    if (requirements.before) return done(requirements.byKiln ? "Done" : "Done before Kiln");
    if (requirements.early === "before") return done("Done before Kiln");
    if (requirements.early === "here") return person("Waiting for you now");
    if (requirements.early === "working") return person("Working your feedback in");
    if (requirements.early === "refreshing") return person("Refreshing the review");
    if (requirements.early === "stops_again") return person("Waits for you again after your feedback");
    if (requirements.early === "refreshes_again") return fixed("Carries on without you");
    if (requirements.early === "passed") return done(values.waitAtEarlyReview ? "Done" : "Carried on without you");
    if (requirements.refined) return values.waitAtEarlyReview ? person("Waits for you after this stage") : fixed("Carries on without you");
    return { canChange: true };
  };
  const final = (): Pick<SettingRowView, "canChange" | "reason" | "mark"> => requirements.before ? done(requirements.byKiln ? "Done" : "Done before Kiln")
    : { ahead: () => person("Always waits for you"), here: () => person("Waiting for you now"), working: () => person("Working your feedback in"), refreshing: () => person("Refreshing the review"), done: () => done("Done") }[requirements.final]();
  // Under Merge automatically Kiln goes straight on to the merge, unless it left it to the person.
  const pull = () => open(() => moments.mergeStarted || moments.launching === "merge" ? done("Done")
    : moments.mergeWaitsForExit ? fixed(MERGE_AFTER_EXIT)
    : moments.pullRequestOpen ? autoMerge && !moments.mergeHeld ? fixed(LAUNCHING.merge) : person("Waiting for you now") : undefined);
  const loop = (key: "delivery_audit_loops" | "test_audit_loops", value: number, floor: number): SettingRowView => ({ key, value, minimum: offer === "offered" ? 0 : floor, ...build() });

  const rows: SettingRowView[] = [
    { key: "early_review", value: values.waitAtEarlyReview, choices: [true, false], ...early() },
    { key: "final_review", ...final() },
    { key: "pull_request", value: autoMerge, choices: [false, true], ...pull() },
    { key: "phases_at_once", value: atOnce(values.phasesRun), choices: [1, 2, 3], ...build() },
    { key: "extra_steps", value: values.stepsOff, choices: STEPS, ...build() },
    // The offer asks for any early merge its phases need, so the row waits for them to start.
    { key: "early_merges", value: offer ? false : values.earlyMerges, choices: [true, false], ...(offer === "offered" ? fixed("Off until the new phases have started") : build()) },
    loop("delivery_audit_loops", values.auditLoops.deliveryLimit, moments.loopFloor.delivery),
    loop("test_audit_loops", values.auditLoops.testLimit, moments.loopFloor.test),
    { key: "resume_after_usage_limit", value: values.resumeAfterUsageLimit, choices: [true, false], ...running() },
    ...(moments.cloud ? [] : [{ key: "keep_awake" as const, value: values.keepAwake, choices: [true, false] as const, ...running() }]),
    { key: "branch", ...(offer ? fixed(moments.startFrom ? BRANCH_BY_START_FROM : BRANCH_CUT_FROM_BASE) : moments.runStarted ? moments.repositoriesOpen ? { canChange: true, reason: BASE_SET.run_start } : fixed(BASE_SET.run_start) : moments.branchFixed === "bases" ? fixed(BRANCH_MADE) : { canChange: true, ...(moments.branchFixed ? { reason: BRANCH_MADE } : {}) }) },
  ];
  return moments.settingUp ? rows.map(row => row.canChange ? { ...row, ...fixed(SETTING_RUN_UP) } : row) : rows;
}

/** Phases at once as the one number the control shows. */
export const atOnce = (phasesRun: PhasesRunView): 1 | 2 | 3 => phasesRun.choice === "in_parallel" ? phasesRun.atMost : 1;

/** One savable row's value. */
export function savableValue(values: Pick<SettingValues, "waitAtEarlyReview" | "phasesRun" | "auditLoops" | "resumeAfterUsageLimit" | "keepAwake">, key: SavableRowKey): boolean | number {
  switch (key) {
    case "early_review": return values.waitAtEarlyReview;
    case "phases_at_once": return atOnce(values.phasesRun);
    case "delivery_audit_loops": return values.auditLoops.deliveryLimit;
    case "test_audit_loops": return values.auditLoops.testLimit;
    case "resume_after_usage_limit": return values.resumeAfterUsageLimit;
    case "keep_awake": return values.keepAwake;
  }
}

const isLoops = (key: SavableRowKey): boolean => key === "delivery_audit_loops" || key === "test_audit_loops";

/**
 * The rows that count as different from the saved settings (technical design, "What counts as
 * different"): one that can still change when its value isn't the saved one; one that can't only
 * when the person changed it on this PRD. An audit limit of 0 is kept on its PRD and never counts.
 *
 *   differentSettings(values, saved, rows, [])  // ["phases_at_once"]
 */
export function differentSettings(values: SettingValues, saved: SavedSettings, rows: readonly SettingRowView[], changedHere: readonly SavableRowKey[]): SavableRowKey[] {
  return SAVABLE_ROWS.filter(key => {
    const row = rows.find(one => one.key === key);
    if (!row) return false;
    const value = savableValue(values, key);
    if (isLoops(key) && value === 0 || value === savableValue(saved, key)) return false;
    return row.canChange || changedHere.includes(key);
  });
}

/** How a tab stands (technical design, "The Line at the Top of a Tab"). */
export interface TabStanding {
  standing: "defaults" | "own" | "closed";
  /** Whether what the merge uses is fixed too. */
  mergeStarted: boolean;
  /** Save as my defaults and Go back to my defaults, each while it applies. */
  canSave: boolean;
  canGoBack: boolean;
}

/** Whether nothing the merge uses can change any more, as the line says it: it has started or is being launched, or the new phases that follow it were accepted. */
export const mergeFixed = (moments: Pick<SettingMoments, "mergeStarted" | "launching" | "newPhases">): boolean => moments.mergeStarted || moments.launching === "merge" || moments.newPhases === "accepted";

/**
 * How the Settings tab stands. `own` also covers the settings no default holds, when one isn't as
 * every new PRD starts; the two buttons follow only what can be saved. Branch never counts.
 */
export function settingsStanding(values: SettingValues, moments: SettingMoments, different: readonly SavableRowKey[]): TabStanding {
  const offered = moments.newPhases === "offered";
  const closed = moments.pullRequestOpen && !offered;
  const own = different.length > 0 || mergesAutomatically(values, moments) || values.stepsOff.length > 0 || !offered && values.earlyMerges || values.auditLoops.deliveryLimit === 0 || values.auditLoops.testLimit === 0;
  const buttons = !closed && different.length > 0;
  return { standing: closed ? "closed" : own ? "own" : "defaults", mergeStarted: mergeFixed(moments), canSave: buttons, canGoBack: buttons };
}

/**
 * What Save as my defaults writes: every different row's value, over the file's others.
 *
 *   savedChange(values, saved, ["delivery_audit_loops"])  // { auditLoops: { deliveryLimit: 2, testLimit: 4 } }
 */
export function savedChange(values: SettingValues, saved: SavedSettings, different: readonly SavableRowKey[]): Partial<SavedSettings> {
  const change: Partial<SavedSettings> = {};
  if (different.includes("early_review")) change.waitAtEarlyReview = values.waitAtEarlyReview;
  if (different.includes("phases_at_once")) change.phasesRun = values.phasesRun;
  if (different.includes("resume_after_usage_limit")) change.resumeAfterUsageLimit = values.resumeAfterUsageLimit;
  if (different.includes("keep_awake")) change.keepAwake = values.keepAwake;
  if (different.some(isLoops)) change.auditLoops = {
    deliveryLimit: different.includes("delivery_audit_loops") ? values.auditLoops.deliveryLimit : saved.auditLoops.deliveryLimit,
    testLimit: different.includes("test_audit_loops") ? values.auditLoops.testLimit : saved.auditLoops.testLimit,
  };
  return change;
}

/**
 * What Go back to my defaults sets: every row that can still change to its saved value, an audit
 * set to 0 back on, and an audit limit no lower than the loops already run.
 */
export function goBackChange(values: SettingValues, saved: SavedSettings, rows: readonly SettingRowView[]): Partial<SavedSettings> {
  const row = (key: SavableRowKey) => rows.find(one => one.key === key && one.canChange);
  const limit = (key: "delivery_audit_loops" | "test_audit_loops", now: number, back: number) => { const one = row(key); return one ? Math.max(back, one.minimum ?? 0) : now; };
  return {
    ...(row("early_review") ? { waitAtEarlyReview: saved.waitAtEarlyReview } : {}),
    ...(row("phases_at_once") ? { phasesRun: saved.phasesRun } : {}),
    ...(row("resume_after_usage_limit") ? { resumeAfterUsageLimit: saved.resumeAfterUsageLimit } : {}),
    ...(row("keep_awake") ? { keepAwake: saved.keepAwake } : {}),
    auditLoops: { deliveryLimit: limit("delivery_audit_loops", values.auditLoops.deliveryLimit, saved.auditLoops.deliveryLimit), testLimit: limit("test_audit_loops", values.auditLoops.testLimit, saved.auditLoops.testLimit) },
  };
}
