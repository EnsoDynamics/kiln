// A schema 1 record, as Kiln v1 writes it, read as schema 2 with no Git call (multi-repo
// technical design, "Data Models"): the PRD's repository becomes the one entry, each phase's
// commits sit under it, the pull request becomes a one-entry list and each fact a list.

import { preflightSettled } from "../engine/preflight.js";
import { describe, expect, it } from "vitest";
import { join } from "node:path";
import { phasesRunOf } from "./phases-run.js";
import { migrateRecord, SCHEMA_VERSION, type PrdRecord } from "./records.js";

function schemaOne(extra: Record<string, unknown>): PrdRecord {
  return {
    schemaVersion: 1,
    repository: { mainCheckoutPath: join("/home", "a", "acme", "acme-shop"), name: "acme-shop", github: "acme/acme-shop" },
    prdDirectory: "docs/prds/customer-returns",
    featureName: "Customer returns",
    token: "t",
    settings: { worktreePath: join("/home", "a", "acme", ".worktrees", "customer-returns", "acme-shop"), featureBranch: "feature/customer-returns", baseBranch: "develop", model: "opus", effort: "high", keepAwake: true },
    phases: {},
    pause: {},
    ...extra,
  } as unknown as PrdRecord;
}

describe("migrating a schema 1 record", () => {
  it("retains a schema 27 build-only run without introducing requirements controls or changing model choices", () => {
    const existing = migrateRecord(schemaOne({}));
    existing.schemaVersion = 27;
    const settings = structuredClone(existing.settings);
    const result = migrateRecord(existing);
    expect(result.schemaVersion).toBe(SCHEMA_VERSION);
    expect(result.settings).toEqual(settings);
    expect(result.origin).toBeUndefined();
    expect(result.requirements).toBeUndefined();
  });

  it("not started: no repository entry, the default workspace folder and no other bases", () => {
    const record = migrateRecord(schemaOne({}));
    expect(record.schemaVersion).toBe(SCHEMA_VERSION);
    expect(record.repositories).toEqual([]);
    expect(record.settings).toMatchObject({ workspaceFolder: join("/home", "a", "acme", ".worktrees", "customer-returns"), bases: {}, worktreePath: join("/home", "a", "acme", ".worktrees", "customer-returns", "acme-shop"), baseBranch: "develop" });
  });

  it("a worktree the person put elsewhere: the workspace folder is still the default, beside the PRD's repository (AC-SPACE-03)", () => {
    const record = schemaOne({});
    record.settings.worktreePath = join("/home", "a", "elsewhere", "acme-shop");
    expect(migrateRecord(record).settings).toMatchObject({ workspaceFolder: join("/home", "a", "acme", ".worktrees", "customer-returns"), worktreePath: join("/home", "a", "elsewhere", "acme-shop") });
  });

  it("holding only Kiln's branch from a failed Start: one entry keeps it", () => {
    const createdBranch = { name: "feature/customer-returns", commit: "c1", baseBranch: "main" };
    const record = migrateRecord(schemaOne({ createdBranch }));
    expect(record.repositories).toEqual([
      { name: "acme-shop", kind: "prd", mainCheckoutPath: join("/home", "a", "acme", "acme-shop"), github: "acme/acme-shop", baseBranch: "main", worktreePath: join("/home", "a", "acme", ".worktrees", "customer-returns", "acme-shop"), createdBranch },
    ]);
    expect(record).not.toHaveProperty("createdBranch");
  });

  it("underway and stopped at Needs you: the entry set up, each phase's commits under it, each check's fact a list", () => {
    const record = migrateRecord(
      schemaOne({
        startedAt: "2026-10-17T13:00:00Z",
        setupCompletedAt: "2026-10-17T13:00:05Z",
        baseCommit: "b0",
        plan: [{ id: "1", title: "Return intake", file: "phase-1-return-intake.md", closed: true }],
        phases: {
          "1": { sessionIds: ["s1"], startCommit: "b0", doneAt: "2026-10-17T14:00:00Z", pushedSha: "p1", commitCount: 2, finishedByPerson: false },
          "2b": { sessionIds: ["s2"], startCommit: "p1", finishedByPerson: false, stop: { kind: "done_check", at: "x", checkedAt: "x", checks: [{ name: "Pushed", passed: false, fact: "p2 isn't on origin yet" }] } },
        },
      }),
    );
    expect(record.repositories).toEqual([
      expect.objectContaining({ name: "acme-shop", kind: "prd", baseCommit: "b0", setupCompletedAt: "2026-10-17T13:00:05Z", worktreePath: join("/home", "a", "acme", ".worktrees", "customer-returns", "acme-shop") }),
    ]);
    expect(record.setupCompletedAt).toBe("2026-10-17T13:00:05Z");
    expect(record.phases["1"]).toEqual({ sessionIds: ["s1"], doneAt: "2026-10-17T14:00:00Z", finishedByPerson: false, repositories: { "acme-shop": { startCommit: "b0", pushedSha: "p1", commitCount: 2 } } });
    expect(record.phases["2b"]!.stop!.checks).toEqual([{ name: "Pushed", passed: false, facts: ["p2 isn't on origin yet"] }]);
    expect(record.plan![0]!.repositories).toEqual([]);
    expect(record).not.toHaveProperty("baseCommit");
  });

  it("complete: the pull request as a one-entry list, by repository", () => {
    const pullRequest = { number: 218, title: "Customer returns", url: "u", head: "feature/customer-returns", base: "develop", commits: 9, additions: 1, deletions: 2 };
    const record = migrateRecord(schemaOne({ startedAt: "s", setupCompletedAt: "s", completedAt: "c", baseCommit: "b0", pullRequest }));
    expect(record.pullRequests).toEqual([{ repository: "acme-shop", ...pullRequest }]);
    expect(record).not.toHaveProperty("pullRequest");
  });

  it("reads a schema 2 record as the current schema, keeping its Claude Code choice that isn't Kiln's default, and usage recovery (usage-limit recovery AC-AUTO-04; Kiln Phase Model Tiers AC-KEEP-02)", () => {
    const record = { ...schemaOne({}), schemaVersion: 2, repositories: [] } as PrdRecord;
    const before = JSON.parse(JSON.stringify(record)) as PrdRecord;
    expect(migrateRecord(record)).toBe(record);
    expect(record).toMatchObject({ ...before, schemaVersion: SCHEMA_VERSION, settings: { ...record.settings, modelChoices: { phases: {}, kept: { agentId: "claude_code", model: "opus", effort: "high" } }, resumeAfterUsageLimit: true } });
    for (const retired of ["model", "effort", "agentId", "agentChoices", "selectionGeneration"]) expect(record.settings).not.toHaveProperty(retired);
    expect(SCHEMA_VERSION).toBe(36);
  });

  it("keeps a schema 34 active run one at a time, with its phase facts intact (AC-MODE-05)", () => {
    const record = migrateRecord(schemaOne({ startedAt: "2026-12-15T14:00:00Z" }));
    record.schemaVersion = 34;
    record.phases["1"] = { sessionIds: ["existing-session"], repositories: {}, finishedByPerson: false };
    const before = structuredClone(record.phases);
    expect(migrateRecord(record)).toMatchObject({ schemaVersion: SCHEMA_VERSION, phases: before });
    expect(record.settings).not.toHaveProperty("phasesRun");
  });

  it("opens a schema 34 PRD that has never started in One at a time (AC-MODE-05)", () => {
    const saved = migrateRecord(schemaOne({}));
    saved.schemaVersion = 34;
    const migrated = migrateRecord(saved);
    expect(migrated).toMatchObject({ schemaVersion: SCHEMA_VERSION, phases: {} });
    expect(migrated).not.toHaveProperty("startedAt");
    expect(migrated.settings).not.toHaveProperty("phasesRun");
    expect(phasesRunOf(migrated.settings.phasesRun)).toEqual({ choice: "one_at_a_time" });
  });

  it("carries a run paused before the upgrade on as it was: version 1's one hold becomes the one entry of the holds, and a malformed one is refused (AC-MODE-05)", () => {
    const at = "2026-12-15T14:00:00Z";
    const hold = { target: { executionId: "e", activityId: "a", activityKey: "2b", sessionId: "s", providerSessionId: "s", attemptId: "t" }, operationId: "o", instructionId: "i", requestedAt: at, state: "released", observedAt: at, reason: "Paused.", releasedAt: at };
    const record = migrateRecord(schemaOne({ startedAt: at, executionId: "e" }));
    record.liveControl = { version: 1, revision: 4, takeover: hold } as never;
    expect(migrateRecord(record).liveControl).toEqual({ version: 2, revision: 4, holds: { "2b": hold } });
    // Read again, version 2 is kept as it is.
    expect(migrateRecord(record).liveControl).toEqual({ version: 2, revision: 4, holds: { "2b": hold } });
    // Paused part way at the upgrade: a pending hold carries on pending.
    record.liveControl = { version: 1, revision: 2, takeover: { ...hold, state: "pending", releasedAt: undefined } } as never;
    expect(migrateRecord(record).liveControl).toMatchObject({ version: 2, holds: { "2b": { state: "pending" } } });
    for (const malformed of [{ version: 2, revision: 1, holds: { "3": hold } }, { version: 1, revision: 1, takeover: { ...hold, target: { ...hold.target, executionId: "another" } } }, { version: 1, revision: 1, takeover: { operationId: "o" } }]) {
      record.liveControl = malformed as never;
      expect(() => migrateRecord(record)).toThrow("Malformed takeover authority; no effects authorized.");
    }
  });

  it("retires legacy spending permission while retaining launch evidence and the execution", () => {
    const old = migrateRecord(schemaOne({}));
    old.schemaVersion = 29;
    const billing = old.billing!;
    billing.approval = { executionId: old.executionId!, contextFingerprint: "a".repeat(64), approvedAt: "2026-10-01", contractVersion: "legacy" };
    billing.lastLaunch = { claude_code: { agentId: "claude_code", route: "metered", approved: true, sources: [], diagnostics: [], observedAt: "2026-10-01" } };
    const migrated = migrateRecord(old);
    expect(migrated.billing?.approval).toBeUndefined();
    expect(migrated.billing?.spending?.decisions ?? []).toEqual([]);
    expect(migrated.billing?.lastLaunch?.claude_code).toMatchObject({ approved: true, route: "metered" });
    expect(migrated.executionId).toBe(billing.executionId);
  });

  it("gives a schema 26 record, written before model tiers, each activity's model choices (Kiln Phase Model Tiers AC-KEEP-02)", () => {
    const record = { ...schemaOne({}), schemaVersion: 2, repositories: [] } as PrdRecord;
    const legacySettings = JSON.parse(JSON.stringify(record.settings)) as PrdRecord["settings"];
    migrateRecord(record);
    const twentySix = { ...JSON.parse(JSON.stringify(record)), schemaVersion: 26 } as PrdRecord;
    twentySix.settings = { ...record.settings, ...legacySettings } as PrdRecord["settings"];
    delete (twentySix.settings as Partial<PrdRecord["settings"]>).modelChoices;
    migrateRecord(twentySix);
    expect(twentySix.schemaVersion).toBe(SCHEMA_VERSION);
    expect(twentySix.settings.modelChoices).toEqual({ phases: {}, kept: { agentId: "claude_code", model: "opus", effort: "high" } });
    for (const retired of ["model", "effort", "agentId", "agentChoices", "selectionGeneration"]) expect(twentySix.settings).not.toHaveProperty(retired);
  });

  it("copies a schema 27 record's Audits entry into the Preflight and Pull request entries, a choice or Use the default alike (Kiln Model Modes AC-CARRY-01; AC-SPLIT-03)", () => {
    const schema27 = (modelChoices: PrdRecord["settings"]["modelChoices"]) => {
      const record = { ...schemaOne({}), schemaVersion: 2, repositories: [] } as PrdRecord;
      migrateRecord(record);
      return migrateRecord({ ...JSON.parse(JSON.stringify(record)), schemaVersion: 27, settings: { ...record.settings, modelChoices } } as PrdRecord);
    };
    const audits = { agentId: "codex" as const, model: "gpt-6.2-sol", effort: "high" };
    // An Audits choice changed for one PRD is kept for its audits, and for its preflight, pull request, merge and push sessions.
    const changed = schema27({ phases: { "2": { agentId: "claude_code", model: "sonnet", effort: "low" } }, audits });
    expect(changed.schemaVersion).toBe(SCHEMA_VERSION);
    expect(changed.settings.modelChoices).toEqual({ phases: { "2": { agentId: "claude_code", model: "sonnet", effort: "low" } }, audits, preflight: audits, pullRequest: audits });
    expect(changed.settings.modelChoices.preflight).not.toBe(changed.settings.modelChoices.audits);
    expect(changed.settings.modelChoices.pullRequest).not.toBe(changed.settings.modelChoices.preflight);
    expect(schema27({ phases: {}, audits: "default", kept: { agentId: "claude_code", model: "opus", effort: "high" } }).settings.modelChoices).toEqual({ phases: {}, audits: "default", preflight: "default", pullRequest: "default", kept: { agentId: "claude_code", model: "opus", effort: "high" } });
    // With no Audits entry there is nothing to copy: both follow their rows, or the kept choice.
    expect(schema27({ phases: {} }).settings.modelChoices).toEqual({ phases: {} });
  });

  it("splits a schema 30 record's Preflight and pull request entry into both entries, a choice or Use the default alike (AC-SPLIT-03)", () => {
    const schema30 = (modelChoices: unknown) => {
      const record = { ...schemaOne({}), schemaVersion: 2, repositories: [] } as PrdRecord;
      migrateRecord(record);
      return migrateRecord({ ...JSON.parse(JSON.stringify(record)), schemaVersion: 30, settings: { ...record.settings, modelChoices } } as PrdRecord);
    };
    const shared = { agentId: "claude_code" as const, model: "sonnet", effort: "low" };
    const audits = { agentId: "codex" as const, model: "gpt-6.2-sol", effort: "high" };
    const changed = schema30({ phases: {}, audits, preflightPr: shared });
    expect(changed.schemaVersion).toBe(SCHEMA_VERSION);
    expect(changed.settings.modelChoices).toEqual({ phases: {}, audits, preflight: shared, pullRequest: shared });
    expect(schema30({ phases: {}, preflightPr: "default" }).settings.modelChoices).toEqual({ phases: {}, preflight: "default", pullRequest: "default" });
    // A schema 30 record with an Audits entry and no shared entry had the person's choices already: nothing is copied.
    expect(schema30({ phases: {}, audits }).settings.modelChoices).toEqual({ phases: {}, audits });
  });

  it("leaves a current record's Preflight and Pull request entries as the person set them", () => {
    const record = { ...schemaOne({}), schemaVersion: 2, repositories: [] } as PrdRecord;
    migrateRecord(record);
    const own = { agentId: "claude_code" as const, model: "sonnet", effort: "low" };
    record.settings.modelChoices = { phases: {}, audits: { agentId: "codex", model: "gpt-6.2-sol", effort: "high" }, preflight: own, pullRequest: "default" };
    expect(migrateRecord(record).settings.modelChoices).toMatchObject({ preflight: own, pullRequest: "default" });
    record.settings.modelChoices = { phases: {}, audits: { agentId: "codex", model: "gpt-6.2-sol", effort: "high" } };
    expect(migrateRecord(record).settings.modelChoices).toEqual({ phases: {}, audits: { agentId: "codex", model: "gpt-6.2-sol", effort: "high" } });
    record.settings.modelChoices = { phases: {}, preflight: { agentId: "claude_code", model: "" } as never };
    expect(() => migrateRecord(record)).toThrow("Malformed Preflight model choice.");
    record.settings.modelChoices = { phases: {}, pullRequest: { agentId: "claude_code", model: "" } as never };
    expect(() => migrateRecord(record)).toThrow("Malformed Pull request model choice.");
  });

  it("reads a v1 record as schema 3 with Resume after a usage limit on, and keeps a schema 3 record's own choice (AC-AUTO-04)", () => {
    expect(migrateRecord(schemaOne({})).settings.resumeAfterUsageLimit).toBe(true);
    const three = migrateRecord(schemaOne({}));
    three.settings.resumeAfterUsageLimit = false;
    expect(migrateRecord(three).settings.resumeAfterUsageLimit).toBe(false);
  });
});

