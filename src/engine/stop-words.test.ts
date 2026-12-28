// What the card of stopped work says is missing, from the published stop (Kiln Follow Your Run UI
// AC-STOP-01, AC-STOP-03, AC-WAIVE-01; technical design, "A Session's Question" and "What a Stop Lacks").

import { describe, expect, it } from "vitest";
import { LOOP_STOP_LINE } from "../state/audit-loops.js";
import { bookkeepingNeedsYouSnapshot, markCompleteOfferSample, needsYouCrashedSnapshot, needsYouMessageSnapshot } from "../test-support/sample-snapshots.js";
import type { WorkKind } from "./run-state.js";
import type { Snapshot } from "./snapshot.js";
import { ranFor, runStopFound, runStopLine, stopCard, type StopContext } from "./stop-words.js";
import { HOLD_CHECK } from "./waivers.js";

type NeedsYou = NonNullable<Snapshot["needsYou"]>;
const base = needsYouMessageSnapshot().needsYou!;
const without = (stop: NeedsYou, ...keys: (keyof NeedsYou)[]): NeedsYou => { const copy = { ...stop }; for (const key of keys) delete copy[key]; return copy; };
const card = (change: Partial<NeedsYou> = {}, context: Partial<StopContext> = {}, drop: (keyof NeedsYou)[] = []) =>
  stopCard({ ...without(base, ...drop), ...change }, { kind: "phase", name: "phase 2b", agent: "Claude Code", baseBranch: "develop", ...context });
const AT = "2026-10-17T16:04:00Z";
const recheck = (change: Partial<NonNullable<NeedsYou["checkRun"]>> = {}): Pick<NeedsYou, "checkRun"> => ({ checkRun: { id: "check-2", at: AT, finished: true, current: true, askedBy: "person", ...change } as NonNullable<NeedsYou["checkRun"]> });

