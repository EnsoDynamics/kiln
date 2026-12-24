// What `kiln status` says a terminal can do, and what GitHub last said (Kiln Follow Your Run UI AC-CLI-01),
// from the same snapshot the page draws. The command itself, through a real engine and the built CLI, is
// proved in saved-defaults-commands.integration.test.ts.
import { describe, expect, it } from "vitest";
import type { Snapshot } from "../engine/snapshot.js";
import type { TerminalAnswer } from "../engine/terminal-answer.js";
import { withRunView } from "../engine/run-view.js";
import { mergedSnapshot, mergeFacts, mergeSnapshot, mergingSnapshot, openReading, severalSnapshot } from "../test-support/merge-samples.js";
import { cardAnswer, githubText, pausedAnswer, pullRequestAnswer, stopAnswer, terminalFields, terminalText } from "./terminal-facts.js";

const COMMAND = "cd ~/work && claude --resume 7f3a";
const reopens: TerminalAnswer = { kind: "reopens", lead: "Or finish it in a terminal, then check again", command: COMMAND };
const AT = "2026-12-23T14:40:00.000Z";
const view = (more: object) => more as unknown as Snapshot;

describe("a command for a stop, a pause, a review or a pull request", () => {
  it("is given with what running it does, and as last known with Kiln closed", () => {
    expect(terminalFields(reopens)).toEqual({ terminal_command: { kind: "reopens", command: COMMAND, state: "current" } });
    expect(terminalFields({ kind: "starts_new", lead: "", command: "claude", line: "" })).toMatchObject({ terminal_command: { kind: "starts_new" } });
    expect(terminalFields({ kind: "signs_in", lead: "", command: "claude auth login" })).toMatchObject({ terminal_command: { kind: "signs_in" } });
    expect(terminalFields(reopens, AT)).toEqual({ terminal_command: { kind: "reopens", command: COMMAND, state: "stale", observed_at: AT, reason: "Controller disconnected; last-known command." } });
  });

  it("is null with the reason when there is none", () => {
    expect(terminalFields({ kind: "later", line: "Pause it first." })).toEqual({ terminal_command: null, terminal_command_reason: "Pause it first." });
    expect(terminalFields({ kind: "withheld", line: "Codex moved this." }, AT)).toEqual({ terminal_command: null, terminal_command_reason: "Codex moved this." });
    // What a running Kiln was about to do says nothing once it is closed.
    expect(terminalFields({ kind: "later", line: "Pause it first." }, AT)).toMatchObject({ terminal_command_reason: expect.stringContaining("when it closed") });
    expect(terminalFields({ kind: "none" })).toMatchObject({ terminal_command_reason: "There is nothing to run in a terminal for this." });
    expect(terminalFields(undefined, AT)).toMatchObject({ terminal_command_reason: expect.stringContaining("saved no command") });
  });

  it("is the one the page's card for that work has", () => {
    const other: TerminalAnswer = { ...reopens, command: "other" };
    const stopped = view({ work: [{ key: "2a", entryKey: "2", state: "needs_you", terminal: reopens }, { key: "3", entryKey: "3", state: "running", terminal: other }], runStops: [{ terminal: other }] });
    expect([cardAnswer(stopped, "2"), cardAnswer(stopped, "2a"), cardAnswer(stopped, "3"), cardAnswer(stopped, "9")]).toEqual([reopens, reopens, other, undefined]);
    expect(stopAnswer(stopped, "2")).toEqual(reopens);
    // A whole run's stop has no card of its own.
    expect(stopAnswer(view({ work: [], runStops: [{ terminal: other }] }), null)).toEqual(other);
    expect(pausedAnswer(view({ work: [{ key: "2", state: "paused", terminal: reopens }] }))).toEqual({ answer: reopens, key: "2" });
    // The one session Pause now holds is saved as a stop, and its card stands paused (AC-CLI-01).
    expect(stopAnswer(view({ work: [{ key: "2", entryKey: "2", state: "paused", terminal: reopens }] }), "2")).toEqual(reopens);
    // After a restart, work that waited for usage waits for Resume Kiln, with its command; a run still waiting says so itself.
    const waits = [{ key: "2", state: "waiting", terminal: reopens }];
    expect(pausedAnswer(view({ restartReview: true, work: waits }))).toEqual({ answer: reopens, key: "2" });
    expect(pausedAnswer(view({ work: waits }))).toBeUndefined();
    // Phases side by side each carry their own.
    expect(pausedAnswer(view({ inProgress: {}, work: [{ key: "2", state: "paused", terminal: reopens }] }))).toBeUndefined();
    expect(pausedAnswer(stopped)).toBeUndefined();
    // A run paused with nothing of its own to carry on says why there is no command.
    expect(terminalFields(pausedAnswer(view({ work: [{ key: "3", state: "next" }] }), true)!.answer)).toEqual({ terminal_command: null, terminal_command_reason: "The pause holds no work that a terminal could carry on." });
    expect(terminalFields(pausedAnswer(view({ inProgress: [], work: [] }), true)!.answer)).toEqual({ terminal_command: null, terminal_command_reason: "Each phase in progress has its own command, under phases_in_progress." });
  });

  it("stands with the pull request only while it waits for the person", () => {
    const drawn = (snapshot: Snapshot, stage: "waiting" | "merging") => withRunView(snapshot, mergeFacts(stage));
    expect(pullRequestAnswer(drawn(mergeSnapshot(), "waiting"))).toMatchObject({ answer: { kind: "reopens", command: expect.stringContaining("claude --resume c83d10f6") } });
    expect(pullRequestAnswer(drawn(mergingSnapshot(), "merging"))).toBeUndefined();
    expect(pullRequestAnswer(drawn(mergedSnapshot(), "merging"))).toBeUndefined();
  });
});

