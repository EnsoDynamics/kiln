// The Models tab as a person reads it (Kiln Follow Your Run UI AC-MODELS-01, 02, 04 and 05,
// AC-DEFAULTS-01 to 03, AC-SAME-03): its groups, rows and names, one table on every page of a PRD
// and on Folder missing; a kind of work that is over; One for everything; when to use a fallback;
// and the line at the top. What each row counts as is the engine's (`models-tab.integration.test.ts`);
// pressing, and the table's shape at each width, are in `models-tab-browser.integration.test.ts`.
process.env.TZ = "America/New_York";

import { render } from "svelte/server";
import { describe, expect, it } from "vitest";
import type { RequirementsView, Snapshot } from "../../../src/engine/snapshot.js";
import { completeSnapshot, documentsFoundSnapshot, folderMissingSnapshot, handBackSnapshot, needsYouCrashedSnapshot, pausedSnapshot, RUNNING_NOW, runningSnapshot, waitingSnapshot } from "../../../src/test-support/sample-snapshots.js";
import { sampleModelsTab } from "../../../src/test-support/sample-tabs.js";
import { ROW_HELP } from "../../../src/models/model-rows.js";
import FolderSetupPanel from "../components/FolderSetupPanel.svelte";
import ModelsTable from "../components/ModelsTable.svelte";
import { tabOf, text } from "../test-support/page-parts.js";
import { renderPage } from "../test-support/render-page.js";

