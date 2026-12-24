// What Kiln reads of a delivery's pull requests by itself, and when (Kiln Follow Your Run UI
// AC-MERGE-03), with real Git, a local bare origin, scripted sessions and the gh stand-in replaying
// GitHub's recorded answers on a clock the test holds. No paid model calls.
import { afterEach, describe, expect, it, vi } from "vitest";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { createHarness, finalPhaseRun, pullRequestSession, waitFor, type Harness, type ScenarioSession } from "../test-support/engine-harness.js";
import { recordedPullRequest } from "../test-support/recorded-pull-requests.js";
import { git } from "../test-support/git-repositories.js";
import { mergeOffer } from "./delivery-reading.js";
import { buildSnapshot } from "./snapshot.js";
import { MERGE_KEY } from "../state/activity-keys.js";

let h: Harness | undefined;
let elapsed = 0;
let folder = "", gate = "";
afterEach(async () => { await h?.cleanup(); h = undefined; elapsed = 0; rmSync(folder, { recursive: true, force: true }); });

const KEY = "acme/acme-shop#218";
const MARK_MERGED = fileURLToPath(new URL("../../test/stand-ins/gh-mark-merged.mjs", import.meta.url));
const MINUTE = 60_000;
const check = (name: string, conclusion: string) => ({ __typename: "CheckRun", workflowName: "CI", name, status: conclusion ? "COMPLETED" : "IN_PROGRESS", conclusion, startedAt: "2026-12-16T00:50:00Z", detailsUrl: "https://github.com/acme/acme-shop/actions/runs/1" });
const head = () => git(h!.sandbox, h!.engine.worktreePath, "rev-parse", "HEAD").trim();
const show = (state: Parameters<typeof recordedPullRequest>[0], values: Record<string, unknown> = {}) => h!.setPullRequestViews({ [KEY]: {
  ...recordedPullRequest(state, { number: 218, base: "develop", head: head(), ...(state === "merged" ? { mergeCommit: head() } : {}) }),
  createdAt: "2026-12-15T10:13:00Z", ...(state === "open" || state === "conflicting" ? { behindBy: 3 } : {}), statusCheckRollup: [check("Tests", "SUCCESS"), check("Lint", "")], ...values } });
const reading = () => h!.engine.record.afterDelivery!.pullRequests[0]!;
const viewCalls = () => h!.ghCalls().filter(args => args[0] === "pr" && args[1] === "view" && !args.includes("statusCheckRollup")).length;
/** Moves Kiln's clock on, and lets it look at the time as any change makes it do. */
const pass = async (minutes: number) => { elapsed += minutes * MINUTE; (h!.engine as unknown as { changed(): void }).changed(); await settledReading(); };
const settledReading = () => waitFor(() => !(h!.engine as unknown as { afterDeliveryReading?: unknown }).afterDeliveryReading);

/** `merging` is the merge's session, which can wait for the file at the path it is given until the test writes it. */
async function finished(merging?: (gate: string) => ScenarioSession): Promise<void> {
  folder = mkdtempSync(join(tmpdir(), "kiln-merge-gate-"));
  gate = join(folder, "go");
  h = await createHarness({ ...finalPhaseRun(pullRequestSession(218), ...(merging ? [merging(gate)] : [])), engineOptions: { now: () => new Date(Date.now() + elapsed) } });
  h.useGithubOrigin();
  expect(await h.engine.start({ refinementConfirmed: true })).toEqual({ ok: true });
  await h.engine.settled();
  show("open");
  expect((await h.engine.checkCompletedPlan()).status).toBe("awaiting_merge");
}

