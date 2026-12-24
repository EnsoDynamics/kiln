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
import PhaseCards from "../components/PhaseCards.svelte";
import RequirementsPlan from "../components/RequirementsPlan.svelte";
import StateHeader from "../components/StateHeader.svelte";
import Complete from "./Complete.svelte";
import PhaseDetail from "./PhaseDetail.svelte";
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
    const card = (snapshot: Snapshot, later: number) => text(render(PhaseDetail, { props: { snapshot, phaseId: "2b", ...at(later) } }).body);
    expect(card(checking(), 30).replaceAll(/\d+ (min|sec)\w* ago/g, "")).toBe(card(checking(), 0).replaceAll(/\d+ (min|sec)\w* ago/g, ""));
    expect(card(runningSnapshot(), 30)).not.toBe(card(runningSnapshot(), 0));
  });

  it("takes the place of Pausing, and is the last known state on a page that has lost Kiln", () => {
    const pausing = checking(pausingSnapshot());
    expect(text(render(StateHeader, { props: { snapshot: pausing, ...at(0) } }).body)).toContain("Checking session");
    expect(text(render(StateHeader, { props: { snapshot: pausing, ...at(0) } }).body)).not.toContain("Pausing");
    const lost = render(Running, { props: { snapshot: checking(), ...at(0, false) } }).body;
    expect(text(lost)).toContain("Last known: Checking session");
    expect(text(lost)).not.toContain(MESSAGE);
    expect(spins(lost)).toBe(false);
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
