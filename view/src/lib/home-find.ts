// Finding work on the home screen's list page (Kiln Home Find Your Work AC-READING-01 to 04, AC-SEARCH-01 to 03,
// AC-RECENT-01, AC-FACTS-03, AC-TOP-02): the lines the page shows for the chosen repository and the search text, the
// lines changed most recently, and how far Kiln's reading has got. All worked out from the list the home already sends,
// so the list command gains none of it (technical design, Design Decisions).

import type { HomeList } from "../../../src/home/home.js";
import type { HomeItem } from "../../../src/home/scan.js";
import { allLines, GROUPS, type Group } from "../../../src/home/place.js";

/** How many rows Recently changed holds (technical design, Design Decisions: UI-003, rows). */
export const RECENT_ROWS = 3;
/** How recent a Last changed time is drawn brighter and bolder (AC-FACTS-03, UI-004): the last 24 hours, counted back from now. */
export const RECENT_CHANGE_MS = 24 * 60 * 60_000;

/** One form for an accent saved as part of its letter or as a character of its own, so either finds the other (AC-SEARCH-01). */
const oneForm = (text: string): string => text.normalize("NFC");

/** Text that is only spaces is no search (AC-SEARCH-01). */
export const searchText = (typed: string): string => typed.trim();

/** Whether a line's repository is matched: only in a folder of more than one repository with none chosen in the filters (AC-SEARCH-01). */
export const repositoryMatched = (list: Pick<HomeList, "scope">, chosen: string | undefined): boolean =>
  list.scope.kind === "folder" && list.scope.repositories.length > 1 && !chosen;

/**
 * Whether a line matches the search text: its title, branch (a Finished line's shared branch, which its landing words show),
 * documents folder and, where `withRepository`, its repository, ignoring case. Its kind, summary, next step and track are not matched.
 *
 *   matchesSearch({ title: "Bulk Price Import", where: "docs/prds/bulk-price-import/", … }, /price/iu, false)  // true
 */
function matchesSearch(item: HomeItem, pattern: RegExp | undefined, withRepository: boolean): boolean {
  if (!pattern) return true;
  const branch = item.finished?.sharedBranch ?? item.branch?.name ?? "";
  return [item.title, branch, item.where, withRepository ? item.repository : ""].some(field => pattern.test(oneForm(field)));
}

/** The lines the page shows in each group: the list narrowed by the chosen repository, then by the search text (AC-SEARCH-01). */
export function shownLines(list: HomeList, chosen: string | undefined, typed: string): Record<Group, HomeItem[]> {
  const text = oneForm(searchText(typed));
  // Unicode folding equates final and ordinary sigma. Escape the query to keep it literal.
  const pattern = text ? new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "iu") : undefined;
  const withRepository = repositoryMatched(list, chosen);
  const keep = (item: HomeItem) => (!chosen || item.checkout === chosen) && matchesSearch(item, pattern, withRepository);
  return Object.fromEntries(GROUPS.map(group => [group, list[group].filter(keep)])) as Record<Group, HomeItem[]>;
}

/**
 * The lines listed under Recently changed (AC-RECENT-01): the three with the newest Last changed among Idle, Ready to start and
 * Not ready yet, newest first, from the chosen repository's lines when one is chosen. A line with no Last changed is never among them.
 */
export function recentlyChanged(list: HomeList, chosen: string | undefined): HomeItem[] {
  return [...list.idle, ...list.ready, ...list.notReady]
    .filter(item => !!item.lastChanged && (!chosen || item.checkout === chosen))
    .sort((a, b) => Date.parse(b.lastChanged!) - Date.parse(a.lastChanged!))
    .slice(0, RECENT_ROWS);
}

/** Whether a Last changed time is within the last 24 hours, counted back from now (AC-FACTS-03). */
export function changedRecently(iso: string, now: Date): boolean {
  const age = now.getTime() - Date.parse(iso);
  return age >= 0 && age < RECENT_CHANGE_MS;
}

