// What the plan rows, the card, the Models card and the model lines say while one model runs
// everything or the fallback is used for everything, and where the Preflight and pull request rows
// offer Change (Kiln Model Modes AC-MODE-02, AC-MODE-03, AC-WHEN-02, AC-WHEN-03; Kiln Preflight and
// Pull Request Models AC-SPLIT-01; mockup 7, states B and E). The Models card on every page of a
// run, with its two labelled settings and its one link, and no control that switches how models
// are picked (Kiln Accounts and Usage AC-MODELS-01, AC-MODELS-02, AC-NAME-01; mockups 1 and 10 E
// and F), and the audits' rows before Start (AC-MODELS-03).
process.env.TZ = "America/New_York";

import { render } from "svelte/server";
import { describe, expect, it } from "vitest";
import type { FallbackView, ModelView } from "../../../src/engine/activity-models.js";
import type { Component } from "svelte";
import type { AccountEntry } from "../../../src/engine/accounts-view.js";
import type { PhaseView, RequirementsView, Snapshot } from "../../../src/engine/snapshot.js";
import { documentsFoundSnapshot, folderMissingSnapshot, handBackSnapshot, needsYouCrashedSnapshot, pausedSnapshot, RUNNING_NOW, runningSnapshot, waitingSnapshot } from "../../../src/test-support/sample-snapshots.js";
import { cardThresholds, fallbacksSetting, fallbackStory, noFallbackNote, oneModelLine, oneModelAccountLine, rowModelTarget, thresholdInForce, tierExplanation, usingSetting } from "../lib/models.js";
import FolderSetupPanel from "../components/FolderSetupPanel.svelte";
import DocumentsFound from "./DocumentsFound.svelte";
import NeedsYou from "./NeedsYou.svelte";
import Paused from "./Paused.svelte";
import PhaseHandoff from "./PhaseHandoff.svelte";
import Requirements from "./Requirements.svelte";
import Running from "./Running.svelte";
import Waiting from "./Waiting.svelte";

const strip = (markup: string) => markup.replace(/<!--[\s\S]*?-->/g, "");
const text = (markup: string) => markup.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/\s+/g, " ").trim();
const running = (snapshot: Snapshot) => strip(render(Running, { props: { snapshot, connected: true, now: RUNNING_NOW, lastSeenAt: RUNNING_NOW } }).body);
const documentsFound = (snapshot: Snapshot) => strip(render(DocumentsFound, { props: { snapshot, config: { token: "t", base: "" }, connected: true, now: RUNNING_NOW } }).body);
const needsYou = (snapshot: Snapshot) => strip(render(NeedsYou, { props: { snapshot, now: RUNNING_NOW } }).body);
/** A row's words, from its `data-phase` attribute to the end of its list item. */
const rowText = (page: string, id: string) => text(`<li data-phase="${id}"${page.split(`data-phase="${id}"`)[1]?.split("</li>")[0] ?? ""}`);
/** The Models card's markup, from its root to the end of its link. */
const cardOf = (page: string) => `<div${page.split("data-models-card")[1]!.split("</a>")[0]!}</a>`;

