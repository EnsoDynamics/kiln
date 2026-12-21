// The engine harness with the stand-in `agy` installed and signed in, for tests that run work on
// Antigravity CLI through the real engine against real Git.

import { createHarness, type Harness, type HarnessOptions } from "./engine-harness.js";
import { installAgy, methodSkillFiles, usageWith, type AgyFacts, type AgySession, type AgyStandIn } from "./agy-stand-in.js";
import { runPrdOn } from "./model-choices.js";
import { METHOD_ENTRY_SKILL, METHOD_SKILLS } from "../agents/codex-metadata.js";
import { Engine, type EngineOptions } from "../engine/engine.js";
import { prdTreeAtHead } from "../engine/worktree-setup.js";

/** Gemini Neon at high effort, as a run's kept choice. */
export const GEMINI_NEON_HIGH = { agentId: "antigravity", model: "gemini-neon", effort: "high" } as const;

export interface AntigravityHarness {
  h: Harness;
  agy: AgyStandIn;
  engine: Engine;
  /** The stand-in's facts with a change: the skills and usage a signed-in account reports, then `change`. */
  facts(change?: AgyFacts): AgyFacts;
}

/**
 * A harness whose engine has the stand-in `agy` beside the stand-in Claude Code. With `choose`
 * (the default) every activity of the PRD runs on Gemini Neon at high.
 *
 *   const { h, agy, engine } = await antigravityHarness([{ turns: [[{ text: "Done." }]] }]);
 *   const { engine } = await antigravityHarness([], { signedOut: true }, { sessions: [landingSession()], choose: false });
 */
export async function antigravityHarness(sessions: AgySession[], change: AgyFacts = {}, options: Partial<HarnessOptions> & { choose?: boolean; skills?: string[]; engine?: Partial<EngineOptions> } = {}): Promise<AntigravityHarness> {
  const { choose = true, skills = [], engine: engineOptions, ...harnessOptions } = options;
  const h = await createHarness({ sessions: [], ...harnessOptions });
  const agy = installAgy(h.sandbox.root, { sessions });
  const facts = (more: AgyFacts = {}): AgyFacts => ({ skills: methodSkillFiles(h.sandbox.root, [...METHOD_SKILLS, METHOD_ENTRY_SKILL, "delivery-audit", "test-audit", ...skills]), usage: usageWith({}), ...more });
  agy.setFacts(facts(change));
  // The harness's own environment and tools, so an engine it reopens runs the same `agy`.
  Object.assign(h.env, agy.env);
  Object.assign(h.tools, { antigravity: agy.executable });
  const record = h.engine.record; const paths = h.engine.paths; h.engine.close();
  const prdTree = await prdTreeAtHead({ git: h.tools.git, env: h.env }, h.repository, paths.prdDirectoryFromRoot);
  h.engine = new Engine({ ...(prdTree ? { prdTree } : {}), paths, record, tools: h.tools, env: h.env, stateDirectory: h.stateDirectory, originRetryMs: 0, sleepReader: { next: () => Promise.resolve([]) }, onTerminal: event => h.events.push(event), ...engineOptions });
  if (choose) await runPrdOn(h.engine, GEMINI_NEON_HIGH);
  return { h, agy, engine: h.engine, facts };
}
