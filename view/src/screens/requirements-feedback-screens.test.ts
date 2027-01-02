// Feedback at any time, as the screens show it (Kiln Requirements Stages AC-NOTE-01, AC-TALK-02,
// AC-TALK-04, AC-EARLY-03, AC-EARLY-05, AC-FINAL-02): the draft note marked as waiting for
// nothing, each message's state, the commit on the plan row, Stop here again only at the early
// review, and the early review setting fixed once the refinement finished. The engine side is
// proved in src/requirements/feedback.integration.test.ts.
process.env.TZ = "America/New_York";

import { render } from "svelte/server";
import { expect, it } from "vitest";
import type { RequirementsView, Snapshot } from "../../../src/engine/snapshot.js";
import { needsYouMessageSnapshot, pausedHoldSnapshot, runningSnapshot } from "../../../src/test-support/sample-snapshots.js";
import RequirementsFeedback from "../components/RequirementsFeedback.svelte";
import MessageField from "../components/MessageField.svelte";
import PageHost from "../test-support/PageHost.svelte";
import { sampleSettingsRows } from "../../../src/test-support/sample-tabs.js";
import { cardsOf, planKeys, planRow, settingRow, startButton, startCardOf, tabOf } from "../test-support/page-parts.js";
import { renderPage } from "../test-support/render-page.js";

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
/** What the engine publishes of a review's pages, from the review it waits at. */
const pagesOf = (view: RequirementsView): Partial<RequirementsView> => view.review ? { atReview: view.review.kind, reviewPages: { kind: view.review.kind, readySince: view.review.readySince, openAssumptions: view.review.openAssumptions, ...(view.review.refreshedAt ? { refreshedAt: view.review.refreshedAt } : {}), ...(view.review.overviewFile ? { overview: true as const } : {}) } } : {};
const withRequirements = (view: RequirementsView, settings: Partial<Snapshot["settings"]> = {}): Snapshot => { const base = runningSnapshot(); return { ...base, requirements: { ...view, ...pagesOf(view) }, settings: { ...base.settings, ...settings }, ...(view.review ? { feature: { ...base.feature, state: `${view.review.kind}_review` as const } } : {}) }; };
const feedbackBox = (snapshot: Snapshot, connected = true) => text(render(RequirementsFeedback, { props: { snapshot, connected } }).body);
/** The Review tab and the start card beside it, as a review's page draws them. */
const reviewTab = (snapshot: Snapshot) => text(tabOf(renderPage({ snapshot, config: { token: "t", base: "/count-boxes" }, connected: true, now: Date.parse("2026-11-27T16:00:00Z") }).body, "review"));
const review = (kind: "early" | "final") => ({ kind, file: "docs/prds/count-boxes/count-boxes-stakeholder-review.html", resumeAvailable: true, readySince: "2026-11-27T15:00:00Z", openAssumptions: 2, freshSessionCommand: "claude" });

it("enables requirements Start only after the needed agent's billing check allows a launch", () => {
  const snapshot = withRequirements(requirements(), { baseCheck: "ok" });
  const agent = snapshot.agents.find(agent => agent.agentId === "claude_code")!;
  const billing = { executionId: "requirements", pending: true, canLaunch: false };
  agent.billing = billing;
  snapshot.feature = { ...snapshot.feature, state: "not_started" };
  const page = () => renderPage({ snapshot, config: { token: "t", base: "/count-boxes" }, connected: true }).body;
  expect(startButton(page())).toMatch(/ disabled[^>]*>Start the requirements$/);
  expect(text(page())).toContain("Checking Claude settings");
  billing.pending = false;
  // Once read, the engine's own reading holds Start, naming the account's card (Kiln Home Status and Navigation AC-BILL-01).
  snapshot.settings.models.spendingHold = "Billing holds PRD refinement. Allow separate charges in the Anthropic API card.";
  expect(startButton(page())).toMatch(/ disabled[^>]*>Start the requirements$/);
  expect(text(page())).toContain("Billing holds PRD refinement. Allow separate charges in the Anthropic API card.");
  delete snapshot.settings.models.spendingHold;
  expect(startButton(page())).toMatch(/^<button(?![^>]* disabled)[^>]*>Start the requirements$/);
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
  // On the run page both stand under the running stage's card (Kiln Follow Your Run UI AC-KEEP-01).
  const cards = cardsOf(renderPage({ snapshot: withRequirements(requirements({ draftNote: { statements: ["A volunteer records each box's count."], leftOut: [] }, feedbackTo: "running_session" })), connected: true }).body);
  const places = ["<section class=\"nowcard", "A volunteer records each box", "Count crates."].map(part => cards.indexOf(part));
  expect(places[0]).toBeGreaterThanOrEqual(0);
  expect(places).toEqual([...places].sort((one, other) => one - other));
  // A report with no draft shows no note.
  expect(feedbackBox(withRequirements(requirements()))).not.toContain("From the PRD draft");
});

