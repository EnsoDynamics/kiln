// A finished run's merge as the mockups draw it (Kiln Follow Your Run UI, mockups 7.1 to 7.9): waiting
// for the person, merging, merged, several pull requests in order, held back, and closed.

import type { GithubCheck, GithubFacts } from "../engine/github-facts.js";
import type { RunFacts } from "../engine/run-view.js";
import type { AfterDeliveryView, MergeView, Snapshot } from "../engine/snapshot.js";
import type { WorkFacts } from "../engine/work-cards.js";
import { completeSnapshot } from "./sample-snapshots.js";
import { sampleModelsTab, sampleSettingsRows } from "./sample-tabs.js";

/** An hour and more after the sample's pull request opened. */
export const MERGE_NOW = Date.parse("2026-10-17T20:02:00Z");
const READ = "2026-10-17T19:58:00Z";
export const SUMMARY = "Brought develop in twice and resolved three conflicts on the order page. Merged #218 into develop as a1b2c3d.";

/** A copy without some of its fields. */
export function without<T extends object, K extends keyof T>(from: T, ...keys: K[]): Omit<T, K> {
  const copy = { ...from };
  for (const key of keys) delete copy[key];
  return copy;
}

type Reading = AfterDeliveryView["pullRequests"][number];

/** Six checks on GitHub, all passed unless `states` says otherwise. */
export const sixChecks = (states: GithubCheck["state"][] = []): GithubCheck[] =>
  ["build", "lint", "unit", "integration", "browser", "types"].map((name, index) => ({ name, workflow: "CI", state: states[index] ?? "passed", url: `https://github.com/acme/acme-shop/actions/runs/7/job/${index}` }));

/** What GitHub says of a pull request three commits behind, with six checks passed. */
export const githubSaid = (more: Partial<GithubFacts> = {}): GithubFacts => ({ openedAt: "2026-10-15T09:13:00Z", conflicts: false, behind: { commits: 3, readAt: READ }, checks: { rows: sixChecks(), readAt: READ }, ...more });

export const openReading = (more: Partial<Reading> = {}): Reading => ({ repository: "acme-shop", number: 218, state: "open", readAt: READ, github: githubSaid(), ...more });
export const mergedReading = (more: Partial<Reading> = {}): Reading => openReading({ state: "merged", mergedAt: "2026-10-17T19:34:00Z", mergeCommit: "a1b2c3d9aa", ...more });

/** A finished run whose pull request is ready to merge, or as `after` has it. */
export function mergeSnapshot(after: Partial<AfterDeliveryView> = {}): Snapshot {
  const pullRequests = after.pullRequests ?? [openReading()];
  const merged = pullRequests.every(one => one.state === "merged");
  const closed = !merged && pullRequests.some(one => one.state === "closed");
  const running = after.merge && after.merge.state !== "done";
  return {
    ...completeSnapshot(),
    afterDelivery: {
      pullRequests, waiting: !merged && !closed,
      offer: merged ? { kind: "all_merged", available: false } : closed ? { kind: "closed", available: false, line: "Pull request #218 was closed without merging, so Kiln doesn’t offer to merge it. Reopen it on GitHub and the merge comes back." } : { kind: "offered", available: !running, note: "Merges it." },
      ...(!merged && !running ? { mergeModel: { state: "will_run_on", choice: { agentId: "claude_code", agent: "Claude Code", model: "opus", modelName: "Opus 5.5", effort: "high" } } } : {}),
      ...after,
    },
  };
}

const merge = (state: "running" | "done", more: Partial<MergeView> = {}): MergeView =>
  ({ state, sessionId: "merge-session-1", startedAt: "2026-10-17T19:02:00Z", pullRequests: [{ repository: "acme-shop", number: 218 }], folder: "~/w", ...more });

