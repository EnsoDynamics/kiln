// A row's Change offers both agents (Kiln Phase Model Tiers AC-PICK-03: "the agent, model and
// effort choices Kiln offers today"): with Claude Code and Codex installed, the editor a row's
// Change opens lists both agents, shows the chosen agent's own models and efforts, and a phase
// changed to Codex reads as Codex on its row, Changed by you.
process.env.TZ = "America/New_York";

import { render } from "svelte/server";
import { describe, expect, it } from "vitest";
import type { AgentView, PhaseView, Snapshot } from "../../../src/engine/snapshot.js";
import { claudeAgent, RUNNING_NOW, runningSnapshot } from "../../../src/test-support/sample-snapshots.js";
import ModelEditor from "../components/ModelEditor.svelte";
import { rowEditorAgents } from "../lib/models.js";
import { planRow } from "../test-support/page-parts.js";
import { renderPage } from "../test-support/render-page.js";

const strip = (markup: string) => markup.replace(/<!--[\s\S]*?-->/g, "");
const text = (markup: string) => markup.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/\s+/g, " ").trim();

/** Codex installed beside Claude Code, listing the one model the Codex stand-in offers. */
const CODEX: AgentView = { agentId: "codex", agent: "Codex", installed: true, pending: false, neededBy: { activities: ["2b"], fallbackOnly: false }, models: [{ value: "gpt-6.1-sol", displayName: "GPT-6.1-Sol", efforts: ["high", "low"], defaultEffort: "low" }] };
const bothAgents = (): Snapshot["agents"] => [claudeAgent(undefined), CODEX];

/** The values offered, a line at a time, the one in force marked. */
const offered = (markup: string) => [...markup.matchAll(/aria-pressed="(true|false)" data-value="([^"]+)"/g)].map(match => `${match[2]}${match[1] === "true" ? "*" : ""}`);
const editor = (agentId: string, value: string, effort: string) => strip(render(ModelEditor, { props: { agents: rowEditorAgents(bothAgents()), agentId, value, effort, title: "Phase 2b model", usage: { entries: [], models: {}, modelOf: () => undefined }, startOf: () => undefined, onpick: () => {} } }).body);

describe("a row's Change with both agents installed (AC-PICK-03)", () => {
  it("offers both agents, with the chosen agent's own models and efforts", () => {
    expect(rowEditorAgents(bothAgents()).map(agent => [agent.agentId, agent.agent, agent.options.map(option => option.name)])).toEqual([
      ["claude_code", "Claude Code", ["Opus 5.5", "Fable 5.1", "Sonnet 5.5"]],
      ["codex", "Codex", ["GPT-6.1-Sol"]],
    ]);
    const onCodex = editor("codex", "gpt-6.1-sol", "low");
    // The editor opens on the row's own choice, Codex and GPT-6.1-Sol at low, each pressed.
    expect(offered(onCodex)).toEqual(["claude_code", "codex*", "gpt-6.1-sol*", "high", "low*"]);
    expect(text(onCodex)).toBe("Provider Claude Code Usage is unknown Codex Usage is unknown Model GPT-6.1-Sol Effort High Low");
    // On Claude Code, the same editor lists Claude Code's models and not Codex's.
    expect(offered(editor("claude_code", "sonnet", "high"))).toEqual(["claude_code*", "codex", "opus", "fable", "sonnet*", "low", "medium", "high*", "xhigh", "max"]);
  });

  it("shows a phase changed to Codex as Codex on its row, Changed by you", () => {
    const snapshot = runningSnapshot();
    snapshot.agents = bothAgents();
    snapshot.phases = snapshot.phases.map(row => row.id === "3" ? { ...row, model: { state: "will_run_on", choice: { agentId: "codex", agent: "Codex", model: "gpt-6.1-sol", modelName: "GPT-6.1-Sol", effort: "low" }, from: "changed", change: { available: true }, useDefault: true } } as PhaseView : row);
    const page = strip(renderPage({ snapshot, connected: true, now: RUNNING_NOW, lastSeenAt: RUNNING_NOW }).body);
    const row = text(planRow(page, "3"));
    expect(row).toContain("GPT-6.1-Sol · low Codex Changed by you Change");
  });
});