it.each([false, true])("uses the controller's Resume availability for Recheck the documents at the final review (%s)", resumeAvailable => {
  const snapshot = withRequirements(requirements({ review: { ...review("final"), resumeAvailable } }));
  const markup = renderPage({ snapshot, config: { token: "t", base: "/count-boxes" }, connected: true }).body;
  expect(markup).toMatch(resumeAvailable ? /<button(?![^>]*disabled)[^>]*>Recheck the documents<\/button>/ : /<button[^>]*disabled[^>]*>Recheck the documents<\/button>/);
});

it.each(["early", "final"] as const)("names the %s review's button for what it does, not for reopening the conversation (AC-EARLY-03)", kind => {
  const snapshot = withRequirements(requirements({ review: review(kind) }));
  const markup = renderPage({ snapshot, config: { token: "t", base: "/count-boxes" }, connected: true }).body;
  expect(tabOf(markup, "review")).toMatch(/data-resume[^>]*>Recheck the documents<\/button>/);
  expect(markup).not.toMatch(/>Resume<\/button>|press Resume/);
});

it("asks what comes next once feedback is in, the technical design first at the early review and the review again at the final one, with what earlier feedback changed (Kiln Follow Your Run UI AC-REVIEW-02)", () => {
  const picked = (snapshot: Snapshot) => text(/<button[^>]*aria-pressed="true"[^>]*>[^<]*/.exec(tabOf(renderPage({ snapshot, connected: true }).body, "review").split('data-after-feedback=""')[1]!)![0]);
  const early = withRequirements(requirements({ review: { ...review("early"), refreshedAt: "2026-11-27T15:52:00Z", whatChanged: { items: ["Counts are whole boxes."], commit: "5c7d2e0bbbbbbbb" } } }));
  expect(reviewTab(early)).toContain("Your early review, with your feedback in Refreshed at 10:52 AM");
  expect(reviewTab(early)).toContain("Something to change? Your feedback is in Counts are whole boxes. Once it’s in Show me this review again Go on to the technical design Send, then go on");
  expect(picked(early)).toBe("Go on to the technical design");
  const final = withRequirements(requirements({ review: review("final") }));
  expect(reviewTab(final)).toContain("Your final review is ready Ready since 10:00 AM");
  expect(reviewTab(final)).toContain("Once it’s in Show me this review again Go on to the build Send feedback");
  expect(reviewTab(final)).not.toContain("Your feedback is in");
  expect(picked(final)).toBe("Show me this review again");
  // While a session works on early feedback, the technical design follows, and nothing there can be switched.
  const working = withRequirements(requirements({ atReview: "early", refreshing: "feedback", reviewPages: { kind: "early", readySince: "2026-11-27T15:00:00Z", openAssumptions: 2 } }));
  working.feature.state = "early_review";
  expect(reviewTab(working)).toContain("Then the technical design starts.");
  expect(renderPage({ snapshot: working, config: { token: "t", base: "/count-boxes" }, connected: true }).body).not.toContain('data-action="switch-after-feedback"');
});

it("offers the same choice under a session's feedback field at a review, on its card and its page, and none elsewhere (Kiln Follow Your Run UI AC-REVIEW-02)", () => {
  const snapshot = withRequirements(requirements({ atReview: "early", refreshing: "recheck" }));
  const field = (base: string, message: object, shown = snapshot) => render(PageHost, { props: { component: MessageField, context: { config: { token: "t", base } }, page: { snapshot: shown, message: { available: true, feedback: true, ...message }, agent: "Claude Code", connected: true } } as never }).body;
  const picked = (markup: string) => text(/<button[^>]*aria-pressed="true"[^>]*>[^<]*/.exec(markup)![0]);
  const early = field("/early", { choice: "early" });
  expect(text(early)).toContain("Send, then go on Once it’s in Show me this review again Go on to the technical design Kiln works it in with a fresh session.");
  expect(picked(early)).toBe("Go on to the technical design");
  const final = field("/final", { choice: "final" });
  expect(text(final)).toContain("Send feedback Once it’s in Show me this review again Go on to the build");
  expect(picked(final)).toBe("Show me this review again");
  expect(field("/none", {})).not.toContain("data-after-feedback");
});

