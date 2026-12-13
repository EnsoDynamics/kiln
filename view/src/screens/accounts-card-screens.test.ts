// Kiln Accounts and Usage AC-ACCT-01 and AC-ACCT-06 on every page of a run: one card headed
// Accounts in place of the account panels, Documents found's account lines, the billing cards and
// the setup panel's account and billing panels, with one Refresh and none of the controls it
// replaces. What the card draws is in `components/AccountsCard.test.ts`.
process.env.TZ = "America/New_York";

import { render } from "svelte/server";
import { describe, expect, it } from "vitest";
import type { Component } from "svelte";
import type { RequirementsView, Snapshot } from "../../../src/engine/snapshot.js";
import { accountsSample, documentsFoundSnapshot, folderMissingSnapshot, handBackSnapshot, needsYouMessageSnapshot, needsYouUsageLimitSnapshot, pausedHoldSnapshot, pausedSnapshot, RUNNING_NOW, runningSnapshot, waitingSnapshot } from "../../../src/test-support/sample-snapshots.js";
import { setViewContext } from "../lib/view-context.js";
import FolderSetupPanel from "../components/FolderSetupPanel.svelte";
import DocumentsFound from "./DocumentsFound.svelte";
import NeedsYou from "./NeedsYou.svelte";
import Paused from "./Paused.svelte";
import PausedHold from "./PausedHold.svelte";
import PhaseHandoff from "./PhaseHandoff.svelte";
import Requirements from "./Requirements.svelte";
import Running from "./Running.svelte";
import Waiting from "./Waiting.svelte";

const page = { key: "2b", draft: "", choice: false, unsent: false };
const config = { token: "t", base: "/customer-returns" };

function requirementsSnapshot(): Snapshot {
  const base = runningSnapshot();
  const requirements: RequirementsView = {
    origin: { kind: "prd", path: "docs/changes/return-labels", title: "Return labels", files: ["docs/changes/return-labels/return-labels-prd.md"], commit: "b83d1f6".padEnd(40, "0"), committedAt: "2026-11-27T14:05:00Z" },
    standsAt: "PRD written, no technical design yet",
    start: { from: "existing", branches: [{ name: "prd/return-labels", available: true }], previewId: "p", holds: "prd/return-labels" },
    plan: { status: "none", agent: "Claude Code", canReadAgain: true },
    rows: [{ key: "kiln:next", title: "Next stage", state: "next" }, { key: "build", title: "Build", state: "planned" }],
    feedback: [],
  };
  return { ...base, feature: { ...base.feature, state: "not_started" }, requirements, settings: { ...base.settings, featureBranch: "prd/return-labels" } };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- each screen takes its own props.
const pages: [string, () => Snapshot, Component<any>, Record<string, unknown>][] = [
  ["Documents found", documentsFoundSnapshot, DocumentsFound, { config, connected: true }],
  ["Running", runningSnapshot, Running, { connected: true, lastSeenAt: RUNNING_NOW }],
  ["Paused", pausedSnapshot, Paused, { connected: true, lastSeenAt: RUNNING_NOW }],
  ["Needs you", needsYouMessageSnapshot, NeedsYou, {}],
  ["Waiting", waitingSnapshot, Waiting, {}],
  ["the hand-back page", () => handBackSnapshot(), PhaseHandoff, { page }],
  ["a held Pause now", () => pausedHoldSnapshot(), PausedHold, { page }],
  ["Requirements before Start", requirementsSnapshot, Requirements, { config, connected: true }],
  ["the Folder missing setup panel", () => folderMissingSnapshot("merged"), FolderSetupPanel, { config, connected: true }],
];

// Kiln Cursor CLI and Ordered Fallbacks AC-SPEND-04: what holds Resume is the saved conversation's own billing, not an account reading that failed.
describe("Resume while Claude Code's billing allows no new launch", () => {
  const screens: typeof pages = [
    ["Needs you", needsYouMessageSnapshot, NeedsYou, {}],
    ["Needs you at a usage limit", needsYouUsageLimitSnapshot, NeedsYou, {}],
    ["Waiting", waitingSnapshot, Waiting, {}],
    ["Paused", pausedSnapshot, Paused, { connected: true, lastSeenAt: RUNNING_NOW }],
    ["the hand-back page", () => handBackSnapshot(), PhaseHandoff, { page: { ...page, draft: "Carry on." } }],
    ["a held Pause now", () => pausedHoldSnapshot(), PausedHold, { page }],
  ];
  it.each(screens)("%s offers it when that conversation may go on, and not otherwise", (_name, snapshotOf, screen, props) => {
    const resume = (billingPermits: boolean) => {
      const snapshot = snapshotOf();
      snapshot.agents.find(agent => agent.agentId === "claude_code")!.billing = { canLaunch: false } as never;
      const keys = new Set([snapshot.needsYou?.phaseId, snapshot.waiting?.phaseId, ...snapshot.phases.map(row => row.id)]);
      snapshot.resumes = [...keys].filter(key => key !== undefined).map(activityKey => ({ activityKey, billingPermits }));
      // The two held pages act only while the page is connected, so the live connection is set around them as App does.
      const connectedScreen = ((renderer: never, given: never) => { setViewContext({ config, connection: { connected: true } as never }); (screen as unknown as (...args: never[]) => void)(renderer, given); }) as unknown as typeof screen;
      const body = render(connectedScreen, { props: { snapshot, now: RUNNING_NOW, ...props }, context: new Map() }).body.replace(/<!--[\s\S]*?-->/g, "");
      const button = (body.match(/<button[^>]*>[\s\S]*?<\/button>/g) ?? []).find(one => /class="button solid/.test(one) && /resume|start/i.test(one.replace(/<[^>]+>/g, "")));
      expect(button).toBeDefined();
      return !/<button[^>]* disabled/.test(button!);
    };
    expect(resume(true)).toBe(true);
    expect(resume(false)).toBe(false);
  });
});

describe("one Accounts card on every page of a run (AC-ACCT-01, AC-ACCT-06)", () => {
  it.each(pages)("%s shows one Accounts card with one Refresh, and no Recheck billing or Refresh … information", (_name, snapshotOf, screen, props) => {
    const snapshot = snapshotOf();
    snapshot.accounts = accountsSample("near_limit");
    const body = render(screen, { props: { snapshot, now: RUNNING_NOW, ...props } }).body.replace(/<!--[\s\S]*?-->/g, "");
    expect(body.match(/data-accounts/g)).toHaveLength(1);
    expect(body).toMatch(/<h2 [^>]*class="eyebrow[^"]*">Accounts<\/h2>/);
    expect(body.match(/>Refresh<\/button>/g)).toHaveLength(1);
    expect(body).not.toMatch(/Recheck billing|Refresh Codex information|Refresh Cursor information|Refresh agent information/);
    // No account panel or billing card beside it.
    expect(body).not.toMatch(/data-billing-card|aria-label="(Claude|Codex|Cursor) billing"|>(Claude|Codex) account( · in use now)?</);
  });
});
