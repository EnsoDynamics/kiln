// The home screen as the page shows it (Kiln Home Status and Navigation AC-TRACK-01 to 03,
// AC-GROUP-01 to 04, AC-DONE-01, AC-BRANCH-02, AC-ASIDE-01 and 04; Kiln Requirements Stages
// AC-HOME-06, 09, 11), and the screen before Start for a PRD started by hand (AC-BEGIN-04,
// AC-BEGIN-08; mockup 15). The lists themselves are proved in src/home/home.integration.test.ts.
process.env.TZ = "America/New_York";

import { render } from "svelte/server";
import { expect, it } from "vitest";
import type { HomeList } from "../../../src/home/home.js";
import type { HomeItem } from "../../../src/home/scan.js";
import type { RequirementsView, Snapshot } from "../../../src/engine/snapshot.js";
import { runningSnapshot } from "../../../src/test-support/sample-snapshots.js";
import Home from "./Home.svelte";
import Requirements from "./Requirements.svelte";

const text = (markup: string) => markup.replace(/<!--[\s\S]*?-->/g, "").replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/\s+/g, " ").replace(/ ([.,])/g, "$1").trim();
const quietSteps = { source: "done", prd: "done", design: "current", plan: "empty", build: "empty" } as const;
const item = (title: string, change: Partial<HomeItem> = {}): HomeItem => ({ id: `acme-shop:${title}`, repository: "acme-shop", checkout: "/x/acme-shop", title, path: `docs/prds/${title}`, where: `docs/prds/${title}/`, group: "idle", steps: quietSteps, sentence: "", canSetAside: false, canPutBack: false, alsoChanges: [], ...change });
const building = { source: "done", prd: "done", design: "done", plan: "done", build: "current" } as const;
const empty = { needsYou: [], workingNow: [], idle: [], ready: [], notReady: [], finished: [], setAside: [] };
const list = (change: Partial<HomeList> = {}): HomeList => ({
  scope: { kind: "repository", name: "acme-shop", sharedBranch: "develop", repositories: ["acme-shop"], nothingFound: [] },
  plan: { status: "read" },
  counts: { needsYou: 1, working: 1 },
  exit: { state: "open", token: "t1", stops: [], keepsRunning: [] },
  fetch: { state: "idle", lastFetchedAt: new Date(Date.now() - 5 * 60_000).toISOString(), unreachable: [] },
  needsYou: [item("Purchase approvals", { group: "needsYou", button: "open", state: { kind: "review", words: "Waiting for your review" }, sentence: "The early stakeholder review has been ready since 12:47 PM.", nextStep: { state: "known", lead: "Needs you", title: "The early stakeholder review has been ready since 12:47 PM." }, branch: { name: "prd/purchase-approvals", marks: ["not_merged"] } })],
  workingNow: [item("Customer returns", { group: "workingNow", button: "open", steps: building, built: { done: 2, of: 5 }, moving: true, state: { kind: "working", words: "Implementing phase 3", since: "2026-12-03T14:00:00Z" }, sentence: "2 of 5 phases built. Next: phase 4.", nextStep: { state: "known", lead: "Running now", skill: "implement-from-requirements", title: "Phase 3", then: { title: "Phase 4", skill: "implement-from-requirements" } }, alsoChanges: ["acme-admin"], branch: { name: "feature/customer-returns", marks: ["not_merged"] } })],
  idle: [
    item("Wholesale invoices", { button: "open", steps: building, built: { done: 2, of: 3 }, state: { kind: "unreadable", words: "Kiln can't read its state", address: "http://127.0.0.1:4321/wholesale-invoices" }, sentence: "2 of 3 phases built. Next: phase 3.", nextStep: { state: "known", lead: "Next session runs", skill: "implement-from-requirements", title: "Phase 3: Exports (3 of 3)", detail: "2 of 3 phases built" } }),
    item("Paused importer", { button: "open", canSetAside: true, state: { kind: "paused", words: "Paused in Write the PRD" }, sentence: "No PRD written yet. Next: write the PRD.", nextStep: { state: "checking", lead: "Checking next step…", title: "No PRD written yet" }, lastChanged: "2026-12-01T12:00:00Z" }),
    item("Return labels", { button: "open", canSetAside: true, state: { kind: "not_running", words: "Not running" }, branch: { name: "prd/return-labels", marks: ["not_merged", "origin_only"] }, startBranch: "prd/return-labels", sentence: "PRD written, no technical design yet. Kiln continues from there, with the early review once the PRD is refined.", nextStep: { state: "unknown", lead: "Next step unknown", title: "PRD draft recorded", detail: "Kiln couldn't read the installed method's plan." }, lastChanged: "2026-11-18T12:00:00Z" }),
  ],
  ready: [
    item("Gift card balance lookup", { group: "ready", kind: "brief", button: "review_and_start", canSetAside: true, steps: { source: "done", prd: "current", design: "empty", plan: "empty", build: "empty" }, where: "source-material/gift-card-balance/gift-card-balance-brief.md", nextStep: { state: "known", lead: "Next session runs", skill: "prd-writing-standards", title: "Write the PRD" } }),
    item("Loyalty program: Redemption", { group: "ready", kind: "planned_prd", button: "review_and_start", canSetAside: true, steps: { source: "done", prd: "current", design: "empty", plan: "empty", build: "empty" }, sentence: "Its build waits for Points earning.", buildWaitsFor: ["Points earning"] }),
  ],
  notReady: [item("Email digest", { group: "notReady", canSetAside: true, steps: { source: "current", prd: "empty", design: "empty", plan: "empty", build: "empty" }, sentence: "A brief not yet committed on develop. Commit it there and it moves up.", nextStep: { state: "known", lead: "Next step", title: "A brief not yet committed on develop. Commit it there and it moves up." }, branch: { name: "develop", marks: ["not_committed"] } })],
  finished: [item("Saved addresses", { group: "finished", steps: { source: "done", prd: "done", design: "done", plan: "done", build: "done" }, finished: { build: "phased", phases: 4, sharedBranch: "develop", landedAt: "2026-11-20T15:00:00Z" } })],
  setAside: [item("Old idea", { group: "setAside", canPutBack: true, steps: { source: "current", prd: "empty", design: "empty", plan: "empty", build: "empty" } })],
  ...change,
});
const markup = (shown: HomeList) => render(Home, { props: { config: { token: "t", base: "/home" }, initial: shown } }).body;
const page = (shown: HomeList) => text(markup(shown));

