// The plan read on Codex (Kiln Requirements Stages, "Reading it"; the Codex support design's
// Selection and readiness and Unattended execution profile): the plan directory is the launch
// directory and only writable root, no repositories are assigned, the build-skill check is not
// made, and the plan block is read from the final answer. Codex app-server is the stand-in peer;
// the real agent is proved by scripts/proof-run/requirements-plan-proof.mjs.
import { realpathSync } from "node:fs";
import { join } from "node:path";
import { afterEach, expect, it } from "vitest";
import { codexWorkFixture } from "../test-support/codex-work-fixture.js";
import { runPlanRead } from "./plan-read.js";
import { readSessionRecord } from "../state/records.js";

const fixtures: ReturnType<typeof codexWorkFixture>[] = [];
afterEach(() => { for (const one of fixtures.splice(0)) one.sandbox.cleanup?.(); });

it("reads the plan on Codex from an empty plan directory with no repositories and no build-skill check", async () => {
  const fixture = codexWorkFixture(); fixtures.push(fixture);
  const plan = { kilnPlan: 1, stages: [{ skill: "prd-writing-standards", title: "Write the PRD", reaches: [] }, { skill: "phase-split", title: "Plan the phases", reaches: ["requirements_finished"] }], reviewSkill: { skill: "stakeholder-review-package", title: "Stakeholder review" } };
  const root = join(fixture.sandbox.root, "kiln-state");
  fixture.set({ finalText: "The stages:\n```kiln-plan\n" + JSON.stringify(plan) + "\n```", recordsUnder: join(root, "requirements-plan") });
  const result = await runPlanRead({ agentId: "codex", choice: { model: "gpt-6.1-sol", modelName: "GPT-6.1-Sol", effort: "high" }, claude: "claude", codex: fixture.options.executable, env: fixture.options.env, root, skillPath: "/method/skills/using-the-enso-method/SKILL.md", methodFolder: "/method/skills", signal: new AbortController().signal });
  expect(result, JSON.stringify(result)).toMatchObject({ ok: true, stages: plan.stages, reviewSkill: plan.reviewSkill });
  const record = readSessionRecord(root, "requirements-plan", result.sessionId!)!;
  const directory = realpathSync(join(root, "requirements-plan", result.sessionId!, "work"));
  expect(record.codex?.launchIntent).toMatchObject({ cwd: directory, writableRoots: [directory], repositories: [] });
  const started = fixture.calls().find(call => call.method === "thread/start");
  expect(started?.params).toMatchObject({ cwd: directory });
});

it("gives Codex's own reason when its turn fails, and hands back a refusal made before any work (Kiln Cursor CLI and Ordered Fallbacks AC-ROUTE-03, AC-MODEL-02)", async () => {
  const fixture = codexWorkFixture(); fixtures.push(fixture);
  const read = (root: string) => runPlanRead({ agentId: "codex", choice: { model: "gpt-6.1-sol", modelName: "GPT-6.1-Sol", effort: "high" }, claude: "claude", codex: fixture.options.executable, env: fixture.options.env, root, skillPath: "/method/skills/using-the-enso-method/SKILL.md", methodFolder: "/method/skills", signal: new AbortController().signal });
  // Codex opened another model: no turn was submitted, so another position may take the read.
  const refusing = join(fixture.sandbox.root, "refusing");
  fixture.set({ mismatch: true, recordsUnder: join(refusing, "requirements-plan") });
  expect(await read(refusing)).toMatchObject({ ok: false, reason: expect.stringContaining("different-model"), refused: { agentId: "codex", runs: [{ preWorkRefusal: { kind: "selection" } }] } });
  // A turn that ran and failed is no refusal: its reason is the one shown.
  const failing = join(fixture.sandbox.root, "failing");
  fixture.set({ terminalError: { message: "The model stopped answering.", codexErrorInfo: "other", additionalDetails: null }, recordsUnder: join(failing, "requirements-plan") });
  const failed = await read(failing);
  expect(failed).toMatchObject({ ok: false, reason: "The session reading the plan stopped: The model stopped answering." });
  expect(failed).not.toHaveProperty("refused");
  // A limit reached once the turn was submitted is no refusal before work either, so no second session follows it.
  const limited = join(fixture.sandbox.root, "limited");
  fixture.set({ usageRefusal: true, recordsUnder: join(limited, "requirements-plan") });
  const stopped = await read(limited);
  expect(stopped).toMatchObject({ ok: false, reason: expect.stringContaining("Codex's usage limit") });
  expect(stopped).not.toHaveProperty("refused");
  // A plan another model wrote is never kept.
  const other = join(fixture.sandbox.root, "other");
  fixture.set({ observedMismatch: true, finalText: "```kiln-plan\n" + JSON.stringify({ kilnPlan: 1, stages: [{ skill: "phase-split", title: "Plan the phases", reaches: ["requirements_finished"] }], reviewSkill: { skill: "stakeholder-review-package", title: "Stakeholder review" } }) + "\n```", recordsUnder: join(other, "requirements-plan") });
  expect(await read(other)).toMatchObject({ ok: false, reason: expect.stringContaining("observed turn model") });
});
