// The home page's rules for finding work, fed successive lists (Kiln Home Find Your Work AC-READING-01, AC-READING-02, AC-SEARCH-01
// to 03, AC-RECENT-01, AC-FACTS-03, technical design §Verification, The page's rules).

import { describe, expect, it } from "vitest";
import type { HomeList } from "../../../src/home/home.js";
import type { HomeItem } from "../../../src/home/scan.js";
import { changedRecently, matchWords, nextReadingRecord, noMatchWords, readingProgress, recentlyChanged, searchHint, shownLines } from "./home-find.js";

const at = (hoursAgo: number) => new Date(Date.parse("2026-12-16T12:00:00Z") - hoursAgo * 3_600_000).toISOString();
const line = (title: string, change: Partial<HomeItem> = {}): HomeItem => ({ id: `${change.repository ?? "storefront"}:${title}`, repository: "storefront", checkout: `/x/${change.repository ?? "storefront"}`, title, path: `docs/prds/${title}`, where: `docs/prds/${title}/`, group: "idle", canSetAside: false, canPutBack: false, alsoChanges: [], ...change });
const checking = { state: "checking", lead: "Checking next step…" } as const;
const settled = { state: "known", lead: "Next session runs", title: "Write the PRD" } as const;
const empty = { needsYou: [], workingNow: [], idle: [], ready: [], notReady: [], finished: [], setAside: [] };
const folder = (change: Partial<HomeList> = {}, repositories = ["storefront", "pricing-rules", "warehouse-tools"]): HomeList => ({
  scope: { kind: "folder", name: "acme", repositories, nothingFound: [] }, plan: { status: "read" }, counts: { needsYou: 0, working: 0 },
  fetch: { state: "idle", unreachable: [] }, exit: { state: "open", token: "t", stops: [], keepsRunning: [] }, ...empty, ...change,
});
const ids = (groups: Record<string, HomeItem[]>) => Object.values(groups).flat().map(item => item.title);

