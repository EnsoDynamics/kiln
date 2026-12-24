// Feedback at any time, as the screens show it (Kiln Requirements Stages AC-NOTE-01, AC-TALK-02,
// AC-TALK-04, AC-EARLY-03, AC-EARLY-05, AC-FINAL-02): the draft note marked as waiting for
// nothing, each message's state, the commit on the plan row, Stop here again only at the early
// review, and the early review setting fixed once the refinement finished. The engine side is
// proved in src/requirements/feedback.integration.test.ts.
process.env.TZ = "America/New_York";

import { render } from "svelte/server";
import { expect, it } from "vitest";
import type { RequirementsView, Snapshot } from "../../../src/engine/snapshot.js";
import { runningSnapshot } from "../../../src/test-support/sample-snapshots.js";
import RequirementsFeedback from "../components/RequirementsFeedback.svelte";
import PhasePlan from "../components/PhasePlan.svelte";
import SettingsPanel from "../components/SettingsPanel.svelte";
import Requirements from "./Requirements.svelte";
import Running from "./Running.svelte";
import LiveComposer from "../components/LiveComposer.svelte";

const text = (markup: string) => markup.replace(/<!--[\s\S]*?-->/g, "").replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&#39;|&apos;/g, "'").replace(/\s+/g, " ").replace(/ ([.,])/g, "$1").trim();
const requirements = (change: Partial<RequirementsView> = {}): RequirementsView => ({
  origin: { kind: "brief", path: "source-material/count-boxes", title: "Count boxes", files: ["source-material/count-boxes/count-boxes-brief.md"], commit: "a".repeat(40), committedAt: "2026-11-27T13:00:00Z" },
  plan: { status: "failed", agent: "Claude Code", failure: { reason: "The session reading the plan ended without returning a plan.", at: "2026-11-27T13:01:00Z" }, canReadAgain: true },
  rows: [{ key: "autonomous-prd-refinement#1", title: "Refine the PRD", state: "done", pushedSha: "7c2e4f1aaaaaaaa", feedback: [{ sentAt: "2026-11-27T14:40:00Z", appliedAt: "2026-11-27T14:52:00Z", commit: "5c7d2e0bbbbbbbb" }] }],
  feedback: [
    { id: "m-1", text: "Store staff look up counts too.", at: "2026-11-27T14:40:00Z", state: "applied", appliedAt: "2026-11-27T14:52:00Z", appliedCommit: "5c7d2e0bbbbbbbb" },
    { id: "m-2", text: "Boxes can be empty.", at: "2026-11-27T14:41:00Z", state: "read", readAt: "2026-11-27T14:43:00Z" },
    { id: "m-3", text: "Show the date.", at: "2026-11-27T14:42:00Z", state: "sent" },
    { id: "m-4", text: "Count crates.", at: "2026-11-27T14:44:00Z", state: "waiting" },
  ],
  ...change,
});
const withRequirements = (view: RequirementsView, settings: Partial<Snapshot["settings"]> = {}): Snapshot => { const base = runningSnapshot(); return { ...base, requirements: view, settings: { ...base.settings, ...settings } }; };
const feedbackBox = (snapshot: Snapshot, connected = true) => text(render(RequirementsFeedback, { props: { snapshot, connected } }).body);
const review = (kind: "early" | "final") => ({ kind, file: "docs/prds/count-boxes/count-boxes-stakeholder-review.html", readySince: "2026-11-27T15:00:00Z", openAssumptions: 2, freshSessionCommand: "claude" });

it("enables requirements Start only after the needed agent's billing check allows a launch", () => {
  const snapshot = withRequirements(requirements(), { baseCheck: "ok" });
  const agent = snapshot.agents.find(agent => agent.agentId === "claude_code")!;
  const billing = { executionId: "requirements", pending: true, canLaunch: false };
  agent.billing = billing;
  const page = () => render(Requirements, { props: { snapshot, config: { token: "t", base: "/count-boxes" }, connected: true } }).body;
  expect(page()).toMatch(/<button[^>]*disabled[^>]*>Start<\/button>/);
  expect(text(page())).toContain("Checking Claude settings");
  billing.pending = false;
  // Once read, the engine's own reading holds Start, naming the account's card (Kiln Home Status and Navigation AC-BILL-01).
  snapshot.settings.models.spendingHold = "Billing holds PRD refinement. Allow separate charges in the Anthropic API card.";
  expect(page()).toMatch(/<button[^>]*disabled[^>]*>Start<\/button>/);
  expect(text(page())).toContain("Billing holds PRD refinement. Allow separate charges in the Anthropic API card.");
  delete snapshot.settings.models.spendingHold;
  expect(page()).toMatch(/<button(?![^>]*disabled)[^>]*>Start<\/button>/);
});

