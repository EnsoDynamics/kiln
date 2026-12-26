// The build preflight on the screens (Kiln Build Preflight PRD, Phase 1; mockup states 1, 2, 3 and 5):
// the planned and finished Preflight rows, the preflight stop page, and a running preflight's
// missing live controls. The engine's facts behind them are proved in build-preflight.integration.test.ts.
process.env.TZ = "America/New_York";

import { describe, expect, it } from "vitest";
import type { PhaseView, Snapshot } from "../../../src/engine/snapshot.js";
import { documentsFoundSnapshot, needsYouMessageSnapshot, offerSample, RUNNING_NOW, runningSnapshot } from "../../../src/test-support/sample-snapshots.js";
import { cardsOf, headerOf, planKeys, planRow, tabOf, workCard } from "../test-support/page-parts.js";
import { renderPage, renderSession } from "../test-support/render-page.js";

const strip = (markup: string) => markup.replace(/<!--[\s\S]*?-->/g, "");
const text = (markup: string) => markup.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/\s+/g, " ").trim();
const KEY = "preflight-7c41e2d0";
const config = { base: "/customer-returns/", token: "t", page: "documents" } as never;

function preflightRow(change: Partial<PhaseView> = {}): PhaseView {
  return { id: KEY, activityId: "7c41e2d0", kind: "preflight", title: "Preflight", file: "", state: "done", finishedByPerson: false, sessionStartedAt: "2026-10-17T14:52:00Z", doneAt: "2026-10-17T14:55:00Z", preflight: { outcome: "ready", found: "Nothing to settle" }, details: { from: "2026-10-17T14:52:00Z", to: "2026-10-17T14:55:00Z", model: "Opus 5.5", effort: "high", worktree: "~/devel/.worktrees/customer-returns", branch: "feature/customer-returns", sessionId: "7c41e2d0-5b9a-4f3e-a1c8-0e6d2b9f4a17" }, ...change };
}
function runningWith(row: PhaseView): Snapshot {
  const snapshot = runningSnapshot();
  snapshot.activities = [row, ...snapshot.phases];
  return snapshot;
}
const running = (snapshot: Snapshot) => strip(renderPage({ snapshot, connected: true, now: RUNNING_NOW, lastSeenAt: RUNNING_NOW }).body);

describe("the Preflight row (AC-PREFLIGHT-08, AC-PREFLIGHT-02, AC-PREFLIGHT-06)", () => {
  it("a clean preflight's row shows PF, Ready, how long it took and Nothing to settle, with no file line", () => {
    const page = running(runningWith(preflightRow()));
    const row = text(planRow(page, KEY));
    expect(row).toContain("PF");
    expect(row).toContain("Preflight");
    expect(row).toContain("Ready");
    expect(row).toContain("3m");
    expect(row).toContain("Found Nothing to settle");
    expect(row).not.toContain("Done");
    expect(planRow(page, KEY)).not.toContain('class="file mono');
  });

  it("a preflight with no report warns No report, says it ended without a report, and one that launched nothing says why and is not a link", () => {
    const warned = running(runningWith(preflightRow({ preflight: { outcome: "no_report", found: "Ended without a report" } })));
    const row = planRow(warned, KEY);
    expect(text(row)).toContain("No report");
    expect(text(row)).toContain("Found Ended without a report");
    expect(row).toContain("amber-outline");
    const unresolved = running(runningWith(preflightRow({ preflight: { outcome: "no_report", found: "Ended without a report", reason: "Enable exactly one build-preflight skill in ~/devel/shop." } , details: undefined, sessionStartedAt: undefined })));
    const why = planRow(unresolved, KEY);
    expect(text(why)).toContain("Why Enable exactly one build-preflight skill in ~/devel/shop.");
    expect(why).not.toContain("phase-link");
  });

  it("a preflight marked complete reads Complete with its waived count", () => {
    const page = running(runningWith(preflightRow({ preflight: { outcome: "items" }, waivedChecks: 1, finishedByPerson: true })));
    const row = text(planRow(page, KEY));
    expect(row).toContain("Complete");
    expect(row).toContain("1 check waived");
  });

  it("a planned preflight is the one Preflight row, first in Phases, and says what it comes before (Kiln Follow Your Run UI AC-PLAN-01)", () => {
    const paused = runningWith(preflightRow());
    paused.activities = paused.phases;
    paused.preflight = { planned: { before: "3" } };
    expect(text(planRow(running(paused), "planned-preflight"))).toContain("PF Preflight Checks access before phase 3");
    for (const [before, says] of [["1", "phase 1"], ["end", "the final pull request"]] as const) {
      const documents = documentsFoundSnapshot({ preflight: { planned: { before } } });
      const page = strip(renderPage({ snapshot: documents, config, connected: true }).body);
      expect(planKeys(page).filter(key => /preflight/.test(key))).toEqual(["planned-preflight"]);
      expect(planKeys(page).indexOf("planned-preflight")).toBeLessThan(planKeys(page).indexOf("1"));
      expect(text(planRow(page, "planned-preflight"))).toContain(`Checks access before ${says}`);
    }
  });
});