describe("retired workspace confirmations", () => {
  it("discards legacy confirmations without changing independent phase facts", () => {
    const phase = { sessionIds: ["s1"], finishedByPerson: false, stop: { kind: "done_check", at: "t", checkedAt: "t", checks: [] } };
    expect(migrateRecord(schemaOne({ phases: { "1": { ...phase } } })).phases["1"]!.outsideConfirmations).toBeUndefined();
    const two = migrateRecord(schemaOne({ phases: { "1": { ...phase } } }));
    delete (two.phases["1"] as Partial<typeof two.phases["1"]>).outsideConfirmations;
    expect(migrateRecord(two).phases["1"]!.outsideConfirmations).toBeUndefined();
    // Recorded confirmations are also retired.
    two.phases["1"]!.outsideConfirmations = [{ at: "2026-10-17T17:30:00Z" }];
    expect(migrateRecord(two).phases["1"]!.outsideConfirmations).toBeUndefined();
  });
});

it("validates durable control fields without inventing prior effects", () => {
  const old = migrateRecord(schemaOne({})); old.schemaVersion = 9;
  const current = migrateRecord(structuredClone(old));
  expect(current.schemaVersion).toBe(SCHEMA_VERSION); expect(current.controlApplied).toBeUndefined();
  expect(current.controlRevision).toBeUndefined();
  expect(() => migrateRecord({ ...current, controlRevision: -1 })).toThrow(/control metadata/);
  expect(() => migrateRecord({ ...current, controlFingerprint: "truncated" })).toThrow(/control metadata/);
});

