// What the plan rows and the card say while one model runs everything or the fallback is used for
// everything, and where the Preflight, audit and pull request rows offer Change (Kiln Model Modes
// AC-MODE-02, AC-MODE-03, AC-WHEN-02, AC-WHEN-03; Kiln Preflight and Pull Request Models
// AC-SPLIT-01; Kiln Follow Your Run UI AC-PLAN-02). The Models tab is in
// `models-tab-screens.test.ts`.
process.env.TZ = "America/New_York";

import { describe, expect, it } from "vitest";
import type { FallbackView, ModelView } from "../../../src/engine/activity-models.js";
import type { PhaseView, Snapshot } from "../../../src/engine/snapshot.js";
import { documentsFoundSnapshot, needsYouCrashedSnapshot, RUNNING_NOW, runningSnapshot } from "../../../src/test-support/sample-snapshots.js";
import { fallbackStory, noFallbackNote, rowModelTarget, tierExplanation } from "../lib/models.js";
import { modelNotes, planKeys, planRow, runsOn } from "../test-support/page-parts.js";
import { renderPage, renderSession } from "../test-support/render-page.js";

const strip = (markup: string) => markup.replace(/<!--[\s\S]*?-->/g, "");
const text = (markup: string) => markup.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/\s+/g, " ").trim();
const running = (snapshot: Snapshot) => strip(renderPage({ snapshot, connected: true, now: RUNNING_NOW, lastSeenAt: RUNNING_NOW }).body);
const documentsFound = (snapshot: Snapshot) => strip(renderPage({ snapshot, config: { token: "t", base: "" }, connected: true, now: RUNNING_NOW }).body);
const needsYou = (snapshot: Snapshot) => strip(renderPage({ snapshot, now: RUNNING_NOW }).body);
/** A row's words. */
const rowText = (page: string, key: string) => text(planRow(page, key));

const choice = (agent: "Claude Code" | "Codex", modelName: string, effort?: string) => ({ agentId: agent === "Codex" ? "codex" as const : "claude_code" as const, agent, model: modelName.toLowerCase(), modelName, ...(effort ? { effort } : {}) });
const FABLE = choice("Claude Code", "Fable 5.2", "high");
const ASTRA = choice("Codex", "GPT Astra", "high");
/** A decision, or a row before any launch, on the fallback because it is used for everything: no limit, no threshold. */
const FOR_EVERYTHING: FallbackView = { used: true, forEverything: true, first: FABLE, from: "model_defaults" };
type Models = Snapshot["settings"]["models"];
const settings = (snapshot: Snapshot, over: Partial<Models>): Snapshot => { snapshot.settings.models = { ...snapshot.settings.models, ...over }; return snapshot; };
const EVERYTHING: Partial<Models> = { fallback: { use: "everything", thresholds: { claude_code: 95, codex: 95, cursor: 95, antigravity: 95 }, enabled: true } };
/** The audits' planned rows the server puts in `activities` before Start, each on `model` and with no Change (Kiln Accounts and Usage AC-MODELS-03). */
function withAuditRows(snapshot: Snapshot, model: ModelView): Snapshot {
  const row = (id: string, kind: "delivery_audit" | "test_audit", title: string): PhaseView => ({ id, kind, title, file: "", state: "planned", plannedActivity: true, finishedByPerson: false, model });
  snapshot.activities = [...(snapshot.activities ?? []), row("planned-delivery-audit", "delivery_audit", "Delivery audit"), row("planned-test-audit", "test_audit", "Test audit")];
  return snapshot;
}