/**
 * The page's matches line (AC-SEARCH-02): the number of matching lines and the typed text, naming the repository when one is chosen.
 *
 *   matchWords(3, " price ", undefined)       // "3 matches for “price”"
 *   matchWords(1, "price", "pricing-rules")   // "1 match for “price” in pricing-rules"
 */
export function matchWords(count: number, typed: string, chosen: string | undefined): string {
  return `${count} ${count === 1 ? "match" : "matches"} for “${typed.trim()}”${chosen ? ` in ${chosen}` : ""}`;
}

/** What a search nothing matches says was searched (AC-SEARCH-03). */
export function noMatchWords(list: Pick<HomeList, "scope">, chosen: string | undefined): string {
  if (chosen) return `Kiln searched the names, branches and folders of everything it found in ${chosen}, including Finished and Set aside.`;
  return `Kiln searched the names, ${repositoryMatched(list, chosen) ? "repositories, " : ""}branches and folders of everything it found, including Finished and Set aside.`;
}

/** The search field's placeholder, naming repositories only where they are matched. */
export const searchHint = (list: Pick<HomeList, "scope">, chosen: string | undefined): string =>
  `Search by name, ${repositoryMatched(list, chosen) ? "repository, " : ""}branch or folder`;

const isChecking = (item: HomeItem) => item.nextStep?.state === "checking";
export const planIsReading = (plan: HomeList["plan"]): boolean => plan.status === "reading" || !!plan.reading;

/** Whether the progress line shows (AC-READING-01, AC-READING-02): a repository still to be read, a line checking, or the plan being read. */
export const readingGoesOn = (list: HomeList): boolean =>
  !!list.scope.scanning?.length || allLines(list).some(isChecking) || planIsReading(list.plan);

/**
 * The page's one record while reading goes on (technical design, The List Page, Progress line): the ids of the lines that have
 * said Checking next step… since the progress line showed, updated from each list and cleared when the line leaves.
 */
export function nextReadingRecord(list: HomeList, record: readonly string[]): string[] {
  if (!readingGoesOn(list)) return [];
  const ids = new Set(record);
  for (const item of allLines(list)) if (isChecking(item)) ids.add(item.id);
  return [...ids];
}

/** What the progress line says and how far its bar has filled; `fill` is a share from 0 to 1, absent where the bar moves without filling. */
export interface ReadingProgress { words: string; count?: string; note?: string; fill?: number }

/**
 * The progress line (AC-READING-01): undefined once reading is done. Counted for everything Kiln reads, whatever repository or
 * search is chosen. A recorded line that has settled or left the list counts as checked.
 *
 *   readingProgress(folderWithThreeOfFourteenRead, [])  // { words: "Reading repositories", count: "3 of 14", note: "now brand-site", fill: … }
 */
export function readingProgress(list: HomeList, record: readonly string[]): ReadingProgress | undefined {
  if (!readingGoesOn(list)) return undefined;
  const lines = allLines(list);
  const checkingNow = new Set(lines.filter(isChecking).map(item => item.id));
  const recorded = new Set([...record, ...checkingNow]);
  const checked = [...recorded].filter(id => !checkingNow.has(id)).length;
  const scanning = list.scope.scanning ?? [];
  const total = list.scope.repositories.length;
  const read = total - scanning.length;
  const fill = (total + recorded.size) ? (read + checked) / (total + recorded.size) : 0;
  const folder = list.scope.kind === "folder";
  const planReading = planIsReading(list.plan);
  if (scanning.length) return folder ? { words: "Reading repositories", count: `${read} of ${total}`, note: `now ${scanning[0]}`, fill } : { words: "Reading the repository", fill };
  if (checkingNow.size) return { words: "Working out next steps", count: `${checked} of ${recorded.size} lines`, note: planReading ? "Reading the requirements plan" : folder ? "Every repository is read" : "The repository is read", fill };
  return { words: "Reading the requirements plan" };
}
