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
import { sampleSettingsRows } from "../../../src/test-support/sample-tabs.js";
import { buildTrack, type TrackInput } from "../../../src/home/track.js";
import { METHOD_STAGES, phases } from "../../../src/test-support/home-track.js";
import Home from "./Home.svelte";
import FinishedLine from "../components/FinishedLine.svelte";
import { renderPage } from "../test-support/render-page.js";

const text = (markup: string) => markup.replace(/<!--[\s\S]*?-->/g, "").replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/\s+/g, " ").replace(/ ([.,])/g, "$1").trim();
const toCome = { delivery: { status: "to_come" }, test: { status: "to_come" } } as const;
/** A line's track as the scan builds it, from the method's plan as Kiln reads it today. */
const track = (change: Partial<TrackInput> = {}) => buildTrack({ stages: METHOD_STAGES, source: { done: true }, requirements: { finished: false, done: 0 }, build: { kind: "placeholder" }, audits: toCome, merge: "Merge into develop", ...change });
const item = (title: string, change: Partial<HomeItem> = {}): HomeItem => ({ id: `acme-shop:${title}`, repository: "acme-shop", checkout: `/x/${change.repository ?? "acme-shop"}`, title, path: `docs/prds/${title}`, where: `docs/prds/${title}/`, group: "idle", track: track({ requirements: { finished: false, done: 2 } }), canSetAside: false, canPutBack: false, alsoChanges: [], ...change });
const building = (closed: number, of: number, status: "next" | "running_now" | "waiting_for_usage" = "running_now") => track({ requirements: { finished: true }, build: { kind: "phases", leaves: phases(of, closed) }, next: { at: { phase: String(closed + 1) }, status } });
/** A line with no track, as a Finished line and source material are given (Kiln Home Find Your Work AC-TRACK-01). */
const untracked = (line: HomeItem): HomeItem => { const shown = { ...line }; delete shown.track; return shown; };
const empty = { needsYou: [], workingNow: [], idle: [], ready: [], notReady: [], finished: [], setAside: [] };
const list = (change: Partial<HomeList> = {}): HomeList => ({
  scope: { kind: "repository", name: "acme-shop", sharedBranch: "develop", sessionCommand: "cd /work/acme-shop && claude", repositories: ["acme-shop"], nothingFound: [] },
  plan: { status: "read" },
  counts: { needsYou: 1, working: 1 },
  exit: { state: "open", token: "t1", stops: [], keepsRunning: [] },
  fetch: { state: "idle", lastFetchedAt: new Date(Date.now() - 5 * 60_000).toISOString(), unreachable: [] },
  needsYou: [item("Purchase approvals", { group: "needsYou", button: "open", state: { kind: "review", words: "Waiting for your review" }, track: track({ requirements: { finished: false, done: 6 }, next: { at: "frontier", status: "needs_you" } }), nextStep: { state: "known", lead: "Needs you", title: "The early stakeholder review has been ready since 12:47 PM." }, branch: { name: "prd/purchase-approvals", marks: ["not_merged"] } })],
  workingNow: [item("Customer returns", { group: "workingNow", button: "open", track: building(2, 5), moving: true, state: { kind: "working", words: "Implementing phase 3", since: "2026-12-03T14:00:00Z" }, nextStep: { state: "known", lead: "Running now", skill: "implement-from-requirements", title: "Phase 3", then: { title: "Phase 4", skill: "implement-from-requirements" } }, alsoChanges: ["acme-admin"], branch: { name: "feature/customer-returns", marks: ["not_merged"] } })],
  idle: [
    item("Wholesale invoices", { button: "open", track: building(2, 3, "next"), state: { kind: "unreadable", words: "Kiln can't read its state", address: "http://127.0.0.1:4321/wholesale-invoices" }, nextStep: { state: "known", lead: "Next session runs", skill: "implement-from-requirements", title: "Phase 3: Exports (3 of 3)", detail: "2 of 3 phases built" } }),
    item("Paused importer", { button: "open", canSetAside: true, state: { kind: "paused", words: "Paused in Write the PRD" }, track: track(), nextStep: { state: "checking", lead: "Checking next step…", title: "No PRD written yet" }, lastChanged: "2026-12-01T12:00:00Z" }),
    item("Return labels", { button: "open", canSetAside: true, state: { kind: "not_running", words: "Not running" }, branch: { name: "prd/return-labels", marks: ["not_merged", "origin_only"] }, startBranch: "prd/return-labels", track: track({ requirements: { finished: false, done: 1 } }), nextStep: { state: "unknown", lead: "Next step unknown", title: "PRD draft recorded", detail: "Kiln couldn't read the installed method's plan." }, lastChanged: "2026-11-18T12:00:00Z" }),
  ],
  ready: [
    untracked(item("Gift card balance lookup", { group: "ready", kind: "brief", button: "review_and_start", canSetAside: true, where: "source-material/gift-card-balance/", nextStep: { state: "known", lead: "Next session runs", skill: "prd-writing-standards", title: "Write the PRD" } })),
    untracked(item("Loyalty program: Redemption", { group: "ready", kind: "planned_prd", button: "review_and_start", canSetAside: true, nextStep: { state: "known", lead: "Next session runs", skill: "prd-writing-standards", title: "Write the PRD" }, buildWaitsFor: ["Points earning"] })),
  ],
  notReady: [untracked(item("Email digest", { group: "notReady", canSetAside: true, nextStep: { state: "known", lead: "Next step", title: "A brief not yet committed on develop. Commit it there and it moves up." }, branch: { name: "develop", marks: ["not_committed"] } }))],
  finished: [untracked(item("Saved addresses", { group: "finished", finished: { build: "phased", phases: 4, sharedBranch: "develop", landedAt: "2026-11-20T15:00:00Z" } }))],
  setAside: [untracked(item("Old idea", { group: "setAside", canPutBack: true }))],
  ...change,
});
const markup = (shown: HomeList) => render(Home, { props: { config: { token: "t", base: "/home" }, initial: shown } }).body;
const page = (shown: HomeList) => text(markup(shown));

