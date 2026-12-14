// Kiln Optional Implementation Steps rendered to HTML (mockups 1 to 6): the Each implementation
// phase runs section on Documents found and in the run's settings (AC-STEPS-01 to 05), a skipped
// and an asked-to-skip step on the current phase's card and on Progress (AC-SHOW-01, AC-SHOW-02),
// a phase row's skips line (AC-SHOW-03), and an audit skipped at a limit of 0 (AC-ZERO-03).
process.env.TZ = "America/New_York";

import { render } from "svelte/server";
import { describe, expect, it } from "vitest";
import type { PhaseView, Snapshot } from "../../../src/engine/snapshot.js";
import { auditLoopsView, completeSnapshot, documentsFoundSnapshot, RUNNING_NOW, runningSnapshot } from "../../../src/test-support/sample-snapshots.js";
import OptionalStepsSettings from "../components/OptionalStepsSettings.svelte";
import ProgressSteps from "../components/ProgressSteps.svelte";
import Complete from "./Complete.svelte";
import DocumentsFound from "./DocumentsFound.svelte";
import Requirements from "./Requirements.svelte";
import Running from "./Running.svelte";

const config = { token: "t", base: "/customer-returns" };
const strip = (markup: string) => markup.replace(/<!--[\s\S]*?-->/g, "");
const text = (markup: string) => markup.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/\s+/g, " ").trim();
const documentsFound = (snapshot: Snapshot, connected = true) => strip(render(DocumentsFound, { props: { snapshot, config, connected } }).body);
const running = (snapshot: Snapshot, connected = true) => strip(render(Running, { props: { snapshot, connected, now: RUNNING_NOW, lastSeenAt: RUNNING_NOW } }).body);
const section = (html: string) => html.match(/<fieldset class="steps-settings[\s\S]*?<\/fieldset>/)?.[0] ?? "";
const stepLine = (html: string) => html.match(/<ol class="steps[\s\S]*?<\/ol>/)?.[0] ?? "";
const planRow = (html: string, id: string) => html.match(new RegExp(`<li[^>]*data-phase="${id}"[\\s\\S]*?</li>`))?.[0] ?? "";

const stepsOff = (snapshot: Snapshot, off: Partial<Snapshot["settings"]["steps"]>) => { snapshot.settings.steps = { ...snapshot.settings.steps, ...off }; return snapshot; };

describe("Each implementation phase runs (AC-STEPS-01, AC-STEPS-02)", () => {
  it("lists six steps directly above the Audit loops on Documents found, the fixed ones ticked and unchangeable, every optional one ticked", () => {
    const html = documentsFound(documentsFoundSnapshot());
    const steps = section(html);
    expect(text(steps)).toMatch(/^Each implementation phase runs Build Always runs Deliverable review A fresh reviewer .* Test hardening A second pass .* Test & commit Always runs Refactor pass Tidies the code .* Push Always runs$/);
    expect([...steps.matchAll(/<input id="step-(\w+)" type="checkbox"([^>]*)>/g)].map(match => [match[1], /checked/.test(match[2]!)])).toEqual([["deliverableReview", true], ["testHardening", true], ["refactorPass", true]]);
    // Directly above the Audit loops settings.
    expect(html.indexOf('<fieldset class="loops')).toBeGreaterThan(html.indexOf("</fieldset>", html.indexOf('<fieldset class="steps-settings')));
    expect(html.slice(html.indexOf("</fieldset>", html.indexOf('<fieldset class="steps-settings')) + "</fieldset>".length, html.indexOf('<fieldset class="loops')).trim()).toBe("");
    expect(text(steps)).not.toContain("Skipped.");
  });

  it("appears in the run's settings too, directly above the Audit loops, disabled as the loop limits are while Kiln is away", () => {
    const html = running(runningSnapshot(), false);
    const steps = section(html);
    expect(text(steps)).toMatch(/^Each implementation phase runs Build Always runs Deliverable review A fresh reviewer .* Test hardening A second pass .* Test & commit Always runs Refactor pass Tidies the code .* Push Always runs$/);
    expect(steps.match(/<input id="step-\w+" type="checkbox"[^>]*disabled/g)).toHaveLength(3);
    expect(html).toMatch(/<input id="loops-deliveryLimit"[^>]*disabled/);
    const end = html.indexOf("</fieldset>", html.indexOf('<fieldset class="steps-settings')) + "</fieldset>".length;
    expect(html.indexOf('<fieldset class="loops')).toBeGreaterThan(end);
    expect(html.slice(end, html.indexOf('<fieldset class="loops')).trim()).toBe("");
  });

  it("gives Build, Test & commit and Push a tick and Always runs, with no box to change them, in both places", () => {
    for (const html of [documentsFound(documentsFoundSnapshot()), running(runningSnapshot())]) {
      const rows = [...section(html).matchAll(/<li class="step[^"]*">([\s\S]*?)<\/li>/g)].map(match => match[1]!);
      expect(rows).toHaveLength(6);
      const fixed = [rows[0]!, rows[3]!, rows[5]!];
      expect(fixed.map(row => text(row))).toEqual(["Build Always runs", "Test & commit Always runs", "Push Always runs"]);
      for (const row of fixed) {
        expect(row).toMatch(/<span class="dot[^"]*"><svg[\s\S]*?<path d="M3 8\.5l3 3 7-7"><\/path>/);
        expect(row).not.toContain("<input");
      }
    }
  });
});

describe("a step that is off says what skipping it costs (AC-STEPS-03)", () => {
  it("dims an off step and follows whether its audit can still run", () => {
    const open = stepsOff(runningSnapshot(), { deliverableReview: false, testHardening: false, refactorPass: false });
    open.auditLoops = auditLoopsView();
    const words = text(section(running(open)));
    expect(words).toContain("Skipped. A missed criterion is first caught by the delivery audit after the last phase.");
    expect(words).toContain("Skipped. The test audit after the last phase finds the gaps and fixes them then.");
    expect(words).toContain("Skipped. Nothing tidies this code later.");
    expect(section(running(open))).toMatch(/<label class="name[^"]* off" for="step-testHardening">/);

    const closed = stepsOff(runningSnapshot(), { deliverableReview: false, testHardening: false });
    closed.auditLoops = auditLoopsView({ delivery: { used: 0, limit: 0, closed: true, floor: 0, skipped: true }, test: { used: 4, limit: 4, closed: true, floor: 4, skipped: false } });
    const closedWords = text(section(running(closed)));
    expect(closedWords).toContain("Skipped. Nothing in this run checks the phases still to come against the acceptance criteria.");
    expect(closedWords).toContain("Skipped. Each phase still writes its tests, and the full suite must pass before it commits. Nothing strengthens the tests later.");
  });

  it("puts each off step's line under its own step's sentence, each following its own audit", () => {
    const rowOf = (html: string, key: string) => text(section(html).match(new RegExp(`<li class="step[^"]*">(?:(?!</li>)[\\s\\S])*?id="step-${key}"[\\s\\S]*?</li>`))?.[0] ?? "");
    // The delivery audit closed at 0, the test audit still open.
    const mixed = stepsOff(runningSnapshot(), { deliverableReview: false, testHardening: false, refactorPass: false });
    mixed.auditLoops = auditLoopsView({ delivery: { used: 0, limit: 0, closed: true, floor: 0, skipped: true } });
    const html = running(mixed);
    expect(rowOf(html, "deliverableReview")).toBe("Deliverable review A fresh reviewer checks the phase against its acceptance criteria, and the phase fixes what it finds. Skipped. Nothing in this run checks the phases still to come against the acceptance criteria.");
    expect(rowOf(html, "testHardening")).toBe("Test hardening A second pass over the phase’s tests that adds missing proof and replaces weak or mocked tests. Skipped. The test audit after the last phase finds the gaps and fixes them then.");
    expect(rowOf(html, "refactorPass")).toBe("Refactor pass Tidies the code the phase touched where its structure got in the way. Most phases need none. Skipped. Nothing tidies this code later.");
  });
});

describe("the question before deliverable review is skipped (AC-STEPS-04)", () => {
  const steps = { deliverableReview: true, testHardening: true, refactorPass: true };
  const drawn = (canRun: { delivery: boolean; test: boolean }, asking: boolean) => strip(render(OptionalStepsSettings, { props: { steps, canRun, config, asking } }).body);

  it("asks in place under Deliverable review, the box still ticked, with Skip it and Keep it on", () => {
    const html = drawn({ delivery: true, test: true }, true);
    const ask = html.match(/<span class="ask[\s\S]*?Keep it on<\/button><\/span><\/span>/)?.[0] ?? "";
    expect(text(ask)).toBe("Skip deliverable review? It is the only check inside a phase that the build does what the requirements ask. Without it, a missed criterion is first caught by the delivery audit after the last phase, and repairing it then takes another phase. Skip it Keep it on");
    expect(html.indexOf("Skip deliverable review?")).toBeGreaterThan(html.indexOf('for="step-deliverableReview"'));
    expect(html.indexOf("Skip deliverable review?")).toBeLessThan(html.indexOf('id="step-testHardening"'));
    expect(html).toMatch(/<input id="step-deliverableReview" type="checkbox" checked/);
  });

  it("says nothing in the run would catch it while no delivery audit can run, and is absent until asked", () => {
    expect(text(drawn({ delivery: false, test: true }, true))).toContain("Without it, nothing in this run checks the phases still to come against the acceptance criteria. Skip it Keep it on");
    expect(drawn({ delivery: true, test: true }, false)).not.toContain("Skip deliverable review?");
  });
});

describe("a change during the run applies from the next phase (AC-STEPS-05)", () => {
  it("says so under the steps while a phase is under way, naming it, and not otherwise", () => {
    const snapshot = runningSnapshot();
    snapshot.settings.steps = { ...snapshot.settings.steps, testHardening: false, underWay: { id: "2b", title: "Store credit" } };
    expect(text(section(running(snapshot)))).toMatch(/Push Always runs A change applies from the next phase to start\. Phase 2b keeps the steps it started with\.$/);
    expect(text(section(running(runningSnapshot())))).not.toContain("A change applies");
  });

  it("keeps every box enabled while Kiln runs and is connected, with a phase under way or not", () => {
    const snapshot = runningSnapshot();
    snapshot.settings.steps = { ...snapshot.settings.steps, underWay: { id: "2b", title: "Store credit" } };
    for (const html of [running(snapshot), running(runningSnapshot())]) {
      const boxes = section(html).match(/<input id="step-\w+" type="checkbox"[^>]*>/g) ?? [];
      expect(boxes).toHaveLength(3);
      for (const box of boxes) expect(box).not.toContain("disabled");
    }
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
    expect(progress(true)).toContain("Deliverable review asked to skip deliverable-review’s reviewer subagent started; it is working. This phase was asked to skip it. 11:44 reviewer subagent");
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
    const html = strip(render(Requirements, { props: { snapshot: { ...base, requirements, phases, preflight: { planned: { before: "1" } } }, config, connected: true } }).body);
    expect(text(planRow(html, "1"))).toContain("Will skip test hardening and the refactor pass");
    expect(text(planRow(html, "2"))).not.toMatch(/skip/i);
    expect(text(planRow(html, "preflight-planned"))).toContain("Preflight");
    expect(text(planRow(html, "preflight-planned"))).not.toMatch(/skip/i);
  });
});

describe("a requirements run's screens before a Start show both sections (AC-STEPS-01, mockup 7)", () => {
  const origin: NonNullable<Snapshot["requirements"]>["origin"] = { kind: "brief", path: "source-material/count-boxes", title: "Count boxes", files: ["source-material/count-boxes/count-boxes-brief.md"], commit: "a".repeat(40), committedAt: "2026-11-27T13:00:00Z" };
  const plan: NonNullable<Snapshot["requirements"]>["plan"] = { status: "read", agent: "Claude Code", methodUpdatedAt: "2026-11-19T15:00:00Z", readAt: "2026-11-27T13:01:00Z", canReadAgain: true };
  const screens = (connected: boolean) => {
    const base = runningSnapshot();
    const beforeStart = { ...base, phases: [], requirements: { origin, plan, rows: [], feedback: [] } };
    const finalReview = { ...base, requirements: { origin, plan, rows: [], feedback: [], review: { kind: "final" as const, file: "docs/prds/count-boxes/count-boxes-stakeholder-review.html", readySince: "2026-11-27T15:00:00Z", openAssumptions: 0, freshSessionCommand: "claude" }, build: { refinementConfirmation: "not_needed" as const } } };
    return [beforeStart, finalReview].map(snapshot => strip(render(Requirements, { props: { snapshot, config, connected } }).body));
  };

  it("draws the steps directly above the Audit loops in the settings panel, ahead of the Accounts card and the Start button", () => {
    for (const html of screens(true)) {
      expect(text(section(html))).toMatch(/^Each implementation phase runs Build Always runs Deliverable review .* Push Always runs$/);
      const end = html.indexOf("</fieldset>", html.indexOf('<fieldset class="steps-settings')) + "</fieldset>".length;
      expect(html.slice(end, html.indexOf('<fieldset class="loops')).trim()).toBe("");
      expect(html.match(/<fieldset class="loops[\s\S]*?<\/fieldset>/)?.[0]).toContain("Max test audit loops");
      expect(html.indexOf("Accounts")).toBeGreaterThan(html.indexOf('<fieldset class="loops'));
      expect(html.indexOf('class="start')).toBeGreaterThan(html.indexOf('<fieldset class="loops'));
      expect(section(html).match(/<input id="step-\w+" type="checkbox"[^>]*disabled/g)).toBeNull();
      expect(html).not.toMatch(/<input id="loops-\w+"[^>]*disabled/);
    }
  });

  it("disables both sections while Kiln is away, as Start is", () => {
    for (const html of screens(false)) {
      expect(section(html).match(/<input id="step-\w+" type="checkbox"[^>]*disabled/g)).toHaveLength(3);
      expect(html).toMatch(/<input id="loops-deliveryLimit"[^>]*disabled/);
      expect(html).toMatch(/<input id="loops-testLimit"[^>]*disabled/);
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
    expect(text(planRow(running(snapshot), "planned-delivery-audit"))).toBe(`DA Delivery audit ${ran} Done`);
    const before = documentsFoundSnapshot({ preflight: { planned: { before: "planned-test-audit" } } });
    before.activities = [counted, { ...planned, id: "planned-test-audit", kind: "test_audit", title: "Test audit" }];
    const page = documentsFound(before);
    expect(text(planRow(page, "planned-delivery-audit"))).toBe(`DA Delivery audit done ${ran}`);
    // The preflight comes before the first step Kiln runs, so after the audit it doesn't.
    expect(page.indexOf("PF</span>")).toBeGreaterThan(page.indexOf('data-phase="planned-delivery-audit"'));
    expect(page.indexOf("PF</span>")).toBeLessThan(page.indexOf('data-phase="planned-test-audit"'));
  });

  it("says it on Documents found's audit row before Start", () => {
    const snapshot = documentsFoundSnapshot();
    snapshot.activities = [skippedAudit];
    expect(text(planRow(documentsFound(snapshot), "planned-delivery-audit"))).toBe("DA Delivery audit Skipped for this PRD");
  });

  it("says on the finished page's Closing audits that an audit was skipped, in place of a count", () => {
    const snapshot = completeSnapshot();
    snapshot.delivered = { loops: { delivery: { used: 0, limit: 0, skipped: true }, test: { used: 1, limit: 4, skipped: false } }, forYou: { items: [], afterDelivery: [] }, pullRequests: [] };
    const html = strip(render(Complete, { props: { snapshot, connected: true, now: RUNNING_NOW, lastSeenAt: RUNNING_NOW } }).body);
    expect(text(html.match(/<section class="card closing-audits[\s\S]*?<\/section>/)?.[0] ?? "")).toBe("Closing audits Delivery audit skipped (max 0) Test audit 1 loop (max 4)");
  });

  it("says under a limit at 0 that the audit is skipped and what is left unchecked, and the field takes 0", () => {
    const snapshot = documentsFoundSnapshot();
    snapshot.auditLoops = auditLoopsView({ settings: { deliveryLimit: 0, testLimit: 0 } });
    const loops = documentsFound(snapshot).match(/<fieldset class="loops[\s\S]*?<\/fieldset>/)?.[0] ?? "";
    expect(text(loops)).toContain("Set either limit to 0 to skip that audit.");
    expect(text(loops)).toContain("At 0 the delivery audit is skipped, so nothing checks afterwards that every criterion was built.");
    expect(text(loops)).toContain("At 0 the test audit is skipped, so nothing checks afterwards that the tests would notice a broken criterion.");
    expect(loops).toMatch(/<input id="loops-deliveryLimit" type="number" min="0"[^>]*value="0"/);
  });
});