describe("GitHub's facts while a pull request waits for the person", () => {
  it("reads them when a page connects and every 10 minutes while one is open, and keeps what it last read when GitHub refuses", async () => {
    await finished();
    expect(reading().github).toMatchObject({ openedAt: "2026-12-15T10:13:00Z", conflicts: false, behind: { commits: 3 }, checks: { rows: [{ name: "Tests", state: "passed" }, { name: "Lint", state: "running" }] } });
    const before = viewCalls();
    // No page: Kiln leaves GitHub alone however long it waits.
    await pass(60);
    expect(viewCalls()).toBe(before);
    const leave = h!.engine.pageConnected(); await settledReading();
    expect(viewCalls()).toBe(before + 1);
    // A second page within 3 minutes finds a fresh reading, and the next is due 10 minutes after the last.
    await pass(2);
    h!.engine.pageConnected()(); await settledReading();
    await pass(7.5);
    expect(viewCalls()).toBe(before + 1);
    // GitHub still working out the conflicts keeps its last answer for the same commit.
    show("open", { statusCheckRollup: [check("Tests", "FAILURE")], behindBy: 0, mergeable: "UNKNOWN", mergeStateStatus: "UNKNOWN" });
    await pass(1);
    expect(viewCalls()).toBe(before + 2);
    expect(reading().github!.conflicts).toBe(false);
    expect(reading().github).toMatchObject({ behind: { commits: 0 }, checks: { rows: [{ name: "Tests", state: "failed" }] } });

    // A sign-in that may read and merge the pull request but not its checks.
    const checksReadAt = reading().github!.checks!.readAt;
    show("open", { checksError: "Resource not accessible by personal access token", behindBy: 5 });
    await pass(10.1);
    expect(reading()).toMatchObject({ state: "open", github: { behind: { commits: 5 }, checks: { rows: [{ state: "failed" }], readAt: checksReadAt }, failure: { of: ["checks"], problem: expect.stringContaining("not accessible") as string } } });
    expect(mergeOffer(h!.engine.record).kind).toBe("offered");

    // A timed reading that fails leaves the merge offered, and the last good reading where it was.
    const token = h!.engine.controlView().token, readAt = reading().readAt;
    show("open", { error: "connect ETIMEDOUT" });
    await pass(10.1);
    expect(reading()).toMatchObject({ state: "open", readAt, github: { checks: { readAt: checksReadAt }, failure: { of: ["state"], problem: expect.stringContaining("ETIMEDOUT") as string } } });
    expect(h!.engine.record.afterDelivery!.readError).toBeUndefined();
    expect(h!.engine.mergeControl()).toMatchObject({ offered: true, available: true });
    expect(h!.engine.controlView().token).toBe(token);
    // The person's Check now withdraws it, as it always has, and the next timed reading that answers offers it again.
    await h!.engine.checkCompletedPlan({ press: true }).catch(() => undefined);
    expect(mergeOffer(h!.engine.record).kind).toBe("unreadable");
    show("open");
    await pass(10.1);
    expect(mergeOffer(h!.engine.record).kind).toBe("offered");
    expect(reading().github!.failure).toBeUndefined();
    leave();
  });

  it("sets its own timer for the next reading", async () => {
    await finished();
    elapsed = 5 * MINUTE;
    const leave = h!.engine.pageConnected(); await settledReading();
    const before = viewCalls();
    elapsed += 10 * MINUTE - 150;
    h!.engine.pageConnected()();
    expect(viewCalls()).toBe(before);
    (h!.engine as unknown as { clearGithubTimer(): void; followGithub(): void }).clearGithubTimer();
    (h!.engine as unknown as { followGithub(): void }).followGithub();
    await waitFor(() => viewCalls() === before + 1);
    leave();
  });

  it("finds a merge made on GitHub as Check now does, reading its checks once and then no more", async () => {
    await finished();
    const leave = h!.engine.pageConnected();
    git(h!.sandbox, h!.engine.worktreePath, "push", "-q", "origin", "HEAD:develop");
    show("merged");
    await pass(10.1);
    await waitFor(() => h!.engine.record.completedPlanCheck?.status === "unchanged");
    expect(reading()).toMatchObject({ state: "merged", mergeCommit: head(), github: { checks: { rows: [{ name: "Tests", state: "passed" }, { name: "Lint", state: "running" }] } } });
    // GitHub no longer answers for these once merged.
    expect(reading().github).not.toHaveProperty("behind");
    expect(reading().github).not.toHaveProperty("conflicts");
    const before = viewCalls();
    await pass(30);
    expect(viewCalls()).toBe(before);
    leave();
  });

  it("reads a closed pull request only on today's occasions, and offers the merge again once one finds it reopened", async () => {
    await finished();
    show("closed");
    await h!.engine.checkCompletedPlan({ press: true });
    expect(reading()).toMatchObject({ state: "closed", github: { openedAt: "2026-12-15T10:13:00Z" } });
    // Closed without merging, the terminal doesn't call the run complete either (Kiln Follow Your Run UI AC-JOURNEY-04).
    const { grey } = (h!.engine as unknown as { describeStop(): { grey?: string } }).describeStop();
    expect(grey).toMatch(/needs you: /);
    // Facts that can't be read never keep Kiln from stopping: the line then says only that.
    vi.spyOn(h!.engine, "phasesAtOnce").mockImplementationOnce(() => { throw new Error("unreadable"); });
    expect((h!.engine as unknown as { describeStop(): unknown }).describeStop()).toEqual({ text: "Kiln stopped." });
    expect(reading().github).not.toHaveProperty("checks");
    const before = viewCalls();
    const leave = h!.engine.pageConnected();
    await pass(60);
    expect(viewCalls()).toBe(before);
    show("conflicting");
    await h!.engine.checkCompletedPlan({ press: true });
    expect(reading()).toMatchObject({ state: "open", conflicts: true, github: { conflicts: true, behind: { commits: 3 } } });
    expect(mergeOffer(h!.engine.record).kind).toBe("offered");
    leave();
  });
});

