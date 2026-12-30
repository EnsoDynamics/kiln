// Kiln Accounts and Usage AC-ACCT-01 and AC-ACCT-06 on every page of a run: one card headed
// Accounts in place of the account panels, Documents found's account lines, the billing cards and
// the setup panel's account and billing panels, with one Refresh and none of the controls it
// replaces. What the card draws is in `components/AccountsCard.test.ts`.
process.env.TZ = "America/New_York";

import { render } from "svelte/server";
import { describe, expect, it } from "vitest";
import type { RequirementsView, Snapshot } from "../../../src/engine/snapshot.js";
import { accountsSample, completeSnapshot, documentsFoundSnapshot, folderMissingSnapshot, handBackSnapshot, needsYouMessageSnapshot, needsYouUsageLimitSnapshot, pausedHoldSnapshot, pausedSnapshot, RUNNING_NOW, runningSnapshot, waitingSnapshot } from "../../../src/test-support/sample-snapshots.js";
import FolderSetupPanel from "../components/FolderSetupPanel.svelte";
import { renderPage, type PageProps } from "../test-support/render-page.js";

const page = { key: "2b", draft: "", choice: false, unsent: false };
const config = { token: "t", base: "/customer-returns" };

function requirementsSnapshot(): Snapshot {
  const base = runningSnapshot();
  const requirements: RequirementsView = {
    origin: { kind: "prd", path: "docs/changes/return-labels", title: "Return labels", files: ["docs/changes/return-labels/return-labels-prd.md"], commit: "b83d1f6".padEnd(40, "0"), committedAt: "2026-11-27T14:05:00Z" },
    standsAt: "PRD written, no technical design yet",
    start: { from: "existing", bringUpToDate: true, repositories: [], closedCount: 0, branches: [{ name: "prd/return-labels", available: true }], previewId: "p", holds: "prd/return-labels" },
    plan: { status: "none", agent: "Claude Code", canReadAgain: true },
    rows: [{ key: "kiln:next", title: "Next stage", state: "next" }, { key: "build", title: "Build", state: "planned" }],
    feedback: [],
  };
  return { ...base, feature: { ...base.feature, state: "not_started" }, requirements, settings: { ...base.settings, featureBranch: "prd/return-labels" } };
}

function mergedSnapshot(): Snapshot {
  const snapshot = completeSnapshot();
  snapshot.afterDelivery = { waiting: false, offer: { kind: "all_merged", available: false }, pullRequests: [{ repository: "acme-shop", number: 218, state: "merged", mergedAt: "2026-10-17T15:40:00Z" }] } as never;
  return snapshot;
}

const pages: [string, () => Snapshot, Partial<PageProps>][] = [
  ["Documents found", documentsFoundSnapshot, { config }],
  ["Running", runningSnapshot, { lastSeenAt: RUNNING_NOW }],
  ["Paused", pausedSnapshot, { lastSeenAt: RUNNING_NOW }],
  ["Needs you", needsYouMessageSnapshot, {}],
  ["Waiting", waitingSnapshot, {}],
  ["the hand-back page", () => handBackSnapshot(), { page }],
  ["a held Pause now", () => pausedHoldSnapshot(), { page }],
  ["Requirements before Start", requirementsSnapshot, { config }],
  ["the finished run", completeSnapshot, {}],
  ["the merged run", mergedSnapshot, {}],
];

// Kiln Cursor CLI and Ordered Fallbacks AC-SPEND-04: what holds Resume is the saved conversation's own billing, not an account reading that failed.
describe("Resume while Claude Code's billing allows no new launch", () => {
  const screens: typeof pages = [
    ["Needs you", needsYouMessageSnapshot, {}],
    ["Needs you at a usage limit", needsYouUsageLimitSnapshot, {}],
    ["Waiting", waitingSnapshot, {}],
    ["Paused", pausedSnapshot, { lastSeenAt: RUNNING_NOW }],
    ["the hand-back page", () => handBackSnapshot(), { page: { ...page, draft: "Carry on." } }],
    ["a held Pause now", () => pausedHoldSnapshot(), { page }],
  ];
  it.each(screens)("%s offers it when that conversation may go on, and not otherwise", (_name, snapshotOf, props) => {
    const resume = (billingPermits: boolean) => {
      const snapshot = snapshotOf();
      snapshot.agents.find(agent => agent.agentId === "claude_code")!.billing = { canLaunch: false } as never;
      const keys = new Set([snapshot.needsYou?.phaseId, snapshot.waiting?.phaseId, ...snapshot.phases.map(row => row.id)]);
      snapshot.resumes = [...keys].filter(key => key !== undefined).map(activityKey => ({ activityKey, billingPermits }));
      const { body } = renderPage({ snapshot, now: RUNNING_NOW, config, ...props });
      const button = (body.match(/<button[^>]*>[\s\S]*?<\/button>/g) ?? []).find(one => /class="button solid/.test(one) && /resume|start/i.test(one.replace(/<[^>]+>/g, "")));
      expect(button).toBeDefined();
      return !/<button[^>]* disabled/.test(button!);
    };
    expect(resume(true)).toBe(true);
    expect(resume(false)).toBe(false);
  });
});

describe("one Accounts card on every page of a run (AC-ACCT-01, AC-ACCT-06)", () => {
  it.each([
    ...pages.map(([name, snapshotOf, props]) => [name, snapshotOf, (snapshot: Snapshot) => renderPage({ snapshot, now: RUNNING_NOW, ...props })] as const),
    ["the Folder missing setup panel", () => folderMissingSnapshot("merged"), (snapshot: Snapshot) => render(FolderSetupPanel, { props: { snapshot, now: RUNNING_NOW, config, connected: true } })] as const,
  ])("%s shows one Accounts card with one Refresh, and no Recheck billing or Refresh … information", (_name, snapshotOf, draw) => {
    const snapshot = snapshotOf();
    snapshot.accounts = accountsSample("near_limit");
    const body = draw(snapshot).body.replace(/<!--[\s\S]*?-->/g, "");
    expect(body.match(/data-accounts/g)).toHaveLength(1);
    expect(body).toMatch(/<h2 [^>]*class="eyebrow[^"]*">Accounts · % used<\/h2>/);
    expect(body.match(/>Refresh<\/button>/g)).toHaveLength(1);
    expect(body).not.toMatch(/Recheck billing|Refresh Codex information|Refresh Grok Build information|Refresh agent information/);
    // No account panel or billing card beside it.
    expect(body).not.toMatch(/data-billing-card|aria-label="(Claude|Codex|Grok Build) billing"|>(Claude|Codex) account( · in use now)?</);
  });
});
