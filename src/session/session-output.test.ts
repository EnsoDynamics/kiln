import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { isPartialDelta, toolResultText, SessionOutputReader, stepStates, stopExcerpt, type OutputLine, type StreamEvent } from "./session-output.js";

function replay(fixture: string): { reader: SessionOutputReader; lines: OutputLine[] } {
  const reader = new SessionOutputReader();
  const lines: OutputLine[] = [];
  const text = readFileSync(new URL(`../../test/fixtures/${fixture}`, import.meta.url), "utf8");
  for (const row of text.split("\n").filter((line) => line.trim() !== "")) {
    const { at, event } = JSON.parse(row) as { at: string; event: StreamEvent };
    if (isPartialDelta(event)) continue;
    lines.push(...reader.readEvent(event, at));
  }
  return { reader, lines };
}

const at = "2026-10-17T18:00:00.000Z";
const assistant = (content: unknown[], parent: string | null = null): StreamEvent => ({ type: "assistant", parent_tool_use_id: parent, message: { model: "claude-opus-5-5", content } });
const user = (content: unknown[], parent: string | null = null): StreamEvent => ({ type: "user", parent_tool_use_id: parent, message: { content } });

describe("Claude Code's own notices (Kiln Follow Your Run UI AC-NOW-01)", () => {
  it("never takes the notice of a used-up limit for the agent's last message, and still lists it", () => {
    const reader = new SessionOutputReader();
    reader.readEvent(assistant([{ type: "text", text: "The refund tests pass." }]), at);
    const lines = reader.readEvent({ type: "assistant", parent_tool_use_id: null, error: "rate_limit", message: { model: "<synthetic>", content: [{ type: "text", text: "You've hit your limit" }] } }, at);
    expect(lines).toMatchObject([{ source: "stderr", text: "You've hit your limit" }]);
    expect(reader.activity.facts.lastMessage?.text).toBe("The refund tests pass.");
  });
  it("nor its text for an API error, whatever kind it gives it", () => {
    const reader = new SessionOutputReader();
    reader.readEvent(assistant([{ type: "text", text: "The refund tests pass." }]), at);
    for (const error of ["server_error", undefined]) expect(reader.readEvent({ type: "assistant", parent_tool_use_id: null, ...(error ? { error } : {}), message: { model: "<synthetic>", content: [{ type: "text", text: "API Error: 529 Overloaded." }] } }, at)).toMatchObject([{ source: "stderr", text: "API Error: 529 Overloaded." }]);
    expect(reader.activity.facts.lastMessage?.text).toBe("The refund tests pass.");
  });
});

describe("SessionOutputReader on proof gate 2's real phase session", () => {
  const { reader, lines } = replay("proof-gate-2/one-real-phase-session.jsonl");

  it("sees all six progress steps, in the order the session ran them", () => {
    expect(reader.steps.map((step) => step.name)).toEqual(["Build", "Deliverable review", "Test hardening", "Commit", "Refactor pass", "Push"]);
    expect(stepStates(reader.steps).map((step) => step.state)).toEqual(["finished", "finished", "finished", "finished", "finished", "current"]);
    expect(reader.lastSkill?.name).toBe("refactor-pass");
  });

  it("labels the deliverable-review subagent as the reviewer and the test-hardening one as a subagent", () => {
    const reviewer = lines.filter((line) => line.source === "reviewer");
    expect(reviewer.length).toBeGreaterThan(0);
    expect(reviewer.some((line) => line.text.startsWith("I found nothing High."))).toBe(true);
    expect(reviewer.some((line) => line.text.startsWith("Read "))).toBe(true);
    expect(lines.filter((line) => line.source === "subagent").some((line) => line.text.startsWith("**The tests for AC-GREET-01"))).toBe(true);
    expect(reader.reviewerWorking).toBe(false);
  });

  it("gives skills their own line and their results none, and numbers lines in order", () => {
    expect(lines.filter((line) => line.source === "skill").map((line) => line.text)).toContain("Skill enso-method:implement-from-requirements");
    expect(lines.some((line) => line.text.startsWith("Launching skill"))).toBe(false);
    expect(lines.some((line) => line.text.startsWith("Base directory for this skill"))).toBe(false);
    expect(lines.map((line) => line.line)).toEqual(lines.map((_, index) => index + 1));
    expect(lines.find((line) => line.source === "claude")?.text).toBe("Building Phase 1 — Greet by name, of Greeting CLI.");
  });
});