describe("search (AC-SEARCH-01)", () => {
  const list = folder({
    needsYou: [line("Price Alerts", { group: "needsYou" }), line("Gift Cards", { group: "needsYou" })],
    workingNow: [line("Sale Prices", { group: "workingNow" }), line("Loyalty Points", { group: "workingNow" })],
    idle: [line("Bulk Price Import", { repository: "pricing-rules", branch: { name: "develop", marks: [] } }), line("Store Pickup", { branch: { name: "prd/store-pickup", marks: [] } })],
    ready: [line("Backorder Emails", { group: "ready", kind: "brief", where: "source-material/backorder-emails/", summary: "price" })],
    finished: [line("Price Rounding", { group: "finished", repository: "pricing-rules", finished: { build: "phased", phases: 2, sharedBranch: "main" } })],
    setAside: [line("Old price idea", { group: "setAside", repository: "warehouse-tools" })],
  });

  // Catches a search limited to the open groups or one that skips Needs you or Working now, one that ignores case, or one that matches a line's summary or kind.
  it("matches title, branch and documents folder in every group, Finished and Set aside included, ignoring case and surrounding spaces", () => {
    expect(ids(shownLines(list, undefined, "  PRICE "))).toEqual(["Price Alerts", "Sale Prices", "Bulk Price Import", "Price Rounding", "Old price idea"]);
    expect(ids(shownLines(list, undefined, "store-pickup"))).toEqual(["Store Pickup"]);
    expect(ids(shownLines(list, undefined, "backorder-emails"))).toEqual(["Backorder Emails"]);
    // A Finished line's branch is its shared branch, which its landing words show.
    expect(ids(shownLines(list, undefined, "main"))).toEqual(["Price Rounding"]);
    // The kind and summary are not matched; text that is only spaces is no search.
    expect(ids(shownLines(list, undefined, "brief"))).toEqual([]);
    expect(ids(shownLines(list, undefined, "   "))).toHaveLength(9);
  });

  it("matches Greek sigma at the end of a title and treats punctuation as literal", () => {
    const greek = folder({ idle: [line("ΤΑΞΙΣ"), line("Pick [1]"), line("Pick 1")] });
    expect(ids(shownLines(greek, undefined, "Σ"))).toEqual(["ΤΑΞΙΣ"]);
    expect(ids(shownLines(greek, undefined, "[1]"))).toEqual(["Pick [1]"]);
    expect(ids(shownLines(greek, undefined, "."))).toEqual([]);
  });

  // Catches an accent saved as a character of its own, as macOS writes folder names, hiding a line from the same word typed.
  it("finds an accented title, branch, folder or repository however its accent is saved or typed", () => {
    const [joined, apart] = ["caf\u00e9", "cafe\u0301"];
    const accented = folder({ idle: [line(`Menu ${apart}`), line("b", { branch: { name: `prd/${apart}`, marks: [] } }), line("c", { where: `docs/prds/${apart}/` }), line("d", { repository: apart }), line(`Till ${joined}`)] });
    for (const typed of [joined, apart, joined.toUpperCase()]) expect(ids(shownLines(accented, undefined, typed)), typed).toHaveLength(5);
  });

  // Catches a repository name matched with a repository chosen, or in one repository, where the page doesn't say it searches them.
  it("matches a repository's name only in a folder of several with none chosen, and searches only the chosen repository's lines", () => {
    expect(ids(shownLines(list, undefined, "warehouse"))).toEqual(["Old price idea"]);
    expect(ids(shownLines(list, "/x/warehouse-tools", "warehouse"))).toEqual([]);
    expect(ids(shownLines(list, "/x/pricing-rules", "price"))).toEqual(["Bulk Price Import", "Price Rounding"]);
    const one = folder({ setAside: [line("Old idea", { group: "setAside", repository: "storefront" })] }, ["storefront"]);
    expect(ids(shownLines(one, undefined, "storefront"))).toEqual([]);
    expect(searchHint(list, undefined)).toBe("Search by name, repository, branch or folder");
    expect(searchHint(list, "storefront")).toBe("Search by name, branch or folder");
    expect(searchHint({ scope: { kind: "repository", name: "storefront", repositories: ["storefront"], nothingFound: [] } }, undefined)).toBe("Search by name, branch or folder");
  });

  // Catches lines read after the text was typed escaping the search.
  it("narrows lines Kiln reads after the text was typed the same way", () => {
    const before = folder({ scope: { ...list.scope, scanning: ["pricing-rules"] }, idle: [line("Store Pickup")] });
    expect(ids(shownLines(before, undefined, "price"))).toEqual([]);
    expect(ids(shownLines(list, undefined, "price"))).toContain("Bulk Price Import");
  });

  it("says how many lines match and, with none, what was searched (AC-SEARCH-02, AC-SEARCH-03)", () => {
    expect(matchWords(3, " price ", undefined)).toBe("3 matches for “price”");
    expect(matchWords(1, "price", "pricing-rules")).toBe("1 match for “price” in pricing-rules");
    expect(noMatchWords(list, undefined)).toBe("Kiln searched the names, repositories, branches and folders of everything it found, including Finished and Set aside.");
    expect(noMatchWords(list, "storefront")).toBe("Kiln searched the names, branches and folders of everything it found in storefront, including Finished and Set aside.");
    expect(noMatchWords({ scope: { kind: "repository", name: "storefront", repositories: ["storefront"], nothingFound: [] } }, undefined)).toBe("Kiln searched the names, branches and folders of everything it found, including Finished and Set aside.");
  });
});

describe("Recently changed (AC-RECENT-01)", () => {
  // Catches rows drawn from Needs you, Working now, Finished or Set aside, the wrong order, a line with no time, or more than three.
  it("takes the three newest Last changed among Idle, Ready to start and Not ready yet, newest first, from the chosen repository", () => {
    const list = folder({
      needsYou: [line("Needs", { group: "needsYou", lastChanged: at(0) })], workingNow: [line("Working", { group: "workingNow", lastChanged: at(0) })],
      idle: [line("Idle old", { lastChanged: at(50) }), line("Idle new", { lastChanged: at(1), repository: "pricing-rules" }), line("No time")],
      ready: [line("Ready", { group: "ready", lastChanged: at(3) })], notReady: [line("Not ready", { group: "notReady", lastChanged: at(2) })],
      finished: [line("Done", { group: "finished", lastChanged: at(0) })], setAside: [line("Aside", { group: "setAside", lastChanged: at(0) })],
    });
    expect(recentlyChanged(list, undefined).map(item => item.title)).toEqual(["Idle new", "Not ready", "Ready"]);
    expect(recentlyChanged(list, "/x/storefront").map(item => item.title)).toEqual(["Not ready", "Ready", "Idle old"]);
  });
});

