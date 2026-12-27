// The plan read the home screen starts when it opens (Kiln Requirements Stages AC-PLAN-03): with
// no engine, it reads the installed method's plan once on a subscription route and keeps it, and
// never starts on a metered route. Stand-in Claude Code, a real method skill file, real plan file.

import { chmodSync, existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, expect, it } from "vitest";
import { createHarness, type Harness } from "../test-support/engine-harness.js";
import { methodOf, readPlanFile, updatePlanFile, type RequirementsPlan } from "../requirements/plan.js";
import { modelDefaultsPath } from "../models/model-defaults.js";
import { dirname } from "node:path";
import { writeModelDefaults, writeSettings } from "../test-support/model-choices.js";
import { installAgy, methodSkillFiles } from "../test-support/agy-stand-in.js";
import { METHOD_ENTRY_SKILL, METHOD_SKILLS } from "../agents/codex-metadata.js";
import { readPlanForHome } from "./home-plan.js";

let h: Harness | undefined;
afterEach(async () => { await h?.cleanup(); h = undefined; });

const plan = "```kiln-plan\n" + JSON.stringify({ kilnPlan: 1, stages: [{ skill: "prd-writing-standards", title: "Write the PRD", reaches: [] }, { skill: "phase-split", title: "Phase plan", reaches: ["requirements_finished"] }], reviewSkill: { skill: "stakeholder-review-package", title: "Stakeholder review" } }) + "\n```";

/** A built PRD's harness, whose engine reads no plan, with the method installed for Claude Code. */
async function harness(): Promise<Harness> {
  const one = await createHarness({ planSessions: [{ actions: [{ result: plan }, { exit: 0 }] }], sessions: [] });
  const skill = join(one.sandbox.root, "claude-config", "skills", "using-the-enso-method");
  mkdirSync(skill, { recursive: true });
  writeFileSync(join(skill, "SKILL.md"), "---\nname: using-the-enso-method\n---\n# Test method\n");
  return one;
}

const read = (harness: Harness) => readPlanForHome({ repository: harness.repository, tools: { claude: harness.tools.claude }, env: harness.env, homeState: mkdtempSync(join(harness.sandbox.root, "home-")), signal: new AbortController().signal });

it("reads the plan once when the home screen opens, then keeps it (AC-PLAN-03)", async () => {
  h = await harness();
  expect((await read(h)).outcome).toBe("read");
  const file = readPlanFile(dirname(modelDefaultsPath(h.env)));
  expect(Object.values(file.plans.claude_code ?? {})[0]?.stages.map(stage => stage.skill)).toEqual(["prd-writing-standards", "phase-split"]);
  expect((await read(h)).outcome).toBe("known");
  expect(h.planReadCalls()).toHaveLength(1);
});

it("never waits on an installed Antigravity CLI that no choice names (Kiln Antigravity CLI AC-CHOOSE-07)", async () => {
  h = await harness();
  // A stand-in `agy` that marks being run and never answers.
  const agy = join(h.sandbox.root, "agy");
  const ran = join(h.sandbox.root, "agy-ran");
  writeFileSync(agy, `#!/bin/sh\ntouch "${ran}"\nsleep 600\n`);
  chmodSync(agy, 0o755);
  const result = await readPlanForHome({ repository: h.repository, tools: { claude: h.tools.claude, antigravity: agy }, env: h.env, homeState: mkdtempSync(join(h.sandbox.root, "home-")), signal: new AbortController().signal });
  expect(result.outcome).toBe("read");
  expect(existsSync(ran)).toBe(false);
});