describe("SessionOutputReader", () => {
  it("gives one line per content block, so no tool call in a multi-block event is dropped", () => {
    const reader = new SessionOutputReader();
    const lines = reader.readEvent(
      assistant([
        { type: "thinking", thinking: "…" },
        { type: "text", text: "Two calls:" },
        { type: "tool_use", id: "a", name: "Bash", input: { command: "git status\nls" } },
        { type: "tool_use", id: "b", name: "Read", input: { file_path: "src/returns/models.py" } },
      ]),
      at,
    );
    expect(lines.map((line) => [line.source, line.text])).toEqual([
      ["claude", "Two calls:"],
      ["tool", "Bash git status\nls"],
      ["tool", "Read src/returns/models.py"],
    ]);
    const results = reader.readEvent(
      user([
        { type: "tool_result", tool_use_id: "a", content: "Exit code 1\nOn branch x\n\nfatal: bad\n\n" , is_error: true },
        { type: "tool_result", tool_use_id: "b", content: [{ type: "text", text: "1\tclass Return:\n2\t  pass" }] },
      ]),
      at,
    );
    expect(results.map((line) => [line.source, line.text])).toEqual([
      ["stderr", "On branch x\n\nfatal: bad"],
      ["out", "1\tclass Return:\n2\t  pass"],
    ]);
  });

  it("starts Test & commit at the first commit after test-hardening, not at a commit of work in progress (Kiln Phase Progress Steps AC-PROG-01)", () => {
    const reader = new SessionOutputReader();
    const call = (id: string, name: string, input: Record<string, unknown>, second: number) => reader.readEvent(assistant([{ type: "tool_use", id, name, input }]), `2026-10-17T18:00:${String(second).padStart(2, "0")}.000Z`);
    call("b", "Skill", { skill: "enso-method:implement-from-requirements" }, 1);
    call("c1", "Bash", { command: "git commit -m wip" }, 2);
    call("d", "Skill", { skill: "enso-method:deliverable-review" }, 3);
    call("c2", "Bash", { command: "git commit -m review-fixes" }, 4);
    call("t", "Skill", { skill: "enso-method:test-hardening" }, 5);
    expect(reader.steps.map((step) => step.name)).toEqual(["Build", "Deliverable review", "Test hardening"]);
    expect(stepStates(reader.steps).find((step) => step.state === "current")?.name).toBe("Test hardening");
    call("c3", "Bash", { command: "git commit -m tests && git push -u origin f" }, 6);
    expect(reader.steps.map((step) => [step.name, step.startedAt])).toEqual([
      ["Build", "2026-10-17T18:00:01.000Z"], ["Deliverable review", "2026-10-17T18:00:03.000Z"], ["Test hardening", "2026-10-17T18:00:05.000Z"],
      ["Commit", "2026-10-17T18:00:06.000Z"], ["Push", "2026-10-17T18:00:06.000Z"],
    ]);
    expect(stepStates(reader.steps).map((step) => step.name)).toEqual(["Build", "Deliverable review", "Test hardening", "Test & commit", "Refactor pass", "Push"]);
  });

  it("at a push with no test-hardening call, starts Test & commit from the first commit after the last of Build and Deliverable review, and Push after it", () => {
    const reader = new SessionOutputReader();
    const call = (id: string, name: string, input: Record<string, unknown>, second: number) => reader.readEvent(assistant([{ type: "tool_use", id, name, input }]), `2026-10-17T18:00:${String(second).padStart(2, "0")}.000Z`);
    call("p0", "Bash", { command: "git push" }, 1);
    expect(reader.steps).toEqual([]);
    call("b", "Skill", { skill: "implement-from-requirements" }, 2);
    call("c1", "Bash", { command: "git commit -m wip" }, 3);
    call("d", "Skill", { skill: "deliverable-review" }, 4);
    call("c2", "Bash", { command: "git commit -m done" }, 5);
    expect(reader.steps.map((step) => step.name)).toEqual(["Build", "Deliverable review"]);
    call("r", "Skill", { skill: "refactor-pass" }, 6);
    call("p", "Bash", { command: "git push -u origin f" }, 7);
    expect(reader.steps.filter((step) => step.name === "Commit" || step.name === "Push").map((step) => [step.name, step.startedAt])).toEqual([["Commit", "2026-10-17T18:00:05.000Z"], ["Push", "2026-10-17T18:00:07.000Z"]]);
    // Refactor pass starts before Push but sits lower, so Push is current.
    expect(stepStates(reader.steps).find((step) => step.state === "current")?.name).toBe("Push");
  });

  it("keeps plan order for steps read in the same millisecond, when Test & commit starts back at a commit", () => {
    const reader = new SessionOutputReader();
    const call = (id: string, name: string, input: Record<string, unknown>) => reader.readEvent(assistant([{ type: "tool_use", id, name, input }]), at);
    call("b", "Skill", { skill: "implement-from-requirements" });
    call("d", "Skill", { skill: "deliverable-review" });
    call("c", "Bash", { command: "git commit -m done" });
    call("r", "Skill", { skill: "refactor-pass" });
    call("p", "Bash", { command: "git push" });
    expect(reader.steps.map((step) => step.name)).toEqual(["Build", "Deliverable review", "Commit", "Refactor pass", "Push"]);
  });

  it("names a phase's last step Merge back on a branch of its own, from the first rebase, merge, pull or push after its commit (Kiln Parallel Phases AC-MERGE-01)", () => {
    const started = (mergesBack: boolean, landing: string) => {
      const reader = new SessionOutputReader(0, { mergesBack });
      const call = (id: string, name: string, input: Record<string, unknown>, second: number) => reader.readEvent(assistant([{ type: "tool_use", id, name, input }]), `2026-10-17T18:00:0${second}.000Z`);
      call("b", "Skill", { skill: "implement-from-requirements" }, 1);
      call("early", "Bash", { command: "git rebase origin/feature/x" }, 2);
      call("h", "Skill", { skill: "test-hardening" }, 3);
      call("c", "Bash", { command: "git commit -m done" }, 4);
      call("f", "Bash", { command: "git fetch origin" }, 5);
      call("l", "Bash", { command: landing }, 6);
      return stepStates(reader.steps, undefined, mergesBack).at(-1);
    };
    for (const landing of ["git rebase origin/feature/x", "git merge --ff-only origin/feature/x", "git pull --rebase", "git push origin HEAD:feature/x"]) {
      expect(started(true, landing)).toEqual({ name: "Merge back", state: "current", startedAt: "2026-10-17T18:00:06.000Z" });
    }
    expect(started(false, "git rebase origin/feature/x")).toEqual({ name: "Push", state: "unreached" });
  });

  it("at a push after test-hardening with no commit since, starts Test & commit back at the latest commit, then Push", () => {
    const reader = new SessionOutputReader();
    const call = (id: string, name: string, input: Record<string, unknown>, second: number) => reader.readEvent(assistant([{ type: "tool_use", id, name, input }]), `2026-10-17T18:00:${String(second).padStart(2, "0")}.000Z`);
    call("b", "Skill", { skill: "implement-from-requirements" }, 1);
    call("c1", "Bash", { command: "git commit -m one" }, 2);
    call("c2", "Bash", { command: "git commit -m two" }, 3);
    call("t", "Skill", { skill: "test-hardening" }, 4);
    call("p", "Bash", { command: "git push" }, 5);
    expect(reader.steps.map((step) => [step.name, step.startedAt])).toEqual([
      ["Build", "2026-10-17T18:00:01.000Z"], ["Commit", "2026-10-17T18:00:03.000Z"], ["Test hardening", "2026-10-17T18:00:04.000Z"], ["Push", "2026-10-17T18:00:05.000Z"],
    ]);
  });

  it("in a resumed run, starts Test & commit back at a commit the earlier run made, restored from its saved lines", () => {
    const earlier = new SessionOutputReader();
    const saved = [
      ...earlier.readEvent(assistant([{ type: "tool_use", id: "b", name: "Skill", input: { skill: "implement-from-requirements" } }]), "2026-10-17T18:00:01.000Z"),
      ...earlier.readEvent(assistant([{ type: "tool_use", id: "c", name: "Bash", input: { command: "git commit -m done" } }]), "2026-10-17T18:00:02.000Z"),
    ];
    const resumed = new SessionOutputReader(saved.length);
    resumed.steps = [...earlier.steps];
    resumed.restoreCommits(saved);
    resumed.readEvent({ type: "system", subtype: "init" }, "2026-10-17T19:00:00.000Z");
    resumed.readEvent(assistant([{ type: "tool_use", id: "p", name: "Bash", input: { command: "git push" } }]), "2026-10-17T19:00:01.000Z");
    expect(resumed.steps.map((step) => [step.name, step.startedAt])).toEqual([["Build", "2026-10-17T18:00:01.000Z"], ["Commit", "2026-10-17T18:00:02.000Z"], ["Push", "2026-10-17T19:00:01.000Z"]]);
  });

  it("keeps the first-commit rule for a session that isn't an implementation phase, such as an audit's", () => {
    const reader = new SessionOutputReader(0, { phaseSteps: false });
    reader.readEvent(assistant([{ type: "tool_use", id: "c", name: "Bash", input: { command: "git commit --allow-empty -m audit" } }]), "2026-10-17T18:00:01.000Z");
    expect(reader.steps.map((step) => step.name)).toEqual(["Commit"]);
  });

  it("gives the top-level tool call waiting longest for its result, leaving out skills and calls a stopped run left open (Kiln Follow Your Run UI AC-NOW-01)", () => {
    const reader = new SessionOutputReader();
    reader.readEvent(assistant([{ type: "tool_use", id: "s", name: "Skill", input: { skill: "enso-method:test-hardening" } }]), "2026-10-17T18:00:00.000Z");
    expect(reader.activity.facts.running).toBeUndefined();
    reader.readEvent(assistant([{ type: "tool_use", id: "gate", name: "Bash", input: { command: "npm run build && npx vitest run" } }, { type: "tool_use", id: "r", name: "Read", input: { file_path: "a.ts" } }]), "2026-10-17T18:00:01.000Z");
    reader.readEvent(assistant([{ type: "tool_use", id: "sub", name: "Bash", input: { command: "ls" } }], "agent"), "2026-10-17T18:00:02.000Z");
    expect(reader.activity.facts.running).toEqual({ verb: "Run", target: "npm run build && npx vitest run", since: "2026-10-17T18:00:01.000Z" });
    reader.readEvent(user([{ type: "tool_result", tool_use_id: "gate", content: "ok" }]), "2026-10-17T18:40:00.000Z");
    expect(reader.activity.facts.running).toEqual({ verb: "Read", target: "a.ts", since: "2026-10-17T18:00:01.000Z" });
    reader.readEvent({ type: "system", subtype: "init" }, "2026-10-17T19:00:00.000Z");
    expect(reader.activity.facts.running).toBeUndefined();
    // A turn's result ends whatever it left open, as when a session waits for a live reply.
    reader.readEvent(assistant([{ type: "tool_use", id: "w", name: "Bash", input: { command: "npm test" } }]), "2026-10-17T19:00:01.000Z");
    reader.readEvent({ type: "result", subtype: "success" }, "2026-10-17T19:00:02.000Z");
    expect(reader.activity.facts.running).toBeUndefined();
  });

  it("starts no step for a subagent's own skill calls or git commands, only the session's", () => {
    const reader = new SessionOutputReader();
    reader.readEvent(assistant([{ type: "tool_use", id: "s", name: "Skill", input: { skill: "enso-method:implement-from-requirements" } }]), "2026-10-17T18:00:01.000Z");
    reader.readEvent(assistant([{ type: "tool_use", id: "agent", name: "Agent", input: { description: "Harden the tests" } }]), "2026-10-17T18:00:02.000Z");
    reader.readEvent(assistant([{ type: "tool_use", id: "t", name: "Skill", input: { skill: "enso-method:test-hardening" } }], "agent"), "2026-10-17T18:00:03.000Z");
    reader.readEvent(assistant([{ type: "tool_use", id: "g", name: "Bash", input: { command: "git commit -m wip" } }], "agent"), "2026-10-17T18:00:04.000Z");
    expect(reader.steps.map((step) => step.name)).toEqual(["Build"]);
  });

  it("says the reviewer is working while a Deliverable review Agent call has no result", () => {
    const reader = new SessionOutputReader();
    reader.readEvent(assistant([{ type: "tool_use", id: "s", name: "Skill", input: { skill: "enso-method:deliverable-review" } }]), at);
    reader.readEvent(assistant([{ type: "tool_use", id: "agent", name: "Agent", input: { description: "Deliverable review" } }]), at);
    expect(reader.reviewerWorking).toBe(true);
    const sub = reader.readEvent(assistant([{ type: "tool_use", id: "h", name: "SubagentHandback", input: { message: "All good." } }], "agent"), at);
    expect(sub.map((line) => [line.source, line.text])).toEqual([["reviewer", "All good."]]);
    expect(reader.readEvent(user([{ type: "tool_result", tool_use_id: "h", content: "ok" }], "agent"), at)).toEqual([]);
    reader.readEvent(user([{ type: "tool_result", tool_use_id: "agent", content: "delivered" }]), at);
    expect(reader.reviewerWorking).toBe(false);
  });

  it("reads permission denials, stderr and the exit", () => {
    const reader = new SessionOutputReader();
    expect(reader.readEvent({ type: "permission_denied", tool_name: "Bash" }, at)[0]?.text).toBe("denied Bash");
    expect(reader.stderrLines("warning one\n\nwarning two\n", at).map((line) => line.text)).toEqual(["warning one", "warning two"]);
    expect(reader.exitLine(1, null, at).text).toBe("Process exited with code 1");
    expect(reader.exitLine(null, "SIGKILL", at)).toMatchObject({ source: "exit", text: "Process ended by SIGKILL", line: 5 });
  });

  it("labels a subagent outside Deliverable review as a subagent, from proof gate 1's recording", () => {
    const { lines } = replay("proof-gate-1/subagent-tool-calls-forwarded.jsonl");
    expect(lines.some((line) => line.source === "subagent")).toBe(true);
    expect(lines.some((line) => line.source === "reviewer")).toBe(false);
  });
});

