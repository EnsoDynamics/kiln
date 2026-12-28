// The start card worked out from the snapshot (Kiln Follow Your Run UI AC-START-04, AC-START-06,
// AC-START-07, AC-REVIEW-02): what each start says it will use, everything that holds it with what
// settles each, and what the button says while a review's feedback is worked in. That the engine
// refuses a start for the same reasons is proved in the integration suites.

import { describe, expect, it } from "vitest";
import { documentsFoundRepositoriesSnapshot, documentsFoundSnapshot, findRepositoriesSnapshot, runningSnapshot } from "../test-support/sample-snapshots.js";
import { sampleModelsTab, sampleSettingsRows } from "../test-support/sample-tabs.js";
import { phasesAtOnceEstimate } from "./parallel-estimate.js";
import type { RequirementsView, Snapshot } from "./snapshot.js";
import { repositoriesStand, startButtonOf, startCard } from "./start-card.js";

type Holds = { text: string; settle?: object; waiting?: true }[];
/** Each hold's words and what settles it. */
const holds = (snapshot: Snapshot): Holds => startCard(snapshot)!.holds.map(({ text, settle, waiting }) => ({ text, ...(settle ? { settle } : {}), ...(waiting ? { waiting } : {}) }));
const settings = { tab: "settings", checkAgain: true };

function requirements(change: Partial<RequirementsView> = {}, rest: Partial<Snapshot> = {}): Snapshot {
  const base = documentsFoundSnapshot();
  const { documents: _documents, ...before } = base;
  void _documents;
  const view: RequirementsView = {
    origin: { kind: "brief", path: "source-material/count-boxes", title: "Count boxes", files: ["source-material/count-boxes/count-boxes-brief.md"], commit: "a".repeat(40), committedAt: "2026-11-27T13:00:00Z" },
    plan: { status: "none", agent: "Claude Code", canReadAgain: true }, rows: [], feedback: [], ...change,
  };
  const at = view.atReview;
  return { ...before, feature: { ...before.feature, state: at && view.review ? `${at}_review` : at ? "implementing" : "not_started" }, requirements: view,
    settingsRows: sampleSettingsRows({ requirements: { refined: !!at, early: at === "final" ? "passed" : "ahead", final: "ahead" }, runStarted: !!at }), modelsTab: sampleModelsTab(), ...rest };
}
const review = (kind: "early" | "final"): Partial<RequirementsView> => ({ atReview: kind, review: { kind, file: "r.html", readySince: "2026-11-27T15:00:00Z", openAssumptions: 0, freshSessionCommand: "claude" } });

describe("the heading and the button for what it starts from (AC-START-04)", () => {
  it.each([
    ["source material", requirements(), "Ready to start?", "Start the requirements"],
    ["requirements already begun", requirements({ origin: { ...requirements().requirements!.origin, kind: "prd" }, standsAt: "PRD written" }), "Ready to start?", "Continue the requirements"],
    ["source material whose PRD an earlier run wrote", requirements({ standsAt: "PRD refined" }), "Ready to start?", "Continue the requirements"],
    ["the early review", requirements(review("early")), "Happy with it?", "Continue to the technical design"],
    ["the final review", requirements(review("final")), "Happy with it?", "Start the build"],
    ["finished documents", documentsFoundSnapshot(), "Ready to build?", "Start the build"],
  ])("%s", (_from, snapshot, heading, button) => {
    expect(startCard(snapshot)).toMatchObject({ heading, button, holds: [] });
  });
  it("is gone once the run is past every start", () => expect(startCard(runningSnapshot())).toBeUndefined());
});