const config = { token: "t", base: "/customer-returns" };
const strip = (markup: string) => markup.replace(/<!--[\s\S]*?-->/g, "");
const draw = (snapshot: Snapshot, connected = true) => strip(renderPage({ snapshot, connected, now: RUNNING_NOW, config }).body);
type Options = NonNullable<Parameters<typeof sampleModelsTab>[0]>;
const modelsAt = (options: Options, snapshot = documentsFoundSnapshot()) => { snapshot.modelsTab = sampleModelsTab(options); return tabOf(draw(snapshot), "models"); };
/** Each group of the table, with its rows: the row's name and help, then each choice's place, provider and model with its effort. */
const table = (tab: string) => [...tab.matchAll(/<section class="group[^"]*" aria-label="([^"]+)" data-group[^>]*>([\s\S]*?)<\/section>/g)].map(group => ({
  group: group[1], rows: [...group[2]!.matchAll(/data-row="([^"]+)">([\s\S]*?)(?=<div class="wrap|$)/g)].map(row => ({
    row: row[1], name: text(/<span class="name[^"]*">[\s\S]*?<\/span><\/span>/.exec(row[2]!)![0]),
    cells: [...row[2]!.matchAll(/<button type="button" class="cell[^>]*>[\s\S]*?<\/button>/g)].map(cell => text(cell[0])), open: !/class="cell[^>]*\sdisabled/.test(row[2]!),
  })),
}));
const rowOf = (tab: string, key: string) => table(tab).flatMap(group => group.rows).find(row => row.row === key);
const pressed = (tab: string, label: string) => [...new RegExp(`aria-label="${label}">([\\s\\S]*?)</div>`).exec(tab)?.[1]?.matchAll(/<button[^>]*aria-pressed="(true|false)"[^>]*>([\s\S]*?)<\/button>/g) ?? []].map(match => [text(match[2]!), match[1] === "true"]);
const lineOf = (tab: string) => text(tab.slice(tab.indexOf("data-tab-line")).split(/<\/span>\s*(?:<span class="ways|<\/div>)/)[0]!.replace(/^[^>]*>/, ""));
const buttons = (tab: string) => [...tab.matchAll(/<button type="button" class="way[^>]*>([^<]*)</g)].map(match => match[1]);

const review = (kind: "early" | "final") => ({ kind, file: "docs/changes/return-labels/return-labels-stakeholder-review.html", readySince: "2026-11-27T15:00:00Z", openAssumptions: 0, freshSessionCommand: "claude" });
const requirementsAt = (state: Snapshot["feature"]["state"], change: Partial<RequirementsView> = {}) => (): Snapshot => {
  const base = runningSnapshot();
  return { ...base, feature: { ...base.feature, state }, requirements: {
    origin: { kind: "prd", path: "docs/changes/return-labels", title: "Return labels", files: ["docs/changes/return-labels/return-labels-prd.md"], commit: "b".repeat(40), committedAt: "2026-11-27T14:05:00Z" },
    plan: { status: "none", agent: "Claude Code", canReadAgain: true }, rows: [{ key: "kiln:next", title: "Next stage", state: "next" }, { key: "build", title: "Build", state: "planned" }], feedback: [], ...change,
  } };
};
const PAGES: [string, () => Snapshot][] = [
  ["before a start from finished documents", documentsFoundSnapshot],
  ["before a start from source material or a PRD already begun", requirementsAt("not_started")],
  ["at the early review", requirementsAt("early_review", { review: review("early") })],
  ["at the final review", requirementsAt("final_review", { review: review("final"), build: { refinementConfirmation: "not_needed" } })],
  ["while Kiln works", runningSnapshot],
  ["while the run is paused", pausedSnapshot],
  ["at a stop", needsYouCrashedSnapshot],
  ["while a phase waits for usage", waitingSnapshot],
  ["when a phase was handed back", () => handBackSnapshot()],
  ["at the merge", completeSnapshot],
];
const GROUPS = [
  ["Requirements", ["requirements", "refining_design"]],
  ["Building the phases", ["demanding", "standard", "mechanical"]],
  ["Checks and delivery", ["preflight", "audits", "pull_request"]],
];

describe("one table of models on every page (AC-MODELS-01, AC-SAME-03)", () => {
  it.each(PAGES)("%s", (_name, snapshotOf) => {
    const page = draw(snapshotOf());
    expect(page.match(/data-models-tab/g)).toHaveLength(1);
    const tab = tabOf(page, "models");
    expect(table(tab).map(group => [group.group, group.rows.map(row => row.row)])).toEqual(GROUPS);
    expect(pressed(tab, "How models are picked")).toEqual([["By kind of work", true], ["One for everything", false]]);
    expect(pressed(tab, "Use a fallback").map(([name]) => name)).toEqual(["Never", "Near a usage limit", "Always"]);
    expect(tab).toMatch(/<a href="\/customer-returns\/model-defaults" data-open-defaults[^>]*>Open Model defaults<\/a>/);
  });

  it("is the Folder missing page's too, inside its setup panel", () => {
    const panel = strip(render(FolderSetupPanel, { props: { snapshot: folderMissingSnapshot("merged"), now: RUNNING_NOW, config, connected: true } }).body);
    expect(table(panel).map(group => [group.group, group.rows.map(row => row.row)])).toEqual(GROUPS);
    expect(panel).toContain("data-open-defaults");
  });

  it("on Model defaults says nothing of the PRD the page was opened from (AC-MODELS-06)", () => {
    const snapshot = runningSnapshot();
    snapshot.preflight = { planned: { before: "3" } } as Snapshot["preflight"];
    const { agents, starts, table: shown } = sampleModelsTab({});
    const drawn = (planned?: true) => rowOf(strip(render(ModelsTable, { props: { table: shown!, agents, starts, snapshot, save: async () => ({ ok: true as const }), ...(planned ? { planned } : {}) } }).body), "preflight")!.name;
    expect(drawn(true)).toBe("Preflight Access check before phase 3");
    expect(drawn()).toBe(`Preflight ${ROW_HELP.preflight}`);
  });

  it("names each kind of work with what it is, and each choice by its place, provider and model with its effort", () => {
    const tab = modelsAt({});
    expect(table(tab).flatMap(group => group.rows.map(row => row.name))).toEqual([
      "Requirements stages PRD, design and both reviews", "Refining the design Until it is ready to build",
      "Demanding Hard, or costly if wrong", "Standard Most phases", "Mechanical Repeats what is already built",
      expect.stringMatching(/^Preflight Access check before /), "Audits Delivery audit and test audit", "Final pull request Opening and merging it",
    ]);
    const standard = rowOf(tab, "standard")!;
    expect(standard.open).toBe(true);
    expect(standard.cells[0]).toMatch(/^First choice Claude Code \S+ [\d.]+ (low|medium|high|extra high|max)$/);
    expect(standard.cells[1]).toMatch(/^Fallback 1 Codex .+$/);
    expect(standard.cells.at(-1)).toBe("Fallback 2 Add a fallback");
  });
});

describe("a kind of work that is over (AC-MODELS-04)", () => {
  const over = { requirements: "Done before Kiln", refining_design: "Done before Kiln", preflight: "Done" } as const;
  it("keeps its row and its choices, says so in place of what it is, and can't be changed", () => {
    const tab = modelsAt({ over });
    expect(rowOf(tab, "requirements")).toMatchObject({ name: "Requirements stages Done before Kiln", open: false });
    expect(rowOf(tab, "preflight")).toMatchObject({ name: "Preflight Done", open: false });
    // Its empty place keeps its room, and like the rest of the row can't be pressed (AC-SAME-01).
    const open = rowOf(modelsAt({}), "requirements")!;
    expect(rowOf(tab, "requirements")!.cells).toEqual(open.cells);
    expect(open.cells.at(-1)).toBe("Fallback 2 Add a fallback");
    expect(rowOf(tab, "audits")).toMatchObject({ name: "Audits Delivery audit and test audit", open: true });
  });

  it("stays in view under One for everything, and only it does", () => {
    const tab = modelsAt({ over, settings: defaults => { defaults.mode = "one_model"; } });
    expect(pressed(tab, "How models are picked")).toEqual([["By kind of work", false], ["One for everything", true]]);
    expect(table(tab).map(group => [group.group, group.rows.map(row => row.row)])).toEqual([["Requirements", ["requirements", "refining_design"]], ["Checks and delivery", ["preflight"]]]);
    expect(text(tab)).toContain("Everything still to run uses it.");
    // One model has no fallback to use.
    expect(tab).not.toContain('aria-label="Use a fallback"');
  });
});

describe("One for everything (AC-MODELS-01)", () => {
  it("is one choice of provider, model and effort in place of the table, and says what happens at a usage limit", () => {
    const tab = modelsAt({ settings: defaults => { defaults.mode = "one_model"; } });
    expect(tab).toContain("data-one-model");
    expect(table(tab)).toEqual([]);
    expect(tab).toMatch(/role="group" aria-label="One model for everything"/);
    expect(text(tab)).toContain("Every stage, phase and check runs on it. At a usage limit Kiln waits for the reset, then carries on.");
    const stops = documentsFoundSnapshot();
    stops.settings.resumeAfterUsageLimit = false;
    expect(text(modelsAt({ settings: defaults => { defaults.mode = "one_model"; } }, stops))).toContain("At a usage limit Kiln stops and shows you how to finish by hand.");
  });
});

describe("when to use a fallback (AC-MODELS-01)", () => {
  const at = (use: "never" | "threshold" | "everything") => modelsAt({ settings: defaults => { defaults.fallback.use = use; } });
  it("has one percentage for each provider the table names, only near a usage limit", () => {
    const near = at("threshold");
    expect([...near.matchAll(/data-mark="([^"]+)"/g)].map(match => match[1])).toEqual(["claude_code", "codex"]);
    expect(near.match(/<input type="number" min="1" max="100"[^>]*value="95"/g)).toHaveLength(2);
    for (const use of ["never", "everything"] as const) expect(at(use)).not.toContain("data-mark=");
    expect(pressed(at("everything"), "Use a fallback")).toEqual([["Never", false], ["Near a usage limit", false], ["Always", true]]);
  });

  it("marks the first choices as skipped while a fallback is always used", () => {
    expect(text(at("everything"))).toContain("First choice Skipped for now Fallback 1 Fallback 2");
    expect(text(at("threshold"))).not.toContain("Skipped for now");
  });
});

describe("the line at the top of the tab (AC-DEFAULTS-01, AC-DEFAULTS-02)", () => {
  it.each<[string, Options["change"], () => Snapshot, string, string[]]>([
    ["the PRD follows the defaults", { standing: "defaults" }, documentsFoundSnapshot, "These are your defaults. A change saves right away, for this PRD only.", []],
    ["it has choices of its own before a start", { standing: "own", canSave: true, canGoBack: true }, documentsFoundSnapshot, "Saved for this PRD only.", ["Save as my defaults", "Go back to my defaults"]],
    ["it has choices of its own during a run", { standing: "own", canSave: true, canGoBack: true }, runningSnapshot, "Saved for this PRD only. Kiln uses it from the next thing it starts.", ["Save as my defaults", "Go back to my defaults"]],
    ["the pull request is open", { standing: "closed" }, completeSnapshot, "What this PRD ran with. What the merge uses can still change.", []],
    ["the merge has started", { standing: "closed", mergeStarted: true }, completeSnapshot, "What this PRD ran with.", []],
  ])("when %s", (_when, change, snapshotOf, line, shown) => {
    const tab = modelsAt({ change }, snapshotOf());
    expect(lineOf(tab)).toBe(line);
    expect(buttons(tab)).toEqual(shown);
  });

  it("changes nothing while Kiln is away", () => {
    expect(tabOf(draw(documentsFoundSnapshot(), false), "models")).toMatch(/data-models-tab[^>]*><fieldset[^>]*\sdisabled/);
  });
});

describe("models that can't be read (AC-DEFAULTS-03, AC-KEEP-01)", () => {
  const PRD = "/home/sam/.kiln/prds/returns/model-settings.json"; const DEFAULTS = "/home/sam/.kiln/model-defaults.json";
  it("says why this PRD's own can't, with Go back to my defaults where that may replace them", () => {
    const broken = (canReplace: boolean) => modelsAt({ change: { table: undefined, unreadable: { source: "prd", path: PRD, reason: `Kiln can’t read this PRD’s models in ${PRD}.`, canReplace } } as Options["change"] });
    expect(broken(true)).toContain('data-unreadable="prd"');
    expect(text(broken(true))).toContain(`Kiln can’t read this PRD’s models in ${PRD}. Go back to my defaults`);
    expect(table(broken(true))).toEqual([]);
    // A file a newer Kiln wrote is never replaced.
    expect(text(broken(false))).not.toContain("Go back to my defaults");
  });

  it("sends the person to Model defaults for their own, and keeps this PRD's table where it has one", () => {
    const broken = modelsAt({ change: { unreadable: { source: "defaults", path: DEFAULTS, reason: `Kiln can’t read ${DEFAULTS}.`, canReplace: true } } });
    expect(text(broken)).toContain(`Kiln can’t read ${DEFAULTS}. To put Kiln’s own in their place, open Model defaults and press Restore Kiln’s defaults.`);
    expect(table(broken)).toHaveLength(3);
  });
});

it("says beneath its row why a choice can't be used, and not for work that is over (AC-MODELS-02)", () => {
  const settings: Options["settings"] = defaults => { defaults.rows.audits.first = { agentId: "claude_code", family: "haiku", effort: "high" }; defaults.rows.requirements.first = { agentId: "claude_code", family: "haiku", effort: "high" }; };
  const tab = modelsAt({ settings, over: { requirements: "Done" } });
  expect(tab.match(/data-problem="0"/g)).toHaveLength(1);
  expect(text(/<p class="problem[^"]*" data-problem="0">[^<]*<\/p>/.exec(tab)![0])).toMatch(/Haiku/i);
});
