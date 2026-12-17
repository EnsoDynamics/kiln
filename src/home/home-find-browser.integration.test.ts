// Finding work on the home screen's list page in headless Chrome (Kiln Home Find Your Work AC-READING-01 to 04, AC-SEARCH-01 to 03,
// AC-RECENT-01 to 03, AC-FACTS-02, AC-TOP-02; technical design §Verification, The real page): the progress line kept in view while
// the page scrolls and gone once reading ends, still under reduced motion; search narrowing every group as the person types, the
// folds shown open under plain headings and given back as they were left; a Recently changed row's button doing what its line's
// does; More only where a summary is cut. The built view, served as the home process serves it, with fixture home lists.

import { afterAll, afterEach, beforeAll, expect, it } from "vitest";
import type { HomeList } from "./home.js";
import type { HomeItem } from "./scan.js";
import { buildTrack } from "./track.js";
import { launchChrome, type BrowserPage, type HeadlessChrome } from "../test-support/headless-chrome.js";
import { METHOD_STAGES } from "../test-support/home-track.js";
import { runningSnapshot } from "../test-support/sample-snapshots.js";
import { serveViewFixture, type ViewFixtureServer } from "../test-support/view-fixture-server.js";

let chrome: HeadlessChrome;
let server: ViewFixtureServer | undefined;
beforeAll(async () => { chrome = await launchChrome(); });
afterAll(async () => { await chrome?.close(); });
afterEach(async () => { await server?.close(); server = undefined; });

const hoursAgo = (hours: number) => new Date(Date.now() - hours * 3_600_000).toISOString();
const track = buildTrack({ stages: METHOD_STAGES, source: { done: true }, requirements: { finished: false, done: 2 }, build: { kind: "placeholder" }, audits: { delivery: { status: "to_come" }, test: { status: "to_come" } }, merge: "Merge into develop" });
const LONG = "Let a customer choose a two hour pickup window at checkout, with a limit on orders per window that each store sets for itself and can change for holidays, and a note on the order desk.";
const line = (title: string, repository: string, change: Partial<HomeItem> = {}): HomeItem => ({ id: `${repository}:${title}`, repository, checkout: `/x/${repository}`, title, path: `docs/prds/${title}`, where: `docs/prds/${title.toLowerCase().replace(/ /g, "-")}/`,
  group: "idle", canSetAside: true, canPutBack: false, alsoChanges: [], button: "open", track, branch: { name: `prd/${title.toLowerCase().replace(/ /g, "-")}`, marks: ["not_merged"] }, lastChanged: hoursAgo(30),
  nextStep: { state: "known", lead: "Next session runs", skill: "technical-design-writing-standards", title: "Write the technical design" }, ...change });

/** A folder of three repositories: idle work, source material, a folder to fix, Finished and Set aside lines. */
function home(change: Partial<HomeList> = {}): HomeList {
  return {
    scope: { kind: "folder", name: "acme", repositories: ["storefront", "pricing-rules", "warehouse-tools", "style-guide"], nothingFound: ["style-guide"] },
    plan: { status: "read" }, counts: { needsYou: 0, working: 0 }, fetch: { state: "idle", unreachable: [] }, exit: { state: "open", token: "t1", stops: [], keepsRunning: [] },
    needsYou: [], workingNow: [],
    idle: [line("Store Pickup Windows", "storefront", { summary: LONG, lastChanged: hoursAgo(1) }), line("Bulk Price Import", "pricing-rules", { summary: "Upload price changes.", lastChanged: hoursAgo(5) }), line("Carrier Rates", "warehouse-tools", { lastChanged: hoursAgo(90) })],
    ready: [line("Backorder Emails", "storefront", { group: "ready", kind: "brief", button: "review_and_start", where: "source-material/backorder-emails/", branch: { name: "develop", marks: [] }, lastChanged: hoursAgo(3), nextStep: { state: "known", lead: "Next session runs", skill: "prd-writing-standards", title: "Write the PRD" } })].map(withoutTrack),
    notReady: [bare(line("damaged-goods-photos", "warehouse-tools", { group: "notReady", where: "source-material/damaged-goods-photos/", branch: { name: "develop", marks: [] }, lastChanged: hoursAgo(2), summary: "In source-material/, 2 files, none named as a brief.",
      unstartable: { brief: "damaged-goods-photos-brief.md", files: ["a.md", "b.md"], fix: { prompt: "Finish bringing it in." } }, nextStep: { state: "known", lead: "Needs you", title: "One file here is probably the brief." } }))],
    finished: [bare(line("Price Rounding Rules", "pricing-rules", { group: "finished", finished: { build: "phased", phases: 3, sharedBranch: "develop", landedAt: "2026-11-21T15:00:00Z" } }))],
    setAside: [bare(line("Old Price Idea", "storefront", { group: "setAside", canSetAside: false, canPutBack: true, kind: "brief", where: "source-material/old-price-idea/" }))],
    ...change,
  };
}
function withoutTrack(one: HomeItem): HomeItem { const copy = { ...one }; delete copy.track; return copy; }
/** A line with no track and no main button, as source material to fix, a Finished line and a Set aside line are given. */
function bare(one: HomeItem): HomeItem { const copy = withoutTrack(one); delete copy.button; return copy; }

