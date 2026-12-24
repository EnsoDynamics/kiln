// What a person sees of an Antigravity CLI session outside its settings: the actions it asked
// permission for and Kiln refused, on the stop (Kiln Antigravity CLI AC-RUN-03; mockup state
// `#phase-refused`), and the agent's name on its lines of output and its details (AC-RUN-05).
process.env.TZ = "America/New_York";

import { render } from "svelte/server";
import { describe, expect, it } from "vitest";
import type { Snapshot } from "../../../src/engine/snapshot.js";
import { handBackSnapshot, needsYouCrashedSnapshot, needsYouMessageSnapshot, RUNNING_NOW } from "../../../src/test-support/sample-snapshots.js";
import CodexSessionFacts from "../components/CodexSessionFacts.svelte";
import OutputRow from "../components/OutputRow.svelte";
import TerminalOutputRow from "../components/TerminalOutputRow.svelte";
import { detailRows } from "../lib/progress.js";
import { outputTail } from "../lib/session-view.js";
import NeedsYou from "./NeedsYou.svelte";
import PhaseHandoff from "./PhaseHandoff.svelte";

const strip = (markup: string) => markup.replace(/<!--[\s\S]*?-->/g, "");
const text = (markup: string) => markup.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/\s+/g, " ").trim();
const needsYou = (snapshot: Snapshot) => strip(render(NeedsYou, { props: { snapshot, now: RUNNING_NOW } }).body);
const NOW = new Date(RUNNING_NOW);
const HEADING = "Refused by Antigravity CLI in this session";
const REFUSED = [
  { tool: "run_command", action: "git push origin prd/customer-returns", at: "2026-10-17T13:05:00Z" },
  { tool: "run_command", action: "gh pr create --fill", at: "2026-10-17T13:19:00Z" },
];

function refused(snapshot: Snapshot, change: Partial<NonNullable<Snapshot["needsYou"]>> = {}): Snapshot {
  Object.assign(snapshot.needsYou!, { refusedActions: REFUSED }, change);
  return snapshot;
}

it("says why Kiln ended the session beside what the agent last said, on a phase's page and on any other step's", () => {
  const failure = "Antigravity CLI exited before answering.";
  const ended = (snapshot: Snapshot) => { Object.assign(snapshot.needsYou!, { agentId: "antigravity", agent: "Antigravity CLI", finalMessage: "Which table?", failure }); return snapshot; };
  const phase = text(strip(render(PhaseHandoff, { props: { snapshot: ended(handBackSnapshot()), now: RUNNING_NOW, page: { key: "2b", draft: "", choice: false, unsent: false } } }).body));
  for (const page of [phase, text(needsYou(ended(needsYouMessageSnapshot())))]) { expect(page).toContain("Which table?"); expect(page.split(failure)).toHaveLength(2); }
});

