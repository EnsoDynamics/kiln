// The picker (Kiln Accounts and Usage AC-DEFAULTS-04, AC-DEFAULTS-05, mockups 9, 10 G and 11): each
// agent is an option with its headline usage on a meter, its threshold mark while one is in view,
// and the position it already holds in the row. The chosen agent's headline follows the model
// chosen, by the launch decision's counted-limits rule.
process.env.TZ = "America/New_York";
import { render } from "svelte/server";
import { describe, expect, it } from "vitest";
import ModelEditor from "./ModelEditor.svelte";
import type { AccountEntry } from "../../../src/engine/accounts-view.js";
import { accountsSample } from "../../../src/test-support/sample-snapshots.js";
import type { PickerUsage } from "../lib/accounts.js";
import type { EditorAgent } from "../lib/models.js";

const strip = (markup: string) => markup.replace(/<!--[\s\S]*?-->/g, "");
const text = (markup: string) => markup.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/\s+/g, " ").trim();
const option = (markup: string, agentId: string) => /<button type="button" class="opt[\s\S]*?<\/button>/g.exec(markup.slice(markup.indexOf(`data-agent="${agentId}"`) - 200))?.[0] ?? "";

const AGENTS: EditorAgent[] = [
  { agentId: "claude_code", agent: "Claude Code", options: [{ value: "opus", name: "Opus, latest (Opus 5.5)", efforts: ["high", "low"] }] },
  { agentId: "codex", agent: "Codex", options: [{ value: "sol", name: "Sol, latest (GPT-6.2-Sol)", efforts: ["high"] }, { value: "astra", name: "Astra, latest (GPT-6.2-Astra)", efforts: ["high"] }] },
  { agentId: "cursor", agent: "Cursor CLI", options: [{ value: "composer-2.5", name: "Composer 2.5", efforts: [] }, { value: "claude-opus-4-8", name: "Opus 4.8", efforts: [] }] },
];
const entries = (): AccountEntry[] => {
  const [claude, codex, cursor] = accountsSample("near_limit").entries;
  // A Codex limit for one model: it counts only while that model is chosen (technical design, "The counted-limits rule").
  return [claude!, { ...codex!, limits: [...codex!.limits, { label: "Weekly · Astra", state: "read", percent: 77, near: false, modelSlug: "gpt-6.2-astra" }] }, cursor!];
};
const FAMILY_MODEL: Record<string, string> = { opus: "claude-opus-5-5", sol: "gpt-6.2-sol", astra: "gpt-6.2-astra", "composer-2.5": "composer-2.5", "claude-opus-4-8": "claude-opus-4-8" };
const usage = (change: Partial<PickerUsage> = {}): PickerUsage => ({ entries: entries(), models: {}, modelOf: (_agent, value) => FAMILY_MODEL[value], ...change });
const picker = (agentId: string, value: string, change: Partial<PickerUsage> = {}) =>
  strip(render(ModelEditor, { props: { agents: AGENTS, agentId, value, effort: "high", label: "Standard · Fallback 1", title: "Standard · Fallback 1", usage: usage(change), onchange: () => {} } }).body);

describe("the picker's options (AC-DEFAULTS-04)", () => {
  it("offers each agent marked the way a selected radio button is, with its headline usage", () => {
    const body = picker("claude_code", "opus");
    expect([...body.matchAll(/aria-pressed="(true|false)" data-agent="([^"]+)"/g)].map(match => [match[2], match[1]])).toEqual([["claude_code", "true"], ["codex", "false"], ["cursor", "false"]]);
    expect(text(option(body, "claude_code"))).toBe("Claude Code Weekly 84% used");
    // An agent not chosen shows its account's headline, as the Accounts card's one line does.
    expect(text(option(body, "codex"))).toBe("Codex Weekly 31% used");
    expect(text(body)).toMatch(/^Standard · Fallback 1 Claude Code/);
    // Each headline sits on a meter filled to its reading.
    expect(option(body, "claude_code")).toMatch(/class="fill[^"]*" style="width: 84%;"/);
    expect(option(body, "codex")).toMatch(/class="fill[^"]*" style="width: 31%;"/);
    // The chosen agent carries the selected mark, as a selected radio button does; the others don't.
    expect(option(body, "claude_code")).toMatch(/class="opt\b[^"]*\bon\b/);
    expect(option(body, "codex")).not.toMatch(/class="opt\b[^"]*\bon\b/);
    expect(option(body, "cursor")).not.toMatch(/class="opt\b[^"]*\bon\b/);
  });

  it("gives the chosen agent the headline of the model chosen: a Codex limit with a modelSlug only for that model", () => {
    expect(text(option(picker("codex", "astra"), "codex"))).toBe("Codex Weekly · Astra 77% used");
    expect(text(option(picker("codex", "sol"), "codex"))).toBe("Codex Weekly 31% used");
  });

  it("gives a chosen Composer model the headline of Cursor's limit, and another provider's model unknown usage", () => {
    expect(text(option(picker("cursor", "composer-2.5"), "cursor"))).toBe("Cursor CLI Cursor models 64% used");
    expect(text(option(picker("cursor", "claude-opus-4-8"), "cursor"))).toBe("Cursor CLI Usage is unknown");
  });

  it("marks each meter at the agent's threshold while thresholds are in view, and not otherwise", () => {
    const marked = picker("claude_code", "opus", { thresholds: { claude_code: 80, codex: 95, cursor: 80 } });
    expect(option(marked, "claude_code")).toMatch(/class="tick[^"]* past"[^>]*data-threshold="80"/);
    expect(option(marked, "codex")).toMatch(/data-threshold="95"/);
    expect(picker("claude_code", "opus")).not.toMatch(/class="tick/);
  });

  it("says which other position of the row an agent already holds", () => {
    const body = picker("codex", "sol", { taken: { claude_code: "First choice" } });
    expect(text(option(body, "claude_code"))).toBe("Claude Code Weekly 84% used Already First choice");
    expect(text(option(body, "codex"))).not.toContain("Already");
  });

  it("names an account charged separately or never read", () => {
    const separate = accountsSample("separate_charges").entries;
    expect(text(option(picker("codex", "sol", { entries: separate }), "claude_code"))).toBe("Claude Code Charged separately");
    expect(text(option(picker("codex", "sol", { entries: [] }), "claude_code"))).toBe("Claude Code Usage is unknown");
  });

  it("says a signed-in account whose reading failed has unknown usage, never 0%, chosen or not", () => {
    // Cursor CLI is signed in, and its usage couldn't be read: its limit Unknown.
    const failed = accountsSample("reading_failed").entries;
    expect(failed[2]!.usage).toBe("unknown");
    const notChosen = option(picker("claude_code", "opus", { entries: failed }), "cursor");
    expect(text(notChosen)).toBe("Cursor CLI Usage is unknown");
    expect(notChosen).not.toMatch(/\d%|aria-valuenow/);
    expect(text(option(picker("cursor", "composer-2.5", { entries: failed }), "cursor"))).toBe("Cursor CLI Usage is unknown");
  });
});

describe("the picker's model and effort (AC-DEFAULTS-05)", () => {
  it("lists the chosen agent's own models and efforts after the options", () => {
    const body = picker("codex", "astra");
    expect([...body.matchAll(/<option value="([^"]+)"/g)].map(match => match[1])).toEqual(["sol", "astra", "high"]);
    expect([...body.matchAll(/<option value="([^"]+)"[^>]*selected/g)].map(match => match[1])).toEqual(["astra", "high"]);
  });
});