const choice = (agent: "Claude Code" | "Codex", modelName: string, effort?: string) => ({ agentId: agent === "Codex" ? "codex" as const : "claude_code" as const, agent, model: modelName.toLowerCase(), modelName, ...(effort ? { effort } : {}) });
const FABLE = choice("Claude Code", "Fable 5.2", "high");
const ASTRA = choice("Codex", "GPT Astra", "high");
/** A decision, or a row before any launch, on the fallback because it is used for everything: no limit, no threshold. */
const FOR_EVERYTHING: FallbackView = { used: true, forEverything: true, first: FABLE, from: "model_defaults" };
type Models = Snapshot["settings"]["models"];
const settings = (snapshot: Snapshot, over: Partial<Models>): Snapshot => { snapshot.settings.models = { ...snapshot.settings.models, ...over }; return snapshot; };
const EVERYTHING: Partial<Models> = { fallback: { use: "everything", thresholds: { claude_code: 95, codex: 95, cursor: 95 }, enabled: true } };
const ONE_MODEL: Partial<Models> = { mode: "one_model", oneModel: { agentId: "claude_code", agent: "Claude Code", family: "opus", familyName: "Opus", modelName: "Opus 5.5", effort: "high" } };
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

  it("shows that on the card, and the Fallback tag on its row", () => {
    const snapshot = runningSnapshot();
    snapshot.phases = snapshot.phases.map(row => row.id === "2b" ? { ...row, model: { state: "running_on", choice: ASTRA, from: "model_defaults", fallback: FOR_EVERYTHING } } as PhaseView : row);
    snapshot.current = { ...snapshot.current!, choice: ASTRA, fallback: FOR_EVERYTHING };
    const page = running(snapshot);
    expect(text(page.split("data-fallback-story")[1]!.split("</div>")[0]!)).toContain("This phase started on the fallback The fallback is set to be used for everything, so the phase began on it without reading usage. The first choice was Claude Code · Fable 5.2 · high. The phase finishes on Codex.");
    expect(text(page)).not.toContain("at or above your");
    expect(rowText(page, "2b")).toContain("Running on Codex · GPT Astra · high Fallback");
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

  it("shows each row's fallback as its model choice, with the Fallback tag and its Change", () => {
    const page = documentsFound(plan());
    expect(rowText(page, "1")).toContain("Codex · GPT Sol · high Fallback Change");
    expect(rowText(page, "2a")).toContain("Codex · GPT Astra · high Fallback Change");
    expect(rowText(page, "1")).not.toContain("Claude Code");
  });

  it("says a row has no fallback, and why, where the model the person picked is on its fallback's agent", () => {
    const row = rowText(documentsFound(plan()), "3");
    expect(row).toContain("Codex · GPT Sol · low Changed by you · Use the default Change No fallback: the model you picked is on the same agent as its fallback.");
    expect(row).not.toContain(" Fallback ");
  });

  it("offers Change on the Preflight row, for this PRD's Preflight choice", () => {
    const page = documentsFound(plan());
    const preflight = text(page.split("preflight-row")[1]!.split("</li>")[0]!);
    expect(preflight).toContain("PF Preflight checks access and stops, then goes straight on Codex · GPT Sol · medium Fallback Change");
  });

  it("drops AC-FALLBACK-04's warning line and the over-threshold marks, and says the fallback is used for everything", () => {
    const snapshot = plan();
    const account = snapshot.agents[0]!.account!;
    snapshot.agents[0]!.account = { ...account, limits: account.limits.map(limit => ({ ...limit, overThreshold: true as const })) };
    const words = text(documentsFound(snapshot));
    expect(words).not.toContain("above your");
    expect(words).not.toMatch(/Or on .* if .* when it launches/);
    expect(words).toContain("Models Using Model for each kind of work Fallbacks Always Every phase runs on its fallback for now. Change in Model defaults");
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

describe("the model lines (AC-MODE-02, AC-MODE-03, AC-WHEN-03, AC-ROW-01)", () => {
  it("say one model runs everything and name it, with no Audits line; an audits choice the PRD holds shows Changed by you on the audits' rows (Kiln Accounts and Usage AC-MODELS-01, AC-MODELS-03)", () => {
    expect(oneModelLine(ONE_MODEL.oneModel!)).toBe("Claude Code · Opus 5.5 · high");
    const words = text(documentsFound(settings(documentsFoundSnapshot(), ONE_MODEL)));
    expect(words).toContain("Models Using One model for everything Claude Code · Opus 5.5 · high Fallbacks Not used One model has no fallback. At a usage limit this PRD waits and picks up again. Change in Model defaults");
    expect(words).not.toContain("Audits Claude Code");
    expect(words).not.toContain("Not a tier: they check the whole PRD.");
    // The server marks the audits' planned rows Changed by you; before Start they offer neither Change nor Use the default.
    const changed = withAuditRows(settings(documentsFoundSnapshot(), { ...ONE_MODEL, audits: { choice: choice("Claude Code", "Sonnet 5.5", "low"), changedByYou: true, change: { available: true }, useDefault: true } }), { state: "will_run_on", choice: choice("Claude Code", "Sonnet 5.5", "low"), from: "changed" });
    const page = documentsFound(changed);
    expect(rowText(page, "planned-delivery-audit")).toBe("DA Delivery audit Claude Code · Sonnet 5.5 · low Changed by you");
    expect(rowText(page, "planned-test-audit")).toBe("TA Test audit Claude Code · Sonnet 5.5 · low Changed by you");
    expect(text(page)).not.toContain("Not a tier: they check the whole PRD.");
  });

  it("say one model has no fallback, whatever the fallback setting says, and mark no limit as above a threshold", () => {
    expect(thresholdInForce({ mode: "one_model", fallback: { use: "threshold", thresholds: { claude_code: 90, codex: 90, cursor: 90 }, enabled: true } }, "claude_code")).toBeUndefined();
    expect(thresholdInForce({ mode: "recommended", fallback: { use: "everything", thresholds: { claude_code: 90, codex: 90, cursor: 90 }, enabled: true } }, "claude_code")).toBeUndefined();
    expect(thresholdInForce({ mode: "recommended", fallback: { use: "never", thresholds: { claude_code: 90, codex: 90, cursor: 90 }, enabled: false } }, "claude_code")).toBeUndefined();
    expect(thresholdInForce({ mode: "recommended", fallback: { use: "threshold", thresholds: { claude_code: 90, codex: 90, cursor: 90 }, enabled: true } }, "claude_code")).toBe(90);
    // Each agent's own threshold (Kiln Accounts and Usage AC-THRESH-04).
    expect(thresholdInForce({ mode: "recommended", fallback: { use: "threshold", thresholds: { claude_code: 95, codex: 95, cursor: 80 }, enabled: true } }, "cursor")).toBe(80);
    const snapshot = settings(documentsFoundSnapshot(), { ...ONE_MODEL, fallback: { use: "threshold", thresholds: { claude_code: 10, codex: 10, cursor: 10 }, enabled: true } });
    const account = snapshot.agents[0]!.account!;
    snapshot.agents[0]!.account = { ...account, limits: account.limits.map(limit => ({ ...limit, overThreshold: true as const })) };
    const words = text(documentsFound(snapshot));
    expect(words).not.toContain("above your");
    expect(words).toContain("At a usage limit this PRD waits and picks up again.");
  });

  it("show the audits' fallback on their rows before Start while the fallback is used for everything, and say when a PRD has its own settings (Kiln Accounts and Usage AC-MODELS-01, AC-MODELS-03)", () => {
    const snapshot = withAuditRows(settings(documentsFoundSnapshot(), { ...EVERYTHING, source: "prd" }), { state: "will_run_on", choice: choice("Codex", "GPT Sol", "extra high"), from: "model_defaults", fallback: { ...FOR_EVERYTHING, first: choice("Claude Code", "Opus 5.5", "high") } });
    const page = documentsFound(snapshot);
    expect(rowText(page, "planned-delivery-audit")).toBe("DA Delivery audit Codex · GPT Sol · extra high Fallback");
    expect(text(cardOf(page))).toContain("This PRD has its own settings. Change in Model defaults");
    expect(cardOf(page)).toMatch(/data-own-settings[^>]*>This PRD has its own settings\.</);
    expect(text(documentsFound(documentsFoundSnapshot()))).not.toContain("This PRD has its own settings.");
  });

  it("say where a standard phase's model is set: Model defaults, this PRD's own settings, or the one model", () => {
    expect(tierExplanation({ value: "standard" }, { mode: "recommended", source: "defaults" }).body).toBe("Each phase document rates how capable a model its build needs. Standard is the usual rating, and the model for it is set in Model defaults.");
    expect(tierExplanation({ value: "standard" }, { mode: "recommended", source: "prd" }).body).toBe("Each phase document rates how capable a model its build needs. Standard is the usual rating, and the model for it is set in this PRD's own settings.");
    expect(tierExplanation({ value: "standard" }, { mode: "one_model", source: "defaults" }).body).toBe("Each phase document rates how capable a model its build needs. Standard is the usual rating. One model runs everything for now, and it is set in Model defaults.");
    expect(tierExplanation({ value: "standard" }, { mode: "one_model", source: "prd" }).body).toContain("it is set in this PRD's own settings.");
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
    // The merge and a plan push run once the run is complete: their rows offer no Change.
    expect(rowModelTarget({ id: "merge", kind: "merge" })).toBeUndefined();
    expect(rowModelTarget({ id: "plan-push-op-1", kind: "plan_push" })).toBeUndefined();
  });

  it("offers it on the pull request row of a run underway, and Use the default once changed", () => {
    const snapshot = runningSnapshot();
    snapshot.phases.push({ id: "planned-pull-request", kind: "final_delivery", title: "Pull request", file: "", state: "planned", plannedActivity: true, finishedByPerson: false, model: { state: "will_run_on", choice: choice("Claude Code", "Sonnet 5.5", "low"), from: "changed", change: { available: true }, useDefault: true } });
    expect(rowText(running(snapshot), "planned-pull-request")).toContain("Will run on Claude Code · Sonnet 5.5 · low Changed by you · Use the default Change");
  });

  it("lists the planned Preflight row and the pull request row on a stop's Models card, each with its Change", () => {
    const snapshot = needsYouCrashedSnapshot();
    const model: ModelView = { state: "will_run_on", choice: choice("Claude Code", "Opus 5.5", "medium"), from: "model_defaults", change: { available: true } };
    snapshot.preflight = { planned: { before: "end", model } };
    snapshot.phases.push({ id: "planned-pull-request", kind: "final_delivery", title: "Pull request", file: "", state: "planned", plannedActivity: true, finishedByPerson: false, model });
    // Needs you shows no phase plan: these rows are the Models card's.
    const card = needsYou(snapshot);
    expect(rowText(card, "preflight-planned")).toContain("PF Preflight Will run on Claude Code · Opus 5.5 · medium Change");
    expect(rowText(card, "planned-pull-request")).toContain("PR Pull request Will run on Claude Code · Opus 5.5 · medium Change");
  });
});

describe("the line under One model for everything on Model defaults (AC-MODE-03; mockup 2)", () => {
  const limits = [{ kind: "session", label: "5-hour window", percent: 13 }, { kind: "weekly_all", label: "Weekly", percent: 44 }];

  it("names the account the one model's agent is signed in to, with its weekly usage, and says a run waits at a usage limit", () => {
    expect(oneModelAccountLine("Claude Code", { email: "you@example.com", plan: "Max plan", limits })).toBe("Claude Code · you@example.com · Max plan · 44% of weekly limit used. At a usage limit a run waits and picks up again.");
    // An account with no weekly reading shows the first limit that has one.
    expect(oneModelAccountLine("Codex", { email: "you@example.com", limits: [{ label: "Primary", percent: undefined }, { label: "5-hour window", percent: 13 }] })).toBe("Codex · you@example.com · 13% of 5-hour window used. At a usage limit a run waits and picks up again.");
  });

  it("names the agent alone when Kiln holds no account for it, or couldn't read one", () => {
    expect(oneModelAccountLine("Codex", undefined)).toBe("Codex. At a usage limit a run waits and picks up again.");
    expect(oneModelAccountLine("Claude Code", { email: "you@example.com", error: "Not signed in.", limits })).toBe("Claude Code. At a usage limit a run waits and picks up again.");
  });
});

describe("the Models card (Kiln Accounts and Usage AC-MODELS-01, AC-MODELS-02, AC-NAME-01; mockups 1 and 10 E and F)", () => {
  const THRESHOLDS = { claude_code: 95, codex: 90, cursor: 80 };
  const NAMES = { claude_code: "Claude Code", codex: "Codex", cursor: "Cursor CLI" } as const;
  const entry = (agentId: AccountEntry["agentId"], tag: AccountEntry["tag"], usage: AccountEntry["usage"], over: Partial<AccountEntry> = {}): AccountEntry => ({ id: `${agentId}:you@example.com`, agentId, agent: NAMES[agentId], tag, usage, limits: [], ...over });
  const fallback = (use: Models["fallback"]["use"]): Models["fallback"] => ({ use, thresholds: THRESHOLDS, enabled: use !== "never" });

  it("words Using and each fallback setting as AC-MODELS-01's table says (mockup 10, states E and F)", () => {
    const entries = [entry("claude_code", "in_use", "read"), entry("codex", "fallback", "read", { slot: 1 })];
    expect(usingSetting({ mode: "recommended", oneModel: ONE_MODEL.oneModel! })).toEqual({ value: "Model for each kind of work" });
    expect(usingSetting({ mode: "one_model", oneModel: ONE_MODEL.oneModel! })).toEqual({ value: "One model for everything", sub: "Claude Code · Opus 5.5 · high" });
    expect(fallbacksSetting({ mode: "recommended", fallback: fallback("threshold") }, entries)).toEqual({ value: "At each account's threshold", sub: "Claude Code 95% · Codex 90%" });
    expect(fallbacksSetting({ mode: "recommended", fallback: fallback("never") }, entries)).toEqual({ value: "Off", sub: "A phase waits at its account's limit." });
    expect(fallbacksSetting({ mode: "recommended", fallback: fallback("everything") }, entries)).toEqual({ value: "Always", sub: "Every phase runs on its fallback for now." });
    // One model has no fallback, whatever the fallback setting says.
    for (const use of ["threshold", "never", "everything"] as const) expect(fallbacksSetting({ mode: "one_model", fallback: fallback(use) }, entries)).toEqual({ value: "Not used", sub: "One model has no fallback. At a usage limit this PRD waits and picks up again." });
  });

  it("lists the threshold of each account the run uses that has usage limits, in the card's order, each agent once, from the settings in force", () => {
    // Codex leads and its reading failed, so its usage is unknown: it keeps its place. Cursor CLI isn't used by this run.
    expect(cardThresholds(THRESHOLDS, [entry("codex", "in_use", "unknown"), entry("claude_code", "first_choice", "read"), entry("cursor", "not_used", "read")])).toBe("Codex 90% · Claude Code 95%");
    // An account billed outside a subscription, and an agent with no account to read, have no usage limits.
    expect(cardThresholds(THRESHOLDS, [entry("claude_code", "in_use", "separate"), entry("codex", "fallback", "read", { slot: 1 }), entry("cursor", "fallback", "none", { slot: 2 })])).toBe("Codex 90%");
    // An agent with two entries is named once; the number is the settings' threshold, never the entry's own.
    expect(cardThresholds(THRESHOLDS, [entry("claude_code", "in_use", "read", { threshold: 50 }), entry("claude_code", "used_later", "read")])).toBe("Claude Code 95%");
    const snapshot = settings(documentsFoundSnapshot(), { fallback: fallback("threshold") });
    snapshot.accounts.entries = [entry("codex", "first_choice", "unknown"), entry("claude_code", "fallback", "read", { slot: 1, threshold: 50 }), entry("cursor", "not_used", "read"), entry("claude_code", "used_later", "separate")];
    expect(text(cardOf(documentsFound(snapshot)))).toBe("Models Using Model for each kind of work Fallbacks At each account's threshold Codex 90% · Claude Code 95% Change in Model defaults");
  });

  // Every page of a run that shows the card (AC-MODELS-01), and whether the page heads it Models itself.
  const requirementsView = (change: Partial<RequirementsView> = {}): RequirementsView => ({
    origin: { kind: "prd", path: "docs/changes/return-labels", title: "Return labels", files: ["docs/changes/return-labels/return-labels-prd.md"], commit: "b".repeat(40), committedAt: "2026-11-27T14:05:00Z" },
    plan: { status: "none", agent: "Claude Code", canReadAgain: true },
    rows: [{ key: "kiln:next", title: "Next stage", state: "next" }, { key: "build", title: "Build", state: "planned" }],
    feedback: [],
    ...change,
  });
  const review = (kind: "early" | "final") => ({ kind, file: "docs/changes/return-labels/return-labels-stakeholder-review.html", readySince: "2026-11-27T15:00:00Z", openAssumptions: 0, freshSessionCommand: "claude" });
  const requirementsAt = (state: Snapshot["feature"]["state"], change: Partial<RequirementsView> = {}) => (): Snapshot => { const base = runningSnapshot(); return { ...base, feature: { ...base.feature, state }, requirements: requirementsView(change) }; };
  const config = { token: "t", base: "" };
  const page = { key: "2b", draft: "", choice: false, unsent: false };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- each screen takes its own props.
  const pages: [string, () => Snapshot, Component<any>, Record<string, unknown>, boolean][] = [
    ["Documents found", documentsFoundSnapshot, DocumentsFound, { config, connected: true }, true],
    ["the requirements stages before Start", requirementsAt("not_started"), Requirements, { config, connected: true }, true],
    ["the early review", requirementsAt("early_review", { review: review("early") }), Requirements, { config, connected: true }, true],
    ["the final review", requirementsAt("final_review", { review: review("final"), build: { refinementConfirmation: "not_needed" } }), Requirements, { config, connected: true }, true],
    ["the run's settings while Kiln works", runningSnapshot, Running, { connected: true, lastSeenAt: RUNNING_NOW }, true],
    ["the run's settings while paused", pausedSnapshot, Paused, { connected: true, lastSeenAt: RUNNING_NOW }, true],
    ["Needs you", needsYouCrashedSnapshot, NeedsYou, {}, false],
    ["a wait", waitingSnapshot, Waiting, {}, false],
    ["a phase handed back", () => handBackSnapshot(), PhaseHandoff, { page }, false],
    ["the setup panel for a missing folder", () => folderMissingSnapshot("merged"), FolderSetupPanel, { config, connected: true }, true],
  ];

  it.each(pages)("%s shows the card with its two settings and its one link, and no control that switches how models are picked (AC-MODELS-01, AC-MODELS-02)", (_name, snapshotOf, screen, props, heading) => {
    const draw = (snapshot: Snapshot) => strip(render(screen, { props: { snapshot, now: RUNNING_NOW, ...props } }).body);
    const named = heading ? "Models " : "";
    const one = draw(settings(snapshotOf(), { ...ONE_MODEL, source: "prd" }));
    expect(one.match(/data-models-card/g)).toHaveLength(1);
    const card = cardOf(one);
    expect(card).toContain('data-models-mode="one_model"');
    expect(text(card)).toBe(`${named}Using One model for everything Claude Code · Opus 5.5 · high Fallbacks Not used One model has no fallback. At a usage limit this PRD waits and picks up again. This PRD has its own settings. Change in Model defaults`);
    expect(card).toMatch(/<a [^>]*href="\/model-defaults"[^>]*>Change in Model defaults<\/a>/);
    // Nothing in the card acts, and nothing on the page switches the way models are picked or changes the one model.
    expect(card).not.toMatch(/<(input|select|button)\b/);
    for (const shown of [one, draw(snapshotOf())]) expect(shown).not.toMatch(/name="prd-mode"|aria-label="One model for (this PRD|everything)"|Use my defaults here|Recommended model for each phase|One model for this PRD|>Audits</);
    const off = draw(settings(snapshotOf(), { fallback: fallback("never") }));
    expect(cardOf(off)).toContain('data-models-mode="recommended"');
    expect(text(cardOf(off))).toBe(`${named}Using Model for each kind of work Fallbacks Off A phase waits at its account's limit. Change in Model defaults`);
  });

  it("follows Documents found's settings at each fallback setting (mockup 10, state E)", () => {
    const card = (use: Models["fallback"]["use"]) => text(cardOf(documentsFound(settings(documentsFoundSnapshot(), { fallback: fallback(use) }))));
    // The sample's one account the run uses is Claude Code's.
    expect(card("threshold")).toBe("Models Using Model for each kind of work Fallbacks At each account's threshold Claude Code 95% Change in Model defaults");
    expect(card("never")).toBe("Models Using Model for each kind of work Fallbacks Off A phase waits at its account's limit. Change in Model defaults");
    expect(card("everything")).toBe("Models Using Model for each kind of work Fallbacks Always Every phase runs on its fallback for now. Change in Model defaults");
  });

  it("says why the one model can't be used now, beneath it", () => {
    const snapshot = settings(documentsFoundSnapshot(), { ...ONE_MODEL, oneModel: { ...ONE_MODEL.oneModel!, problem: "Claude Code isn't signed in." } });
    expect(text(cardOf(documentsFound(snapshot)))).toContain("Using One model for everything Claude Code · Opus 5.5 · high Claude Code isn't signed in. Fallbacks Not used");
  });
});

describe("the audits' rows before Start (Kiln Accounts and Usage AC-MODELS-03; Kiln Home Status and Navigation AC-BILL-05)", () => {
  it("lists the Delivery audit and Test audit rows after the phases, each with its choices and their standings, and no Change", () => {
    const codex = choice("Codex", "GPT Sol", "high");
    const model: ModelView = { state: "will_run_on", choice: choice("Claude Code", "Opus 5.5", "high"), from: "model_defaults", choices: [
      { slot: 0, choice: choice("Claude Code", "Opus 5.5", "high"), standing: "used" },
      { slot: 1, choice: codex, standing: "alternative", why: "used if Claude Code reaches 95% of its limit" },
      { slot: 2, choice: choice("Codex", "GPT Astra", "high"), standing: "skipped", why: "Codex has not established every payer for this route." },
    ] };
    const page = documentsFound(withAuditRows(documentsFoundSnapshot(), model));
    const words = text(page);
    expect(words.indexOf("DA Delivery audit")).toBeGreaterThan(words.indexOf("4 Restock check-in"));
    expect(words.indexOf("TA Test audit")).toBeGreaterThan(words.indexOf("DA Delivery audit"));
    expect(words.indexOf("4 Restock check-in")).toBeGreaterThan(-1);
    for (const [id, title] of [["planned-delivery-audit", "DA Delivery audit"], ["planned-test-audit", "TA Test audit"]] as const) {
      expect(rowText(page, id)).toBe(`${title} Claude Code · Opus 5.5 · high First choice Claude Code · Opus 5.5 · high · Used. Fallback 1 Codex · GPT Sol · high · Alternative, used if Claude Code reaches 95% of its limit. Fallback 2 Codex · GPT Astra · high · Skipped. Codex has not established every payer for this route.`);
    }
  });
});
