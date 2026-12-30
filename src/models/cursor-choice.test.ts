// AC-MODEL-01: automatic routers and their aliases are never named models, whatever family they borrow.
import { describe, expect, it } from "vitest";
import { editorFamily, editorKey, namedCursorModel } from "./cursor-choice.js";

describe("named Grok Build models", () => {
  it("accepts fixed model families and refuses Auto, routers and their aliases", () => {
    for (const id of ["claude-opus-4-8", "gpt-6.2-sol", "composer-2.5", "gemini-3-pro"]) expect(namedCursorModel(id), id).toBe(true);
    for (const id of ["auto", "default", "claude-opus-4-8-router", "gpt-6-auto", "composer-2-default", "claude-sonnet-5-automatic", "gpt-6.router", "unknown-model"]) expect(namedCursorModel(id), id).toBe(false);
  });
});

// Kiln Antigravity CLI AC-CHOOSE-01: the Model defaults page builds every choice it saves, shows or trades with this.
describe("the choice an editor holds", () => {
  it("is a family and effort for Claude Code, Codex and Antigravity, and a Grok Build configuration for Grok Build", () => {
    expect(editorFamily("antigravity", "gemini-neon", "high")).toEqual({ agentId: "antigravity", family: "gemini-neon", effort: "high" });
    expect(editorFamily("claude_code", "opus", "high")).toEqual({ agentId: "claude_code", family: "opus", effort: "high" });
    expect(editorFamily("codex", "sol")).toEqual({ agentId: "codex", family: "sol" });
    expect(editorFamily("cursor", "composer-2.5[]")).toEqual({ agentId: "cursor", model: "composer-2.5", parameters: {} });
    // Antigravity CLI with no model named, as while it isn't signed in, has no key, so nothing is saved for it.
    expect(editorKey(editorFamily("antigravity", ""))).toBe("");
    expect(() => editorFamily("gemini", "neon")).toThrow("Choose an installed agent.");
  });
});
