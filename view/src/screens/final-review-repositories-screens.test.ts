// The final review of a PRD in several repositories, in its mockups' states
// (docs/changes/kiln-start-the-build-repositories/mockups; Kiln Start the Build Repositories
// AC-LIST-01 to 04, AC-CARD-01, AC-CARD-02, AC-HOLD-01 to 04, AC-TAKEN-01, AC-TAKEN-02, AC-PLAN-01):
// what each repository's row says and offers, the card's line, and everything the build waits for.
// What the rows are read from is proved in src/engine/final-review-repositories.integration.test.ts.
process.env.TZ = "America/New_York";

import { describe, expect, it } from "vitest";
import type { RepositoryNeed } from "../../../src/engine/repository-check.js";
import type { RepositoryRow, RequirementsView, Snapshot } from "../../../src/engine/snapshot.js";
import type { RunFacts } from "../../../src/engine/run-view.js";
import { runningSnapshot } from "../../../src/test-support/sample-snapshots.js";
import { sampleSettingsRows } from "../../../src/test-support/sample-tabs.js";
import { button, settingRow, startButton, startCardOf, text as words } from "../test-support/page-parts.js";
import { renderPage } from "../test-support/render-page.js";

const BRANCH = "prd/customer-returns";
/** A name in its own font ends before the punctuation after it. */
const text = (markup: string) => words(markup).replace(/ ([.,])/g, "$1");
const row = (name: string, phases: string[], change: Partial<RepositoryRow> = {}): RepositoryRow => ({
  name, label: name, addressPath: `acme/${name}`, checkoutFolder: `~/devel/acme/${name}`, kind: "named", baseBranch: "develop", baseBranches: ["develop", "main"],
  worktreePath: `~/devel/acme/.worktrees/customer-returns/${name}`, fixed: false, fieldErrors: {}, phases, needs: [], ...change,
});
const asking = (one: RepositoryRow): RepositoryRow => { if (one.question) delete one.checkoutFolder; return one; };
const rows = (change: Record<string, Partial<RepositoryRow>> = {}): RepositoryRow[] => [
  row("acme-shop", ["1", "2", "3", "4", "5", "6", "8"], { kind: "prd", fixed: true, baseSet: "run_start", ...change["acme-shop"] }),
  row("notifications", ["3", "7"], { baseBranches: ["develop", "main", "release/2.4"], ...change["notifications"] }),
  row("loyalty-api", ["4", "5"], change["loyalty-api"]), row("acme-docs", ["8"], { baseBranch: "main", ...change["acme-docs"] }),
].map(asking);
const where: Partial<RepositoryRow> = {
  baseBranch: "", needs: [{ kind: "where", text: "Tell Kiln where acme/loyalty-api is, or clone it." }],
  question: { kind: "where", repository: "acme/loyalty-api", label: "loyalty-api", searchedFrom: "~/devel/acme", checkouts: [], found: 0, clone: { command: "git clone git@github.com:acme/loyalty-api.git ~/devel/acme/loyalty-api", folder: "~/devel/acme/loyalty-api" } },
};
const taken = (change: Partial<NonNullable<RepositoryNeed["taken"]>> = {}): Partial<RepositoryRow> => ({ needs: [{ kind: "taken", text: `Free the branch name ${BRANCH} in notifications.`, taken: {
  branch: BRANCH, where: "checkout", commits: { base: "develop", count: 3, last: "2026-12-02T10:15:00-05:00" }, command: `cd ~/devel/acme/notifications &&\ngit branch -m ${BRANCH} ${BRANCH}-old`, renamesOnOrigin: false, ...change,
} as NonNullable<RepositoryNeed["taken"]> }] });
const ORIGIN = "Couldn’t reach origin: ERROR: Repository not found.";

