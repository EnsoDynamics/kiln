// What runs next on each home line (Kiln Home Next Step AC-NEXT-01 to 08): the method's next session
// by its skill and the method's words, read for work done by hand from the files and scoped commits
// the installed method's plan says each stage leaves; the next phase, audit or merge of a build; the
// person's step on a line one step from ready; a live run's current step and what follows; and
// Unknown, with the last fact Kiln established, where the evidence doesn't settle it. Real
// repositories, a plan as the plan read saves it, read by the real scan.

import { stageNames, statuses } from "../test-support/home-track.js";
import { createHash } from "node:crypto";
import { chmodSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, expect, it } from "vitest";
import type { SavedWork } from "../control/private-state.js";
import type { RunProbe } from "../control/client.js";
import { defaultSettings } from "../engine/worktree-setup.js";
import { newPrdRecord } from "../state/new-record.js";
import { newRequirements } from "../requirements/stages.js";
import { BINDINGS_VERSION, type RequirementsPlan } from "../requirements/plan.js";
import { commitWholePrdAudits, createBareOrigin, createRepository, createSandbox, git, sameInstant, type Sandbox } from "../test-support/git-repositories.js";
import { scanRepository, type HomeItem, type MethodForHome } from "./scan.js";

let sandbox: Sandbox | undefined;
afterEach(async () => { await sandbox?.cleanup(); sandbox = undefined; });

/** A plan as the plan read saves it, with the display bindings it reads from the method's own table. */
function methodPlan(change: (stages: RequirementsPlan["stages"], evidence: NonNullable<RequirementsPlan["bindings"]>["stages"]) => void = () => undefined): RequirementsPlan {
  const stages: RequirementsPlan["stages"] = [
    { skill: "prd-writing-standards", title: "Write the PRD", reaches: [] },
    { skill: "autonomous-prd-refinement", title: "Refine the PRD", reaches: ["prd_refined"] },
    { skill: "technical-design-writing-standards", title: "Write the technical design", reaches: [] },
    { skill: "review-technical-design", title: "Review the technical design", reaches: [] },
    { skill: "technical-design-overview", title: "Write the design overview", reaches: [] },
    { skill: "autonomous-design-refinement", title: "Refine the design", reaches: ["design_ready"] },
    { skill: "stakeholder-review-package", title: "Make the stakeholder review", reaches: ["review_made"] },
    { skill: "phase-split", title: "Plan the phases", reaches: ["requirements_finished"] },
  ];
  const evidence: NonNullable<RequirementsPlan["bindings"]>["stages"] = [
    { done: [{ file: "{name}-prd.md" }, { commit: "draft PRD" }], fact: "PRD draft recorded" },
    { done: [{ commit: "PRD refinement complete" }], underway: [{ file: "{name}-prd-refinement-state.md" }], fact: "PRD refinement recorded" },
    { done: [{ file: "{name}-technical-design.md" }], fact: "Technical design draft recorded" },
    { done: [{ commit: "review technical design", after: "{name}-technical-design.md" }], fact: "Technical design review recorded" },
    { done: [{ file: "{name}-technical-design-overview.html" }], fact: "Design overview recorded" },
    { done: [{ commit: "design refinement complete" }], fact: "Design refinement recorded" },
    // The package can be declined, which leaves nothing the method names: no completion evidence.
    {},
    { done: [{ file: "phase-*.md" }], fact: "Phase plan recorded" },
  ];
  change(stages, evidence);
  return { methodUpdatedAt: "2026-12-01T00:00:00Z", readAt: "2026-12-01T00:00:00Z", usedAt: "2026-12-01T00:00:00Z", stages, reviewSkill: { skill: "stakeholder-review-package", title: "Stakeholder review" },
    bindings: { version: BINDINGS_VERSION, stages: evidence, routes: [
      { when: [{ file: "{name}-pending-feedback-changes.md" }], target: { skill: "assumptions-document-feedback", title: "Apply the stakeholder feedback" } },
      { when: [{ file: "{name}-prd-refinement-state.md" }], target: { stage: 1 } },
    ] } };
}

/** Writes files under a folder and commits them with a subject the method would write. */
function commit(repo: string, folder: string, files: Record<string, string>, subject: string): void {
  const directory = join(repo, folder);
  mkdirSync(directory, { recursive: true });
  for (const [name, content] of Object.entries(files)) writeFileSync(join(directory, name), content);
  git(sandbox!, repo, "add", "-A");
  git(sandbox!, repo, "commit", "-q", "--allow-empty", "-m", subject);
}
const empty = (repo: string, subject: string) => git(sandbox!, repo, "commit", "-q", "--allow-empty", "-m", subject);
const prd = (title: string) => `# PRD: ${title}\n\n## Summary\n\n${title} work.\n`;
const drafted = (repo: string, name: string) => commit(repo, `docs/changes/${name}`, { [`${name}-prd.md`]: prd(name) }, `docs(${name}): draft PRD`);

const scanOf = (repo: string, method: MethodForHome | undefined, more: { works?: SavedWork[]; probe?: (work: SavedWork) => Promise<RunProbe>; evidence?: "wait" | "defer" } = {}) =>
  scanRepository({ git: { git: "git", env: sandbox!.env }, repository: { name: "shop", path: repo }, works: more.works ?? [], probe: more.probe ?? (async () => ({ state: "not_running" })), ...(method ? { method } : {}), ...(more.evidence ? { evidence: more.evidence } : {}) });
const lineIn = (items: HomeItem[], folder: string): HomeItem => { const found = items.find(item => item.where === `docs/changes/${folder}/` || item.path === folder); expect(found, folder).toBeDefined(); return found!; };

// Catches a hand-run PRD named at the wrong stage, a stage advanced by a file alone, an empty commit not counted, a review counted
// from before the design it reviews, a route ignored, and a guess where the method leaves nothing to read.
it("names the next session of work done by hand from the files and scoped commits each stage leaves (AC-NEXT-02, AC-NEXT-03)", async () => {
  sandbox = createSandbox();
  const repo = createRepository(sandbox, "shop", createBareOrigin(sandbox, "shop"));
  git(sandbox, repo, "push", "-qu", "origin", "develop");
  drafted(repo, "drafted");
  drafted(repo, "refined"); empty(repo, "docs(refined): PRD refinement complete");
  drafted(repo, "designed"); empty(repo, "docs(designed): PRD refinement complete");
  commit(repo, "docs/changes/designed", { "designed-technical-design.md": "# Design\n" }, "docs(designed): write the technical design");
  // A review commit from before the design was written doesn't review it.
  drafted(repo, "early"); empty(repo, "docs(early): PRD refinement complete"); empty(repo, "docs(early): review technical design");
  commit(repo, "docs/changes/early", { "early-technical-design.md": "# Design\n" }, "docs(early): write the technical design");
  // A run of the refinement under way is resumed; stakeholder feedback not yet applied comes before any stage.
  drafted(repo, "resumed"); commit(repo, "docs/changes/resumed", { "resumed-prd-refinement-state.md": "Round 2\n" }, "docs(resumed): PRD refinement round 1");
  drafted(repo, "feedback"); empty(repo, "docs(feedback): PRD refinement complete");
  commit(repo, "docs/changes/feedback", { "feedback-pending-feedback-changes.md": "Changes\n" }, "docs(feedback): record stakeholder feedback");
  // The design refined: the stakeholder package is next, which leaves nothing Kiln reads when declined.
  drafted(repo, "packaged"); empty(repo, "docs(packaged): PRD refinement complete");
  commit(repo, "docs/changes/packaged", { "packaged-technical-design.md": "# Design\n" }, "docs(packaged): write the technical design");
  empty(repo, "docs(packaged): review technical design");
  commit(repo, "docs/changes/packaged", { "packaged-technical-design-overview.html": "<p>Overview</p>" }, "docs(packaged): design overview");
  empty(repo, "docs(packaged): design refinement complete");
  // A PRD file with no commit that records its draft: the file alone settles nothing.
  commit(repo, "docs/changes/bare", { "bare-prd.md": prd("bare") }, "add a PRD");

  const scan = await scanOf(repo, { status: "read", plan: methodPlan() });
  const next = (name: string) => lineIn(scan.items, name).nextStep;
  expect(next("drafted")).toEqual({ state: "known", lead: "Next session runs", skill: "autonomous-prd-refinement", title: "Refine the PRD", detail: "PRD draft recorded" });
  expect(next("refined")).toMatchObject({ state: "known", skill: "technical-design-writing-standards", title: "Write the technical design" });
  expect(next("designed")).toMatchObject({ state: "known", skill: "review-technical-design", title: "Review the technical design" });
  expect(next("early")).toMatchObject({ state: "known", skill: "review-technical-design" });
  expect(next("resumed")).toMatchObject({ state: "known", skill: "autonomous-prd-refinement", title: "Refine the PRD" });
  expect(next("feedback")).toMatchObject({ state: "known", skill: "assumptions-document-feedback", title: "Apply the stakeholder feedback" });
  expect(next("packaged")).toEqual({ state: "unknown", lead: "Next step unknown", title: "Design refinement recorded", detail: "The method leaves no record Kiln reads of whether make the stakeholder review ran." });
  expect(next("bare")).toMatchObject({ state: "unknown", lead: "Next step unknown", title: "PRD written, no technical design yet" });
  expect(next("bare")).not.toHaveProperty("skill");
  // The track fills the same stages and highlights the step named, by its skill's piece (Kiln Home Next Step AC-PATH-02, AC-PATH-03).
  const track = (name: string) => statuses(lineIn(scan.items, name));
  const highlighted = (name: string) => Object.entries(track(name)).filter(([, status]) => !["done", "to_come", "skipped"].includes(status));
  expect(track("drafted")).toMatchObject({ source: "done", "requirement:prd-writing-standards#1": "done", "requirement:autonomous-prd-refinement#1": "next", "requirement:technical-design-writing-standards#1": "to_come", build: "to_come", merge: "to_come" });
  expect(track("designed")).toMatchObject({ "requirement:technical-design-writing-standards#1": "done", "requirement:review-technical-design#1": "next" });
  expect(highlighted("feedback")).toEqual([]);
  expect(track("packaged")).toMatchObject({ "requirement:autonomous-design-refinement#1": "done", "requirement:stakeholder-review-package#1": "to_come" });
  expect(highlighted("packaged")).toEqual([]);
  expect(highlighted("bare")).toEqual([]);
});

