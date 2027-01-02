// The plan rows, the card and Documents found with each activity's tier and model (Kiln Phase
// Model Tiers AC-TIER-02, AC-PICK-02, AC-PICK-06, AC-DEFAULT-04, AC-KEEP-01; Kiln Follow Your Run
// UI AC-PLAN-02, which shows what a row runs on in one place, before, during and after it).
process.env.TZ = "America/New_York";

import { describe, expect, it } from "vitest";
import type { ModelView } from "../../../src/engine/activity-models.js";
import type { PhaseView, Snapshot } from "../../../src/engine/snapshot.js";
import { documentsFoundSnapshot, RUNNING_NOW, runningSnapshot } from "../../../src/test-support/sample-snapshots.js";
import { choiceLine, rowModelLine, rowRunsOn, tierExplanation } from "../lib/models.js";
import { modelNotes, planKeys, planRow, runsOn, settingRow, startButton, tabOf } from "../test-support/page-parts.js";
import { renderPage } from "../test-support/render-page.js";

const strip = (markup: string) => markup.replace(/<!--[\s\S]*?-->/g, "");
const text = (markup: string) => markup.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/\s+/g, " ").trim();
const running = (snapshot: Snapshot) => strip(renderPage({ snapshot, connected: true, now: RUNNING_NOW, lastSeenAt: RUNNING_NOW }).body);
const documentsFound = (snapshot: Snapshot) => strip(renderPage({ snapshot, config: { token: "t", base: "" }, connected: true, now: RUNNING_NOW }).body);

const choice = (agent: "Claude Code" | "Codex", modelName: string, effort?: string) => ({ agentId: agent === "Codex" ? "codex" as const : "claude_code" as const, agent, model: modelName.toLowerCase(), modelName, ...(effort ? { effort } : {}) });
const OPUS: ModelView = { state: "will_run_on", choice: choice("Claude Code", "Opus 5.5", "medium"), from: "model_defaults" };

describe("what a row says", () => {
  it("names the choice by agent, model as its agent reports it, and effort", () => {
    expect(choiceLine(choice("Claude Code", "Opus 5.5", "medium"))).toBe("Claude Code · Opus 5.5 · medium");
    expect(choiceLine(choice("Claude Code", "Haiku 5.5"))).toBe("Claude Code · Haiku 5.5");
  });

  it("shows one model with its provider on a plan row, in the same words whether it hasn't started, runs or is done (Kiln Follow Your Run UI AC-PLAN-02)", () => {
    for (const state of ["will_run_on", "running_on", "ran_on"] as const) expect(rowRunsOn({ ...OPUS, state })).toEqual({ model: "Opus 5.5 · medium", agent: "Claude Code", marks: [] });
    expect(rowRunsOn({ ...OPUS, from: "changed" })?.marks).toEqual(["Changed by you"]);
    expect(rowRunsOn({ ...OPUS, from: "saved" })?.marks).toEqual(["Saved for every PRD"]);
    expect(rowRunsOn({ state: "none_recorded" })).toEqual({ model: "No model recorded", marks: [] });
  });

  it("follows AC-PICK-02's table where a session stands outside the plan", () => {
    expect(rowModelLine(OPUS, false)).toBe("Claude Code · Opus 5.5 · medium");
    expect(rowModelLine(OPUS, true)).toBe("Will run on Claude Code · Opus 5.5 · medium");
    expect(rowModelLine({ ...OPUS, state: "running_on" }, true)).toBe("Running on Claude Code · Opus 5.5 · medium");
    expect(rowModelLine({ ...OPUS, state: "ran_on" }, true)).toBe("Ran on Claude Code · Opus 5.5 · medium");
    expect(rowModelLine({ state: "none_recorded" }, true)).toBe("No model recorded");
  });

  it("explains each tag as AC-TIER-02's table says", () => {
    expect(tierExplanation({ value: "demanding", reason: "AC-REF-04 requires one refund when the provider retries." })).toEqual({ heading: "Why this phase is demanding", body: "AC-REF-04 requires one refund when the provider retries.", source: "From the phase document's Model tier line." });
    expect(tierExplanation({ value: "mechanical" })).toEqual({ heading: "Why this phase is mechanical", body: "The phase document's Model tier line gives no reason.", source: "From the phase document's Model tier line." });
    expect(tierExplanation({ value: "standard", reason: "ignored" }).body).toBe("Each phase document rates how capable a model its build needs. Standard is the usual rating, and the model for it is set in Model defaults.");
    expect(tierExplanation({ value: "not_rated" }).body).toBe("This phase document has no Model tier line, so Kiln treats the phase as standard.");
  });
});