const type = (page: BrowserPage, text: string) => page.evaluate(`(() => { const box = document.querySelector("[data-search]"); box.value = ${JSON.stringify(text)}; box.dispatchEvent(new Event("input", { bubbles: true })); })()`);
const heads = (page: BrowserPage) => page.evaluate<string[]>(`[...document.querySelectorAll(".found > section")].map(section => (section.querySelector("h2, .fold")?.textContent ?? "").replace(/\\s+/g, " ").trim())`);
/** Whether the first element matched comes before the second in the page. */
const before = (page: BrowserPage, first: string, second: string) => page.evaluate<boolean>(`!!(document.querySelector(${JSON.stringify(first)}).compareDocumentPosition(document.querySelector(${JSON.stringify(second)})) & Node.DOCUMENT_POSITION_FOLLOWING)`);
const titles = (page: BrowserPage) => page.evaluate<string[]>(`[...document.querySelectorAll(".found li[data-item]")].map(li => (li.querySelector("[data-title]") ?? li.querySelector(".title").firstChild).textContent.trim())`);

// Catches a search limited to open groups, folds a search can toggle or leaves changed, or a page that keeps its groups when nothing matches.
it("narrows every group as the person types, shows Finished and Set aside open under plain headings, gives the folds back as they were left, and says when nothing matches (AC-SEARCH-01 to 03)", async () => {
  server = await serveViewFixture({ port: 0, folder: "home", snapshot: runningSnapshot(), home: home() });
  const page = await chrome.open(`${new URL(server.address).origin}/home`, { width: 1280, height: 900 });
  try {
    await page.waitFor(`!!document.querySelector("[data-search]")`, 15_000);
    expect(await page.evaluate<string>(`document.querySelector("[data-search]").placeholder`)).toBe("Search by name, repository, branch or folder");
    // The field sits under the heading, before the repository filters (AC-SEARCH-01).
    expect(await before(page, "h1", "[data-search]")).toBe(true);
    expect(await before(page, "[data-search]", 'nav[aria-label="Repositories"]')).toBe(true);
    // Opened in a folder of repositories, a Finished row names its repository after its title (AC-FINISHED-01); shut again after.
    await page.evaluate(`[...document.querySelectorAll(".fold")].find(button => button.textContent.includes("Finished")).click()`);
    await page.waitFor(`!!document.querySelector('li[data-group="finished"]')`);
    expect(await page.evaluate<string[]>(`(() => { const title = document.querySelector('li[data-group="finished"] .title'); return [title.firstChild.textContent, title.querySelector(".repo")?.textContent]; })()`)).toEqual(["Price Rounding Rules", "pricing-rules"]);
    await page.evaluate(`[...document.querySelectorAll(".fold")].find(button => button.textContent.includes("Finished")).click()`);
    await page.waitFor(`!document.querySelector('li[data-group="finished"]')`);
    // The person opens Set aside and leaves Finished shut before searching.
    await page.evaluate(`[...document.querySelectorAll(".fold")].find(button => button.textContent.includes("Set aside")).click()`);
    await type(page, "PRICE");
    await page.waitFor(`!!document.querySelector("[data-matches]")`);
    expect(await page.evaluate<string>(`document.querySelector("[data-matches]").innerText.replace(/\\s+/g, " ").trim()`)).toBe("3 matches for “PRICE” Clear search");
    expect(await heads(page)).toEqual(["Idle 1", "Finished 1", "Set aside 1"]);
    // The matches line sits under the filters and above the groups (AC-SEARCH-02).
    expect(await before(page, 'nav[aria-label="Repositories"]', "[data-matches]")).toBe(true);
    expect(await before(page, "[data-matches]", ".found")).toBe(true);
    expect(await titles(page)).toEqual(["Bulk Price Import", "Price Rounding Rules", "Old Price Idea"]);
    // During a search the folds have no button, and Recently changed is not shown.
    expect(await page.evaluate<number>(`document.querySelectorAll(".fold").length`)).toBe(0);
    expect(await page.evaluate<boolean>(`!!document.querySelector('[data-group="recent"]')`)).toBe(false);
    // The repository filters keep their counts; a repository's name matches only with none chosen.
    expect(await page.evaluate<string>(`document.querySelector('nav[aria-label="Repositories"]').innerText.replace(/\\s+/g, " ").trim()`)).toContain("All repositories 7 storefront 3 pricing-rules 2 warehouse-tools 2");
    await type(page, "warehouse");
    await page.waitFor(`document.querySelector("[data-matches]")?.textContent.includes("2 matches")`);
    await page.evaluate(`[...document.querySelectorAll(".chip")].find(chip => chip.textContent.startsWith("warehouse-tools")).click()`);
    await page.waitFor(`!!document.querySelector("[data-no-match]")`);
    expect(await page.evaluate<string>(`document.querySelector("[data-no-match]").innerText.replace(/\\s+/g, " ").trim()`)).toBe("Nothing matches “warehouse” Kiln searched the names, branches and folders of everything it found in warehouse-tools, including Finished and Set aside. Clear search");
    expect(await titles(page)).toEqual([]);
    expect(await page.evaluate<boolean>(`!!document.querySelector("[data-matches]")`)).toBe(false);
    // Clear search gives back each fold as it was left: Set aside open, Finished shut.
    await page.evaluate(`[...document.querySelectorAll(".chip")].find(chip => chip.textContent.startsWith("All repositories")).click()`);
    await page.evaluate(`[...document.querySelectorAll("button")].find(button => button.textContent.trim() === "Clear search").click()`);
    await page.waitFor(`!document.querySelector("[data-no-match]") && !document.querySelector("[data-matches]")`);
    expect(await page.evaluate<string>(`document.querySelector("[data-search]").value`)).toBe("");
    expect(await page.evaluate<string[]>(`[...document.querySelectorAll(".fold")].map(button => button.textContent.replace(/\\s+/g, " ").trim() + " " + button.getAttribute("aria-expanded"))`)).toEqual(["▸Finished 1 false", "▸Set aside 1 true"]);
    // A line Kiln reads after the text was typed is narrowed the same way.
    await type(page, "pickup");
    await page.waitFor(`document.querySelector("[data-matches]")?.textContent.includes("1 match")`);
    server.send("home", home({ ready: [...home().ready, withoutTrack(line("Pickup Lockers", "pricing-rules", { group: "ready", kind: "brief", button: "review_and_start", where: "source-material/pickup-lockers/" })), withoutTrack(line("Gift Wrap", "pricing-rules", { group: "ready", kind: "brief", where: "source-material/gift-wrap/" }))] }));
    await page.waitFor(`document.querySelector("[data-matches]")?.textContent.includes("2 matches")`);
    expect(await titles(page)).toEqual(["Store Pickup Windows", "Pickup Lockers"]);
    // Set aside left shut opens to show a match, and is shut again once the search is cleared; Finished left open stays open.
    await type(page, "");
    await page.evaluate(`[...document.querySelectorAll(".fold")].find(button => button.textContent.includes("Set aside")).click()`);
    await page.evaluate(`[...document.querySelectorAll(".fold")].find(button => button.textContent.includes("Finished")).click()`);
    await page.waitFor(`[...document.querySelectorAll(".fold")].map(button => button.getAttribute("aria-expanded")).join() === "true,false"`);
    await type(page, "old price");
    await page.waitFor(`document.querySelector("[data-matches]")?.textContent.includes("1 match")`);
    expect(await heads(page)).toEqual(["Set aside 1"]);
    expect(await titles(page)).toEqual(["Old Price Idea"]);
    await page.evaluate(`[...document.querySelectorAll("button")].find(button => button.textContent.trim() === "Clear search").click()`);
    await page.waitFor(`!document.querySelector("[data-matches]")`);
    expect(await page.evaluate<string[]>(`[...document.querySelectorAll(".fold")].map(button => button.textContent.replace(/\\s+/g, " ").trim() + " " + button.getAttribute("aria-expanded"))`)).toEqual(["▸Finished 1 true", "▸Set aside 1 false"]);
    expect(await page.evaluate<number>(`document.querySelectorAll('li[data-group="setAside"]').length`)).toBe(0);
    expect(page.problems).toEqual([]);
  } finally { await page.close(); }
}, 60_000);