it("groups lines by what the person does next, each with its five steps, its next step, its state, its branch and its marks, with Finished and Set aside folded at the end (AC-TRACK-01 to 03, AC-GROUP-01 to 04, AC-DONE-01, AC-BRANCH-02, AC-ASIDE-01)", () => {
  const shown = page(list());
  expect(shown).toContain("1 needs you · 1 working");
  expect(shown).toContain("Repository acme-shop Shared branch develop Every branch, on this machine and on origin Origin fetched 5 min ago Fetch What are we building? Bring in something new Everything Kiln found");
  const order = ["Needs you 1", "Working now 1", "Idle 3", "Ready to start 2", "Not ready yet 1", "Finished 1", "Set aside 1"].map(heading => shown.indexOf(heading));
  expect(order.every(at => at >= 0)).toBe(true);
  expect([...order].sort((a, b) => a - b)).toEqual(order);
  expect(shown).toContain("Purchase approvals docs/prds/Purchase approvals/ prd/purchase-approvals Not merged Needs you The early stakeholder review has been ready since 12:47 PM. Source PRD Design Plan Build Waiting for your review Open");
  expect(shown).toContain("Customer returns docs/prds/Customer returns/ feature/customer-returns Not merged Running now implement-from-requirements Phase 3 then implement-from-requirements Also changes acme-admin. Source PRD Design Plan Build Implementing phase 3");
  expect(shown).toContain("Next session runs implement-from-requirements Phase 3: Exports (3 of 3) 2 of 3 phases built Its Kiln is at http://127.0.0.1:4321/wholesale-invoices. Source PRD Design Plan Build Kiln can't read its state Open");
  expect(shown).toContain("Checking next step… No PRD written yet Documents changed");
  expect(shown).toContain("Paused in Write the PRD Set aside Open");
  expect(shown).toContain("prd/return-labels Not merged On origin only Next step unknown PRD draft recorded Kiln couldn't read the installed method's plan.");
  expect(shown).toContain("Gift card balance lookup Brief source-material/gift-card-balance/gift-card-balance-brief.md Next session runs prd-writing-standards Write the PRD Source PRD Design Plan Build Set aside Review and start");
  expect(shown).toContain("Loyalty program: Redemption Planned PRD docs/prds/Loyalty program: Redemption/ Its build waits for Points earning.");
  expect(shown).toContain("Email digest docs/prds/Email digest/ develop Not committed Next step A brief not yet committed on develop. Commit it there and it moves up.");
  // The next step replaces the sentence (Kiln Home Next Step AC-NEXT-01): a known session by its skill, Checking and Unknown with none.
  expect(shown).not.toContain("Next: phase 4.");
  const html0 = markup(list());
  expect(html0).toMatch(/data-next="known" data-lead="Next session runs"[^>]*>[\s\S]*?<span class="skill mono[^"]*" data-skill[^>]*>prd-writing-standards<\/span>/);
  expect(html0).toMatch(/data-next="checking"(?:(?!<\/p>)[\s\S])*<\/p>/);
  expect(html0.match(/data-next="checking"(?:(?!<\/p>)[\s\S])*<\/p>/)![0]).not.toContain("data-skill");
  expect(html0.match(/data-next="unknown"(?:(?!<\/p>)[\s\S])*<\/p>/)![0]).not.toContain("data-skill");
  // Folded shut: the heading and count, no lines.
  expect(shown).not.toContain("Saved addresses");
  expect(shown).not.toContain("Old idea");
  // Each line's five steps: done, current (pulsing while working), empty; Build filled by its share of phases built (AC-TRACK-01, AC-TRACK-02).
  const html = markup(list());
  expect(html).toContain('aria-label="Source done, PRD done, Design done, Plan done, Build on now, 2 of 5 phases built"');
  expect(html).toMatch(/class="track[^"]* live"[^>]*aria-label="Source done, PRD done, Design done, Plan done, Build on now, 2 of 5 phases built"/);
  expect(html).toMatch(/data-step="build" data-state="current"><span class="bar[^"]*"><span class="fill[^"]*" style="width: 40%;"/);
  // A current step that isn't Build is drawn at the fixed share; an idle line's track doesn't pulse.
  expect(html).toMatch(/data-step="design" data-state="current"><span class="bar[^"]*"><span class="fill[^"]*" style="width: 35%;"/);
  expect(html).not.toMatch(/class="track[^"]* live"[^>]*aria-label="Source done, PRD done, Design on now/);
  expect(html).toContain('aria-label="Source done, PRD done, Design on now, Plan not reached, Build not reached"');
  // Finished steps are filled, later steps empty (AC-TRACK-01).
  expect(html).toMatch(/data-step="source" data-state="done"><span class="bar[^"]*"><span class="fill[^"]*" style="width: 100%;"/);
  expect(html).toMatch(/data-step="plan" data-state="empty"><span class="bar[^"]*"><span class="fill[^"]*" style="width: 0%;"/);
  // Bringing in something new is a button by the heading, its panel shut until pressed (AC-NAV-06).
  expect(shown).not.toContain("Not listed? Bring your source material in");
  expect(html).toMatch(/<button[^>]*aria-expanded="false"[^>]*>Bring in something new<\/button>/);
});

