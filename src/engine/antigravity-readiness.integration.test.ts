// Kiln checks Antigravity CLI before it relies on it (Kiln Antigravity CLI AC-READY-02): a failed
// check holds Start where Antigravity does work, with what is wrong and how to fix it, keeps Start
// with a warning where it is only a fallback, as for the other agents, and a saved choice the
// account no longer offers stays in view. Real engine, real Git, the stand-in `agy`; no session runs.
import { existsSync, mkdirSync, rmSync } from "node:fs";
import { afterEach, expect, it } from "vitest";
import { METHOD_ENTRY_SKILL, METHOD_SKILLS } from "../agents/codex-metadata.js";
import { antigravityHarness } from "../test-support/antigravity-engine.js";
import { methodSkillFiles, type AgyFacts } from "../test-support/agy-stand-in.js";
import { landingSession, type Harness } from "../test-support/engine-harness.js";
import { writeSettings } from "../test-support/model-choices.js";
import type { FamilyChoice } from "../models/model-defaults.js";
import type { Engine } from "./engine.js";
import { buildSnapshot } from "./snapshot.js";

let h: Harness | undefined; let agyExecutable: string | undefined;
afterEach(async () => { await h?.cleanup(); h = undefined; });

const ROWS = ["demanding", "standard", "mechanical", "audits", "preflight", "pull_request"] as const;
const NEON: FamilyChoice = { agentId: "antigravity", family: "gemini-neon", effort: "high" };
const OPUS: FamilyChoice = { agentId: "claude_code", family: "opus", effort: "high" };
const STRICT = "Antigravity CLI's Tool Permission is strict, so it would ask before every action with nobody there to answer. Choose another Tool Permission in Antigravity's /config, then press Refresh in the Accounts card.";
const NEEDED_BY = " Needed by the delivery audit, the test audit and the pull request session.";

/** The harness's engine with every row on `first` then `fallbacks`, and the stand-in `agy` changed by `change(root)`. */
async function rowsOn(first: FamilyChoice, fallbacks: FamilyChoice[], change: (root: string) => AgyFacts): Promise<Engine> {
  const made = await antigravityHarness([], {}, { sessions: [landingSession()], choose: false });
  h = made.h; const engine = made.engine; agyExecutable = made.agy.executable;
  made.agy.setFacts(made.facts(change(h.sandbox.root)));
  writeSettings(h.env, { mode: "recommended", fallback: { use: "threshold" }, rows: Object.fromEntries(ROWS.map(row => [row, { first, fallbacks }])) });
  engine.modelChoicesChanged();
  await engine.refreshAgents();
  await engine.refreshBilling();
  return engine;
}

it.each([
  ["its Tool Permission is strict", () => ({ config: { toolPermission: "strict" } }), STRICT],
  ["it can't find a method skill the run needs", (root: string) => ({ skills: methodSkillFiles(root, [...METHOD_SKILLS.slice(1), METHOD_ENTRY_SKILL, "delivery-audit", "test-audit"]) }),
    `Antigravity CLI can't find the Enso Method ${METHOD_SKILLS[0]} skill in <repository>. Install it in .agents/skills in the repository, ~/.agents/skills or ~/.gemini/config/skills, then press Refresh in the Accounts card.`],
  ["it is older than Kiln supports", () => ({ version: "1.4.0" }), "Antigravity CLI 1.4.0 is older than Kiln supports. Install Antigravity CLI 1.5.32 or later."],
])("holds Start where Antigravity CLI does work and %s, saying what is wrong and how to fix it", async (_, change, problem) => {
  const engine = await rowsOn(NEON, [], change);
  const answer = await engine.start({ refinementConfirmed: true }) as { ok: boolean; status?: number; reason?: string };
  expect(answer).toMatchObject({ ok: false, status: 409 });
  expect(answer.reason!.replace(engine.worktreePath, "<repository>").replace(h!.repository, "<repository>")).toBe(`Antigravity CLI isn't ready: ${problem}${NEEDED_BY}`);
  expect(engine.record.startedAt).toBeUndefined();
  expect(h!.claudeCalls()).toEqual([]);
});

