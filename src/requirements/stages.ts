// The session describes its installed method. Kiln knows only these milestones and the stops they govern.
export const MILESTONES = ["prd_refined", "design_ready", "review_made", "requirements_finished"] as const;
export type MilestoneName = (typeof MILESTONES)[number];
export interface Skill { skill: string; title: string }
export interface NextStage extends Skill { kind: "requirements" | "before_prd" | "build"; reaches: MilestoneName[] }
export interface Milestone { name: MilestoneName; by: "this_session" | "earlier" }
export interface StageReport {
  ran: Skill[];
  finished: boolean;
  next?: NextStage;
  milestones?: Milestone[];
  prdDirectory?: string;
  draft?: { statements: string[]; leftOut: string[] };
  /** Every message the session read, with what it did with it (Feedback). */
  messages?: { id: string; outcome: "worked_in" | "not_worked_in" }[];
  /** What a session that applied feedback changed (AC-EARLY-04). */
  changes?: string[];
}
/** One message of feedback (technical design, "Feedback"): waiting → sent → read → applied. */
export interface FeedbackMessage {
  id: string; text: string; at: string; state: "waiting" | "sent" | "read" | "applied";
  /** The session it was delivered or given to, and the delivery's input id while it is live. */
  sessionId?: string; uuid?: string; sentAt?: string; readAt?: string; appliedAt?: string; appliedCommit?: string;
  /** The activity whose finished session applied it. */
  appliedBy?: string;
  /** The journal instruction that added it, so a restart settles that instruction. */
  operationId?: string;
}
export const FEEDBACK_LIMIT_BYTES = 32 * 1024;
export const LIVE_LIMIT_CHARACTERS = 4000;
export function feedbackProblem(text: unknown): string | undefined {
  if (typeof text !== "string" || !text.trim()) return "Feedback must be nonempty text.";
  if (text.includes("\0") || /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(text)) return "Feedback cannot contain NUL or malformed Unicode.";
  // Counted as UTF-8 without Buffer, so the browser view checks it as Kiln does.
  if (new TextEncoder().encode(text).length > FEEDBACK_LIMIT_BYTES) return "Feedback is limited to 32 KiB. A review reply's first part alone carries every answer.";
  return undefined;
}
export interface RequirementsOrigin {
  kind: "brief" | "intake" | "planned_prd" | "prd";
  path: string;
  initiative?: { path: string; row: string };
  title: string;
  files: string[];
  commit: string;
  committedAt: string;
}
/** A repository the final review listed: Kiln's name for it, its address, and the names the plan writes for it; none of those on one the plan's names didn't reach at that check. */
export interface ListedRepository { name: string; address: string; written?: string[] }
/** What the final review's list needs of a phase it was read from. */
export interface ReviewedPhase { id: string; fileName: string; repositories: string[]; splitInto?: string[] | undefined }
export interface RequirementsStage {
  activityId: string;
  key: string;
  task: "stage" | "review" | "feedback";
  expected?: Skill;
  ran: Skill[];
  reaches: MilestoneName[];
  report?: StageReport;
  pushedSha?: string;
  startedAt: string;
  /** A feedback session's messages, given in its prompt. */
  messageIds?: string[];
  /** The entry skill's path the stage's session was launched with, which its fresh-session prompt at Needs you names again. */
  skillPath?: string;
  /** As its latest check found it, for a session that ends at a review: the review page Kiln has to make before the review can wait or be passed. */
  reviewPage?: "missing" | "out_of_date";
  /** A session, other than a review's, whose report doesn't say where the work stands, so another session finds out first. */
  noStanding?: true;
  /** A stage the person settled by hand, with Resume or Check again, whose session left no finished report: it is done, and its row says so. */
  settledByHand?: true;
}
export interface RequirementsState {
  phase: "stages" | "early_review" | "final_review" | "closed";
  earlyReviewHeld: boolean;
  stopAgain?: true;
  /** What Kiln does once feedback sent at the final review is worked in (AC-FINAL-03). */
  afterFinalFeedback?: "review" | "build";
  /** Whether refinement was confirmed when choosing Start the build after final-review feedback. */
  afterFinalFeedbackConfirmed?: true;
  /** Why the build didn't start: after final-review feedback that was to go on to it (AC-FINAL-03), or because its setup stopped (Kiln Start the Build Repositories AC-SETUP-03). */
  finalBuildRefusal?: string;
  /** That refusal is about what a repository needs, so the first check that finds nothing needed takes it away (Kiln Start the Build Repositories AC-PLAN-02). */
  finalBuildNeeds?: true;
  /**
   * The repositories the final review's latest check listed, the PRD's among them, and any listed
   * before that it couldn't look for, each by Kiln's name for it. `settings.bases` goes by these names.
   */
  repositories?: ListedRepository[];
  /**
   * The phases that list was read from, with every name they write, one that reached nothing
   * included: what the review lists while its feedback may be rewriting the plan (Kiln Start the
   * Build Repositories AC-LIST-01, AC-PLAN-01).
   */
  reviewedPhases?: ReviewedPhase[];
  /** What both were before the feedback now worked in, once the list follows the plan it left: a refused build says which repository the feedback added (Kiln Start the Build Repositories AC-PLAN-02). */
  beforeFeedback?: { repositories?: { address: string }[]; names?: string[] };
  refreshAsked?: true;
  /** The review Kiln made before and makes again next, because what followed it left its pages out of date. */
  reviewAgain?: "early" | "final";
  standing?: { milestones: Milestone[]; next: NextStage; at: string } | { unknown: true; at: string };
  designSpan: boolean;
  cursor: number;
  planFingerprint?: string;
  stages: RequirementsStage[];
  draftNote?: StageReport["draft"];
  review?: { kind: "early" | "final"; file: string; commit: string; readySince: string; refreshedAt?: string; whatChanged?: { items: string[]; commit: string }; feedbackSentAt?: string };
  notice?: { at: string; methodUpdatedAt?: string; changes: string[]; /** Stage keys the plan change brought in (AC-MODEL-04). */ added?: string[] };
  /** Stage keys the PRD's first plan brought in against the computer's earlier plan for that agent, for a saved choice that no longer applies (AC-MODEL-04). */
  firstPlanAdded?: string[];
  /** A row Kiln inserted at the cursor for a stage the method put next that the plan didn't have (technical design, "Rows"). */
  inserted?: { skill: string; title: string; reaches: MilestoneName[]; key: string };
  /** A session at a stop ran nothing in the plan: the next stage session runs as the Next stage row. */
  cursorLost?: true;
  /** Where a PRD started by hand stands, from its file names, until the first report (AC-BEGIN-04). */
  standsAt?: string;
  /** The start checks found its technical design among those files. */
  designFound?: true;
  /** The PRD was written before this run started, by hand or before a reset, so the first report says which stages were done before it. */
  begunBefore?: true;
  /** The unmerged branch that held the PRD's documents when Kiln read it, preselected under Start from (AC-BEGIN-08). */
  holdingBranch?: string;
  feedback: FeedbackMessage[];
  reachedByKiln: MilestoneName[];
}

