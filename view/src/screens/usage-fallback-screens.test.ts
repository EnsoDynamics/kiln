// What the plan rows, the card and the phase detail say about the usage fallback (Kiln Phase
// Model Tiers AC-FALLBACK-03, AC-FALLBACK-04; mockups 3 and 5, state D).
process.env.TZ = "America/New_York";

import { describe, expect, it } from "vitest";
import type { FallbackView, ModelView } from "../../../src/engine/activity-models.js";
import type { PhaseView, Snapshot } from "../../../src/engine/snapshot.js";
import { documentsFoundSnapshot, handBackSnapshot, needsYouCrashedSnapshot, RUNNING_NOW, runningSnapshot } from "../../../src/test-support/sample-snapshots.js";
import { fallbackNotUsedNote, fallbackStory, forecastLine, limitPhrase } from "../lib/models.js";
import { modelNotes, runsOn, tabOf } from "../test-support/page-parts.js";
import { renderPage, renderSession } from "../test-support/render-page.js";

const strip = (markup: string) => markup.replace(/<!--[\s\S]*?-->/g, "");
const text = (markup: string) => markup.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/\s+/g, " ").trim();
const detail = (snapshot: Snapshot, phaseId: string) => strip(renderSession({ snapshot, phaseId, connected: true, now: RUNNING_NOW, lastSeenAt: undefined }).body);
const needsYou = (snapshot: Snapshot) => strip(renderPage({ snapshot, now: RUNNING_NOW }).body);
const handoff = (snapshot: Snapshot) => strip(renderPage({ snapshot, now: RUNNING_NOW, page: { key: snapshot.needsYou!.phaseId, draft: "", choice: false, unsent: false } }).body);
const running = (snapshot: Snapshot) => strip(renderPage({ snapshot, connected: true, now: RUNNING_NOW, lastSeenAt: RUNNING_NOW }).body);

const choice = (agent: "Claude Code" | "Codex", modelName: string, effort?: string) => ({ agentId: agent === "Codex" ? "codex" as const : "claude_code" as const, agent, model: modelName.toLowerCase(), modelName, ...(effort ? { effort } : {}) });
const FABLE = choice("Claude Code", "Fable 5.2", "high");
const SOL = choice("Codex", "GPT-6.2-Sol", "high");
const USED: FallbackView = { used: true, limit: { agent: "Claude Code", label: "Weekly", percent: 97 }, threshold: 95, first: FABLE, from: "changed" };

