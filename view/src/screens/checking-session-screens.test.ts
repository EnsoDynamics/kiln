// What each page shows of a step nothing is known to run for (Kiln Run It Again AC-LIVE-01;
// technical design, "Showing Working Only While It Is"). While Kiln can't tell whether its session
// still runs: Checking session with the reason, nothing spinning and the session's clock where it
// stood, on every kind of step. That the state comes and goes on an open page is proved in
// src/engine/session-liveness.integration.test.ts. Once nothing runs for it: what holds it back.
process.env.TZ = "America/New_York";

import { render } from "svelte/server";
import { describe, expect, it } from "vitest";
import type { AfterDeliveryView, PhaseInProgressView, RequirementsView, Snapshot } from "../../../src/engine/snapshot.js";
import { completeSnapshot, pausingSnapshot, RUNNING_NOW, runningSnapshot } from "../../../src/test-support/sample-snapshots.js";
import CurrentPhase from "../components/CurrentPhase.svelte";
import PausePanel from "../components/PausePanel.svelte";
import PhaseCards from "../components/PhaseCards.svelte";
import RequirementsPlan from "../components/RequirementsPlan.svelte";
import RunPausePanel from "../components/RunPausePanel.svelte";
import StateHeader from "../components/StateHeader.svelte";
import Complete from "./Complete.svelte";
import PhaseDetail from "./PhaseDetail.svelte";
import RunExit from "./RunExit.svelte";
import Running from "./Running.svelte";

const MINUTE = 60_000;
const since = new Date(RUNNING_NOW).toISOString();
const unconfirmed = { since, reason: "Process identity lookup failed: it took longer than 5 seconds" };
const MESSAGE = `Checking whether the session is still running… ${unconfirmed.reason} Kiln starts nothing in its place while it rechecks every 5 seconds. Exit now is still available.`;
const strip = (markup: string) => markup.replace(/<!--[\s\S]*?-->/g, "");
const text = (markup: string) => strip(markup).replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/\s+/g, " ").trim();
const spins = (markup: string) => /class="[^"]*\bspin\b/.test(markup);
/** The page `later` minutes after Kiln could last check. */
const at = (later: number, connected = true) => ({ connected, now: RUNNING_NOW + later * MINUTE, lastSeenAt: RUNNING_NOW });
const config = { token: "t", base: "/customer-returns" };

function checking(snapshot: Snapshot = runningSnapshot()): Snapshot {
  snapshot.current!.unconfirmed = unconfirmed;
  const row = snapshot.phases.find(phase => phase.id === snapshot.current!.phaseId)!;
  row.unconfirmed = unconfirmed;
  return snapshot;
}

