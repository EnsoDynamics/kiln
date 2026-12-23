// What a page that has lost Kiln shows in place of its terminal commands (Kiln Follow Your Run UI
// AC-STOP-02, AC-SAME-02; technical design, "One Answer for Every Stop").

import { describe, expect, it } from "vitest";
import type { TerminalAnswer } from "../../../src/engine/terminal-answer.js";
import type { WorkCardView } from "../../../src/engine/work-cards.js";
import { runningSnapshot } from "../../../src/test-support/sample-snapshots.js";
import { phaseSnapshot, withoutCommands } from "./phases-in-progress.js";

const command = { command: "cd ~/work && claude --resume 7f3a", lead: "Or finish it in a terminal, then check again" };
const reopens: TerminalAnswer = { kind: "reopens", ...command };
const card = (state: WorkCardView["state"], terminal: TerminalAnswer) => ({ key: state, state, terminal }) as WorkCardView;

describe("a page that has lost Kiln", () => {
  it("takes every command away, and names kiln status where that gives it too", () => {
    const base = runningSnapshot();
    const shown = withoutCommands({
      ...base, work: [card("needs_you", reopens), card("paused", { kind: "starts_new", ...command, line: "" }), card("waiting", { kind: "signs_in", ...command }), card("running", { kind: "later", line: "Pause it first." })],
      runStops: [{ title: "The phase plan needs fixing", terminal: reopens }] as never, sessionTerminals: { 2: reopens },
      requirements: { rows: [], review: { kind: "early", terminal: reopens } } as never,
    });
    const withheld = (line: string) => ({ kind: "withheld", line });
    const saved = withheld(`Reconnect to see this command. If Kiln is closed, \`kiln status ${base.feature.prdFolder}\` gives it.`);
    const only = withheld("Reconnect to see this command.");
    expect(shown.work!.map(one => one.terminal)).toEqual([saved, saved, only, { kind: "later", line: "Pause it first." }]);
    expect([shown.runStops![0]!.terminal, shown.sessionTerminals![2], shown.requirements!.review!.terminal]).toEqual([saved, only, saved]);
    expect(JSON.stringify(shown)).not.toContain("claude --resume 7f3a");
  });
});

it("gives a phase beside others the messages of its own that weren't sent, never another's (AC-KEEP-01)", () => {
  const own = [{ id: "r2", text: "Keep the old names." }];
  const snapshot = { ...runningSnapshot(), unsentReplies: [{ id: "r1", text: "Another phase's." }] };
  const entry = { phaseId: "3", needsYou: {} } as never as Parameters<typeof phaseSnapshot>[1];
  expect(phaseSnapshot(snapshot, { ...entry, unsentReplies: own }).unsentReplies).toEqual(own);
  expect(phaseSnapshot(snapshot, entry).unsentReplies).toBeUndefined();
});