it("shows the draft's key statements as waiting for nothing, and each message as waiting, sent, read or applied", () => {
  const page = feedbackBox(withRequirements(requirements({ draftNote: { statements: ["A volunteer records each box's count."], leftOut: ["Accounts"] }, feedbackTo: "running_session" })));
  expect(page).toContain("From the PRD draft Nothing is waiting on this What we're building");
  expect(page).toContain("A volunteer records each box's count.");
  expect(page).toContain("Not included Accounts");
  expect(page).toContain("Worked in at 9:52 AM, in 5c7d2e0");
  expect(page).toContain("Read by the session at 9:43 AM");
  expect(page).toContain("Sent to the session, not yet confirmed read");
  expect(page).toContain("Waiting: a fresh session applies it before the next stage");
  expect(page).toContain("The session running now reads it at its next opportunity.");
  // A page that has lost its Kiln can't say one is running (Kiln Run It Again AC-LIVE-01).
  const lost = feedbackBox(withRequirements(requirements({ feedbackTo: "running_session" })), false);
  expect(lost).toContain("Reconnect to Kiln before sending feedback."); expect(lost).not.toContain("running now");
  expect(page).not.toContain("Stop here again");
  // A report with no draft shows no note.
  expect(feedbackBox(withRequirements(requirements()))).not.toContain("From the PRD draft");
});

it.each([false, true])("uses the controller's Resume availability for Recheck the documents at the final review (%s)", resumeAvailable => {
  const snapshot = withRequirements(requirements({ review: { ...review("final"), resumeAvailable } }));
  const markup = render(Requirements, { props: { snapshot, config: { token: "t", base: "/count-boxes" }, connected: true } }).body;
  expect(markup).toMatch(resumeAvailable ? /<button(?![^>]*disabled)[^>]*>Recheck the documents<\/button>/ : /<button[^>]*disabled[^>]*>Recheck the documents<\/button>/);
});

it.each(["early", "final"] as const)("names the %s review's button for what it does, not for reopening the conversation (AC-EARLY-03)", kind => {
  const snapshot = withRequirements(requirements({ review: review(kind) }));
  const markup = render(Requirements, { props: { snapshot, config: { token: "t", base: "/count-boxes" }, connected: true } }).body;
  expect(markup).toContain("exit it and press Recheck the documents.");
  expect(markup).not.toMatch(/>Resume<\/button>|press Resume/);
});

it("offers Stop here again at the early review only, with what the feedback changed", () => {
  const early = feedbackBox(withRequirements(requirements({ review: { ...review("early"), refreshedAt: "2026-11-27T15:52:00Z", whatChanged: { items: ["Counts are whole boxes."], commit: "5c7d2e0bbbbbbbb" } } })));
  expect(early).toContain("Stop here again once my feedback is in.");
  expect(early).toContain("What changed · as the feedback session reported it · pushed 5c7d2e0");
  expect(early).toContain("Counts are whole boxes.");
  expect(early).toContain("Send feedback");
  expect(early).not.toContain("Once it's worked in");
  const final = feedbackBox(withRequirements(requirements({ review: review("final") })));
  expect(final).toContain("Send feedback");
  expect(final).toContain("Once it's worked in");
  expect(final).toContain("Show me this review again");
  expect(final).toContain("The review refreshed, with the phase plan as it then stands.");
  expect(final).toContain("Start the build");
  expect(final).toContain("the technical design and the phase plan");
  expect(final).not.toContain("Stop here again");
});