describe("what the run will use (AC-START-04)", () => {
  const models = (tab: Snapshot["modelsTab"]) => startCard(documentsFoundSnapshot({ modelsTab: tab }))!.models;
  it("says the models are the person's defaults, how many changes this PRD has, or the one model", () => {
    expect(models(sampleModelsTab())).toBe("Your defaults for each kind of work");
    expect(models(sampleModelsTab({ change: { changes: 1 } }))).toBe("Your defaults, with 1 change for this PRD");
    expect(models(sampleModelsTab({ change: { changes: 3 } }))).toBe("Your defaults, with 3 changes for this PRD");
    const one = sampleModelsTab();
    one.table = { ...one.table!, mode: "one_model" };
    expect(models(one)).toBe("Claude Code Opus high, for everything");
  });
  it("says whose models can't be read", () => {
    const unreadable = (source: "prd" | "defaults", table: boolean) => { const tab = sampleModelsTab(); if (!table) delete tab.table; return models({ ...tab, unreadable: { source, path: "models.json", reason: "It isn’t JSON.", canReplace: true } }); };
    expect(unreadable("prd", false)).toBe("This PRD’s own models, which Kiln can’t read");
    expect(unreadable("defaults", false)).toBe("Your defaults, which Kiln can’t read");
    expect(unreadable("defaults", true)).toBe("This PRD’s own choice for each kind of work");
  });
  const lines = (rows: Snapshot["settingsRows"]) => startCard(documentsFoundSnapshot({ settingsRows: rows }))!.settings;
  it("says phases at once with the time saved, the audits, the steps off, where Kiln waits, and that it may merge", () => {
    expect(lines(sampleSettingsRows())).toEqual(["One phase at a time", "Max 4 delivery and 4 test audit loops", "Waits for you at the final pull request"]);
    const covered = { mergeBranches: [{ label: "acme-shop", target: { repository: "github.com/acme/acme-shop", baseBranch: "develop" }, covered: true, setUp: false }] };
    const changed = lines(sampleSettingsRows({}, { phasesRun: { choice: "in_parallel", atMost: 2 }, stepsOff: ["test_hardening", "refactor_pass"], auditLoops: { deliveryLimit: 1, testLimit: 0 }, autoMerge: true, earlyMerges: true }, covered));
    expect(changed[0]).toBe("Up to 2 phases at once, a fifth less time");
    expect(changed.slice(1)).toEqual(["Max 1 delivery audit loop, no test audit", "No test hardening or refactor pass", "Merges by itself, without waiting for you", "May merge into develop during the build"]);
    expect(lines(sampleSettingsRows({}, { auditLoops: { deliveryLimit: 0, testLimit: 0 } }))[1]).toBe("No audits");
  });
  it("gives each number of phases at once its own time saved", () => {
    const threeTogether = Array.from({ length: 3 }, (_, at) => ({ id: String(at + 1), title: "", file: "", closed: false, repositories: [], waits: [] }));
    const said = (atMost: 2 | 3) => startCard(documentsFoundSnapshot({ settingsRows: sampleSettingsRows({}, { phasesRun: { choice: "in_parallel", atMost } }), estimates: phasesAtOnceEstimate(threeTogether, new Set()) }))!.settings[0];
    expect([said(2), said(3)]).toEqual(["Up to 2 phases at once, a third less time", "Up to 3 phases at once, half the time"]);
  });
  it("gives no time saved before the phases are planned", () => {
    const rows = sampleSettingsRows({ requirements: { refined: false, early: "ahead", final: "ahead" } }, { phasesRun: { choice: "in_parallel", atMost: 2 } });
    expect(startCard(requirements({}, { settingsRows: rows, estimates: { ...documentsFoundSnapshot().estimates, basis: "at_best" } }))!.settings[0]).toBe("Up to 2 phases at once");
  });
  it("names the reviews still ahead", () => {
    const waits = (snapshot: Snapshot) => startCard(snapshot)!.settings.find(line => line.startsWith("Waits"));
    expect(waits(requirements())).toBe("Waits for you at both stakeholder reviews and the final pull request");
    expect(waits(requirements({}, { settingsRows: sampleSettingsRows({ requirements: { refined: false, early: "ahead", final: "ahead" } }, { waitAtEarlyReview: false }) }))).toBe("Waits for you at the final stakeholder review and the final pull request");
    expect(waits(requirements({ standsAt: "Design written", designWritten: true }))).toBe("Waits for you at the final stakeholder review and the final pull request");
    expect(waits(requirements(review("early")))).toBe("Waits for you at the final stakeholder review and the final pull request");
    expect(waits(requirements(review("final")))).toBe("Waits for you at the final pull request");
  });
  it("names every phase the run will stop at: those that need the person, and each early merge that isn't allowed", () => {
    const plan = documentsFoundSnapshot().documents!.plan!;
    const marked = (marks: Record<string, object>) => ({ plan: { ...plan, phases: plan.phases.map(one => ({ ...one, ...marks[one.id] })) } });
    const of = (marks: Record<string, object>, chosen: Parameters<typeof sampleSettingsRows>[1] = {}) => { const card = startCard(documentsFoundSnapshot({ documents: marked(marks), settingsRows: sampleSettingsRows({}, chosen) }))!; return [card.settings.find(line => /^(Waits|Merges)/.test(line)), card.earlyMergeStops?.map(one => one.id)]; };
    const merge = { earlyMerge: "develop, for AC-RET-04" };
    expect(of({ "3": merge }, { autoMerge: true })).toEqual(["Waits for you at the early merge of phase 3", ["3"]]);
    expect(of({ "3": merge, "4": merge })).toEqual(["Waits for you at the early merges of phases 3 and 4 and the final pull request", ["3", "4"]]);
    expect(of({ "3": { ...merge, attended: "needs a browser sign-in" } }, { autoMerge: true })).toEqual(["Waits for you at phase 3", ["3"]]);
    // Allowed, or behind the run already, they stop nothing.
    const develop = { label: "acme-shop", target: { repository: "github.com/acme/acme-shop", baseBranch: "develop" }, covered: true, setUp: false };
    const allowed = (...mergeBranches: Snapshot["settingsRows"]["mergeBranches"]) => allowedIn({}, ...mergeBranches);
    const allowedIn = (phase: object, ...mergeBranches: Snapshot["settingsRows"]["mergeBranches"]) => {
      const card = startCard(documentsFoundSnapshot({ documents: marked({ "3": { ...merge, ...phase } }), settingsRows: sampleSettingsRows({}, { autoMerge: true, earlyMerges: true }, { mergeBranches }) }))!;
      return [card.settings.find(line => /^(Waits|Merges)/.test(line)), card.earlyMergeStops?.map(one => one.id)];
    };
    expect(allowed(develop)).toEqual(["Merges by itself, without waiting for you", undefined]);
    // Allowed for another repository or another branch alone, the phase still stops the run.
    const stops = ["Waits for you at the early merge of phase 3", ["3"]];
    expect(allowed({ ...develop, covered: false }, { ...develop, label: "acme-api", target: { repository: "github.com/acme/acme-api", baseBranch: "develop" } })).toEqual(stops);
    expect(allowed({ ...develop, target: { ...develop.target, baseBranch: "main" } })).toEqual(stops);
    // One that merges into two repositories stops unless both are covered.
    const api = { ...develop, label: "acme-api", target: { repository: "github.com/acme/acme-api", baseBranch: "develop" } }; const both = { repositories: ["acme-shop", "acme-api"] };
    expect(allowedIn(both, develop, { ...api, covered: false })).toEqual(stops);
    expect(allowedIn(both, develop, api)).toEqual(["Merges by itself, without waiting for you", undefined]);
    expect(of({ "3": { ...merge, closed: true } }, { autoMerge: true })).toEqual(["Merges by itself, without waiting for you", undefined]);
  });
  it("names them at the final review too, from the plan the engine read", () => {
    const at = requirements(review("final"));
    const card = startCard(at, { plannedPhases: [{ id: "1", state: "done", attended: "a sign-in" }, { id: "2", state: "planned", attended: "a sign-in" }], earlyMergeStops: [{ id: "3", branch: "develop" }] })!;
    expect(card.settings).toContain("Waits for you at phase 2, the early merge of phase 3 and the final pull request");
    expect(card.earlyMergeStops).toEqual([{ id: "3", branch: "develop" }]);
  });
});