describe("a running preflight (AC-PREFLIGHT-08)", () => {
  it("names the preflight in the header and offers neither live controls nor a pause, saying why", () => {
    const snapshot = runningWith(preflightRow({ state: "implementing", doneAt: undefined, preflight: {} }));
    snapshot.feature.currentPhaseId = KEY;
    snapshot.current = { ...snapshot.current!, phaseId: KEY };
    expect(headerOf(running(snapshot))).toContain("Running preflight");
    const page = text(running(snapshot));
    // The card names it in full, with PF in its circle, never the activity key or a phase's build steps.
    expect(text(cardsOf(running(snapshot)))).toMatch(/PF Now · preflight Preflight/);
    expect(page).not.toContain(KEY);
    expect(page).toContain("PF");
    // The settings' Extra steps in each phase name the steps; the cards and the plan do not.
    expect(text(cardsOf(running(snapshot)) + tabOf(running(snapshot), "plan"))).not.toMatch(/Deliverable review|Test hardening|Refactor pass/);
    expect(page).toContain("The preflight can’t be messaged or paused.");
    expect(page).not.toContain("When should Kiln pause?");
    expect(page).not.toContain("Stops after the command");
    const detail = text(strip(renderSession({ snapshot, phaseId: KEY, connected: true, now: RUNNING_NOW, lastSeenAt: RUNNING_NOW }).body));
    expect(detail).toContain("The preflight can’t be messaged or paused.");
    expect(detail).not.toContain("Pause & take over");
    expect(detail).not.toMatch(/Pause now|Pause after/);
    expect(detail).not.toContain("Stops after the command");
    expect(detail).toContain("Preflight");
    expect(detail).not.toContain("Preflight check");
    expect(detail).not.toMatch(/Deliverable review|Test hardening|Refactor pass/);
  });
});