it("lists applied feedback with its commit on the plan row, and fixes the early review setting once refined", () => {
  const plan = text(render(PhasePlan, { props: { snapshot: withRequirements(requirements()), connected: true, now: Date.parse("2026-11-27T16:00:00Z") } }).body);
  expect(plan).toContain("Feedback sent at 9:40 AM. Worked in and pushed at 9:52 AM, in 5c7d2e0.");
  const fixed = render(SettingsPanel, { props: { snapshot: withRequirements(requirements(), { waitAtEarlyReview: { value: true, canChange: false } }), connected: true } }).body;
  expect(text(fixed)).toContain("Wait for me at the early review");
  const toggle = (markup: string) => markup.match(/<input[^>]*aria-label="Wait for me at the early review"[^>]*>/)![0];
  expect(toggle(fixed)).toMatch(/\sdisabled/);
  const open = render(SettingsPanel, { props: { snapshot: withRequirements(requirements(), { waitAtEarlyReview: { value: true, canChange: true } }), connected: true } }).body;
  expect(toggle(open)).not.toMatch(/\sdisabled/);
});

it("shows what feedback at the early review changed once Kiln carried on, and no draft card for a draft that gives nothing (AC-EARLY-04, AC-NOTE-01)", () => {
  const carried = feedbackBox(withRequirements(requirements({ whatChanged: { kind: "early", items: ["Shows the date."], commit: "9d1e2f3cccccccc" } })));
  expect(carried).toContain("What your feedback at the early review changed · pushed 9d1e2f3");
  expect(carried).toContain("Shows the date.");
  // At a stop, the review's own What changed is the one shown.
  expect(feedbackBox(withRequirements(requirements({ review: review("final"), whatChanged: { kind: "early", items: ["Shows the date."], commit: "9d1e2f3cccccccc" } })))).not.toContain("What your feedback at the early review changed");
  // A draft that gives only what it leaves out shows no empty list of statements.
  const draftCard = render(RequirementsFeedback, { props: { snapshot: withRequirements(requirements({ draftNote: { statements: [], leftOut: ["Accounts"] } })), connected: true } }).body;
  const card = draftCard.slice(draftCard.indexOf("draft-h"), draftCard.indexOf("</section>", draftCard.indexOf("draft-h")));
  expect(text(card)).toContain("Not included Accounts");
  expect(card).not.toContain("<ol");
});

it("shows the final review's phase plan as the screen before Start does, with each phase's tier, model and Change, and the Preflight row above it (AC-FINAL-02, AC-FINAL-04)", () => {
  const choice = (modelName: string, effort: string) => ({ agentId: "claude_code" as const, agent: "Claude Code", model: modelName.toLowerCase(), modelName, effort });
  const base = withRequirements(requirements({ review: review("final"), build: { refinementConfirmation: "not_needed" } }));
  const snapshot: Snapshot = { ...base, phases: [
    { id: "1", title: "Audit record store", file: "phase-1-audit-record-store.md", state: "planned", finishedByPerson: false, tier: { value: "demanding" }, model: { state: "will_run_on", choice: choice("Fable 5.2", "high"), from: "model_defaults", change: { available: true } } },
    { id: "2", title: "Viewer list", file: "phase-2-viewer-list.md", state: "planned", finishedByPerson: false, tier: { value: "standard" }, model: { state: "will_run_on", choice: choice("Opus 5.5", "medium"), from: "model_defaults", change: { available: true } } },
  ], preflight: { planned: { before: "1", model: { state: "will_run_on", choice: choice("Opus 5.5", "high"), from: "model_defaults" } } } };
  const page = text(render(Requirements, { props: { snapshot, config: { token: "t", base: "/count-boxes" }, connected: true } }).body);
  expect(page).toContain("2 assumptions not yet confirmed. The build can go ahead on them.");
  const plan = page.slice(page.indexOf("Phase plan"));
  expect(plan.indexOf("PF Preflight")).toBeGreaterThan(-1);
  expect(plan.indexOf("PF Preflight")).toBeLessThan(plan.indexOf("1 Audit record store"));
  expect(plan).toContain("Claude Code · Opus 5.5 · high");
  expect(plan).toMatch(/1 Audit record store Demanding [^]*phase-1-audit-record-store\.md Claude Code · Fable 5\.2 · high Change 2 Viewer list Standard [^]*phase-2-viewer-list\.md Claude Code · Opus 5\.5 · medium Change/);
});