it("warns at the final review of each phase the run will stop at because early merges are off, though the page lists no documents (Kiln Follow Your Run UI AC-START-04)", () => {
  const snapshot = { ...withRequirements(requirements({ review: review("final") })), settingsRows: sampleSettingsRows({ runStarted: true, requirements: { refined: true, early: "passed", final: "ahead" } }) };
  const page = renderPage({ snapshot, connected: true, facts: { earlyMergeStops: [{ id: "3", branch: "develop" }] } }).body;
  expect(text(settingRow(page, "early_merges"))).toContain("The run will stop at Phase 3. It merges into develop early.");
  expect(text(startCardOf(page))).toContain("Waits for you at the early merge of phase 3 and the final pull request");
});

it("lists applied feedback with its commit on the plan row, and fixes the early review setting once refined", () => {
  const plan = text(renderPage({ snapshot: withRequirements(requirements()), connected: true, now: Date.parse("2026-11-27T16:00:00Z") }).body);
  expect(plan).toContain("Feedback sent at 9:40 AM. Worked in and pushed at 9:52 AM, in 5c7d2e0.");
  // A message whose session can be read leads to it, since that session has no row of its own (Kiln Follow Your Run UI AC-SESSION-01).
  const link = (session?: string) => { const view = requirements(); Object.assign(view.rows[0]!.feedback![0]!, session ? { session } : {}); return /<a [^>]*href="([^"]*)"[^>]*data-feedback-session/.exec(renderPage({ snapshot: withRequirements(view), config: { token: "t", base: "/count-boxes" }, connected: true }).body)?.[1]; };
  expect([link("req-fb-1"), link()]).toEqual(["/count-boxes/phase/req-fb-1", undefined]);
  const early = (rows: Snapshot["settingsRows"]) => settingRow(renderPage({ snapshot: { ...withRequirements(requirements()), settingsRows: rows }, connected: true }).body, "early_review");
  const refined = early(sampleSettingsRows({ runStarted: true, requirements: { refined: true, early: "ahead", final: "ahead" } }));
  expect(text(refined)).toBe("Early stakeholder review Once the PRD is refined, before the technical design Waits for you after this stage");
  expect(refined).not.toContain("<button");
  const open = early(sampleSettingsRows({ runStarted: true, requirements: { refined: false, early: "ahead", final: "ahead" } }));
  expect(text(open)).toBe("Early stakeholder review Once the PRD is refined, before the technical design Wait for me Carry on without me");
});

it("shows what feedback at the early review changed once Kiln carried on, and no draft card for a draft that gives nothing (AC-EARLY-04, AC-NOTE-01)", () => {
  const carried = feedbackBox(withRequirements(requirements({ whatChanged: { kind: "early", items: ["Shows the date."], commit: "9d1e2f3cccccccc" } })));
  expect(carried).toContain("What your feedback at the early review changed · pushed 9d1e2f3");
  expect(carried).toContain("Shows the date.");
  // At a stop, the review's own What changed is the one shown.
  expect(reviewTab(withRequirements(requirements({ review: review("final"), whatChanged: { kind: "early", items: ["Shows the date."], commit: "9d1e2f3cccccccc" } })))).not.toContain("Shows the date.");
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
  const markup = renderPage({ snapshot, config: { token: "t", base: "/count-boxes" }, connected: true }).body;
  const page = text(markup);
  expect(page).toContain("2 open assumptions");
  const row = (key: string) => text(planRow(markup, key));
  expect(planKeys(markup).indexOf("planned-preflight")).toBe(planKeys(markup).indexOf("1") - 1);
  expect(row("planned-preflight")).toContain("Opus 5.5 · high Claude Code");
  expect(row("1")).toMatch(/^1 Audit record store Summary Demanding phase [^]*phase-1-audit-record-store\.md Fable 5\.2 · high Claude Code Change/);
  expect(row("2")).toMatch(/^2 Viewer list Summary Standard [^]*phase-2-viewer-list\.md Opus 5\.5 · medium Claude Code Change/);
});

