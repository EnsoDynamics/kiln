// The model editor (Kiln Follow Your Run UI AC-MODELS-02, AC-MODELS-03): each provider is a button
// with how much of its limit is used, and the position it already holds in the row, where it can't
// be picked; then the models it offers and the efforts the chosen one takes, each a button. The
// chosen provider's usage follows the model chosen, by the launch decision's counted-limits rule.
// Pressing them is proved in a real browser.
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
const option = (markup: string, value: string) => new RegExp(`<button[^>]*data-value="${value}"[^>]*>[\\s\\S]*?</button>`).exec(markup)?.[0] ?? "";
/** The buttons of one line, each value with whether it is pressed. */
const line = (markup: string, label: string) => [...new RegExp(`aria-label="${label}">([\\s\\S]*?)</div>`).exec(markup)![1]!.matchAll(/aria-pressed="(true|false)" data-value="([^"]+)"/g)].map(match => [match[2], match[1] === "true"]);

const AGENTS: EditorAgent[] = [
  { agentId: "claude_code", agent: "Claude Code", options: [{ value: "opus", name: "Opus, latest (Opus 5.5)", efforts: ["high", "low"] }] },
  { agentId: "codex", agent: "Codex", options: [{ value: "sol", name: "Sol, latest (GPT-6.2-Sol)", efforts: ["high"] }, { value: "astra", name: "Astra, latest (GPT-6.2-Astra)", efforts: ["high"] }] },
  { agentId: "cursor", agent: "Grok Build", options: [{ value: "composer-2.5", name: "Composer 2.5", efforts: [] }, { value: "claude-opus-4-8", name: "Opus 4.8", efforts: [] }] },
];
const entries = (): AccountEntry[] => {
  const [claude, codex, cursor] = accountsSample("near_limit").entries;
  // A Codex limit for one model: it counts only while that model is chosen (technical design, "The counted-limits rule").
  return [claude!, { ...codex!, limits: [...codex!.limits, { label: "Weekly · Astra", state: "read", percent: 77, near: false, modelSlug: "gpt-6.2-astra" }] }, cursor!];
};
const FAMILY_MODEL: Record<string, string> = { opus: "claude-opus-5-5", sol: "gpt-6.2-sol", astra: "gpt-6.2-astra", "composer-2.5": "composer-2.5", "claude-opus-4-8": "claude-opus-4-8" };
const usage = (change: Partial<PickerUsage> = {}): PickerUsage => ({ entries: entries(), models: {}, modelOf: (_agent, value) => FAMILY_MODEL[value], ...change });
const picker = (agentId: string, value: string, change: Partial<PickerUsage> = {}) =>
  strip(render(ModelEditor, { props: { agents: AGENTS, agentId, value, effort: "high", title: "Standard, fallback 1", usage: usage(change), startOf: () => undefined, onpick: () => {} } }).body);

describe("the providers", () => {
  it("offers each one with its headline usage, the chosen one pressed, in a group named for the choice", () => {
    const body = picker("claude_code", "opus");
    expect(line(body, "Provider")).toEqual([["claude_code", true], ["codex", false], ["cursor", false]]);
    expect(text(option(body, "claude_code"))).toBe("Claude Code Weekly 84% used");
    // A provider not chosen shows its account's headline, as the Accounts card's one line does.
    expect(text(option(body, "codex"))).toBe("Codex Weekly 31% used");
    expect(body).toContain('role="group" aria-label="Standard, fallback 1"');
  });

  it("gives the chosen agent the headline of the model chosen: a Codex limit with a modelSlug only for that model", () => {
    expect(text(option(picker("codex", "astra"), "codex"))).toBe("Codex Weekly · Astra 77% used");
    expect(text(option(picker("codex", "sol"), "codex"))).toBe("Codex Weekly 31% used");
  });

  it("gives a chosen Composer model the headline of Grok Build's limit, and another provider's model unknown usage", () => {
    expect(text(option(picker("cursor", "composer-2.5"), "cursor"))).toBe("Grok Build Grok Build models 64% used");
    expect(text(option(picker("cursor", "claude-opus-4-8"), "cursor"))).toBe("Grok Build Usage is unknown");
  });

  it("says which other position of the row a provider already holds, which can't be picked", () => {
    const body = picker("codex", "sol", { taken: { claude_code: "First choice" } });
    expect(text(option(body, "claude_code"))).toBe("Claude Code Weekly 84% used Already First choice");
    expect(option(body, "claude_code")).toMatch(/^<button[^>]*disabled/);
    expect(option(body, "cursor")).not.toMatch(/^<button[^>]*disabled/);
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
    expect(text(notChosen)).toBe("Grok Build Usage is unknown");
    expect(notChosen).not.toMatch(/\d%|aria-valuenow/);
    expect(text(option(picker("cursor", "composer-2.5", { entries: failed }), "cursor"))).toBe("Grok Build Usage is unknown");
  });
});

describe("the model and the effort", () => {
  it("lists the chosen provider's own models, then the efforts the chosen model takes, and no Save", () => {
    const body = picker("codex", "astra");
    expect(line(body, "Model")).toEqual([["sol", false], ["astra", true]]);
    expect(line(body, "Effort")).toEqual([["high", true]]);
    expect(line(picker("claude_code", "opus"), "Effort")).toEqual([["high", true], ["low", false]]);
    expect(text(body)).not.toMatch(/Save/);
  });

  it("offers no effort for a model that takes none, and Grok Build's models with a search", () => {
    const body = picker("cursor", "composer-2.5");
    expect(body).not.toContain('aria-label="Effort"');
    expect(body).toContain('type="search" aria-label="Search Grok Build’s models"');
  });
});
