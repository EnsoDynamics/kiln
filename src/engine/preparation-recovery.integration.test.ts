// Preparation execution: recovering a stopped preparation through Verify, Resume, pause, restart,
// Start again and Carry on. The shared fixture is src/test-support/preparation-execution-fixture.ts.
import { afterEach, expect } from "vitest";
import { mkdirSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { writePrdRecord } from "../state/records.js";
import { buildSnapshot } from "./snapshot.js";
import { preparationDigest } from "./preparation-state.js";
import { git } from "../test-support/git-repositories.js";
import { landingSession, waitFor } from "../test-support/engine-harness.js";
import { COMET_DIRECTORY } from "../test-support/comet-continuation-fixture.js";
import { cleanUpPreparation, fixture, h, nativeIt, restartCommand } from "../test-support/preparation-execution-fixture.js";
afterEach(cleanUpPreparation);

nativeIt("retains the verified checkpoint across pause/restart and admits implementation once", async () => {
  const f = await fixture(); await f.accept(); expect(h.engine.pause()).toMatchObject({ ok: true });
  // The page says where that pause holds, before the phase's own work (Kiln Follow Your Run UI AC-PAUSE-02).
  expect(buildSnapshot(h.engine).pause.words!.pending).toBe("Kiln pauses when phase 9 has prepared what it needs. It starts its own work once you resume.");
  await f.submit();
  expect(h.engine.record.preparation!.stage).toBe("verification"); expect(h.engine.record.preparation!.verifiedCheckpoint).toBeDefined();
  expect(h.engine.record.pause.activeSince).toBeDefined(); expect(h.claudeCalls()).toHaveLength(1);
  // A previously verified checkpoint also bound the environment of the old test runner.
  const saved = h.engine.record.preparation!.verifiedCheckpoint!;
  saved.environment = preparationDigest("previous-environment");
  saved.id = preparationDigest({ repositories: saved.repositories, environment: saved.environment });
  writePrdRecord(h.stateDirectory, h.engine.record);
  h.engine.close(); h.engine = f.make(); await h.engine.prepare(); await waitFor(() => !h.engine.readers.claude_code.state.pending && !h.engine.billing.pending && !h.engine.billing.busy);
  expect(await h.engine.decide()).toMatchObject({ kind: "paused" });
  expect(await h.engine.start()).toMatchObject({ ok: true }); await h.engine.settled();
  expect(h.engine.record.preparation!.attempts).toHaveLength(0); expect(h.engine.latestSession("9")!.runs).toHaveLength(2); expect(h.engine.record.phases["9"]?.doneAt).toBeDefined();
}, 120_000);

nativeIt("holds a changed pinned source after successful verification and pause", async () => {
  const f = await fixture(); await f.accept(); h.engine.pause(); await f.submit();
  git(h.sandbox, h.repository, "branch", "-f", "wt/catalog-accessibility", "develop");
  h.engine.close(); h.engine = f.make(); await h.engine.prepare(); await waitFor(() => !h.engine.readers.claude_code.state.pending && !h.engine.billing.busy && !h.engine.billing.pending);
  expect(await h.engine.start()).toMatchObject({ ok: true }); await h.engine.settled();
  expect(h.engine.latestSession("9")!.runs).toHaveLength(1); expect(h.engine.record.preparation!.reason).toContain("moved");
  expect(h.engine.record.preparation!.attempts).toEqual([]); expect(h.engine.record.phases["9"]?.doneAt).toBeUndefined();
});

nativeIt("reuses an allocated zero-run preparation session after a fresh billing hold clears", async () => {
  // 2.1.312 offers live control (AC-AGENT-03), whose preparation ownership check reads Claude's session registry, as a real install has.
  const f = await fixture(); mkdirSync(join(h.env.CLAUDE_CONFIG_DIR!, "sessions"), { recursive: true }); h.env.KILN_STANDIN_VERSION = "2.1.312"; h.env.ANTHROPIC_API_KEY = "synthetic-preparation-billing-canary"; await h.engine.refreshBilling(); await waitFor(() => !h.engine.billing.busy && !h.engine.billing.pending);
  const check = await h.engine.checkCompletedPlan(); expect(await h.engine.continuationCommand("accept", { executionId: h.engine.record.executionId!, proposalId: check.result!.proposal!.id, commandId: "preparation-billing-hold", statusToken: h.engine.controlView().token })).toMatchObject({ ok: true }); await h.engine.settled();
  const id = h.engine.latestSession("9")!.sessionId; expect(h.engine.latestSession("9")!.runs).toHaveLength(0); expect(h.claudeCalls()).toHaveLength(0);
  delete h.env.ANTHROPIC_API_KEY; await h.engine.refreshBilling(); await waitFor(() => !h.engine.billing.busy && !h.engine.billing.pending);
  expect(h.engine.billing.view.canLaunch).toBe(true);
  expect(await h.engine.checkAgain()).toMatchObject({ ok: true }); await waitFor(() => !!h.engine.latestSession("9")?.runs[0]?.pid && h.claudeCalls().length === 1).catch(error => { throw new Error(JSON.stringify({ error: error.message, billing: h.engine.record.billing, phase: h.engine.record.phases["9"], commands: h.engine.commands.all() })); }); await f.submit();
  expect(h.engine.latestSession("9")!.sessionId).toBe(id); expect(h.engine.latestSession("9")!.runs).toHaveLength(2); expect(h.engine.record.preparation!.stage).toBe("implementation");
}, 120_000);

nativeIt("starts the preparation phase again with its own task (run restart AC-CASE-02)", async () => {
  const f = await fixture();
  writeFileSync(h.scenarioPath, JSON.stringify({ sessions: [{ noInit: true, actions: [] }, { actions: [{ result: "Not prepared yet." }, { exit: 0 }] }] }));
  await f.accept(); await h.engine.settled();
  expect(h.engine.stoppedPhase()).toBe("9"); expect(h.engine.stoppedCase("9")).toBe("could_not_start");
  expect(await restartCommand("start-again", "prep-start-again")).toMatchObject({ outcome: "session_started" });
  const calls = h.claudeCalls();
  expect(calls).toHaveLength(2);
  expect(calls[1]!.prompt).toBe(calls[0]!.prompt); expect(calls[1]!.prompt).toContain("preparation only");
  expect(h.engine.record.preparation).toMatchObject({ stage: "preparation" });
}, 120_000);

nativeIt("says which usage limit ended the preparation, when it resets and how to use another account (Kiln Follow Your Run UI AC-STOP-04)", async () => {
  const f = await fixture(), resetsAt = Math.floor(Date.now() / 1000) + 3_600;
  writeFileSync(h.scenarioPath, JSON.stringify({ sessions: [{ actions: [{ text: "Preparing." }, { refuse: { rateLimitType: "five_hour", resetsAt } }, { exit: 1 }] }] }));
  await f.accept(); await h.engine.settled();
  expect(h.engine.stoppedPhase()).toBe("9"); expect(h.engine.record.preparation).toMatchObject({ stage: "preparation" });
  expect(buildSnapshot(h.engine).work![0]).toMatchObject({ state: "needs_you", limit: { resetsAt: new Date(resetsAt * 1000).toISOString() }, terminal: { also: { command: "claude auth login" } } });
}, 120_000);

nativeIt("shows what the preparation asked, also when Kiln was closed before it read the end of it (Kiln Follow Your Run UI AC-STOP-01)", async () => {
  const f = await fixture(), asked = "Which branch holds the merged catalog work?";
  writeFileSync(h.scenarioPath, JSON.stringify({ sessions: [{ actions: [{ result: `Nothing is prepared yet.\n\n\`\`\`kiln-question\n${asked}\n\`\`\`` }, { exit: 0 }] }] }));
  await f.accept(); await h.engine.settled();
  expect(h.engine.record.phases["9"]!.stop!.checks).toMatchObject([{ name: "Prerequisite preparation", passed: false }]);
  expect(buildSnapshot(h.engine).work![0]).toMatchObject({ state: "needs_you", stop: { question: asked } });
  // Its session ended and nothing was judged yet when Kiln was closed.
  delete h.engine.record.phases["9"]!.stop; writePrdRecord(h.stateDirectory, h.engine.record);
  h.engine.close(); h.engine = f.make(); await h.engine.prepare(); await waitFor(() => !h.engine.readers.claude_code.state.pending && !h.engine.billing.pending && !h.engine.billing.busy);
  await h.engine.decide(); await h.engine.start(); await h.engine.settled();
  expect(buildSnapshot(h.engine).work![0]).toMatchObject({ state: "needs_you", stop: { question: asked } });
  expect(h.claudeCalls()).toHaveLength(1);
}, 120_000);

nativeIt("carries on the preparation phase with its own task and the carry-on facts (run restart AC-CARRY-05)", async () => {
  const f = await fixture();
  writeFileSync(h.scenarioPath, JSON.stringify({ sessions: [{ noTranscript: true, actions: [{ result: "Blocked before preparing." }, { exit: 0 }] }, { actions: [{ result: "Still not prepared." }, { exit: 0 }] }] }));
  await f.accept(); await h.engine.settled();
  expect(h.engine.stoppedPhase()).toBe("9"); expect(h.engine.carryOnControl()).toMatchObject({ offered: true, available: true });
  expect(await restartCommand("carry-on", "prep-carry-on", { message: "The catalog work is merged." })).toMatchObject({ outcome: "session_started" });
  const prompt = h.claudeCalls()[1]!.prompt;
  expect(prompt.startsWith("Prepare the prerequisites for Phase 9 of Library catalog")).toBe(true); expect(prompt).toContain("preparation only");
  expect(prompt).toContain("The person running Kiln says:\n\nThe catalog work is merged.");
  expect(prompt).toContain("Blocked before preparing.");
  expect(h.engine.phaseSessions("9").at(-1)!.startedAs).toBe("carry_on");
  expect(h.engine.record.preparation).toMatchObject({ stage: "preparation" });
}, 120_000);

nativeIt("carries on the preparation phase's implementation stage in a new session that the checks can pass (run restart AC-CARRY-05)", async () => {
  const f = await fixture(); await f.accept();
  const scenario = JSON.parse(readFileSync(h.scenarioPath, "utf8")) as { sessions: unknown[] };
  scenario.sessions[1] = { actions: [{ result: "Blocked partway through the implementation." }, { exit: 0 }] };
  scenario.sessions[2] = landingSession();
  writeFileSync(h.scenarioPath, JSON.stringify(scenario));
  const resultBody = await f.submit();
  expect(await h.engine.submitPreparation(resultBody)).toMatchObject({ ok: true, disposition: "verified" }); await h.engine.settled();
  expect(h.engine.record.preparation!.stage).toBe("implementation"); expect(h.engine.stoppedPhase()).toBe("9");
  // The saved conversation is gone, so Kiln carries on in a new session.
  const { findTranscripts } = await import("../session/transcripts.js");
  unlinkSync(findTranscripts(h.env.CLAUDE_CONFIG_DIR!, h.engine.latestSession("9")!.sessionId).main!);
  expect(h.engine.carryOnControl()).toMatchObject({ offered: true, available: true });
  expect(await restartCommand("carry-on", "prep-implementation-carry-on")).toMatchObject({ outcome: "session_started" });
  expect(h.claudeCalls()[2]!.prompt).not.toContain("preparation only");
  expect(h.claudeCalls()[2]!.prompt).toContain("Blocked partway through the implementation.");
  expect(h.engine.phaseSessions("9")).toHaveLength(2);
  expect(h.engine.record.phases["9"]?.doneAt).toBeDefined();
}, 120_000);

// Catches a prepared phase cancelled before its implementation turn still getting that turn (Kiln Home Next Step AC-READ-01).
nativeIt("gives a prepared phase cancelled before its implementation turn no implementation turn, and moves on to the next eligible leaf", async () => {
  const f = await fixture(); await f.accept(); expect(h.engine.pause()).toMatchObject({ ok: true }); await f.submit();
  expect(h.engine.record.preparation!.stage).toBe("verification"); expect(h.engine.record.preparation!.verifiedCheckpoint).toBeDefined();
  expect(h.claudeCalls()).toHaveLength(1);
  const cwd = h.engine.worktreePath; const doc = join(COMET_DIRECTORY, "phase-9-catalog.md");
  writeFileSync(join(cwd, doc), readFileSync(join(cwd, doc), "utf8").replace(/^(# Phase .*\n)/, "$1**Cancelled:** 2026-12-01 — catalog dropped\n"));
  git(h.sandbox, cwd, "commit", "-qm", "docs(comet-library): cancel phase 9", "--", doc);
  h.engine.close(); h.engine = f.make(); await h.engine.prepare(); await waitFor(() => !h.engine.readers.claude_code.state.pending && !h.engine.billing.pending && !h.engine.billing.busy);
  await h.engine.decide();
  await h.engine.start(); await h.engine.settled();
  expect(h.engine.latestSession("9")!.runs).toHaveLength(1);
  expect(h.claudeCalls().some(call => call.prompt.includes("Kiln verified Git integration"))).toBe(false);
  expect(h.engine.record.phases["9"]?.doneAt).toBeUndefined();
  // The run moves on to the next eligible leaf instead of holding phase 9's prepared source.
  expect(h.engine.record.preparation?.reason).toBeUndefined();
  expect(h.engine.latestSession("11")?.runs.length).toBeGreaterThan(0);
}, 120_000);
