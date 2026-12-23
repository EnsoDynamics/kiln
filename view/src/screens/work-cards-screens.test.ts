// The cards of the work in progress rendered to HTML (Kiln Follow Your Run UI AC-NOW-01, AC-NOW-02,
// AC-MESSAGE-01, AC-PAUSE-01, AC-PAUSE-02), in the states a run passes through as phases end beside
// each other. Pressing them is in work-in-progress-cards-browser.integration.test.ts.
process.env.TZ = "America/New_York";

import { expect, it } from "vitest";
import type { Snapshot } from "../../../src/engine/snapshot.js";
import type { RunFacts } from "../../../src/engine/run-view.js";
import { requirements, stages } from "../../../src/test-support/run-states.js";
import { RUNNING_NOW } from "../../../src/test-support/sample-snapshots.js";
import { atWork, SAID, targetOf } from "../../../src/test-support/work-in-progress.js";
import { cardsOf, text } from "../test-support/page-parts.js";
import { renderPage } from "../test-support/render-page.js";

const page = (snapshot: Snapshot, facts?: RunFacts) => renderPage({ snapshot, ...(facts ? { facts } : {}), now: RUNNING_NOW }).body;
const pauses = (body: string) => [...cardsOf(body).matchAll(/<button[^>]*data-pause[ =>][\s\S]*?<\/button>/g)].map(match => text(match[0]));
/** One phase left of a run that builds two at once: the run's Pause now is still what a press sends. */
function lastOfTwo() {
  const work = atWork(["3"]);
  work.snapshot.pause = { pending: false, active: false, runOffer: { available: true, targets: [targetOf("3")] } };
  return work;
}

it("offers Pause once: over the cards while phases run side by side, and on the card of the last one left", () => {
  const two = atWork(["3", "4"]), one = lastOfTwo();
  expect(pauses(page(two.snapshot, two.facts))).toEqual(["Pause the run"]);
  expect(pauses(page(one.snapshot, one.facts))).toEqual(["Pause"]);
});

it("shows what the agent said and when, and its last three actions on the large card only", () => {
  const one = atWork(["3"]), two = atWork(["3", "4"]);
  const large = cardsOf(page(one.snapshot, one.facts)), compact = cardsOf(page(two.snapshot, two.facts));
  const actions = (body: string) => [...body.matchAll(/<div class="act[^"]*" data-last-action[\s\S]*?<\/div>/g)].map(match => text(match[0]));
  expect(actions(large)).toEqual(["Edit src/returns/refund.ts 34s ago", "Read src/returns/refund.ts 1 min ago", expect.stringMatching(/^Agent reviewer re-reads the phase .* 2 min ago$/)]);
  expect(actions(compact)).toEqual([]);
  for (const body of [large, compact]) expect(text(body)).toContain(`Claude said · 1 min ago ${SAID["3"]}`);
  one.facts.work!["3"]!.activity!.lastMessage!.at = new Date(RUNNING_NOW - 20_000).toISOString();
  expect(text(cardsOf(page(one.snapshot, one.facts)))).toContain("Claude said · 20s ago");
});

it("keeps a phase's own pause, and Cancel, once the phase beside it has ended", () => {
  const { snapshot, facts } = lastOfTwo();
  const target = targetOf("3"), requestedAt = new Date(RUNNING_NOW - 4000).toISOString();
  Object.assign(snapshot.liveControl!, { available: false, reason: "Pausing.",
    takeover: { target, instructionId: "own-3", operationId: "o", requestedAt, state: "pending", observedAt: requestedAt, reason: "Pausing." },
    pauseNow: { phase: "pausing", activityKey: "3", label: "phase 3", requestedAt, stopped: false, running: [], cancel: { available: true } } });
  const cards = cardsOf(page(snapshot, facts));
  expect(cards).toContain('data-pause-band="stopping"');
  expect(cards).toMatch(/<button[^>]*>Cancel<\/button>/);
});

it("names the agent the work runs on in its message field, also for a stage's feedback", () => {
  const snapshot = requirements(stages(1, "running"), "implementing");
  const agent = (id: "codex" | "claude_code", name: string) => {
    const row = snapshot.requirements!.rows.find(one => one.state === "running")!;
    row.model = { ...row.model, choice: { agentId: id, agent: name, modelId: "m", modelName: "M" } } as never;
    return /placeholder="(Tell [^"]*)"/.exec(cardsOf(page(snapshot, { work: {} })))?.[1];
  };
  expect([agent("codex", "Codex"), agent("claude_code", "Claude Code")]).toEqual(["Tell Codex something", "Tell Claude something"]);
});

it("says what Ctrl+C in the terminal interrupts while phases run side by side", () => {
  const { snapshot, facts } = atWork(["3", "4"]);
  expect(text(page(snapshot, facts))).toContain("Ctrl+C there interrupts phases 3 and 4, and kiln run picks up where it left off.");
});