describe("a phase", () => {
  it("reads Checking session on the header, its card, its row and its own page, with the reason and nothing spinning", () => {
    const pages = [render(StateHeader, { props: { snapshot: checking(), ...at(0) } }).body, render(Running, { props: { snapshot: checking(), ...at(0) } }).body, render(PhaseDetail, { props: { snapshot: checking(), phaseId: "2b", ...at(0) } }).body];
    for (const page of pages) { expect(text(page)).toContain("Checking session"); expect(text(page)).not.toContain("Implementing"); expect(spins(page)).toBe(false); }
    for (const page of pages.slice(1)) expect(text(page)).toContain(MESSAGE);
    // The same pages while it is confirmed do spin, and say none of it.
    const working = render(Running, { props: { snapshot: runningSnapshot(), ...at(0) } }).body;
    expect(spins(working)).toBe(true);
    expect(text(working)).not.toContain("Checking");
  });

  it("keeps the session's time where it stood while the page's own clock goes on", () => {
    const card = (snapshot: Snapshot, later: number, connected = true) => text(render(PhaseDetail, { props: { snapshot, phaseId: "2b", ...at(later, connected) } }).body);
    expect(card(checking(), 30).replaceAll(/\d+ (min|sec)\w* ago/g, "")).toBe(card(checking(), 0).replaceAll(/\d+ (min|sec)\w* ago/g, ""));
    expect(card(runningSnapshot(), 30)).not.toBe(card(runningSnapshot(), 0));
    // Disconnected PhaseDetail freezes session timing at lastSeenAt as `now` advances (AC-LIVE-01).
    const stripBanner = (s: string) => s.replace(/Connection to Kiln lost[^.]*\./g, "").replaceAll(/\d+ (min|sec)\w* ago/g, "");
    expect(stripBanner(card(runningSnapshot(), 30, false))).toBe(stripBanner(card(runningSnapshot(), 0, false)));
  });

  it("takes the place of Pausing, and is the last known state on a page that has lost Kiln", () => {
    const pausing = checking(pausingSnapshot());
    expect(text(render(StateHeader, { props: { snapshot: pausing, ...at(0) } }).body)).toContain("Checking session");
    expect(text(render(StateHeader, { props: { snapshot: pausing, ...at(0) } }).body)).not.toContain("Pausing");
    const lost = render(Running, { props: { snapshot: checking(), ...at(0, false) } }).body;
    expect(text(lost)).toContain("Last known: Checking session");
    expect(text(lost)).not.toContain(MESSAGE);
    expect(spins(lost)).toBe(false);
    // Disconnected detail page for an unconfirmed session also reads Last known: Checking session.
    const lostDetail = render(PhaseDetail, { props: { snapshot: checking(), phaseId: "2b", ...at(0, false) } }).body;
    expect(text(lostDetail)).toContain("Last known: Checking session");
    expect(text(lostDetail)).not.toContain("Last known: Implementing");
    expect(spins(lostDetail)).toBe(false);
  });
});

it("a requirements stage's row, card and own page read Checking session and nothing says it is running, with the row's time where it stood", () => {
  const row = { key: "prd#1", activityId: "a1", title: "Write the PRD", skill: "prd-writing-standards", state: "running" as const, startedAt: new Date(RUNNING_NOW - 12 * MINUTE).toISOString() };
  const stage = (rows: RequirementsView["rows"]): Snapshot => {
    const snapshot = { ...runningSnapshot(), requirements: { origin: { kind: "brief", path: "b", title: "B", files: [], commit: "a".repeat(40), committedAt: since }, plan: { status: "read", agent: "Claude Code", canReadAgain: true }, rows, feedback: [] } as RequirementsView };
    snapshot.current = { ...snapshot.current!, phaseId: "req-a1", ...(rows[0]!.unconfirmed ? { unconfirmed } : {}) };
    return snapshot;
  };
  const plan = (rows: RequirementsView["rows"], later: number) => render(RequirementsPlan, { props: { snapshot: stage(rows), ...at(later) } }).body;
  const shown = plan([{ ...row, unconfirmed }], 30);
  expect(text(shown)).toContain("Started prd-writing-standards Started 11:35 AM · 12m Checking session");
  expect(spins(shown)).toBe(false);
  expect(spins(plan([row], 30))).toBe(true);
  // One a restart left part-way says so, not that it is still to run.
  const interrupted = plan([{ ...row, state: "next", interrupted: true }], 30);
  expect(text(interrupted)).toContain("Started prd-writing-standards"); expect(text(interrupted)).toContain("Interrupted");
  expect(text(interrupted)).not.toMatch(/Will run prd-writing-standards|Running/); expect(spins(interrupted)).toBe(false);
  const card = (rows: RequirementsView["rows"]) => text(render(CurrentPhase, { props: { snapshot: stage(rows), ...at(0) } }).body);
  expect(card([{ ...row, unconfirmed }])).toContain("started prd-writing-standards");
  expect(card([row])).toContain("running prd-writing-standards");
  // Its own page marks it by its place in the plan, never by the activity's internal ID.
  const page = render(PhaseDetail, { props: { snapshot: stage([{ ...row, unconfirmed }]), phaseId: "req-a1", ...at(0) } }).body;
  expect(text(page)).toContain("Checking session");
  expect(text(page)).not.toContain("req-a1");
});

