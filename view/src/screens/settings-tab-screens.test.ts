// The Settings tab as a person reads it (Kiln Follow Your Run UI AC-SETTINGS-01 to 04,
// AC-DEFAULTS-01, 02 and 04, AC-SAME-03, AC-KEEP-01): one order of rows at every kind of start, at
// both reviews, while Kiln works and once delivered; each row before and after its moment; the line
// at the top with its buttons; and the figures beside each number of phases at once. Which row is
// open when is the engine's (`src/engine/setting-rows.test.ts`); what pressing each does is in
// `settings-tab-browser.integration.test.ts`.
process.env.TZ = "America/New_York";

import { describe, expect, it } from "vitest";
import type { SettingMoments, SettingValues } from "../../../src/engine/setting-rows.js";
import type { RequirementsView, Snapshot } from "../../../src/engine/snapshot.js";
import { completeSnapshot, documentsFoundRepositoriesSnapshot, documentsFoundSnapshot, needsYouMessageSnapshot, pausedSnapshot, RUNNING_NOW, runningRepositoriesSnapshot, runningSnapshot } from "../../../src/test-support/sample-snapshots.js";
import { sampleSettingsRows } from "../../../src/test-support/sample-tabs.js";
import { settingRow, tabOf, text } from "../test-support/page-parts.js";
import { renderPage } from "../test-support/render-page.js";

