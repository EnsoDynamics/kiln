// A continuation's model choices (Kiln Phase Model Tiers AC-KEEP-02, KEEP-003): the new execution's
// settings drop a kept choice equal to Kiln's current default and keep every other choice.

import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Receipt } from "../control/commands.js";
import { newPrdRecord } from "../state/new-record.js";
import type { ModelChoices } from "../state/records.js";
import { retainContinuationProposal, type ContinuationProposal } from "./continuation-readiness.js";
import { newAcceptance } from "./continuation-setup.js";
import { readAcceptance, writeAcceptance } from "./continuation-state.js";

let dir: string;
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), "kiln-continue-models-")); });
afterEach(() => rmSync(dir, { recursive: true, force: true }));

function acceptance(modelChoices: ModelChoices) {
  const record = newPrdRecord({ mainCheckoutPath: join(dir, "acme-shop"), repositoryName: "acme-shop", github: "acme/acme-shop", prdDirectoryFromRoot: "docs/prds/customer-returns", featureName: "Customer returns", settings: { workspaceFolder: join(dir, ".worktrees", "customer-returns"), worktreePath: join(dir, ".worktrees", "customer-returns", "acme-shop"), featureBranch: "feature/customer-returns", baseBranch: "develop", bases: {}, keepAwake: true, resumeAfterUsageLimit: true, modelChoices } });
  record.startedAt = "2026-10-01T10:00:00.000Z"; record.completedAt = "2026-10-01T12:00:00.000Z";
  const body = { formatVersion: 1, completedExecutionId: record.executionId, repositories: [{ name: "acme-shop", path: join(dir, "acme-shop"), identity: "acme/acme-shop", baseBranch: "develop", baseRevision: "a".repeat(40) }] };
  const proposal = { id: createHash("sha256").update(JSON.stringify(body)).digest("hex"), ...body } as unknown as ContinuationProposal;
  // Kiln checks the state root, two folders above a PRD's state directory, so it sits inside the private temporary folder, not a shared one.
  const stateDirectory = join(dir, "state", "customer-returns");
  mkdirSync(stateDirectory, { recursive: true, mode: 0o700 });
  retainContinuationProposal(stateDirectory, proposal);
  const written = newAcceptance(record, stateDirectory, proposal, "c".repeat(64), { id: "r1", command_id: "cmd-1" } as Receipt, "2026-11-01T10:00:00.000Z");
  // An acceptance written from now on says its settings hold the Preflight and Pull request entries (AC-SPLIT-03).
  expect(written.formatVersion).toBe(4);
  return { written, stateDirectory };
}

const accepted = (modelChoices: ModelChoices) => acceptance(modelChoices).written.settings.modelChoices;

describe("continuing a finished PRD", () => {
  it("drops a kept choice equal to Kiln's current default, so the added phases take their tiers", () => {
    expect(accepted({ phases: { "2": "default" }, kept: { agentId: "claude_code", model: "opus", effort: "medium" } })).toEqual({ phases: { "2": "default" } });
    expect(accepted({ phases: {}, kept: { agentId: "codex", model: "gpt-6.1-sol", effort: "high" } })).toEqual({ phases: {} });
  });

  it("keeps any other kept choice, marked Changed by you on each added phase, and every entry as it is", () => {
    expect(accepted({ phases: {}, audits: { agentId: "claude_code", model: "sonnet", effort: "low" }, kept: { agentId: "claude_code", model: "opus", effort: "high" } }))
      .toEqual({ phases: {}, audits: { agentId: "claude_code", model: "sonnet", effort: "low" }, kept: { agentId: "claude_code", model: "opus", effort: "high" } });
  });

  it("retains every parameter of an explicit Grok Build choice across continuation", () => {
    const choice = { agentId: "cursor" as const, model: "claude-opus-4-8", parameters: { context: "1m", fast: false } };
    expect(accepted({ phases: { "2": choice }, kept: choice })).toEqual({ phases: { "2": choice }, kept: choice });
  });

  it("carries the Preflight and Pull request entries forward with the others (AC-SPLIT-03)", () => {
    const preflight = { agentId: "codex" as const, model: "gpt-6.2-sol", effort: "medium" };
    expect(accepted({ phases: {}, audits: "default", preflight, pullRequest: "default" })).toEqual({ phases: {}, audits: "default", preflight, pullRequest: "default" });
  });

  it("splits the Preflight and pull request entry of an acceptance saved before the split into both entries as it reads (AC-SPLIT-03)", () => {
    const { written, stateDirectory } = acceptance({ phases: {} });
    const shared = { agentId: "codex" as const, model: "gpt-6.2-sol", effort: "low" };
    for (const formatVersion of [2, 3] as const) {
      writeAcceptance(stateDirectory, { ...written, formatVersion, settings: { ...written.settings, modelChoices: { phases: {}, preflightPr: shared } as unknown as ModelChoices } });
      expect(readAcceptance(stateDirectory, written.id).settings.modelChoices, `format ${formatVersion}`).toEqual({ phases: {}, preflight: shared, pullRequest: shared });
    }
    // One saved before the shared entry existed gets the Audits entry copied into both.
    writeAcceptance(stateDirectory, { ...written, formatVersion: 1, settings: { ...written.settings, modelChoices: { phases: {}, audits: "default" } } });
    expect(readAcceptance(stateDirectory, written.id).settings.modelChoices).toEqual({ phases: {}, audits: "default", preflight: "default", pullRequest: "default" });
    writeAcceptance(stateDirectory, { ...written, formatVersion: 5 as never });
    expect(() => readAcceptance(stateDirectory, written.id)).toThrow("requires a newer Kiln");
  });
});