describe("schema 20: the saved plan's read time (missing worktree recovery, Data Models)", () => {
  it("leaves planReadAt unset when a schema 19 record is read, and refuses a malformed one", () => {
    const nineteen = migrateRecord(schemaOne({}));
    nineteen.schemaVersion = 19;
    const twenty = migrateRecord(nineteen);
    expect(twenty.schemaVersion).toBe(SCHEMA_VERSION);
    expect(twenty).not.toHaveProperty("planReadAt");
    expect(() => migrateRecord({ ...twenty, planReadAt: "yesterday-ish" })).toThrow(/plan read time/);
  });
});

describe("schema 21: stop rows that report why a phase stopped (run restart AC-CASE-03, Data Models)", () => {
  it("marks a saved stop's and billing hold's reason rows by name, and leaves completion rows unmarked", () => {
    const twenty = migrateRecord(schemaOne({ phases: { "1": { sessionIds: ["s1"], finishedByPerson: false, repositories: {}, stop: { kind: "not_resumable", at: "2026-11-11T21:33:00Z", checkedAt: "2026-11-11T21:33:00Z", checks: [{ name: "Claude recovery", passed: false, facts: ["The saved conversation has no usable history."] }, { name: "Phase doc closed", passed: false, facts: ["phase-1.md has no Closed line"] }] } } } }));
    twenty.schemaVersion = 20;
    const migrated = migrateRecord(twenty);
    expect(migrated.schemaVersion).toBe(SCHEMA_VERSION);
    expect(migrated.phases["1"]!.stop!.checks.map(check => [check.name, check.reason ?? false])).toEqual([["Claude recovery", true], ["Phase doc closed", false]]);
  });
});