const draw = (snapshot: Snapshot, connected = true) => renderPage({ snapshot, connected, now: RUNNING_NOW, config: { token: "t", base: "" } }).body.replace(/<!--[\s\S]*?-->/g, "");
const rowsAt = (snapshot: Snapshot, moments: Partial<SettingMoments>, values: Partial<SettingValues> = {}, change: Partial<Snapshot["settingsRows"]> = {}) => { snapshot.settingsRows = sampleSettingsRows(moments, values, change); return snapshot; };
const reasonOf = (page: string, key: string) => text(settingRow(page, key).match(/<span class="fixed[^"]*" data-fixed[^>]*>[\s\S]*?(?=<\/span>\s*(?:<\/span>|<\/div>|<!--|$))/)?.[0] ?? "");
const lineOf = (page: string) => text(/<span class="line[^"]*" role="status" data-tab-line[\s\S]*?<\/span><\/span>|<span class="line[^"]*" role="status" data-tab-line[\s\S]*?<\/span>/.exec(tabOf(page, "settings"))?.[0] ?? "");
const buttons = (page: string) => [...tabOf(page, "settings").matchAll(/<button type="button" class="way[^>]*>([^<]*)</g)].map(match => match[1]);

const requirements = (review?: "early" | "final"): RequirementsView => ({
  origin: { kind: "prd", path: "docs/changes/return-labels", title: "Return labels", files: ["docs/changes/return-labels/return-labels-prd.md"], commit: "b".repeat(40), committedAt: "2026-11-27T14:05:00Z" },
  plan: { status: "none", agent: "Claude Code", canReadAgain: true },
  rows: [{ key: "kiln:next", title: "Next stage", state: "next" }], feedback: [],
  ...(review ? { review: { kind: review, file: "docs/changes/return-labels/return-labels-stakeholder-review.html", readySince: "2026-11-27T15:00:00Z", openAssumptions: 0, freshSessionCommand: "claude" }, build: { refinementConfirmation: "not_needed" as const } } : {}),
});
const requirementsAt = (state: Snapshot["feature"]["state"], moments: Partial<SettingMoments>, review?: "early" | "final") => { const base = runningSnapshot(); return rowsAt({ ...base, feature: { ...base.feature, state }, requirements: requirements(review) }, moments); };
const AHEAD = { refined: false, early: "ahead", final: "ahead" } as const;

/** Every row the tab has, by key and name, in the PRD's order. */
const ROWS = [["early_review", "Early stakeholder review"], ["final_review", "Final stakeholder review"], ["pull_request", "Final pull request"], ["phases_at_once", "How many phases to build at once"], ["extra_steps", "Extra steps in each phase"], ["early_merges", "Allow early merges"], ["delivery_audit_loops", "Max delivery audit loops"], ["test_audit_loops", "Max test audit loops"], ["resume_after_usage_limit", "Resume after a usage limit"], ["keep_awake", "Keep this computer awake"], ["branch", "Branch"]] as const;

const PAGES: [string, () => Snapshot][] = [
  ["before a start from finished documents", documentsFoundSnapshot],
  ["before a start with several repositories", documentsFoundRepositoriesSnapshot],
  ["before a start from source material or a PRD already begun", () => requirementsAt("not_started", { requirements: AHEAD })],
  ["at the early review", () => requirementsAt("early_review", { requirements: { refined: true, early: "here", final: "ahead" }, runStarted: true }, "early")],
  ["at the final review", () => requirementsAt("final_review", { requirements: { refined: true, early: "passed", final: "here" }, runStarted: true }, "final")],
  ["while Kiln works", runningSnapshot],
  ["while the run is paused", pausedSnapshot],
  ["at a stop", needsYouMessageSnapshot],
  ["while Kiln works in several repositories", runningRepositoriesSnapshot],
  ["at the merge", () => rowsAt(completeSnapshot(), { runStarted: true, buildOver: true, pullRequestOpen: true })],
  ["once merged", () => rowsAt(completeSnapshot(), { runStarted: true, buildOver: true, pullRequestOpen: true, mergeStarted: true, merged: true })],
];

describe("every setting has its own row, in one order on every page (AC-SETTINGS-01, AC-SAME-03)", () => {
  it.each(PAGES)("%s", (_name, snapshotOf) => {
    const page = tabOf(draw(snapshotOf()), "settings");
    expect([...page.matchAll(/data-setting="([^"]+)"/g)].map(match => match[1])).toEqual(ROWS.map(([key]) => key));
    const words = text(page);
    let from = 0;
    for (const [, name] of ROWS) { const at = words.indexOf(name, from); expect(at, name).toBeGreaterThanOrEqual(from); from = at; }
    // Nothing is folded away, and what a row says it does is never hidden.
    expect(page.replace(/<details class="merge-details[\s\S]*?<\/details>/g, "")).not.toContain("<details");
  });

  it("leaves Keep this computer awake off a cloud server", () => {
    const page = draw(rowsAt(documentsFoundSnapshot(), { cloud: true }));
    expect(settingRow(page, "keep_awake")).toBe("");
    expect(settingRow(page, "resume_after_usage_limit")).not.toBe("");
  });
});

describe("a row before and after its moment (AC-SETTINGS-01)", () => {
  const RUN = { runStarted: true } as const;
  const cases: [key: string, before: Partial<SettingMoments>, after: Partial<SettingMoments>, reason: string][] = [
    ["early_review", { requirements: AHEAD }, { requirements: { refined: true, early: "here", final: "ahead" } }, "Waiting for you now"],
    ["early_review", { requirements: AHEAD }, { requirements: { refined: true, early: "passed", final: "ahead" } }, "Done"],
    ["early_review", { requirements: AHEAD }, { requirements: { before: true } }, "Done before Kiln"],
    ["pull_request", RUN, { ...RUN, buildOver: true, pullRequestOpen: true }, "Waiting for you now"],
    ["phases_at_once", RUN, { ...RUN, buildOver: true }, "Done"],
    ["extra_steps", RUN, { ...RUN, buildOver: true }, "Done"],
    ["early_merges", RUN, { ...RUN, buildOver: true }, "Done"],
    ["delivery_audit_loops", RUN, { ...RUN, buildOver: true }, "Done"],
    ["test_audit_loops", RUN, { ...RUN, buildOver: true }, "Done"],
    ["resume_after_usage_limit", { ...RUN, buildOver: true, pullRequestOpen: true }, { ...RUN, buildOver: true, pullRequestOpen: true, mergeStarted: true }, "Set when the merge started"],
    ["keep_awake", { ...RUN, buildOver: true, pullRequestOpen: true }, { ...RUN, buildOver: true, pullRequestOpen: true, mergeStarted: true }, "Set when the merge started"],
    ["branch", {}, RUN, "Set when the run started"],
  ];
  it.each(cases)("%s can be changed, then stays in its place and says why (%#)", (key, before, after, reason) => {
    const open = draw(rowsAt(runningSnapshot(), before));
    const closed = draw(rowsAt(runningSnapshot(), after));
    expect(settingRow(open, key)).toContain('data-can-change="true"');
    expect(settingRow(open, key)).not.toContain("data-fixed");
    expect(settingRow(closed, key)).toContain('data-can-change="false"');
    expect(reasonOf(closed, key)).toBe(reason);
    // Every control still drawn is off.
    for (const control of settingRow(closed, key).match(/<(button|input|select)\b[^>]*>/g) ?? []) if (!control.includes('class="info')) expect(control).toMatch(/\sdisabled/);
  });

  it("describes the pull request the new phases will open, not the finished run's merge that Kiln left to the person", () => {
    const at = (newPhases?: true, workingAgain?: true) => {
      const snapshot = rowsAt(completeSnapshot(), { ...RUN, buildOver: true, pullRequestOpen: true, ...(newPhases ? { mergeStarted: true, merged: true, newPhases: "offered" } : {}) }, { autoMerge: true }, newPhases ? { newPhases } : {});
      if (workingAgain) snapshot.feature.workingAgain = true;
      snapshot.afterDelivery = { pullRequests: [], waiting: !newPhases, offer: newPhases ? { kind: "all_merged", available: false } : { kind: "merge", available: true }, autoMerge: { outcome: "held", at: "2026-11-27T15:00:00Z" } } as unknown as Snapshot["afterDelivery"];
      return text(settingRow(draw(snapshot), "pull_request"));
    };
    expect(at()).toContain("the last audit reported a critical finding");
    expect(at(true)).not.toContain("critical finding");
    // Nor does it say what an earlier finish decided once the run is working again (AC-MERGE-02).
    expect(at(undefined, true)).not.toContain("critical finding");
    expect(at(true)).toContain("once its checks pass");
  });

  it("says where the merge is once the person has nothing left to press (AC-SETTINGS-01)", () => {
    const at = (offer: string, moments: Partial<SettingMoments>, change: Partial<Snapshot> = {}) => {
      const snapshot = Object.assign(rowsAt(completeSnapshot(), { ...RUN, buildOver: true, pullRequestOpen: true, ...moments }), change);
      snapshot.afterDelivery = { pullRequests: offer === "all_merged" ? snapshot.pullRequests!.map(pull => ({ ...pull, state: "merged" })) : [], waiting: offer === "merge", offer: { kind: offer, available: true } } as unknown as Snapshot["afterDelivery"];
      return text(settingRow(draw(snapshot), "pull_request"));
    };
    expect(at("merge", {})).toContain("when you press Merge");
    expect(at("merge", { mergeStarted: true })).toContain("Kiln has started merging it into");
    expect(at("all_merged", { mergeStarted: true, merged: true })).toContain("Merged into");
    expect(at("nothing", { mergeStarted: true, merged: true }, { pullRequests: [] })).toContain("This run has no pull request to merge.");
  });

  it("names for early merges only the repositories set up by then, though Merge automatically reaches the others too (AC-SETTINGS-04)", () => {
    const branch = (label: string, more: object = {}) => ({ label, target: { repository: `github.com/acme/${label}`, baseBranch: label === "shop" ? "develop" : "main" }, covered: false, setUp: false, ...more });
    const page = draw(rowsAt(runningSnapshot(), RUN, { autoMerge: true, earlyMerges: true }, { mergeBranches: [branch("shop", { setUp: true, covered: true }), branch("payments", { automaticOnly: true })] }));
    expect(text(settingRow(page, "pull_request"))).toContain("develop in shop and main in payments");
    expect(text(settingRow(page, "early_merges"))).toContain("Merge into develop during the build");
    expect(page).not.toContain("data-early-uncovered");
  });

  it("says under Final pull request which base branch change put Kiln back to waiting (Kiln Start the Build Repositories AC-MERGE-02)", () => {
    const after = (endedBy: { label?: string; branch: string }) => { const snapshot = rowsAt(documentsFoundSnapshot(), {}); snapshot.settingsRows.rows.find(row => row.key === "pull_request")!.endedBy = endedBy; return text(tabOf(draw(snapshot), "settings")); };
    expect(after({ branch: "main" })).toContain("This PRD now merges into main, so Kiln is back to waiting for you. Choose Merge automatically again if it may merge there too.");
    expect(after({ label: "loyalty-api", branch: "main" })).toContain("loyalty-api now merges into main, so Kiln is back to waiting for you.");
  });

  it("has nothing to choose for the final stakeholder review, which always waits", () => {
    const row = settingRow(draw(rowsAt(documentsFoundSnapshot(), { requirements: AHEAD })), "final_review");
    expect(text(row)).toBe("Final stakeholder review Once the phases are planned, before anything is built Always waits for you");
    expect(row).not.toMatch(/<(button|input|select)\b/);
  });

  it("keeps the Branch choices a failed Start had already settled in their place, each saying why it can't change", () => {
    const snapshot = rowsAt(documentsFoundSnapshot(), { branchFixed: "names" });
    snapshot.documents!.start = { from: "new", branches: ["develop"], repositories: [], problems: [], stamp: "s" } as unknown as NonNullable<NonNullable<Snapshot["documents"]>["start"]>;
    snapshot.settings.fixed = { ...snapshot.settings.fixed, featureBranch: true, workspaceFolder: true };
    const row = settingRow(draw(snapshot), "branch");
    expect(text(/<div class="on[^>]*data-work-on[\s\S]*?<\/div>/.exec(row)![0])).toContain("Work on A new branch A branch that exists");
    for (const button of row.match(/<button[^>]*data-value="(?:new|existing)"[^>]*>/g)!) expect(button).toMatch(/\sdisabled/);
    expect([...row.matchAll(/data-(?:folder-)?fixed[^>]*>([^<]*)</g)].map(match => match[1])).toEqual(["Set when Kiln made the branch", "Set when Kiln made the branch"]);
  });

  it("changes nothing while Kiln is away", () => {
    expect(tabOf(draw(documentsFoundSnapshot(), false), "settings")).toMatch(/data-settings-tab[^>]*><fieldset[^>]*\sdisabled/);
  });
});

describe("what a row offers (AC-SETTINGS-01)", () => {
  const page = draw(rowsAt(documentsFoundSnapshot(), { requirements: AHEAD }, { phasesRun: { choice: "in_parallel", atMost: 2 }, auditLoops: { deliveryLimit: 1, testLimit: 0 }, resumeAfterUsageLimit: false }));
  const pressed = (key: string) => [...settingRow(page, key).matchAll(/<button[^>]*aria-pressed="(true|false)"[^>]*>([\s\S]*?)<\/button>/g)].map(match => [text(match[2]!), match[1]]);
  it("gives each review and the pull request its two choices, the switches on or off, and the audits a number", () => {
    expect(pressed("early_review")).toEqual([["Wait for me", "true"], ["Carry on without me", "false"]]);
    expect(pressed("pull_request")).toEqual([["Wait for me", "true"], ["Merge automatically", "false"]]);
    expect(settingRow(page, "resume_after_usage_limit")).toMatch(/role="switch" aria-label="Resume after a usage limit" aria-checked="false"/);
    expect(settingRow(page, "keep_awake")).toMatch(/role="switch" aria-label="Keep this computer awake" aria-checked="true"/);
    // At 0 there is no fewer to press.
    expect(settingRow(page, "test_audit_loops")).toMatch(/aria-label="Fewer test audit loops"[^>]*\sdisabled/);
    expect(settingRow(page, "delivery_audit_loops")).not.toMatch(/aria-label="Fewer delivery audit loops"[^>]*\sdisabled/);
  });

  it("won't take an audit's limit below the loops already run", () => {
    const run = draw(rowsAt(runningSnapshot(), { runStarted: true, loopFloor: { delivery: 2, test: 0 } }, { auditLoops: { deliveryLimit: 2, testLimit: 2 } }));
    expect(settingRow(run, "delivery_audit_loops")).toMatch(/aria-label="Fewer delivery audit loops"[^>]*\sdisabled/);
    expect(settingRow(run, "test_audit_loops")).not.toMatch(/aria-label="Fewer test audit loops"[^>]*\sdisabled/);
  });

  it("names the settings no default holds, each with how every new PRD starts (AC-DEFAULTS-04)", () => {
    expect(text(settingRow(page, "pull_request"))).toContain("Every new PRD starts with Wait for me");
    expect(text(settingRow(page, "extra_steps"))).toContain("Every new PRD starts with all three on");
    expect(text(settingRow(page, "early_merges"))).toContain("Off on every new PRD");
    expect(text(settingRow(page, "test_audit_loops"))).toContain("Every new PRD starts with 4");
    expect(text(settingRow(page, "delivery_audit_loops"))).not.toContain("Every new PRD starts with");
  });

  it("names the phases at which the run would stop while early merges are off (Kiln Build Preflight AC-ATTEND-05, AC-KEEP-01)", () => {
    const stopping = (values: Partial<SettingValues>, covered = false) => { const snapshot = rowsAt(documentsFoundSnapshot(), {}, values); snapshot.settingsRows = { ...snapshot.settingsRows, mergeBranches: snapshot.settingsRows.mergeBranches.map(one => ({ ...one, covered })) }; snapshot.documents!.plan!.phases = snapshot.documents!.plan!.phases.map(phase => phase.id === "3" ? { ...phase, earlyMerge: "develop, for AC-RET-04" } : phase); return settingRow(draw(snapshot), "early_merges"); };
    expect(text(stopping({}))).toContain("The run will stop at Phase 3. It merges into develop early. Turn on Allow early merges to keep it going.");
    expect(stopping({ earlyMerges: true }, true)).not.toContain("data-early-stops");
    // On, but not for this phase's branch (AC-START-04).
    expect(text(stopping({ earlyMerges: true }))).toContain("The run will stop at Phase 3. It merges into develop early. Allow early merges there too to keep it going.");
  });
});

describe("the button over the cards for how many phases build at once (AC-PARALLEL-01)", () => {
  const states: [string, () => Snapshot, boolean][] = [
    ["a requirements stage at work", () => requirementsAt("implementing", { requirements: AHEAD, runStarted: true }), true],
    ["a phase at work", runningSnapshot, true],
    ["a paused run", pausedSnapshot, true],
    ["a stop", needsYouMessageSnapshot, true],
    ["a stop before the PRD is written", () => { const snapshot = requirementsAt("needs_you", { requirements: AHEAD, runStarted: true }); snapshot.requirements!.beforePrd = { skill: "initiative-breakdown" } as unknown as NonNullable<RequirementsView["beforePrd"]>; return snapshot; }, true],
    ["the build over and the pull request being opened", () => rowsAt(runningSnapshot(), { runStarted: true, buildOver: true }), false],
    ["a delivered run", completeSnapshot, false],
    ["a PRD not started yet", documentsFoundSnapshot, false],
  ];
  it.each(states)("%s", (_name, snapshotOf, shown) => {
    const button = /<button[^>]*data-at-once-button[^>]*>([\s\S]*?)<\/button>/.exec(draw(snapshotOf()));
    expect(!!button).toBe(shown);
    if (shown) expect(text(button![1]!)).toBe("One phase at a time");
  });
});

describe("the choice of how many phases to build at once (AC-SETTINGS-02, AC-SETTINGS-03)", () => {
  const at = (snapshot: Snapshot) => settingRow(draw(snapshot), "phases_at_once");
  const cards = (row: string) => [...row.matchAll(/<button type="button"[^>]*data-value="(\d)"[^>]*>([\s\S]*?)<\/button>/g)].map(match => text(match[2]!));

  it("gives each number its time and its tokens for this plan, the phases that would run together, and what isn't counted", () => {
    const snapshot = rowsAt(documentsFoundSnapshot(), {}, { phasesRun: { choice: "in_parallel", atMost: 2 } });
    snapshot.estimates = { basis: "not_started", carryingOn: [], 2: { groups: [["1"], ["2a", "3"], ["4"]], time: "A quarter less", tokenIncrease: 4 }, 3: { groups: [["1"], ["2a", "3"], ["4"]], time: "No change", tokenIncrease: 0 } } as unknown as Snapshot["estimates"];
    const row = at(snapshot);
    expect(cards(row)).toEqual(["One at a time One after another No extra tokens", "Up to 2 at once A quarter less time About 4% more tokens", "Up to 3 at once No change No extra tokens"]);
    expect(row).toContain('role="img" aria-label="phase 1, then phases 2a and 3 together, then phase 4"');
    expect(text(row)).toContain("Worked out from this plan. The audits and the merge aren’t counted. More at once also reaches a usage limit sooner.");
    // One at a time has nothing to draw.
    snapshot.settingsRows = sampleSettingsRows();
    expect(at(snapshot)).not.toContain("data-rounds");
  });

  it("says the most each number can do before the phases are planned, and from what", () => {
    const snapshot = requirementsAt("not_started", { requirements: AHEAD });
    snapshot.settingsRows = sampleSettingsRows({ requirements: AHEAD }, { phasesRun: { choice: "in_parallel", atMost: 3 } });
    snapshot.estimates = { basis: "at_best", carryingOn: [], 2: { groups: [["1", "2"], ["3", "4"], ["5", "6"]], time: "Half the time", tokenIncrease: 6 }, 3: { groups: [["1", "2", "3"], ["4", "5", "6"]], time: "A third of the time", tokenIncrease: 8 } } as unknown as Snapshot["estimates"];
    const row = at(snapshot);
    expect(cards(row)).toEqual(["One at a time One after another No extra tokens", "Up to 2 at once As little as half the time Up to 6% more tokens", "Up to 3 at once As little as a third of the time Up to 8% more tokens"]);
    expect(text(row)).toContain("At best, in a plan of six phases that can all run together. Many plans can’t run any together. The audits and the merge aren’t counted. This PRD’s own figures show here once its phases are planned.");
    expect(row).not.toContain("data-rounds");
  });
});

describe("the line at the top of the tab (AC-DEFAULTS-01, AC-DEFAULTS-02)", () => {
  const DEFAULTS = "These are your defaults. A change saves right away, for this PRD only.";
  const OVER = { runStarted: true, buildOver: true, pullRequestOpen: true } as const;
  it.each<[string, Partial<SettingMoments>, Partial<SettingValues>, string, string[]]>([
    ["nothing differs from how every new PRD starts", {}, {}, DEFAULTS, []],
    ["something that can be saved does", { runStarted: true }, { resumeAfterUsageLimit: false }, "Saved for this PRD only.", ["Save as my defaults", "Go back to my defaults"]],
    ["only a setting no default holds does", {}, { stepsOff: ["refactor_pass"] }, "Saved for this PRD only.", []],
    ["the pull request is open", OVER, { keepAwake: false }, "What this PRD ran with. What the merge uses can still change.", []],
    ["the merge has started", { ...OVER, mergeStarted: true }, {}, "What this PRD ran with.", []],
    ["new phases are offered", { ...OVER, mergeStarted: true, merged: true, newPhases: "offered" }, { keepAwake: false }, "Saved for this PRD only.", ["Save as my defaults", "Go back to my defaults"]],
  ])("when %s", (_when, moments, values, line, shown) => {
    const page = draw(rowsAt(moments.pullRequestOpen ? completeSnapshot() : runningSnapshot(), moments, values));
    expect(lineOf(page)).toBe(line);
    expect(buttons(page)).toEqual(shown);
  });

  it("says why the saved settings can't be read, where the file is, and the way back it allows", () => {
    const path = "/home/sam/.kiln/settings-defaults.json";
    const tab = (canReplace: boolean) => { const page = tabOf(draw(rowsAt(documentsFoundSnapshot(), {}, {}, { unreadable: { path, reason: canReplace ? "It isn’t valid JSON." : "A newer Kiln wrote it.", canReplace, holdsStart: true } })), "settings"); return text(page.slice(page.indexOf("data-unreadable-settings")).split("</div>")[0]!.slice(page.indexOf(">"))); };
    expect(tab(true)).toContain(`${path} Until it can be read, this PRD shows Kiln’s own settings and can’t start on them. Replace it with Kiln’s settings`);
    expect(tab(false)).toContain(path);
    expect(tab(false)).not.toContain("Replace it");
    // The tab isn't said to be the person's defaults over the box that says it isn't; what a person chose on this PRD still is.
    const line = (values: Partial<SettingValues>) => lineOf(draw(rowsAt(documentsFoundSnapshot(), {}, values, { unreadable: { path, reason: "It isn’t valid JSON.", canReplace: true, holdsStart: true } })));
    expect(line({})).toBe("");
    expect(line({ keepAwake: false })).toBe("Saved for this PRD only.");
  });
});