describe("finished documents (AC-START-06)", () => {
  it("counts what was checked, lists the documents, and asks for the refinement tick", () => {
    expect(startCard(documentsFoundSnapshot())).toMatchObject({ refinement: true, checked: { passed: true, counts: "14 criteria, 5 phases, 2 open assumptions", documents: [
      { name: "PRD", file: "customer-returns-prd.md" }, { name: "Technical design", file: "technical-design.md" }, { name: "Assumptions", file: "assumptions.md" }, { name: "Phase plan", file: "6 phase documents" }] } });
    expect(startCard(documentsFoundSnapshot({ documents: { assumptions: null } as never }))!.checked!.counts).toBe("14 criteria, 5 phases, no open assumptions");
  });
  it("says how many phases are built already, and which one is first", () => {
    const { plan } = documentsFoundSnapshot().documents!;
    const closed = (ids: string[]) => ({ ...plan!, closedCount: ids.length, phases: plan!.phases.map(phase => ({ ...phase, closed: ids.includes(phase.id) })) });
    const built = (ids: string[]) => startCard(documentsFoundSnapshot({ documents: { plan: closed(ids) } }))!.checked!.built;
    expect(built([])).toBeUndefined();
    expect(built(["1"])).toBe("1 of 5 phases is already built. The build starts with phase 2a.");
    expect(built(["1", "2a", "2b", "3", "4"])).toBe("All 5 phases are already built.");
  });
});