it("shows a set-aside file Kiln can't use above the list (AC-ASIDE-03; technical design, Set Aside)", () => {
  expect(page(list({ setAsideProblem: "Kiln can't read the set-aside file." }))).toContain("Kiln can't read the set-aside file. Needs you 1");
});

it("across a folder of repositories, names each line's repository, filters by repository, and names those with nothing found (AC-HOME-09)", () => {
  const shown = page(list({
    scope: { kind: "folder", name: "acme", repositories: ["acme-admin", "acme-docs", "acme-infra", "acme-shop"], nothingFound: ["acme-docs", "acme-infra"] },
    needsYou: [], idle: [], workingNow: [item("Supplier contacts", { repository: "acme-admin", group: "workingNow", state: { kind: "working", words: "Running Write the PRD" } })],
  }));
  expect(shown).toContain("Folder acme/ 4 repositories directly inside it Every branch, on this machine and on origin Origin fetched 5 min ago Fetch What are we building?");
  expect(shown).toContain("This folder is not a repository, so Kiln looked in each repository inside it.");
  expect(shown).toContain("All repositories 6 acme-admin 1 acme-shop 5 Nothing found in acme-docs or acme-infra");
  expect(shown).toContain("Supplier contacts acme-admin · docs/prds/Supplier contacts/");
  // A group with no lines is not shown (AC-GROUP-01).
  expect(shown).not.toContain("Needs you");
  expect(shown).not.toContain("Idle");
});