it("says on a stage's message field when its feedback is read (AC-STAGE-04; Kiln Follow Your Run UI AC-MESSAGE-01)", () => {
  const field = (feedbackTo?: "running_session") => text(render(PageHost, { props: { component: MessageField, context: { config: { token: "t", base: "/field" } }, page: { snapshot: withRequirements(requirements(feedbackTo ? { feedbackTo } : {})), message: { available: true, feedback: true }, connected: true } } as never }).body);
  expect(field("running_session")).toContain("The session running now reads it at its next opportunity. Nothing stops.");
  expect(field()).toContain("Kiln applies it in a fresh session before the next stage. Nothing stops.");
});

it("shows the planned Preflight row first in Phases while the requirements run (AC-FINAL-04)", () => {
  const view = requirements({ rows: [{ key: "prd-writing-standards#1", title: "Write the PRD", state: "next" }, { key: "build", title: "Build", state: "planned" }] });
  const snapshot: Snapshot = { ...withRequirements(view), preflight: { planned: { before: "build", model: { state: "will_run_on", choice: { agentId: "claude_code", agent: "Claude Code", model: "opus", modelName: "Opus 5.5", effort: "high" }, from: "model_defaults" } } } };
  const page = renderPage({ snapshot, connected: true, now: Date.parse("2026-11-27T16:00:00Z") }).body;
  expect(text(planRow(page, "planned-preflight"))).toMatch(/^PF Preflight Checks access before [^]*Opus 5\.5 · high Claude Code/);
});

it("links the technical design overview beside the stakeholder review at the final review, each in a new tab (AC-FINAL-02)", () => {
  const overviewFile = "docs/prds/count-boxes/count-boxes-technical-design-overview.html";
  const page = (snapshot: Snapshot) => renderPage({ snapshot, config: { token: "t", base: "/count-boxes" }, connected: true }).body;
  const withOverview = page(withRequirements(requirements({ review: { ...review("final"), overviewFile }, build: { refinementConfirmation: "not_needed" } })));
  // Each opens in a new tab.
  expect(withOverview).toMatch(/href="\/count-boxes\/stakeholder-review" target="_blank"/);
  expect(withOverview).toMatch(/href="\/count-boxes\/technical-design-overview" target="_blank"/);
  expect(text(tabOf(withOverview, "review"))).toContain("What will be built Stakeholder review The requirements in plain language, with every assumption still open. 2 open assumptions Open the review How it will be built Technical design overview How the new work runs, where its data lives and the choices that are costly to change later. Open the overview");
  expect(text(tabOf(withOverview, "review"))).not.toContain("before the technical design");

  // With no overview, as a PRD with no design or an older copy of the method leaves it, the review stands alone.
  const without = page(withRequirements(requirements({ review: review("final"), build: { refinementConfirmation: "not_needed" } })));
  expect(without).toContain('href="/count-boxes/stakeholder-review"');
  expect(without).not.toContain("technical-design-overview");

  // The early review comes before any design, so it links the review alone, and says it comes again.
  const early = page(withRequirements(requirements({ review: review("early") })));
  expect(text(tabOf(early, "review"))).toContain("Your early review is ready");
  expect(text(tabOf(early, "review"))).toContain("It comes before the technical design, and you see it again at the end as the final review.");
  expect(early).not.toContain("technical-design-overview");
});

it("renders a start refusal on the final review's start card (AC-FINAL-03)", () => {
  const snapshot = withRequirements(requirements({
    review: review("final"),
    build: { refinementConfirmation: "not_needed", startRefusal: "The phase plan changed while Kiln set up." },
  }));
  expect(text(startCardOf(renderPage({ snapshot, config: { token: "t", base: "/count-boxes" }, connected: true }).body))).toContain("Start the build Kiln didn’t start the build The phase plan changed while Kiln set up.");
});