// Catches a row button that does something other than its line's, a row reason or panel the line doesn't share, a row that moves the
// page, or a row next step announced twice (AC-RECENT-01 to 03).
it("lists the three lines changed most recently under Needs you, and a row's button does what its line's does, its result shown in both places (AC-RECENT-01 to 03)", async () => {
  server = await serveViewFixture({ port: 0, folder: "home", snapshot: runningSnapshot(), home: home(),
    respond: async (command) => command === "POST /api/home/open" ? { status: 200, body: { ok: false, reason: "Its checkout has changes that aren't committed." } } : { status: 200, body: { ok: true } } });
  const page = await chrome.open(`${new URL(server.address).origin}/home`, { width: 1280, height: 900 });
  try {
    await page.waitFor(`!!document.querySelector('[data-group="recent"]')`, 15_000);
    expect(await page.evaluate<string[]>(`[...document.querySelectorAll("[data-recent-row]")].map(row => row.getAttribute("data-recent-row"))`)).toEqual(["storefront:Store Pickup Windows", "warehouse-tools:damaged-goods-photos", "storefront:Backorder Emails"]);
    expect(await heads(page)).toEqual(["Recently changed", "Idle 3", "Ready to start 1", "Not ready yet 1", "▸Finished 1", "▸Set aside 1"]);
    // In a folder each row names its repository (AC-RECENT-02).
    expect(await page.evaluate<string[]>(`[...document.querySelectorAll("[data-recent-row] .repo")].map(repo => repo.textContent)`)).toEqual(["storefront", "warehouse-tools", "storefront"]);
    // The row's next step sits in no live region; the line's own sits in exactly one.
    expect(await page.evaluate<number>(`document.querySelector('[data-recent-row="storefront:Store Pickup Windows"]').querySelectorAll("[aria-live]").length`)).toBe(0);
    expect(await page.evaluate<number>(`document.querySelector('li[data-item="storefront:Store Pickup Windows"]').querySelectorAll("[aria-live]").length`)).toBe(1);
    const scroll = await page.evaluate<number>("window.scrollY");
    await page.evaluate(`document.querySelector('[data-recent-row="storefront:Store Pickup Windows"] [data-open]').click()`);
    await page.waitFor(`document.querySelectorAll(".problem").length === 2`);
    expect(server.commands.filter(one => one.startsWith("POST /api/home/open"))).toEqual([`POST /api/home/open ${JSON.stringify({ item: "storefront:Store Pickup Windows" })}`]);
    expect(await page.evaluate<string[]>(`[...document.querySelectorAll(".problem")].map(problem => problem.closest("[data-recent-row], li[data-item]").getAttribute("data-recent-row") ?? problem.closest("li[data-item]").getAttribute("data-item"))`)).toEqual(["storefront:Store Pickup Windows", "storefront:Store Pickup Windows"]);
    expect(await page.evaluate<number>("window.scrollY")).toBe(scroll);
    // Review and start on a row opens its line, as on the line.
    await page.evaluate(`document.querySelector('[data-recent-row="storefront:Backorder Emails"] [data-open]').click()`);
    await page.waitFor(`document.querySelector('li[data-item="storefront:Backorder Emails"] .problem') !== null`);
    expect(server.commands.filter(one => one.startsWith("POST /api/home/open")).at(-1)).toBe(`POST /api/home/open ${JSON.stringify({ item: "storefront:Backorder Emails" })}`);
    // See what to fix on a row opens the line's panel, shown under the row and under the line.
    await page.evaluate(`document.querySelector('[data-recent-row="warehouse-tools:damaged-goods-photos"] [data-fix]').click()`);
    await page.waitFor(`document.querySelectorAll("[data-fix-panel]").length === 2`);
    expect(await page.evaluate<boolean>(`!!document.querySelector('[data-recent-row="warehouse-tools:damaged-goods-photos"] [data-fix-panel]') && !!document.querySelector('li[data-item="warehouse-tools:damaged-goods-photos"] [data-fix-panel]')`)).toBe(true);
    // Rows carry only the line's main button.
    expect(await page.evaluate<string[]>(`[...document.querySelectorAll("[data-recent-row] .actions button")].map(button => button.textContent.trim())`)).toEqual(["Open", "Close", "Review and start"]);
    // Another checkout of the same name and source path has its own panel in both render sites.
    const original = home().notReady[0]!;
    const duplicate = { ...original, id: "warehouse-tools:other-checkout", checkout: "/other/warehouse-tools", lastChanged: hoursAgo(1.5) };
    server.send("home", home({ scope: { ...home().scope, repositories: [...home().scope.repositories, "warehouse-tools"] }, notReady: [original, duplicate] }));
    const otherFix = '[data-recent-row="warehouse-tools:other-checkout"] [data-fix]';
    await page.waitFor(`document.querySelector('${otherFix}')?.getAttribute('aria-expanded') === 'false'`);
    await page.click(otherFix);
    await page.waitFor(`document.querySelectorAll('[data-fix-panel]').length === 4`);
    await page.click('[data-recent-row="warehouse-tools:damaged-goods-photos"] [data-fix]');
    expect(await page.evaluate(`!!document.querySelector('[data-recent-row="warehouse-tools:other-checkout"] [data-fix-panel]') && !!document.querySelector('[data-item="warehouse-tools:other-checkout"] [data-fix-panel]')`)).toBe(true);
  } finally { await page.close(); }
}, 60_000);