it("groups lines by what the person does next, each with its title, state, facts, next step and track where it has one, with Finished and Set aside folded at the end (Kiln Home Next Step AC-LINE-01 to 04, AC-PATH-01, AC-PATH-04, AC-PATH-06 to 08; AC-GROUP-01 to 04, AC-DONE-01, AC-ASIDE-01; Kiln Home Find Your Work AC-FACTS-01, AC-TRACK-01, AC-TOP-01)", () => {
  const shown = page(list());
  expect(shown).toContain("1 needs you · 1 working");
  // No paragraph between the heading and the search field (AC-TOP-01).
  expect(shown).toContain("Repository acme-shop Shared branch develop Every branch, on this machine and on origin Origin fetched 5 min ago Fetch What are we building? Bring in something new Needs you 1");
  expect(markup(list())).toMatch(/<input type="search" aria-label="Search everything Kiln found" placeholder="Search by name, branch or folder"/);
  const order = ["Needs you 1", "Recently changed", "Working now 1", "Idle 3", "Ready to start 2", "Not ready yet 1", "Finished 1", "Set aside 1"].map(heading => shown.indexOf(heading));
  expect(order.every(at => at >= 0)).toBe(true);
  expect([...order].sort((a, b) => a - b)).toEqual(order);
  // Each line: its title with its state and buttons on the right, its facts (source material's kind first), its next step, then its
  // track where it has one. None of these lines has a summary, so none has More (AC-FACTS-01, AC-FACTS-02).
  const stages = "Source material PRD Technical design Review & plan Build Audits Merge";
  expect(shown).toContain(`Purchase approvals Waiting for your review Open Branch prd/purchase-approvals Not merged Documents docs/prds/Purchase approvals/ Needs you The early stakeholder review has been ready since 12:47 PM. ${stages}`);
  expect(shown).toContain("Customer returns Implementing phase 3");
  expect(shown).toContain("Open Branch feature/customer-returns Not merged Documents docs/prds/Customer returns/ Also changes acme-admin. Running now implement-from-requirements Phase 3 then implement-from-requirements Source material PRD Technical design Review & plan Build · 2 of 5 phases Audits Merge");
  expect(shown).toContain("Wholesale invoices Kiln can't read its state Open Documents docs/prds/Wholesale invoices/ Its Kiln is at http://127.0.0.1:4321/wholesale-invoices. Next session runs implement-from-requirements Phase 3: Exports (3 of 3) 2 of 3 phases built Source material PRD Technical design Review & plan Build · 2 of 3 phases Audits Merge");
  expect(shown).toMatch(new RegExp(`Paused importer Paused in Write the PRD Set aside Open Documents docs/prds/Paused importer/ Last changed [^]*? ago Checking next step… No PRD written yet ${stages}`));
  // Not running says nothing: the Idle heading says it (AC-LINE-04).
  expect(shown).toMatch(new RegExp(`Return labels Set aside Open Branch prd/return-labels Not merged On origin only Documents docs/prds/Return labels/ Last changed [^]*? ago Next step unknown PRD draft recorded Kiln couldn't read the installed method's plan. ${stages}`));
  // Source material: its kind first among its facts, its next step, and no track (AC-TRACK-01).
  expect(shown).toContain("Gift card balance lookup Set aside Review and start Brief Documents source-material/gift-card-balance/ Next session runs prd-writing-standards Write the PRD Loyalty program");
  expect(shown).toContain("Loyalty program: Redemption Set aside Review and start Planned PRD Documents docs/prds/Loyalty program: Redemption/ Its build waits for Points earning. Next session runs prd-writing-standards Write the PRD Not ready yet");
  expect(shown).toContain("Email digest Set aside Branch develop Not committed Documents docs/prds/Email digest/ Next step A brief not yet committed on develop. Commit it there and it moves up. ▸ Finished 1");
  expect(markup(list())).not.toMatch(/class="more/);
  expect(shown).not.toContain("Not running");
  // The next step replaces the sentence (Kiln Home Next Step AC-NEXT-01): a known session by its skill, Checking and Unknown with none.
  expect(shown).not.toContain("Next: phase 4.");
  const html = markup(list());
  expect(html).toMatch(/data-next="known" data-lead="Next session runs"[^>]*>[\s\S]*?<span class="skill mono[^"]*" data-skill[^>]*>prd-writing-standards<\/span>/);
  expect(html.match(/data-next="checking"(?:(?!<\/p>)[\s\S])*<\/p>/)![0]).not.toContain("data-skill");
  expect(html.match(/data-next="unknown"(?:(?!<\/p>)[\s\S])*<\/p>/)![0]).not.toContain("data-skill");
  // A Needs you line is a panel of its own (AC-LINE-03).
  expect(html).toMatch(/<li class="item[^"]*\bneeds-panel\b[^"]*"[^>]*data-item="acme-shop:Purchase approvals"/);
  expect(html).not.toMatch(/<li class="item[^"]*\bneeds-panel\b[^"]*"[^>]*data-item="acme-shop:Customer returns"/);
  // Folded shut: the heading and count, no lines.
  expect(shown).not.toContain("Saved addresses");
  expect(shown).not.toContain("Old idea");
  // Every piece is a button whose name says its step and status; the working line's step is green, its stage name bold (AC-PATH-07, AC-PATH-08).
  expect(html).toContain('data-step="phase:3" data-status="running_now" aria-label="Build · 2 of 5 phases: Phase 3: P3 (3 of 5), implement-from-requirements. Running now."><span class="shape running_now svelte-');
  expect(html).toMatch(/data-status="running_now"[^>]*><span class="shape running_now[^"]*\bgreen\b/);
  expect(html).toMatch(/<span class="name[^"]*\bnow\b[^"]*"[^>]*>Build · 2 of 5 phases<\/span>/);
  expect(html).toContain('data-step="phase:4" data-status="to_come" aria-label="Build · 2 of 5 phases: Phase 4: P4 (4 of 5), implement-from-requirements. To come."');
  expect(html).toContain('data-step="merge" data-status="to_come" aria-label="Merge: Merge into develop. To come."');
  // The idle line's next phase is highlighted red, not green.
  expect(html).toMatch(/data-step="phase:3" data-status="next"[^>]*><span class="shape next svelte-[^"]*"><\/span>/);
  // The stage widths are fixed, so every line's track aligns (AC-PATH-06).
  expect([...html.matchAll(/data-stage="(\w+)" style="flex: ([\d.]+) 1 0;"/g)].slice(0, 5).map(match => [match[1], match[2]])).toEqual([["prd", "4"], ["design", "5"], ["review_plan", "2.4"], ["build", "8"], ["audits", "3"]]);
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
  // No paragraph under the heading, and the repositories nothing was found in are one short line, named on request (AC-TOP-01, AC-TOP-02).
  expect(shown).not.toContain("This folder is not a repository");
  expect(shown).toContain("All repositories 6 acme-admin 1 acme-shop 5 Nothing in 2 others Show");
  expect(shown).not.toContain("acme-docs");
  // Repositories are searched only in a folder of more than one with none chosen (AC-SEARCH-01).
  expect(markup(list({ scope: { kind: "folder", name: "acme", repositories: ["acme-admin", "acme-shop"], nothingFound: [] } }))).toContain('placeholder="Search by name, repository, branch or folder"');
  expect(shown).toContain("Supplier contacts acme-admin Running Write the PRD");
  // A group with no lines is not shown (AC-GROUP-01).
  expect(shown).not.toContain("Needs you");
  expect(shown).not.toContain("Idle");
});

