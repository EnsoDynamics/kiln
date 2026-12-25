// What picking a provider starts on, and when a pick made before its models were known can start
// (Kiln Follow Your Run UI AC-MODELS-03); pressing it is in `models-tab-browser.integration.test.ts`.
import { describe, expect, it } from "vitest";
import { startingPick, type EditorAgent } from "./models.js";

const option = (value: string, efforts: string[] = ["medium", "high"]) => ({ value, name: value, efforts, defaultEffort: "medium" }) as unknown as EditorAgent["options"][number];
const agent = (agentId: string, options: EditorAgent["options"], problem?: string) => ({ agentId, agent: agentId, options, problem }) as EditorAgent;

describe("the model a provider starts on", () => {
  it("is Kiln's own choice for the work, and the first the account offers where Kiln has none", () => {
    const agents = [agent("codex", [option("sol"), option("astra")])];
    expect(startingPick(agents, "codex", { value: "astra", effort: "high" })).toEqual({ agentId: "codex", value: "astra", effort: "high" });
    expect(startingPick(agents, "codex", undefined)).toEqual({ agentId: "codex", value: "sol", effort: "medium" });
  });

  it("is none while its models aren't known or it can't be used, and always for Cursor CLI, whose model the person picks", () => {
    const start = { value: "astra", effort: "high" };
    expect(startingPick([agent("codex", [])], "codex", start)).toBeUndefined();
    expect(startingPick([], "codex", start)).toBeUndefined();
    expect(startingPick([agent("codex", [option("astra")], "Signed out")], "codex", start)).toBeUndefined();
    expect(startingPick([agent("cursor", [option("auto")])], "cursor", undefined)).toBeUndefined();
  });
});