describe("schema 19: completion waivers (waivers technical design, Upgrade)", () => {
  it("gives a saved stop a finished stop-origin run, so Mark complete waits for a fresh recheck", () => {
    const eighteen = migrateRecord(schemaOne({ phases: { "3": { sessionIds: ["s1"], finishedByPerson: false, repositories: {}, stop: { kind: "done_check", at: "2026-11-01T23:12:40Z", checkedAt: "2026-11-01T23:12:40Z", checks: [{ name: "Pushed", passed: false, facts: ["4c1a9e0 isn't on origin yet"] }] } } } }));
    eighteen.schemaVersion = 18; delete eighteen.phases["3"]!.stop!.run;
    const nineteen = migrateRecord(eighteen);
    expect(nineteen.schemaVersion).toBe(SCHEMA_VERSION);
    expect(nineteen.phases["3"]!.stop!.run).toMatchObject({ at: "2026-11-01T23:12:40Z", origin: "stop", finished: true });
    // Saved rows without items keep displaying as before.
    expect(nineteen.phases["3"]!.stop!.checks[0]).toEqual({ name: "Pushed", passed: false, facts: ["4c1a9e0 isn't on origin yet"] });
  });

  it("refuses a malformed waiver record rather than reading waivers it cannot trust", () => {
    const record = migrateRecord(schemaOne({}));
    expect(() => migrateRecord({ ...record, waivers: [{ waiverId: "w" }] as never })).toThrow(/waiver/);
  });
});