it("the card of a phase beside others says what holds it back once nothing runs for it", () => {
  const card = (entry: Partial<PhaseInProgressView>, review?: Snapshot["restartReview"]) => {
    const one = { phaseId: "2b", key: "2b", state: "interrupted", headerState: "interrupted", ...entry } as PhaseInProgressView;
    const snapshot: Snapshot = { ...runningSnapshot(), current: undefined, inProgress: [one], ...(review ? { restartReview: review } : {}) };
    const page = render(PhaseCards, { props: { snapshot, connected: true, now: RUNNING_NOW } }).body;
    expect(spins(page)).toBe(false);
    return text(page).replace(/^.*Open phase 2b /, "");
  };
  expect(card({ headerState: "paused" })).toBe("Paused before its session started. It starts by itself once the pause ends.");
  expect(card({})).toBe("Interrupted.");
  expect(card({}, { activityKey: "2b", action: "resume", phases: [{ activityKey: "2b", action: "resume" }] })).toBe("Interrupted. Resume Kiln carries it on.");
});

it("a preflight that waits for Resume Kiln with no phase to go on with is named as the preflight", () => {
  const review = { activityKey: "preflight-planned", action: "start" } as const;
  const page = text(render(PhaseCards, { props: { snapshot: { ...runningSnapshot(), current: undefined, restartReview: { ...review, phases: [review] } }, connected: true, now: RUNNING_NOW } }).body);
  expect(page).toContain("Kiln was stopped while the preflight was in progress");
  expect(page).toContain("PF Starts again from the beginning.");
});

it("a merge session and a push of the plan say so on the finished page", () => {
  const finished = (after: Partial<AfterDeliveryView>): string => {
    const snapshot = completeSnapshot();
    snapshot.afterDelivery = { pullRequests: [{ repository: "acme-shop", number: 218, state: "open", readAt: since }], waiting: true, offer: { kind: "offered", available: false }, ...after };
    return render(StateHeader, { props: { snapshot, ...at(0) } }).body + render(Complete, { props: { snapshot, ...at(0), config } }).body;
  };
  const merging = finished({ merge: { state: "unconfirmed", unconfirmed, startedAt: since, pullRequests: [{ repository: "acme-shop", number: 218 }], folder: "~/w" } });
  const pushing = finished({ planPush: { key: "plan-push-op-9", state: "unconfirmed", unconfirmed, sessionId: "push-session-1", proposalId: "p".repeat(64) } });
  for (const page of [merging, pushing]) { expect(text(page)).toContain("Checking session"); expect(text(page)).toContain(MESSAGE); }
});