it("says in Message Claude that a message to a requirements session goes in as feedback (AC-STAGE-04)", () => {
  const target = { executionId: "e", activityId: "a", activityKey: "req-a", sessionId: "s", providerSessionId: "s", attemptId: "t" };
  const reason = "Kiln sends this as feedback: this stage's session reads it at its next opportunity.";
  const markup = render(LiveComposer, { props: { view: { target, label: "Write the PRD", observedAt: "2026-11-27T15:00:00Z", available: true, reason: "", input: { available: true, reason, pending: 0, feedback: true } }, connected: true } }).body;
  expect(text(markup)).toContain(reason);
  expect(text(markup)).not.toContain("Claude reads this at its next opportunity");
});

it("shows the planned Preflight row just above the Build row on the requirements plan (AC-FINAL-04)", () => {
  const view = requirements({ rows: [{ key: "prd-writing-standards#1", title: "Write the PRD", state: "next" }, { key: "build", title: "Build", state: "planned" }] });
  const snapshot: Snapshot = { ...withRequirements(view), preflight: { planned: { before: "build", model: { state: "will_run_on", choice: { agentId: "claude_code", agent: "Claude Code", model: "opus", modelName: "Opus 5.5", effort: "high" }, from: "model_defaults" } } } };
  const plan = text(render(PhasePlan, { props: { snapshot, connected: true, now: Date.parse("2026-11-27T16:00:00Z") } }).body);
  expect(plan).toMatch(/Write the PRD[^]*PF Preflight Runs at Start the build[^]*Claude Code · Opus 5\.5 · high[^]*B Build/);
});

it("links the technical design overview beside the stakeholder review at the final review, and takes feedback on either page (AC-FINAL-02, AC-FINAL-03)", () => {
  const overviewFile = "docs/prds/count-boxes/count-boxes-technical-design-overview.html";
  const page = (snapshot: Snapshot) => render(Requirements, { props: { snapshot, config: { token: "t", base: "/count-boxes" }, connected: true } }).body;
  const withOverview = page(withRequirements(requirements({ review: { ...review("final"), overviewFile }, build: { refinementConfirmation: "not_needed" } })));
  // Each opens in a new tab.
  expect(withOverview).toContain('href="/count-boxes/stakeholder-review" target="_blank"');
  expect(withOverview).toContain('href="/count-boxes/technical-design-overview" target="_blank"');
  expect(text(withOverview)).toContain("What will be built Stakeholder review");
  expect(text(withOverview)).toContain("How it will be built Technical design overview");
  expect(text(withOverview)).toContain("Open the technical design overview count-boxes-technical-design-overview.html");
  expect(text(withOverview)).toContain("Technical design overview count-boxes-technical-design-overview.html The technical design on one page");
  expect(text(withOverview)).toContain("About either page. Paste the reply the stakeholder review gives you");
  expect(text(withOverview)).toContain("Both pages refreshed, with the phase plan as it then stands.");
  expect(text(withOverview)).toContain("Check the plan and start the build");
  expect(text(withOverview)).toContain("Kiln brings both pages up to date, then shows this screen again");

  // With no overview, as a PRD with no design or an older copy of the method leaves it, the review stands alone.
  const without = page(withRequirements(requirements({ review: review("final"), build: { refinementConfirmation: "not_needed" } })));
  expect(without).toContain('href="/count-boxes/stakeholder-review"');
  expect(without).not.toContain("technical-design-overview");
  expect(text(without)).toContain("Open the stakeholder review");
  expect(text(without)).not.toContain("About either page");
  expect(text(without)).toContain("Kiln brings the review up to date, then shows this screen again");

  // The early review comes before any design, so it links the review alone.
  const early = page(withRequirements(requirements({ review: review("early") })));
  expect(text(early)).toContain("The early stakeholder review is ready");
  expect(text(early)).toContain("Open the stakeholder review");
  expect(early).not.toContain("technical-design-overview");
});