describe("schema 22: audit loop limits (Kiln Audit Loop Limits AC-LOOP-07)", () => {
  it("gives a record from before the limits the defaults, started or not", () => {
    const notStarted = migrateRecord(schemaOne({}));
    notStarted.schemaVersion = 21; delete notStarted.settings.auditLoops;
    expect(migrateRecord(notStarted).settings.auditLoops).toEqual({ deliveryLimit: 4, testLimit: 4 });
    const started = migrateRecord(schemaOne({ startedAt: "2026-11-01T10:00:00Z", setupCompletedAt: "2026-11-01T10:00:00Z" }));
    started.schemaVersion = 21; delete started.settings.auditLoops; delete started.auditLoops;
    const migrated = migrateRecord(started);
    expect(migrated.settings.auditLoops).toEqual({ deliveryLimit: 4, testLimit: 4 });
    expect(migrated.auditLoops).toEqual({ epochs: [{ kind: "delivery", at: "2026-11-01T10:00:00Z", cause: "start", loopsBefore: 0 }, { kind: "test", at: "2026-11-01T10:00:00Z", cause: "start", loopsBefore: 0 }], loops: [] });
    expect(migrated.schemaVersion).toBe(SCHEMA_VERSION);
  });

  it("refuses malformed loop settings rather than clamping them, and reads a limit of 0 (Kiln Optional Implementation Steps AC-ZERO-01)", () => {
    const record = migrateRecord(schemaOne({}));
    record.settings.auditLoops = { deliveryLimit: -1, testLimit: 3 };
    expect(() => migrateRecord(record)).toThrow("Malformed audit loop settings.");
    record.settings.auditLoops = { deliveryLimit: 0, testLimit: 3 };
    expect(migrateRecord(record).settings.auditLoops).toEqual({ deliveryLimit: 0, testLimit: 3 });
  });

  it("reads Auto merge when done and its decision as optional, and refuses either malformed (Kiln After Delivery AC-MERGE-10, AC-MERGE-11)", () => {
    const record = migrateRecord(schemaOne({}));
    expect(record.settings.autoMerge).toBeUndefined();
    (record.settings as { autoMerge?: unknown }).autoMerge = "on";
    expect(() => migrateRecord(record)).toThrow("Malformed Auto merge when done setting.");
    record.settings.autoMerge = true;
    record.afterDelivery = { pullRequests: [], autoMerge: { at: "2026-12-19T10:00:00.000Z", outcome: "maybe" as "held" } };
    expect(() => migrateRecord(record)).toThrow("Malformed auto merge decision.");
    record.afterDelivery.autoMerge = { at: "2026-12-19T10:00:00.000Z", outcome: "refused", reason: "GitHub couldn't be read." };
    expect(migrateRecord(record).afterDelivery?.autoMerge).toEqual({ at: "2026-12-19T10:00:00.000Z", outcome: "refused", reason: "GitHub couldn't be read." });
  });
});

