// Words of the card that has Kiln run a stopped audit again (Kiln Run It Again AC-PAGE-01, AC-PAGE-03),
// as docs/changes/kiln-run-it-again/mockups/kiln-run-it-again.html draws them.

import { reopenSentence } from "../../../src/engine/reopen-check.js";
import type { StoppedAuditView } from "../../../src/engine/stopped-audit.js";

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const SMALL_NUMBERS = ["no", "one", "two", "three", "four", "five"];

/** "delivery audit" or "test audit", as the button and headings name it. */
export const auditName = (audit: Pick<StoppedAuditView, "kind">): string => audit.kind === "delivery_audit" ? "delivery audit" : "test audit";

/**
 * The line under the headline when the latest launch never began, from how many launches ended this way.
 *
 *   neverBeganLine(3)  // "The session ended before it began the audit, and so did the two Kiln started after it. Nothing was lost."
 */
export function neverBeganLine(launches: number): string {
  const later = launches - 1;
  const rest = later < 1 ? "" : later === 1 ? ", and so did the one Kiln started after it" : `, and so did the ${SMALL_NUMBERS[later] ?? later} Kiln started after it`;
  return `The session ended before it began the audit${rest}. Nothing was lost.`;
}

/** "1 completion phase added · 1 commit · no report", "Nothing yet", or the read that failed. */
export function auditWorkLine(work: StoppedAuditView["work"]): string {
  if (!work) return "Reading…";
  if ("unknown" in work) return work.unknown;
  if (work.nothingYet) return "Nothing yet";
  const commits = work.repositories.reduce((sum, one) => sum + one.commits.length, 0);
  const unplaced = unplacedCount(work);
  const files = work.repositories.reduce((sum, one) => sum + one.uncommittedFiles, 0);
  return [
    ...(work.completionPhases.length ? [`${count(work.completionPhases.length, "completion phase")} added${unplaced ? `, ${unplaced === work.completionPhases.length ? "not" : `${unplaced} not`} in the phase plan` : ""}`] : []),
    ...(commits ? [count(commits, "commit")] : []),
    ...(files ? [`${count(files, "file")} not committed`] : []),
    work.reportExists ? "report written" : "no report",
  ].join(" · ");
}

/** The completion phases the audit added that aren't in the phase plan. */
const unplacedCount = (work: { completionPhases: { unplaced?: unknown }[] }): number => work.completionPhases.filter(phase => phase.unplaced).length;

/** Why those phases aren't in the plan, each reason once: two with one ID share theirs. */
export const unplacedPhases = (work: StoppedAuditView["work"]): string[] =>
  !work || "unknown" in work ? [] : [...new Set(work.completionPhases.flatMap(phase => phase.unplaced ? [phase.unplaced.problem] : []))];

/** What the button does, by whether an earlier session began and what it left. */
export function runAgainSentence(audit: Pick<StoppedAuditView, "kind" | "work" | "runAgain">): string {
  if (audit.runAgain?.startsFrom === "nothing") return "Kiln starts the audit's session again in the same worktree, exactly as it would have.";
  const starts = "Kiln starts a new session for this audit in the same worktree and tells it what the earlier one left";
  const added = audit.kind === "delivery_audit" && audit.work && !("unknown" in audit.work) ? audit.work.completionPhases.length : 0;
  if (!added) return `${starts}, so work already committed is kept and not done twice.`;
  return `${starts}. ${added === 1 ? "The completion phase already added stays" : `The ${added} completion phases already added stay`}, and none is added twice.`;
}

/**
 * Why the earlier conversation isn't reopened, with the command that fixes it when there is one;
 * undefined when no conversation began (AC-CARRY-02's words in Kiln Run Restart, or AC-PICK-07's in Kiln Phase Model Tiers).
 */
export function notReopened(audit: Pick<StoppedAuditView, "reopen">): { text: string; command?: string } | undefined {
  const { reopen } = audit;
  if (!reopen) return undefined;
  if (reopen.state === "available") return { text: "This audit hasn't started, and its model choice is no longer the one the earlier conversation ran on, so it isn't reopened." };
  const why = reopenSentence(reopen).replace(/^The /, "the ");
  return { text: why ? `Kiln can't reopen the earlier conversation: ${why}` : "Kiln can't reopen the earlier conversation.", ...(reopen.fixCommand ? { command: reopen.fixCommand } : {}) };
}
