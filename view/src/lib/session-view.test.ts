import { describe, expect, it } from "vitest";
import type { OutputLine } from "../../../src/session/session-output.js";
import { mergeOutput, outputCall, outputTail, sessionEntries } from "./session-view.js";

const entry = (line: number): OutputLine => ({ line, at: "2026-10-23T17:00:00Z", source: "out", text: `entry ${line}` });

describe("live session output", () => {
  it("retains only the newest 100 unique numbered entries, even when an older HTTP response arrives after SSE", () => {
    const streamed = Array.from({ length: 120 }, (_, i) => entry(900 + i));
    const olderPage = Array.from({ length: 100 }, (_, i) => entry(850 + i));
    const result = mergeOutput(streamed, olderPage, true);
    expect(result.map(row => row.line)).toEqual(Array.from({ length: 100 }, (_, i) => 920 + i));
    expect(mergeOutput(result, [entry(1019), entry(1020)], true).map(row => row.line)).toEqual(Array.from({ length: 100 }, (_, i) => 921 + i));
  });

  it("keeps every entry in a stopped session's full-output view", () => {
    const newest = Array.from({ length: 200 }, (_, i) => entry(51 + i));
    const earlier = Array.from({ length: 70 }, (_, i) => entry(1 + i));
    expect(mergeOutput(newest, earlier, false).map(row => row.line)).toEqual(Array.from({ length: 250 }, (_, i) => i + 1));
  });

  it("formats known tool calls without mistaking commentary or agent prose for calls", () => {
    expect(outputCall({ source: "tool", text: "Bash python3 - <<'PY'\nprint(1)\nPY" })).toEqual({ name: "Bash", input: "python3 - <<'PY'\nprint(1)\nPY" });
    expect(outputCall({ source: "reviewer", text: "Read src/a.ts" })).toEqual({ name: "Read", input: "src/a.ts" });
    expect(outputCall({ source: "reviewer", text: "The tests passed." })).toBeUndefined();
    expect(outputCall({ source: "codex", text: "Bash is the shell used here." })).toBeUndefined();
    expect(outputCall({ source: "tool", text: "denied Bash" })).toBeUndefined();
  });

  it("bounds the stopped excerpt by physical lines and characters, retaining the newest errors and source identities", () => {
    const lines: OutputLine[] = [
      { ...entry(1), source: "subagent", threadId: "child", text: "old source\r\n".repeat(5000) + "x".repeat(40_000) },
      { ...entry(2), source: "stderr", text: "Could not establish Codex process ownership (exit 17)." },
      { ...entry(3), source: "stderr", text: "Cleanup failed: ownership query failed." },
    ];
    const original = structuredClone(lines);
    const preview = outputTail(lines);
    expect(preview.hidden).toBe(true);
    expect(preview.lines.flatMap(line => line.text.split("\n")).length).toBeLessThanOrEqual(10);
    expect(preview.lines.reduce((count, line) => count + line.text.length, 0)).toBeLessThanOrEqual(2400);
    expect(preview.lines[0]).toMatchObject({ line: 1, threadId: "child", source: "subagent" });
    expect(preview.lines[0]!.text.length).toBeLessThanOrEqual(240);
    expect(preview.lines.slice(-2)).toEqual(lines.slice(-2));
    expect(lines).toEqual(original);
  });

  it("takes the newest physical lines across records and leaves short excerpts intact", () => {
    const lines = [entry(1), { ...entry(2), source: "stderr" as const, text: Array.from({ length: 20 }, (_, n) => `row ${n}`).join("\n") }];
    expect(outputTail(lines)).toEqual({ lines: [{ ...lines[1]!, text: Array.from({ length: 10 }, (_, n) => `row ${n + 10}`).join("\n") }], hidden: true });
    expect(outputTail([entry(1)])).toEqual({ lines: [entry(1)], hidden: false });
    expect(outputTail([])).toEqual({ lines: [], hidden: false });
  });

  // A session a hook stopped while reading screenshots: the tail is tool calls and one long HTML output.
  it("keeps the session's last message, a tool call's first row, and the last four rows of the newest output and two of earlier ones", () => {
    const at = "2026-12-08T18:28:57Z";
    const html = Array.from({ length: 60 }, (_, n) => `<span style="font-size: 12px">row ${n}</span>`).join("\n");
    const lines: OutputLine[] = [
      { line: 37, at, source: "claude", text: "Sources read. Now capturing the mockup's screens in a headless browser for the review." },
      { line: 41, at, source: "out", text: "needs-you 1045\nworking-now 1011\nidle 1077" },
      { line: 42, at, source: "tool", text: "Read /tmp/shots/needs-you.png" },
      { line: 43, at, source: "out", text: "" },
      { line: 44, at, source: "tool", text: "Bash cd /tmp && cat > probe.js <<'EOF'\nconst page = 1;\nEOF" },
      { line: 45, at, source: "out", text: html },
      { line: 46, at, source: "stderr", text: "Kiln's checkpoint hook failed on PostToolBatch, so Claude Code stopped the session: Kiln checkpoint unavailable: Hook input too large." },
      { line: 47, at, source: "exit", text: "Process exited with code 0" },
    ];
    const preview = outputTail(lines);
    expect(preview.lines.map(line => [line.line, line.text])).toEqual([
      [37, lines[0]!.text],
      [41, "working-now 1011\nidle 1077"],
      [42, "Read /tmp/shots/needs-you.png"],
      [44, "Bash cd /tmp && cat > probe.js <<'EOF' …"],
      [45, Array.from({ length: 4 }, (_, n) => `<span style="font-size: 12px">row ${n + 56}</span>`).join("\n")],
      [46, lines[6]!.text],
      [47, "Process exited with code 0"],
    ]);
    expect(preview.hidden).toBe(true);
    // Cursor's message leads as Claude's does.
    expect(outputTail([{ ...lines[0]!, source: "cursor" }, ...lines.slice(1)]).lines[0]).toEqual({ ...lines[0]!, source: "cursor" });
    // With no gap and nothing cut, nothing is hidden.
    expect(outputTail([{ ...lines[0]!, line: 1 }, { ...lines[2]!, line: 2 }])).toEqual({ lines: [{ ...lines[0]!, line: 1 }, { ...lines[2]!, line: 2 }], hidden: false });
  });
});

