// What each page shows of a step nothing is known to run for (Kiln Run It Again AC-LIVE-01;
// technical design, "Showing Working Only While It Is"). While Kiln can't tell whether its session
// still runs: Checking session with the reason, nothing spinning and the session's clock where it
// stood, on every kind of step. That the state comes and goes on an open page is proved in
// src/engine/session-liveness.integration.test.ts. Once Kiln is lost: only the last known state.
process.env.TZ = "America/New_York";

import { render } from "svelte/server";
import { describe, expect, it } from "vitest";
import type { AfterDeliveryView, RequirementsView, Snapshot } from "../../../src/engine/snapshot.js";
import { completeSnapshot, pausingSnapshot, RUNNING_NOW, runningSnapshot } from "../../../src/test-support/sample-snapshots.js";
import { cardsOf, headerOf, planRow, text as words } from "../test-support/page-parts.js";
import { renderPage, renderSession } from "../test-support/render-page.js";
import RunExit from "./RunExit.svelte";

const MINUTE = 60_000;
const since = new Date(RUNNING_NOW).toISOString();
const unconfirmed = { since, reason: "Process identity lookup failed: it took longer than 5 seconds" };
const MESSAGE = `Checking whether the session is still running… ${unconfirmed.reason} Kiln starts nothing in its place while it rechecks every 5 seconds. Exit now is still available.`;
const text = (markup: string) => words(markup).replace(/&#39;/g, "'");
const spins = (markup: string) => /class="[^"]*\bspin\b/.test(markup);
/** The page `later` minutes after Kiln could last check. */
const at = (later: number, connected = true) => ({ connected, now: RUNNING_NOW + later * MINUTE, lastSeenAt: RUNNING_NOW });
const config = { token: "t", base: "/customer-returns" };
const page = (snapshot: Snapshot, later = 0, connected = true) => renderPage({ snapshot, config, ...at(later, connected) }).body;
const session = (snapshot: Snapshot, later = 0, connected = true, phaseId = "2b") => renderSession({ snapshot, phaseId, config, ...at(later, connected) }).body;

function checking(snapshot: Snapshot = runningSnapshot()): Snapshot {
  snapshot.current!.unconfirmed = unconfirmed;
  snapshot.phases.find(phase => phase.id === snapshot.current!.phaseId)!.unconfirmed = unconfirmed;
  return snapshot;
}

describe("a phase", () => {
  it("reads Checking session on the header, its card, its row and its own page, with the reason and nothing spinning", () => {
    for (const shown of [page(checking()), session(checking())]) {
      expect(headerOf(shown)).toContain("Checking session");
      expect(text(shown)).not.toMatch(/Running phase 2b|Now · phase 2b/);
      expect(spins(shown)).toBe(false);
    }
    expect(text(cardsOf(page(checking())))).toContain(MESSAGE);
    expect(text(planRow(page(checking()), "2b"))).toContain("Checking session");
    // The same pages while it is confirmed do spin, and say none of it.
    expect(spins(page(runningSnapshot()))).toBe(true);
    expect(text(page(runningSnapshot()))).not.toContain("Checking session");
  });

  it("keeps the session's time where it stood while the page's own clock goes on", () => {
    const still = (snapshot: Snapshot, later: number, connected = true) => text(session(snapshot, later, connected)).replaceAll(/\d+ ?(min|sec|s)\w* ago/g, "").replace(/Connection to Kiln lost[^.]*\./g, "");
    expect(still(checking(), 30)).toBe(still(checking(), 0));
    expect(still(runningSnapshot(), 30)).not.toBe(still(runningSnapshot(), 0));
    expect(still(runningSnapshot(), 30, false)).toBe(still(runningSnapshot(), 0, false));
  });

  it("takes the place of Pausing, and is the last known state on a page that has lost Kiln", () => {
    const pausing = headerOf(page(checking(pausingSnapshot())));
    expect(pausing).toContain("Checking session"); expect(pausing).not.toContain("Pausing");
    for (const lost of [page(checking(), 0, false), session(checking(), 0, false)]) {
      expect(headerOf(lost)).toContain("Last known: Checking session");
      expect(spins(lost)).toBe(false);
    }
  });
});