describe("an activity that started on its fallback because the fallback is used for everything (AC-WHEN-03; mockup 7, state E)", () => {
  it("gives the setting as the reason, in place of a limit reading, with the first choice and where it finishes", () => {
    expect(fallbackStory(FOR_EVERYTHING, "phase", "Codex")).toEqual({ heading: "This phase started on the fallback", body: "The fallback is set to be used for everything, so the phase began on it without reading usage. The first choice was Claude Code · Fable 5.2 · high. The phase finishes on Codex." });
    expect(fallbackStory({ ...FOR_EVERYTHING, from: "changed" }, "audit", "Codex")?.body).toBe("The fallback is set to be used for everything, so the audit began on it without reading usage. The first choice was Claude Code · Fable 5.2 · high, which you chose. The audit finishes on Codex.");
  });

  it("shows that on its session page, and the Fallback tag on its row", () => {
    const snapshot = runningSnapshot();
    snapshot.phases = snapshot.phases.map(row => row.id === "2b" ? { ...row, model: { state: "running_on", choice: ASTRA, from: "model_defaults", fallback: FOR_EVERYTHING } } as PhaseView : row);
    snapshot.current = { ...snapshot.current!, choice: ASTRA, fallback: FOR_EVERYTHING };
    const page = running(snapshot);
    const session = strip(renderSession({ snapshot, phaseId: "2b", connected: true, now: RUNNING_NOW, lastSeenAt: RUNNING_NOW }).body);
    expect(text(session.split("data-fallback-story")[1]!.split("</div>")[0]!)).toContain("This phase started on the fallback The fallback is set to be used for everything, so the phase began on it without reading usage. The first choice was Claude Code · Fable 5.2 · high. The phase finishes on Codex.");
    expect(text(session)).not.toContain("at or above your");
    expect(runsOn(page, "2b")).toBe("GPT Astra · high Codex Fallback");
  });
});

describe("the plan before Start while the fallback is used for everything (AC-WHEN-02, AC-WHEN-03; mockup 7, state B)", () => {
  function plan(): Snapshot {
    const snapshot = settings(documentsFoundSnapshot(), EVERYTHING);
    const rows: Record<string, ModelView> = {
      "1": { state: "will_run_on", choice: choice("Codex", "GPT Sol", "high"), from: "model_defaults", fallback: { ...FOR_EVERYTHING, first: choice("Claude Code", "Opus 5.5", "medium") }, change: { available: true } },
      "2a": { state: "will_run_on", choice: ASTRA, from: "model_defaults", fallback: FOR_EVERYTHING, change: { available: true } },
      // Changed by the person to a model on the fallback's own agent: it has no fallback and says so.
      "3": { state: "will_run_on", choice: choice("Codex", "GPT Sol", "low"), from: "changed", noFallback: true, change: { available: true }, useDefault: true },
    };
    snapshot.documents!.plan!.phases = snapshot.documents!.plan!.phases.map(phase => rows[phase.id] ? { ...phase, model: rows[phase.id] } : phase);
    snapshot.preflight = { planned: { before: "1", model: { state: "will_run_on", choice: choice("Codex", "GPT Sol", "medium"), from: "model_defaults", fallback: { ...FOR_EVERYTHING, first: choice("Claude Code", "Opus 5.5", "medium") }, change: { available: true } } } };
    return snapshot;
  }

  it("shows each row's fallback as what it runs on, with the Fallback tag and its Change", () => {
    const page = documentsFound(plan());
    expect(runsOn(page, "1")).toBe("GPT Sol · high Codex Fallback Change");
    expect(runsOn(page, "2a")).toBe("GPT Astra · high Codex Fallback Change");
    expect(rowText(page, "1")).not.toContain("Claude Code");
  });

  it("says a row has no fallback, and why, where the model the person picked is on its fallback's agent", () => {
    const page = documentsFound(plan());
    expect(runsOn(page, "3")).toBe("GPT Sol · low Codex Changed by you Change");
    expect(modelNotes(page, "3")).toEqual({ "no-fallback": "No fallback: the model you picked is on the same agent as its fallback." });
  });

  it("offers Change on the Preflight row, for this PRD's Preflight choice", () => {
    const page = documentsFound(plan());
    expect(rowText(page, "planned-preflight")).toContain("PF Preflight Checks access before phase 1");
    expect(runsOn(page, "planned-preflight")).toBe("GPT Sol · medium Codex Fallback Change");
  });

  it("drops AC-FALLBACK-04's warning line and the over-threshold marks", () => {
    const snapshot = plan();
    const account = snapshot.agents[0]!.account!;
    snapshot.agents[0]!.account = { ...account, limits: account.limits.map(limit => ({ ...limit, overThreshold: true as const })) };
    const words = text(documentsFound(snapshot));
    expect(words).not.toContain("above your");
    expect(words).not.toContain("It starts on this fallback only if");
  });

  it("explains a row with no fallback because Claude Code isn't installed, in place of the usual note that it runs on Codex", () => {
    expect(noFallbackNote({ noFallback: true, claudeCodeMissing: true })).toBe("No fallback: Claude Code isn't installed, so this already runs on its Codex choice.");
    expect(noFallbackNote({ noFallback: true })).toBe("No fallback: the model you picked is on the same agent as its fallback.");
    expect(noFallbackNote({})).toBeUndefined();
    const snapshot = plan();
    snapshot.documents!.plan!.phases = snapshot.documents!.plan!.phases.map(phase => phase.id === "1" ? { ...phase, model: { state: "will_run_on", choice: choice("Codex", "GPT Sol", "high"), from: "model_defaults", claudeCodeMissing: true, noFallback: true } } : phase);
    const row = rowText(documentsFound(snapshot), "1");
    expect(row).toContain("No fallback: Claude Code isn't installed, so this already runs on its Codex choice.");
    expect(row).not.toContain("so this runs on its Codex choice.");
  });
});