describe("what the rows, card and phase detail say", () => {
  it("names the saved Claude choice and Codex position before Start and in a finished phase’s details", () => {
    const route = { claudeCodeMissing: true as const, substituteSlot: 2, savedPrimary: { agentId: "claude_code" as const, family: "sonnet", effort: "high" } };
    // Before Start the audits' planned row carries the saved choice and the position standing in (Kiln Accounts and Usage AC-MODELS-03).
    const documents = documentsFoundSnapshot();
    documents.activities = [{ id: "planned-delivery-audit", kind: "delivery_audit", title: "Delivery audit", file: "", state: "planned", plannedActivity: true, finishedByPerson: false, model: { state: "will_run_on", choice: SOL, from: "model_defaults", ...route } }];
    const overview = renderPage({ snapshot: documents, config: { token: "t", base: "" }, connected: true, now: RUNNING_NOW }).body;
    expect(runsOn(overview, "planned-delivery-audit")).toBe("GPT-6.2-Sol · high Codex");
    expect(modelNotes(overview, "planned-delivery-audit")).toEqual({ "stand-in": "Claude Code isn't installed. Codex in Fallback 2 stands in for the saved first choice, Claude Code · sonnet · high." });

    const snapshot = runningSnapshot();
    Object.assign(snapshot.phases.find(row => row.id === "1")!.details!, route, { agent: "Codex", model: SOL.modelName });
    expect(text(detail(snapshot, "1"))).toMatch(/Codex .*?Claude Code wasn't installed at launch.*?Fallback 2.*?Claude Code · sonnet · high/);
  });

  it("names the recorded limit, a window with its percent or a block without one", () => {
    expect(limitPhrase({ agent: "Claude Code", label: "Weekly", percent: 97 })).toBe("Claude Code's weekly limit was at 97%");
    expect(limitPhrase({ agent: "Claude Code", label: "5-hour window", percent: 100 })).toBe("Claude Code's 5-hour window was at 100%");
    expect(limitPhrase({ agent: "Codex", label: "ordinary usage blocked" })).toBe("Codex reported ordinary usage blocked");
  });

  it("tells how an activity started on the fallback: the limit against the threshold, the first choice, and where it finishes", () => {
    expect(fallbackStory(USED, "phase", "Codex")).toEqual({ heading: "This phase started on the fallback", body: "Claude Code's weekly limit was at 97% when the phase began, at or above your 95% threshold. The first choice was Claude Code · Fable 5.2 · high, which you chose. The phase finishes on Codex." });
    expect(fallbackStory({ ...USED, from: "model_defaults" }, "audit", "Codex")?.body).toContain("The first choice was Claude Code · Fable 5.2 · high. The audit finishes on Codex.");
    expect(fallbackStory({ ...USED, used: false, reason: "x" }, "phase", "Codex")).toBeUndefined();
  });

  it("says why the fallback wasn't used, and warns of the next launch", () => {
    expect(fallbackNotUsedNote({ used: false, limit: { agent: "Claude Code", label: "Weekly", percent: 96 }, threshold: 95, reason: "Codex isn't signed in." })).toBe("Claude Code's weekly limit was at 96% when this began, but the fallback wasn't used: Codex isn't signed in.");
    expect(fallbackNotUsedNote(USED)).toBeUndefined();
    // The row shows the fallback itself (Kiln Follow Your Run UI AC-PLAN-02), so the line says when it would start on it and what its first choice is.
    expect(forecastLine({ choice: FABLE, forecast: { choice: SOL, limit: { agent: "Claude Code", label: "Weekly", percent: 97 }, threshold: 95 } })).toBe("It starts on this fallback only if Claude Code is still at or above 95% when it launches. Its first choice is Claude Code · Fable 5.2 · high.");
    expect(forecastLine({ choice: SOL, forecast: { choice: FABLE, limit: { agent: "Codex", label: "ordinary usage blocked" }, threshold: 95 } })).toBe("It starts on this fallback only if Codex still reports ordinary usage blocked when it launches. Its first choice is Codex · GPT-6.2-Sol · high.");
    expect(forecastLine({ choice: FABLE })).toBeUndefined();
  });
});

/** The running sample: 2b started on the fallback, 3 next with the heads-up. */
function onTheFallback(): Snapshot {
  const snapshot = runningSnapshot();
  const model: Record<string, ModelView> = {
    "1": { state: "ran_on", choice: choice("Claude Code", "Opus 5.5", "medium") },
    "2a": { state: "ran_on", choice: choice("Claude Code", "Opus 5.5", "medium") },
    "2b": { state: "running_on", choice: SOL, fallback: USED },
    "3": { state: "will_run_on", choice: choice("Claude Code", "Sonnet 5.5", "high"), from: "model_defaults", forecast: { choice: SOL, limit: { agent: "Claude Code", label: "Weekly", percent: 97 }, threshold: 95 } },
    "4": { state: "will_run_on", choice: choice("Claude Code", "Opus 5.5", "medium"), from: "model_defaults" },
  };
  snapshot.phases = snapshot.phases.map(row => row.state === "split" ? row : { ...row, model: model[row.id] } as PhaseView);
  snapshot.current = { ...snapshot.current!, choice: SOL, fallback: USED };
  return snapshot;
}

describe("the running plan with the fallback on (AC-FALLBACK-03, AC-FALLBACK-04; Kiln Follow Your Run UI AC-PLAN-02)", () => {
  it("tags the row that started on the fallback, and shows the next row alone on the fallback usage would send it to", () => {
    const page = running(onTheFallback());
    expect(runsOn(page, "2b")).toBe("GPT-6.2-Sol · high Codex Fallback");
    expect(runsOn(page, "3")).toBe("GPT-6.2-Sol · high Codex Fallback");
    expect(modelNotes(page, "3")).toEqual({ forecast: "It starts on this fallback only if Claude Code is still at or above 95% when it launches. Its first choice is Claude Code · Sonnet 5.5 · high." });
    // A later row keeps its first choice, and no row lists its fallbacks or says Will run on, Running on or Ran on.
    expect(runsOn(page, "4")).toBe("Opus 5.5 · medium Claude Code");
    expect(modelNotes(page, "4")).toEqual({});
    expect(text(tabOf(page, "plan"))).not.toMatch(/Will run on|Running on|Ran on|Fallback 1/);
  });

  it("says on its session page that the current activity started on the fallback (Kiln Follow Your Run UI AC-KEEP-01)", () => {
    expect(text(detail(onTheFallback(), "2b"))).toContain("This phase started on the fallback Claude Code's weekly limit was at 97% when the phase began, at or above your 95% threshold. The first choice was Claude Code · Fable 5.2 · high, which you chose. The phase finishes on Codex.");
  });

  it("shows the note on the current row whose launch kept its first choice", () => {
    const snapshot = onTheFallback();
    snapshot.phases = snapshot.phases.map(row => row.id === "2b" ? { ...row, model: { state: "running_on", choice: FABLE, fallback: { used: false, limit: { agent: "Claude Code", label: "Weekly", percent: 96 }, threshold: 95, reason: "Codex isn't signed in." } } } as PhaseView : row);
    snapshot.current = { ...snapshot.current!, choice: FABLE };
    delete snapshot.current.fallback;
    const page = running(snapshot); const words = text(page);
    expect(runsOn(page, "2b")).toBe("Fable 5.2 · high Claude Code");
    expect(modelNotes(page, "2b")).toEqual({ "fallback-not-used": "Claude Code's weekly limit was at 96% when this began, but the fallback wasn't used: Codex isn't signed in." });
    expect(words).not.toContain("started on the fallback");
  });
});

describe("the phase detail keeps the fallback facts (AC-FALLBACK-03) and the stop names where its choice came from (AC-PICK-06)", () => {
  it("tells how a finished phase started on the fallback, or why the fallback wasn't used", () => {
    const snapshot = runningSnapshot();
    const withFallback = (fallback: FallbackView): Snapshot => ({ ...snapshot, phases: snapshot.phases.map(row => row.id === "1" ? { ...row, model: { state: "ran_on", choice: SOL, ...(fallback.used ? { fallback } : {}) }, details: { ...row.details!, fallback } } as PhaseView : row) });
    expect(text(detail(withFallback(USED), "1"))).toContain("This phase started on the fallback Claude Code's weekly limit was at 97% when the phase began, at or above your 95% threshold. The first choice was Claude Code · Fable 5.2 · high, which you chose. The phase finishes on Codex.");
    const kept = text(detail(withFallback({ used: false, limit: { agent: "Claude Code", label: "Weekly", percent: 96 }, threshold: 95, reason: "Codex isn't signed in." }), "1"));
    expect(kept).toContain("Claude Code's weekly limit was at 96% when this began, but the fallback wasn't used: Codex isn't signed in.");
    expect(kept).not.toContain("started on the fallback");
  });

  it("tells how a finished pull request session started on the fallback", () => {
    const snapshot = runningSnapshot();
    const phase = snapshot.phases.find(row => row.id === "1")!;
    snapshot.phases.push({ id: "pr", kind: "final_delivery", title: "Pull request", file: "pull request session", state: "done", finishedByPerson: false, model: { state: "ran_on", choice: SOL, fallback: USED }, details: { ...phase.details!, fallback: USED } });
    expect(text(detail(snapshot, "pr"))).toContain("This session started on the fallback");
    expect(text(detail(snapshot, "pr"))).toContain("Claude Code's weekly limit was at 97%");
  });

  it("shows the stopped session's Chosen from line", () => {
    const snapshot = needsYouCrashedSnapshot();
    const stopped = { ...snapshot, needsYou: { ...snapshot.needsYou!, choiceSource: "The fallback, from Model defaults' Fallback column. Change it in Model defaults." } } as Snapshot;
    expect(text(detail(stopped, stopped.needsYou!.phaseId))).toContain("Chosen from The fallback, from Model defaults' Fallback column. Change it in Model defaults.");
  });

  it("names on Needs you and the stopped-phase page where the stopped session's choice came from and where to change it", () => {
    const snapshot = needsYouCrashedSnapshot();
    const stoppedOn = (choiceSource: string) => ({ ...snapshot, needsYou: { ...snapshot.needsYou!, choiceSource } } as Snapshot);
    // The line names the choice that could not run: the stopped session's agent, model and effort.
    const fallback = { ...stoppedOn("The fallback, from Model defaults' Fallback column. Change it in Model defaults."), needsYou: { ...stoppedOn("").needsYou!, choiceSource: "The fallback, from Model defaults' Fallback column. Change it in Model defaults.", agent: "Codex", model: "GPT-6.2-Sol", effort: "xhigh" } } as Snapshot;
    expect(text(needsYou(fallback))).toContain("This launch was on Codex · GPT-6.2-Sol · xhigh, chosen from the fallback, from Model defaults' Fallback column. Change it in Model defaults.");
    const handBack = handBackSnapshot();
    expect(text(handoff({ ...handBack, needsYou: { ...handBack.needsYou!, choiceSource: "The fallback, from Model defaults' Fallback column. Change it in Model defaults.", agent: "Claude Code", model: "Sonnet 5.5", effort: "high" } } as Snapshot))).toContain("This launch was on Claude Code · Sonnet 5.5 · high, chosen from the fallback, from Model defaults' Fallback column. Change it in Model defaults.");
    const defaults = { ...snapshot, needsYou: { ...snapshot.needsYou!, choiceSource: "Model defaults. Change the Audits row in Model defaults, or on this PRD's Models tab to change it for this PRD alone, or use Change on an audit's row in the plan.", agent: "Claude Code", model: "Opus 5.5", effort: "high" } } as Snapshot;
    expect(text(needsYou(defaults))).toContain("This launch was on Claude Code · Opus 5.5 · high, chosen from Model defaults. Change the Audits row in Model defaults, or on this PRD's Models tab to change it for this PRD alone, or use Change on an audit's row in the plan.");
    const changed = { ...snapshot, needsYou: { ...snapshot.needsYou!, choiceSource: "A change for this PRD. Change it on its row in the phase plan.", agent: "Codex", model: "GPT-6.2-Sol", effort: undefined } } as Snapshot;
    expect(text(needsYou(changed))).toContain("This launch was on Codex · GPT-6.2-Sol, chosen from a change for this PRD. Change it on its row in the phase plan.");
    // The restart layout, for a stop found at launch, names the same choice.
    const restart = { ...snapshot, needsYou: { ...snapshot.needsYou!, case: "could_not_start", launchFailure: { ran: "claude", folder: "~/devel/acme-shop-kiln/customer-returns", sentence: "Claude Code exited before it responded.", error: "exit 1", at: snapshot.needsYou!.stoppedAt }, choiceSource: "The fallback, from Model defaults' Fallback column. Change it in Model defaults.", agent: "Claude Code", model: "Sonnet 5.5", effort: "high" } } as unknown as Snapshot;
    expect(text(needsYou(restart))).toContain("This launch was on Claude Code · Sonnet 5.5 · high, chosen from the fallback, from Model defaults' Fallback column. Change it in Model defaults.");
    // A started activity's stop names what it started on, with no place to change it.
    expect(text(needsYou(stoppedOn("Started on Codex · GPT-6.2-Sol · high, which it finishes on.")))).toContain("Started on Codex · GPT-6.2-Sol · high, which it finishes on.");
    expect(text(needsYou(snapshot))).not.toMatch(/Chosen from|This launch was on/);
  });
});


// AC-ROUTE-04: the run screen and phase details name the fallback position and why earlier
// positions gave way, and a row before launch tells a forecast apart from its first choice.
describe("the fallback position and the positions that gave way (AC-ROUTE-04)", () => {
  const SKIPPED = ["Fallback 1 (Grok Build · composer-2.5) wasn't used: Grok Build isn't signed in."];
  const SECOND: FallbackView = { ...USED, slot: 2, skipped: SKIPPED };

  it("tags the running row and tells on its session page which position it started on and why Fallback 1 gave way", () => {
    const snapshot = onTheFallback();
    snapshot.phases = snapshot.phases.map(row => row.id === "2b" ? { ...row, model: { state: "running_on", choice: SOL, fallback: SECOND } } as PhaseView : row);
    snapshot.current = { ...snapshot.current!, choice: SOL, fallback: SECOND };
    const page = running(snapshot);
    expect(runsOn(page, "2b")).toBe("GPT-6.2-Sol · high Codex Fallback 2");
    expect(text(detail(snapshot, "2b"))).toContain(`This phase started on the fallback (Fallback 2) Claude Code's weekly limit was at 97% when the phase began, at or above your 95% threshold. The first choice was Claude Code · Fable 5.2 · high, which you chose. The phase finishes on Codex. ${SKIPPED[0]}`);
  });

  it("keeps the position and the reasons in a finished phase's details", () => {
    const snapshot = runningSnapshot();
    const finished = { ...snapshot, phases: snapshot.phases.map(row => row.id === "1" ? { ...row, model: { state: "ran_on", choice: SOL, fallback: SECOND }, details: { ...row.details!, fallback: SECOND } } as PhaseView : row) };
    const words = text(detail(finished, "1"));
    expect(words).toContain("This phase started on the fallback (Fallback 2)");
    expect(words).toContain(SKIPPED[0]);
  });

  it("names the forecast position, the reading's time and the skipped positions on the next row, apart from its first choice", () => {
    const forecast = { slot: 2, skipped: SKIPPED, choice: SOL, limit: { agent: "Claude Code", label: "Weekly", percent: 97 }, threshold: 95 };
    expect(forecastLine({ choice: FABLE, forecast: { ...forecast, observedAt: "10:42 AM" } }))
      .toBe(`It starts on this fallback only if Claude Code is still at or above 95% when it launches. Its first choice is Claude Code · Fable 5.2 · high. Usage observed 10:42 AM. ${SKIPPED[0]}`);
    const snapshot = onTheFallback();
    snapshot.phases = snapshot.phases.map(row => row.id === "3" ? { ...row, model: { ...(row as { model: ModelView }).model, forecast } } as PhaseView : row);
    const page = running(snapshot);
    expect(runsOn(page, "3")).toBe("GPT-6.2-Sol · high Codex Fallback 2");
    expect(modelNotes(page, "3").forecast).toBe(`It starts on this fallback only if Claude Code is still at or above 95% when it launches. Its first choice is Claude Code · Sonnet 5.5 · high. ${SKIPPED[0]}`);
  });

  it("marks a row that will start on a fallback used for everything as a forecast, with its position", () => {
    const snapshot = onTheFallback();
    const always: FallbackView = { used: true, forEverything: true, slot: 2, skipped: SKIPPED, first: FABLE, from: "model_defaults" };
    snapshot.phases = snapshot.phases.map(row => row.id === "4" ? { ...row, model: { state: "will_run_on", choice: SOL, from: "model_defaults", fallback: always, forecastAt: "2026-12-01T15:00:00.000Z" } } as PhaseView : row);
    const page = running(snapshot);
    expect(runsOn(page, "4")).toBe("GPT-6.2-Sol · high Codex Fallback 2");
    expect(modelNotes(page, "4")["first-choice"]).toMatch(/^First choice: Claude Code · Fable 5\.2 · high\. Forecast as of /);
  });

  it("says why a skipped fallback is skipped once, beside its first choice (Kiln Home Status and Navigation AC-BILL-06)", () => {
    const snapshot = onTheFallback();
    const always: FallbackView = { used: true, forEverything: true, slot: 2, skipped: SKIPPED, first: FABLE, from: "model_defaults" };
    const choices = [{ slot: 0, choice: FABLE, standing: "skipped" as const, why: "The fallback is used for everything." },
      { slot: 1, choice: SOL, standing: "skipped" as const, why: "Grok Build isn't signed in." }, { slot: 2, choice: SOL, standing: "used" as const }];
    snapshot.phases = snapshot.phases.map(row => row.id === "4" ? { ...row, model: { state: "will_run_on", choice: SOL, from: "model_defaults", fallback: always, forecastAt: "2026-12-01T15:00:00.000Z", choices } } as PhaseView : row);
    const words = text(running(snapshot));
    expect(words).toContain("First choice: Claude Code · Fable 5.2 · high. Forecast as of");
    expect(words.match(/Grok Build isn't signed in\./g)).toHaveLength(1);
  });
});

// Kiln Cursor CLI and Ordered Fallbacks AC-ROUTE-04: a row whose phase detail can't tell the decision says it itself.
describe("the recorded decision on the rows", () => {
  const SECOND: FallbackView = { ...USED, slot: 2, skipped: ["Fallback 1 (Grok Build): Grok Build isn't signed in."] };
  const why = "Claude Code's weekly limit was at 97%, at or above your 95% threshold. The first choice was Claude Code · Fable 5.2 · high, which you chose. Fallback 1 (Grok Build): Grok Build isn't signed in.";
  const withRow = (change: Partial<PhaseView>) => {
    const snapshot = onTheFallback();
    snapshot.phases = snapshot.phases.map(row => { if (row.id !== "1") return row; const { details: _details, ...rest } = row; void _details; return { ...rest, ...change }; });
    return snapshot;
  };
  it("says why a phase finished in an earlier execution ran on its fallback", () => {
    const page = running(withRow({ model: { state: "ran_on", choice: SOL, fallback: SECOND } }));
    expect(runsOn(page, "1")).toBe("GPT-6.2-Sol · high Codex Fallback 2");
    expect(modelNotes(page, "1")).toEqual({ "launch-decision": `Why Fallback 2: ${why}` });
  });
  it("says what the latest launch chose on an activity no session came of, and in its detail", () => {
    const held = withRow({ state: "needs_you", model: { state: "will_run_on", choice: FABLE }, launchDecision: { fallback: SECOND, unlaunched: true } });
    expect(runsOn(running(held), "1")).toBe("Fable 5.2 · high Claude Code");
    expect(modelNotes(running(held), "1")).toEqual({ "launch-decision": `The latest launch chose Fallback 2: ${why}` });
    expect(text(detail(held, "1"))).toContain(`The latest launch chose Fallback 2: ${why}`);
    expect(text(detail(held, "1"))).not.toContain("started on the fallback");
  });
  it("names Codex standing in for a missing Claude Code on such a row", () => {
    const standIn = { claudeCodeMissing: true as const, substituteSlot: 1, savedPrimary: { agentId: "claude_code" as const, family: "sonnet", effort: "high" } };
    expect(text(running(withRow({ state: "needs_you", model: { state: "will_run_on", choice: SOL }, launchDecision: standIn })))).toContain("Claude Code wasn't installed at launch. Codex in Fallback 1 stood in for the saved first choice");
  });
});