describe("what holds a start, with what settles each (AC-START-07)", () => {
  it("names every failed check, each once, and nothing passed", () => {
    const checks = [{ name: "Every phase cites its criteria", passed: false, text: "phase-2.md cites no criteria" }, { name: "Dependencies point backward", passed: true }, { name: "This PRD’s documents are committed", passed: false, text: "assumptions.md isn’t committed." }];
    const snapshot = documentsFoundSnapshot({ documents: { checksFailed: true, checks }, settings: { startBlockedBy: "phase-2.md cites no criteria" } });
    expect(holds(snapshot)).toEqual([{ text: "phase-2.md cites no criteria.", settle: { checkAgain: true } }, { text: "assumptions.md isn’t committed.", settle: { checkAgain: true } }]);
    expect(startCard(snapshot)!.checked!.passed).toBe(false);
  });
  it("names each repository and checkout to choose", () => {
    expect(holds(findRepositoriesSnapshot(2))).toEqual([{ text: "Tell Kiln where acme-labs/storefront is.", settle: { tab: "settings" } }]);
    expect(holds(findRepositoriesSnapshot(3))).toEqual([{ text: "Choose which checkout of acme-labs/storefront Kiln uses.", settle: { tab: "settings" } }]);
  });
  it("names a branch, a folder and each repository's base that can't be used", () => {
    expect(holds(documentsFoundSnapshot({ settings: { fieldErrors: { featureBranch: "That branch is taken", worktreePath: "That folder isn’t empty." } } }))).toEqual([{ text: "Feature branch: That branch is taken.", settle: settings }, { text: "Worktree: That folder isn’t empty.", settle: settings }]);
    // An existing branch says everything that is wrong with it (Kiln Follow Your Run UI AC-START-07).
    const branchProblems = ["It has no phase plan", "storefront isn’t on origin."];
    expect(holds(documentsFoundSnapshot({ settings: { fieldErrors: { featureBranch: branchProblems[0]! }, branchProblems } }))).toEqual([{ text: "Feature branch: It has no phase plan.", settle: settings }, { text: "Feature branch: storefront isn’t on origin.", settle: settings }]);
    const several = documentsFoundRepositoriesSnapshot();
    several.settings.fieldErrors = { baseBranch: "main isn’t on origin." };
    several.repositories[2] = { ...several.repositories[2]!, fieldErrors: { baseBranch: "Couldn’t reach origin: timed out" } };
    expect(holds(several)).toEqual([{ text: "product’s base branch: main isn’t on origin.", settle: settings }, { text: "storefront’s base branch: Couldn’t reach origin: timed out.", settle: settings }]);
  });
  it("doesn't say every check passed while the branch can't be used, as when documents on it aren't committed", () => {
    const snapshot = documentsFoundSnapshot({ settings: { fieldErrors: { featureBranch: "The worktree has uncommitted changes in the PRD's directory: draft.md." } } });
    expect(startCard(snapshot)!.checked!.passed).toBe(false);
  });
  it("says what Kiln is still checking, with nothing for the person to settle", () => {
    expect(holds(documentsFoundSnapshot({ settings: { baseCheck: "checking" } }))).toEqual([{ text: "Checking develop on origin…", waiting: true }]);
    const several = documentsFoundRepositoriesSnapshot();
    several.repositories[1] = { ...several.repositories[1]!, baseCheck: "checking" };
    expect(holds(several)).toEqual([{ text: "Checking the base branches on origin…", waiting: true }]);
    // Nor has every check passed yet (AC-START-06).
    expect([documentsFoundSnapshot(), documentsFoundSnapshot({ settings: { baseCheck: "checking" } }), several].map(one => startCard(one)!.checked!.passed)).toEqual([true, false, false]);
  });
  it("sends an agent or a model that can't be used to Models, and separate charges to the Accounts card", () => {
    const { models } = documentsFoundSnapshot().settings;
    expect(holds(documentsFoundSnapshot({ settings: { models: { ...models, problem: "Codex isn’t signed in." } } }))).toEqual([{ text: "Codex isn’t signed in.", settle: { tab: "models", checkAgain: true } }]);
    const spendingHold = "Billing holds the Final PR step. Allow separate charges in the Anthropic API card.";
    expect(holds(documentsFoundSnapshot({ settings: { models: { ...models, spendingHold } } }))).toEqual([{ text: spendingHold, settle: { accounts: true, checkAgain: true } }]);
  });
  it("says every agent that isn't ready and every charge to allow together, but not billing that is only still being read", () => {
    const { models } = documentsFoundSnapshot().settings;
    const charges = "Billing holds the test audit. Allow separate charges in the Anthropic API card.";
    const held = { ...models, problem: "Codex isn’t signed in.", spendingHold: "Billing holds Phase 1. Kiln is still checking how Codex is billed.", otherHolds: ["Cursor CLI isn’t installed.", "Billing holds Phase 1. Kiln is still checking how Codex is billed.", charges] };
    const all = [{ text: "Codex isn’t signed in.", settle: { tab: "models", checkAgain: true } }, { text: "Cursor CLI isn’t installed.", settle: { tab: "models", checkAgain: true } }, { text: charges, settle: { accounts: true, checkAgain: true } }];
    expect(holds(documentsFoundSnapshot({ settings: { models: held } }))).toEqual(all);
    expect(holds(requirements({ ...review("final"), build: { refinementConfirmation: "not_needed", routeHold: held.problem, otherHolds: ["Cursor CLI isn’t installed.", charges] } }))).toEqual(all);
  });
  it("says one thing Kiln is still reading at the final review, however many agents and bills are being read", () => {
    const build = (routeHold: string, ...otherHolds: string[]) => holds(requirements({ ...review("final"), build: { refinementConfirmation: "not_needed", routeHold, otherHolds } }));
    const reading = "Reading Claude Code models and readiness…";
    expect(build(reading, "Reading Codex models and readiness…", "Billing holds Phase 1. Kiln is still checking how Codex is billed.")).toEqual([{ text: reading, waiting: true }]);
    expect(build(reading, "Cursor CLI isn’t installed.")).toEqual([{ text: reading, waiting: true }, { text: "Cursor CLI isn’t installed.", settle: { tab: "models", checkAgain: true } }]);
  });
  it("says what failed on a page with no list of checks, never only that something did", () => {
    const failed = requirements({}); failed.settings.startBlockedBy = "Fix what failed, then press Check again."; failed.settings.startCheckFailures = ["Couldn’t reach acme-labs/storefront"];
    expect(holds(failed)).toContainEqual({ text: "Couldn’t reach acme-labs/storefront.", settle: { checkAgain: true } });
    expect(holds(failed).some(hold => hold.text.startsWith("Fix what failed"))).toBe(false);
  });
  it("offers Kiln's own settings in place of a file it can't read, and names source material that isn't on the branch", () => {
    const unreadable = { reason: "Kiln can’t read your saved settings.", holdsStart: true } as unknown as NonNullable<Snapshot["settingsRows"]["unreadable"]>;
    expect(holds(documentsFoundSnapshot({ settingsRows: sampleSettingsRows({}, {}, { unreadable }) }))).toEqual([{ text: "Kiln can’t read your saved settings.", settle: { replaceSettings: true } }]);
    expect(holds(requirements({ sourceProblem: "source-material/count-boxes isn’t committed on develop" }))).toEqual([{ text: "source-material/count-boxes isn’t committed on develop.", settle: { checkAgain: true } }]);
  });
  it("at the final review, names a missing phase plan, each failed check and a page out of date, and none of them at the early one", () => {
    const build = { refinementConfirmation: "not_needed" as const, noPhasePlan: true as const, checksFailed: ["No phase documents.", "Missing from docs/prds/count-boxes/: phase-*.md phase documents", "phase-2.md cites no criteria"], reviewStale: "The review is older than the documents. Press Recheck the documents." };
    expect(holds(requirements({ ...review("final"), build }))).toEqual([
      { text: "The requirements finished without a phase plan. Kiln builds only from phase documents.", settle: { tab: "review" } },
      { text: "phase-2.md cites no criteria.", settle: { checkAgain: true } },
      { text: build.reviewStale, settle: { tab: "review" } },
    ]);
    expect(holds(requirements({ ...review("early"), build }))).toEqual([]);
  });
});