it.each(["repository", "folder"] as const)("keeps search available through a plan-only read and a final empty %s list (AC-SEARCH-01, AC-SEARCH-03)", async kind => {
  const blank = home({ scope: { kind, name: "shop", repositories: ["shop"], nothingFound: ["shop"] }, idle: [], ready: [], notReady: [], finished: [], setAside: [] });
  server = await serveViewFixture({ port: 0, folder: "home", snapshot: runningSnapshot(), home: { ...blank, plan: { status: "reading" } } });
  const page = await chrome.open(`${new URL(server.address).origin}/home`, { width: 420, height: 850 });
  try {
    await page.waitFor(`!!document.querySelector('[data-search]') && !!document.querySelector('[data-indeterminate]')`);
    await type(page, "Σ");
    await page.waitFor(`!!document.querySelector('[data-no-match]')`);
    server.send("home", { ...blank, scope: { ...blank.scope, scanning: ["shop"] } });
    await page.waitFor(`document.querySelector('[data-reading-words]')?.textContent === '${kind === "folder" ? "Reading repositories" : "Reading the repository"}'`);
    server.send("home", blank);
    await page.waitFor(`!document.querySelector('[data-reading]') && document.querySelector('[data-no-match] h2')?.textContent === 'Nothing matches “Σ”'`);
    const idle = [line("ΤΑΞΙΣ", "shop")];
    server.send("home", { ...blank, idle });
    await page.waitFor(`document.querySelector('[data-matches]')?.textContent.includes('1 match for “Σ”')`);
    server.send("home", blank);
    await page.waitFor(`document.querySelector('[data-no-match] h2')?.textContent === 'Nothing matches “Σ”'`);
    await page.click("[data-no-match] button");
    await page.waitFor(`!!document.querySelector('.lead-in') && !document.querySelector('[data-search]')`);
  } finally { await page.close(); }
}, 60_000);

