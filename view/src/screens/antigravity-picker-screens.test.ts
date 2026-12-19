// The picker with Antigravity CLI (Kiln Antigravity CLI AC-CHOOSE-02, AC-CHOOSE-03, AC-CHOOSE-04,
// AC-READY-01): its models under the pair of limits each draws on, Limits unknown last, no headings
// for an account charged separately, no Gemini Pro Orchestrator, where it starts when shown without
// a pick, and the sign-in instruction in place of models while it isn't signed in.
import { render } from "svelte/server";
import { describe, expect, it } from "vitest";
import type { AgentView } from "../../../src/engine/snapshot.js";
import { ANTIGRAVITY_NOT_SIGNED_IN, antigravityModels, parseModelList, parseUsage } from "../../../src/agents/antigravity-models.js";
import { claudeAgent } from "../../../src/test-support/sample-snapshots.js";
import ModelEditor from "../components/ModelEditor.svelte";
import { rowEditorAgents, type EditorAgent } from "../lib/models.js";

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
const editor = (agent: AgentView, value: string) => strip(render(ModelEditor, { props: { agents: rowEditorAgents([claudeAgent(undefined), agent]), agentId: "antigravity", value, effort: "high", label: "Phase 2 model", onchange: () => {} } }).body);
const sections = (markup: string) => [...markup.matchAll(/<optgroup label="([^"]+)">([\s\S]*?)<\/optgroup>/g)].map(match => [match[1], [...match[2]!.matchAll(/<option value="([^"]+)"/g)].map(one => one[1])]);

describe("the picker with Antigravity CLI", () => {
  it("lists its models under Gemini limits, then Claude and GPT limits, then Limits unknown, and never Gemini Pro Orchestrator (AC-CHOOSE-02, AC-CHOOSE-03)", () => {
    const markup = editor(antigravity(parseUsage(USAGE)), "gemini-neon");
    expect(sections(markup)).toEqual([["Gemini limits", ["gemini-neon"]], ["Claude and GPT limits", ["claude-opus"]], ["Limits unknown", ["gpt-astra"]]]);
    expect(markup).not.toContain("orchestrator");
  });

  it("lists an account charged separately's models with no headings", () => {
    const markup = editor(antigravity(null), "gemini-neon");
    expect(markup).not.toContain("<optgroup");
    expect([...markup.matchAll(/<option value="([^"]+)"/g)].map(match => match[1]).slice(0, 3)).toEqual(["gemini-neon", "claude-opus", "gpt-astra"]);
  });

  it("shows the sign-in instruction and no models while it isn't signed in (AC-READY-01)", () => {
    const markup = editor(antigravity(null, ANTIGRAVITY_NOT_SIGNED_IN), "");
    expect(markup).toContain(ANTIGRAVITY_NOT_SIGNED_IN);
    expect(markup).not.toContain("<select");
  });
});

describe("Antigravity CLI shown without a pick of its own (AC-CHOOSE-04)", () => {
  const option = (value: string, efforts = ["low", "high", "xhigh"]) => ({ value, name: value, efforts, group: "gemini" as const });
  const agy = (options: ReturnType<typeof option>[]): EditorAgent => ({ agentId: "antigravity", agent: "Antigravity CLI", options });
  const claude: EditorAgent = { agentId: "claude_code", agent: "Claude Code", options: [{ value: "opus", name: "Opus", efforts: ["high", "max"] }] };
  /** What the editor shows selected: the agent, the model and the effort. */
  function shown(agents: EditorAgent[], agentId: string, value: string, effort: string | undefined) {
    const markup = strip(render(ModelEditor, { props: { agents, agentId, value, effort, label: "Standard · Fallback 1", onchange: () => {} } }).body);
    const selects = [...markup.matchAll(/<select[\s\S]*?<\/select>/g)].map(match => /<option value="([^"]*)" selected/.exec(match[0])?.[1]);
    return { agent: /aria-pressed="true" data-agent="([^"]+)"/.exec(markup)?.[1], model: selects[0], effort: selects[1] };
  }
  const NEON_SECOND = [option("gemini-carbon"), option("gemini-neon"), option("gemini-hydrogen")];

  it("opens an empty cell on Gemini Neon at high effort, not the first model listed or the effort that came with it", () => {
    expect(shown([claude, agy(NEON_SECOND)], "antigravity", "", undefined)).toEqual({ agent: "antigravity", model: "gemini-neon", effort: "high" });
    expect(shown([claude, agy(NEON_SECOND)], "antigravity", "", "low")).toEqual({ agent: "antigravity", model: "gemini-neon", effort: "high" });
  });

  it("starts there too when the editor lands on it because the agent asked for isn't offered, as a row's Change does without Claude Code", () => {
    expect(shown([agy(NEON_SECOND)], "claude_code", "", undefined)).toEqual({ agent: "antigravity", model: "gemini-neon", effort: "high" });
    // The row's own Claude Code choice and its effort aren't carried onto Antigravity.
    expect(shown([agy(NEON_SECOND)], "claude_code", "opus", "max")).toEqual({ agent: "antigravity", model: "gemini-neon", effort: "high" });
  });

  it("starts on Gemini Hydrogen at high without Gemini Neon, and on the first model listed with neither", () => {
    expect(shown([agy([option("gemini-carbon"), option("gemini-hydrogen")])], "antigravity", "", "low")).toEqual({ agent: "antigravity", model: "gemini-hydrogen", effort: "high" });
    expect(shown([agy([option("claude-opus", ["medium", "max"]), option("gpt-astra")])], "antigravity", "", "max")).toEqual({ agent: "antigravity", model: "claude-opus", effort: "medium" });
  });

  it("keeps a pick it has: the model and effort the person chose", () => {
    expect(shown([claude, agy(NEON_SECOND)], "antigravity", "gemini-carbon", "low")).toEqual({ agent: "antigravity", model: "gemini-carbon", effort: "low" });
  });
});