it("with nothing found, leads with bringing source material in and what each kind becomes (AC-HOME-11)", () => {
  const shown = page(list(empty));
  expect(shown).toContain("Kiln found no source material and no PRDs in this repository yet. It starts from source material, so that comes first.");
  // The page that found nothing keeps its sentence and has no search field (Kiln Home Find Your Work AC-TOP-01, AC-SEARCH-01).
  expect(markup(list(empty))).not.toContain('type="search"');
  expect(shown).toContain("Start here Bring your source material in");
  expect(shown).toContain("A brief What you want and why, in your own words, with mockups or a prototype for anything that has a screen.");
  expect(shown).toContain("Raw material Meeting transcripts, long threads, a folder of documents. The session sorts out what was decided and records it.");
  expect(shown).toContain("Something bigger More than one PRD's worth. Cutting it into an initiative stays in your own session, and each planned PRD then appears here in its place.");
  expect(shown).toContain("Open Claude Code or Codex in this repository. From a terminal, this does it. cd /work/acme-shop && claude Copy command For Codex, type codex in place of claude.");
  expect(shown).toContain("Paste this, and finish its last line with what you have and where it is. Use the Enso Method's requirements-intake skill. I have something new to build in this repository. Help me bring what I have into source-material/, commit it on develop, and stop there. Kiln will take it from the PRD on. What I have and where it is: Copy prompt");
  expect(shown).toContain("Already have a PRD somewhere else? kiln run <PRD folder> opens it at the stage it reached.");
  // The lead panel's sentence says only feedback folders are left out (Kiln Home Unrecognized Source Folders AC-BRING-01).
  expect(shown).toContain("Kiln starts from a brief, an intake record or a planned PRD. Feedback folders in source-material/ are not listed.");
  expect(shown).not.toContain("Other folders");
  expect(shown).not.toContain("Needs you");
});