describe("schema 24: a loop is one run of an audit (Kiln Deliver When Audit Loops Run Out, \"Upgrade\")", () => {
  const at = "2026-11-10T10:00:00.000Z";
  const activity = (id: string, sequence: number, kind: "delivery_audit" | "test_audit", continuationIndex: number, sessionIds: string[]) => ({ activityId: id, sequence, kind, round: 1, continuationIndex, createdAt: `2026-11-10T1${sequence}:00:00.000Z`, sessionIds, reportPath: `r-${id}.json`, snapshots: [], attempts: [] });
  /** A record Kiln 1.3.0 saved: its third setting, acceptances, an `allowed` epoch and loops counted as the work on findings. */
  function released(extra: Record<string, unknown> = {}): PrdRecord {
    const record = migrateRecord(schemaOne({ startedAt: at, setupCompletedAt: at }));
    record.schemaVersion = 23;
    (record.settings as unknown as Record<string, unknown>).auditLoops = { deliveryLimit: 2, testLimit: 5, afterLastTest: "deliver_unless_serious", afterLastTestSource: { kind: "person", at, where: "documents_found" } };
    (record as unknown as Record<string, unknown>).auditLoops = {
      epochs: [{ kind: "delivery", at, cause: "start", loopsBefore: 0 }, { kind: "test", at, cause: "start", loopsBefore: 0 }, { kind: "delivery", at: "2026-11-10T15:00:00.000Z", cause: "allowed", limit: 2, heldAuditKey: "audit-d2", loopsBefore: 1 }],
      loops: [{ kind: "delivery", number: 1, limitAtStart: 1, last: true, startedAt: at, sourceAuditId: "d1", activityKeys: ["2"] }],
      acceptances: [{ at, via: "browser", heldAuditKey: "audit-t1", sentence: "I accept the remaining Weak rows.", items: [] }],
      itemsListedStops: ["audit-t1"],
    };
    record.completionAudits = { revision: 4, policy: "required", evidence: [], activities: [
      activity("d1", 1, "delivery_audit", 1, ["s1"]),
      // Settled with no session: completed at once under a waived readiness problem, never a loop.
      activity("d2", 2, "delivery_audit", 1, []),
      activity("t1", 3, "test_audit", 1, ["s2"]),
      // A session of test fixes is never a loop.
      activity("t2", 4, "test_audit", 2, ["s3"]),
      // Allocated, not settled and not yet launched: counted, as Kiln counts it at allocation.
      activity("d3", 5, "delivery_audit", 1, []),
    ] } as unknown as NonNullable<PrdRecord["completionAudits"]>;
    record.phases = { "audit-d1": { sessionIds: ["s1"], finishedByPerson: false, repositories: {}, doneAt: at }, "audit-d2": { sessionIds: [], finishedByPerson: false, repositories: {}, doneAt: at }, "audit-t1": { sessionIds: ["s2"], finishedByPerson: false, repositories: {}, doneAt: at }, "audit-t2": { sessionIds: ["s3"], finishedByPerson: false, repositories: {}, doneAt: at }, "audit-d3": { sessionIds: [], finishedByPerson: false, repositories: {} } } as PrdRecord["phases"];
    return Object.assign(record, extra);
  }

  it("keeps the limits as recorded, drops the third setting, and rebuilds the loops as audit runs with only start epochs", () => {
    const migrated = migrateRecord(released());
    expect(migrated.schemaVersion).toBe(SCHEMA_VERSION);
    expect(migrated.settings.auditLoops).toEqual({ deliveryLimit: 2, testLimit: 5 });
    expect(migrated.auditLoops).toEqual({
      epochs: [{ kind: "delivery", at, cause: "start", loopsBefore: 0 }, { kind: "test", at, cause: "start", loopsBefore: 0 }],
      loops: [
        { kind: "delivery", number: 1, startedAt: "2026-11-10T11:00:00.000Z", activityKey: "audit-d1" },
        { kind: "test", number: 1, startedAt: "2026-11-10T13:00:00.000Z", activityKey: "audit-t1" },
        { kind: "delivery", number: 2, startedAt: "2026-11-10T15:00:00.000Z", activityKey: "audit-d3" },
      ],
    });
  });

  it("holds the limits from the pull request session's activity, or from completion, and not before either", () => {
    expect(migrateRecord(released()).auditLoops!.atPullRequest).toBeUndefined();
    const atPr = released({ activities: [{ activityId: "pr-1", sequence: 6, kind: "final_delivery", key: "pr", createdAt: "2026-11-10T18:00:00.000Z" }] });
    atPr.phases.pr = { sessionIds: ["s9"], finishedByPerson: false, repositories: {} };
    expect(migrateRecord(atPr).auditLoops!.atPullRequest).toEqual({ at: "2026-11-10T18:00:00.000Z", deliveryLimit: 2, testLimit: 5 });
    const complete = released({ completedAt: "2026-11-10T20:00:00.000Z" });
    expect(migrateRecord(complete).auditLoops!.atPullRequest).toEqual({ at: "2026-11-10T20:00:00.000Z", deliveryLimit: 2, testLimit: 5 });
  });

  it("gives a started record with no ledger one by the same count, and a record not started none", () => {
    const none = released(); delete none.auditLoops;
    expect(migrateRecord(none).auditLoops!.loops.map(loop => loop.activityKey)).toEqual(["audit-d1", "audit-t1", "audit-d3"]);
    const fresh = migrateRecord(schemaOne({})); fresh.schemaVersion = 23;
    (fresh.settings as unknown as Record<string, unknown>).auditLoops = { deliveryLimit: 3, testLimit: 3, afterLastTest: "stop_and_ask" };
    const migrated = migrateRecord(fresh);
    expect(migrated.settings.auditLoops).toEqual({ deliveryLimit: 3, testLimit: 3 });
    expect(migrated.auditLoops).toBeUndefined();
  });

  it("marks every audit Kiln 1.3.0 marked complete itemsUnread, accepted first or not, and no other", () => {
    const record = released();
    const [d1, d2, t1] = record.completionAudits!.activities;
    d1!.acceptedResult = "accepted-d1"; d1!.waivedResult = "waived-d1";
    d2!.waivedResult = "waived-d2";
    t1!.acceptedResult = "accepted-t1";
    const audits = migrateRecord(record).completionAudits!.activities;
    expect(audits.map(audit => audit.itemsUnread ?? false)).toEqual([true, true, false, false, false]);
  });

  it("still loads a stored loop_limit stop", () => {
    const stopped = released();
    stopped.phases["audit-d3"]!.stop = { kind: "loop_limit", at, checks: [], checkedAt: at, loop: { kind: "delivery", reason: "phases_added", heldAuditKey: "audit-d3" } };
    expect(migrateRecord(stopped).phases["audit-d3"]!.stop).toMatchObject({ kind: "loop_limit" });
  });
});