describe("where the PRD's repositories stand (Kiln Start the Build Repositories AC-CARD-01)", () => {
  type Row = Parameters<typeof repositoriesStand>[0][number];
  const on = (...bases: string[]): Row[] => bases.map(baseBranch => ({ baseBranch, needs: [] }));
  const needing = (...kinds: string[]): Row => ({ baseBranch: "develop", needs: kinds.map(kind => ({ kind, text: kind })) as NonNullable<Row["needs"]> });
  it.each([
    ["one base for all", on("develop", "develop", "develop"), {}, "All 3 start from develop"],
    ["two repositories on one base", on("develop", "develop"), {}, "Both start from develop"],
    ["several bases, in the list's order", on("main", "develop", "main", "release/2.4"), {}, "2 from main, 1 from develop, 1 from release/2.4"],
    ["on an existing branch", on("develop", "develop", "develop"), { existingBranch: true }, "All 3 merge into develop"],
    ["two on an existing branch", on("develop", "main"), { existingBranch: true }, "1 into develop, 1 into main"],
    ["none found", [...on("develop"), needing("where"), needing("where")], {}, "3, and Kiln can’t find 2 of them"],
    ["a checkout Change asks about again", [...on("develop"), { ...needing("where"), question: { field: "~/acme/api" } }], {}, "2, and 1 needs an answer"],
    ["one need of another kind", [...on("develop"), needing("where", "base")], {}, "2, and 1 needs an answer"],
    ["needs of several kinds", [...on("develop"), needing("where"), needing("taken")], {}, "3, and 2 need an answer"],
    ["being checked", [...on("develop"), needing("where")], { checking: 3 }, "Checking 3 repositories…"],
    ["never read, one with no base branch", on("develop", "").map(row => ({ ...row, unread: true as const })), {}, "2, and Kiln hasn’t checked them yet"],
    ["never read, each with a base branch saved", on("develop", "develop").map(row => ({ ...row, unread: true as const })), {}, "2, and Kiln hasn’t checked them yet"],
    ["never read, one known to be missing", [...on("develop").map(row => ({ ...row, unread: true as const })), needing("where")], {}, "2, and Kiln can’t find 1 of them"],
    ["being checked for the first time", on("develop", "").map(row => ({ ...row, unread: true as const })), { checking: 2 }, "Checking 2 repositories…"],
  ])("%s", (_name, rows, facts, line) => expect(repositoriesStand(rows, facts)).toBe(line));
});