it("without a command to offer, step one only says where to open the session (AC-HOME-06)", () => {
  const shown = page(list({ scope: { kind: "repository", name: "acme-shop", sharedBranch: "develop", repositories: ["acme-shop"], nothingFound: [] }, ...empty }));
  expect(shown).toContain("Open Claude Code or Codex in this repository. Paste this, and finish its last line with what you have and where it is.");
  expect(shown).not.toContain("Copy command");
});

it("in a folder where every repository is empty, names each of them (AC-HOME-09)", () => {
  const shown = page(list({ scope: { kind: "folder", name: "acme", repositories: ["acme-docs", "acme-infra"], nothingFound: ["acme-docs", "acme-infra"] }, ...empty }));
  expect(shown).toContain("Nothing found in acme-docs or acme-infra Start here Bring your source material in");
  expect(shown).toContain("commit it on the shared branch, and stop there.");
  expect(shown).toContain("Open Claude Code or Codex in the repository this work belongs to.");
  expect(shown).not.toContain("Copy command");
});

// Catches an Idle line that says it isn't running, and one whose run is open with Start not pressed, or held until the home screen
// exits, left without saying so beside its buttons (Kiln Home Next Step AC-LINE-04).
it("gives an Idle line a state only when its run is not started, held, paused or unreadable (Kiln Home Next Step AC-LINE-04)", () => {
  const shown = page(list({ idle: [
    item("Quiet one", { button: "open", state: { kind: "not_running", words: "Not running" } }),
    item("Opened one", { button: "open", state: { kind: "not_started", words: "Open, not started" } }),
    item("Held one", { button: "open", state: { kind: "held", words: "Step finished · ends when the home screen exits" } }),
  ] }));
  expect(shown).toContain("Quiet one Open Documents");
  expect(shown).not.toContain("Not running");
  expect(shown).toContain("Opened one Open, not started Open Documents");
  expect(shown).toContain("Held one Step finished · ends when the home screen exits Open Documents");
});

// Catches a folder's page that waits for its slowest repository, or calls a repository still being read empty (Kiln Home Next Step AC-NEXT-08).
it("shows the lines of the repositories read so far with their controls, and one progress line saying how far the reading has got, never as empty (Kiln Home Next Step AC-NEXT-08; Kiln Home Find Your Work AC-READING-01, AC-READING-03)", () => {
  const folder = { kind: "folder" as const, name: "acme", repositories: ["acme-admin", "acme-shop"], nothingFound: [] };
  const shown = page(list({ scope: { ...folder, scanning: ["acme-shop"] }, ...empty, idle: [item("Supplier contacts", { repository: "acme-admin", button: "open" })] }));
  expect(shown).toContain("Reading repositories 1 of 2 now acme-shop");
  expect(shown).not.toContain("Reading acme-shop…");
  expect(shown).toContain("Supplier contacts acme-admin");
  expect(markup(list({ scope: { ...folder, scanning: ["acme-shop"] }, ...empty, idle: [item("Supplier contacts", { repository: "acme-admin", button: "open" })] }))).toMatch(/data-open[^>]*>\s*Open/);
  // Before any repository's scan lands there is nothing to list, and still nothing is said to be missing.
  const first = page(list({ scope: { ...folder, scanning: ["acme-admin", "acme-shop"] }, ...empty }));
  expect(first).toContain("Reading repositories 0 of 2 now acme-admin");
  // The search field shows while Kiln is still reading, even with nothing listed yet (AC-SEARCH-01).
  expect(markup(list({ scope: { ...folder, scanning: ["acme-admin", "acme-shop"] }, ...empty }))).toContain('type="search"');
  expect(first).not.toContain("Kiln found no source material");
  expect(first).not.toContain("Nothing found");
});