it("holds Start where Antigravity CLI does work and it isn't installed, saying how to install it", async () => {
  const engine = await rowsOn(NEON, [], () => ({}));
  // The program is gone: Refresh finds nothing to run.
  rmSync(agyExecutable!);
  await engine.refreshAgents();
  expect(await engine.start({ refinementConfirmed: true })).toEqual({ ok: false, status: 409, reason: `Antigravity CLI isn't ready: Antigravity CLI is not on PATH. Install Antigravity CLI 1.5.32 or newer, sign in with agy login, then press Refresh in the Accounts card.${NEEDED_BY}` });
  expect(engine.record.startedAt).toBeUndefined();
});

it("keeps Start, with the warning, where Antigravity CLI is only a fallback and its Tool Permission is strict, as for the other agents", async () => {
  const engine = await rowsOn(OPUS, [NEON], () => ({ config: { toolPermission: "strict" } }));
  expect(engine.modelsProblem).toBeUndefined();
  expect(buildSnapshot(engine).settings.models.fallback.warning).toEqual({ agent: "Antigravity CLI", agentId: "antigravity", problem: STRICT, remedy: "Fix it in a terminal, then press Refresh in the Accounts card." });
  expect(buildSnapshot(engine).agents.find(one => one.agentId === "antigravity")).toMatchObject({ neededBy: { activities: [], fallbackOnly: true }, readinessErrors: [STRICT] });
  expect(await engine.start({ refinementConfirmed: true })).toEqual({ ok: true });
});

it("keeps a saved family the account no longer offers in view, and holds Start until it is changed", async () => {
  const engine = await rowsOn({ agentId: "antigravity", family: "gemini-carbon", effort: "high" }, [], () => ({}));
  const why = "Antigravity CLI doesn't offer Gemini Carbon on this account.";
  // The saved choice still shows on its row, marked as one that can't run.
  expect(buildSnapshot(engine).settings.models.audits).toMatchObject({ choice: { agent: "Antigravity CLI", modelName: "Gemini Carbon", effort: "high" }, choices: [{ slot: 0, choice: { modelName: "Gemini Carbon" }, standing: "skipped", why }] });
  expect(await engine.start({ refinementConfirmed: true })).toEqual({ ok: false, status: 409, reason: `The audits run on Antigravity CLI · Gemini Carbon · high from Model defaults (Audits row): ${why} Change the Audits row in Model defaults, or on this PRD's Models tab to change it for this PRD alone, or use Change on an audit's row in the plan.` });
  expect(engine.record.startedAt).toBeUndefined();
});

it("finds the skills in the repository while the run's worktree isn't there, before Start makes it or once it is removed, when the plan read checks Antigravity CLI as a fallback", async () => {
  const made = await antigravityHarness([], {}, { sourceBrief: "# Count boxes\n", folder: "count-boxes", choose: false });
  h = made.h; const engine = made.engine;
  writeSettings(h.env, { mode: "recommended", fallback: { use: "threshold" }, rows: Object.fromEntries(["requirements", "refining_design", ...ROWS].map(row => [row, { first: OPUS, fallbacks: [NEON] }])) });
  engine.modelChoicesChanged();
  await engine.refreshAgents();
  await engine.refreshBilling();
  await engine.refreshRequirementsPlan({ force: true });
  expect(existsSync(engine.worktreePath)).toBe(false);
  expect(engine.readers.antigravity.state.blockers).toEqual([]);
  /** Presses Refresh and gives the folders it read the skills in, having found them there. */
  const refreshedIn = async () => {
    const before = made.agy.runs().length;
    await engine.refreshAgents();
    expect(engine.readers.antigravity.state).toMatchObject({ blockers: [], entrySkill: true });
    expect(buildSnapshot(engine).settings.models.fallback.warning).toBeUndefined();
    return made.agy.runs().slice(before).filter(run => run.args[1] === "/skills").map(run => run.cwd);
  };
  expect(await refreshedIn()).toEqual([h.repository]);
  // Each read looks again, so a worktree is read while it is there and never once it is gone.
  mkdirSync(engine.worktreePath, { recursive: true });
  expect(await refreshedIn()).toEqual([engine.worktreePath]);
  rmSync(engine.worktreePath, { recursive: true });
  expect(await refreshedIn()).toEqual([h.repository]);
});