export function newRequirements(): RequirementsState {
  return { phase: "stages", earlyReviewHeld: false, designSpan: false, cursor: 0, stages: [], feedback: [], reachedByKiln: [] };
}

const object = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const nonempty = (value: unknown): value is string => typeof value === "string" && value.trim().length > 0;
const strings = (value: unknown): value is string[] => Array.isArray(value) && value.every(nonempty);
/**
 * The PRD's directory as a session gave it: a trailing slash, a leading "./" or the PRD file's own path all name the same directory.
 *
 *   prdDirectoryOf("docs/prds/returns/")                 // "docs/prds/returns"
 *   prdDirectoryOf("./docs/prds/returns/returns-prd.md")  // "docs/prds/returns"
 */
export function prdDirectoryOf(reported: string): string {
  const path = reported.trim().replace(/^\.\//, "").replace(/\/+$/, "");
  return /-prd\.md$/.test(path) && path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : path;
}

const skill = (value: unknown): value is Skill => object(value) && nonempty(value.skill) && nonempty(value.title);
const milestone = (value: unknown): value is MilestoneName => MILESTONES.some(name => name === value);

export function readStageReport(message: string, task: RequirementsStage["task"]): StageReport | undefined {
  const blocks = [...message.matchAll(/^ {0,3}```kiln-report[^\S\r\n]*\r?\n([\s\S]*?)^ {0,3}```[^\S\r\n]*\r?$/gm)];
  const block = blocks.at(-1);
  if (!block) return undefined;
  let value: unknown;
  try { value = JSON.parse(block[1]!); } catch { return undefined; }
  if (!object(value) || value.kilnReport !== 1 || !Array.isArray(value.ran) || !value.ran.every(skill) || typeof value.finished !== "boolean") return undefined;
  const report: StageReport = { ran: value.ran.map(({ skill, title }) => ({ skill, title })), finished: value.finished };
  if (task === "review") return report;
  if (value.messages !== undefined) {
    if (!Array.isArray(value.messages)) return undefined;
    const messages: NonNullable<StageReport["messages"]> = [];
    for (const entry of value.messages) {
      if (!object(entry) || !nonempty(entry.id) || (entry.outcome !== "worked_in" && entry.outcome !== "not_worked_in")) return undefined;
      messages.push({ id: entry.id, outcome: entry.outcome });
    }
    report.messages = messages;
  }
  if (strings(value.changes)) report.changes = value.changes;
  const next = value.next;
  // The build is no skill of the method's, so a report that puts it next needn't name one.
  if (object(next) && next.kind === "build") { if (!nonempty(next.skill)) next.skill = "build"; if (!nonempty(next.title)) next.title = "Build"; if (next.reaches === undefined) next.reaches = []; }
  if (!object(next) || !skill(next) || (next.kind !== "requirements" && next.kind !== "before_prd" && next.kind !== "build") ||
      !Array.isArray(next.reaches) || !next.reaches.every(milestone) || !Array.isArray(value.milestones)) return undefined;
  const milestones: Milestone[] = [];
  for (const entry of value.milestones) {
    if (!object(entry) || !milestone(entry.name) || (entry.by !== "earlier" && entry.by !== "this_session")) return undefined;
    milestones.push({ name: entry.name, by: entry.by });
  }
  if (next.kind === "build" && !milestones.some(m => m.name === "requirements_finished")) {
    milestones.push({ name: "requirements_finished", by: report.ran.length ? "this_session" : "earlier" });
  }
  report.next = { skill: next.skill, title: next.title, kind: next.kind, reaches: next.reaches };
  report.milestones = milestones;
  if (nonempty(value.prdDirectory)) report.prdDirectory = prdDirectoryOf(value.prdDirectory);
  // A draft that gives neither statements nor items left out shows nothing (AC-NOTE-01).
  if (task === "stage" && object(value.draft) && strings(value.draft.statements) && strings(value.draft.leftOut) && (value.draft.statements.length || value.draft.leftOut.length)) {
    report.draft = { statements: value.draft.statements, leftOut: value.draft.leftOut };
  }
  return report;
}

/**
 * Takes `requirements_finished` out of a report that gives it while it isn't so by the milestone's
 * own meaning (AC-PLAN-08): the phase plan is written, or the method puts the build next. A session
 * can read the name as "the stage I ran finished"; taken at its word, Kiln would stop at the final
 * review with the method's remaining stages unrun. Without the claim the driver goes on to the
 * stage `next` names. Returns whether it took the claim out.
 *
 *   dropUnmetFinish(report, false)  // true when next is a requirements stage and no phase document is written
 */
export function dropUnmetFinish(report: StageReport, phasePlanWritten: boolean): boolean {
  if (phasePlanWritten || report.next?.kind !== "requirements" || !report.milestones?.some(m => m.name === "requirements_finished")) return false;
  report.milestones = report.milestones.filter(m => m.name !== "requirements_finished");
  return true;
}

export function reviewDue(milestones: Milestone[], requirements: RequirementsState, hasDesign: boolean): "early" | "final" | undefined {
  if (milestones.some(m => m.name === "requirements_finished")) return "final";
  if (milestones.some(m => m.name === "prd_refined") && !hasDesign && (!requirements.earlyReviewHeld || requirements.refreshAsked || requirements.stopAgain)) return "early";
  return undefined;
}

/**
 * What an early review Kiln made is for when its feedback sent the PRD back to an earlier stage, so it is
 * made once more after that (Kiln Follow Your Run UI AC-PLAN-04): `stop` when Kiln stops at it again,
 * `refresh` when it is only refreshed. Undefined while the PRD stands at it, or when it doesn't come again.
 */
export function earlyReviewAgain(state: RequirementsState, hasDesign: boolean): "stop" | "refresh" | undefined {
  if (!state.earlyReviewHeld || hasDesign || !state.standing) return undefined;
  if (!("unknown" in state.standing) && state.standing.milestones.some(m => m.name === "prd_refined" || m.name === "requirements_finished")) return undefined;
  return earlyReviewComing(state, hasDesign);
}

/** The same while Kiln is not at that review, until it has been made again: also while the session that makes it runs. */
export const earlyReviewComing = (state: RequirementsState, hasDesign: boolean): "stop" | "refresh" | undefined =>
  !state.earlyReviewHeld || hasDesign ? undefined : state.stopAgain ? "stop" : state.refreshAsked ? "refresh" : undefined;

export function expectedStage(state: RequirementsState): NextStage | undefined {
  const standing = state.standing;
  if (!standing || "unknown" in standing || standing.next.kind !== "requirements" || standing.next.reaches.includes("review_made") && state.review) return undefined;
  return standing.next;
}

export function nextStageKey(state: RequirementsState, skill: string): string {
  const used = new Set(state.stages.map(stage => stage.key));
  let occurrence = 1;
  while (used.has(`${skill}#${occurrence}`)) occurrence++;
  return `${skill}#${occurrence}`;
}
