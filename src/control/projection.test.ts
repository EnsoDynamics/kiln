// The thresholds a status reports (Kiln Antigravity CLI AC-LIMIT-03; technical design, "Limits"):
// every agent's, and the one threshold only while every agent in play has the same.
import { describe, expect, it } from "vitest";
import { publicAccountEntry, publicThresholds } from "./projection.js";

describe("the thresholds a status reports", () => {
  it("reports one threshold over the three older agents until Antigravity CLI is in play", () => {
    const upgraded = { claude_code: 80, codex: 80, cursor: 80, antigravity: 95 };
    expect(publicThresholds({ thresholds: upgraded })).toEqual({ thresholds: upgraded, threshold: 80 });
    expect(publicThresholds({ thresholds: upgraded, antigravityInPlay: true })).toEqual({ thresholds: upgraded });
    expect(publicThresholds({ thresholds: { ...upgraded, antigravity: 80 }, antigravityInPlay: true })).toEqual({ thresholds: { ...upgraded, antigravity: 80 }, threshold: 80 });
  });

  it("reads an old snapshot's one threshold as the three older agents', never Antigravity CLI's", () => {
    expect(publicThresholds({ threshold: 90 })).toEqual({ thresholds: { claude_code: 90, codex: 90, cursor: 90, antigravity: 95 }, threshold: 90 });
  });
});

describe("an account entry the control API reports (Kiln Antigravity CLI, technical design \"Commands and control API\")", () => {
  it("gives each Antigravity CLI limit its group, and no other agent's limit one", () => {
    const limit = (label: string, scope?: { by: "group"; name: "gemini" | "claude_gpt"; models: string[] }) => ({ label, state: "read" as const, percent: 12, near: false, ...(scope ? { scope } : {}) });
    const entry = (agentId: "antigravity" | "codex", limits: ReturnType<typeof limit>[]) => ({ id: `${agentId}:you@example.com`, agentId, agent: agentId, tag: "in_use", usage: "read", limits }) as unknown as Parameters<typeof publicAccountEntry>[0];
    const antigravity = publicAccountEntry(entry("antigravity", [limit("5-hour · Gemini", { by: "group", name: "gemini", models: ["gemini-4-neon"] }), limit("Weekly · Claude and GPT", { by: "group", name: "claude_gpt", models: [] })]));
    expect((antigravity.limits as { group?: string }[]).map(one => one.group)).toEqual(["gemini", "claude_gpt"]);
    const codex = publicAccountEntry(entry("codex", [limit("5-hour")]));
    expect(codex.limits).toEqual([expect.not.objectContaining({ group: expect.anything() })]);
  });
});
