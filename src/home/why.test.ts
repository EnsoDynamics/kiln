// The words of Why is this here? for each kind of line (Kiln Home Why Is This Here AC-WHY-04, AC-WHY-05) and the prompt
// it copies (AC-ASK-05, AC-ASK-06). The scan's facts for real repositories are proved in scan-why.integration.test.ts.

import { describe, expect, it } from "vitest";
import type { HomeItem } from "./scan.js";
import { changedWords, holdingPart, idleWhy, idList, notReadyWhy, readyPlannedWhy, readySourceWhy, whyFacts, whyPrompt, type IdleFacts } from "./why.js";

const idle = (change: Partial<IdleFacts> = {}): IdleFacts => ({ where: "docs/changes/returns/", branch: { name: "develop", marks: [] }, shared: "develop", prdWritten: true, leaves: [], cancelled: 0, builtWhole: false,
  nextStep: { state: "known", lead: "Next session runs", title: "Write the technical design", skill: "technical-design-writing-standards" }, roundPartWay: false, ...change });
const leaves = (closed: number, of: number) => Array.from({ length: of }, (_, i) => ({ id: String(i + 1), closed: i < closed }));

describe("an Idle line (AC-WHY-04, AC-WHY-05, the Idle rows)", () => {
  // Catches a reason that asks for a Closed line on phases that already have one, or a merge into the branch the documents are on.
  it("asks only for what is missing: the phases without a Closed line, and the merge of a branch other than the shared one", () => {
    const one = idleWhy(idle({ leaves: leaves(14, 15), nextStep: { state: "known", lead: "Next session runs", title: "Phase 15: Save (15 of 15)", skill: "implement-from-requirements" } }));
    expect(one.because).toBe("14 of 15 phases are marked built, and its next step is “Phase 15: Save (15 of 15)”.");
    expect(one.facts).toContain("Phases 1 to 14 each have a Closed line.");
    expect(one.facts).toContain("Phase 15 doesn't.");
    expect(one.move).toBe("Kiln shows it under Finished once phase 15 has a Closed line.");
    const branch = idleWhy(idle({ branch: { name: "feature/x", marks: ["not_merged", "origin_only"] }, leaves: leaves(1, 5) }));
    expect(branch.facts.slice(0, 2)).toEqual(["Its documents are in docs/changes/returns/ on feature/x, which is only on origin, not on this machine.", "feature/x isn't merged into develop."]);
    expect(branch.move).toBe("Kiln shows it under Finished once each of the 4 phases not yet marked built has a Closed line and feature/x is merged into develop.");
    const built = idleWhy(idle({ branch: { name: "feature/x", marks: ["not_merged"] }, leaves: leaves(3, 3), cancelled: 1, nextStep: { state: "known", lead: "Next step", title: "Merge feature/x into develop" } }));
    expect(built.because).toBe("Every phase is marked built, and its next step is “Merge feature/x into develop”.");
    expect(built.facts).toEqual(expect.arrayContaining(["Phases 1 to 3 each have a Closed line.", "1 phase is cancelled."]));
    expect(built.move).toBe("Kiln shows it under Finished once feature/x is merged into develop.");
  });

  it("says a PRD with no phase documents is built whole, or that nothing is built, and asks for the PRD's Closed line", () => {
    const whole = idleWhy(idle({ builtWhole: true, branch: { name: "feature/x", marks: ["not_merged"] } }));
    expect(whole.facts).toContain("The PRD has a Closed line and no phase documents: it was built whole.");
    expect(whole.move).toBe("Kiln shows it under Finished once feature/x is merged into develop.");
    const none = idleWhy(idle());
    expect(none.because).toBe("Nothing is marked built yet, and its next step is “Write the technical design”.");
    expect(none.facts).toEqual(expect.arrayContaining(["The PRD has no Closed line and no phase documents, so Kiln counts nothing as built.", "Its next step is “Write the technical design”, with technical-design-writing-standards."]));
    expect(none.move).toBe("Kiln shows it under Finished once its PRD, or each of its phases, has a Closed line.");
  });

  // Catches a paused or unreadable run explained as though nothing were running.
  it("says the state its run is in, in the line's own words, and that Kiln can't place an unreadable run", () => {
    const paused = idleWhy(idle({ state: { kind: "paused", words: "Paused in phase 3" }, leaves: leaves(2, 4) }));
    expect(paused.because).toBe("Its Kiln run is paused in phase 3.");
    expect(paused.facts).toContain("Its Kiln run: Paused in phase 3.");
    const unreadable = idleWhy(idle({ state: { kind: "unreadable", words: "Kiln can't read its state" } }));
    expect(unreadable.because).toBe("Its Kiln run is running, but Kiln can't read its state.");
    expect(unreadable.move).toBe("Kiln places it once it can read its run's state.");
    expect(idleWhy(idle({ state: { kind: "not_started", words: "Open, not started" } })).because).toBe("Its Kiln run is open, and Start hasn't been pressed.");
  });

  it("names a run from source material whose PRD isn't written yet, and a repository whose shared branch Kiln can't tell", () => {
    const run = idleWhy(idle({ prdWritten: false, startedFrom: "source-material/digest/", branch: { name: "feature/digest", marks: [] }, where: "source-material/digest/" }));
    expect(run.facts.slice(0, 3)).toEqual(["A Kiln run started from source-material/digest/ on feature/digest.", "feature/digest has no documents of it that develop lacks.", "Its PRD isn't written yet."]);
    expect(run.move).toBe("Kiln shows it under Finished once its PRD is written and built (a Closed line on the PRD or on each of its phases) and feature/digest is merged into develop.");
    const facts = idle({ branch: { name: "feature/lone", marks: [] }, noShared: true });
    delete facts.shared;
    const noShared = idleWhy(facts);
    expect(noShared.facts).toContain("Kiln can't tell the shared branch, so it can't tell whether this is merged.");
    expect(noShared.move).toContain("its branch is merged into the shared branch, once Kiln can tell it");
    expect(noShared.sharedBranch).toBeUndefined();
    // A run's base is where it merges, not a shared branch Kiln found: the prompt doesn't call it one.
    const based = idleWhy(idle({ branch: { name: "feature/lone", marks: ["not_merged"] }, shared: "trunk", noShared: true }));
    expect(based.facts).toEqual(expect.arrayContaining(["Kiln can't tell the repository's shared branch; its run merges into trunk.", "feature/lone isn't merged into trunk."]));
    expect(based.sharedBranch).toBeUndefined();
  });
});