describe("the audits' and the pull request's rows before Start, and what a tier says (AC-MODE-02, AC-WHEN-03, AC-ROW-01)", () => {
  it("shows an audits choice the PRD holds as Changed by you on both audits' rows (Kiln Accounts and Usage AC-MODELS-03; Kiln Follow Your Run UI AC-PLAN-02)", () => {
    const page = documentsFound(withAuditRows(documentsFoundSnapshot(), { state: "will_run_on", choice: choice("Claude Code", "Sonnet 5.5", "low"), from: "changed", change: { available: true }, useDefault: true }));
    expect(rowText(page, "planned-delivery-audit")).toBe("DA Delivery audit Checks every criterion is built and reachable Sonnet 5.5 · low Claude Code Changed by you Change Planned");
    expect(rowText(page, "planned-test-audit")).toBe("TA Test audit Checks the tests would notice each criterion breaking Sonnet 5.5 · low Claude Code Changed by you Change Planned");
  });

  it("stands the audits after the phases and the pull request last, each with its own choice (Kiln Cursor CLI and Ordered Fallbacks AC-ROUTE-05)", () => {
    const snapshot = withAuditRows(documentsFoundSnapshot(), { state: "will_run_on", choice: FABLE, from: "model_defaults" });
    snapshot.activities = [...snapshot.activities!, { id: "planned-pull-request", kind: "final_delivery", title: "Pull request", file: "", state: "planned", plannedActivity: true, finishedByPerson: false, model: { state: "will_run_on", choice: ASTRA, from: "model_defaults" } }];
    const page = documentsFound(snapshot);
    expect(rowText(page, "merge")).toBe("PR Final pull request Waits for you Into develop · Kiln opens it, then waits for you to press Merge GPT Astra · high Codex Planned");
    expect(planKeys(page).slice(-4)).toEqual(["4", "planned-delivery-audit", "planned-test-audit", "merge"]);
  });

  it("shows the audits' fallback on their rows before Start while the fallback is used for everything", () => {
    const page = documentsFound(withAuditRows(settings(documentsFoundSnapshot(), EVERYTHING), { state: "will_run_on", choice: choice("Codex", "GPT Sol", "extra high"), from: "model_defaults", fallback: { ...FOR_EVERYTHING, first: choice("Claude Code", "Opus 5.5", "high") } }));
    for (const key of ["planned-delivery-audit", "planned-test-audit"]) expect(runsOn(page, key)).toBe("GPT Sol · extra high Codex Fallback");
  });

  it("say where a standard phase's model is set: Model defaults, this PRD's Models tab, or the one model", () => {
    expect(tierExplanation({ value: "standard" }, { mode: "recommended", source: "defaults" }).body).toBe("Each phase document rates how capable a model its build needs. Standard is the usual rating, and the model for it is set in Model defaults.");
    expect(tierExplanation({ value: "standard" }, { mode: "recommended", source: "prd" }).body).toBe("Each phase document rates how capable a model its build needs. Standard is the usual rating, and the model for it is set on this PRD’s Models tab.");
    expect(tierExplanation({ value: "standard" }, { mode: "one_model", source: "defaults" }).body).toBe("Each phase document rates how capable a model its build needs. Standard is the usual rating. One model runs everything for now, and it is set in Model defaults.");
    expect(tierExplanation({ value: "standard" }, { mode: "one_model", source: "prd" }).body).toContain("it is set on this PRD’s Models tab.");
  });
});