it("filters same-named repositories by checkout, and counts only checks shown since returning from Exit Kiln (AC-SEARCH-01, AC-RECENT-01, AC-READING-01)", async () => {
  const checking = { state: "checking", lead: "Checking next step…" } as const;
  const east = { ...line("Pickup east", "shop", { checkout: "/east/shop", lastChanged: hoursAgo(1), nextStep: checking }), path: "source-material/pickup" };
  const west = { ...line("Pickup west", "shop", { checkout: "/west/shop", lastChanged: hoursAgo(2), nextStep: checking }), path: east.path };
  const both = home({ scope: { kind: "folder", name: "clients", repositories: ["shop", "shop"], nothingFound: [] }, idle: [east], ready: [withoutTrack({ ...west, group: "ready", kind: "brief", button: "review_and_start" })], notReady: [], finished: [], setAside: [] });
  server = await serveViewFixture({ port: 0, folder: "home", snapshot: runningSnapshot(), home: both });
  const page = await chrome.open(`${new URL(server.address).origin}/home`);
  try {
    await page.waitFor(`document.querySelector('[data-reading-count]')?.textContent === '0 of 2 lines'`);
    await page.evaluate(`[...document.querySelectorAll('.chip')].find(one => one.textContent.includes('/west/shop')).click()`);
    await page.waitFor(`document.querySelectorAll('[data-recent-row]').length === 1`);
    expect(await titles(page)).toEqual(["Pickup west"]);
    expect(await page.evaluate(`document.querySelector('[data-recent-row] [data-title]').textContent`)).toBe("Pickup west");
    expect(await page.evaluate(`document.querySelector('[data-recent-row] .repo').textContent`)).toBe("shop (/west/shop)");
    expect(await page.evaluate(`document.querySelector('[data-group="ready"] [data-item] .repo').textContent`)).toBe("shop (/west/shop)");
    await type(page, "Pickup");
    await page.waitFor(`document.querySelector('[data-matches]')?.textContent.includes('1 match for “Pickup” in shop (/west/shop)')`);
    await page.click("[data-exit-kiln]");
    await page.waitFor(`location.pathname === '/home/exit' && !document.querySelector('[data-reading]')`);
    server.send("home", { ...both, exit: { ...both.exit, state: "waiting" }, idle: [{ ...east, nextStep: { state: "known", lead: "Next session runs", title: "Build the PRD" } }] });
    await page.waitFor(`!!document.querySelector('[data-exit-waiting]')`);
    await page.evaluate("history.back()");
    await page.waitFor(`document.querySelector('[data-reading-count]')?.textContent === '0 of 1 lines'`);
    server.send("home", { ...both, ready: [] });
    await page.waitFor(`document.querySelector('.chip[aria-pressed="true"]')?.textContent.startsWith('All repositories')`);
    expect(await titles(page)).toEqual(["Pickup east"]);
    expect(await page.evaluate(`document.querySelector('[data-matches]').textContent`)).toContain("1 match for “Pickup”");
    expect(await page.evaluate(`document.querySelector('[data-matches]').textContent`)).not.toContain("/west/shop");
    await type(page, "");
    await page.waitFor(`document.querySelector('[data-recent-row] [data-title]')?.textContent === 'Pickup east'`);
  } finally { await page.close(); }
}, 60_000);

