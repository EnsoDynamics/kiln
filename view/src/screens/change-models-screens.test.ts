// Change on the plan's rows (Kiln Phase Model Tiers AC-PICK-03, AC-OTHER-01, AC-DEFAULT-02; Kiln
// Accounts and Usage AC-MODELS-03; Kiln Follow Your Run UI AC-PLAN-02): a row that hasn't started
// offers Change, an audit's row too; one changed there is marked Changed by you; a started or
// finished one keeps what it runs on without Change; and a row whose Change is unavailable says
// why. What the editor does is in `change-models-browser.integration.test.ts`.
process.env.TZ = "America/New_York";

import { describe, expect, it } from "vitest";
import type { ModelView } from "../../../src/engine/activity-models.js";
import type { PhaseView, Snapshot } from "../../../src/engine/snapshot.js";
import { phases, requirements, stages } from "../../../src/test-support/run-states.js";
import { completeSnapshot, needsYouCrashedSnapshot, RUNNING_NOW, runningSnapshot, USAGE_LIMIT_NOW, waitingSnapshot } from "../../../src/test-support/sample-snapshots.js";
import { effortWord, rowEditorAgents, startingEffort } from "../lib/models.js";
import { modelDefaultsPath, routeOf } from "../lib/router.svelte.js";
import { modelNotes, planRow, runsOn, tabOf } from "../test-support/page-parts.js";
import { renderPage } from "../test-support/render-page.js";

const strip = (markup: string) => markup.replace(/<!--[\s\S]*?-->/g, "");
const text = (markup: string) => markup.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/\s+/g, " ").trim();
const running = (snapshot: Snapshot) => strip(renderPage({ snapshot, connected: true, now: RUNNING_NOW, lastSeenAt: RUNNING_NOW }).body);
const choice = (modelName: string, effort: string) => ({ agentId: "claude_code" as const, agent: "Claude Code", model: modelName.split(" ")[0]!.toLowerCase(), modelName, effort });

function withModels(rows: Record<string, ModelView>, settings: Partial<Snapshot["settings"]["models"]> = {}): Snapshot {
  const snapshot = runningSnapshot();
  snapshot.phases = snapshot.phases.map(row => rows[row.id] ? { ...row, model: rows[row.id] } as PhaseView : row);
  snapshot.settings.models = { ...snapshot.settings.models, ...settings };
  return snapshot;
}
/** A planned Delivery audit row of a run underway, on `model` (Kiln Phase Model Tiers AC-PICK-02). */
const auditRow = (model: ModelView): PhaseView => ({ id: "planned-delivery-audit", kind: "delivery_audit", title: "Delivery audit", file: "", state: "planned", plannedActivity: true, finishedByPerson: false, model });
describe("a row's Change (AC-PICK-03, AC-PLAN-02)", () => {
  it("marks Changed by you on a row with no Change: a changed phase that started, and the pull request row on a kept choice (AC-PICK-03, AC-KEEP-02)", () => {
    const snapshot = withModels({
      "2b": { state: "running_on", choice: { agentId: "codex", agent: "Codex", model: "gpt-6.2-sol", modelName: "GPT-6.2-Sol", effort: "high" }, from: "changed", fallback: { used: true, limit: { agent: "Claude Code", label: "Weekly", percent: 97 }, threshold: 95 } },
    });
    snapshot.phases.push({ id: "pr", kind: "final_delivery", title: "Pull request", file: "pull request session", state: "planned", finishedByPerson: false, model: { state: "will_run_on", choice: choice("Sonnet 5.5", "max"), from: "changed" } });
    const page = running(snapshot);
    expect(runsOn(page, "2b")).toBe("GPT-6.2-Sol · high Codex Fallback Changed by you");
    expect(runsOn(page, "merge")).toBe("Sonnet 5.5 · max Claude Code Changed by you");
  });

  it("offers Change on a row that hasn't started, marked Changed by you once changed, and keeps what a started row runs on in the same place without it", () => {
    const page = running(withModels({
      "2b": { state: "running_on", choice: choice("Opus 5.5", "medium") },
      "3": { state: "will_run_on", choice: choice("Sonnet 5.5", "high"), from: "model_defaults", change: { available: true } },
      "4": { state: "will_run_on", choice: choice("Fable 5.2", "high"), from: "changed", change: { available: true }, useDefault: true },
    }));
    expect(runsOn(page, "3")).toBe("Sonnet 5.5 · high Claude Code Change");
    expect(runsOn(page, "4")).toBe("Fable 5.2 · high Claude Code Changed by you Change");
    expect(runsOn(page, "2b")).toBe("Opus 5.5 · medium Claude Code");
  });

  it("offers Change on a phase planned ahead of the final review, before the snapshot lists the phases", () => {
    const planned = phases(0).map(row => ({ ...row, model: { state: "will_run_on", choice: choice("Sonnet 5.5", "high"), from: "model_defaults", change: { available: true } } }) as PhaseView);
    const page = strip(renderPage({ snapshot: requirements(stages(8, "running"), "implementing"), facts: { plannedPhases: planned }, connected: true, now: RUNNING_NOW, lastSeenAt: RUNNING_NOW }).body);
    expect(runsOn(page, "4")).toBe("Sonnet 5.5 · high Claude Code Change");
  });

  it("disables Change with the reason while a launch is under way", () => {
    const page = running(withModels({ "3": { state: "will_run_on", choice: choice("Sonnet 5.5", "high"), from: "model_defaults", change: { available: false, reason: "Phase 3 is launching or running on its saved choice. Change it once that session ends." } } }));
    expect(text(planRow(page, "3"))).toContain("Phase 3 is launching or running on its saved choice. Change it once that session ends.");
    expect(planRow(page, "3")).toMatch(/<button[^>]*disabled[^>]*>Change<\/button>/);
  });
});