/** The running sample with tiers and models on its rows, as the engine sends them. */
function tiered(): Snapshot {
  const snapshot = runningSnapshot();
  const model: Record<string, ModelView> = {
    "1": { state: "ran_on", choice: choice("Claude Code", "Opus 5.5", "medium") },
    "2a": { state: "ran_on", choice: choice("Claude Code", "Fable 5.2", "high") },
    "2b": { state: "running_on", choice: choice("Claude Code", "Opus 5.5", "medium") },
    "3": { state: "will_run_on", choice: choice("Claude Code", "Sonnet 5.5", "high"), from: "model_defaults" },
    "4": { state: "will_run_on", choice: choice("Codex", "GPT-6-Astra", "high"), from: "model_defaults", claudeCodeMissing: true },
  };
  const tiers: Record<string, PhaseView["tier"]> = { "1": { value: "standard" }, "2a": { value: "demanding", reason: "Money moves on retries." }, "2b": { value: "standard" }, "3": { value: "mechanical", reason: "Repeats phase 1's builder." }, "4": { value: "not_rated" } };
  snapshot.phases = snapshot.phases.map(row => row.state === "split" ? row : { ...row, tier: tiers[row.id], model: model[row.id] } as PhaseView);
  snapshot.activities = [...snapshot.phases, { id: "planned-delivery-audit", kind: "delivery_audit", title: "Delivery audit", file: "", state: "planned", plannedActivity: true, finishedByPerson: false, model: { state: "will_run_on", choice: choice("Claude Code", "Opus 5.5", "high"), from: "model_defaults" } }, { id: "planned-pull-request", kind: "final_delivery", title: "Pull request", file: "", state: "planned", plannedActivity: true, finishedByPerson: false, model: { state: "will_run_on", choice: choice("Claude Code", "Opus 5.5", "high"), from: "model_defaults" } }];
  snapshot.current = { ...snapshot.current!, tier: { value: "standard" }, choice: choice("Claude Code", "Opus 5.5", "medium") };
  return snapshot;
}