it("searches actual document folders, shows unfinished intake in both groups, and labels a cancelled plan without a landing reference (AC-SEARCH-01, AC-FACTS-01, AC-FINISHED-01)", async () => {
  const initiative = line("Rewards: Tiers", "storefront", { path: "docs/initiatives/rewards/row-key", where: "docs/initiatives/rewards/", kind: "planned_prd" });
  const intake = bare(line("Old intake", "storefront", { group: "notReady", kind: "unfinished_intake", where: "source-material/old-intake/" }));
  const cancelled = bare(line("Retired plan", "storefront", { group: "finished", finished: { build: "phased", phases: 0, cancelled: 2, sharedBranch: "develop" } }));
  const list = home({ idle: [initiative], notReady: [intake], finished: [cancelled], ready: [], setAside: [] });
  server = await serveViewFixture({ port: 0, folder: "home", snapshot: runningSnapshot(), home: list });
  const page = await chrome.open(`${new URL(server.address).origin}/home`);
  const facts = (group: string) => page.evaluate<string[]>(`[...document.querySelectorAll('[data-group="${group}"] [data-facts] > *')].map(fact => fact.dataset.fact ?? fact.textContent)`);
  const intakeFacts = ["Unfinished intake", "branch", "documents", "last-changed"];
  try {
    await page.waitFor(`document.querySelector('[data-group="notReady"] [data-kind]')?.textContent === 'Unfinished intake'`);
    expect(await facts("notReady")).toEqual(intakeFacts);
    await type(page, "/row-key");
    await page.waitFor(`!!document.querySelector('[data-no-match]')`);
    await type(page, "docs/initiatives/rewards/");
    await page.waitFor(`document.querySelector('[data-item] [data-fact="documents"]')?.textContent.includes('docs/initiatives/rewards/')`);
    expect(await titles(page)).toEqual(["Rewards: Tiers"]);
    await type(page, "Retired");
    await page.waitFor(`document.querySelector('[data-landed]')?.textContent.trim() === 'Cancellation on develop'`);
    expect(await page.evaluate(`document.querySelector('[data-landed]').closest('li').querySelectorAll('a').length`)).toBe(0);
    await type(page, "");
    await page.evaluate(`[...document.querySelectorAll('.fold')].find(button => button.textContent.includes('Finished')).click()`);
    await page.waitFor(`document.querySelector('[data-landed]')?.textContent.trim() === 'Cancellation on develop'`);
    server.send("home", { ...list, notReady: [], setAside: [{ ...intake, group: "setAside", canPutBack: true }] });
    await type(page, "Old intake");
    await page.waitFor(`document.querySelector('[data-group="setAside"] [data-kind]')?.textContent === 'Unfinished intake'`);
    expect(await facts("setAside")).toEqual(intakeFacts);
  } finally { await page.close(); }
});

// Catches More offered on a summary that fits, or missing on one that is cut, at either width (AC-FACTS-02).
it("offers More only where a summary is cut, at a narrow and a wide window, and Less cuts it back (AC-FACTS-02)", async () => {
  server = await serveViewFixture({ port: 0, folder: "home", snapshot: runningSnapshot(), home: home() });
  for (const [width, long, short] of [[1280, true, false], [420, true, false]] as const) {
    const page = await chrome.open(`${new URL(server.address).origin}/home`, { width, height: 900 });
    try {
      await page.waitFor(`!!document.querySelector('li[data-item="storefront:Store Pickup Windows"] [data-summary]')`, 15_000);
      const more = (id: string) => page.evaluate<boolean>(`!!document.querySelector('li[data-item="${id}"] [data-summary] .more')`);
      await page.waitFor(`${long} === !!document.querySelector('li[data-item="storefront:Store Pickup Windows"] [data-summary] .more')`);
      expect(await more("pricing-rules:Bulk Price Import"), `${width}`).toBe(short);
      // A line with no summary has neither; its facts show without pressing anything.
      expect(await page.evaluate<string>(`document.querySelector('li[data-item="warehouse-tools:Carrier Rates"] [data-facts]').innerText.replace(/\\s+/g, " ").trim()`)).toMatch(/^Branch prd\/carrier-rates ?Not merged Documents docs\/prds\/carrier-rates\/ Last changed/);
      expect(await more("warehouse-tools:Carrier Rates")).toBe(false);
      // A change in the last day is drawn brighter and bolder than an older one (AC-FACTS-03).
      // Brighter is measured as relative luminance (WCAG), from the color drawn on a canvas so any color syntax reads the same.
      const look = (id: string) => page.evaluate<{ weight: number; luminance: number }>(`(() => {
        const style = getComputedStyle(document.querySelector('li[data-item="${id}"] [data-fact="last-changed"] .value'));
        const context = document.createElement("canvas").getContext("2d");
        context.fillStyle = style.color; context.fillRect(0, 0, 1, 1);
        const [r, g, b] = [...context.getImageData(0, 0, 1, 1).data].slice(0, 3).map(value => { const c = value / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
        return { weight: Number(style.fontWeight), luminance: 0.2126 * r + 0.7152 * g + 0.0722 * b };
      })()`);
      const [fresh, old] = await Promise.all([look("storefront:Store Pickup Windows"), look("warehouse-tools:Carrier Rates")]);
      expect(fresh.weight).toBeGreaterThan(old.weight);
      expect(fresh.luminance).toBeGreaterThan(old.luminance);
      await page.evaluate(`document.querySelector('li[data-item="storefront:Store Pickup Windows"] [data-summary] .more').click()`);
      await page.waitFor(`document.querySelector('li[data-item="storefront:Store Pickup Windows"] [data-summary] .more').textContent === "Less"`);
      expect(await page.evaluate<string>(`document.querySelector('li[data-item="storefront:Store Pickup Windows"] [data-summary]').textContent`)).toContain("a note on the order desk.");
      await page.evaluate(`document.querySelector('li[data-item="storefront:Store Pickup Windows"] [data-summary] .more').click()`);
      await page.waitFor(`document.querySelector('li[data-item="storefront:Store Pickup Windows"] [data-summary] .more')?.textContent === "More"`);
    } finally { await page.close(); }
  }
}, 60_000);