it("before Start, a PRD started by hand shows where it stands, the branch holding it selected in the Settings tab's Branch section, and the Next stage first (AC-BEGIN-04, AC-BEGIN-08)", () => {
  const base = runningSnapshot();
  const requirements: RequirementsView = {
    origin: { kind: "prd", path: "docs/changes/return-labels", title: "Return labels", files: ["docs/changes/return-labels/return-labels-prd.md"], commit: "b83d1f6".padEnd(40, "0"), committedAt: "2026-11-27T14:05:00Z" },
    standsAt: "PRD written, no technical design yet",
    start: { from: "existing", bringUpToDate: true, repositories: [], closedCount: 0, branches: [{ name: "prd/return-labels", available: true }, { name: "feature/returns-spike", available: true }], previewId: "p", holds: "prd/return-labels" },
    plan: { status: "none", agent: "Claude Code", canReadAgain: true },
    rows: [{ key: "kiln:next", title: "Next stage", state: "next" }, { key: "build", title: "Build", state: "planned" }],
    feedback: [],
  };
  const snapshot: Snapshot = { ...base, feature: { ...base.feature, state: "not_started" }, requirements, settings: { ...base.settings, featureBranch: "prd/return-labels", fixed: { ...base.settings.fixed, featureBranch: false } }, settingsRows: sampleSettingsRows({ requirements: { refined: false, early: "ahead", final: "ahead" } }) };
  const shown = text(renderPage({ snapshot, config: { token: "t", base: "/return-labels" }, connected: true }).body);
  expect(shown).toContain("Not started Starting from Requirements already begun");
  expect(shown).toContain("Started by hand PRD written, no technical design yet. Kiln continues from there, with the early review once the PRD is refined.");
  expect(shown).toContain("PRD return-labels-prd.md Committed b83d1f60 on prd/return-labels, not merged yet");
  expect(shown).toContain("Branch Work on A new branch A branch that exists Feature branch prd/return-labels");
  expect(shown).toContain("The branch that holds this PRD’s documents and hasn’t merged. Every stage and phase lands on it");
  expect(shown).toContain("The first session finds where the PRD stands and runs its next stage. When it reports, the rows before that stage are marked Done before Kiln, and Kiln says which stage it continues from.");
  expect(shown).toContain("Ready to start? Look over the models and settings first. PRD written, no technical design yet. Kiln continues from there.");
  expect(shown).toContain("Waits for you at both stakeholder reviews and the final pull request");
  expect(shown).toContain("Continue the requirements");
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

// Catches a working line without its time or moving mark, a waiting line that moves, a track step that moves with the work, and a
// following step with no skill left unsaid (AC-GROUP-03; Kiln Home Next Step AC-NEXT-04).
it("puts the time on this step under a working line's words, with the moving mark and a green step while a session works, and nothing moving while it waits (Kiln Home Next Step AC-NEXT-04)", () => {
  const since = new Date(Date.now() - 7 * 60_000).toISOString();
  const working = item("Customer returns", { group: "workingNow", track: building(2, 5), moving: true, state: { kind: "working", words: "Implementing phase 3", since },
    nextStep: { state: "known", lead: "Running now", skill: "autonomous-design-refinement", title: "Pass 2 of the technical design refinement", then: { title: "Plan the phases" } } });
  const waiting = item("Order export", { group: "workingNow", track: building(2, 5, "waiting_for_usage"), state: { kind: "usage_limit", words: "Waiting for the 5-hour limit", since, resetsAt: new Date(Date.now() + 90 * 60_000).toISOString() } });
  const row = (html: string, title: string) => html.slice(html.indexOf(`data-item="acme-shop:${title}"`), html.indexOf("</li>", html.indexOf(`data-item="acme-shop:${title}"`)));
  const html = markup(list({ workingNow: [working, waiting] }));
  const live = row(html, "Customer returns");
  expect(text(live)).toContain("Implementing phase 3 7 min on this step");
  expect(live).toMatch(/<span class="spin[^"]*" aria-hidden="true"><\/span>/);
  expect(live).toMatch(/data-status="running_now"[^>]*><span class="shape running_now[^"]*\bgreen\b/);
  // The track's step is only outlined: the moving mark is the spinner by the words, never on the track (AC-NEXT-04).
  expect(live.match(/data-status="running_now"[^>]*><span class="([^"]*)"/)![1]!.split(" ").filter(name => !name.startsWith("svelte-"))).toEqual(["shape", "running_now", "green"]);
  expect(live.slice(live.indexOf("data-track"))).not.toMatch(/spin|moving|pulse|animat/);
  // A following step with no skill is said in its words after "then".
  expect(text(live)).toContain("Running now autonomous-design-refinement Pass 2 of the technical design refinement then Plan the phases");
  const wait = row(html, "Order export");
  expect(text(wait)).toMatch(/Waiting for the 5-hour limit, resets \d{1,2}:\d{2} [AP]M 7 min on this step/);
  expect(wait).not.toContain('class="spin');
  expect(wait).toMatch(/data-status="waiting_for_usage"[^>]*><span class="shape waiting_for_usage[^"]*\bgreen\b/);
});