// Catches Kiln naming stages from a list of its own rather than the installed method's plan.
it("names a stage the installed method renamed or added, with no change to Kiln (AC-NEXT-02)", async () => {
  sandbox = createSandbox();
  const repo = createRepository(sandbox, "shop", createBareOrigin(sandbox, "shop"));
  drafted(repo, "drafted");
  git(sandbox, repo, "push", "-qu", "origin", "develop");
  const renamed = methodPlan((stages, evidence) => {
    stages.splice(1, 0, { skill: "prd-sanity-check", title: "Check the PRD reads", reaches: [] });
    evidence.splice(1, 0, { done: [{ commit: "PRD checked" }] });
  });
  // The routes' stage indexes follow the inserted stage.
  renamed.bindings!.routes = [];
  expect(lineIn((await scanOf(repo, { status: "read", plan: renamed })).items, "drafted").nextStep).toMatchObject({ skill: "prd-sanity-check", title: "Check the PRD reads" });
  empty(repo, "docs(drafted): PRD checked");
  const retitled = methodPlan(stages => { stages[1] = { ...stages[1]!, title: "Refine the PRD until it holds" }; });
  expect(lineIn((await scanOf(repo, { status: "read", plan: retitled })).items, "drafted").nextStep).toMatchObject({ skill: "autonomous-prd-refinement", title: "Refine the PRD until it holds" });
  // Ready source material leads with the plan's first stage, whatever the method calls it.
  commit(repo, "source-material/labels", { "labels-brief.md": "# Brief: Labels\n" }, "docs(labels): brief");
  const firstRenamed = methodPlan(stages => { stages[0] = { skill: "prd-drafting", title: "Draft the PRD", reaches: [] }; });
  expect(lineIn((await scanOf(repo, { status: "read", plan: firstRenamed })).items, "source-material/labels").nextStep).toEqual({ state: "known", lead: "Next session runs", skill: "prd-drafting", title: "Draft the PRD" });
});

// Catches an empty review commit missed because its branch's tree is the shared branch's, so the line stays a stage behind.
it("credits a stage commit on a branch whose tree is the shared branch's, and reads the line from that branch (AC-NEXT-03)", async () => {
  sandbox = createSandbox();
  const repo = createRepository(sandbox, "shop", createBareOrigin(sandbox, "shop"));
  drafted(repo, "reviewed"); empty(repo, "docs(reviewed): PRD refinement complete");
  commit(repo, "docs/changes/reviewed", { "reviewed-technical-design.md": "# Design\n" }, "docs(reviewed): write the technical design");
  git(sandbox, repo, "push", "-qu", "origin", "develop");
  git(sandbox, repo, "switch", "-q", "-c", "prd/reviewed");
  empty(repo, "docs(reviewed): review technical design, no changes needed");
  // Another PRD's review on its own branch says nothing about this one.
  git(sandbox, repo, "switch", "-q", "develop");
  git(sandbox, repo, "switch", "-q", "-c", "prd/other");
  empty(repo, "docs(other): review technical design");
  git(sandbox, repo, "switch", "-q", "develop");

  const line = lineIn((await scanOf(repo, { status: "read", plan: methodPlan() })).items, "reviewed");
  expect(line.nextStep).toMatchObject({ state: "known", skill: "technical-design-overview", title: "Write the design overview", detail: "Technical design review recorded" });
  expect(line.branch).toMatchObject({ name: "prd/reviewed", marks: ["not_merged"] });
});

// Catches a line naming the branch its next step comes from with another branch's date, or with no On origin only when a stale local
// branch has the same name.
it("dates and marks a line by the copy its next step comes from, origin's further copy of a local branch included (Kiln Home Find Your Work AC-FACTS-01, AC-RECENT-02)", async () => {
  sandbox = createSandbox();
  const repo = createRepository(sandbox, "shop", createBareOrigin(sandbox, "shop"));
  const on = (day: string, write: () => void) => { sandbox!.env.GIT_COMMITTER_DATE = `2026-10-${day}T12:00:00Z`; write(); delete sandbox!.env.GIT_COMMITTER_DATE; };
  on("01", () => drafted(repo, "returns"));
  git(sandbox, repo, "push", "-qu", "origin", "develop");
  // The newest branch holds an edit to the PRD; an older one holds the stage commits that are further on.
  git(sandbox, repo, "switch", "-qc", "prd/returns");
  on("03", () => commit(repo, "docs/changes/returns", { "notes.md": "Notes\n" }, "docs(returns): PRD refinement complete"));
  on("04", () => commit(repo, "docs/changes/returns", { "returns-technical-design.md": "# Design\n" }, "docs(returns): write the technical design"));
  git(sandbox, repo, "push", "-q", "origin", "prd/returns");
  git(sandbox, repo, "reset", "-q", "--hard", "HEAD~1");
  git(sandbox, repo, "switch", "-qc", "edits", "develop");
  on("08", () => commit(repo, "docs/changes/returns", { "returns-prd.md": `${prd("returns")}Edited.\n` }, "docs: edit the PRD"));
  git(sandbox, repo, "switch", "-q", "develop");

  const line = lineIn((await scanOf(repo, { status: "read", plan: methodPlan() })).items, "returns");
  expect(line.nextStep).toMatchObject({ skill: "review-technical-design" });
  expect(line.branch).toEqual({ name: "prd/returns", marks: ["not_merged", "origin_only"] });
  expect(line.lastChanged).toEqual(sameInstant("2026-10-04T12:00:00Z"));
  expect(line.why).toMatchObject({ changed: line.lastChanged });
});

// Catches a guessed skill while the plan is read or unreadable, and a slow history read holding the whole list up.
it("says Checking while the plan or history is read and settles it after, and Unknown when the plan can't be read (AC-NEXT-07, AC-NEXT-08)", async () => {
  sandbox = createSandbox();
  const repo = createRepository(sandbox, "shop", createBareOrigin(sandbox, "shop"));
  git(sandbox, repo, "push", "-qu", "origin", "develop");
  drafted(repo, "drafted");
  commit(repo, "source-material/labels", { "labels-brief.md": "# Brief: Labels\n" }, "docs(labels): brief");
  git(sandbox, repo, "push", "-q", "origin", "develop");

  const reading = await scanOf(repo, { status: "reading" });
  expect(lineIn(reading.items, "drafted").nextStep).toEqual({ state: "checking", lead: "Checking next step…", title: "PRD written, no technical design yet" });
  expect(lineIn(reading.items, "source-material/labels").nextStep).toEqual({ state: "checking", lead: "Checking next step…", title: "Source material ready" });

  const unread = await scanOf(repo, { status: "unavailable" });
  expect(lineIn(unread.items, "drafted").nextStep).toEqual({ state: "unknown", lead: "Next step unknown", title: "PRD written, no technical design yet", detail: "Kiln couldn't read the installed method's plan." });
  expect(lineIn(unread.items, "source-material/labels").nextStep).toMatchObject({ state: "unknown", title: "Source material ready" });
  // Checking and Unknown highlight no step on the track (Kiln Home Next Step AC-PATH-03).
  const quiet = (one: HomeItem) => Object.values(statuses(one)).every(status => ["done", "to_come", "skipped"].includes(status));
  for (const scan of [reading, unread]) for (const name of ["drafted", "source-material/labels"]) expect(quiet(lineIn(scan.items, name)), name).toBe(true);

  // A deferred scan shows every line, the history read queued; the scan after it settles that line in place.
  const plan = methodPlan(stages => { stages[1] = { ...stages[1]!, title: "Refine the PRD (deferred)" }; });
  const first = await scanOf(repo, { status: "read", plan }, { evidence: "defer" });
  expect(lineIn(first.items, "drafted")).toMatchObject({ nextStep: { state: "checking" }, button: "open", canSetAside: false });
  expect(lineIn(first.items, "source-material/labels").nextStep).toEqual({ state: "known", lead: "Next session runs", skill: "prd-writing-standards", title: "Write the PRD" });
  expect(first.checks).toHaveLength(1);
  await Promise.all(first.checks.map(check => check()));
  const second = await scanOf(repo, { status: "read", plan }, { evidence: "defer" });
  expect(second.checks).toHaveLength(0);
  expect(lineIn(second.items, "drafted")).toMatchObject({ id: lineIn(first.items, "drafted").id, nextStep: { state: "known", skill: "autonomous-prd-refinement", title: "Refine the PRD (deferred)" } });
});

/** A phase's build as the method commits it by hand. */
function buildPhase(repo: string, name: string, id: string): void {
  commit(repo, `docs/changes/${name}`, { [`phase-${id}-part.md`]: `# Phase ${id}: Part ${id}\n\n**Closed:** 2026-11-01\n\n## Acceptance criteria covered\nAC-X-0${id}\n` }, `feat(${name}): build part ${id}`);
}
function planned(repo: string, name: string, ids: string[]): void {
  git(sandbox!, repo, "switch", "-q", "develop");
  commit(repo, `docs/changes/${name}`, { [`${name}-prd.md`]: prd(name), ...Object.fromEntries(ids.map(id => [`phase-${id}-part.md`, `# Phase ${id}: Part ${id}\n\n## Acceptance criteria covered\nAC-X-0${id}\n`])) }, `docs(${name}): phase plan`);
  git(sandbox!, repo, "switch", "-q", "-c", `feature/${name}`);
}