describe("the preflight stop (AC-PREFLIGHT-03, mockup state 2)", () => {
  function preflightStop(resumable = true): Snapshot {
    const snapshot = needsYouMessageSnapshot();
    // The pull request session hasn't started, so its row is planned, with Change on the Pull request choice (Kiln Preflight and Pull Request Models AC-SPLIT-01).
    const pullRequest: PhaseView = { id: "planned-pull-request", kind: "final_delivery", title: "Pull request", file: "", state: "planned", plannedActivity: true, finishedByPerson: false, model: { state: "will_run_on", choice: { agentId: "claude_code", agent: "Claude Code", model: "sonnet", modelName: "Sonnet 5.5", effort: "low" }, from: "model_defaults", change: { available: true } } };
    snapshot.activities = [preflightRow({ state: "needs_you", doneAt: undefined, preflight: { outcome: "items" } }), ...snapshot.phases, pullRequest];
    snapshot.feature.currentPhaseId = KEY;
    const stop = snapshot.needsYou!;
    snapshot.needsYou = {
      ...stop, phaseId: KEY, kind: "preflight", resumeOffered: false,
      checks: [{ name: "Preflight", passed: false, facts: ["one", "two"], reason: true }],
      ...(resumable ? { resumeCommand: "cd ~/devel/shop/.worktrees/customer-returns && claude --resume 7c41e2d0-5b9a-4f3e-a1c8-0e6d2b9f4a17" } : { resumeCommand: undefined }),
      preflight: {
        headline: "Preflight: 2 items need you",
        items: ["The cloud sign-in for the development account expires in 8 hours. Run `aws sso login --profile app-dev-longlived`", "The repository's instructions say to ask before spending past the limit, and phase 4 will pass it. Nothing in the requirements authorizes that."],
        nextActivity: { kind: "phase", key: "1", title: "Phase 1 · Return intake" },
        line: "Nothing has been built. Settle these and check again, and Kiln starts Phase 1.",
      },
      markComplete: offerSample({ kind: "preflight", name: "the preflight", checks: [{ name: "Preflight", found: ["one", "two"] }], next: "Kiln starts phase 1 with the items as they are.", resume: false }, { activity: "Preflight", checkRunId: "run-1", items: [], nextActivity: { kind: "phase", key: "1", title: "Phase 1 · Return intake" } }),
    };
    return snapshot;
  }

  it("offers to start again, on its card, a preflight whose session couldn't be launched (Kiln Follow Your Run UI AC-KEEP-01)", () => {
    const snapshot = preflightStop();
    const { preflight: _found, markComplete: _offer, ...stop } = snapshot.needsYou!;
    void _found; void _offer;
    snapshot.needsYou = { ...stop, kind: "done_check", case: "could_not_start", checks: [], startAgain: { available: true } };
    const card = workCard(strip(renderPage({ snapshot, config, now: RUNNING_NOW }).body));
    expect(text(card)).toContain("Or start the preflight again Kiln starts a fresh preflight session, which changes nothing in the repository.");
    expect(/<button[^>]*>(?=Start the preflight again)/.exec(card)![0]).not.toContain("disabled");
  });

  it("shows the report's first line and its items on the card, then the terminal, Check again and going on (Kiln Follow Your Run UI AC-STOP-01, AC-WAIVE-01)", () => {
    const page = strip(renderPage({ snapshot: preflightStop(), now: RUNNING_NOW }).body);
    const card = workCard(page);
    const words = text(card);
    expect(words).toMatch(/Preflight: 2 items need you Nothing has been built\. Settle these and check again, and Kiln starts Phase 1\. The cloud sign-in for the development account expires in 8 hours\. Run aws sso login --profile app-dev-longlived The repository's instructions .* authorizes that\. Settle them in a terminal, then check again cd \S+ && claude --resume 7c41e2d0-5b9a-4f3e-a1c8-0e6d2b9f4a17 Exit Claude there before you press Check again\. Check again Read the session Mark the preflight done anyway The preflight can’t be messaged or paused\.$/);
    expect(card).toContain('<span class="code-inline">aws sso login --profile app-dev-longlived</span>');
    // No reply, no Resume, no line about what an earlier check found, and no last message, which is the report itself.
    expect(card).not.toContain("<textarea");
    expect(words).not.toMatch(/Resume|Checked|Last checked|said last|The build will stop/);
    expect(headerOf(page)).toBe("Needs you Waiting for you Preflight, which found something for you");
  });

  it("offers Change for each phase that hasn't started and on an audit's row, as kiln model does there (Kiln Phase Model Tiers AC-PICK-03; Kiln Accounts and Usage AC-MODELS-03)", () => {
    const snapshot = preflightStop();
    const phase = snapshot.phases.find(row => row.state === "planned" && !row.splitInto)!;
    const opus = { agentId: "claude_code" as const, agent: "Claude Code", model: "opus", modelName: "Opus 5.5", effort: "high" };
    phase.model = { state: "will_run_on", choice: opus, from: "model_defaults", change: { available: true } };
    // The audits' choice is changed with Change on an audit's row.
    snapshot.activities!.push({ id: "planned-delivery-audit", kind: "delivery_audit", title: "Delivery audit", file: "", state: "planned", plannedActivity: true, finishedByPerson: false, model: { state: "will_run_on", choice: opus, from: "model_defaults", change: { available: true } } });
    const page = strip(renderPage({ snapshot, now: RUNNING_NOW }).body);
    expect(text(planRow(page, phase.id))).toContain("Change");
    expect(text(planRow(page, "planned-delivery-audit"))).toContain("Opus 5.5 · high Claude Code Change");
    // The Merge row offers the Pull request choice's Change at the preflight stop (Kiln Preflight and Pull Request Models AC-SPLIT-01).
    const prRow = text(planRow(page, "merge"));
    expect(prRow).toContain("Sonnet 5.5 · low Claude Code");
    expect(prRow).toContain("Change");
    // The preflight's own controls are unchanged: no reply field, no session controls.
    expect(workCard(page)).not.toContain("<textarea");
  });

  it("starts a new session with the items when its own cannot be reopened", () => {
    const words = text(workCard(strip(renderPage({ snapshot: preflightStop(false), now: RUNNING_NOW }).body)));
    expect(words).toContain("Settle them in a terminal, then check again");
    expect(words).not.toContain("claude --resume");
    expect(words).toContain("Check again");
  });
});