it("with nothing found, leads with bringing source material in and what each kind becomes (AC-HOME-11)", () => {
  const shown = page(list(empty));
  expect(shown).toContain("Kiln found no source material and no PRDs in this repository yet. It starts from source material, so that comes first.");
  expect(shown).toContain("Start here Bring your source material in");
  expect(shown).toContain("A brief What you want and why, in your own words, with mockups or a prototype for anything that has a screen.");
  expect(shown).toContain("Raw material Meeting transcripts, long threads, a folder of documents. The session sorts out what was decided and records it.");
  expect(shown).toContain("Something bigger More than one PRD's worth. Cutting it into an initiative stays in your own session, and each planned PRD then appears here in its place.");
  expect(shown).toContain("Use the Enso Method. I have source material for something new to build in this repository. Help me bring it into source-material/ the way the method describes, commit it on develop, and stop there. Kiln will take it from the PRD on. Copy prompt");
  expect(shown).toContain("Already have a PRD somewhere else? kiln run <PRD folder> opens it at the stage it reached.");
  expect(shown).not.toContain("Needs you");
});

it("in a folder where every repository is empty, names each of them (AC-HOME-09)", () => {
  const shown = page(list({ scope: { kind: "folder", name: "acme", repositories: ["acme-docs", "acme-infra"], nothingFound: ["acme-docs", "acme-infra"] }, ...empty }));
  expect(shown).toContain("Nothing found in acme-docs or acme-infra Start here Bring your source material in");
  expect(shown).toContain("commit it on the shared branch, and stop there.");
  expect(shown).toContain("Open Claude Code or Codex in the repository this work belongs to.");
});

