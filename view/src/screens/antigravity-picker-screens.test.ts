// The picker with Antigravity CLI (Kiln Antigravity CLI AC-CHOOSE-02, AC-CHOOSE-03,
// AC-READY-01): its models under the pair of limits each draws on, Limits unknown last, no headings
// for an account charged separately, no Gemini Pro Orchestrator, and the sign-in instruction in place
// of models while it isn't signed in. Where it starts once picked (AC-CHOOSE-04) is rowStarts'
// (src/models/model-defaults-edit.test.ts).
import { render } from "svelte/server";
import { describe, expect, it } from "vitest";
import type { AgentView } from "../../../src/engine/snapshot.js";
import { ANTIGRAVITY_NOT_SIGNED_IN, antigravityModels, parseModelList, parseUsage } from "../../../src/agents/antigravity-models.js";
import { claudeAgent } from "../../../src/test-support/sample-snapshots.js";
import ModelEditor from "../components/ModelEditor.svelte";
import { rowEditorAgents } from "../lib/models.js";

const strip = (markup: string) => markup.replace(/<!--[\s\S]*?-->/g, "");
const LISTED = "gemini-4-neon-high\tGemini 4 Neon (High)\ngemini-4-neon-low\tGemini 4 Neon (Low)\ngemini-pro-orchestrator\tOrchestrator (Carbon)\nclaude-opus-5-5-high\tClaude Opus 5.5 (High)\ngpt-7-astra-high\tGPT 7 Astra (High)\n";
const USAGE = JSON.stringify({ num_turns: 0, command: { name: "usage", data: { groups: [
  { name: "Gemini Models", description: "Models within this group: Gemini 4 Neon, Orchestrator (Carbon)", buckets: [] },
  { name: "Claude and GPT models", description: "Models within this group: Claude Opus 5.5", buckets: [] },
] } } });
/** Antigravity CLI as the snapshot carries it, from its own reports. */
function antigravity(groups: ReturnType<typeof parseUsage> | null, error?: string): AgentView {
  const models = error ? undefined : antigravityModels(parseModelList(LISTED), groups).map(model => ({ value: model.value, displayName: model.displayName, efforts: [...model.supportedEffortLevels], group: model.antigravity!.group }));
  return { agentId: "antigravity", agent: "Antigravity CLI", installed: true, pending: false, neededBy: { activities: [], fallbackOnly: false }, ...(models ? { models } : {}), ...(error ? { modelListError: error } : {}) };
}
const editor = (agent: AgentView, value: string) => strip(render(ModelEditor, { props: { agents: rowEditorAgents([claudeAgent(undefined), agent]), agentId: "antigravity", value, effort: "high", title: "Phase 2 model", usage: { entries: [], models: {}, modelOf: () => undefined }, startOf: () => undefined, onpick: () => {} } }).body);
/** The models by the heading each stands under, or "Model" with none. */
const sections = (markup: string) => [...markup.matchAll(/aria-label="Model(?:, ([^"]+))?">([\s\S]*?)<\/div>/g)].map(match => [match[1] ?? "Model", [...match[2]!.matchAll(/data-value="([^"]+)"/g)].map(one => one[1])]);

describe("the picker with Antigravity CLI", () => {
  it("lists its models under Gemini limits, then Claude and GPT limits, then Limits unknown, and never Gemini Pro Orchestrator (AC-CHOOSE-02, AC-CHOOSE-03)", () => {
    const markup = editor(antigravity(parseUsage(USAGE)), "gemini-neon");
    expect(sections(markup)).toEqual([["Gemini limits", ["gemini-neon"]], ["Claude and GPT limits", ["claude-opus"]], ["Limits unknown", ["gpt-astra"]]]);
    expect(markup).not.toContain("orchestrator");
  });

  it("lists an account charged separately's models with no headings", () => {
    const markup = editor(antigravity(null), "gemini-neon");
    expect(sections(markup)).toEqual([["Model", ["gemini-neon", "claude-opus", "gpt-astra"]]]);
  });

  it("shows the sign-in instruction and no models while it isn't signed in (AC-READY-01)", () => {
    const markup = editor(antigravity(null, ANTIGRAVITY_NOT_SIGNED_IN), "");
    expect(markup).toContain(ANTIGRAVITY_NOT_SIGNED_IN);
    expect(sections(markup)).toEqual([]);
  });
});