it("shows the final-review Once it's worked in choice with Show me this review again selected by default, and renders a start refusal (AC-FINAL-03)", () => {
  const snapshot = withRequirements(requirements({
    review: review("final"),
    build: { refinementConfirmation: "not_needed", startRefusal: "Confirm the documents have been through requirements refinement first." },
  }));
  snapshot.feature.state = "final_review";
  const markup = render(Requirements, { props: { snapshot, config: { token: "t", base: "/count-boxes" }, connected: true } }).body;
  // Show me this review again is checked by default; Start the build is unchecked.
  expect(markup).toMatch(/<input[^>]*type="radio"[^>]*value="review"[^>]*checked[^>]*>/);
  expect(markup).not.toMatch(/<input[^>]*type="radio"[^>]*value="build"[^>]*checked[^>]*>/);
  expect(markup).toContain('href="#found-h">Check the plan and start the build</a>');
  const words = text(markup);
  expect(words).toContain("Your feedback is worked in, but Kiln couldn't start the build.");
  expect(words).toContain("Kiln didn't start the build Confirm the documents have been through requirements refinement first.");
});

it("shows the working card with When it's in and the switch button while final-review feedback runs (AC-FINAL-03)", () => {
  const base = runningSnapshot();
  const feedbackRow = { key: "kiln:feedback#1", activityId: "fb-1", title: "Applying your feedback", state: "running" as const, startedAt: "2026-11-27T15:10:00Z" };
  const makeSnapshot = (afterFinalFeedback: "review" | "build", hasOverview = false, withCurrent = true, needsConfirmation = false): Snapshot => ({
    ...base,
    feature: { ...base.feature, state: "implementing", currentPhaseId: withCurrent ? "req-fb-1" : undefined },
    current: withCurrent ? { ...base.current!, phaseId: "req-fb-1" } : undefined,
    requirements: requirements({
      rows: [feedbackRow, { key: "build", title: "Build", state: "planned" }],
      afterFinalFeedback,
      ...(hasOverview ? { afterFinalFeedbackHasOverview: true } : {}),
      ...(needsConfirmation ? { afterFinalFeedbackNeedsConfirmation: true } : {}),
    }),
  });

  const showingAgain = text(render(Running, { props: { snapshot: makeSnapshot("review", true), connected: true, now: Date.parse("2026-11-27T15:13:00Z"), lastSeenAt: undefined } }).body);
  expect(showingAgain).toContain("Working in your feedback");
  expect(showingAgain).toContain("Then Kiln shows you the final review again.");
  expect(showingAgain).toContain("Feedback from the final review");
  expect(showingAgain).toContain("A fresh session is working in your feedback");
  expect(showingAgain).toContain("When it's in Kiln shows you the final review again With both pages refreshed and the phase plan as it then stands. Start the build instead");

  const startingBuild = text(render(Running, { props: { snapshot: makeSnapshot("build", false), connected: true, now: Date.parse("2026-11-27T15:13:00Z"), lastSeenAt: undefined } }).body);
  expect(startingBuild).toContain("Then Kiln starts the build. You can leave this.");
  expect(startingBuild).toContain("When it's in Kiln starts the build On the phase plan as your feedback leaves it. If the build can’t start, Kiln stops at the final review and says why. Stop at the final review instead");

  // Even between sessions (when snapshot.current is absent), the switch card remains available.
  const between = text(render(Running, { props: { snapshot: makeSnapshot("review", false, false), connected: true, now: Date.parse("2026-11-27T15:13:00Z"), lastSeenAt: undefined } }).body);
  expect(between).toContain("When it's in Kiln shows you the final review again With the review refreshed and the phase plan as it then stands. Start the build instead");

  // When refinement confirmation is needed, switching to Start the build requires ticking confirmation first,
  // and if already targeting build without confirmation, the card warns it will stop at the final review.
  const reviewNeedsConfirm = render(Running, { props: { snapshot: makeSnapshot("review", false, true, true), connected: true, now: Date.parse("2026-11-27T15:13:00Z"), lastSeenAt: undefined } }).body;
  expect(text(reviewNeedsConfirm)).toContain("I confirm the documents have been through requirements refinement.");
  expect(reviewNeedsConfirm).toMatch(/<button[^>]*data-action="switch-after-feedback"[^>]*disabled[^>]*>/);
  const buildNeedsConfirm = text(render(Running, { props: { snapshot: makeSnapshot("build", false, true, true), connected: true, now: Date.parse("2026-11-27T15:13:00Z"), lastSeenAt: undefined } }).body);
  expect(buildNeedsConfirm).toContain("Refinement confirmation has not been ticked, so Kiln will stop at the final review to ask for it unless confirmed.");
});
