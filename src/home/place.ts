// Where each piece of work goes on the home screen (Kiln Home Status and Navigation AC-GROUP-01;
// technical design "Placing"; its track is track.ts, Kiln Home Next Step AC-PATH-01 to 09). The scan
// gathers the facts; these functions decide, with no Git or network access of their own, so the
// page and the command line read one answer.

export const GROUPS = ["needsYou", "workingNow", "idle", "ready", "notReady", "finished", "setAside"] as const;
export type Group = (typeof GROUPS)[number];

/** Every line of a list, in the groups' order. */
export const allLines = <T>(list: Record<Group, T[]>): T[] => GROUPS.flatMap(group => list[group]);

/** What the scan knows about one piece of work (technical design, "Placing", the facts table). */
export interface PlaceFacts {
  /** Its run's Kiln is running but the run's state can't be read. */
  unreadable: boolean;
  everyPhaseBuilt: boolean;
  merged: boolean;
  working: boolean;
  /** Its run's Kiln can't tell whether the session still runs, and nothing else in the run works (Kiln Run It Again AC-LIVE-01). */
  unconfirmed: boolean;
  stoppedAtNeedsYou: boolean;
  reviewReady: boolean;
  /** Every phase built, not merged, and no started record or one whose run is complete (LIST-002). */
  onlyMergeLeft: boolean;
  folderMissing: boolean;
  roundPartWay: boolean;
  setAside: boolean;
  /** Source material nothing was written from, placed as AC-HOME-13 places it. */
  source?: "ready" | "notReady";
}

/**
 * The group of the first row of AC-GROUP-01's table that fits.
 *
 *   placeWork({ ...quiet, working: true })  // "workingNow"
 */
export function placeWork(facts: PlaceFacts): Group {
  if (facts.unreadable) return "idle";
  if (facts.everyPhaseBuilt && facts.merged && !facts.working && !facts.unconfirmed && !facts.stoppedAtNeedsYou && !facts.roundPartWay) return "finished";
  // A line that waits for the person can be set aside (AC-ASIDE-01); one that is working can't.
  if (waitsForPerson(facts) && !facts.setAside) return "needsYou";
  if (facts.working) return "workingNow";
  // It isn't shown as working, and it may be: as an unreadable run, it neither moves up nor can be set aside.
  if (facts.unconfirmed) return "idle";
  if (facts.setAside) return "setAside";
  return facts.source ?? "idle";
}

/** Whether the work waits for the person, the Needs you row's facts, whether or not it is set aside. */
export const waitsForPerson = (facts: PlaceFacts): boolean => facts.reviewReady || facts.onlyMergeLeft && !facts.working && !facts.unconfirmed || facts.stoppedAtNeedsYou || facts.folderMissing;

/** Which Needs you row fits first (AC-GROUP-02). */
export function needsYouRow(facts: PlaceFacts): "folder_missing" | "review" | "needs_you" | "ready_to_merge" {
  if (facts.folderMissing) return "folder_missing";
  if (facts.reviewReady) return "review";
  if (facts.stoppedAtNeedsYou) return "needs_you";
  return "ready_to_merge";
}