it("remeasures an unrecognized folder summary while open and offers More for a one-pixel overflow (AC-FACTS-02)", async () => {
  const original = home().notReady[0]!;
  const summary = { ...original, summary: `In source-material/, ${LONG}` };
  const withFolder = (item: HomeItem) => home({ notReady: [item] });
  server = await serveViewFixture({ port: 0, folder: "home", snapshot: runningSnapshot(), home: withFolder(summary) });
  const page = await chrome.open(`${new URL(server.address).origin}/home`, { width: 420, height: 900 });
  const row = '[data-group="notReady"] [data-summary]';
  const button = `document.querySelector('${row} button')`;
  try {
    await page.waitFor(`${button}?.textContent === 'More'`);
    await page.click(`${row} button`);
    await page.waitFor(`${button}?.textContent === 'Less'`);
    server.send("home", withFolder({ ...summary, summary: "In source-material/, 2 files." }));
    await page.waitFor(`document.querySelector('${row} [data-kind]')?.textContent.includes('2 files.') && !${button}`);
    // Set the available width from the rendered text, so the test measures the boundary with any installed fonts.
    await page.evaluate(`(() => {
      const row = document.querySelector('${row}');
      const range = document.createRange();
      range.selectNodeContents(row.querySelector('[data-kind]'));
      row.parentElement.style.width = (range.getBoundingClientRect().width - 1) + 'px';
    })()`);
    await page.waitFor(`${button}?.textContent === 'More'`);
    await page.click(`${row} button`);
    await page.waitFor(`${button}?.textContent === 'Less'`);
    await page.evaluate(`document.querySelector('${row}').parentElement.style.width = ''`);
    await page.waitFor(`!${button}`);
    expect(await page.evaluate(`document.documentElement.scrollWidth === innerWidth`)).toBe(true);
  } finally { await page.close(); }
}, 60_000);

// Catches a progress line that scrolls away, stays after reading ends, or still moves for a person who asked for reduced motion
// (AC-READING-01, AC-READING-02, AC-READING-04).
it("keeps the progress line in view while the page scrolls, leaves it once reading ends and shows it again, and moves nothing under reduced motion (AC-READING-01, AC-READING-02, AC-READING-04)", async () => {
  const checking = { state: "checking" as const, lead: "Checking next step…" as const };
  // style-guide is read and empty while warehouse-tools is still being read, so the line naming it waits for the reading (AC-TOP-02).
  const reading = home({ scope: { ...home().scope, scanning: ["warehouse-tools"], nothingFound: ["style-guide"] }, idle: [...Array.from({ length: 12 }, (_, at) => line(`Line ${at}`, "storefront", { nextStep: checking })), ...home().idle] });
  server = await serveViewFixture({ port: 0, folder: "home", snapshot: runningSnapshot(), home: reading });
  for (const reducedMotion of [false, true]) {
    const page = await chrome.open(`${new URL(server.address).origin}/home`, { width: 1280, height: 700, reducedMotion });
    try {
      await page.waitFor(`!!document.querySelector("[data-reading]")`, 15_000);
      expect(await page.evaluate<string>(`document.querySelector("[data-reading]").innerText.replace(/\\s+/g, " ").trim()`)).toBe("Reading repositories 3 of 4 now warehouse-tools");
      // The line sits at the top of the page, under the header holding Exit Kiln and above the page's heading.
      const place = await page.evaluate<{ header: number; top: number; bottom: number; heading: number }>(`(() => { const line = document.querySelector("[data-reading]").getBoundingClientRect(); return { header: document.querySelector("header.top").getBoundingClientRect().bottom, top: line.top, bottom: line.bottom, heading: document.querySelector("h1").getBoundingClientRect().top }; })()`);
      expect(await page.evaluate<boolean>(`!!document.querySelector("header.top [data-exit-kiln]")`)).toBe(true);
      expect(place.top).toBeGreaterThanOrEqual(place.header);
      expect(place.bottom).toBeLessThanOrEqual(place.heading);
      // Nothing names the repositories being read apart from the progress line, nor says Nothing in … while reading.
      expect(await page.evaluate<boolean>(`document.body.textContent.includes("Reading warehouse-tools")`)).toBe(false);
      expect(await page.evaluate<boolean>(`!!document.querySelector("[data-nothing-found]")`)).toBe(false);
      await page.evaluate("window.scrollTo(0, 1500)");
      await page.waitFor("window.scrollY > 1000");
      expect(await page.evaluate<number>(`Math.round(document.querySelector("[data-reading]").getBoundingClientRect().top)`)).toBe(0);
      const motion = () => page.evaluate<{ mark: string; fill: string; markSpins: string }>(`(() => { const mark = getComputedStyle(document.querySelector("[data-reading-mark]")); const fill = document.querySelector("[data-reading-fill]"); return { mark: mark.animationName, fill: fill ? getComputedStyle(fill).transitionDuration : "", markSpins: getComputedStyle(document.querySelector("[data-checking-mark]")).animationName }; })()`);
      const moving = await motion();
      if (reducedMotion) expect(moving).toEqual({ mark: "none", fill: "0s", markSpins: "none" });
      else { expect(moving.mark).not.toBe("none"); expect(moving.fill).not.toBe("0s"); expect(moving.markSpins).not.toBe("none"); }
      // Every repository read and 4 of the 12 lines settled: the count is of every line that has said Checking since the line
      // showed, and the bar fills by repositories read plus lines checked over repositories plus those lines: (4 + 4) / (4 + 12).
      server.send("home", home({ idle: [...Array.from({ length: 12 }, (_, at) => line(`Line ${at}`, "storefront", at < 4 ? {} : { nextStep: checking })), ...home().idle] }));
      await page.waitFor(`document.querySelector("[data-reading-words]")?.textContent === "Working out next steps"`);
      expect(await page.evaluate<string>(`document.querySelector("[data-reading]").innerText.replace(/\\s+/g, " ").trim()`)).toBe("Working out next steps 4 of 12 lines Every repository is read");
      expect(await page.evaluate<string>(`document.querySelector("[data-reading-fill]").style.width`)).toBe("50%");
      // Every repository read, only the plan still being read: no count, and a bar that moves without filling, drawn nowhere under reduced motion.
      server.send("home", home({ plan: { status: "reading" } }));
      await page.waitFor(`document.querySelector("[data-reading-words]")?.textContent === "Reading the requirements plan"`);
      expect(await page.evaluate<boolean>(`!!document.querySelector("[data-reading-count]")`)).toBe(false);
      const segment = await page.evaluate<{ visibility: string; animation: string }>(`(() => { const style = getComputedStyle(document.querySelector("[data-indeterminate]")); return { visibility: style.visibility, animation: style.animationName }; })()`);
      expect(segment).toEqual(reducedMotion ? { visibility: "hidden", animation: "none" } : { visibility: "visible", animation: expect.not.stringMatching(/^none$/) });
      server.send("home", home({ plan: { status: "none", waitsForBilling: true, reading: { agent: "Codex" } } }));
      await page.waitFor(`!!document.querySelector('[data-plan="waits"]') && !!document.querySelector('[data-indeterminate]')`);
      // Reading done: the progress line leaves, and the repositories with nothing found are one line, named on Show.
      server.send("home", home());
      await page.waitFor(`!document.querySelector("[data-reading]")`);
      expect(await page.evaluate<string>(`document.querySelector("[data-nothing-found]").innerText.replace(/\\s+/g, " ").trim()`)).toBe("Nothing in 1 other Show");
      await page.evaluate(`document.querySelector("[data-nothing-found]").click()`);
      await page.waitFor(`document.querySelector("[data-nothing-found-names]")?.textContent === "style-guide"`);
      expect(await page.evaluate<string>(`document.querySelector("[data-nothing-found]").innerText.replace(/\\s+/g, " ").trim()`)).toBe("Nothing in 1 other Hide");
      await page.evaluate(`document.querySelector("[data-nothing-found]").click()`);
      await page.waitFor(`!document.querySelector("[data-nothing-found-names]")`);
      // A line checking again brings it back.
      server.send("home", reading);
      await page.waitFor(`!!document.querySelector("[data-reading]")`);
    } finally { await page.close(); }
  }
}, 60_000);