describe("the running plan (AC-TIER-02, AC-PICK-02)", () => {
  it("tags every phase with its tier and says what each row runs on, in the same words whatever its state", () => {
    const page = running(tiered());
    const row = (key: string) => text(planRow(page, key));
    // Each tag is followed by its explanation's text, which the page hides until the control is used.
    expect(row("1")).toMatch(/^1 Return intake Summary Standard phase What standard means .* phase-1-return-intake\.md .*Opus 5\.5 · medium Claude Code 52m Done$/);
    expect(row("2a")).toMatch(/Card refunds Summary Demanding phase Why this phase is demanding Money moves on retries\. From the phase document's Model tier line\. phase-2a-card-refunds\.md .*Fable 5\.2 · high Claude Code 48m Done$/);
    expect(row("2b")).toMatch(/Store credit Summary Standard phase What standard means .* phase-2b-store-credit\.md .*Opus 5\.5 · medium Claude Code 49m Running$/);
    expect(row("3")).toMatch(/Returns dashboard Summary Mechanical phase Why this phase is mechanical .* phase-3-returns-dashboard\.md .*Sonnet 5\.5 · high Claude Code Next$/);
    expect(row("4")).toMatch(/Restock check-in Summary Not rated What not rated means This phase document has no Model tier line, so Kiln treats the phase as standard\. phase-4-restock-check-in\.md Claude Code isn't installed, so this runs on its Codex choice\. GPT-6-Astra · high Codex/);
    expect(text(page)).not.toMatch(/Will run on|Running on|Ran on/);
  });

  it("puts a planned Delivery audit and pull request row after the last row, each on its own choice", () => {
    const page = running(tiered());
    expect(planKeys(page)).toEqual(expect.arrayContaining(["planned-delivery-audit", "merge"]));
    for (const key of ["planned-delivery-audit", "merge"]) expect(runsOn(page, key)).toBe("Opus 5.5 · high Claude Code");
    expect(page).toMatch(/>PR<\/span>/);
  });

  it("offers Change on a Delivery audit and a Test audit row that hasn't started, and on the pull request row only where the snapshot gives it one (AC-OTHER-01; Kiln Model Modes AC-ROW-01)", () => {
    const snapshot = tiered();
    const audits: ModelView = { state: "will_run_on", choice: choice("Claude Code", "Opus 5.5", "high"), from: "model_defaults", change: { available: true } };
    // A pull request row whose merge has started carries no change.
    const noChange: ModelView = { state: "will_run_on", choice: choice("Claude Code", "Opus 5.5", "medium"), from: "model_defaults" };
    const planned = (id: string, kind: PhaseView["kind"], title: string): PhaseView => ({ id, kind, title, file: "", state: "planned", plannedActivity: true, finishedByPerson: false, model: kind === "final_delivery" ? noChange : audits });
    snapshot.activities = [...snapshot.phases, planned("planned-delivery-audit", "delivery_audit", "Delivery audit"), planned("planned-test-audit", "test_audit", "Test audit"), planned("planned-pull-request", "final_delivery", "Pull request")];
    const page = running(snapshot);
    for (const key of ["planned-delivery-audit", "planned-test-audit"]) expect(runsOn(page, key)).toBe("Opus 5.5 · high Claude Code Change");
    expect(text(planRow(page, "planned-delivery-audit"))).toContain("Delivery audit Checks every criterion is built and reachable");
    expect(runsOn(page, "merge")).toBe("Opus 5.5 · medium Claude Code");
  });

  it("keeps the explanation out of sight until the information control is pointed at, focused or pressed", () => {
    const page = running(tiered());
    // The explanation is in the page for the control to show, styled hidden until hover, focus or press.
    expect(page).toMatch(/<button type="button" class="info[^"]*" aria-label="Why this phase is demanding" aria-expanded="false"/);
    expect(page).toMatch(/role="tooltip" class="explanation[^"]*"><span class="heading[^"]*">Why this phase is mechanical<\/span><span class="body[^"]*">Repeats phase 1's builder\.<\/span><span class="source[^"]*">From the phase document's Model tier line\.<\/span>/);
    // Rows that aren't phases carry no tag.
    expect(page.match(/data-tier=/g)).toHaveLength(5);
  });

  it("gives the current card the row's choice and the phase's tier", () => {
    expect(text(running(tiered()))).toContain("Now · phase 2b of 5 · Standard Store credit Summary Agent Claude Code Model Opus 5.5 Effort Medium");
  });

  it("says under Branch on the Settings tab which commit Kiln started from, once it has (run restart AC-FROM-06; Kiln Follow Your Run UI AC-KEEP-01)", () => {
    const started = tiered();
    const branch = () => text(settingRow(running(started), "branch"));
    expect(branch()).not.toContain("Started from");
    started.settings.startedFrom = "Started from develop at e65272a. develop got 1 commit after the page loaded (chore: release notes). It doesn’t touch this PRD’s documents.";
    expect(branch()).toContain("Started from develop at e65272a. develop got 1 commit after the page loaded (chore: release notes). It doesn’t touch this PRD’s documents.");
  });

  it("holds the run's models on their own tab, each kind of phase with its choice, and none of them on the Settings tab (AC-KEEP-01; Kiln Follow Your Run UI AC-MODELS-01)", () => {
    const page = running(tiered());
    expect(text(tabOf(page, "models"))).toMatch(/Building the phases Each phase is planned as one of these three Demanding .* Standard .* Mechanical /);
    expect(text(tabOf(page, "settings"))).not.toMatch(/Agent fixed for this PRD|Model and effort|Opus/);
  });
});

describe("Documents found's plan (AC-PICK-01, AC-PICK-06, AC-KEEP-01)", () => {
  function found(change: (phases: NonNullable<NonNullable<Snapshot["documents"]>["plan"]>["phases"]) => void, settings: Partial<Snapshot["settings"]> = {}): string {
    const base = documentsFoundSnapshot({ settings });
    const plan = structuredClone(base.documents!.plan!);
    change(plan.phases);
    return documentsFound(documentsFoundSnapshot({ documents: { plan }, settings }));
  }

  it("shows each phase's tag and the model it will run on", () => {
    const page = found(phases => { for (const phase of phases) if (!phase.splitInto) Object.assign(phase, { tier: { value: phase.id === "2a" ? "demanding" : "standard", ...(phase.id === "2a" ? { reason: "Money." } : {}) }, model: phase.id === "2a" ? { state: "will_run_on", choice: choice("Claude Code", "Fable 5.2", "high") } : OPUS }); });
    const words = text(page);
    expect(words).toContain("1 Return intake Summary Standard phase What standard means");
    expect(words).toMatch(/2a Card refunds Summary Demanding phase Why this phase is demanding Money\. From the phase document's Model tier line\. .*Fable 5\.2 · high Claude Code/);
    expect([runsOn(page, "1"), runsOn(page, "2a")]).toEqual(["Opus 5.5 · medium Claude Code", "Fable 5.2 · high Claude Code"]);
  });

  it("carries a choice that can't be used on its row, and holds Start with the reason", () => {
    const problem = "Phase 2a runs on Claude Code · Fable · high from Model defaults (Demanding row): Claude Code doesn't offer Fable on this account. Change the Demanding row in Model defaults.";
    const page = found(phases => { const phase = phases.find(one => one.id === "2a")!; Object.assign(phase, { tier: { value: "demanding" }, model: { state: "will_run_on", choice: choice("Claude Code", "Fable", "high"), problem: "Claude Code doesn't offer Fable on this account." } }); }, { models: { ...documentsFoundSnapshot().settings.models, tiers: { demanding: 1, standard: 0, mechanical: 0, notRated: 3 }, problem } });
    expect(runsOn(page, "2a")).toBe("Fable · high Claude Code");
    expect(modelNotes(page, "2a")).toEqual({ problem: "Claude Code doesn't offer Fable on this account." });
    expect(text(page)).toContain(problem);
    expect(startButton(page)).toMatch(/ disabled/);
  });
});