it("reads the plan on Antigravity CLI in always-approve mode where its terminal sandbox can't run (Kiln Antigravity CLI AC-RUN-02)", async () => {
  h = await harness();
  const agy = installAgy(h.sandbox.root, { facts: { noSandbox: "AppArmor restricts unprivileged user namespaces", skills: methodSkillFiles(h.sandbox.root, [...METHOD_SKILLS, METHOD_ENTRY_SKILL, "prd-writing-standards", "phase-split", "stakeholder-review-package"]) }, sessions: [{ turns: [[{ text: plan }]] }] });
  writeSettings(h.env, { rows: { requirements: { first: { agentId: "antigravity", family: "gemini-neon", effort: "high" } } } });
  const result = await readPlanForHome({ repository: h.repository, tools: { claude: h.tools.claude, antigravity: agy.executable }, env: { ...h.env, ...agy.env }, homeState: mkdtempSync(join(h.sandbox.root, "home-")), signal: new AbortController().signal });
  expect(result.outcome, JSON.stringify(result)).toBe("read");
  expect(agy.prompts()).toHaveLength(1);
  expect(agy.prompts()[0]).toMatchObject({ mode: "default", args: expect.arrayContaining(["--dangerously-skip-permissions"]) });
});

it("never starts the read on a metered route: it waits for a PRD's billing approval (AC-PLAN-03)", async () => {
  h = await harness();
  Object.assign(h.env, { KILN_STANDIN_API_ORG: "fixture-api-org", ANTHROPIC_API_KEY: "home-plan-canary" });
  expect(await read(h)).toEqual({ outcome: "metered", waitsForBilling: true, held: true });
  // With no organization to name, there is nothing a PRD could approve: the reason shows instead of a wait (AC-SPEND-02, AC-MODEL-06).
  delete h.env.KILN_STANDIN_API_ORG;
  expect(await read(h)).toEqual({ outcome: "failed", held: true, failure: expect.stringContaining("cannot identify the billing organization") });
  expect(h.planReadCalls()).toHaveLength(0);
  expect(readPlanFile(dirname(modelDefaultsPath(h.env))).failures.claude_code ?? {}).toEqual({});
});

it("gives the reason saved for the agent and method it read, never an older method's failure (AC-PLAN-05)", async () => {
  h = await harness();
  const root = dirname(modelDefaultsPath(h.env));
  const { fingerprint } = methodOf(join(h.sandbox.root, "claude-config", "skills", "using-the-enso-method", "SKILL.md"), h.env);
  updatePlanFile(root, file => { file.failures.claude_code = { "an-earlier-method": { reason: "The earlier method's read failed.", at: "2026-11-01T00:00:00Z" }, [fingerprint]: { reason: "This method's read failed.", at: "2026-11-27T00:00:00Z" } }; });
  expect(await read(h)).toEqual({ outcome: "failed", failure: "This method's read failed." });
  expect(h.planReadCalls()).toHaveLength(0);
});

it("reports a read that couldn't launch without saving it, so the next scan reads once it can (AC-PLAN-05)", async () => {
  h = await harness();
  const root = dirname(modelDefaultsPath(h.env));
  // The Requirements stages row names a family this account's model list doesn't offer.
  writeModelDefaults(h.env, { requirements: { first: { agentId: "claude_code", family: "mythos", effort: "high" } } });
  const held = await read(h);
  expect(held.outcome).toBe("failed");
  expect(held.failure).toContain("doesn't offer");
  expect(h.planReadCalls()).toHaveLength(0);
  expect(readPlanFile(root).failures).toEqual({});
  // Nothing was saved against the method, so a scan after the choice is fixed reads the plan.
  writeModelDefaults(h.env, { requirements: { first: { agentId: "claude_code", family: "fable", effort: "high" } } });
  expect((await read(h)).outcome).toBe("read");
  expect(h.planReadCalls()).toHaveLength(1);
});