describe("what stopped work lacks", () => {
  it("lists only the checks that failed, by the names the page gives them, under why it stopped, with both ways on", () => {
    const shown = card();
    expect(shown).toMatchObject({ heading: "It ended before the phase was done", resume: true, checkAgain: true });
    expect(shown.missing).toEqual([
      expect.objectContaining({ name: "Phase document closed", facts: ["No Closed line in phase-2b-store-credit.md"] }),
      expect.objectContaining({ name: "Everything committed", facts: ["12 new files in src/store-credit/, not committed"] }),
    ]);
    expect(shown.checked).toBeUndefined();
  });

  it.each<[WorkKind, Partial<StopContext>, string]>([
    ["phase", {}, "It ended before the phase was done"],
    ["stage", {}, "It ended before the stage was done"],
    ["feedback", {}, "It ended before your feedback was worked in"],
    ["refresh", { refreshing: "recheck" }, "It ended before the review was refreshed"],
    ["audit", {}, "It ended before the audit was done"],
    ["pull_request", {}, "It ended before the pull request was ready"],
    ["pull_request", { multiRepository: true }, "It ended before every pull request was ready"],
    ["pull_request", { developmentDelivery: true }, "It ended before the delivery was finalized"],
    ["merge", {}, "It ended before the pull request was merged"],
    ["merge", { multiRepository: true }, "It ended before every pull request was merged"],
    ["plan_push", {}, "It ended before the plan was pushed"],
  ])("says what a stopped %s ended before (%o)", (kind, context, heading) => expect(card({}, { kind, ...context }).heading).toBe(heading));

  it("says what a stopped merge or push left as it was", () => {
    expect(card({}, { kind: "merge" }).lines).toEqual(["The pull request is unchanged on GitHub."]);
    expect(card({}, { kind: "merge", multiRepository: true }).lines).toEqual(["The pull requests not yet merged are unchanged on GitHub."]);
    expect(card({ checks: [{ name: "Pull requests merged", passed: false, facts: ["#12 was closed on GitHub without merging."] }] }, { kind: "merge" }).lines).toBeUndefined();
    expect(card({}, { kind: "plan_push" }).lines).toEqual(["Nothing Kiln can see was pushed to origin/develop."]);
  });

  it.each<[string, Partial<NeedsYou>, (keyof NeedsYou)[], string, RegExp | undefined]>([
    ["a crash", needsYouCrashedSnapshot().needsYou!, ["finalMessage"], "It ended before the phase was done", /^The session exited with an error \(exit code 1\) and no final message\.$/],
    ["exit 0 with no message", {}, ["finalMessage"], "It ended before the phase was done", /^The session exited with no final message\.$/],
    ["a hook's stop", { stoppedByHook: true }, ["finalMessage"], "It ended before the phase was done", /^A hook stopped the session before it gave a final message\.$/],
    ["a signal", { signal: "SIGKILL" }, ["finalMessage", "exitCode"], "It ended before the phase was done", /^The session was ended by SIGKILL with no final message\.$/],
    ["no session", {}, ["finalMessage", "exitCode", "sessionId"], "Phase 2b hasn’t passed its checks", /^No Kiln session ran this phase\./],
    ["a session that built nothing", { case: "built_nothing", conversationRanMs: 65 * 60_000 }, [], "It ended before the phase was done", /^Claude Code’s latest conversation ran for 1 hour 5 minutes\. It has built nothing: no commits/],
    ["everything in place, and a message that may not have arrived", { checks: [{ name: "Phase doc closed", passed: true, facts: [] }] }, [], "Phase 2b has everything it needs", /can’t tell whether your last message reached it/],
    ["an interruption", { interrupted: { at: "2026-11-27T15:00:00Z", atIsLastOutput: false } }, [], "It was interrupted before the phase was done", /needs recovery before it can continue/],
    ["a session Kiln couldn't pick up", { kind: "not_resumable" }, [], "Kiln couldn’t pick the session up again", /^Kiln was interrupted while this session was working/],
    ["a Resume that couldn't", { kind: "not_resumable", pressedResume: true }, [], "Kiln couldn’t pick the session up again", /^Kiln couldn’t resume this session when you pressed Resume\.$/],
    ["a phase plan problem", { kind: "plan" }, [], "Phase 2b hasn’t started", undefined],
    ["a model that isn't offered", { kind: "selection" }, [], "Phase 2b hasn’t started", /^Check the selected agent’s model, effort and sign-in/],
    ["a billing decision", { kind: "billing" }, [], "Billing needs a decision", /on the Accounts card/],
    ["an account check that failed", { accountCheckFailed: true }, [], "Kiln couldn’t check your Claude Code account.", /Your work is saved/],
    ["a refused push of Kiln's own", { ownStep: { step: "push", detail: "remote rejected" } }, [], "Kiln couldn’t push the feature branch.", /^Git said: remote rejected$/],
  ])("words %s", (_case, change, drop, heading, line) => {
    const shown = card(change, {}, drop);
    expect(shown.heading).toBe(heading);
    if (line) expect(shown.lines?.join("\n")).toMatch(line); else expect(shown.lines).toBeUndefined();
    // Checks that all pass leave nothing to list.
    if (change.checks?.every(check => check.passed)) expect(shown.missing).toBeUndefined(); else expect(shown.missing?.length).toBeGreaterThan(0);
  });

  it("lists no completion checks for a phase that built nothing until they have run, only the stop's own reason (Kiln Run Restart AC-CASE-03)", () => {
    const checks = [{ name: "Phase doc closed", passed: false, facts: ["No Closed line"] }, { name: "Claude recovery", passed: false, facts: ["The saved conversation has no usable history."], reason: true as const }];
    const launchFailure = { sentence: "Kiln ran `claude` and it exited.", error: "spawn claude ENOENT", at: AT } as NonNullable<NeedsYou["launchFailure"]>;
    const never = card({ checks, launchFailure, case: "could_not_start", nothingToCheck: true }, {}, ["finalMessage"]);
    expect(never.missing?.map(check => check.name)).toEqual(["Claude recovery"]);
    expect(never.lines).toEqual(["Kiln ran `claude` and it exited.", "Claude Code never began a conversation, so there is nothing to reply to.", expect.stringContaining("Kiln checks only this folder.")]);
    expect(card({ checks: checks.slice(0, 1), case: "built_nothing", nothingToCheck: true }).missing).toBeUndefined();
    expect(card({ checks, case: "built_nothing" }).missing).toHaveLength(2);
    // A launch that failed after an earlier conversation: there is something to reply to.
    const after = card({ checks, launchFailure, case: "built_nothing", conversationRanMs: 60_000, nothingToCheck: true }, {}, ["finalMessage"]);
    expect(after.lines).toEqual(["Kiln ran `claude` and it exited.", expect.stringMatching(/^Claude Code’s latest conversation ran for 1 minute\. It has built nothing/)]);
  });

  it("gives the error Kiln got when a session couldn't be started, above the list", () => {
    expect(card({ launchFailure: { sentence: "Kiln ran `claude` and it exited.", error: "spawn claude ENOENT", at: AT } as NonNullable<NeedsYou["launchFailure"]> }, {}, ["finalMessage"])).toMatchObject({
      heading: "Kiln couldn’t start phase 2b", lines: ["Kiln ran `claude` and it exited.", "Claude Code never began a conversation, so there is nothing to reply to."], error: "spawn claude ENOENT", missing: [{}, {}] });
    expect(card({ spawnError: { code: "EACCES", message: "spawn claude EACCES" } })).toMatchObject({ heading: "Kiln couldn’t restart this session", error: "spawn claude EACCES" });
    expect(card({ spawnError: { code: "ENOENT", message: "spawn claude ENOENT" } }, {}, ["resumeCommand"]).heading).toBe("Kiln couldn’t start this session");
  });

  it("names the repository a phase plan asked for", () => {
    const asked = (repository: string) => ({ repository, kind: "not_found", checkouts: [], phaseFile: "phase-2b.md" }) as unknown as NonNullable<NeedsYou["locate"]>[number];
    expect(card({ kind: "plan", locate: [asked("returns-api")] }).lines).toEqual(["Phase 2b names `returns-api`, and Kiln couldn’t add it to the workspace."]);
    expect(card({ kind: "plan", locate: [asked("returns-api"), asked("web")] }).lines).toEqual(["Phase 2b names repositories Kiln couldn’t add to the workspace."]);
  });

  it("keeps what the agent reported beside the list, and beside a question", () => {
    const reported: Partial<NeedsYou> = { agentId: "codex", agent: "Codex", failure: "stream error", cleanupWarning: "Could not remove the control socket.", humanRequests: ["item/tool/requestUserInput", "item/commandExecution/requestApproval"].map(method => ({ method })) as NonNullable<NeedsYou["humanRequests"]> };
    const [failure, warning, asked, approval] = ["stream error", "Could not remove the control socket.", "Codex request: item/tool/requestUserInput — needs a person", "Codex request: item/commandExecution/requestApproval — needs a person"];
    expect(card(reported).notes).toEqual([failure, warning, asked, approval]);
    // The question it asked by itself says that much already.
    expect(card({ ...reported, question: "Which way?" }).notes).toEqual([failure, warning, approval]);
    expect(card({ ...reported, cleanupFailure: "a server is still running" }).notes?.slice(0, 2)).toEqual(["Cleanup failed: a server is still running", failure]);
    expect(card({ ...reported, cleanupFailure: "stream error" }).notes?.slice(0, 2)).toEqual(["Cleanup failed: stream error", warning]);
  });

  it("says a phase stopped only on Kiln's record is done, with no list", () => {
    const stop = bookkeepingNeedsYouSnapshot().needsYou!;
    const shown = stopCard(stop, { kind: "phase", name: "phase 2a", agent: "Claude Code", baseBranch: "develop" });
    expect(shown.heading).toBe("Phase 2a is done. Only Kiln’s record of it is out of date.");
    expect(shown.lines?.[0]).toMatch(new RegExp(`^${stop.bookkeeping!.finishedBy === "2a" ? "Its own session" : `Phase ${stop.bookkeeping!.finishedBy}’s session`} built and closed it`));
    expect(shown.missing).toBeUndefined();
    expect(shown.goingOn).toBeDefined();
  });

  it("gives a loop-limit stop from an earlier Kiln its line alone", () => {
    expect(card({ kind: "loop_limit", resumeOffered: false })).toEqual({ heading: LOOP_STOP_LINE, resume: false, checkAgain: true });
  });

  it("counts the items for a person, whose actions the card lists, and leaves out the row that only counts them", () => {
    const hold = { checks: [{ name: HOLD_CHECK, passed: false, facts: ["1 item"] }] };
    expect(card(hold, { kind: "pull_request", itemsForPerson: 1 })).toMatchObject({ heading: "Kiln needs you for one thing" });
    expect(card(hold, { kind: "pull_request", itemsForPerson: 1 }).missing).toBeUndefined();
    expect(card(hold, { kind: "pull_request", itemsForPerson: 3 }).heading).toBe("Kiln needs you for 3 things");
  });

  it("gives a preflight's report line and items in the list's place, with no Resume", () => {
    const shown = card({ kind: "preflight", preflight: { headline: "Two things to settle first", items: ["Sign in to npm", "Free 4 GB"] } as NonNullable<NeedsYou["preflight"]>, ...recheck(), markComplete: markCompleteOfferSample() }, { kind: "preflight" });
    expect(shown).toMatchObject({ heading: "Two things to settle first", items: ["Sign in to npm", "Free 4 GB"], resume: false, checkAgain: true, goingOn: expect.anything() });
    expect(shown.missing).toBeUndefined();
    expect(shown.checked).toBeUndefined();
  });

  it("names a step before the PRD and gives none of a stop's ways on", () => {
    const shown = card({ markComplete: markCompleteOfferSample() }, { kind: "stage", beforePrd: { skill: "initiative-breakdown", title: "The initiative breakdown" } });
    expect(shown).toEqual({ heading: "The initiative breakdown comes before the PRD", lines: ["The Enso Method puts `initiative-breakdown` next for this work, and Kiln starts at the PRD. Run it, commit what it writes, then reset Kiln for this PRD below and start again."], resume: false, checkAgain: false });
  });
});