describe("GitHub's facts while a merge session runs", () => {
  it("reads them every 3 minutes with no page open, and a reading in flight as the session ends never decides the merge", async () => {
    await finished(gate => ({ actions: [{ text: "Waiting for the checks." }, { waitForFile: gate }, { bash: `git push -q origin HEAD:develop && node "${MARK_MERGED}" ${KEY} "$(git rev-parse HEAD)"` }, { result: "Merged #218." }, { exit: 0 }] }));
    h!.engine.commands.submit({ command_id: "merge-1", execution_id: h!.engine.record.executionId!, status_token: h!.engine.controlView().token, action: "merge", inputs: { via: "browser" } });
    await waitFor(() => h!.engine.current?.phaseKey === MERGE_KEY && h!.engine.current.processRunning);
    await settledReading();
    const before = viewCalls();
    // Its card says what the session last said, as a phase's does (AC-MERGE-02).
    await waitFor(() => !!buildSnapshot(h!.engine).work?.[0]?.said);
    expect(buildSnapshot(h!.engine).work).toMatchObject([{ kind: "merge", state: "running", said: { text: "Waiting for the checks." }, merge: { stage: "merging" } }]);
    await pass(2);
    expect(viewCalls()).toBe(before);
    await pass(1.1);
    expect(viewCalls()).toBe(before + 1);
    expect(reading().state).toBe("open");
    // The next one is still being answered, with the pull request open, while the session merges it and ends.
    elapsed += 3.1 * MINUTE;
    const state = JSON.parse(readFileSync(h!.ghStatePath, "utf8")) as Record<string, unknown>;
    writeFileSync(h!.ghStatePath, JSON.stringify({ ...state, viewDelayMs: 400 }));
    (h!.engine as unknown as { changed(): void }).changed();
    writeFileSync(gate, "");
    await h!.engine.commands.settled(); await h!.engine.settled();
    expect(h!.engine.record.afterDelivery).toMatchObject({ merge: { operationId: expect.any(String) as string, summary: "Merged #218.", closedAt: expect.any(String) as string }, pullRequests: [{ state: "merged", github: { checks: { rows: [{ state: "passed" }, { state: "running" }] } } }] });
    expect(h!.engine.currentlyComplete).toBe(true);
  });

  it("reads a pull request that last read as conflicting, merged between two readings with a new head and a check still running", async () => {
    await finished(gate => ({ actions: [{ text: "Resolving the conflicts." }, { waitForFile: gate }, { bash: `git commit -q --allow-empty -m "merge develop" && git push -q origin HEAD:feature/customer-returns HEAD:develop && node "${MARK_MERGED}" ${KEY} "$(git rev-parse HEAD)" "$(git rev-parse HEAD)"` }, { result: "Merged #218." }, { exit: 0 }] }));
    const before = head();
    show("conflicting");
    h!.engine.commands.submit({ command_id: "merge-1", execution_id: h!.engine.record.executionId!, status_token: h!.engine.controlView().token, action: "merge", inputs: { via: "browser" } });
    await waitFor(() => h!.engine.current?.phaseKey === MERGE_KEY && h!.engine.current.processRunning);
    await pass(3.1);
    expect(reading()).toMatchObject({ state: "open", conflicts: true, github: { conflicts: true, behind: { commits: 3 } } });
    writeFileSync(gate, "");
    await h!.engine.commands.settled(); await h!.engine.settled();
    expect(head()).not.toBe(before);
    expect(reading()).toMatchObject({ state: "merged", mergeCommit: head(), github: { checks: { rows: [{ name: "Tests", state: "passed" }, { name: "Lint", state: "running" }] } } });
    expect(reading().conflicts).toBeFalsy();
    expect(reading().github).not.toHaveProperty("conflicts");
    expect(reading().github).not.toHaveProperty("behind");
    expect(h!.engine.record.afterDelivery!.merge!.closedAt).toBeDefined();
  });
});