// Catches a plan saved before Kiln read its display bindings never upgraded, so hand-run lines stay unknown, or upgraded on every scan,
// or an upgrade that replaces the rows a run already on this method holds its place against (Kiln Home Next Step).
it("reads a plan saved without display bindings once more for them, keeps the rows when that read fails or gives other stages, and never again after (Kiln Home Next Step)", async () => {
  const withEvidence = "```kiln-plan\n" + JSON.stringify({ kilnPlan: 1, evidence: 2, stages: [{ skill: "prd-writing-standards", title: "Write the PRD", reaches: [], done: [{ file: "{name}-prd.md" }], fact: "PRD draft recorded" }, { skill: "phase-split", title: "Phase plan", reaches: ["requirements_finished"] }], reviewSkill: { skill: "stakeholder-review-package", title: "Stakeholder review" } }) + "\n```";
  h = await createHarness({ planSessions: [{ actions: [{ result: withEvidence }, { exit: 0 }] }, { actions: [{ result: "No plan." }, { exit: 0 }] }, { actions: [{ result: withEvidence }, { exit: 0 }] }], sessions: [] });
  const skill = join(h.sandbox.root, "claude-config", "skills", "using-the-enso-method");
  mkdirSync(skill, { recursive: true });
  writeFileSync(join(skill, "SKILL.md"), "---\nname: using-the-enso-method\n---\n# Test method\n");
  const root = dirname(modelDefaultsPath(h.env));
  const { fingerprint, updatedAt } = methodOf(join(skill, "SKILL.md"), h.env);
  const saved: RequirementsPlan = { methodUpdatedAt: updatedAt, readAt: "2026-11-01T00:00:00Z", usedAt: new Date().toISOString(), stages: [{ skill: "prd-writing-standards", title: "Write the PRD", reaches: [] }, { skill: "phase-split", title: "Split into phases", reaches: ["requirements_finished"] }], reviewSkill: { skill: "stakeholder-review-package", title: "Stakeholder review" } };
  updatePlanFile(root, file => { file.plans.claude_code = { [fingerprint]: saved }; });
  // The standalone list never starts a read: it uses the rows it has.
  expect(await readPlanForHome({ repository: h.repository, tools: { claude: h.tools.claude }, env: h.env, homeState: mkdtempSync(join(h.sandbox.root, "home-")), signal: new AbortController().signal, knownOnly: true })).toMatchObject({ outcome: "known", plan: { stages: [{ skill: "prd-writing-standards" }, { skill: "phase-split" }] } });
  expect(h.planReadCalls()).toHaveLength(0);
  const upgraded = await read(h);
  // The bindings join the saved rows, whose titles stand.
  expect(upgraded).toMatchObject({ outcome: "read", plan: { stages: [{}, { title: "Split into phases" }], bindings: { version: 2, stages: [{ done: [{ file: "{name}-prd.md" }], fact: "PRD draft recorded" }, {}] } } });
  expect(readPlanFile(root).plans.claude_code?.[fingerprint]?.stages[1]?.title).toBe("Split into phases");
  expect(readPlanFile(root).plans.claude_code?.[fingerprint]?.bindings?.version).toBe(2);
  expect((await read(h)).outcome).toBe("known");
  expect(h.planReadCalls()).toHaveLength(1);

  // A saved plan whose upgrade read fails keeps its rows, with the reason saved, and isn't read again.
  updatePlanFile(root, file => { file.plans.claude_code = { [fingerprint]: saved }; });
  expect(await read(h)).toMatchObject({ outcome: "known", plan: { stages: [{ skill: "prd-writing-standards" }, { skill: "phase-split" }], bindingsFailure: { reason: expect.any(String) } } });
  expect(readPlanFile(root).failures.claude_code?.[fingerprint]).toBeUndefined();
  expect((await read(h)).outcome).toBe("known");
  expect(h.planReadCalls()).toHaveLength(2);

  // A read that gives other stages than the saved ones attaches nothing: the rows stand, with the reason saved.
  const other = { ...saved, stages: [saved.stages[0]!] };
  updatePlanFile(root, file => { file.plans.claude_code = { [fingerprint]: other }; });
  expect(await read(h)).toMatchObject({ outcome: "known", plan: { stages: [{ skill: "prd-writing-standards" }], bindingsFailure: { reason: "The plan read again for its evidence gave different stages." } } });
  expect(readPlanFile(root).plans.claude_code?.[fingerprint]?.stages).toHaveLength(1);
  expect(readPlanFile(root).plans.claude_code?.[fingerprint]?.bindings).toBeUndefined();
  expect(h.planReadCalls()).toHaveLength(3);
});