it("keeps what holds a Not ready yet line from its next step, and moves it in its own names (AC-WHY-04, AC-WHY-05, Not ready yet rows)", () => {
  expect(holdingPart("Kiln can't tell the shared branch. Run git remote set-head origin --auto, and this is placed.")).toBe("Kiln can't tell the shared branch.");
  expect(holdingPart("Its intake record isn't committed on develop, only on feature/x. Commit source-material/x/x-requirements-intake.md there and it moves up.")).toBe("Its intake record isn't committed on develop, only on feature/x.");
  const list = notReadyWhy({ where: "docs/initiatives/loyalty/", sentence: "The list can't be read. Its planned PRDs appear once it is.", held: ["Its list can't be read."], move: "Kiln shows its planned PRDs once it can be read." });
  expect([list.because, list.move, list.facts]).toEqual(["The list can't be read.", "Kiln shows its planned PRDs once it can be read.", ["It's in docs/initiatives/loyalty/.", "Its list can't be read."]]);
});

it("says phase ids as a reader would", () => {
  expect([idList(["1", "2", "3", "4"]), idList(["1", "2"]), idList(["2a", "2b", "3"]), idList(["1", "3", "4"]), idList(["7"])]).toEqual(["1 to 4", "1 and 2", "2a, 2b and 3", "1, 3 and 4", "7"]);
});

it("says the local shared branch is behind, not missing, when only origin's copy holds the documents", () => {
  const behind = idleWhy(idle({ branch: { name: "develop", marks: ["origin_only"] } }));
  expect(behind.facts[0]).toBe("Its documents are in docs/changes/returns/ on origin's develop, and your local develop doesn't have them yet.");
  const prompt = whyPrompt({ item: { title: "Returns", repository: "shop", checkout: "/x/shop", where: "docs/changes/returns/", branch: { name: "develop", marks: ["origin_only"] } }, why: behind, group: "Idle", facts: [], version: "1.5.1" });
  expect(prompt).toContain("Branch: develop (the shared branch, only origin's copy has it; the local one is behind)");
});

it("looks for no folder for a planned row whose entry names no PRD directory (AC-WHY-04, AC-WHY-05, the planned PRD rows)", () => {
  const why = readyPlannedWhy({ list: "docs/initiatives/shop/shop-initiative-prds.md", row: "Tiers", directory: "tiers", shared: "develop", fromLine: false });
  expect(why.facts[1]).toBe("Its entry in the initiative names no PRD directory, so Kiln looks for no PRD folder written from it.");
  expect(why.move).toBe("Kiln stops showing it here once its row in docs/initiatives/shop/shop-initiative-prds.md is no longer marked planned, or a Kiln run starts from it.");
});