// Catches a build line naming the phase without its place, the merge without its branch, or an audit as the merge.
it("names the next phase with its place, the audit left, and the merge a person makes, with no sentence beside it (AC-NEXT-01, AC-NEXT-02, AC-NEXT-05)", async () => {
  sandbox = createSandbox();
  const repo = createRepository(sandbox, "shop", createBareOrigin(sandbox, "shop"));
  git(sandbox, repo, "push", "-qu", "origin", "develop");
  planned(repo, "three", ["1", "2", "3"]); buildPhase(repo, "three", "1");
  planned(repo, "only", ["1"]);
  planned(repo, "unaudited", ["1", "2"]); buildPhase(repo, "unaudited", "1"); buildPhase(repo, "unaudited", "2");
  planned(repo, "audited", ["1", "2"]); buildPhase(repo, "audited", "1"); buildPhase(repo, "audited", "2");
  commitWholePrdAudits(sandbox, repo, "docs/changes/audited");
  git(sandbox, repo, "switch", "-q", "develop");
  git(sandbox, repo, "switch", "-q", "-c", "feature/whole");
  commit(repo, "docs/changes/whole", { "whole-prd.md": prd("whole").replace("\n\n## Summary", "\n\n**Closed:** 2026-11-01\n\n## Summary") }, "feat(whole): build it whole");
  git(sandbox, repo, "switch", "-q", "develop");

  const scan = await scanOf(repo, { status: "unavailable" });
  const next = (name: string) => lineIn(scan.items, name).nextStep;
  expect(next("three")).toEqual({ state: "known", lead: "Next session runs", skill: "implement-from-requirements", title: "Phase 2: Part 2 (2 of 3)", detail: "1 of 3 phases built" });
  expect(next("only")).toMatchObject({ skill: "implement-from-requirements", title: "Phase 1: Part 1 (the only phase)" });
  expect(next("unaudited")).toMatchObject({ lead: "Next session runs", skill: "delivery-audit", title: "Delivery audit" });
  expect(lineIn(scan.items, "audited")).toMatchObject({ group: "needsYou", nextStep: { state: "known", lead: "Needs you", title: "Merge feature/audited into develop", detail: "All 2 phases are built and both audits are done." } });
  expect(next("audited")).not.toHaveProperty("skill");
  expect(next("whole")).toEqual({ state: "known", lead: "Needs you", title: "Merge feature/whole into develop", detail: "It is built whole, not split into phases." });
  // The track: one piece per phase with the next highlighted and Build's count, the audit next, the merge waiting for the person,
  // and a PRD built whole with its skipped design and audits (Kiln Home Next Step AC-PATH-03, AC-PATH-05, AC-PATH-07).
  expect(statuses(lineIn(scan.items, "three"))).toMatchObject({ "phase:1": "done", "phase:2": "next", "phase:3": "to_come", delivery_audit: "to_come" });
  expect(stageNames(lineIn(scan.items, "three"))).toContain("Build · 1 of 3 phases");
  expect(statuses(lineIn(scan.items, "unaudited"))).toMatchObject({ "phase:2": "done", delivery_audit: "next", test_audit: "to_come", merge: "to_come" });
  expect(statuses(lineIn(scan.items, "audited"))).toMatchObject({ delivery_audit: "done", test_audit: "done", merge: "needs_you" });
  expect(statuses(lineIn(scan.items, "whole"))).toMatchObject({ "requirement:design": "skipped", build: "done", delivery_audit: "skipped", test_audit: "skipped", merge: "needs_you" });
  // The next step replaces the sentence the line had (Kiln Home Next Step AC-NEXT-01): no line carries one, or the five steps it went with.
  for (const name of ["three", "only", "unaudited", "audited", "whole"]) {
    const shown = JSON.parse(JSON.stringify(lineIn(scan.items, name))) as Record<string, unknown>;
    expect(Object.keys(shown), name).not.toContain("sentence");
    expect(Object.keys(shown), name).not.toContain("steps");
    expect(JSON.stringify(shown), name).not.toMatch(/"Next: /);
  }
});

// Catches source material one step from ready named as a session the person should start, and the intake session left unnamed.
it("names the step left on source material, the intake session or the person's own step (AC-NEXT-06)", async () => {
  sandbox = createSandbox();
  const repo = createRepository(sandbox, "shop", createBareOrigin(sandbox, "shop"));
  commit(repo, "source-material/raw/received", { "call.txt": "Notes\n" }, "docs(raw): bring in the call notes");
  git(sandbox, repo, "push", "-qu", "origin", "develop");
  mkdirSync(join(repo, "source-material", "draft"), { recursive: true });
  writeFileSync(join(repo, "source-material", "draft", "draft-brief.md"), "# Brief: Draft\n");

  const scan = await scanOf(repo, { status: "read", plan: methodPlan() });
  expect(lineIn(scan.items, "source-material/raw").nextStep).toMatchObject({ state: "known", lead: "Next session runs", skill: "requirements-intake", title: "Write the intake record" });
  expect(lineIn(scan.items, "source-material/draft").nextStep).toEqual({ state: "known", lead: "Next step", title: "A brief not yet committed on develop. Commit it there and it moves up." });
  // Source material not ready carries no track: its next step says it all (Kiln Home Find Your Work AC-TRACK-01).
  expect(lineIn(scan.items, "source-material/raw")).not.toHaveProperty("track");
  expect(lineIn(scan.items, "source-material/draft")).not.toHaveProperty("track");
});

function record(repo: string, path: string, change: (one: ReturnType<typeof newPrdRecord>) => void): SavedWork {
  const folder = path.split("/").at(-1)!;
  const one = newPrdRecord({ mainCheckoutPath: repo, repositoryName: "shop", github: "acme/shop", prdDirectoryFromRoot: path, featureName: folder, settings: defaultSettings({ mainCheckoutPath: repo, repositoryName: "shop", folderName: folder, prdDirectoryFromRoot: path }, undefined) });
  change(one);
  const directory = join(sandbox!.root, "state", folder);
  mkdirSync(directory, { recursive: true });
  return { root: join(sandbox!.root, "state"), directory, record: one, canonical: path, observedAt: new Date().toISOString() };
}

// Catches a working line that shows the run's words with no skill, hides the step a usage wait interrupted, or loses what follows.
it("says what a working run is on and what follows, and the step a usage wait interrupted (AC-NEXT-04)", async () => {
  sandbox = createSandbox();
  const repo = createRepository(sandbox, "shop", createBareOrigin(sandbox, "shop"));
  drafted(repo, "refining"); drafted(repo, "limited");
  git(sandbox, repo, "push", "-qu", "origin", "develop");
  const started = (name: string) => record(repo, `docs/changes/${name}`, one => { one.startedAt = "2026-12-01T00:00:00Z"; one.settings.featureBranch = "develop"; });
  const refining = started("refining");
  const limited = started("limited");
  const probe = async (work: SavedWork): Promise<RunProbe> => work === refining
    ? { state: "working", feature: "implementing", line: { working: true, held: false, paused: false, doing: { text: "Running Pass 2 of the technical design refinement", since: "2026-12-09T08:00:00Z" },
        current: { title: "Pass 2 of the technical design refinement", skill: "autonomous-design-refinement" }, following: { title: "Plan the phases", skill: "phase-split" } } }
    : { state: "working", feature: "waiting", line: { working: true, held: false, paused: false, doing: { text: "Waiting for usage", since: "2026-12-09T08:00:00Z" }, limit: { label: "5-hour limit", resets_at: "2026-12-09T12:00:00Z" },
        current: { title: "Phase 3", skill: "implement-from-requirements" }, following: { title: "Phase 4", skill: "implement-from-requirements" } } };

  const scan = await scanOf(repo, { status: "read", plan: methodPlan() }, { works: [refining, limited], probe });
  expect(lineIn(scan.items, "refining")).toMatchObject({ group: "workingNow", nextStep: { state: "known", lead: "Running now", skill: "autonomous-design-refinement", title: "Pass 2 of the technical design refinement", then: { skill: "phase-split", title: "Plan the phases" } } });
  // The limit and its reset stay beside the buttons, in the line's state.
  expect(lineIn(scan.items, "limited")).toMatchObject({ group: "workingNow", state: { kind: "usage_limit", resetsAt: "2026-12-09T12:00:00Z" },
    nextStep: { state: "known", lead: "Waiting for usage", skill: "implement-from-requirements", title: "Phase 3", then: { skill: "implement-from-requirements" } } });
  // The step a working run is on is the one its track highlights, its status the line's lead (Kiln Home Next Step AC-PATH-08).
  expect(statuses(lineIn(scan.items, "refining"))).toMatchObject({ "requirement:autonomous-prd-refinement#1": "to_come", "requirement:autonomous-design-refinement#1": "running_now", "requirement:phase-split#1": "to_come" });
});

// Catches a working or usage-limited run's line losing what it is on when the method's plan can't be read, and a following step
// the run didn't name filled in with a guess.
it("keeps a working and a usage-limited run's current step while the plan is unavailable, with no following step it didn't name (AC-NEXT-07)", async () => {
  sandbox = createSandbox();
  const repo = createRepository(sandbox, "shop", createBareOrigin(sandbox, "shop"));
  drafted(repo, "refining"); drafted(repo, "limited");
  git(sandbox, repo, "push", "-qu", "origin", "develop");
  const started = (name: string) => record(repo, `docs/changes/${name}`, one => { one.startedAt = "2026-12-01T00:00:00Z"; one.settings.featureBranch = "develop"; });
  const refining = started("refining");
  const limited = started("limited");
  const probe = async (work: SavedWork): Promise<RunProbe> => work === refining
    ? { state: "working", feature: "implementing", line: { working: true, held: false, paused: false, doing: { text: "Running Pass 1 of the PRD refinement", since: "2026-12-09T08:00:00Z" }, current: { title: "Refine the PRD", skill: "autonomous-prd-refinement" } } }
    : { state: "working", feature: "waiting", line: { working: true, held: false, paused: false, doing: { text: "Waiting for usage", since: "2026-12-09T08:00:00Z" }, limit: { label: "5-hour limit", resets_at: "2026-12-09T12:00:00Z" }, current: { title: "Write the technical design", skill: "technical-design-writing-standards" } } };

  const scan = await scanOf(repo, { status: "unavailable" }, { works: [refining, limited], probe });
  expect(lineIn(scan.items, "refining").nextStep).toEqual({ state: "known", lead: "Running now", skill: "autonomous-prd-refinement", title: "Refine the PRD" });
  expect(lineIn(scan.items, "limited").nextStep).toEqual({ state: "known", lead: "Waiting for usage", skill: "technical-design-writing-standards", title: "Write the technical design" });
});

// Catches a stopped run's last recommendation shown after the work moved on, or for a skill no method Kiln read can place.
it("names a run's reported next skill while the plan is unavailable only when that report still covers the work (AC-NEXT-07)", async () => {
  sandbox = createSandbox();
  const repo = createRepository(sandbox, "shop", createBareOrigin(sandbox, "shop"));
  drafted(repo, "reported");
  git(sandbox, repo, "push", "-qu", "origin", "develop");
  const tip = git(sandbox, repo, "rev-parse", "HEAD").trim();
  const reported = (skill: string) => record(repo, "docs/changes/reported", one => {
    one.startedAt = "2026-12-01T00:00:00Z"; one.settings.featureBranch = "develop";
    one.requirements = { ...newRequirements(), stages: [{ activityId: "1", key: "prd-writing-standards#1", task: "stage", ran: [{ skill: "prd-writing-standards", title: "Write the PRD" }], reaches: [], startedAt: "2026-12-01T00:00:00Z", pushedSha: tip }],
      standing: { milestones: [], next: { skill, title: "Refine the PRD", kind: "requirements", reaches: ["prd_refined"] }, at: "2026-12-01T01:00:00Z" } };
  });
  const unavailable: MethodForHome = { status: "unavailable", retained: [methodPlan()] };

  expect(lineIn((await scanOf(repo, unavailable, { works: [reported("autonomous-prd-refinement")] })).items, "reported").nextStep).toEqual({ state: "known", lead: "Next session runs", skill: "autonomous-prd-refinement", title: "Refine the PRD" });
  // A skill no plan Kiln has read places.
  expect(lineIn((await scanOf(repo, unavailable, { works: [reported("some-other-refinement")] })).items, "reported").nextStep).toMatchObject({ state: "unknown", detail: "Kiln can't place the stage the run reported next in a method it has read." });
  // A saved plan that runs the reported skill twice can't say which occurrence is next.
  const repeating: MethodForHome = { status: "unavailable", retained: [methodPlan(stages => { stages[5] = { skill: "autonomous-prd-refinement", title: "Refine the design", reaches: ["design_ready"] }; })] };
  expect(lineIn((await scanOf(repo, repeating, { works: [reported("autonomous-prd-refinement")] })).items, "reported").nextStep).toEqual({ state: "unknown", lead: "Next step unknown", title: "Write the PRD", detail: "Kiln can't place the stage the run reported next in a method it has read." });
  // The work moved on after the report.
  empty(repo, "docs(reported): PRD refinement complete");
  expect(lineIn((await scanOf(repo, unavailable, { works: [reported("autonomous-prd-refinement")] })).items, "reported").nextStep).toMatchObject({ state: "unknown", detail: "The work changed after the run last reported what runs next." });
  // With the plan read, the repository's evidence carries the line past the report.
  expect(lineIn((await scanOf(repo, { status: "read", plan: methodPlan() }, { works: [reported("autonomous-prd-refinement")] })).items, "reported").nextStep).toMatchObject({ state: "known", skill: "technical-design-writing-standards" });
});

// Catches a Needs you line whose record names no next step drawn as not started, with the plan's first stage outlined as next.
it("fills a stopped run's track from the milestones its record accepted, and highlights nothing it can't settle (Kiln Home Next Step AC-PATH-03)", async () => {
  sandbox = createSandbox();
  const repo = createRepository(sandbox, "shop", createBareOrigin(sandbox, "shop"));
  for (const name of ["reviewing", "unsure"]) commit(repo, `docs/changes/${name}`, { [`${name}-prd.md`]: prd(name), [`${name}-technical-design.md`]: "# Design\n" }, `docs(${name}): technical design`);
  git(sandbox, repo, "push", "-qu", "origin", "develop");
  const tip = git(sandbox, repo, "rev-parse", "HEAD").trim();
  const at = "2026-12-01T00:00:00Z";
  const accepted = (milestones: string[]) => ({ activityId: "1", key: "phase-split#1", task: "stage" as const, ran: [{ skill: "phase-split", title: "Plan the phases" }], reaches: [], startedAt: at, pushedSha: tip,
    report: { milestones: milestones.map(name => ({ name, by: "this_session" })) } });
  // The final stakeholder review is due: the requirements are finished, and the person reviews before the build.
  const reviewing = record(repo, "docs/changes/reviewing", one => { one.startedAt = at; one.settings.featureBranch = "develop";
    one.requirements = { ...newRequirements(), phase: "final_review", earlyReviewHeld: true, stages: [accepted(["prd_refined", "design_ready", "requirements_finished"])],
      standing: { milestones: [{ name: "requirements_finished", by: "this_session" }], next: { skill: "implement-from-requirements", title: "Build", kind: "build", reaches: [] }, at } } as unknown as NonNullable<typeof one.requirements>; });
  // Waiting for its early review with its standing unknown and no milestone accepted.
  const unsure = record(repo, "docs/changes/unsure", one => { one.startedAt = at; one.settings.featureBranch = "develop";
    one.requirements = { ...newRequirements(), phase: "early_review", standing: { unknown: true, at }, stages: [{ activityId: "2", key: "kiln:next", task: "stage", ran: [], reaches: [], startedAt: at, pushedSha: tip }] } as unknown as NonNullable<typeof one.requirements>; });
  const scan = await scanOf(repo, { status: "read", plan: methodPlan() }, { works: [reviewing, unsure] });
  const line = (name: string) => lineIn(scan.items, name);
  expect(line("reviewing").group).toBe("needsYou");
  const requirementSteps = (name: string) => Object.entries(statuses(line(name))).filter(([key]) => key.startsWith("requirement:")).map(([, status]) => status);
  expect(requirementSteps("reviewing").every(status => status === "done")).toBe(true);
  expect(statuses(line("reviewing"))["requirement:prd-writing-standards#1"]).toBe("done");
  // Nothing settles how far "unsure" got, so no step is outlined as next.
  expect(line("unsure").group).toBe("needsYou");
  expect(Object.values(statuses(line("unsure"))).filter(status => !["done", "to_come", "skipped"].includes(status))).toEqual([]);
});

// Catches a PRD the method will build whole drawn with its audits to come and a Build piece for phases.
it("draws a PRD whose requirements finished with no phase plan as built whole, its audits skipped (Kiln Home Next Step AC-PATH-05)", async () => {
  sandbox = createSandbox();
  const repo = createRepository(sandbox, "shop", createBareOrigin(sandbox, "shop"));
  git(sandbox, repo, "push", "-qu", "origin", "develop");
  drafted(repo, "small"); empty(repo, "docs(small): PRD refinement complete");
  commit(repo, "docs/changes/small", { "small-technical-design.md": "# Design\n" }, "docs(small): write the technical design");
  empty(repo, "docs(small): review technical design");
  commit(repo, "docs/changes/small", { "small-technical-design-overview.html": "<p>Overview</p>" }, "docs(small): design overview");
  empty(repo, "docs(small): design refinement complete");
  empty(repo, "docs(small): no split needed");
  // The method's plan stage records "no split needed" when it decides to build the PRD whole.
  const plan = methodPlan((stages, evidence) => { evidence[6] = { done: [{ commit: "design refinement complete" }] }; evidence[7] = { done: [{ commit: "no split needed" }] }; });
  const line = lineIn((await scanOf(repo, { status: "read", plan })).items, "small");
  expect(line.nextStep).toMatchObject({ state: "known", skill: "implement-from-requirements", title: "Build the whole PRD" });
  expect(statuses(line)).toMatchObject({ "requirement:phase-split#1": "done", build: "next", delivery_audit: "skipped", test_audit: "skipped", merge: "to_come" });
  expect(line.track!.find(stage => stage.key === "build")!.steps[0]).toMatchObject({ title: "Build the whole PRD in one session" });
});

// Catches a phase named without its title or place, a started run built whole led by an audit, and a repeated skill named by its first occurrence (Kiln Home Next Step AC-NEXT-02).
it("names a run's next phase with its title and place, a run with no phase plan as built whole, and the occurrence of a repeated skill that is next (AC-NEXT-02)", async () => {
  sandbox = createSandbox();
  const repo = createRepository(sandbox, "shop", createBareOrigin(sandbox, "shop"));
  const phase = (id: string, closed: boolean) => `# Phase ${id}: Part ${id}\n\n${closed ? "**Closed:** 2026-12-01\n\n" : ""}## Acceptance criteria covered\nAC-X-0${id}\n`;
  commit(repo, "docs/changes/paused", { "paused-prd.md": prd("paused"), "phase-1-part.md": phase("1", true), "phase-2-part.md": phase("2", false), "phase-3-part.md": phase("3", false) }, "docs(paused): phase plan");
  drafted(repo, "whole"); drafted(repo, "repeat");
  git(sandbox, repo, "push", "-qu", "origin", "develop");
  const at = "2026-12-01T00:00:00Z";
  const started = (name: string, change: (one: ReturnType<typeof newPrdRecord>) => void = () => undefined) => record(repo, `docs/changes/${name}`, one => { one.startedAt = at; one.settings.featureBranch = "develop"; change(one); });
  const paused = started("paused");
  // Its requirements closed with no phase plan, and its PRD not built: the method builds it whole next.
  const whole = started("whole", one => { one.requirements = { ...newRequirements(), phase: "closed" }; });
  // A plan that runs the same skill twice; the run is on its second occurrence.
  const plan = methodPlan(stages => { stages[5] = { skill: "autonomous-prd-refinement", title: "Refine the design", reaches: ["design_ready"] }; });
  const repeat = started("repeat", one => { one.requirements = { ...newRequirements(), cursor: 5, stages: [{ activityId: "6", key: "autonomous-prd-refinement#2", task: "stage", expected: { skill: "autonomous-prd-refinement", title: "Refine the design" }, ran: [], reaches: [], startedAt: at }] }; });
  const probe = async (work: SavedWork): Promise<RunProbe> => work === paused
    ? { state: "working", feature: "paused", line: { working: false, held: false, paused: true, following: { title: "Phase 2", skill: "implement-from-requirements" } } }
    : { state: "not_running" };
  const scan = await scanOf(repo, { status: "read", plan }, { works: [paused, whole, repeat], probe });

  expect(lineIn(scan.items, "paused").nextStep).toMatchObject({ state: "known", lead: "Next session runs", skill: "implement-from-requirements", title: "Phase 2: Part 2 (2 of 3)" });
  expect(lineIn(scan.items, "whole").nextStep).toMatchObject({ state: "known", lead: "Next session runs", skill: "implement-from-requirements", title: "Build the whole PRD" });
  expect(statuses(lineIn(scan.items, "whole"))).toMatchObject({ build: "next", delivery_audit: "skipped", test_audit: "skipped" });
  expect(lineIn(scan.items, "repeat").nextStep).toMatchObject({ state: "known", skill: "autonomous-prd-refinement", title: "Refine the design" });
  expect(statuses(lineIn(scan.items, "repeat"))["requirement:autonomous-prd-refinement#2"]).toBe("next");
});

// Catches the Merge mark saying Next while the line says Kiln is merging (Kiln Home Next Step AC-PATH-08).
it("gives the Merge mark the line's lead while Kiln does its own merge after delivery (AC-PATH-08)", async () => {
  sandbox = createSandbox();
  const repo = createRepository(sandbox, "shop", createBareOrigin(sandbox, "shop"));
  git(sandbox, repo, "push", "-qu", "origin", "develop");
  git(sandbox, repo, "switch", "-q", "-c", "feature/merging");
  commit(repo, "docs/changes/merging", { "merging-prd.md": prd("merging"), "phase-1-part.md": "# Phase 1: Part 1\n\n**Closed:** 2026-12-01\n\n## Acceptance criteria covered\nAC-X-01\n" }, "docs(merging): phase 1 built");
  git(sandbox, repo, "switch", "-q", "develop");
  const merging = record(repo, "docs/changes/merging", one => { one.startedAt = "2026-12-01T00:00:00Z"; one.completedAt = "2026-12-02T00:00:00Z"; one.settings.featureBranch = "feature/merging"; });
  const probe = async (): Promise<RunProbe> => ({ state: "working", feature: "complete", line: { working: true, held: false, paused: false, doing: { text: "Merging", since: "2026-12-09T08:00:00Z" }, current: { title: "Merging" } } });
  const line = lineIn((await scanOf(repo, { status: "read", plan: methodPlan() }, { works: [merging], probe })).items, "merging");
  expect(line.nextStep).toMatchObject({ state: "known", lead: "Running now", title: "Merging" });
  expect(statuses(line).merge).toBe("running_now");
});

// Catches a usage wait's step not marked as waiting, a person's step on source material given a skill, and the Merge mark of work built
// on the shared branch itself naming a branch to merge rather than the finished build.
it("marks the step a usage wait interrupted, a person's own step with no skill, and the merge of work on the shared branch (AC-PATH-08)", async () => {
  sandbox = createSandbox();
  const repo = createRepository(sandbox, "shop", createBareOrigin(sandbox, "shop"));
  const phaseDoc = (id: string, closed: boolean) => `# Phase ${id}: Part ${id}\n\n${closed ? "**Closed:** 2026-12-01\n\n" : ""}## Acceptance criteria covered\nAC-X-0${id}\n`;
  commit(repo, "docs/changes/limited", { "limited-prd.md": prd("limited"), "phase-1-part.md": phaseDoc("1", true), "phase-2-part.md": phaseDoc("2", true), "phase-3-part.md": phaseDoc("3", false), "phase-4-part.md": phaseDoc("4", false) }, "docs(limited): phase plan");
  // Planned and partly built by hand straight on develop: nothing to merge from, so the merge is of the finished build.
  commit(repo, "docs/changes/onshared", { "onshared-prd.md": prd("onshared"), "phase-1-part.md": phaseDoc("1", false), "phase-2-part.md": phaseDoc("2", false) }, "docs(onshared): phase plan");
  buildPhase(repo, "onshared", "1");
  git(sandbox, repo, "push", "-qu", "origin", "develop");
  mkdirSync(join(repo, "source-material", "draft"), { recursive: true });
  writeFileSync(join(repo, "source-material", "draft", "draft-brief.md"), "# Brief: Draft\n");
  const limited = record(repo, "docs/changes/limited", one => { one.startedAt = "2026-12-01T00:00:00Z"; one.settings.featureBranch = "develop"; });
  const probe = async (): Promise<RunProbe> => ({ state: "working", feature: "waiting", line: { working: true, held: false, paused: false, doing: { text: "Waiting for usage", since: "2026-12-09T08:00:00Z" }, limit: { label: "5-hour limit", resets_at: "2026-12-09T12:00:00Z" },
    current: { title: "Phase 3", skill: "implement-from-requirements" }, following: { title: "Phase 4", skill: "implement-from-requirements" } } });

  const scan = await scanOf(repo, { status: "read", plan: methodPlan() }, { works: [limited], probe });
  expect(statuses(lineIn(scan.items, "limited"))).toMatchObject({ "phase:2": "done", "phase:3": "waiting_for_usage", "phase:4": "to_come" });
  // Source material carries no track, so a person's own step on it has no mark to name (Kiln Home Find Your Work AC-TRACK-01).
  expect(lineIn(scan.items, "source-material/draft")).not.toHaveProperty("track");
  const onshared = lineIn(scan.items, "onshared");
  // A PRD with no intake record: its Source mark is done, named, and runs no skill.
  expect(onshared.track![0]!.steps).toEqual([{ key: "source", title: "Bring in the source material", status: "done" }]);
  expect(onshared.nextStep).toMatchObject({ state: "known", skill: "implement-from-requirements", title: "Phase 2: Part 2 (2 of 2)" });
  expect(onshared.track!.at(-1)!.steps[0]).toMatchObject({ key: "merge", title: "Merge the finished build into develop", status: "to_come" });
  expect(onshared.track!.at(-1)!.steps[0]).not.toHaveProperty("skill");
});

/** An artifact with an embedded source manifest, as the overview and review package renderers write it, recording each file's hash. */
function manifested(repo: string, folder: string, files: string[]): string {
  const sources = Object.fromEntries(files.map(file => [`docs/changes/${folder}/${file}`, createHash("sha256").update(readFileSync(join(repo, "docs/changes", folder, file))).digest("hex")]));
  return `<p>Page</p><script type="application/json" id="source-manifest">${JSON.stringify({ sources })}</script>`;
}
/** The method's plan with the evidence the method checks: a follow-on PRD's marker, and the overview's and package's freshness. */
const checkingPlan = () => {
  const plan = methodPlan((_, evidence) => {
    evidence[4] = { done: [{ fresh: "{name}-technical-design-overview.html", of: "{name}-technical-design.md" }], fact: "Design overview recorded" };
    evidence[6] = { done: [{ fresh: "{name}-stakeholder-review.html", of: "{name}-technical-design.md" }], fact: "Stakeholder review recorded" };
  });
  plan.bindings!.routes.splice(1, 0, { when: [{ marker: "**Follow-on to:**" }, { noFile: "{name}-stakeholder-review.html" }, { commit: "PRD refinement complete" }], target: { stage: 6 } });
  return plan;
};
const refined = (repo: string, name: string, prdText = prd(name)) => { commit(repo, `docs/changes/${name}`, { [`${name}-prd.md`]: prdText }, `docs(${name}): draft PRD`); empty(repo, `docs(${name}): PRD refinement complete`); };
const reviewed = (repo: string, name: string) => {
  refined(repo, name);
  commit(repo, `docs/changes/${name}`, { [`${name}-technical-design.md`]: "# Design\n" }, `docs(${name}): write the technical design`);
  empty(repo, `docs(${name}): review technical design`);
};

// Catches a follow-on PRD sent to the design before its package, a stale overview or an early package counted done, conflicting
// records settled by priority, a renamed folder's commits missed, and a shallow clone read as the whole history.
it("reads markers, freshness and renamed history, and leaves conflicting or shallow evidence unknown (Phase 8 of Kiln Home Next Step, AC-NEXT-03)", async () => {
  sandbox = createSandbox();
  const origin = createBareOrigin(sandbox, "shop");
  const repo = createRepository(sandbox, "shop", origin);
  git(sandbox, repo, "push", "-qu", "origin", "develop");
  refined(repo, "followon", `# PRD: Followon\n\n**Follow-on to:** [Returns](../returns/returns-prd.md)\n\n## Summary\n\nMore.\n`);
  // An overview made before the design changed is stale; one made from the design as it is now is current.
  reviewed(repo, "stale");
  commit(repo, "docs/changes/stale", { "stale-technical-design-overview.html": manifested(repo, "stale", ["stale-technical-design.md"]) }, "docs(stale): design overview");
  commit(repo, "docs/changes/stale", { "stale-technical-design.md": "# Design, changed\n" }, "docs(stale): change the design");
  reviewed(repo, "current");
  commit(repo, "docs/changes/current", { "current-technical-design-overview.html": manifested(repo, "current", ["current-technical-design.md"]) }, "docs(current): design overview");
  // A package made from the refined PRD alone doesn't move the work past the design.
  refined(repo, "early");
  commit(repo, "docs/changes/early", { "early-stakeholder-review.html": manifested(repo, "early", ["early-prd.md"]) }, "docs(early): stakeholder review");
  // A refinement's state file beside its completion commit: the records conflict.
  refined(repo, "torn");
  commit(repo, "docs/changes/torn", { "torn-prd-refinement-state.md": "Round 3\n" }, "docs(torn): PRD refinement round 3");
  // A folder renamed after its refinement: its earlier commits still count.
  refined(repo, "first-name");
  git(sandbox, repo, "mv", "docs/changes/first-name", "docs/changes/renamed");
  git(sandbox, repo, "mv", "docs/changes/renamed/first-name-prd.md", "docs/changes/renamed/renamed-prd.md");
  git(sandbox, repo, "commit", "-q", "-m", "docs(renamed): rename the PRD");
  git(sandbox, repo, "push", "-q", "origin", "develop");

  const scan = await scanOf(repo, { status: "read", plan: checkingPlan() });
  const next = (name: string) => lineIn(scan.items, name).nextStep;
  expect(next("followon")).toMatchObject({ state: "known", skill: "stakeholder-review-package" });
  expect(next("stale")).toMatchObject({ state: "known", skill: "technical-design-overview" });
  expect(next("current")).toMatchObject({ state: "known", skill: "autonomous-design-refinement" });
  expect(next("early")).toMatchObject({ state: "known", skill: "technical-design-writing-standards" });
  expect(next("torn")).toEqual({ state: "unknown", lead: "Next step unknown", title: "PRD refinement recorded", detail: "Its records conflict: refine the PRD shows both done and under way." });
  expect(next("renamed")).toMatchObject({ state: "known", skill: "technical-design-writing-standards" });

  // A shallow clone could hide a later step.
  const shallow = join(sandbox.root, "shallow");
  git(sandbox, sandbox.root, "clone", "-q", "--depth", "1", "--branch", "develop", `file://${origin}`, shallow);
  expect(lineIn((await scanOf(shallow, { status: "read", plan: checkingPlan() })).items, "renamed").nextStep).toMatchObject({ state: "unknown", detail: "This repository is a shallow clone, so its history may hide a later step." });
});

// Catches stakeholder feedback ignored once the build began, hand-written phases after a stopped run named as the whole build, a
// run's older report preferred over the repository, a stopped run's line ignoring work done by hand, and a source run's report
// never checked against its branch.
it("weighs the repository's evidence against a run's record and at every stage (Phase 8 of Kiln Home Next Step, AC-NEXT-03, AC-NEXT-07)", async () => {
  sandbox = createSandbox();
  const repo = createRepository(sandbox, "shop", createBareOrigin(sandbox, "shop"));
  git(sandbox, repo, "push", "-qu", "origin", "develop");
  // Feedback pending in a build, and on a build otherwise ready to merge.
  planned(repo, "building", ["1", "2"]); buildPhase(repo, "building", "1");
  commit(repo, "docs/changes/building", { "building-pending-feedback-changes.md": "Changes\n" }, "docs(building): record stakeholder feedback");
  git(sandbox, repo, "switch", "-q", "develop");
  git(sandbox, repo, "switch", "-q", "-c", "feature/wholefb");
  commit(repo, "docs/changes/wholefb", { "wholefb-prd.md": prd("wholefb").replace("\n\n## Summary", "\n\n**Closed:** 2026-11-01\n\n## Summary"), "wholefb-pending-feedback-changes.md": "Changes\n" }, "feat(wholefb): build it whole");
  git(sandbox, repo, "switch", "-q", "develop");
  // A run stopped in its requirements; its phases then planned by hand.
  refined(repo, "handplanned");
  const reportedAt = git(sandbox, repo, "rev-parse", "HEAD").trim();
  commit(repo, "docs/changes/handplanned", { "phase-1-part.md": "# Phase 1: Part 1\n\n## Acceptance criteria covered\nAC-X-01\n", "phase-2-part.md": "# Phase 2: Part 2\n\n## Acceptance criteria covered\nAC-X-02\n" }, "docs(handplanned): phase plan");
  // A run stopped after reporting the refinement next, whose PRD was then refined by hand: paused, and not running.
  drafted(repo, "pausedhand"); drafted(repo, "stoppedhand");
  const draftedAt = git(sandbox, repo, "rev-parse", "HEAD").trim();
  empty(repo, "docs(pausedhand): PRD refinement complete"); empty(repo, "docs(stoppedhand): PRD refinement complete");
  git(sandbox, repo, "push", "-q", "origin", "develop");
  const stopped = (name: string, pushedSha: string, next = "autonomous-prd-refinement") => record(repo, `docs/changes/${name}`, one => {
    one.startedAt = "2026-12-01T00:00:00Z"; one.settings.featureBranch = "develop";
    one.requirements = { ...newRequirements(), stages: [{ activityId: "1", key: "prd-writing-standards#1", task: "stage", ran: [{ skill: "prd-writing-standards", title: "Write the PRD" }], reaches: [], startedAt: "2026-12-01T00:00:00Z", pushedSha }],
      standing: { milestones: [], next: { skill: next, title: "Refine the PRD", kind: "requirements", reaches: ["prd_refined"] }, at: "2026-12-01T01:00:00Z" } };
  });
  const handplanned = stopped("handplanned", reportedAt, "technical-design-writing-standards");
  const pausedhand = stopped("pausedhand", draftedAt);
  const stoppedhand = stopped("stoppedhand", draftedAt);
  const probe = async (work: SavedWork): Promise<RunProbe> => work === pausedhand
    ? { state: "paused", feature: "paused", line: { working: false, held: false, paused: true, next: "Refine the PRD", following: { title: "Refine the PRD", skill: "autonomous-prd-refinement" } } }
    : { state: "not_running" };

  // While a deferred scan still reads the history, the feedback it may hold keeps the finished build from Ready to merge.
  const deferred = await scanOf(repo, { status: "read", plan: methodPlan() }, { works: [handplanned, pausedhand, stoppedhand], probe, evidence: "defer" });
  expect(lineIn(deferred.items, "wholefb")).toMatchObject({ nextStep: { state: "checking" } });
  expect(lineIn(deferred.items, "wholefb").group).not.toBe("needsYou");
  const scan = await scanOf(repo, { status: "read", plan: methodPlan() }, { works: [handplanned, pausedhand, stoppedhand], probe });
  const line = (name: string) => lineIn(scan.items, name);
  expect(line("building").nextStep).toMatchObject({ state: "known", lead: "Next session runs", skill: "assumptions-document-feedback", title: "Apply the stakeholder feedback" });
  expect(line("wholefb")).toMatchObject({ nextStep: { state: "known", skill: "assumptions-document-feedback" } });
  expect(line("wholefb").group).not.toBe("needsYou");
  expect(line("handplanned").nextStep).toMatchObject({ state: "known", skill: "implement-from-requirements", title: "Phase 1: Part 1 (1 of 2)" });
  expect(statuses(line("handplanned"))).toMatchObject({ "phase:1": "next" });
  expect(line("pausedhand").nextStep).toMatchObject({ state: "known", skill: "technical-design-writing-standards" });
  expect(line("stoppedhand").nextStep).toMatchObject({ state: "known", skill: "technical-design-writing-standards" });

  // Without the bindings, a report older than the copy read names nothing.
  const bare = methodPlan();
  delete bare.bindings;
  const unbound = await scanOf(repo, { status: "read", plan: bare }, { works: [stoppedhand], probe });
  expect(lineIn(unbound.items, "stoppedhand").nextStep).toMatchObject({ state: "unknown", detail: "The work changed after the run last reported what runs next." });
  // Nor, without the plan, does a paused run's reported next skill.
  const unavailable = await scanOf(repo, { status: "unavailable", retained: [methodPlan()] }, { works: [pausedhand], probe });
  expect(lineIn(unavailable.items, "pausedhand").nextStep).toMatchObject({ state: "unknown", detail: "The work changed after the run last reported what runs next." });
  expect(lineIn(unavailable.items, "pausedhand").nextStep).not.toHaveProperty("skill");
});

// Catches a run held at a finished step keeping its older report over work done by hand since, a stage the plan repeats always read
// as its first occurrence, and a history read that fails taken as no later step, naming a run's older report.
it("weighs a held run's report and a repeated stage against the repository, and names nothing when the history can't be read (AC-NEXT-03)", async () => {
  sandbox = createSandbox();
  const repo = createRepository(sandbox, "shop", createBareOrigin(sandbox, "shop"));
  git(sandbox, repo, "push", "-qu", "origin", "develop");
  drafted(repo, "heldhand"); drafted(repo, "unreadable");
  const draftedAt = git(sandbox, repo, "rev-parse", "HEAD").trim();
  empty(repo, "docs(heldhand): PRD refinement complete"); empty(repo, "docs(unreadable): PRD refinement complete");
  // The design refined after its overview, and changed since: the overview the plan runs again is next, not the first one.
  reviewed(repo, "redesigned");
  commit(repo, "docs/changes/redesigned", { "redesigned-technical-design-overview.html": manifested(repo, "redesigned", ["redesigned-technical-design.md"]) }, "docs(redesigned): design overview");
  empty(repo, "docs(redesigned): design refinement complete");
  commit(repo, "docs/changes/redesigned", { "redesigned-technical-design.md": "# Design, refined\n" }, "docs(redesigned): refine the design");
  git(sandbox, repo, "push", "-q", "origin", "develop");
  const stopped = (name: string) => record(repo, `docs/changes/${name}`, one => {
    one.startedAt = "2026-12-01T00:00:00Z"; one.settings.featureBranch = "develop";
    one.requirements = { ...newRequirements(), stages: [{ activityId: "1", key: "prd-writing-standards#1", task: "stage", ran: [{ skill: "prd-writing-standards", title: "Write the PRD" }], reaches: [], startedAt: "2026-12-01T00:00:00Z", pushedSha: draftedAt }],
      standing: { milestones: [], next: { skill: "autonomous-prd-refinement", title: "Refine the PRD", kind: "requirements", reaches: ["prd_refined"] }, at: "2026-12-01T01:00:00Z" } };
  });
  const heldhand = stopped("heldhand");
  const unreadable = stopped("unreadable");
  const probe = async (work: SavedWork): Promise<RunProbe> => work === heldhand
    ? { state: "working", feature: "held", line: { working: false, held: true, paused: false, next: "Refine the PRD", following: { title: "Refine the PRD", skill: "autonomous-prd-refinement" } } }
    : { state: "not_running" };
  const plan = checkingPlan();
  plan.stages.splice(6, 0, { skill: "technical-design-overview", title: "Refresh the design overview", reaches: [] });
  plan.bindings!.stages.splice(6, 0, { done: [{ fresh: "{name}-technical-design-overview.html", of: "{name}-technical-design.md" }, { commit: "design refinement complete" }], fact: "Design overview refreshed" });
  plan.bindings!.routes = plan.bindings!.routes.filter(route => !("stage" in route.target) || route.target.stage !== 6);

  const scan = await scanOf(repo, { status: "read", plan }, { works: [heldhand], probe });
  expect(lineIn(scan.items, "heldhand").state?.kind).toBe("held");
  expect(lineIn(scan.items, "heldhand").nextStep).toMatchObject({ state: "known", lead: "Next session runs", skill: "technical-design-writing-standards", title: "Write the technical design" });
  expect(lineIn(scan.items, "redesigned").nextStep).toMatchObject({ state: "known", skill: "technical-design-overview", title: "Refresh the design overview", detail: "Design refinement recorded" });
  expect(statuses(lineIn(scan.items, "redesigned"))).toMatchObject({ "requirement:technical-design-overview#2": "next" });

  // A git that can't follow the PRD's history: the run's older report names nothing, and the line says why. A later commit moves
  // the tip, so the scan reads the history again rather than the read cached above.
  empty(repo, "chore: later");
  const failing = join(sandbox.root, "git-without-history.sh");
  writeFileSync(failing, `#!/bin/sh\ncase " $* " in *" --follow "*" --name-only "*) echo "fatal: bad object" >&2; exit 128;; esac\nexec git "$@"\n`);
  chmodSync(failing, 0o755);
  const broken = await scanRepository({ git: { git: failing, env: sandbox.env }, repository: { name: "shop", path: repo }, works: [unreadable], probe: async () => ({ state: "not_running" }), method: { status: "read", plan } });
  expect(lineIn(broken.items, "unreadable").nextStep).toEqual({ state: "unknown", lead: "Next step unknown", title: "Write the PRD", detail: "Kiln couldn't read this PRD's history." });
});

// Catches a source run's report always called out of date, and a paused build line naming nothing it knows.
it("checks a source run's report against its branch, and gives a paused build line its standing when its run names nothing (AC-NEXT-07)", async () => {
  sandbox = createSandbox();
  const repo = createRepository(sandbox, "shop", createBareOrigin(sandbox, "shop"));
  commit(repo, "source-material/boxes", { "boxes-brief.md": "# Brief: Boxes\n" }, "docs(boxes): brief");
  git(sandbox, repo, "push", "-qu", "origin", "develop");
  git(sandbox, repo, "branch", "feature/boxes");
  const tip = git(sandbox, repo, "rev-parse", "HEAD").trim();
  const at = "2026-12-01T00:00:00Z";
  const source = record(repo, "source-material/boxes", one => {
    delete one.prdDirectory;
    one.origin = { kind: "brief", path: "source-material/boxes", title: "Boxes", files: [], commit: tip, committedAt: at };
    one.startedAt = at; one.setupCompletedAt = at; one.settings.featureBranch = "feature/boxes";
    one.requirements = { ...newRequirements(), stages: [{ activityId: "a1", key: "kiln:next", task: "stage", ran: [], reaches: [], pushedSha: tip, startedAt: at }],
      standing: { milestones: [], next: { skill: "prd-writing-standards", title: "Write the PRD", kind: "requirements", reaches: [] }, at } };
  });
  planned(repo, "parked", ["1", "2"]); buildPhase(repo, "parked", "1");
  git(sandbox, repo, "switch", "-q", "develop");
  const parked = record(repo, "docs/changes/parked", one => { one.startedAt = at; one.settings.featureBranch = "feature/parked"; });
  const probe = async (work: SavedWork): Promise<RunProbe> => work === parked ? { state: "paused", feature: "paused", line: { working: false, held: false, paused: true } } : { state: "not_running" };

  const scan = await scanOf(repo, { status: "unavailable", retained: [methodPlan()] }, { works: [source, parked], probe });
  expect(lineIn(scan.items, "source-material/boxes").nextStep).toMatchObject({ state: "known", skill: "prd-writing-standards" });
  expect(lineIn(scan.items, "parked").nextStep).toEqual({ state: "unknown", lead: "Next step unknown", title: "1 of 2 phases built", detail: "Its run doesn't say what it runs next." });
});

// Catches requirements steps filled by count: an overview never made drawn done, the design of a PRD built whole without one drawn
// done, and a repeated skill's later occurrence drawn done once its first ran.
it("marks each requirements step done, skipped or to come by its own record or evidence (Phase 8 of Kiln Home Next Step, AC-PATH-03, AC-PATH-05)", async () => {
  sandbox = createSandbox();
  const repo = createRepository(sandbox, "shop", createBareOrigin(sandbox, "shop"));
  git(sandbox, repo, "push", "-qu", "origin", "develop");
  // Phased and built, its design never given an overview.
  reviewed(repo, "nooverview");
  empty(repo, "docs(nooverview): design refinement complete");
  git(sandbox, repo, "push", "-q", "origin", "develop");
  planned(repo, "nooverview", ["1"]); buildPhase(repo, "nooverview", "1");
  git(sandbox, repo, "switch", "-q", "develop");
  // Sized with no split and no design: the method builds it whole next.
  refined(repo, "unsplit"); empty(repo, "docs(unsplit): sized, no phase split");
  git(sandbox, repo, "push", "-q", "origin", "develop");
  const plan = methodPlan((_, evidence) => { evidence[7] = { done: [{ commit: "no phase split" }], fact: "Sized for one session" }; });

  const scan = await scanOf(repo, { status: "read", plan });
  expect(statuses(lineIn(scan.items, "nooverview"))).toMatchObject({ "requirement:technical-design-writing-standards#1": "done", "requirement:technical-design-overview#1": "skipped", "requirement:autonomous-design-refinement#1": "done", "phase:1": "done" });
  expect(lineIn(scan.items, "nooverview").track!.flatMap(stage => stage.steps).find(step => step.key === "requirement:technical-design-overview#1")).toMatchObject({ reason: "The method doesn't run it for this PRD." });
  expect(lineIn(scan.items, "unsplit").nextStep).toMatchObject({ state: "known", title: "Build the whole PRD" });
  expect(statuses(lineIn(scan.items, "unsplit"))).toMatchObject({ "requirement:autonomous-prd-refinement#1": "done", "requirement:technical-design-writing-standards#1": "skipped", "requirement:technical-design-overview#1": "skipped", "requirement:phase-split#1": "done", build: "next" });

  // A plan that refreshes the overview after the refinement: a run that ran the first overview has the second still to come.
  const twice = methodPlan((stages, evidence) => { stages.splice(6, 0, { skill: "technical-design-overview", title: "Refresh the design overview", reaches: [] }); evidence.splice(6, 0, {}); });
  twice.bindings!.routes = [];
  drafted(repo, "refresh");
  const tip = git(sandbox, repo, "rev-parse", "HEAD").trim();
  const ranRow = (skill: string, title: string) => ({ activityId: skill, key: `${skill}#1`, task: "stage" as const, ran: [{ skill, title }], reaches: [], startedAt: "2026-12-01T00:00:00Z", pushedSha: tip });
  const refresh = record(repo, "docs/changes/refresh", one => {
    one.startedAt = "2026-12-01T00:00:00Z"; one.settings.featureBranch = "develop";
    one.requirements = { ...newRequirements(), stages: ["prd-writing-standards", "autonomous-prd-refinement", "technical-design-writing-standards", "review-technical-design", "technical-design-overview", "autonomous-design-refinement"].map(skill => ranRow(skill, skill)),
      standing: { milestones: [], next: { skill: "technical-design-overview", title: "Refresh the design overview", kind: "requirements", reaches: [] }, at: "2026-12-01T01:00:00Z" } };
  });
  const again = await scanOf(repo, { status: "read", plan: twice }, { works: [refresh] });
  expect(statuses(lineIn(again.items, "refresh"))).toMatchObject({ "requirement:technical-design-overview#1": "done", "requirement:autonomous-design-refinement#1": "done", "requirement:technical-design-overview#2": "next" });
});

// Catches a stopped run naming a phase closed by hand since, a run that pushed nothing keeping its step over history Kiln can't tie it
// to, a worktree line read from its committed tip, and a route to a stage the work went past named next (Phase 11 of Kiln Home Next Step).
it("names only a step the records say will run (Phase 11 of Kiln Home Next Step, AC-NEXT-03, AC-NEXT-07, AC-PATH-05)", async () => {
  sandbox = createSandbox();
  const repo = createRepository(sandbox, "shop", createBareOrigin(sandbox, "shop"));
  const phase = (id: string, closed: boolean) => `# Phase ${id}: Part ${id}\n\n${closed ? "**Closed:** 2026-12-01\n\n" : ""}## Acceptance criteria covered\nAC-X-0${id}\n`;
  // Its run paused before phase 2, which someone then built by hand.
  commit(repo, "docs/changes/handclosed", { "handclosed-prd.md": prd("handclosed"), "phase-1-part.md": phase("1", true), "phase-2-part.md": phase("2", true), "phase-3-part.md": phase("3", false) }, "docs(handclosed): phase plan");
  // Its run paused before phase 2, which someone then cancelled.
  commit(repo, "docs/changes/handcancelled", { "handcancelled-prd.md": prd("handcancelled"), "phase-1-part.md": phase("1", true), "phase-2-part.md": phase("2", false).replace("\n\n", "\n\n**Cancelled:** 2026-12-01\n\n"), "phase-3-part.md": phase("3", false) }, "docs(handcancelled): phase plan");
  // A refinement's state file left beside a technical design written after it: the refinement is behind the work.
  drafted(repo, "leftover");
  commit(repo, "docs/changes/leftover", { "leftover-prd-refinement-state.md": "Round 2\n" }, "docs(leftover): PRD refinement round 1");
  commit(repo, "docs/changes/leftover", { "leftover-technical-design.md": "# Design\n" }, "docs(leftover): write the technical design");
  // A run whose first stage pushed nothing.
  drafted(repo, "unpushed");
  git(sandbox, repo, "push", "-qu", "origin", "develop");
  const at = "2026-12-01T00:00:00Z";
  const started = (name: string, change: (one: ReturnType<typeof newPrdRecord>) => void = () => undefined) => record(repo, `docs/changes/${name}`, one => { one.startedAt = at; one.settings.featureBranch = "develop"; change(one); });
  const handclosed = started("handclosed");
  const handcancelled = started("handcancelled");
  const unpushed = started("unpushed", one => { one.requirements = { ...newRequirements(), stages: [{ activityId: "1", key: "autonomous-prd-refinement#1", task: "stage", expected: { skill: "autonomous-prd-refinement", title: "Refine the PRD" }, ran: [], reaches: [], startedAt: at }] }; });
  const probe = async (work: SavedWork): Promise<RunProbe> => work === handclosed || work === handcancelled
    ? { state: "working", feature: "paused", line: { working: false, held: false, paused: true, following: { title: "Phase 2", skill: "implement-from-requirements" } } }
    : { state: "not_running" };
  const scan = await scanOf(repo, { status: "read", plan: methodPlan() }, { works: [handclosed, handcancelled, unpushed], probe });
  expect(lineIn(scan.items, "handcancelled").nextStep).toMatchObject({ state: "known", lead: "Next session runs", skill: "implement-from-requirements", title: expect.stringMatching(/^Phase 3: Part 3/) });
  expect(lineIn(scan.items, "handclosed").nextStep).toMatchObject({ state: "known", lead: "Next session runs", skill: "implement-from-requirements", title: "Phase 3: Part 3 (3 of 3)" });
  expect(statuses(lineIn(scan.items, "handclosed"))).toMatchObject({ "phase:2": "done", "phase:3": "next" });
  expect(lineIn(scan.items, "leftover").nextStep).toEqual({ state: "unknown", lead: "Next step unknown", title: "Technical design draft recorded", detail: "Its records conflict: refine the PRD shows under way after write the technical design is done." });
  // Where the plan has no bindings, nothing ties the unpushed run's step to the history read.
  const bare = methodPlan();
  delete bare.bindings;
  expect(lineIn((await scanOf(repo, { status: "read", plan: bare }, { works: [unpushed] })).items, "unpushed").nextStep).toMatchObject({ state: "unknown", detail: "Nothing the run recorded ties its report to the history Kiln reads." });
  // Started at the tip read, with nothing committed since: its report still covers the work.
  const tip = git(sandbox, repo, "rev-parse", "HEAD").trim();
  const anchored = started("unpushed", one => { one.requirements = unpushed.record.requirements!; one.repositories = [{ name: "shop", kind: "prd", mainCheckoutPath: repo, github: "acme/shop", baseBranch: "develop", worktreePath: repo, runStartCommit: tip }]; });
  expect(lineIn((await scanOf(repo, { status: "read", plan: bare }, { works: [anchored] })).items, "unpushed").nextStep).toMatchObject({ state: "known", skill: "autonomous-prd-refinement" });
  empty(repo, "docs(unpushed): PRD refinement complete");
  expect(lineIn((await scanOf(repo, { status: "read", plan: bare }, { works: [anchored] })).items, "unpushed").nextStep).toMatchObject({ state: "unknown", detail: "The work changed after the run last reported what runs next." });

  // A run's worktree with a follow-on marker written but not committed: the line reads it as it is on disk.
  git(sandbox, repo, "branch", "feature/followon");
  const worktree = join(sandbox.root, "wt", "followon");
  git(sandbox, repo, "worktree", "add", "-q", worktree, "feature/followon");
  commit(worktree, "docs/changes/followon", { "followon-prd.md": prd("followon") }, "docs(followon): draft PRD");
  empty(worktree, "docs(followon): PRD refinement complete");
  writeFileSync(join(worktree, "docs/changes/followon/followon-prd.md"), `# PRD: Followon\n\n**Follow-on to:** [Returns](../returns/returns-prd.md)\n\n## Summary\n\nMore.\n`);
  const followon = record(repo, "docs/changes/followon", one => { one.startedAt = at; one.settings.featureBranch = "feature/followon"; one.settings.worktreePath = worktree; });
  expect(lineIn((await scanOf(repo, { status: "read", plan: checkingPlan() }, { works: [followon] })).items, "followon").nextStep).toMatchObject({ state: "known", skill: "stakeholder-review-package" });
});

// Catches the phase plan of a PRD built whole drawn Skipped, steps filled while their evidence is still being read, a step a run passed
// without a session drawn done, and the Source material tip that leaves out the intake record beside a brief (Phase 12 of Kiln Home Next Step).
it("draws each track step by its own evidence (Phase 12 of Kiln Home Next Step, AC-PATH-03, AC-PATH-05, AC-PATH-08)", async () => {
  sandbox = createSandbox();
  const repo = createRepository(sandbox, "shop", createBareOrigin(sandbox, "shop"));
  git(sandbox, repo, "push", "-qu", "origin", "develop");
  // Built whole by hand: its phase plan stage reads phase documents, of which there are none.
  reviewed(repo, "whole");
  git(sandbox, repo, "switch", "-q", "-c", "feature/whole");
  commit(repo, "docs/changes/whole", { "whole-prd.md": `# PRD: whole\n\n**Closed:** 2026-12-01\n\n## Summary\n\nwhole work.\n` }, "feat(whole): build the whole PRD");
  git(sandbox, repo, "switch", "-q", "develop");
  // Phased and built, its design never given an overview.
  reviewed(repo, "nooverview");
  empty(repo, "docs(nooverview): design refinement complete");
  git(sandbox, repo, "push", "-q", "origin", "develop");
  planned(repo, "nooverview", ["1"]); buildPhase(repo, "nooverview", "1");
  git(sandbox, repo, "switch", "-q", "develop");
  // A brief and an intake record side by side; and a run started from another such folder whose PRD isn't written yet.
  commit(repo, "source-material/both", { "both-brief.md": "# Brief: Both\n", "both-requirements-intake.md": "# Requirements intake: Both\n" }, "docs(both): brief and intake record");
  commit(repo, "source-material/begun", { "begun-brief.md": "# Brief: Begun\n", "begun-requirements-intake.md": "# Requirements intake: Begun\n" }, "docs(begun): brief and intake record");
  // A run that went from the design refinement to the phase plan past the stakeholder review, which it never made.
  commit(repo, "docs/changes/passing", { "passing-prd.md": prd("passing"), "passing-technical-design.md": "# Design\n" }, "docs(passing): technical design");
  git(sandbox, repo, "push", "-q", "origin", "develop");
  const tip = git(sandbox, repo, "rev-parse", "HEAD").trim();
  const at = "2026-12-01T00:00:00Z";
  const ranRow = (skill: string, milestones: string[] = []) => ({ activityId: skill, key: `${skill}#1`, task: "stage" as const, ran: [{ skill, title: skill }], reaches: [], startedAt: at, pushedSha: tip,
    report: { milestones: milestones.map(name => ({ name, by: "this_session" })) } });
  const passing = record(repo, "docs/changes/passing", one => { one.startedAt = at; one.settings.featureBranch = "develop";
    one.requirements = { ...newRequirements(), phase: "final_review", earlyReviewHeld: true,
      stages: [ranRow("prd-writing-standards"), ranRow("autonomous-prd-refinement", ["prd_refined"]), ranRow("technical-design-writing-standards"), ranRow("review-technical-design"), ranRow("technical-design-overview"),
        ranRow("autonomous-design-refinement", ["design_ready"]), ranRow("phase-split", ["requirements_finished"])],
      standing: { milestones: [{ name: "requirements_finished", by: "this_session" }], next: { skill: "implement-from-requirements", title: "Build", kind: "build", reaches: [] }, at } } as unknown as NonNullable<typeof one.requirements>; });
  // The same run whose stakeholder review Kiln made at its stop, under the plan entry's key; and one started from a brief beside an intake record.
  commit(repo, "docs/changes/madereview", { "madereview-prd.md": prd("madereview"), "madereview-technical-design.md": "# Design\n" }, "docs(madereview): technical design");
  const madeReview = record(repo, "docs/changes/madereview", one => { one.startedAt = at; one.settings.featureBranch = "develop";
    one.origin = { kind: "brief", path: "source-material/madereview", title: "Made review", files: ["source-material/madereview/madereview-brief.md", "source-material/madereview/madereview-requirements-intake.md"], commit: tip, committedAt: at };
    one.requirements = structuredClone(passing.record.requirements!);
    one.requirements.stages.splice(6, 0, { activityId: "review", key: "stakeholder-review-package#1", task: "review", ran: [], reaches: [], startedAt: at, pushedSha: tip });
  });
  const begun = record(repo, "source-material/begun", one => {
    delete one.prdDirectory;
    one.origin = { kind: "brief", path: "source-material/begun", title: "Begun", files: ["source-material/begun/begun-brief.md", "source-material/begun/begun-requirements-intake.md"], commit: tip, committedAt: at };
    one.startedAt = at; one.setupCompletedAt = at; one.settings.featureBranch = "develop";
  });
  const plan = methodPlan();

  // While the evidence is read, a step it alone could settle stays to come; once read, the overview never made is Skipped.
  const first = await scanOf(repo, { status: "read", plan }, { works: [passing, madeReview, begun], evidence: "defer" });
  expect(statuses(lineIn(first.items, "nooverview"))["requirement:technical-design-overview#1"]).toBe("to_come");
  await Promise.all(first.checks.map(check => check()));
  const scan = await scanOf(repo, { status: "read", plan }, { works: [passing, madeReview, begun], evidence: "defer" });
  expect(statuses(lineIn(scan.items, "nooverview"))["requirement:technical-design-overview#1"]).toBe("skipped");
  // The stakeholder review leaves nothing the method names to read: the work has gone past it to the phase plan, so it is done.
  expect(statuses(lineIn(scan.items, "nooverview"))["requirement:stakeholder-review-package#1"]).toBe("done");

  expect(statuses(lineIn(scan.items, "whole"))).toMatchObject({ "requirement:phase-split#1": "done", build: "done", delivery_audit: "skipped", test_audit: "skipped" });
  const passed = statuses(lineIn(scan.items, "passing"));
  expect(passed).toMatchObject({ "requirement:autonomous-design-refinement#1": "done", "requirement:stakeholder-review-package#1": "skipped", "requirement:phase-split#1": "done" });
  expect(lineIn(scan.items, "passing").track!.flatMap(stage => stage.steps).find(step => step.key === "requirement:stakeholder-review-package#1")).toMatchObject({ reason: "The method doesn't run it for this PRD." });
  expect(statuses(lineIn(scan.items, "madereview"))).toMatchObject({ "requirement:stakeholder-review-package#1": "done" });
  // Source material ready to start carries no track (Kiln Home Find Your Work AC-TRACK-01); a run started from it keeps its mark.
  expect(lineIn(scan.items, "source-material/both")).not.toHaveProperty("track");
  for (const name of ["source-material/begun", "madereview"]) expect(lineIn(scan.items, name).track![0]!.steps[0], name).toMatchObject({ status: "done", skill: "requirements-intake" });
});