it("links the same need of two repositories to each one's own row (Kiln Start the Build Repositories AC-SAME-01)", () => {
  const snapshot = findRepositoriesSnapshot(2);
  const need = { kind: "other" as const, text: "Kiln can’t tell these two apart." };
  snapshot.repositories = snapshot.repositories.map((row, at) => { const { question: _question, ...rest } = row; void _question; return { ...rest, needs: at ? [need] : [] }; });
  const asked = snapshot.repositories.slice(1).map(row => row.name);
  expect(asked.length).toBeGreaterThan(1);
  expect(startCard(snapshot)!.holds.filter(hold => hold.text === need.text).map(hold => hold.repository)).toEqual(asked);
});

describe("a start that didn't happen", () => {
  it("is said once: not again when a hold already says it", () => {
    const refused = (change: Parameters<typeof documentsFoundSnapshot>[0]) => startCard(documentsFoundSnapshot(change))!.refused;
    expect(refused({ documents: { startError: "Couldn’t set up the worktree." } })).toBe("Couldn’t set up the worktree.");
    expect(refused({ documents: { startError: "Codex isn’t signed in." }, settings: { models: { ...documentsFoundSnapshot().settings.models, problem: "Codex isn’t signed in." } } })).toBeUndefined();
  });
});

describe("while feedback is worked in or a review is made again (technical design, \"The Review Tab\")", () => {
  const card = (kind: "early" | "final", change: Partial<RequirementsView>) => startCard(requirements({ atReview: kind, refreshing: "feedback", build: { refinementConfirmation: "not_needed", checksFailed: ["phase-2.md cites no criteria"] }, ...change }))!;
  it.each([
    ["early, on to the design", card("early", {}), { button: "Continues when your feedback is in", under: "You can change the settings until then." }],
    ["early, back to the review", card("early", { returnsToReview: true }), { button: "Continue to the technical design", under: "You see this review again once your feedback is in." }],
    ["final, back to the review", card("final", { returnsToReview: true, afterFinalFeedback: "review" }), { button: "Start when my feedback is in", startsAfter: true }],
    ["final, on to the build", card("final", { afterFinalFeedback: "build" }), { button: "Starts when your feedback is in", queued: true, under: "You can change the settings until then." }],
    ["early, made again", card("early", { refreshing: "recheck" }), { for: "recheck", button: "Continue to the technical design", under: "Kiln goes on to the technical design once the review is refreshed. You can change the settings until then." }],
    ["final, made again", card("final", { refreshing: "recheck", returnsToReview: true }), { for: "recheck", button: "Start the build", under: "You see this review again once it is refreshed." }],
  ])("%s", (_name, view, waits) => {
    expect(view.waits).toEqual({ for: "feedback", ...waits });
    // The checks are read once the feedback is in, so only the refinement tick may hold the button till then.
    expect(view.holds).toEqual([]);
    expect(view.heading).toBe("Happy with it?");
  });
  it("asks for the refinement confirmation meanwhile only at the final review, and only where the build will need it", () => {
    expect([card("final", { refinementNeeded: true }).refinement, card("final", {}).refinement, card("final", { refreshing: "recheck", refinementNeeded: true }).refinement, card("early", { refinementNeeded: true }).refinement]).toEqual([true, undefined, undefined, undefined]);
  });
});

it("names, for words said elsewhere, the button the run's start page has (Kiln Follow Your Run UI AC-KEEP-01)", () => {
  const button = (record: object) => startButtonOf(record as Parameters<typeof startButtonOf>[0]);
  expect(button({})).toBe(startCard(documentsFoundSnapshot())!.button);
  const open = { phase: "open", stages: [] };
  expect(button({ requirements: open, origin: { kind: "brief" } })).toBe(startCard(requirements())!.button);
  expect(button({ requirements: open, origin: { kind: "prd" } })).toBe(startCard(requirements({ origin: { ...requirements().requirements!.origin, kind: "prd" } }))!.button);
  expect(button({ requirements: { ...open, phase: "closed" }, origin: { kind: "brief" } })).toBe("Start the build");
});