describe("a session's own question", () => {
  const question = "Should a refund go to the card or to store credit?";

  it("stands in the list's place until a person's own recheck still finds something missing", () => {
    expect(card({ question })).toMatchObject({ question, resume: true, checkAgain: true });
    expect(card({ question }).missing).toBeUndefined();
    expect(card({ question }).heading).toBeUndefined();
    // Kiln's own later look, as when it is reopened, doesn't bring the list out.
    expect(card({ question, ...recheck({ askedBy: "kiln" }) }).missing).toBeUndefined();
    expect(card({ question, ...recheck() })).toMatchObject({ question, missing: [{ name: "Phase document closed" }, { name: "Everything committed" }], checked: { at: AT } });
  });

  it("has the list under it too when the recheck couldn't finish", () => {
    expect(card({ question, ...recheck({ finished: false, unfinishedReason: "GitHub didn’t answer." }), checkedAt: "2026-10-17T15:52:00Z" })).toMatchObject({ question, missing: [{}, {}], unfinished: { reason: "GitHub didn’t answer.", readAt: "2026-10-17T15:52:00Z" } });
  });
});

describe("the last check a person asked for", () => {
  it("says when it ran, and that it found the same things missing", () => {
    expect(card(recheck()).checked).toEqual({ at: AT });
    expect(card(recheck({ unchanged: true })).checked).toEqual({ at: AT, unchanged: true });
    expect(card(recheck({ askedBy: "kiln" })).checked).toBeUndefined();
  });

  it("says why a check couldn't finish, for a stop of the whole run too, whose list names only what failed", () => {
    const stop = { checks: [{ name: "Phase plan reads", passed: false, facts: ["phase 4 names phase 9"] }, { name: "Feature branch current", passed: true, facts: [] }], checkedAt: AT };
    expect(runStopFound({ ...stop, ...recheck({ finished: false, unfinishedReason: "origin didn’t answer." }) })).toEqual({ missing: [expect.objectContaining({ facts: ["phase 4 names phase 9"] })], unfinished: { at: "2026-10-17T16:04:00Z", reason: "origin didn’t answer.", readAt: AT } });
    expect(runStopFound({ ...stop, ...recheck({ unchanged: true }) }).checked).toEqual({ at: AT, unchanged: true });
    // A plan read from the feature branch says where its fix goes.
    expect(runStopFound(stop, true).lines).toEqual(["Kiln reads the plan from the feature branch, so commit the fix there."]);
  });
});