it("says an intake record is ready the way the PRD's Ready to start row does (AC-WHY-04, AC-WHY-05)", () => {
  expect(readySourceWhy({ kind: "intake", where: "source-material/locator/", folder: "locator", shared: "develop" })).toEqual({ because: "Kiln found an intake record, and no PRD written from it.",
    facts: ["An intake record is in source-material/locator/ on develop.", "No PRD, change or initiative folder is named locator, on any branch.", "No Kiln run started from this intake record."],
    move: "Kiln stops showing it here once a PRD, change or initiative folder named locator is on any branch, or a Kiln run starts from it.", sharedBranch: "develop" });
});

it("says how long ago the documents changed as a sentence would", () => {
  const now = new Date("2026-12-11T12:00:00Z");
  const before = (minutes: number) => new Date(now.getTime() - minutes * 60_000).toISOString();
  expect([before(0.5), before(1), before(45), before(9 * 60), before(3 * 24 * 60), before(28 * 24 * 60)].map(iso => changedWords(iso, now)))
    .toEqual(["just now", "1 minute ago", "45 minutes ago", "9 hours ago", "3 days ago", "4 weeks ago"]);
});

describe("the prompt (AC-ASK-05, AC-ASK-06)", () => {
  const item: Pick<HomeItem, "title" | "repository" | "checkout" | "where" | "branch" | "nextStep"> = { title: "Kiln delivery check recovery", repository: "kiln", checkout: "/work/kiln", where: "docs/changes/kiln-delivery-check-recovery/",
    branch: { name: "feature/delivery-matcher-correction", marks: ["not_merged"] }, nextStep: { state: "known", lead: "Next session runs", title: "Stakeholder review package", skill: "stakeholder-review-package" } };
  const why = idleWhy(idle({ where: item.where, branch: item.branch!, nextStep: item.nextStep!, lastChanged: "2026-11-10T00:00:00Z" }));
  const facts = whyFacts(why, "4 weeks ago");
  const prompt = whyPrompt({ item, why, group: "Idle", facts, version: "1.5.1" });

  // Catches a prompt that lets the agent change things before the person agrees, leaves out what the panel says, or depends on Kiln's own source.
  it("opens with the user's doubt and a hold on changes, gives the line, the panel's reason, and asks for a read-only check first", () => {
    const lines = prompt.split("\n");
    expect(lines[0]).toBe("Kiln's home screen shows this line under Idle, and I think the work may already be done or further along. Find out where it really stands. Change nothing until I say so.");
    expect(lines.slice(2, 9)).toEqual([
      "Line: Kiln delivery check recovery",
      "Placed by: Kiln 1.5.1",
      "Repository: kiln, at /work/kiln (shared branch develop)",
      "Kiln shows it under: Idle",
      "Kiln's next step for it: stakeholder-review-package (Stakeholder review package)",
      "Documents: docs/changes/kiln-delivery-check-recovery/",
      "Branch: feature/delivery-matcher-correction (not merged into develop)",
    ]);
    expect(prompt).toContain(`Why Kiln shows it there: ${why.because}\n${facts.map(fact => `- ${fact}`).join("\n")}\nWhat would move it: ${why.move}`);
    expect(facts.at(-1)).toBe("Its documents last changed 4 weeks ago.");
    const asks = prompt.slice(prompt.indexOf("What I need:"));
    expect(asks).toMatch(/^What I need:\n1\. Read only, first\. Check the documents, the git history and every branch, local and on origin, to see whether this work was already written, built or merged, under this name or another\.\n2\. Tell me in a few lines where it really stands and whether Kiln has it right\.\n3\. If Kiln has it wrong, say what in the repository would make Kiln show it correctly, following the Enso Method's own conventions\. Change, commit, merge or delete nothing until I say so\.$/);
    // It stands on its own: no skill to install, no Kiln source to read, no address of Kiln's.
    expect(prompt).not.toMatch(/\bskills?\b|src\/|https?:\/\/|install/i);
  });

  it("says when Kiln can't tell the shared branch, and gives a branch's marks", () => {
    const lone = whyPrompt({ item: { ...item, branch: { name: "develop", marks: ["not_committed"] } }, why: { because: why.because, facts: why.facts, move: why.move }, group: "Not ready yet", facts: [], version: "1.5.1" });
    expect(lone).toContain("Repository: kiln, at /work/kiln (Kiln can't tell its shared branch)");
    expect(lone).toContain("Branch: develop (not committed)");
    const shared = whyPrompt({ item: { ...item, branch: { name: "develop", marks: [] } }, why, group: "Ready to start", facts: [], version: "1.5.1" });
    expect(shared).toContain("Branch: develop (the shared branch)");
  });
});