it("before Start, a PRD started by hand shows where it stands, the branch holding it selected under Start from, and the Next stage first (AC-BEGIN-04, AC-BEGIN-08)", () => {
  const base = runningSnapshot();
  const requirements: RequirementsView = {
    origin: { kind: "prd", path: "docs/changes/return-labels", title: "Return labels", files: ["docs/changes/return-labels/return-labels-prd.md"], commit: "b83d1f6".padEnd(40, "0"), committedAt: "2026-11-27T14:05:00Z" },
    standsAt: "PRD written, no technical design yet",
    start: { from: "existing", branches: [{ name: "prd/return-labels", available: true }, { name: "feature/returns-spike", available: true }], previewId: "p", holds: "prd/return-labels" },
    plan: { status: "none", agent: "Claude Code", canReadAgain: true },
    rows: [{ key: "kiln:next", title: "Next stage", state: "next" }, { key: "build", title: "Build", state: "planned" }],
    feedback: [],
  };
  const snapshot: Snapshot = { ...base, feature: { ...base.feature, state: "not_started" }, requirements, settings: { ...base.settings, featureBranch: "prd/return-labels" } };
  const shown = text(render(Requirements, { props: { snapshot, config: { token: "t", base: "/return-labels" }, connected: true } }).body);
  expect(shown).toContain("Not started Started by hand. Review where the PRD stands and what Kiln will run, then start.");
  expect(shown).toContain("Started by hand PRD written, no technical design yet. Kiln continues from there, with the early review once the PRD is refined.");
  expect(shown).toContain("PRD return-labels-prd.md Committed b83d1f60 on prd/return-labels, not merged yet");
  expect(shown).toContain("Start from");
  expect(shown).toContain("The branch that holds this PRD's documents and hasn't merged. Every stage and phase lands on it");
  expect(shown).toContain("The first session finds where the PRD stands and runs its next stage.");
  expect(shown).toContain("Continues from where the PRD stands, on prd/return-labels. Stops at the early review, and at the final review before the build.");
});

it("says Fetching origin while a fetch runs, with no Fetch link until it ends, and offers Fetch before the first fetch has finished (AC-FETCH-02)", () => {
  const fetching = markup(list({ fetch: { state: "fetching", lastFetchedAt: new Date(Date.now() - 5 * 60_000).toISOString(), unreachable: ["acme-lost"] } }));
  const top = (html: string) => text(/<p class="scope[^"]*" data-top-line[\s\S]*?<\/p>/.exec(html)![0]);
  expect(top(fetching)).toBe("Repository acme-shop Shared branch develop Every branch, on this machine and on origin Fetching origin");
  expect(fetching).toMatch(/data-fetch="fetching" role="status"/);
  expect(top(markup(list({ fetch: { state: "idle", unreachable: [] } })))).toBe("Repository acme-shop Shared branch develop Every branch, on this machine and on origin Fetch");
});

// Catches an empty Finished or Set aside group still drawn as a heading with a count of 0 (AC-GROUP-01).
it("shows no Finished or Set aside group when it holds no line", () => {
  const shown = page(list({ finished: [], setAside: [] }));
  expect(shown).toContain("Needs you 1");
  expect(shown).not.toMatch(/Finished \d|Set aside \d/);
});

// Catches a working line without its time or moving mark, and a waiting line that moves (AC-GROUP-03).
it("puts the time on this step under a working line's words, with the moving mark and a live step while a session works, and nothing moving while it waits", () => {
  const since = new Date(Date.now() - 7 * 60_000).toISOString();
  const working = item("Customer returns", { group: "workingNow", steps: building, moving: true, state: { kind: "working", words: "Implementing phase 3", since } });
  const waiting = item("Order export", { group: "workingNow", steps: building, state: { kind: "usage_limit", words: "Waiting for the 5-hour limit", since, resetsAt: new Date(Date.now() + 90 * 60_000).toISOString() } });
  const row = (html: string, title: string) => html.slice(html.indexOf(`data-item="acme-shop:${title}"`), html.indexOf("</li>", html.indexOf(`data-item="acme-shop:${title}"`)));
  const html = markup(list({ workingNow: [working, waiting] }));
  const live = row(html, "Customer returns");
  expect(text(live)).toContain("Implementing phase 3 7 min on this step");
  expect(live).toMatch(/<span class="spin[^"]*" aria-hidden="true"><\/span>/);
  expect(live).toMatch(/class="track[^"]*\blive\b/);
  const wait = row(html, "Order export");
  expect(text(wait)).toMatch(/Waiting for the 5-hour limit, resets \d{1,2}:\d{2} [AP]M 7 min on this step/);
  expect(wait).not.toContain('class="spin');
  expect(wait).not.toMatch(/class="track[^"]*\blive\b/);
});