describe("toolResultText", () => {
  it.each([
    ["one\ntwo\n", "one\ntwo"],
    ["Exit code 2\n", ""],
    ["Exit code 0\r\n\r\n  first\r\n\r\n  second\r\n\r\n", "  first\n\n  second"],
    [[{ type: "text", text: "a" }, { type: "image" }, { type: "text", text: "b\n" }], "a\nb"],
    [undefined, ""],
  ])("reads %j", (content, expected) => {
    expect(toolResultText(content)).toBe(expected);
  });
});

describe("live text from partial-message deltas (AC-WATCH-05)", () => {
  const delta = (delta: Record<string, unknown>, parent: string | null = null): StreamEvent => ({ type: "stream_event", parent_tool_use_id: parent, event: { type: "content_block_delta", index: 0, delta } });

  it("labels a text delta as its finished line will be: Claude's, the reviewer's, or a subagent's", () => {
    const reader = new SessionOutputReader();
    expect(reader.partialText(delta({ type: "text_delta", text: "Building " }))).toEqual({ source: "claude", text: "Building " });
    // An Agent call made during Deliverable review is the reviewer's; one made before it is a plain subagent.
    reader.readEvent(assistant([{ type: "tool_use", id: "early", name: "Agent", input: { description: "explore" } }]), at);
    reader.readEvent(assistant([{ type: "tool_use", id: "s1", name: "Skill", input: { skill: "deliverable-review" } }]), at);
    reader.readEvent(assistant([{ type: "tool_use", id: "rev", name: "Agent", input: { description: "fresh-eyes reviewer" } }]), at);
    expect(reader.partialText(delta({ type: "text_delta", text: "Reading" }, "rev"))).toEqual({ source: "reviewer", text: "Reading" });
    expect(reader.partialText(delta({ type: "text_delta", text: "Looking" }, "early"))).toEqual({ source: "subagent", text: "Looking" });
  });

  it("gives no live text for tool input, thinking, signatures, empty text or other stream events", () => {
    const reader = new SessionOutputReader();
    expect(reader.partialText(delta({ type: "input_json_delta", partial_json: "{\"command\":" }))).toBeUndefined();
    expect(reader.partialText(delta({ type: "thinking_delta", thinking: "hmm" }))).toBeUndefined();
    expect(reader.partialText(delta({ type: "signature_delta", signature: "abc" }))).toBeUndefined();
    expect(reader.partialText(delta({ type: "text_delta", text: "" }))).toBeUndefined();
    expect(reader.partialText({ type: "stream_event", event: { type: "message_stop" } })).toBeUndefined();
  });
});