describe("disconnected pages stop spinning and stop counting running time (AC-LIVE-01)", () => {
  it("stops spinning RequirementsPlan, CurrentPhase and final-review feedback when disconnected, and strips deliveryActivity", () => {
    const row = { key: "prd#1", activityId: "a1", title: "Write the PRD", skill: "prd-writing-standards", state: "running" as const, startedAt: new Date(RUNNING_NOW - 12 * MINUTE).toISOString() };
    const waitingRow = { key: "design#1", activityId: "a2", title: "Write the design", skill: "technical-design-writing-standards", state: "waiting" as const, startedAt: new Date(RUNNING_NOW - 5 * MINUTE).toISOString() };
    const snap = (rows: RequirementsView["rows"], extra: Partial<RequirementsView> = {}): Snapshot => {
      const snapshot = { ...runningSnapshot(), requirements: { origin: { kind: "brief", path: "b", title: "B", files: [], commit: "a".repeat(40), committedAt: since }, plan: { status: "reading" as const, readingSince: new Date(RUNNING_NOW - 2 * MINUTE).toISOString(), agent: "Claude Code", canReadAgain: false }, rows, feedback: [], ...extra } as RequirementsView };
      snapshot.current = { ...snapshot.current!, phaseId: "req-a1", deliveryActivity: { label: "Implementing", repository: "acme-shop", environment: "dev" } };
      return snapshot;
    };
    const lostPlan = render(Running, { props: { snapshot: snap([row, waitingRow]), ...at(30, false) } }).body;
    expect(spins(lostPlan)).toBe(false);
    expect(text(lostPlan)).toContain("Last known: reading the plan from the Enso Method installed here");
    expect(text(lostPlan)).toContain("Last known: Running");
    expect(text(lostPlan)).toContain("Last known: Waiting");
    expect(text(lostPlan)).toContain("Started prd-writing-standards Started 11:35 AM · 12m");
    expect(text(lostPlan)).not.toContain("Running prd-writing-standards");
    expect(text(lostPlan)).not.toContain("Running technical-design-writing-standards");

    const lostCard = render(CurrentPhase, { props: { snapshot: snap([row]), ...at(30, false) } }).body;
    expect(text(lostCard)).toContain("started prd-writing-standards");
    expect(text(lostCard)).not.toContain("running prd-writing-standards");
    expect(text(lostCard)).not.toContain("Implementing · acme-shop");

    const checkingCard = render(CurrentPhase, { props: { snapshot: { ...snap([row]), current: { ...snap([row]).current!, unconfirmed } }, ...at(0, true) } }).body;
    expect(text(checkingCard)).not.toContain("Implementing · acme-shop");

    // Final-review feedback card doesn't claim a fresh session is working when disconnected.
    const feedbackRow = { key: "kiln:feedback#1", activityId: "fb1", title: "Apply feedback", skill: "prd-writing-standards", state: "running" as const, startedAt: since };
    const feedbackSnap = snap([feedbackRow], { afterFinalFeedback: "review" });
    feedbackSnap.current = { ...feedbackSnap.current!, phaseId: "req-fb1" };
    const lostFeedback = text(render(CurrentPhase, { props: { snapshot: feedbackSnap, ...at(0, false) } }).body);
    expect(lostFeedback).toContain("Applying your feedback");
    expect(lostFeedback).not.toContain("A fresh session is working in your feedback");
  });

  it("stops Complete and StateHeader from spinning or advancing row clocks while merging, pushing the plan or checking for new phases", () => {
    const startedAt = new Date(RUNNING_NOW - 10 * MINUTE).toISOString();
    const cases: { label: string; mutate: (snapshot: Snapshot) => void; expectWords: string }[] = [
      {
        label: "merge running",
        mutate: snapshot => {
          snapshot.afterDelivery = { pullRequests: [{ repository: "acme-shop", number: 218, state: "open", readAt: since }], waiting: true, offer: { kind: "offered", available: false }, merge: { state: "running", startedAt, pullRequests: [{ repository: "acme-shop", number: 218 }], folder: "~/w" } };
          snapshot.activities = [...snapshot.phases, { id: "merge", kind: "merge", title: "Merge", file: "merging #218 into develop", state: "implementing", sessionStartedAt: startedAt, finishedByPerson: false }];
        },
        expectWords: "Last known: Merging",
      },
      {
        label: "plan push running",
        mutate: snapshot => {
          snapshot.afterDelivery = { pullRequests: [], waiting: true, offer: { kind: "nothing", available: false }, planPush: { key: "plan-push-1", state: "running", sessionId: "s1", proposalId: "p".repeat(64) } };
          snapshot.activities = [...snapshot.phases, { id: "plan-push-1", kind: "plan_push", title: "Push the plan", file: "pushing to develop", state: "implementing", sessionStartedAt: startedAt, finishedByPerson: false }];
        },
        expectWords: "Last known: Pushing the plan",
      },
      {
        label: "plan push accepting",
        mutate: snapshot => {
          snapshot.afterDelivery = { pullRequests: [], waiting: true, offer: { kind: "nothing", available: false }, planPush: { key: "plan-push-1", state: "accepting", sessionId: "s1", proposalId: "p".repeat(64) } };
        },
        expectWords: "Last known: Checking for new phases",
      },
      {
        label: "continuation preparing",
        mutate: snapshot => {
          snapshot.continuation = { acceptance: { state: "preparing", proposalId: "p".repeat(64) } as NonNullable<NonNullable<Snapshot["continuation"]>["acceptance"]> };
        },
        expectWords: "Last known: Preparing additional work",
      },
      {
        label: "plan check checking",
        mutate: snapshot => {
          snapshot.continuation = { check: { status: "checking" } as NonNullable<NonNullable<Snapshot["continuation"]>["check"]> };
        },
        expectWords: "Last known: Checking for new phases",
      },
    ];
    for (const entry of cases) {
      const snapshot = completeSnapshot();
      entry.mutate(snapshot);
      const header0 = render(StateHeader, { props: { snapshot, ...at(0, false) } }).body;
      const page0 = render(Complete, { props: { snapshot, ...at(0, false), config } }).body;
      const page30 = render(Complete, { props: { snapshot, ...at(30, false), config } }).body;
      expect(spins(header0), entry.label).toBe(false);
      expect(spins(page0), entry.label).toBe(false);
      expect(text(header0), entry.label).toContain(entry.expectWords);
      expect(text(page0), entry.label).toContain(entry.expectWords);
      expect(text(page0), entry.label).not.toMatch(/merging #218|pushing to develop/);
      // Row duration freezes at lastSeenAt even as `now` advances by 30 minutes.
      const stripBanner = (markup: string) => text(markup).replace(/Lost connection[^.]*\./g, "").replace(/\d+ (min|sec)\w* ago/g, "");
      expect(stripBanner(page30), entry.label).toBe(stripBanner(page0));
    }
  });

  it("freezes RunExit's stopLine with no running duration when disconnected", () => {
    const snapshot = runningSnapshot();
    snapshot.exit = { available: true, command: "kiln run docs/prds/customer-returns", modes: ["after_current_step", "now"], working: true, doing: { text: "Implementing phase 2b", since: new Date(RUNNING_NOW - 15 * MINUTE).toISOString() } };
    const connectedHtml = text(render(RunExit, { props: { snapshot, config, connected: true, now: RUNNING_NOW } }).body);
    expect(connectedHtml).toContain("Implementing phase 2b · 15 min on this step");
    const lost0 = text(render(RunExit, { props: { snapshot, config, connected: false, now: RUNNING_NOW } }).body);
    const lost30 = text(render(RunExit, { props: { snapshot, config, connected: false, now: RUNNING_NOW + 30 * MINUTE } }).body);
    expect(lost0).toContain("Last known: Implementing phase 2b");
    expect(lost0).not.toContain("on this step");
    expect(lost30).toBe(lost0);
  });
});

describe("pause panels while unconfirmed or when nothing is running (AC-LIVE-01)", () => {
  it("PausePanel reports checking when pauseNow is unconfirmed and omits 'Current work continues.' when nothing confirmed runs", () => {
    const unconfirmedPause = pausingSnapshot({ running: [], stopped: false, unconfirmed, cancel: { available: false } });
    const panelHtml = text(render(PausePanel, { props: { snapshot: unconfirmedPause, connected: true } }).body);
    expect(panelHtml).toContain("Pausing — checking whether the session is still running.");
    expect(panelHtml).not.toContain("Running now");

    // A page that has lost its Kiln says neither the pause nor its command is under way now.
    const command = pausingSnapshot({ running: [{ tool: "Bash", input: "npm test" }], stopped: false });
    const now = (connected: boolean) => text(render(PausePanel, { props: { snapshot: command, connected } }).body);
    expect(now(true)).toContain("Running now ● Bash(npm test)");
    expect(now(false)).toContain("Last known to be running ● Bash(npm test)");
    expect(now(false)).toMatch(/Last known: Pausing/); expect(now(false)).not.toContain("Running now");

    const idlePause = runningSnapshot();
    idlePause.pause.pending = true;
    idlePause.current = undefined;
    expect(text(render(PausePanel, { props: { snapshot: idlePause, connected: true } }).body)).not.toContain("Current work continues.");
    const requestedPause = runningSnapshot();
    requestedPause.pause.pending = true;
    expect(text(render(PausePanel, { props: { snapshot: requestedPause, connected: false } }).body)).not.toContain("Current work continues.");
    expect(text(render(PausePanel, { props: { snapshot: requestedPause, connected: true } }).body)).toContain("Current work continues.");
    const unconfirmedPauseCurrent = runningSnapshot();
    unconfirmedPauseCurrent.pause.pending = true;
    unconfirmedPauseCurrent.current!.unconfirmed = unconfirmed;
    expect(text(render(PausePanel, { props: { snapshot: unconfirmedPauseCurrent, connected: true } }).body)).not.toContain("Current work continues.");
  });

  it("RunPausePanel omits 'Current work continues.' when no phase is confirmed running", () => {
    const idleRun = { ...runningSnapshot(), current: undefined, pause: { ...runningSnapshot().pause, pending: true }, inProgress: [{ phaseId: "2b", key: "2b", state: "waiting", headerState: "waiting" } as PhaseInProgressView], liveControl: { ...runningSnapshot().liveControl!, runPause: { phases: [], cancel: { available: false } } } } as Snapshot;
    const html = text(render(RunPausePanel, { props: { snapshot: idleRun, connected: true } }).body);
    expect(html).not.toContain("Current work continues.");

    const unconfirmedRun = { ...runningSnapshot(), pause: { ...runningSnapshot().pause, pending: true }, inProgress: [{ phaseId: "2b", key: "2b", state: "working", headerState: "pausing", current: { ...runningSnapshot().current!, unconfirmed } } as PhaseInProgressView] } as Snapshot;
    expect(text(render(RunPausePanel, { props: { snapshot: unconfirmedRun, connected: true } }).body)).not.toContain("Current work continues.");

    const disconnectedLive = { ...runningSnapshot(), pause: { ...runningSnapshot().pause, pending: true }, inProgress: [{ phaseId: "2b", key: "2b", state: "working", headerState: "running", current: runningSnapshot().current } as PhaseInProgressView] } as Snapshot;
    expect(text(render(RunPausePanel, { props: { snapshot: disconnectedLive, connected: false } }).body)).not.toContain("Current work continues.");
    expect(text(render(RunPausePanel, { props: { snapshot: disconnectedLive, connected: true } }).body)).toContain("Current work continues.");

    const pausing = { ...runningSnapshot(), pause: { ...runningSnapshot().pause, run: { phase: "pausing", rows: [], cancel: { available: true }, instructionId: "p", targets: [] } } } as unknown as Snapshot;
    expect(text(render(RunPausePanel, { props: { snapshot: pausing, connected: true } }).body)).toContain("Pause Pausing the run.");
    expect(text(render(RunPausePanel, { props: { snapshot: pausing, connected: false } }).body)).toContain("Pause Last known: Pausing the run.");
  });

  it("PhasePlan and StateHeader handle per-phase pauseNow on parallel runs so an exited pausing phase shows non-spinning Pausing, not Needs you", () => {
    const snap = pausingSnapshot({ running: [], stopped: true, cancel: { available: false } }, { exited: true });
    const perPhasePause = snap.liveControl!;
    snap.liveControl = undefined;
    snap.header = { state: { kind: "pausing", phases: ["2b"], inProgress: 1 }, maximum: 2 };
    snap.inProgress = [{ phaseId: "2b", key: "2b", state: "needs_you", headerState: "pausing", liveControl: perPhasePause } as PhaseInProgressView];
    const html = strip(render(Running, { props: { snapshot: snap, ...at(0) } }).body);
    expect(spins(html)).toBe(false);
    expect(text(html)).toContain("Pausing phase 2b");
    expect(html).toMatch(/<li data-phase="2b"[^>]*>(?:(?!<\/li>)[\s\S])*?<span class="pill amber-outline[^"]*">Pausing<\/span>/);
    expect(html).not.toMatch(/<li data-phase="2b"[^>]*>(?:(?!<\/li>)[\s\S])*?>Needs you</);
  });
});
