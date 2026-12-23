// Kiln Optional Implementation Steps rendered to HTML: the Extra steps row of the Settings tab
// (Kiln Follow Your Run UI AC-SETTINGS-01, AC-KEEP-01; AC-STEPS-01 to 05), a skipped and an
// asked-to-skip step on the current phase's card and on Progress (AC-SHOW-01, AC-SHOW-02), a phase
// row's skips line (AC-SHOW-03), and an audit skipped at a limit of 0 (AC-ZERO-03).
process.env.TZ = "America/New_York";

import { render } from "svelte/server";
import { describe, expect, it } from "vitest";
import type { PhaseView, Snapshot } from "../../../src/engine/snapshot.js";
import type { OptionalStep } from "../../../src/state/optional-steps.js";
import { auditLoopsView, completeSnapshot, documentsFoundSnapshot, RUNNING_NOW, runningSnapshot } from "../../../src/test-support/sample-snapshots.js";
import { sampleSettingsRows } from "../../../src/test-support/sample-tabs.js";
import ProgressSteps from "../components/ProgressSteps.svelte";
import { planRow, settingRow, tabOf } from "../test-support/page-parts.js";
import { renderPage } from "../test-support/render-page.js";

const config = { token: "t", base: "/customer-returns" };
const strip = (markup: string) => markup.replace(/<!--[\s\S]*?-->/g, "");
const text = (markup: string) => markup.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/\s+/g, " ").trim();
const documentsFound = (snapshot: Snapshot, connected = true) => strip(renderPage({ snapshot, config, connected }).body);
const running = (snapshot: Snapshot, connected = true) => strip(renderPage({ snapshot, connected, now: RUNNING_NOW, lastSeenAt: RUNNING_NOW }).body);
/** The Extra steps row, its control and the lines beneath it. */
const section = (html: string) => settingRow(html, "extra_steps");
/** Each step's name with whether it is on, in the row's order. */
const steps = (html: string) => [...section(html).matchAll(/<button[^>]*aria-pressed="(true|false)" data-step="([^"]+)"([^>]*)>/g)].map(match => ({ step: match[2], on: match[1] === "true", canChange: !/\sdisabled/.test(match[3]!) }));
const stepLine = (html: string) => html.match(/<ol class="steps[\s\S]*?<\/ol>/)?.[0] ?? "";

/** The snapshot with these steps left out, as the engine's own rows give them. */
const stepsOff = (snapshot: Snapshot, off: OptionalStep[], moments: Parameters<typeof sampleSettingsRows>[0] = {}) => { snapshot.settingsRows = sampleSettingsRows(moments, { stepsOff: off }); return snapshot; };

describe("Extra steps in each phase (Kiln Follow Your Run UI AC-SETTINGS-01; AC-STEPS-01, AC-STEPS-02)", () => {
  it("offers the three steps a phase can leave out, all on, and says every new PRD starts so, before a start and during a run", () => {
    for (const html of [documentsFound(documentsFoundSnapshot()), running(runningSnapshot())]) {
      expect(steps(html)).toEqual(["deliverable_review", "test_hardening", "refactor_pass"].map(step => ({ step, on: true, canChange: true })));
      expect(text(section(html))).toMatch(/^Extra steps in each phase Every new PRD starts with all three on Deliverable review Test hardening Refactor pass/);
      expect(text(section(html))).not.toMatch(/Skipped\.|Always runs/);
    }
  });

  it("keeps the row in its place, its steps as they ran, once the build is over", () => {
    const html = running(stepsOff(runningSnapshot(), ["refactor_pass"], { runStarted: true, buildOver: true }));
    expect(steps(html)).toEqual([["deliverable_review", true], ["test_hardening", true], ["refactor_pass", false]].map(([step, on]) => ({ step, on, canChange: false })));
    expect(section(html)).toMatch(/data-fixed[^>]*>.*Done/s);
  });
});

describe("a step that is off says what skipping it costs (AC-STEPS-03)", () => {
  /** What stands under the row for each step that is off: its name, then its line. */
  const lines = (html: string) => text(section(html).match(/<dl class="lines[^"]*" data-steps-off[\s\S]*?<\/dl>/)?.[0] ?? "");

  it("names each step that is off with its own line, which follows whether its audit can still run", () => {
    const open = stepsOff(runningSnapshot(), ["deliverable_review", "test_hardening", "refactor_pass"]);
    open.auditLoops = auditLoopsView();
    expect(lines(running(open))).toBe("Deliverable review Skipped. A missed criterion is first caught by the delivery audit after the last phase. Test hardening Skipped. The test audit after the last phase finds the gaps and fixes them then. Refactor pass Skipped. Nothing tidies this code later.");

    const closed = stepsOff(runningSnapshot(), ["deliverable_review", "test_hardening"]);
    closed.auditLoops = auditLoopsView({ delivery: { used: 0, limit: 0, closed: true, floor: 0, skipped: true }, test: { used: 4, limit: 4, closed: true, floor: 4, skipped: false } });
    expect(lines(running(closed))).toBe("Deliverable review Skipped. Nothing in this run checks the phases still to come against the acceptance criteria. Test hardening Skipped. Each phase still writes its tests, and the full suite must pass before it commits. Nothing strengthens the tests later.");

    // The delivery audit closed at 0, the test audit still open: each line follows its own audit.
    const mixed = stepsOff(runningSnapshot(), ["deliverable_review", "test_hardening"]);
    mixed.auditLoops = auditLoopsView({ delivery: { used: 0, limit: 0, closed: true, floor: 0, skipped: true } });
    expect(lines(running(mixed))).toBe("Deliverable review Skipped. Nothing in this run checks the phases still to come against the acceptance criteria. Test hardening Skipped. The test audit after the last phase finds the gaps and fixes them then.");
  });
});

describe("a change during the run applies from the next phase (AC-STEPS-05)", () => {
  it("says so under the steps while a phase is under way, naming it, and not otherwise, and keeps every step changeable", () => {
    const snapshot = runningSnapshot();
    snapshot.estimates = { ...snapshot.estimates, carryingOn: ["2b"] };
    const html = running(snapshot);
    expect(text(section(html))).toContain("A change applies from the next phase to start. Phase 2b keeps the steps it started with.");
    expect(steps(html).every(step => step.canChange)).toBe(true);
    snapshot.estimates = { ...snapshot.estimates, carryingOn: [] };
    expect(text(section(running(snapshot)))).not.toContain("A change applies");
  });
});

/** Phase 2b asked to skip test hardening and the refactor pass, with deliverable review run though asked to skip it. */
function skipping(): Snapshot {
  const snapshot = runningSnapshot();
  snapshot.current!.steps = [
    { name: "Build", state: "finished", startedAt: "2026-10-17T14:58:00Z" },
    { name: "Deliverable review", state: "current", startedAt: "2026-10-17T15:44:16Z", askedToSkip: true },
    { name: "Test hardening", state: "skipped" },
    { name: "Test & commit", state: "unreached" },
    { name: "Refactor pass", state: "skipped" },
    { name: "Push", state: "unreached" },
  ];
  return snapshot;
}

describe("a skipped step on the current phase's card (AC-SHOW-01, AC-SHOW-02)", () => {
  it("strikes a skipped step through and marks it skipped, and marks a step run anyway asked to skip", () => {
    const line = stepLine(running(skipping()));
    expect(line).toMatch(/<li class="skipped[^"]*"><s class="name[^"]*">Test hardening<\/s><span class="mark[^"]*">skipped<\/span><\/li>/);
    expect(line).toMatch(/<li class="skipped[^"]*"><s class="name[^"]*">Refactor pass<\/s>/);
    expect(text(line)).toBe("Build Deliverable review asked to skip Test hardening skipped Test & commit Refactor pass skipped Push");
    expect(line).toMatch(/<li class="current[^"]*">[\s\S]*?Deliverable review<span class="mark/);
  });
});

describe("a skipped step on Progress (AC-SHOW-01, AC-SHOW-02, mockup 6 A and B)", () => {
  const progress = (phaseStarted: boolean) => text(strip(render(ProgressSteps, { props: { steps: skipping().current!.steps, live: true, reviewerWorking: true, phaseStarted, now: RUNNING_NOW } }).body));

  it("says a skipped step was turned off in the PRD's settings, in place of what starts it", () => {
    const words = progress(true);
    expect(words).toContain("Test hardening skipped Turned off in this PRD’s settings when the phase started");
    expect(words).toContain("Refactor pass skipped Turned off in this PRD’s settings when the phase started");
    expect(words).not.toContain("Starts when the session calls the test-hardening skill");
    expect(progress(false)).toContain("Test hardening skipped Turned off in this PRD’s settings, so this phase will skip it");
  });

  it("says a step run anyway was asked to skip and names the reviewer subagent as what Kiln saw", () => {
    expect(progress(true)).toContain("Deliverable review asked to skip 11:44 AM deliverable-review’s reviewer subagent started; it is working. This phase was asked to skip it. (reviewer subagent)");
  });
});

describe("a phase's row in the plan says what it skips (AC-SHOW-03)", () => {
  it("shows the row's one line during the run, and none on a row with nothing to name", () => {
    const snapshot = runningSnapshot();
    snapshot.phases = snapshot.phases.map(row => row.id === "2b" ? { ...row, skips: { when: "skipping", steps: ["refactor_pass"], ranAnyway: ["deliverable_review"] } } : row.id === "3" ? { ...row, skips: { when: "will_skip", steps: ["test_hardening", "refactor_pass"], ranAnyway: [] } } : row);
    const html = running(snapshot);
    expect(text(planRow(html, "2b"))).toContain("Skipping the refactor pass. Deliverable review ran, though this phase was asked to skip it");
    expect(text(planRow(html, "3"))).toContain("Will skip test hardening and the refactor pass");
    expect(text(planRow(html, "4"))).not.toMatch(/skip/i);
  });

  it("shows it on Documents found's plan before Start", () => {
    const snapshot = documentsFoundSnapshot();
    snapshot.documents!.plan!.phases = snapshot.documents!.plan!.phases.map(phase => phase.id === "1" ? { ...phase, skips: { when: "will_skip", steps: ["deliverable_review", "test_hardening", "refactor_pass"], ranAnyway: [] } } : phase);
    const html = documentsFound(snapshot);
    expect(text(planRow(html, "1"))).toContain("Will skip deliverable review, test hardening and the refactor pass");
    expect(text(planRow(html, "3"))).not.toContain("Will skip");
  });
});

describe("the requirements final review's phase plan says what each phase will skip (AC-SHOW-03)", () => {
  it("shows each phase row's line there, and none on a row with nothing to name", () => {
    const base = runningSnapshot();
    const requirements: Snapshot["requirements"] = {
      origin: { kind: "brief", path: "source-material/count-boxes", title: "Count boxes", files: ["source-material/count-boxes/count-boxes-brief.md"], commit: "a".repeat(40), committedAt: "2026-11-27T13:00:00Z" },
      plan: { status: "read", agent: "Claude Code", methodUpdatedAt: "2026-11-19T15:00:00Z", readAt: "2026-11-27T13:01:00Z", canReadAgain: true },
      rows: [], feedback: [],
      review: { kind: "final", file: "docs/prds/count-boxes/count-boxes-stakeholder-review.html", readySince: "2026-11-27T15:00:00Z", openAssumptions: 0, freshSessionCommand: "claude" },
      build: { refinementConfirmation: "not_needed" },
    };
    const phases = base.phases.filter(row => ["1", "2"].includes(row.id)).map(row => ({ ...row, state: "planned" as const, ...(row.id === "1" ? { skips: { when: "will_skip" as const, steps: ["test_hardening" as const, "refactor_pass" as const], ranAnyway: [] } } : { skips: undefined }) }));
    const html = strip(renderPage({ snapshot: { ...base, requirements, phases, preflight: { planned: { before: "1" } } }, config, connected: true }).body);
    expect(text(planRow(html, "1"))).toContain("Will skip test hardening and the refactor pass");
    expect(text(planRow(html, "2"))).not.toMatch(/skip/i);
    expect(text(planRow(html, "planned-preflight"))).toContain("Preflight");
    expect(text(planRow(html, "planned-preflight"))).not.toMatch(/skip/i);
  });
});

describe("a requirements run's screens before a Start (AC-STEPS-01)", () => {
  it("have the steps and both audit limits on the Settings tab, and change nothing while Kiln is away", () => {
    const origin: NonNullable<Snapshot["requirements"]>["origin"] = { kind: "brief", path: "source-material/count-boxes", title: "Count boxes", files: ["source-material/count-boxes/count-boxes-brief.md"], commit: "a".repeat(40), committedAt: "2026-11-27T13:00:00Z" };
    const plan: NonNullable<Snapshot["requirements"]>["plan"] = { status: "read", agent: "Claude Code", methodUpdatedAt: "2026-11-19T15:00:00Z", readAt: "2026-11-27T13:01:00Z", canReadAgain: true };
    const base = runningSnapshot();
    const beforeStart = { ...base, phases: [], requirements: { origin, plan, rows: [], feedback: [] } };
    const finalReview = { ...base, requirements: { origin, plan, rows: [], feedback: [], review: { kind: "final" as const, file: "docs/prds/count-boxes/count-boxes-stakeholder-review.html", readySince: "2026-11-27T15:00:00Z", openAssumptions: 0, freshSessionCommand: "claude" }, build: { refinementConfirmation: "not_needed" as const } } };
    for (const snapshot of [beforeStart, finalReview]) for (const connected of [true, false]) {
      const html = strip(renderPage({ snapshot, config, connected }).body);
      expect(steps(html)).toHaveLength(3);
      for (const key of ["delivery_audit_loops", "test_audit_loops"]) expect(settingRow(html, key)).toContain("data-loops");
      expect(/<section id="settings-sheet"[^>]*><fieldset[^>]*\sdisabled/.test(tabOf(html, "settings"))).toBe(!connected);
    }
  });
});

describe("an audit skipped at a limit of 0 (AC-ZERO-03)", () => {
  const skippedAudit: PhaseView = { id: "planned-delivery-audit", kind: "delivery_audit", title: "Delivery audit", file: "", state: "planned", plannedActivity: true, finishedByPerson: false, skippedByLimit: true };

  it("says skipped for this PRD in place of its model on the run's plan, with no Change, its state Skipped", () => {
    const snapshot = runningSnapshot();
    snapshot.phases = [...snapshot.phases, skippedAudit];
    const row = planRow(running(snapshot), "planned-delivery-audit");
    expect(text(row)).toBe("DA Delivery audit Skipped for this PRD Skipped");
    expect(row).not.toContain("Change");
  });

  it("says who ran an audit run by hand on both plans, when and in which commit, Done (Kiln Pick Up Work Built by Hand AC-HAND-02)", () => {
    const planned: PhaseView = { id: "planned-delivery-audit", kind: "delivery_audit", title: "Delivery audit", file: "", state: "planned", plannedActivity: true, finishedByPerson: false };
    const counted: PhaseView = { ...planned, state: "done", byHand: { commit: "4c1e7a2", committedAt: "2026-12-11T15:00:00Z", subject: "docs(returns): delivery audit complete (whole PRD)" } };
    const ran = "Run by hand · Dec 11 · “docs(returns): delivery audit complete (whole PRD)”";
    const snapshot = runningSnapshot();
    snapshot.phases = [...snapshot.phases, counted];
    expect(text(planRow(running(snapshot), "planned-delivery-audit"))).toBe(`DA Delivery audit Checks every criterion is built and reachable ${ran} Done`);
    const before = documentsFoundSnapshot({ preflight: { planned: { before: "planned-test-audit" } } });
    before.activities = [counted, { ...planned, id: "planned-test-audit", kind: "test_audit", title: "Test audit" }];
    const page = documentsFound(before);
    expect(text(planRow(page, "planned-delivery-audit"))).toBe(`DA Delivery audit Checks every criterion is built and reachable ${ran} Done`);
    // Preflight stays the first row of Phases, and says which step it comes before.
    expect(text(planRow(page, "planned-preflight"))).toContain("Checks access before the test audit");
  });

  it("says it on Documents found's audit row before Start", () => {
    const snapshot = documentsFoundSnapshot();
    snapshot.activities = [skippedAudit];
    expect(text(planRow(documentsFound(snapshot), "planned-delivery-audit"))).toBe("DA Delivery audit Skipped for this PRD Skipped");
  });

  it("says on the finished page's Closing audits that an audit was skipped, in place of a count", () => {
    const snapshot = completeSnapshot();
    snapshot.delivered = { loops: { delivery: { used: 0, limit: 0, skipped: true }, test: { used: 1, limit: 4, skipped: false } }, forYou: { items: [], afterDelivery: [] }, pullRequests: [] };
    const html = strip(renderPage({ snapshot, connected: true, now: RUNNING_NOW, lastSeenAt: RUNNING_NOW }).body);
    expect(text(html.match(/<section class="card closing-audits[\s\S]*?<\/section>/)?.[0] ?? "")).toBe("Closing audits Delivery audit skipped (max 0) Test audit 1 loop (max 4)");
  });

  it("says under a limit at 0 that the audit is skipped, what is left unchecked and what a new PRD starts with (Kiln Follow Your Run UI AC-DEFAULTS-04)", () => {
    const snapshot = documentsFoundSnapshot();
    snapshot.settingsRows = sampleSettingsRows({}, { auditLoops: { deliveryLimit: 0, testLimit: 0 } }, { newPrdLoops: { deliveryLimit: 3, testLimit: 4 } });
    const html = documentsFound(snapshot);
    expect(text(settingRow(html, "delivery_audit_loops"))).toContain("At 0 the delivery audit is skipped, so nothing checks afterwards that every criterion was built. Every new PRD starts with 3 − 0 +");
    expect(text(settingRow(html, "test_audit_loops"))).toContain("At 0 the test audit is skipped, so nothing checks afterwards that the tests would notice a broken criterion. Every new PRD starts with 4 − 0 +");
  });
});