describe("a stop of the whole run", () => {
  it.each([
    [["plan"], [], "Nothing new starts until it’s fixed."],
    [["branch"], [], "Nothing new starts until it’s up to date."],
    [["billing"], [{ id: "3", state: "held", mergesBack: true }], "Nothing new starts until you decide."],
    [["account"], [], "Nothing new starts until Kiln can check it. Kiln keeps trying and carries on by itself."],
    [["plan"], [{ id: "3", state: "running", mergesBack: true }], "Nothing new starts until it’s fixed. Phase 3 carries on and merges back when it finishes."],
    [["plan", "billing"], [{ id: "3", state: "running", mergesBack: true }, { id: "4", state: "waiting", mergesBack: true }], "Nothing new starts until both are settled. Phases 3 and 4 carry on and merge back when they finish."],
    [["plan"], [{ id: "3", state: "running", mergesBack: false }, { id: "4", state: "paused", mergesBack: true }], "Nothing new starts until it’s fixed. Phase 3 carries on."],
  ] as [("plan" | "branch" | "billing" | "account")[], { id: string; state: string; mergesBack: boolean }[], string][])("%o with %o", (stops, phases, line) => expect(runStopLine(stops, phases)).toBe(line));
});

it("rounds how long a conversation ran to words", () => {
  expect([20_000, 60_000, 60 * 60_000, 125 * 60_000].map(ranFor)).toEqual(["less than a minute", "1 minute", "1 hour", "2 hours 5 minutes"]);
});