describe("Change while the run is stopped or waiting (AC-PICK-03, AC-OTHER-01; Kiln Accounts and Usage AC-MODELS-03)", () => {
  it("offers it at a stop on the stopped phase while it hasn't started, on every later row and on an audit's, and not on a phase that has started", () => {
    const snapshot = needsYouCrashedSnapshot();
    const id = snapshot.needsYou!.phaseId!;
    const change = { available: true };
    const at = (model: ModelView) => { const copy = structuredClone(snapshot); copy.phases = [...copy.phases.map(row => row.id === id ? { ...row, model } as PhaseView : row.id === "4" ? { ...row, model: { state: "will_run_on", choice: choice("Sonnet 5.5", "high"), from: "model_defaults", change } } as PhaseView : row), auditRow({ state: "will_run_on", choice: choice("Opus 5.5", "high"), from: "model_defaults", change })]; return strip(renderPage({ snapshot: copy, now: RUNNING_NOW }).body); };
    const page = at({ state: "will_run_on", choice: choice("Fable 5.2", "high"), from: "model_defaults", change });
    expect([id, "4", "planned-delivery-audit"].map(key => runsOn(page, key))).toEqual(["Fable 5.2 · high Claude Code Change", "Sonnet 5.5 · high Claude Code Change", "Opus 5.5 · high Claude Code Change"]);
    expect(runsOn(at({ state: "running_on", choice: choice("Fable 5.2", "high") }), id)).toBe("Fable 5.2 · high Claude Code");
  });

  it("offers it while the run waits for usage, and on no row once the run is complete", () => {
    const snapshot = waitingSnapshot();
    const id = snapshot.waiting!.phaseId;
    snapshot.phases = [...snapshot.phases.map(row => row.id === id ? { ...row, model: { state: "will_run_on", choice: choice("Opus 5.5", "medium"), from: "model_defaults", change: { available: true } } } as PhaseView : row), auditRow({ state: "will_run_on", choice: choice("Opus 5.5", "high"), from: "model_defaults", change: { available: true } })];
    const page = strip(renderPage({ snapshot, now: USAGE_LIMIT_NOW }).body);
    expect([id, "planned-delivery-audit"].map(key => runsOn(page, key))).toEqual(["Opus 5.5 · medium Claude Code Change", "Opus 5.5 · high Claude Code Change"]);
    expect(tabOf(strip(renderPage({ snapshot: completeSnapshot(), now: USAGE_LIMIT_NOW }).body), "plan")).not.toMatch(/>Change</);
  });
});

describe("an audit's row (Kiln Accounts and Usage AC-MODELS-03; Kiln Follow Your Run UI AC-PLAN-02)", () => {
  it("shows a changed audits choice as Changed by you, with Change, and says nothing of a fallback it isn't on", () => {
    const codex = { agentId: "codex" as const, agent: "Codex", model: "gpt-6.1-sol", modelName: "GPT-6.1-Sol", effort: "high" };
    const snapshot = withModels({});
    snapshot.phases.push(auditRow({ state: "will_run_on", choice: choice("Sonnet 5.5", "low"), from: "changed", change: { available: true }, useDefault: true, choices: [
      { slot: 0, choice: choice("Sonnet 5.5", "low"), standing: "used" },
      { slot: 1, choice: codex, standing: "skipped", why: "Codex isn't signed in." },
    ] }));
    const page = running(snapshot);
    expect(runsOn(page, "planned-delivery-audit")).toBe("Sonnet 5.5 · low Claude Code Changed by you Change");
    expect(modelNotes(page, "planned-delivery-audit")).toEqual({});
  });
});

describe("the editor and the page's route", () => {
  it("starts an editor on an effort the choice offers, and names efforts as a person reads them", () => {
    expect(startingEffort({ efforts: ["low", "medium", "high"] }, "max")).toBe("high");
    expect(startingEffort({ efforts: ["low", "medium"], defaultEffort: "medium" }, undefined)).toBe("medium");
    expect(startingEffort({ efforts: [] }, "high")).toBeUndefined();
    expect(effortWord("xhigh")).toBe("extra high");
  });

  it("offers no choices on an agent whose model list can't be read", () => {
    const snapshot = runningSnapshot();
    const agents = rowEditorAgents([{ ...snapshot.agents[0]!, models: undefined as never, modelListError: "Couldn’t load Claude Code’s models." }]);
    expect(agents).toEqual([{ agentId: "claude_code", agent: "Claude Code", options: [], problem: "Couldn’t load Claude Code’s models." }]);
  });

  it("puts Model defaults beneath the PRD's view, so Back returns to the PRD", () => {
    expect(modelDefaultsPath("/customer-returns")).toBe("/customer-returns/model-defaults");
    expect(routeOf("/customer-returns/model-defaults", "/customer-returns")).toEqual({ screen: "model-defaults" });
    expect(routeOf("/customer-returns/phase/3", "/customer-returns")).toEqual({ screen: "phase", phaseId: "3" });
  });
});