describe("schema 23: the build preflight's state (build preflight \"Upgrade\")", () => {
  it("migrates a schema 22 record with no preflight state, so its preflight is not settled, and refuses malformed preflight state", () => {
    const old = migrateRecord(schemaOne({}));
    old.schemaVersion = 22;
    const migrated = migrateRecord(old);
    expect(migrated.schemaVersion).toBe(SCHEMA_VERSION);
    expect(migrated.preflight).toBeUndefined();
    expect(preflightSettled(migrated)).toBe(false);
    expect(() => migrateRecord({ ...migrated, preflight: { activities: [{ activityId: "a", sequence: 1, createdAt: "2026-11-15T10:00:00Z", trigger: "sometime" }] } } as unknown as PrdRecord)).toThrow(/preflight/);
    expect(() => migrateRecord({ ...migrated, preflight: { due: { trigger: "start", at: "now" }, activities: [] } } as unknown as PrdRecord)).toThrow(/preflight/);
  });

  it("refuses a record from a newer schema under the existing rule", () => {
    const newer = migrateRecord(schemaOne({}));
    newer.schemaVersion = SCHEMA_VERSION + 1;
    expect(() => migrateRecord(newer)).toThrow(/newer|Update Kiln/);
  });
});

describe("schema 25: the delivery reading and the carried-finished set (Kiln After Delivery \"Data Models and Upgrade\")", () => {
  it("drops a check saved under the old rules, so no stale reconciliation or waiting panel renders before the first new check", () => {
    for (const status of ["blocked", "awaiting_merge"] as const) {
      const old = migrateRecord(schemaOne({}));
      old.schemaVersion = 24;
      old.completedAt = "2026-10-01T12:00:00Z";
      old.completedPlanCheck = { status, attemptedAt: "2026-11-20T01:00:00Z", errors: [] };
      const migrated = migrateRecord(old);
      expect(migrated.schemaVersion).toBe(SCHEMA_VERSION);
      expect(migrated.completedPlanCheck).toBeUndefined();
      expect(migrated.afterDelivery).toBeUndefined();
      expect(migrated.continuationBaselineId).toBeUndefined();
    }
  });
  it("keeps a current record's check and refuses a malformed continuation baseline reference", () => {
    const current = migrateRecord(schemaOne({}));
    current.completedPlanCheck = { status: "unchanged", attemptedAt: "2026-11-20T01:00:00Z", errors: [] };
    expect(migrateRecord(current).completedPlanCheck?.status).toBe("unchanged");
    current.continuationBaselineId = "not-a-digest";
    expect(() => migrateRecord(current)).toThrow("Malformed continuation baseline reference.");
  });
});