// Catches the button on a line whose place Kiln didn't work out, or after the line's other buttons (Kiln Home Why Is This Here AC-WHY-01).
it("puts Why is this here? first among the buttons of each line under Idle, Ready to start and Not ready yet, and on no other line (Kiln Home Why Is This Here AC-WHY-01, AC-WHY-02)", () => {
  const why = { because: "Because.", facts: ["A fact."], move: "Kiln shows it elsewhere once it moves.", sharedBranch: "develop" };
  const base = list();
  const withWhy = (items: HomeItem[]) => items.map(one => ({ ...one, why }));
  // Every line is given a reason, so only the group decides where the button shows.
  const shown = list({ needsYou: withWhy(base.needsYou), workingNow: withWhy(base.workingNow), idle: withWhy(base.idle), ready: withWhy(base.ready), notReady: withWhy(base.notReady), setAside: withWhy(base.setAside) });
  const html = markup(shown);
  const actionsOf = (id: string) => html.match(new RegExp(`data-item="${id}"[\\s\\S]*?<div class="actions[^"]*">([\\s\\S]*?)</div>`))![1]!;
  for (const one of [...shown.idle, ...shown.ready, ...shown.notReady]) {
    const actions = actionsOf(one.id);
    expect(actions.indexOf("data-why-button"), one.title).toBeGreaterThanOrEqual(0);
    expect(actions.indexOf("<button"), one.title).toBe(actions.lastIndexOf("<button", actions.indexOf("data-why-button")));
    expect(text(actions)).toMatch(/^(?:.* )?Why is this here\?/);
    // Closed until pressed, and says so to assistive technology.
    expect(actions).toMatch(/aria-expanded="false"[^>]*data-why-button/);
  }
  for (const one of [...shown.needsYou, ...shown.workingNow]) expect(actionsOf(one.id), one.title).not.toContain("data-why-button");
  // Set aside is folded; opened, its lines carry Put back and no Why is this here?.
  expect(html.match(/data-why-button/g)).toHaveLength(shown.idle.length + shown.ready.length + shown.notReady.length);
  // No panel is open on first sight.
  expect(html).not.toContain("data-why-panel");
});

it("says the home page's plan read ran on a fallback, which one and why (AC-MODEL-06)", () => {
  const shown = text(markup(list({ plan: { status: "read", agent: "Cursor CLI", fallback: { used: true, slot: 1, threshold: 95, limit: { agent: "Claude Code", label: "Weekly", percent: 97 }, first: { agentId: "claude_code", agent: "Claude Code", model: "fable", modelName: "Fable", effort: "high" } } } as HomeList["plan"] })));
  expect(shown).toContain("This plan read started on the fallback (Fallback 1). Claude Code's weekly limit was at 97% when the plan read began, at or above your 95% threshold. The first choice was Claude Code · Fable · high. The plan read finishes on Cursor CLI.");
});

// Catches the page's own plan-reading line kept beside the progress line (Kiln Home Find Your Work AC-READING-03).
it("says the plan is being read only on the progress line (Kiln Home Find Your Work AC-READING-03)", () => {
  const shown = page(list({ plan: { status: "reading" } }));
  expect(shown).toContain("Reading the requirements plan");
  expect(shown).not.toContain("Reading the requirements plan from");
});

it("says what a plan read ran on, what it waits for or why it failed, keeps the stages it has, and offers Read again (AC-MODEL-06, AC-CHOICE-01, AC-ROUTE-04)", () => {
  const plan = (value: object) => text(markup(list({ plan: value as HomeList["plan"] })));
  const ranOn = { agentId: "codex", agent: "Codex", model: "gpt-6.1-sol", modelName: "GPT-6.1-Sol", effort: "high" };
  const waits = plan({ status: "none", waitsForBilling: true });
  expect(waits).toContain("Kiln reads the requirements plan once billing is approved for a PRD. Read again");
  expect(plan({ status: "none", waitsForBilling: true, kept: true, failure: "Codex refused the request." })).toContain("Kiln reads what shows each requirements stage is done once billing is approved for a PRD: Codex refused the request. Read again");
  const kept = plan({ status: "failed", kept: true, failure: "Codex refused the request.", ranOn });
  expect(kept).toContain("Kiln has the requirements plan's stages, but couldn't read what shows each one is done: Codex refused the request. Each PRD's stages still run. Read again");
  expect(kept).toContain("The read ran on Codex · GPT-6.1-Sol · high.");
  // A read on the first choice that didn't fail has nothing to explain, so the home says nothing of it.
  const plain = markup(list({ plan: { status: "read", agent: "Claude Code", ranOn: { agentId: "claude_code", agent: "Claude Code", model: "fable", modelName: "Fable 5.2", effort: "high" } } as HomeList["plan"] }));
  expect(plain).not.toContain("data-plan-fallback");
  expect(text(plain)).not.toContain("Read on");
  const standIn = plan({ status: "read", agent: "Codex", ranOn, claudeCodeMissing: true, substituteSlot: 2, savedPrimary: { agentId: "claude_code", family: "fable", effort: "high" } });
  expect(standIn).toContain("Read on Codex · GPT-6.1-Sol · high.");
  expect(standIn).toContain("Claude Code wasn't installed at launch.");
  expect(standIn).toContain("Fallback 2");
});