describe("SessionOutputReader in a phase asked to skip steps (Kiln Optional Implementation Steps AC-SHOW-05)", () => {
  const second = (s: number) => `2026-12-07T15:00:${String(s).padStart(2, "0")}.000Z`;
  const make = () => {
    const reader = new SessionOutputReader(0, { askedToSkip: ["deliverable_review", "test_hardening"] });
    const call = (id: string, name: string, input: Record<string, unknown>, s: number) => reader.readEvent(assistant([{ type: "tool_use", id, name, input }]), second(s));
    return { reader, call };
  };

  it("starts nothing when a skipped review's skill is opened, and keeps the last skill seen", () => {
    const { reader, call } = make();
    call("b", "Skill", { skill: "enso-method:implement-from-requirements" }, 1);
    call("d", "Skill", { skill: "enso-method:deliverable-review" }, 2);
    expect(reader.steps.map(step => step.name)).toEqual(["Build"]);
    expect(reader.lastSkill?.name).toBe("implement-from-requirements");
  });

  it("starts a skipped review when a subagent is sent to its skill file, and tags that subagent as the reviewer", () => {
    const { reader, call } = make();
    call("b", "Skill", { skill: "implement-from-requirements" }, 1);
    call("d", "Skill", { skill: "deliverable-review" }, 2);
    call("rev", "Agent", { description: "Review", prompt: "Follow /home/p/.claude/skills/deliverable-review/SKILL.md and review the phase." }, 3);
    expect(reader.steps.map(step => [step.name, step.startedAt])).toEqual([["Build", second(1)], ["Deliverable review", second(3)]]);
    expect(reader.lastSkill?.name).toBe("deliverable-review");
    expect(reader.reviewerWorking).toBe(true);
  });

  it("does not start a skipped review for a subagent that names no skill file", () => {
    const { reader, call } = make();
    call("b", "Skill", { skill: "implement-from-requirements" }, 1);
    call("x", "Agent", { description: "Deliverable review", prompt: "Look over the change." }, 2);
    expect(reader.steps.map(step => step.name)).toEqual(["Build"]);
  });

  it("still starts Test & commit at the commit after the test-hardening skill call, with test hardening skipped (AC-PROG-01)", () => {
    const { reader, call } = make();
    call("b", "Skill", { skill: "implement-from-requirements" }, 1);
    call("c1", "Bash", { command: "git commit -m wip" }, 2);
    call("t", "Skill", { skill: "test-hardening" }, 3);
    expect(reader.steps.map(step => step.name)).toEqual(["Build"]);
    call("c2", "Bash", { command: "git commit -m feat" }, 4);
    expect(reader.steps.map(step => [step.name, step.startedAt])).toEqual([["Build", second(1)], ["Commit", second(4)]]);
  });

  it("starts a skipped test hardening when a subagent is sent to its skill file", () => {
    const { reader, call } = make();
    call("t", "Skill", { skill: "enso-method:test-hardening" }, 1);
    expect(reader.steps).toEqual([]);
    call("a", "Task", { description: "Assess tests", prompt: "Read /x/skills/test-hardening/SKILL.md and follow its Assessment Checklist." }, 2);
    expect(reader.steps.map(step => [step.name, step.startedAt])).toEqual([["Test hardening", second(2)]]);
  });

  it("restores a test-hardening skill call from saved lines, so a later commit still starts Test & commit", () => {
    const reader = new SessionOutputReader(0, { askedToSkip: ["test_hardening"] });
    reader.restoreCommits([{ line: 1, at: second(1), source: "skill", text: "Skill enso-method:test-hardening" }]);
    reader.readEvent(assistant([{ type: "tool_use", id: "c", name: "Bash", input: { command: "git commit -m feat" } }]), second(2));
    expect(reader.steps.map(step => [step.name, step.startedAt])).toEqual([["Commit", second(2)]]);
  });

  it("starts the refactor pass at its skill call, since opening it is running it", () => {
    const reader = new SessionOutputReader(0, { askedToSkip: ["refactor_pass"] });
    reader.readEvent(assistant([{ type: "tool_use", id: "r", name: "Skill", input: { skill: "enso-method:refactor-pass" } }]), second(1));
    expect(reader.steps.map(step => step.name)).toEqual(["Refactor pass"]);
  });
});

describe("stopExcerpt", () => {
  const line = (n: number, source: OutputLine["source"] = "out", text = `entry ${n}`): OutputLine => ({ line: n, at: "2026-12-08T18:28:57Z", source, text });
  it("puts the session's last message ahead of the last ten records when none of them is one", () => {
    for (const agent of ["claude", "codex", "cursor"] as const) {
      const lines = [line(1, agent, "First."), line(2, agent, "Now capturing the screens."), line(3, agent, " "), ...Array.from({ length: 10 }, (_, n) => line(n + 4, n % 2 ? "out" : "tool"))];
      expect(stopExcerpt(lines)).toEqual([lines[1], ...lines.slice(-10)]);
    }
  });
  it("leaves the last ten alone when one is a message, or the session never wrote one", () => {
    const withMessage = [line(1, "claude", "Earlier."), ...Array.from({ length: 9 }, (_, n) => line(n + 2)), line(11, "codex", "Done.")];
    expect(stopExcerpt(withMessage)).toEqual(withMessage.slice(-10));
    const none = Array.from({ length: 12 }, (_, n) => line(n + 1));
    expect(stopExcerpt(none)).toEqual(none.slice(-10));
    expect(stopExcerpt([])).toEqual([]);
  });
});