it("a requirements stage's row, card and own page read Checking session and nothing says it is running", () => {
  const row = { key: "prd#1", activityId: "a1", title: "Write the PRD", skill: "prd-writing-standards", state: "running" as const, startedAt: new Date(RUNNING_NOW - 12 * MINUTE).toISOString() };
  const stage = (one: RequirementsView["rows"][number]): Snapshot => {
    const snapshot = { ...runningSnapshot(), requirements: { origin: { kind: "brief", path: "b", title: "B", files: [], commit: "a".repeat(40), committedAt: since }, plan: { status: "read", agent: "Claude Code", canReadAgain: true }, rows: [one], feedback: [] } as RequirementsView };
    snapshot.current = { ...snapshot.current!, phaseId: "req-a1", ...(one.unconfirmed ? { unconfirmed } : {}) };
    snapshot.phases = snapshot.phases.map(phase => phase.state === "implementing" ? { ...phase, state: "planned" as const } : phase);
    return snapshot;
  };
  const shown = page(stage({ ...row, unconfirmed }), 30);
  expect(text(shown)).toContain("Started prd-writing-standards");
  expect(text(shown)).not.toContain("Running prd-writing-standards");
  expect(text(cardsOf(shown))).toContain(MESSAGE);
  expect(spins(shown)).toBe(false);
  expect(spins(page(stage(row), 30))).toBe(true);
  // Its own page marks it by its place in the plan, never by the activity's internal ID.
  const own = session(stage({ ...row, unconfirmed }), 0, true, "req-a1");
  expect(text(own)).toContain("Checking session");
  expect(text(own)).not.toContain("req-a1");
});

it("a merge session and a push of the plan say so on the finished page", () => {
  const finished = (after: Partial<AfterDeliveryView>): string => {
    const snapshot = completeSnapshot();
    snapshot.afterDelivery = { pullRequests: [{ repository: "acme-shop", number: 218, state: "open", readAt: since }], waiting: true, offer: { kind: "offered", available: false }, ...after };
    return page(snapshot);
  };
  const merging = finished({ merge: { state: "unconfirmed", unconfirmed, startedAt: since, pullRequests: [{ repository: "acme-shop", number: 218 }], folder: "~/w" } });
  const pushing = finished({ planPush: { key: "plan-push-op-9", state: "unconfirmed", unconfirmed, sessionId: "push-session-1", proposalId: "p".repeat(64) } });
  for (const shown of [merging, pushing]) { expect(headerOf(shown)).toContain("Checking session"); expect(text(cardsOf(shown))).toContain(MESSAGE); expect(spins(shown)).toBe(false); }
});

it("freezes the exit page's line, with no running time, once Kiln is lost", () => {
  const snapshot = runningSnapshot();
  snapshot.exit = { available: true, command: "kiln run docs/prds/customer-returns", modes: ["after_current_step", "now"], working: true, doing: { text: "Implementing phase 2b", since: new Date(RUNNING_NOW - 15 * MINUTE).toISOString() } };
  const exit = (later: number, connected: boolean) => text(render(RunExit, { props: { snapshot, config, connected, now: RUNNING_NOW + later * MINUTE } }).body);
  expect(exit(0, true)).toContain("Implementing phase 2b · 15 min on this step");
  expect(exit(0, false)).toContain("Last known: Implementing phase 2b");
  expect(exit(0, false)).not.toContain("on this step");
  expect(exit(30, false)).toBe(exit(0, false));
});

it("a pause whose session Kiln can't confirm says it is checking", () => {
  const snapshot = pausingSnapshot({ running: [], stopped: false, unconfirmed, cancel: { available: false } });
  const shown = text(page(snapshot));
  expect(shown).toContain("Pausing — checking whether the session is still running.");
});