/** The page at the final review, or while its feedback is worked in when `view` drops the review. */
function page(repositories: RepositoryRow[], { view = {}, facts = {}, connected = true, canChange = true }: { view?: Partial<RequirementsView>; facts?: RunFacts; connected?: boolean; canChange?: boolean } = {}): string {
  const base = runningSnapshot();
  const requirements: RequirementsView = {
    origin: { kind: "brief", path: "source-material/returns", title: "Returns", files: ["source-material/returns/returns-brief.md"], commit: "a".repeat(40), committedAt: "2026-12-14T13:00:00Z" },
    plan: { status: "read", agent: "Claude Code", canReadAgain: false } as unknown as RequirementsView["plan"], rows: [], feedback: [], atReview: "final", build: { refinementConfirmation: "not_needed" },
    review: { kind: "final", file: "docs/prds/customer-returns/customer-returns-stakeholder-review.html", readySince: "2026-12-14T15:00:00Z", openAssumptions: 0, freshSessionCommand: "claude" }, ...view,
  };
  if (view.refreshing) delete requirements.review;
  const snapshot: Snapshot = { ...base, requirements, repositories, feature: { ...base.feature, state: view.refreshing ? "implementing" : "final_review", multiRepository: true },
    settingsRows: sampleSettingsRows({ runStarted: true, ...(canChange ? { repositoriesOpen: true as const } : {}), requirements: { refined: true, early: "passed", final: "ahead" } }) };
  return renderPage({ snapshot, facts, connected, now: Date.parse("2026-12-26T17:00:00Z"), config: { token: "t", base: "/customer-returns" } }).body;
}
const branch = (markup: string) => settingRow(markup, "branch");
const item = (markup: string, name: string) => new RegExp(`<li[^>]*data-repository="${name}"[\\s\\S]*?</li>`).exec(branch(markup))?.[0] ?? "";
const card = (markup: string) => text(startCardOf(markup));
/** The card's holds: each one's sentence and its link's words. */
const holds = (markup: string) => [...startCardOf(markup).matchAll(/<div class="hold[\s\S]*?<p[^>]*>([\s\S]*?)<\/p>([\s\S]*?)<\/div>/g)].map(([, said, link]) => [text(said!), text(link!)]);
const pressable = (markup: string) => startButton(markup) !== "" && !/<button[^>]* disabled/.test(startButton(markup));

describe("the repositories the build uses (mockup 1.2)", () => {
  it("gives each its phases, address, checkout and base branch, and offers the ones still to choose", () => {
    const markup = page(rows());
    expect(text(item(markup, "acme-shop"))).toMatch(/^acme-shop Holds the PRD\. Phases 1 to 6 and 8 develop acme\/acme-shop\s?· ~\/devel\/acme\/acme-shop\s?· Set when the run started$/);
    expect(item(markup, "acme-shop")).not.toContain("<select");
    expect(text(item(markup, "notifications"))).toMatch(/^notifications Phases 3 and 7 develop main release\/2\.4 acme\/notifications\s?· ~\/devel\/acme\/notifications$/);
    expect(item(markup, "notifications")).toMatch(/<select[^>]*aria-label="Base branch in notifications"(?![^>]* disabled)/);
    expect(text(item(markup, "acme-docs"))).toContain("Phase 8");
    // The branch and the folder stay as the run started with them.
    expect(text(branch(markup))).toContain("Work on Set when the run started");
    expect(branch(markup)).not.toMatch(/<input/);
  });
  it("shows a base branch that is fixed as text, with when it was set (AC-LIST-03)", () => {
    const markup = page(rows({ notifications: { fixed: true, baseSet: "build_start" }, "loyalty-api": { kind: "added", fixed: true, baseSet: "session" } }));
    expect(["notifications", "loyalty-api"].map(name => item(markup, name).includes("<select"))).toEqual([false, false]);
    expect(text(item(markup, "notifications"))).toContain("Set when you pressed Start the build");
    expect(text(item(markup, "loyalty-api"))).toContain("Set when a session added it");
  });
  it("keeps a fixed base branch as text beside the question about its checkout, which can be answered (AC-LIST-03, AC-HOLD-02)", () => {
    const { baseBranch: _none, ...asked } = where; void _none;
    const markup = item(page(rows({ "loyalty-api": { ...asked, fixed: true, baseSet: "build_start" } })), "loyalty-api");
    expect(text(markup)).toMatch(/^loyalty-api Phases 4 and 5 develop acme\/loyalty-api\s?· Set when you pressed Start the build Kiln couldn’t find a checkout/);
    expect([markup.includes("<select"), /<input[^>]* disabled/.test(markup)]).toEqual([false, false]);
    // Not fixed, there is nothing to choose until the question is answered.
    expect(item(page(rows({ "loyalty-api": where })), "loyalty-api")).toMatch(/<select[^>]* disabled/);
  });
  it("offers nothing to change while Kiln sets them up", () => {
    const markup = page(rows().map(one => ({ ...one, fixed: true })), { canChange: false });
    expect(branch(markup)).not.toContain("<select");
  });
});

describe("the start card (mockups 1.1 to 1.4)", () => {
  it("says where they stand, with the way to them, and the button starts the build", () => {
    const markup = page(rows());
    expect(card(markup)).toContain("Repositories Change repositories 3 from develop, 1 from main");
    expect([holds(markup), pressable(markup)]).toEqual([[], true]);
  });
  it("waits while it checks them", () => {
    const markup = page(rows(), { facts: { checkingRepositories: 4 } });
    expect(card(markup)).toMatch(/Checking 4 repositories….*Start the build Checking the base branches on origin…$/);
    expect(pressable(markup)).toBe(false);
  });
  it("lists every need of every repository at once, each with the way to its row (mockup 2.3)", () => {
    const both = [...taken().needs!, { kind: "base" as const, text: "notifications’s base branch: release/2.4 isn’t on origin.", detail: "release/2.4 isn’t on origin." }];
    const markup = page(rows({ "loyalty-api": where, notifications: { needs: both }, "acme-docs": { baseBranch: "", baseBranches: [], needs: [{ kind: "origin", text: `acme-docs’s base branch: ${ORIGIN}`, detail: ORIGIN }] } }));
    expect(card(markup)).toContain("4, and 3 need an answer To settle first");
    expect(holds(markup)).toEqual([
      [`Free the branch name ${BRANCH} in notifications.`, "See how"], ["notifications’s base branch: release/2.4 isn’t on origin.", "Change repositories"],
      ["Tell Kiln where acme/loyalty-api is, or clone it.", "Answer it"], [`acme-docs’s base branch: ${ORIGIN}`, "Change repositories"],
    ]);
    expect(pressable(markup)).toBe(false);
    expect(button(startCardOf(markup), "Check again")).toBeTruthy();
    // Its own row says it too, without naming itself.
    expect(item(markup, "acme-docs")).toMatch(new RegExp(`role="alert">${ORIGIN}<`));
    expect(item(markup, "notifications")).toMatch(/role="alert">release\/2\.4 isn’t on origin\.</);
  });
  it("lets the build be chosen to follow the feedback whatever they need, and while they are checked", () => {
    const feedback = { refreshing: "feedback" as const, returnsToReview: true as const, afterFinalFeedback: "review" as const };
    const markup = page(rows({ "loyalty-api": where }), { view: feedback });
    expect(holds(markup)).toEqual([["Tell Kiln where acme/loyalty-api is, or clone it.", "Answer it"]]);
    expect([startButton(markup).endsWith("Start when my feedback is in"), pressable(markup)]).toEqual([true, true]);
    const checking = page(rows(), { view: feedback, facts: { checkingRepositories: 4 } });
    expect([card(checking).includes("Checking the base branches on origin…"), pressable(checking)]).toEqual([false, true]);
  });
  it("says why a setup stopped (mockup 4.1), and what feedback's build waits for (mockup 4.3)", () => {
    const stopped = "Kiln made loyalty-api’s branch, but couldn’t make its worktree. git said: No space left on device. notifications is set up. Start the build again, and Kiln makes only what’s missing.";
    const again = page(rows({ notifications: { fixed: true, baseSet: "build_start" }, "loyalty-api": { fixed: true, baseSet: "build_start" } }), { view: { build: { refinementConfirmation: "not_needed", startRefusal: stopped } } });
    expect([card(again).endsWith(`Kiln didn’t start the build ${stopped}`), pressable(again)]).toEqual([true, true]);
    const waits = "Your feedback is in, and the plan now changes loyalty-api too. Kiln needs to know where it is first.";
    const held = page(rows({ "loyalty-api": where }), { view: { build: { refinementConfirmation: "not_needed", startRefusal: waits } } });
    expect([card(held).endsWith(`Kiln didn’t start the build ${waits}`), holds(held).length, pressable(held)]).toEqual([true, 1, false]);
  });
});

describe("what a repository's own row asks for", () => {
  it("offers to clone one that isn't on this computer, and to check again (mockup 2.2)", () => {
    const markup = item(page(rows({ "loyalty-api": where })), "loyalty-api");
    expect(text(markup)).toContain("Kiln couldn’t find a checkout of acme/loyalty-api. It searched outward from ~/devel/acme/, never above your home folder. Where is it on this computer?");
    expect(text(markup)).toMatch(/Not on this computer yet\? Kiln can’t work on it until it is\. Run this in a terminal to clone it into ~\/devel\/acme\/loyalty-api, next to acme-shop: .*git clone git@github\.com:acme\/loyalty-api\.git ~\/devel\/acme\/loyalty-api.* When it finishes, check again\. Kiln finds it there, so you don’t need to say where it is\. Check again$/);
    expect(markup).toMatch(/<select[^>]* disabled/);
  });
  it("offers no clone command where Kiln has none, as for one whose remembered answer is being changed", () => {
    const { clone: _clone, ...question } = where.question!; void _clone;
    const markup = item(page(rows({ "loyalty-api": { ...where, question: { ...question, field: "~/work/loyalty-api" } } })), "loyalty-api");
    expect([markup.includes("data-clone"), markup.includes('value="~/work/loyalty-api"')]).toEqual([false, true]);
  });
  it("offers Change on one the person located, until its base branch is fixed (AC-HOLD-02)", () => {
    const at = (change: Partial<RepositoryRow>) => text(item(page(rows({ notifications: change })), "notifications"));
    expect(at({ located: "answer" })).toMatch(/You told Kiln where this is Change$/);
    expect(at({ located: "search" })).not.toContain("Change");
  });
  it("offers Change and the base branch while feedback is worked in too (AC-LIST-04)", () => {
    const markup = item(page(rows({ notifications: { located: "answer" } }), { view: { refreshing: "feedback", returnsToReview: true, afterFinalFeedback: "review" } }), "notifications");
    expect(text(markup)).toMatch(/You told Kiln where this is Change$/);
    expect(markup).toMatch(/<select[^>]*aria-label="Base branch in notifications"/);
    expect(markup).not.toMatch(/<(?:select|button)[^>]* disabled/);
  });
  it("says where a branch with the build's name is, what it holds and how to rename it (mockup 3.1)", () => {
    const said = text(item(page(rows({ notifications: taken() })), "notifications"));
    expect(said).toContain(`notifications already has a branch named ${BRANCH}, in its checkout but not on origin, with 3 commits that aren’t in develop. The last was on Dec 2. Kiln needs that name for this build. To keep the old work, rename its branch in a terminal:`);
    expect(said).toMatch(/git branch -m prd\/customer-returns prd\/customer-returns-old.* Check again$/s);
    expect(said).not.toMatch(/GitHub|That branch is/);
  });
  it("says that a rename reaches GitHub (mockup 3.2), and warns about another PRD's branch", () => {
    const said = text(item(page(rows({ notifications: taken({ where: "both", renamesOnOrigin: true, otherPrd: { feature: "Gift cards" } }) })), "notifications"));
    expect(said).toContain("in its checkout and on origin, with 3 commits that aren’t in develop.");
    expect(said).toContain("The last was on Dec 2. That branch is the feature branch of Gift cards, which Kiln has started. If that PRD isn’t finished, finish it before you rename the branch.");
    expect(said).toMatch(/This renames it on GitHub too, which closes any pull request open from it\. Check again$/);
  });
});

it("leaves the page of a PRD in one repository as it is", () => {
  const { phases: _phases, needs: _needs, baseSet: _set, ...one } = rows()[0]!; void _phases; void _needs; void _set;
  const markup = page([one], { canChange: false });
  expect([card(markup).includes("Repositories"), branch(markup).includes("data-base-set"), pressable(markup)]).toEqual([false, false, true]);
});