describe("Change on the Preflight and pull request rows (Kiln Preflight and Pull Request Models AC-SPLIT-01)", () => {
  it("targets the Preflight choice from a Preflight row and the Pull request choice from a pull request row, whatever phase id it carries", () => {
    expect(rowModelTarget({ id: "pr", kind: "final_delivery" })).toBe("pull_request");
    expect(rowModelTarget({ id: "planned-pull-request", kind: "final_delivery", plannedActivity: true })).toBe("pull_request");
    expect(rowModelTarget({ id: "preflight-7f3a", kind: "preflight" })).toBe("preflight");
    expect(rowModelTarget({ id: "preflight-planned", kind: "preflight" })).toBe("preflight");
    expect(rowModelTarget({ id: "planned-test-audit", kind: "test_audit", plannedActivity: true })).toBe("audits");
    expect(rowModelTarget({ id: "3" })).toEqual({ phase: "3" });
    // The merge runs once the run is complete: its row offers no Change. A push of new phases' plan runs on the Pull request choice (Kiln Follow Your Run UI AC-PLAN-02).
    expect(rowModelTarget({ id: "merge", kind: "merge" })).toBeUndefined();
    expect(rowModelTarget({ id: "plan-push-op-1", kind: "plan_push" })).toBe("pull_request");
  });

  it("offers it on the pull request row of a run underway, marked Changed by you once changed", () => {
    const snapshot = runningSnapshot();
    snapshot.phases.push({ id: "planned-pull-request", kind: "final_delivery", title: "Pull request", file: "", state: "planned", plannedActivity: true, finishedByPerson: false, model: { state: "will_run_on", choice: choice("Claude Code", "Sonnet 5.5", "low"), from: "changed", change: { available: true }, useDefault: true } });
    expect(runsOn(running(snapshot), "merge")).toBe("Sonnet 5.5 · low Claude Code Changed by you Change");
  });

  it("lists the planned Preflight row and the pull request row in the plan at a stop, each with its Change", () => {
    const snapshot = needsYouCrashedSnapshot();
    const model: ModelView = { state: "will_run_on", choice: choice("Claude Code", "Opus 5.5", "medium"), from: "model_defaults", change: { available: true } };
    snapshot.preflight = { planned: { before: "end", model } };
    snapshot.phases.push({ id: "planned-pull-request", kind: "final_delivery", title: "Pull request", file: "", state: "planned", plannedActivity: true, finishedByPerson: false, model });
    const card = needsYou(snapshot);
    expect(rowText(card, "planned-preflight")).toContain("PF Preflight Checks access before the final pull request");
    for (const key of ["planned-preflight", "merge"]) expect(runsOn(card, key)).toBe("Opus 5.5 · medium Claude Code Change");
  });
});