describe("the refused actions on a stop (AC-RUN-03, mockup state #phase-refused)", () => {
  it("lists each refused action, in order, in its own block between the checks and the session's facts", () => {
    const page = needsYou(refused(needsYouCrashedSnapshot()));
    const block = page.match(/<div class="refused[^"]*" data-refused-actions[^>]*>([\s\S]*?)<\/div>/)?.[1];
    expect(block).toBeDefined();
    expect(text(block!)).toBe(`${HEADING} git push origin prd/customer-returns gh pr create --fill`);
    expect(block).toMatch(/<code[^>]*>git push origin prd\/customer-returns<\/code>/);
    // The block names the action, never the tool Antigravity CLI used for it.
    expect(block).not.toContain("run_command");
    const words = text(page);
    expect(words).toContain("last skill seen");
    expect(words.indexOf("Pushed")).toBeLessThan(words.indexOf(HEADING));
    expect(words.indexOf(HEADING)).toBeLessThan(words.indexOf("last skill seen"));
  });

  it("shows them on a stop whose session ended with a message, and on one that couldn't start again", () => {
    expect(text(needsYou(refused(needsYouMessageSnapshot())))).toContain(`${HEADING} git push origin prd/customer-returns`);
    const restart = refused(needsYouMessageSnapshot(), { case: "could_not_start", startAgain: { available: true }, resumeOffered: false });
    expect(text(needsYou(restart))).toContain(`${HEADING} git push origin prd/customer-returns`);
  });

  it("shows them on a phase's hand-back page, where a phase's done-check, not-resumable and billing stops go", () => {
    const handBack = (snapshot: Snapshot) => strip(render(PhaseHandoff, { props: { snapshot, now: RUNNING_NOW, page: { key: "2b", draft: "", choice: false, unsent: false } } }).body);
    const page = handBack(refused(handBackSnapshot()));
    expect(page).toMatch(/<div class="refused[^"]*" data-refused-actions/);
    const words = text(page);
    expect(words).toContain(`${HEADING} git push origin prd/customer-returns gh pr create --fill`);
    expect(words.indexOf("Last message from")).toBeLessThan(words.indexOf(HEADING));
    expect(handBack(handBackSnapshot())).not.toContain("Refused by");
  });

  it("shows no block when nothing was refused", () => {
    expect(needsYou(needsYouCrashedSnapshot())).not.toContain("Refused by");
    const none = needsYouCrashedSnapshot();
    Object.assign(none.needsYou!, { refusedActions: [] });
    expect(needsYou(none)).not.toContain("Refused by");
  });

  it("never shows the block on a preflight's stop", () => {
    const snapshot = refused(needsYouMessageSnapshot(), {
      kind: "preflight", resumeOffered: false,
      checks: [{ name: "Preflight", passed: false, facts: ["one"], reason: true }],
      preflight: { headline: "Preflight: 1 item needs you", items: ["Sign in again."], nextActivity: { kind: "phase", key: "1", title: "Phase 1 · Return intake" }, line: "Nothing has been built." },
    });
    const page = needsYou(snapshot);
    expect(text(page)).toContain("Preflight: 1 item needs you");
    expect(page).not.toContain("Refused by");
  });
});

describe("the agent's name on what a session wrote (AC-RUN-05)", () => {
  const line = { at: "2026-10-17T13:05:00Z", source: "antigravity" as const, text: "Pushed the branch." };

  it("labels its lines Antigravity CLI on the page and in the terminal-style output", () => {
    const row = strip(render(OutputRow, { props: { line, now: NOW } }).body);
    expect(row).toMatch(/<span class="source red[^"]*"[^>]*>Antigravity CLI<\/span>/);
    expect(text(row)).toContain("Antigravity CLI Pushed the branch.");
    // The terminal-style row names the writer for a screen reader, and beside a line still being written.
    expect(strip(render(TerminalOutputRow, { props: { line, now: NOW } }).body)).toContain('aria-label="Antigravity CLI entry"');
    expect(text(strip(render(TerminalOutputRow, { props: { line, now: NOW, live: true } }).body))).toContain("(Antigravity CLI writing)");
  });

  it("keeps its last message ahead of a stop's tail of tool output, as any agent's", () => {
    const tools = Array.from({ length: 14 }, (_, index) => ({ line: index + 2, at: "2026-10-17T13:06:00Z", source: "tool" as const, text: `Bash(step ${index})` }));
    const tail = outputTail([{ line: 1, ...line }, ...tools]);
    expect(tail.lines[0]).toMatchObject({ source: "antigravity", text: "Pushed the branch." });
    expect(tail.hidden).toBe(true);
  });

  it("names the conversation Antigravity CLI's in a session's details", () => {
    const rows = detailRows({ from: "2026-10-17T13:00:00Z", agentId: "antigravity", agent: "Antigravity CLI", sessionId: "kiln-1", providerSessionId: "7f3a-conversation", model: "Gemini 4 Neon", effort: "high" } as never, NOW);
    expect(rows.find(row => row.value === "7f3a-conversation")?.term).toBe("Antigravity CLI conversation");
    expect(rows.find(row => row.term === "Agent")?.value).toBe("Antigravity CLI");
  });

  it("shows why a conversation couldn't be opened on the session's details, not on the stopped page", () => {
    const facts = { agentId: "antigravity" as const, agent: "Antigravity CLI", resumeError: "agy: conversation 7f3a not found" };
    expect(text(strip(render(CodexSessionFacts, { props: { facts, details: true } }).body))).toBe("agy: conversation 7f3a not found");
    expect(text(strip(render(CodexSessionFacts, { props: { facts } }).body))).toBe("");
    expect(text(strip(render(CodexSessionFacts, { props: { facts: { agentId: "antigravity" as const, agent: "Antigravity CLI" }, details: true } }).body))).toBe("");
  });
});
