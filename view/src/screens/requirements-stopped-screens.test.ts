// The screens a run still in its requirements stops or waits on (Kiln Requirements Stages
// AC-STAGE-03, AC-STAGE-04, AC-TALK-02): Running, Paused, paused partway, and Waiting name the
// stage by its place and title, never as a phase or by its key, and each keeps the feedback card.
process.env.TZ = "America/New_York";

import { render } from "svelte/server";
import { expect, it } from "vitest";
import type { RequirementsRow, RequirementsView, Snapshot } from "../../../src/engine/snapshot.js";
import { pausedHoldSnapshot, pausedSnapshot, RUNNING_NOW, runningSnapshot, USAGE_LIMIT_NOW, waitingSnapshot } from "../../../src/test-support/sample-snapshots.js";
import { headerState } from "../lib/progress.js";
import Paused from "./Paused.svelte";
import PausedHold from "./PausedHold.svelte";
import Running from "./Running.svelte";
import Waiting from "./Waiting.svelte";

const text = (markup: string) => markup.replace(/<!--[\s\S]*?-->/g, "").replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&#39;|&apos;/g, "'").replace(/\s+/g, " ").replace(/ ([.,])/g, "$1").trim();
const buttons = (markup: string) => [...markup.matchAll(/<button\b[^>]*>([\s\S]*?)<\/button>/g)].map(match => text(match[1]!));
const ID = "6680a260-0000-4000-8000-000000000002";
const KEY = `req-${ID}`;
// A stage named as a phase, by its key, or counted against a phase plan that isn't written yet.
const AS_A_PHASE = /phase req-|req-[0-9a-f]{8}|\bof 0\b|\bphase 2b\b|the current phase|finish the phase yourself|A phase that has started/i;
const stage = (key: string, title: string, change: Partial<RequirementsRow> = {}): RequirementsRow => ({ key, title, skill: key.split("#")[0]!, state: "planned", ...change });
const requirements = (refinement: RequirementsRow["state"]): RequirementsView => ({
  origin: { kind: "brief", path: "source-material/count-boxes", title: "Count boxes", files: [], commit: "a".repeat(40), committedAt: "2026-10-17T13:00:00Z" },
  plan: { status: "read", agent: "Claude Code", methodUpdatedAt: "2026-10-10T15:00:00Z", readAt: "2026-10-17T13:01:00Z", canReadAgain: true },
  rows: [
    stage("prd-writing-standards#1", "Write the PRD", { state: "done", activityId: "6680a260-0000-4000-8000-000000000001", startedAt: "2026-10-17T14:00:00Z", finishedAt: "2026-10-17T14:38:00Z", pushedSha: "7c2e4f1aaaaaaaa" }),
    stage("autonomous-prd-refinement#1", "Refine the PRD", { state: refinement, activityId: ID, stop: "early" }),
    stage("kiln:early", "Early stakeholder review", { skill: "stakeholder-review-package", addedByKiln: "early" }),
    { key: "build", title: "Build", state: "planned" },
  ],
  feedback: [],
  feedbackTo: "next_session",
});
/** The sample run moved back into its requirements: no phase plan yet, and the refinement stage in the state given. */
const inRequirements = (base: Snapshot, refinement: RequirementsRow["state"], current = true): Snapshot => {
  const snapshot: Snapshot = { ...base, feature: { ...base.feature, phasesTotal: 0, phasesDone: 0 }, phases: [], requirements: requirements(refinement) };
  delete snapshot.activities;
  if (current) snapshot.feature.currentPhaseId = KEY; else delete snapshot.feature.currentPhaseId;
  return snapshot;
};