describe("a session's lines as what its agent said and did (Kiln Follow Your Run UI AC-SESSION-01)", () => {
  const at = "2026-10-17T15:00:00Z";
  const line = (number: number, source: OutputLine["source"], text: string, more: Partial<OutputLine> = {}): OutputLine => ({ line: number, at, source, text, ...more });

  it("puts what each action printed under it by its id, though the two ran side by side", () => {
    const entries = sessionEntries([
      line(1, "claude", "Running both."),
      line(2, "tool", "Bash npm test", { verb: "Run", target: "npm test", actionId: "a" }),
      line(3, "tool", "Read src/a.ts", { verb: "Read", target: "src/a.ts", actionId: "b" }),
      line(4, "out", "12 passed", { actionId: "a" }),
      line(5, "stderr", "no such file", { actionId: "b" }),
    ]);
    expect(entries).toEqual([
      { kind: "say", line: 1, at, text: "Running both." },
      { kind: "action", line: 2, at, verb: "Run", target: "npm test", output: ["12 passed"], under: [] },
      { kind: "action", line: 3, at, verb: "Read", target: "src/a.ts", output: ["no such file"], failed: true, under: [] },
    ]);
  });

  it("folds what a subagent said and did under the action that started it", () => {
    const [agent, ...rest] = sessionEntries([
      line(1, "tool", "Agent re-read the phase", { verb: "Agent", target: "re-read the phase", actionId: "a" }),
      line(2, "reviewer", "Read src/a.ts", { verb: "Read", target: "src/a.ts", actionId: "a" }),
      line(3, "reviewer", "One gap.", { actionId: "a" }),
      line(4, "claude", "Fixing the gap."),
    ]);
    expect(agent).toMatchObject({ kind: "action", verb: "Agent", under: [{ kind: "action", verb: "Read", target: "src/a.ts" }, { kind: "say", text: "One gap.", from: "reviewer" }] });
    expect(rest).toEqual([{ kind: "say", line: 4, at, text: "Fixing the gap." }]);
  });

  it("reads a session saved before lines named their action, by the action before each", () => {
    expect(sessionEntries([line(1, "tool", "Bash npm test"), line(2, "out", "12 passed"), line(3, "exit", "exit 1")])).toEqual([
      { kind: "action", line: 1, at, verb: "Run", target: "npm test", output: ["12 passed"], under: [] },
      { kind: "note", line: 3, at, text: "exit 1", from: "exit" },
    ]);
    // Codex's own record of an ended action, saved beside the line that started it, isn't shown a second time.
    expect(sessionEntries([line(1, "tool", "Edit src/a.ts"), { ...line(2, "tool", 'fileChange: {"path":"src/a.ts"}'), itemId: "item-1-complete" }])).toHaveLength(1);
  });
});