// Catches a Recently changed row with the line's other buttons, a row's next step announced twice, a row drawn from a group it
// shouldn't be, or a list that isn't directly under Needs you (Kiln Home Find Your Work AC-RECENT-01 to 03).
it("lists the lines changed most recently under Needs you, each row with its next step, when it changed, its group, its branch and the line's own button (Kiln Home Find Your Work AC-RECENT-01 to 03, AC-READING-04)", () => {
  const hours = (n: number) => new Date(Date.now() - n * 3_600_000).toISOString();
  const shown = list({
    idle: [item("Store pickup", { button: "open", canSetAside: true, lastChanged: hours(1), why: { because: "Because.", facts: ["A fact."], move: "Kiln shows it elsewhere once it moves.", sharedBranch: "develop" }, branch: { name: "prd/store-pickup", marks: ["not_merged"] }, nextStep: { state: "known", lead: "Next session runs", skill: "autonomous-prd-refinement", title: "Refine the PRD" } })],
    ready: [untracked(item("Backorder emails", { group: "ready", kind: "brief", button: "review_and_start", canSetAside: true, lastChanged: hours(3), branch: { name: "develop", marks: [] }, nextStep: { state: "checking", lead: "Checking next step…", title: "Source material ready" } }))],
    notReady: [untracked(item("Email digest", { group: "notReady", lastChanged: hours(4), branch: { name: "develop", marks: ["not_committed"] }, nextStep: { state: "known", lead: "Next step", title: "Commit it." } })), untracked(item("damaged-goods-photos", { group: "notReady", canSetAside: true, lastChanged: hours(2), branch: { name: "develop", marks: [] }, summary: "In source-material/, 3 files, none named as a brief.",
      unstartable: { brief: "damaged-goods-photos-brief.md", files: ["a.md"], fix: { prompt: "Finish it." } }, nextStep: { state: "known", lead: "Needs you", title: "One file here is probably the brief." } }))],
    // Email digest, the fourth newest, is not among the three rows.
  });
  const html = markup(shown);
  const words = text(html);
  const rows = text(html.match(/<section class="group recent[\s\S]*?<\/section>/)![0]);
  expect(words.indexOf("Needs you 1")).toBeLessThan(words.indexOf("Recently changed"));
  expect(words.indexOf("Recently changed")).toBeLessThan(words.indexOf("Working now 1"));
  expect(rows).toBe("Recently changed "
    + "Store pickup Next session runs autonomous-prd-refinement Refine the PRD Changed 1h ago Idle Branch prd/store-pickup Open "
    + "damaged-goods-photos Needs you One file here is probably the brief. Changed 2h ago Not ready yet Branch develop See what to fix "
    + "Backorder emails Checking next step… Source material ready Changed 3h ago Ready to start Branch develop Review and start");
  // Rows carry no Set aside, Why is this here? or More; the row's next step is in no live region, the line's in exactly one.
  const section = html.match(/<section class="group recent[\s\S]*?<\/section>/)![0];
  expect(section).not.toContain("aria-live");
  expect(section).not.toContain("data-why-button");
  expect(section).not.toMatch(/class="more/);
  const own = html.match(/<li class="item[^"]*" data-item="acme-shop:Store pickup"[\s\S]*?<\/li>/)![0];
  // The line has a reason, as the scan gives it, so its own Why is this here? shows; the row still has none (AC-RECENT-03).
  expect(own).toContain("data-why-button");
  expect(own.match(/aria-live="polite"/g)).toHaveLength(1);
  // A line being checked shows a moving mark beside Checking next step…, on its row and on the line (AC-READING-04).
  expect(html.match(/data-checking-mark/g)).toHaveLength(2);
  // Each row is a list item, not a link: pressing it moves nothing.
  expect(section).not.toContain("<a ");
  // A line with no main button has none on its row.
  const lone = markup(list({ idle: [], ready: [], notReady: [untracked(item("Email digest", { group: "notReady", lastChanged: hours(1), branch: { name: "develop", marks: [] }, nextStep: { state: "known", lead: "Next step", title: "Commit it." } }))] }));
  const row = lone.match(/<li class="recent-row[\s\S]*?<\/li>/)![0];
  expect(text(row)).toBe("Email digest Next step Commit it. Changed 1h ago Not ready yet Branch develop");
  expect(row).not.toContain("<button");
  // With nothing under Needs you, Recently changed is the first group, above Working now and every other group (AC-RECENT-01).
  const first = markup(list({ needsYou: [], counts: { needsYou: 0, working: 1 }, idle: [item("Store pickup", { button: "open", lastChanged: hours(1), nextStep: { state: "known", lead: "Next session runs", title: "Refine the PRD" } })], ready: [], notReady: [] }));
  const headings = [...first.matchAll(/<h2 class="eyebrow[^"]*">([\s\S]*?)<\/h2>/g)].map(match => text(match[1]!));
  expect(headings.slice(0, 3)).toEqual(["Recently changed", "Working now 1", "Idle 1"]);
});

// Catches a Finished line still showing its summary or how it was built, or losing its link (Kiln Home Find Your Work AC-FINISHED-01).
it("draws a Finished line as one row: title, repository in a folder, where and when it landed, and its link, with no summary or count of phases (Kiln Home Find Your Work AC-FINISHED-01)", () => {
  const landing = { subject: "cancellation" as const, kind: "commit" as const, commit: "7e3b90a4aa", url: "https://github.com/acme/shop/commit/7e3b90a4aa" };
  const finished = { build: "phased" as const, phases: 0, cancelled: 2, sharedBranch: "develop", landedAt: "2026-11-12T15:00:00Z", landing };
  const row = render(FinishedLine, { props: { item: { ...item("Product bundles", { group: "finished", summary: "Bundles of products for the shop." }), finished }, repository: "acme-shop" } }).body;
  expect(text(row)).toBe("Product bundles acme-shop Cancellation on develop Nov 12, 2026 No pull request recorded · commit 7e3b90a4");
  expect(row).toContain('href="https://github.com/acme/shop/commit/7e3b90a4aa"');
  expect(text(row)).not.toMatch(/phases|cancelled|Bundles of products|More/);
  expect(text(render(FinishedLine, { props: { item: { ...item("Saved addresses", { group: "finished" }), finished: { build: "whole", phases: 0, sharedBranch: "develop" } } } }).body)).toBe("Saved addresses On develop");
});

// Catches the facts hidden behind More, a recent change drawn like an old one, or a folder Kiln can't start from losing its
// summary (Kiln Home Find Your Work AC-FACTS-01, AC-FACTS-03).
it("shows each line's facts, a change in the last day brighter, and a folder Kiln can't start from with its summary first among its facts (Kiln Home Find Your Work AC-FACTS-01, AC-FACTS-03)", () => {
  const html = markup(list({
    idle: [item("Fresh", { lastChanged: new Date(Date.now() - 23 * 3_600_000).toISOString() }), item("Stale", { lastChanged: new Date(Date.now() - 25 * 3_600_000).toISOString() })],
    notReady: [untracked(item("photos", { group: "notReady", where: "source-material/photos/", summary: "In source-material/, 3 files, none named as a brief.", unstartable: { brief: "photos-brief.md", files: ["a.md"], fix: { prompt: "Finish it." } }, nextStep: { state: "known", lead: "Needs you", title: "Name the brief." } }))],
  }));
  const lineOf = (title: string) => html.match(new RegExp(`<li class="item[^"]*" data-item="acme-shop:${title}"[\\s\\S]*?</li>`))![0];
  expect(lineOf("Fresh")).toMatch(/data-fact="last-changed">Last changed <span class="value[^"]*\brecent\b/);
  expect(lineOf("Stale")).not.toMatch(/\brecent\b/);
  expect(text(lineOf("Stale"))).toContain("Last changed 1 day ago");
  expect(text(html.match(/<li class="recent-row[^"]*" data-recent-row="acme-shop:Stale"[\s\S]*?<\/li>/)![0])).toContain("Changed 1 day ago");
  expect(lineOf("photos")).toMatch(/data-summary.*data-kind.*source-material\//s);
  expect(text(lineOf("photos"))).toContain("Documents source-material/photos/ Needs you Name the brief.");
});

// Catches the home screen keeping spinners, running time, live counts or green running tracks after losing its Kiln (AC-LIVE-01).
it("stops spinning, freezes times and softens working wording when the home screen loses connection", () => {
  const disconnectedList = list({
    fetch: { state: "fetching", unreachable: [] },
    plan: { status: "reading" },
  });
  const html = render(Home, { props: { config: { token: "t", base: "/home" }, initial: disconnectedList, connected: false, now: Date.parse("2026-12-03T15:00:00Z"), lastSeenAt: Date.parse("2026-12-03T14:30:00Z") } }).body;
  const words = text(html);
  expect(html).not.toMatch(/class="[^"]*\bspin\b/);
  expect(html).not.toContain("data-reading-mark");
  expect(html).not.toContain('data-testid="counts"');
  expect(words).toContain("Last known: Implementing phase 3");
  expect(words).not.toContain("on this step");
  expect(words).toContain("Last known: Running now");
  expect(words).toContain("Last known: Checking next step");
  expect(words).toContain("Last known: Fetching origin");
  // Track step is not drawn as live green while disconnected.
  expect(html).not.toMatch(/class="shape running_now[^"]*\bgreen\b/);
  expect(html).toContain("Last known: Running now.");
});