it("names the running stage, not a phase, in the terminal note and the settings (AC-STAGE-03)", () => {
  const snapshot = inRequirements(runningSnapshot(), "running");
  snapshot.current = { ...snapshot.current!, phaseId: KEY };
  const shown = text(render(Running, { props: { snapshot, connected: true, now: RUNNING_NOW, lastSeenAt: RUNNING_NOW } }).body);
  expect(shown).toContain("Ctrl+C there interrupts the current stage");
  expect(shown).toContain("Now · requirements stage 2 of 3");
  expect(shown).toContain("A stage that has started keeps the model it started with.");
  expect(shown).toContain("Where Kiln works Fixed for this PRD Worktree");
  expect(shown).not.toContain("The same for every");
  expect(shown).not.toMatch(AS_A_PHASE);
  // With the connection lost, the header still names the stage by its title.
  expect(headerState(snapshot, false, new Date(RUNNING_NOW))).toMatchObject({ kind: "interrupted", label: "Last known: Refine the PRD", facts: ["1 of 3 requirements stages done"] });
});

it("says which stage finished and which one Start launches when paused between stages (AC-STAGE-03, AC-STAGE-04)", () => {
  const snapshot = inRequirements(pausedSnapshot(), "next", false);
  const body = render(Paused, { props: { snapshot, connected: true, now: RUNNING_NOW, lastSeenAt: RUNNING_NOW } }).body;
  const shown = text(body);
  expect(shown).toContain("Paused after Write the PRD");
  expect(shown).toContain("Next: Refine the PRD");
  expect(shown).toContain("Write the PRD finished. Paused before the next stage.");
  expect(shown).toMatch(/Write the PRD finished with its commit and push at [^.]*10:38 AM\. Nothing is running\./);
  expect(shown).toContain("they apply to Refine the PRD.");
  expect(buttons(body)).toContain("Start Refine the PRD");
  expect(shown).not.toMatch(AS_A_PHASE);
  // Feedback is taken while paused, as at any time (AC-TALK-02).
  expect(body).toContain("data-feedback");
  expect(headerState(snapshot, true, new Date(RUNNING_NOW))).toMatchObject({ kind: "paused", label: "Paused", facts: ["1 of 3 requirements stages done"] });
});

it("names a stage paused partway by its place in the plan (AC-STAGE-03, AC-STAGE-04)", () => {
  const snapshot = inRequirements(pausedHoldSnapshot({ activityKey: KEY, label: "Refine the PRD" }), "needs_you");
  snapshot.needsYou = { ...snapshot.needsYou!, phaseId: KEY, phaseRecovery: { ...snapshot.needsYou!.phaseRecovery!, target: { ...snapshot.needsYou!.phaseRecovery!.target, phaseKey: KEY } } };
  const body = render(PausedHold, { props: { snapshot, now: RUNNING_NOW, page: { key: KEY, draft: "", choice: false, unsent: false } } }).body;
  const shown = text(body);
  expect(shown).toContain("Paused partway · requirements stage 2 of 3");
  expect(body).toMatch(/<[^>]*class="[^"]*circle[^"]*"[^>]*>\s*R2\s*</);
  expect(shown).not.toMatch(AS_A_PHASE);
  expect(body).toContain("data-feedback");
  expect(headerState(snapshot, true, new Date(RUNNING_NOW))).toMatchObject({ kind: "paused", label: "Paused in Refine the PRD" });
  expect(headerState(snapshot, true, new Date(RUNNING_NOW)).facts[0]).toBe("1 of 3 requirements stages done");
});

it("names the stage waiting for usage, and how to finish it yourself (AC-STAGE-03, AC-STAGE-04)", () => {
  const snapshot = inRequirements(waitingSnapshot(), "waiting");
  snapshot.waiting = { ...snapshot.waiting!, phaseId: KEY };
  const body = render(Waiting, { props: { snapshot, now: USAGE_LIMIT_NOW } }).body;
  const shown = text(body);
  expect(shown).toContain("Switch off to finish the stage yourself; Needs you then shows how.");
  expect(shown).not.toMatch(AS_A_PHASE);
  expect(body).toContain("data-feedback");
  const header = headerState(snapshot, true, new Date(USAGE_LIMIT_NOW));
  expect(header).toMatchObject({ kind: "waiting", label: "Waiting for usage" });
  expect(header.facts[0]).toBe("Requirements stage 2 of 3 · Refine the PRD");
});