it("shows the working card with When it's in and the switch button while final-review feedback runs (AC-FINAL-03)", () => {
  const base = runningSnapshot();
  const feedbackRow = { key: "kiln:feedback#1", activityId: "fb-1", title: "Applying your feedback", task: "feedback" as const, state: "running" as const, startedAt: "2026-11-27T15:10:00Z" };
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

  const showingAgain = text(renderPage({ snapshot: makeSnapshot("review", true), connected: true, now: Date.parse("2026-11-27T15:13:00Z"), lastSeenAt: undefined }).body);
  expect(showingAgain).toContain("Now · your feedback Working your feedback in");
  expect(showingAgain).toContain("When it's in Kiln shows you the final review again With both pages refreshed and the phase plan as it then stands. Start the build instead");

  const startingBuild = text(renderPage({ snapshot: makeSnapshot("build", false), connected: true, now: Date.parse("2026-11-27T15:13:00Z"), lastSeenAt: undefined }).body);
  expect(startingBuild).toContain("When it's in Kiln starts the build On the phase plan as your feedback leaves it. If the build can’t start, Kiln stops at the final review and says why. Stop at the final review instead");

  // Even between sessions (when snapshot.current is absent), the switch card remains available.
  const between = text(renderPage({ snapshot: makeSnapshot("review", false, false), connected: true, now: Date.parse("2026-11-27T15:13:00Z"), lastSeenAt: undefined }).body);
  expect(between).toContain("When it's in Kiln shows you the final review again With the review refreshed and the phase plan as it then stands. Start the build instead");

  // When refinement confirmation is needed, switching to Start the build requires ticking confirmation first,
  // and if already targeting build without confirmation, the card warns it will stop at the final review.
  const reviewNeedsConfirm = renderPage({ snapshot: makeSnapshot("review", false, true, true), connected: true, now: Date.parse("2026-11-27T15:13:00Z"), lastSeenAt: undefined }).body;
  expect(text(reviewNeedsConfirm)).toContain("I confirm the documents have been through requirements refinement.");
  expect(reviewNeedsConfirm).toMatch(/<button[^>]*data-action="switch-after-feedback"[^>]*disabled[^>]*>/);
  const buildNeedsConfirm = text(renderPage({ snapshot: makeSnapshot("build", false, true, true), connected: true, now: Date.parse("2026-11-27T15:13:00Z"), lastSeenAt: undefined }).body);
  expect(buildNeedsConfirm).toContain("Refinement confirmation has not been ticked, so Kiln will stop at the final review to ask for it unless confirmed.");
});