describe("text-mode status", () => {
  it("names the work each command belongs to, once", () => {
    const fields = terminalFields(reopens);
    expect(terminalText({ activity: { phase_id: "4" }, stop: fields, pause: null })).toBe(`In a terminal, phase 4 (reopens its conversation):\n  ${COMMAND}`);
    expect(terminalText({ activity: { phase_id: "4" }, stop: terminalFields(reopens, AT) })).toMatch(/^In a terminal, phase 4 \(reopens its conversation, last known .+\):\n/);
    expect(terminalText({ activity: { title: "Delivery audit" }, stop: null, pause: { ...terminalFields({ kind: "none" }) } })).toBe("In a terminal, delivery audit: There is nothing to run in a terminal for this.");
    expect(terminalText({ activity: { phase_id: "merge", title: "Merge" }, stop: fields })).toMatch(/^In a terminal, merge \(/);
    // An audit a preflight runs ahead of is no phase.
    expect(terminalText({ activity: null, stop: null, phases_in_progress: [{ phase_id: "audit-7c1", title: "the delivery audit", header_state: "interrupted", ...fields }], run_stops: [] })).toMatch(/^In a terminal, the delivery audit \(/);
    // Held work goes by its own name, not that of the row status reports.
    expect(terminalText({ activity: { phase_id: "1" }, stop: null, pause: { terminal_work: "the preflight", ...fields } })).toMatch(/^In a terminal, the preflight \(/);
    // Side by side, the stop above the phases repeats one of theirs.
    expect(terminalText({ activity: { phase_id: "4" }, stop: fields, phases_in_progress: [{ phase_id: "4", header_state: "needs_you", ...fields }, { phase_id: "5", header_state: "running", ...fields }], run_stops: [] })).toBe(`In a terminal, phase 4 (reopens its conversation):\n  ${COMMAND}`);
    // A preflight beside them has an entry of its own; one of the phases by its part's id is said once.
    const phase5 = { phase_id: "5", key: "5a", header_state: "running", ...fields };
    const beside = (state: string, more: object = {}) => terminalText({ activity: { phase_id: "preflight-1", title: "Preflight" }, stop: fields, phases_in_progress: [phase5], preflight_in_progress: { key: "preflight-1", header_state: state, ...fields }, run_stops: [], ...more });
    const preflight = `In a terminal, the preflight (reopens its conversation):\n  ${COMMAND}`;
    expect(beside("needs_you")).toBe(preflight);
    // Interrupted or waiting after a restart it has no stop to repeat, and it says so beside the whole run's stops too (AC-CLI-01).
    expect(beside("interrupted", { stop: null })).toBe(preflight);
    expect(beside("needs_you", { run_stops: [{ title: "Billing changed", terminal_command: null, terminal_command_reason: "Nothing." }] })).toBe(`${preflight}\nIn a terminal, billing changed: Nothing.`);
    expect(beside("running", { stop: null })).toBeUndefined();
    expect(terminalText({ activity: { phase_id: "5a" }, stop: fields, phases_in_progress: [phase5], run_stops: [] })).toBeUndefined();
    expect(terminalText({ requirements: { review: { kind: "final", ...terminalFields({ kind: "starts_new", lead: "", command: "claude", line: "" }) } }, after_delivery: fields })).toBe(`In a terminal, the final review (starts a new session):\n  claude\nIn a terminal, the pull request (reopens its conversation):\n  ${COMMAND}`);
    expect(terminalText({ stop: null, pause: { requested_at: null } })).toBeUndefined();
  });

  it("says what GitHub last said of each pull request, and when it didn't answer", () => {
    const answer = (snapshot: Snapshot) => ({ after_delivery: snapshot.afterDelivery, completion: { pull_requests: snapshot.pullRequests } });
    const waiting = githubText(answer(mergeSnapshot()), false)!;
    expect(waiting).toMatch(/^What GitHub says of #218, read .+:\n {2}Up to date with develop: .*3 commits behind/);
    expect(waiting).toMatch(/\n {2}Checks on GitHub: All 6 passed/);
    expect(githubText(answer(mergingSnapshot()), false)).toMatch(/GitHub didn’t answer .+: API rate limit exceeded/);
    const several = githubText(answer(severalSnapshot()), true)!;
    expect(several).toContain("What GitHub says of acme-shop #218");
    expect(several).toContain("What GitHub says of acme-payments #42");
    // Whether each has merged, and one closed without merging (AC-CLI-01).
    expect(waiting).toMatch(/\n {2}Merged: Not yet/);
    expect(githubText(answer(mergedSnapshot()), false)).toMatch(/\n {2}Merged.* at /);
    expect(githubText(answer(mergeSnapshot({ pullRequests: [openReading({ state: "closed" })] })), false)).toMatch(/^What GitHub says of #218, read .+:\n {2}Closed on GitHub without merging/);
    expect(githubText({ after_delivery: null }, false)).toBeUndefined();
  });
});