// Catches a header that doesn't say where the home screen runs from, or says it on a run's pages too.
it("says beside Exit Kiln where the home screen runs from and when it started, on its list page and exit page, and not on a run's page (AC-WHERE-01)", async () => {
  // Started yesterday at 10:15 AM, so the time carries its day as every other time on the page does.
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  yesterday.setHours(10, 15, 0, 0);
  const startedAt = yesterday.toISOString();
  server = await serveViewFixture({ port: 0, folder: "home", snapshot: runningSnapshot(), home: home({ runsFrom: { path: "/home/sam/code/acme", shown: "~/code/acme", startedAt } }) });
  const origin = new URL(server.address).origin;
  const page = await chrome.open(`${origin}/home`, { width: 1280, height: 900 });
  try {
    await page.waitFor(`!!document.querySelector("[data-runs-from]")`, 15_000);
    const said = await page.evaluate<string>(`document.querySelector("[data-runs-from]").innerText.replace(/\\s+/g, " ").trim()`);
    expect(said).toBe("Running from ~/code/acme · started Yesterday 10:15 AM");
    // It sits in the header, just before Exit Kiln.
    expect(await page.evaluate<boolean>(`document.querySelector("header [data-runs-from]").nextElementSibling === document.querySelector("header [data-exit-kiln]")`)).toBe(true);
    await page.click("[data-exit-kiln]");
    await page.waitFor(`location.pathname === "/home/exit"`, 15_000);
    expect(await page.evaluate<string>(`document.querySelector("header [data-runs-from]").innerText.replace(/\\s+/g, " ").trim()`)).toBe(said);
  } finally { await page.close(); }
  // A run's own page shows nothing of where the home screen runs from.
  await server.close();
  server = await serveViewFixture({ port: 0, folder: "customer-returns", snapshot: runningSnapshot() });
  const run = await chrome.open(server.address, { width: 1280, height: 900 });
  try {
    await run.waitFor(`!!document.querySelector("header [data-exit-kiln]")`, 15_000);
    expect(await run.evaluate<boolean>(`!!document.querySelector("[data-runs-from]")`)).toBe(false);
  } finally { await run.close(); }
}, 60_000);
