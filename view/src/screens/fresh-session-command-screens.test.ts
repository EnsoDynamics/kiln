// The terminal command for an activity that hasn't started, rendered to HTML (Kiln Phase Model
// Tiers AC-PICK-07; Kiln Follow Your Run UI AC-STOP-02): once its current choice isn't the one its
// saved session ran on (here moved to Codex), the card of the paused or stopped work gives a new
// session on the current choice's agent, never the command that reopens the saved conversation.
process.env.TZ = "America/New_York";

import { describe, expect, it } from "vitest";
import type { Snapshot } from "../../../src/engine/snapshot.js";
import { handBackSnapshot, needsYouUsageLimitSnapshot, pausedHoldSnapshot, USAGE_LIMIT_NOW } from "../../../src/test-support/sample-snapshots.js";
import { sampleTerminal, TOLD_LINE } from "../../../src/test-support/sample-work-facts.js";
import { renderPage } from "../test-support/render-page.js";

const strip = (markup: string) => markup.replace(/<!--[\s\S]*?-->/g, "");
const page = { key: "2b", draft: "", choice: false, unsent: false };
const SESSION_2B = "7c1e9f2a-4b6d-4e1a-9c3f-2d8b5a6e1f04";

/**
 * Phase 2b's session never got a response and its current choice moved to Codex: the snapshot
 * carries no reopen command and its terminal answer starts a new Codex session.
 */
function movedToCodex(snapshot: Snapshot): Snapshot {
  const stop = snapshot.needsYou!;
  expect(stop.resumeCommand).toContain(`claude --resume ${SESSION_2B}`);
  delete stop.resumeCommand;
  stop.newSession = true;
  stop.agent = "Claude Code";
  snapshot.phases = snapshot.phases.map(row => row.id === "2b" ? { ...row, model: { state: "will_run_on", choice: { agentId: "codex", agent: "Codex", model: "gpt-6.1-sol", modelName: "GPT Sol", effort: "high" } } } : row);
  return snapshot;
}

describe("the terminal command for an activity whose choice changed (AC-PICK-07)", () => {
  it.each([["paused", pausedHoldSnapshot, "Or carry it on in a terminal, then resume"], ["stopped", handBackSnapshot, "Or finish it in a terminal, then check again"], ["stopped at a usage limit", needsYouUsageLimitSnapshot, "Or finish it in a terminal, then check again"]] as const)("starts a new Codex session on %s work, with no reopen command", (_, make, lead) => {
    const snapshot = movedToCodex(make());
    const facts = { work: { "2b": { stage: "checking" as const, agentId: "claude_code" as const, terminal: sampleTerminal("2b", { agentId: "codex" }, make === pausedHoldSnapshot ? "carry_on" : "finish", make === pausedHoldSnapshot ? "Resume" : "Check again") } } };
    const html = strip(renderPage({ snapshot, now: USAGE_LIMIT_NOW, page, facts }).body);
    const command = new RegExp(`<h3[^>]*>${lead}</h3>[\\s\\S]*?data-command="([^"]*)"`).exec(html)?.[1];
    expect(command).toMatch(/&amp;&amp; codex /);
    expect(html).not.toContain("--resume");
    expect(html).not.toContain(SESSION_2B);
    expect(html).toContain(TOLD_LINE);
  });
});