function withRow(snapshot: Snapshot, state: "implementing" | "done"): Snapshot {
  const choice = { agentId: "claude_code" as const, agent: "Claude Code", model: "opus", modelName: "Opus 5.5", effort: "high" };
  const before = "Done before Kiln", over = "Done";
  // Nothing on either tab can change once the merge has started, but how Kiln waits and stays awake while it runs (mockup 7.9).
  const models = sampleModelsTab({ over: { requirements: before, refining_design: before, demanding: over, standard: over, mechanical: over, preflight: over, audits: over, pull_request: state === "done" ? over : "Running now" }, change: { standing: "closed", mergeStarted: true } });
  const tabs = { modelsTab: { ...models, table: { ...models.table!, canChange: false } }, settingsRows: sampleSettingsRows({ runStarted: true, buildOver: true, pullRequestOpen: true, mergeStarted: true, merged: state === "done" }) };
  return { ...snapshot, ...tabs, phases: [...snapshot.phases, { id: "merge", kind: "merge", title: "Merge", file: "", state, finishedByPerson: false, sessionStartedAt: "2026-10-17T19:02:00Z", model: { state: state === "done" ? "ran_on" : "running_on", choice },
    timing: { runningMs: 1_920_000, waitingMs: 0, asOf: READ, ...(state === "implementing" ? { advancing: "running" as const } : {}) },
    details: { agentId: "claude_code", agent: "Claude Code", from: "2026-10-17T19:02:00Z", ...(state === "done" ? { to: "2026-10-17T19:34:00Z" } : {}), model: "Opus 5.5", effort: "high", worktree: "~/w", branch: "feature/customer-returns", sessionId: "merge-session-1" } }] };
}

/** While its session merges; GitHub didn't answer the last time (mockup 7.2). */
export const mergingSnapshot = (after: Partial<AfterDeliveryView> = {}): Snapshot => withRow(mergeSnapshot({ merge: merge("running"), waiting: true,
  pullRequests: [openReading({ github: githubSaid({ behind: { commits: 0, readAt: READ }, checks: { rows: sixChecks(["passed", "failed", "failed"]), readAt: READ }, failure: { at: "2026-10-17T20:01:00Z", problem: "API rate limit exceeded", of: ["state", "behind", "checks"] } }) })], ...after }), "implementing");

/** Merged by Kiln's session, with its summary (mockup 7.5). */
export const mergedSnapshot = (after: Partial<AfterDeliveryView> = {}): Snapshot => withRow(mergeSnapshot({ merge: merge("done", { summary: SUMMARY }), pullRequests: [mergedReading()], ...after }), "done");

/** Two repositories, the first merged and without checks (mockup 7.6). */
export function severalSnapshot(): Snapshot {
  const snapshot = mergingSnapshot({ pullRequests: [
    openReading({ order: { position: 2, of: 2 } }),
    { ...mergedReading({ repository: "acme-payments", number: 42, order: { position: 1, of: 2 }, github: githubSaid({ behind: { commits: 0, readAt: READ }, checks: { rows: [], readAt: READ } }) }) },
  ] });
  const pull = snapshot.pullRequests![0]!;
  return { ...snapshot, feature: { ...snapshot.feature, multiRepository: true }, pullRequests: [{ ...pull, label: "acme-shop" }, { ...pull, repository: "acme-payments", label: "acme-payments", number: 42, base: "main", title: "Customer returns: refund through the payments service", url: "https://github.com/acme/acme-payments/pull/42" }] };
}

/** What the engine knows of the merge beside the snapshot: its session's words and actions, or the command that talks it through. */
export const mergeFacts = (stage: "waiting" | "merging"): RunFacts => {
  if (stage === "merging") {
    const work: WorkFacts = { stage: "running", agentId: "claude_code", activity: { lastMessage: { text: "GitHub’s API limit is used up until 9:41 PM, so I can’t rerun the two failed jobs yet.", at: "2026-10-17T19:58:00Z", line: 12 }, running: { verb: "Run", target: "npm test", since: "2026-10-17T19:58:00Z" }, lastActions: [{ verb: "Run", target: "gh api rate_limit", at: "2026-10-17T19:57:00Z" }, { verb: "Read", target: "src/returns/refund.ts", at: "2026-10-17T19:55:00Z" }] } };
    return { work: { merge: work } };
  }
  const terminal = { kind: "reopens" as const, lead: "Or talk it through in a terminal first", command: "cd ~/devel/acme/.worktrees/customer-returns/acme-shop && claude --resume c83d10f6-2b7a-4c55-9e0d-71a4be9f2c18" };
  return { work: { merge: { stage: "checking", agentId: "claude_code", terminal } }, sessionTerminals: { pr: terminal } };
};