it("draws a Last changed within the last 24 hours, counted back from now, as recent (AC-FACTS-03)", () => {
  const now = new Date("2026-12-16T12:00:00Z");
  expect(changedRecently(at(23.9), now)).toBe(true);
  expect(changedRecently(at(24), now)).toBe(false);
  expect(changedRecently(at(24.1), now)).toBe(false);
  expect(changedRecently(at(-1), now)).toBe(false);
});

describe("the progress line (AC-READING-01, AC-READING-02)", () => {
  // Fed successive lists as the stream delivers them, keeping the page's record between them.
  const run = (lists: HomeList[]) => { let record: string[] = []; return lists.map(list => { record = nextReadingRecord(list, record); return readingProgress(list, record); }); };
  const repos = ["storefront", "pricing-rules", "warehouse-tools"];

  // Catches a progress line that stops at the repositories, counts only the lines checking now, or stays once reading is done.
  it("counts repositories as they land, then the lines checking, and leaves once nothing is read", () => {
    const [first, second, third, fourth, done] = run([
      folder({ scope: { kind: "folder", name: "acme", repositories: repos, nothingFound: [], scanning: repos } }),
      folder({ scope: { kind: "folder", name: "acme", repositories: repos, nothingFound: [], scanning: ["warehouse-tools"] }, idle: [line("A", { nextStep: checking }), line("B", { nextStep: settled })] }),
      folder({ idle: [line("A", { nextStep: checking }), line("B", { nextStep: checking }), line("C", { nextStep: checking })] }),
      folder({ idle: [line("A", { nextStep: settled }), line("B", { nextStep: checking })] }),
      folder({ idle: [line("A", { nextStep: settled }), line("B", { nextStep: settled })] }),
    ]);
    expect(first).toEqual({ words: "Reading repositories", count: "0 of 3", note: "now storefront", fill: 0 });
    expect(second).toMatchObject({ words: "Reading repositories", count: "2 of 3", note: "now warehouse-tools" });
    expect(second!.fill).toBeCloseTo(2 / 4);
    expect(third).toMatchObject({ words: "Working out next steps", count: "0 of 3 lines", note: "Every repository is read" });
    // C left the list and A settled: both count as checked.
    expect(fourth).toMatchObject({ words: "Working out next steps", count: "2 of 3 lines" });
    expect(fourth!.fill).toBeCloseTo(5 / 6);
    expect(done).toBeUndefined();
  });

  // Catches a record kept after the line left, so a later check starts part way.
  it("starts its count afresh when a line checks again after the progress line left", () => {
    const [, , again] = run([folder({ idle: [line("A", { nextStep: checking })] }), folder({ idle: [line("A", { nextStep: settled })] }), folder({ idle: [line("A", { nextStep: settled }), line("B", { nextStep: checking })] })]);
    expect(again).toMatchObject({ count: "0 of 1 lines" });
  });

  // Catches the plan read left off the line, given a count, or given a bar that fills.
  it("says the plan is being read: alone with a bar that moves without filling, or as the note beside the lines checking, and leaves when it lands", () => {
    const [planOnly, withLines, landed] = run([
      folder({ plan: { status: "reading" }, idle: [line("A", { nextStep: settled })] }),
      folder({ plan: { status: "reading" }, ready: [line("R", { group: "ready", nextStep: checking })] }),
      folder({ plan: { status: "read" }, ready: [line("R", { group: "ready", nextStep: settled })] }),
    ]);
    expect(planOnly).toEqual({ words: "Reading the requirements plan" });
    expect(withLines).toMatchObject({ words: "Working out next steps", count: "0 of 1 lines", note: "Reading the requirements plan" });
    expect(landed).toBeUndefined();
  });

  it("says Kiln is reading the one repository, with no count, and that the repository is read once lines check", () => {
    const one = (change: Partial<HomeList>) => ({ ...folder(change), scope: { kind: "repository" as const, name: "storefront", repositories: ["storefront"], nothingFound: [], ...change.scope } });
    const [reading, checks] = run([one({ scope: { kind: "repository", name: "storefront", repositories: ["storefront"], nothingFound: [], scanning: ["storefront"] } }), one({ idle: [line("A", { nextStep: checking })] })]);
    expect(reading).toEqual({ words: "Reading the repository", fill: 0 });
    expect(checks).toMatchObject({ words: "Working out next steps", count: "0 of 1 lines", note: "The repository is read" });
  });
});