describe("schema 26: names that work everywhere (find repositories anywhere \"Data Models\")", () => {
  it("reads a schema 25 record as schema 26 with every entry as it was: each was named by folder, so its name is its short name", () => {
    const record = migrateRecord(schemaOne({ startedAt: "2026-11-20T10:00:00.000Z", setupCompletedAt: "2026-11-20T10:00:00.000Z" }));
    record.schemaVersion = 25;
    record.repositories.push({ name: "storefront", kind: "named", mainCheckoutPath: "/home/a/acme/storefront", github: "acme/storefront", baseBranch: "develop", worktreePath: "~/acme/.worktrees/x/storefront", setupCompletedAt: "2026-11-20T10:00:00.000Z" });
    const before = structuredClone(record.repositories);
    const migrated = migrateRecord(record);
    expect(migrated.schemaVersion).toBe(SCHEMA_VERSION);
    expect(migrated.repositories).toEqual(before);
    expect(migrated.repositories.some((entry) => entry.shortName !== undefined)).toBe(false);
  });
});

describe("schema 36: the person's defaults (Kiln Follow Your Run UI \"Data Models\")", () => {
  const from35 = (settings: Partial<PrdRecord["settings"]>, more: Partial<PrdRecord> = {}) => {
    const record = migrateRecord(schemaOne({}));
    Object.assign(record.settings, settings);
    return migrateRecord({ ...record, ...more, schemaVersion: 35 } as PrdRecord);
  };

  it("counts each setting that differs from what Kiln ships as changed on that PRD, which keeps its settings until it starts", () => {
    const own = from35({ resumeAfterUsageLimit: false, phasesRun: { max: 3 } });
    expect(own).toMatchObject({ schemaVersion: SCHEMA_VERSION, ownSettings: true, settingsChangedHere: ["phases_at_once", "resume_after_usage_limit"], settings: { resumeAfterUsageLimit: false, phasesRun: { max: 3 } } });
    const started = from35({ resumeAfterUsageLimit: false }, { startedAt: "2026-11-20T10:00:00.000Z" });
    expect(started.settingsChangedHere).toEqual(["resume_after_usage_limit"]);
    expect(started).not.toHaveProperty("ownSettings");
  });

  it("leaves a PRD on what Kiln ships following the defaults, one with only an audit skipped included", () => {
    for (const settings of [{}, { auditLoops: { deliveryLimit: 0, testLimit: 4 } }, { autoMerge: true }]) {
      const record = from35(settings);
      expect(record).not.toHaveProperty("ownSettings");
      expect(record).not.toHaveProperty("settingsChangedHere");
    }
  });

  it("refuses a mark or a list it can't read", () => {
    const record = migrateRecord(schemaOne({}));
    expect(() => migrateRecord({ ...record, settingsChangedHere: ["pull_request"] } as unknown as PrdRecord)).toThrow("Malformed settings of this PRD.");
    expect(() => migrateRecord({ ...record, ownSettings: "yes" } as unknown as PrdRecord)).toThrow("Malformed settings of this PRD.");
    expect(() => migrateRecord({ ...record, savingSettingsOver: 3 } as unknown as PrdRecord)).toThrow("Malformed settings of this PRD.");
    expect(() => migrateRecord({ ...record, modelRowsOver: { rows: { standard: {} } } } as unknown as PrdRecord)).toThrow("Malformed choices");
  });
});

describe("a name saved with its document's label (Kiln Requirements Stages design, \"The title before the draft\")", () => {
  const saved = (kind: string) => {
    const record = migrateRecord(schemaOne({}));
    record.origin = { kind, path: "source-material/order-changes", title: "Order Changes: Business Intent", files: [], commit: "c", committedAt: "2026-12-21T10:00:00Z" } as unknown as NonNullable<PrdRecord["origin"]>;
    record.featureName = "Order Changes: Business Intent";
    return migrateRecord(record);
  };
  it.each(["brief", "intake"])("is read as the name alone for a run from source material (%s)", (kind) => {
    expect(saved(kind)).toMatchObject({ featureName: "Order Changes", origin: { title: "Order Changes" } });
  });
  it("leaves a name taken from the PRD whole, whatever its title ends in", () => {
    const record = saved("brief");
    record.featureName = "Board Report: Brief";
    expect(migrateRecord(record).featureName).toBe("Board Report: Brief");
  });
  it("is left as it is for a run from a PRD, whose heading is its own title", () => {
    expect(saved("prd")).toMatchObject({ featureName: "Order Changes: Business Intent", origin: { title: "Order Changes: Business Intent" } });
  });
});