it("keeps a feedback field in the Review tab while a feedback session is stopped or paused, and none while a review is refreshed (Kiln Follow Your Run UI AC-MESSAGE-01)", () => {
  const base = runningSnapshot();
  const tab = (row: Partial<RequirementsView["rows"][number]>, stopped = true, refreshing?: "feedback" | "recheck"): string => {
    const view = requirements({ rows: [{ key: "kiln:feedback#1", activityId: "fb-1", title: "Applying your feedback", state: stopped ? "needs_you" : "running", startedAt: "2026-11-27T15:10:00Z", ...row }, { key: "build", title: "Build", state: "planned" }],
      atReview: "early", reviewPages: { kind: "early", readySince: "2026-11-27T15:00:00Z", openAssumptions: 2 }, feedback: [{ id: "m1", text: "Boxes, not items.", at: "2026-11-27T15:09:00Z", state: "waiting" }], ...(refreshing ? { refreshing } : {}) });
    const rest = { ...base };
    delete rest.current;
    const snapshot = { ...rest, feature: { ...base.feature, state: stopped ? "needs_you" : "implementing", currentPhaseId: "req-fb-1" }, requirements: view,
      ...(stopped ? { needsYou: { ...needsYouMessageSnapshot().needsYou!, phaseId: "req-fb-1" } } : { current: { ...base.current!, phaseId: "req-fb-1" } }) } as Snapshot;
    return tabOf(renderPage({ snapshot, config: { token: "t", base: "/count-boxes" }, now: Date.parse("2026-11-27T15:13:00Z") }).body, "review");
  };
  // Paused by the person, the session's card holds the note that goes with Resume.
  const paused = (row: Partial<RequirementsView["rows"][number]> = { task: "feedback" }, refreshing?: "recheck"): string => {
    const held = pausedHoldSnapshot({ activityKey: "req-fb-1", label: "your feedback" });
    const view = requirements({ rows: [{ key: "kiln:feedback#1", activityId: "fb-1", title: "Applying your feedback", state: "needs_you", startedAt: "2026-11-27T15:10:00Z", ...row }, { key: "build", title: "Build", state: "planned" }], atReview: "early", reviewPages: { kind: "early", readySince: "2026-11-27T15:00:00Z", openAssumptions: 2 }, ...(refreshing ? { refreshing } : {}) });
    const snapshot = { ...held, feature: { ...held.feature, currentPhaseId: "req-fb-1" }, requirements: view, needsYou: { ...held.needsYou!, phaseId: "req-fb-1" } } as Snapshot;
    return tabOf(renderPage({ snapshot, config: { token: "t", base: "/count-boxes" }, now: Date.parse("2026-11-27T15:13:00Z") }).body, "review");
  };
  // In the review's command's place each says when it shows again, and no command reopens the review meanwhile (AC-SESSION-03).
  const away = (markup: string) => { const talk = markup.slice(markup.indexOf("data-own-session")); expect(talk).not.toContain("data-command="); return text(/<p[^>]*data-command-away[^>]*>([^<]*)/.exec(talk)![1]!); };
  const ITS_OWN = "The command to carry this session on is on its card, above. The one for the review shows here again once Kiln waits for you.";
  const model: RequirementsView["rows"][number]["model"] = { state: "running_on", choice: { agentId: "claude_code", agent: "Claude Code", model: "opus", modelName: "Opus 5.5", effort: "high" }, from: "model_defaults" };
  expect(away(tab({ task: "feedback", model }, false))).toBe("Claude is working on these documents now. The command shows here again once Kiln waits for you.");
  expect(away(tab({ refreshing: "feedback", model } as never, false, "feedback"))).toBe("Claude is working on these documents now. The command shows here again once Kiln waits for you.");
  expect([away(tab({ task: "feedback" })), away(paused())]).toEqual([ITS_OWN, ITS_OWN]);
  const fields = (markup: string) => [...markup.matchAll(/<textarea[^>]*aria-label="([^"]*)"/g)].map(match => match[1]);
  // The card's own field is the reply that goes with Resume, and the one with what was sent resumes nothing.
  const stopped = tab({ task: "feedback" });
  expect(fields(stopped)).toEqual(["Your reply to Claude", "Your feedback"]);
  expect(text(/data-after-feedback-working[\s\S]*/.exec(stopped)![0])).toMatch(/Your feedback You · .*Boxes, not items\..*Send Kiln applies it in a fresh session before the next stage\. Nothing stops\./);
  expect(fields(paused())).toEqual(["Note for Claude (optional)", "Your feedback"]);
  // While the session runs the card's own field is the feedback field, and there is no second one.
  expect(fields(tab({ task: "feedback" }, false))).toEqual(["Your feedback"]);
  expect(fields(tab({ refreshing: "recheck" } as never))).not.toContain("Your feedback");
  // The refresh that follows feedback takes more once it is paused or stopped, and the one after Recheck the documents takes none.
  expect([fields(tab({ refreshing: "feedback" } as never, true, "feedback")), fields(tab({ refreshing: "recheck" } as never, true, "recheck"))]).toEqual([["Your reply to Claude", "Your feedback"], ["Your reply to Claude"]]);
  expect(fields(paused({ refreshing: "recheck" }, "recheck"))).toEqual(["Note for Claude (optional)"]);
  // Paused with the feedback in and nothing of its own running, before the build it leads to, there is still one (AC-REVIEW-02).
  const beforeBuild = (refreshing: "feedback" | "recheck"): string => {
    const held: Snapshot = { ...base, feature: { ...base.feature, state: "paused" }, pause: { pending: false, active: true } };
    delete held.current;
    const view = requirements({ rows: [{ key: "build", title: "Build", state: "planned" }], atReview: "final", refreshing, reviewPages: { kind: "final", readySince: "2026-11-27T15:00:00Z", openAssumptions: 2 } } as Partial<RequirementsView>);
    return tabOf(renderPage({ snapshot: { ...held, requirements: view } as Snapshot, config: { token: "t", base: "/count-boxes" }, now: Date.parse("2026-11-27T15:13:00Z") }).body, "review");
  };
  expect([fields(beforeBuild("feedback")), fields(beforeBuild("recheck"))]).toEqual([["Your feedback"], []]);
  // With none started yet, it is what Kiln works on next.
  expect(away(beforeBuild("feedback"))).toBe("Kiln works on these documents next. The command shows here again once Kiln waits for you.");
});
