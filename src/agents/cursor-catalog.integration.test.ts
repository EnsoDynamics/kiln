// Cursor's model catalog from ACP's read-only model list (Kiln Cursor CLI and Ordered Fallbacks AC-MODEL-01;
// technical design, "Choosing and saving a model" and "Cursor CLI 2.x (Grok Build)"), read from the native-CLI
// stand-in listing the models as Cursor CLI 2.0.13 does. The stand-in fails any picker change, so every read
// here also proves the catalog sets nothing in the person's own model preference.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { MetadataUnanswered } from "./codex-metadata-rpc.js";
import { readCursorCatalog } from "./cursor-catalog.js";
import { AgentInfo } from "./metadata.js";
import { installCursorPicker } from "../test-support/cursor-picker-fixture.js";
import { createSandbox } from "../test-support/git-repositories.js";

let sandbox: ReturnType<typeof createSandbox>;
let cursor: string;
beforeAll(() => { sandbox = createSandbox(); cursor = installCursorPicker(sandbox.root); });
afterAll(async () => { await sandbox.cleanup(); });
const read = (request?: Parameters<typeof readCursorCatalog>[2], env: NodeJS.ProcessEnv = {}) =>
  readCursorCatalog(cursor, { cwd: sandbox.root, env: { ...sandbox.env, KILN_CURSOR_FIXTURE: "personal", KILN_CURSOR_FIXTURE_GROK: "1", ...env }, signal: AbortSignal.timeout(20000) }, request);

describe("the catalog on Grok Build 2.x", () => {
  it("offers each named model at its settings' current values, launched by its native spec, and leaves out Auto", async () => {
    const entries = await read();
    expect(entries.map(entry => [entry.value, entry.displayName, entry.cursor?.launchSpec])).toEqual([
      ["composer-2.5[fast=false]", "Composer 2.5 · fast=false", "composer-2.5[fast=false]"],
      ["claude-opus-4-8[reasoning_effort=high]", "Claude Opus 4.8 · reasoning_effort=high", "claude-opus-4-8[reasoning_effort=high]"],
    ]);
    expect(entries[0]!.cursor).toMatchObject({ agentId: "cursor", model: "composer-2.5", parameters: { fast: false } });
  });

  it("adds every configuration of a searched model", async () => {
    expect((await read({ group: "claude-opus-4-8" })).map(entry => entry.value)).toEqual([
      "composer-2.5[fast=false]", "claude-opus-4-8[reasoning_effort=high]", "claude-opus-4-8[reasoning_effort=low]", "claude-opus-4-8[reasoning_effort=medium]",
    ]);
  });

  it("adds a saved choice the model declares, and nothing for one with a setting it no longer offers", async () => {
    const values = (await read({ choices: [
      { agentId: "cursor", model: "composer-2.5", parameters: { fast: true } },
      { agentId: "cursor", model: "claude-opus-4-8", parameters: { context: "300k", thinking: true, effort: "high" } },
    ] })).map(entry => entry.value);
    expect(values).toContain("composer-2.5[fast=true]");
    expect(values.filter(value => value.includes("thinking"))).toEqual([]);
  });

  // AC-MODEL-01: results that share a model ID both show their context, which the CLI keeps in its model cache, in the
  // shape Cursor CLI 2.0.15 writes it (measured 2026-12-09), and not in ACP's model list.
  it("names each result's context window from the CLI's model cache, and none when there is no cache", async () => {
    const home = join(sandbox.root, "grok-home-with-cache");
    mkdirSync(join(home, "agent-host"), { recursive: true });
    const cache = (version: string) => writeFileSync(join(home, "agent-host", "models_cache.json"), JSON.stringify({ fetched_at: "2026-12-10T02:00:38Z", grok_version: version, models: {
      "0003": { name: "composer-2.5", serverModelName: "composer-2.5", contextTokenLimit: 200000, contextTokenLimitForMaxMode: 200000 },
      "0006": { name: "claude-opus-4-8", serverModelName: "claude-opus-4-8", contextTokenLimit: 300000, contextTokenLimitForMaxMode: 1000000 },
    } }));
    // The stand-in reports CLI 2.0.13; a cache another CLI version wrote names nothing.
    cache("2.0.15");
    expect((await read(undefined, { GROK_HOME: home }))[0]!.displayName).toBe("Composer 2.5 · fast=false");
    cache("2.0.13");
    const shared = (await read({ group: "claude-opus-4-8" }, { GROK_HOME: home })).filter(entry => entry.resolvedModel === "claude-opus-4-8");
    expect(shared.map(entry => entry.displayName)).toEqual([
      "Claude Opus 4.8 · reasoning_effort=high · 300K context", "Claude Opus 4.8 · reasoning_effort=low · 300K context", "Claude Opus 4.8 · reasoning_effort=medium · 300K context",
    ]);
    expect((await read(undefined, { GROK_HOME: home }))[0]!.displayName).toBe("Composer 2.5 · fast=false · 200K context");
    // A model whose settings name its context shows that, not the default window: here the stand-in's other model list.
    const own = await read(undefined, { GROK_HOME: home, KILN_CURSOR_FIXTURE_GROK: "" });
    const opus = own.filter(entry => entry.resolvedModel === "claude-opus-4-8").map(entry => entry.displayName);
    expect(opus).not.toHaveLength(0);
    for (const name of opus) {
      expect(name).toMatch(/context=(300k|1m)/);
      expect(name).not.toMatch(/K context$|M context$/);
    }
    // A million-token window reads as 1M; a cache the CLI is rewriting, unreadable for a moment, names nothing.
    writeFileSync(join(home, "agent-host", "models_cache.json"), JSON.stringify({ grok_version: "2.0.13", models: { "0003": { name: "composer-2.5", contextTokenLimit: 1000000 } } }));
    expect((await read(undefined, { GROK_HOME: home }))[0]!.displayName).toBe("Composer 2.5 · fast=false · 1M context");
    writeFileSync(join(home, "agent-host", "models_cache.json"), '{"grok_version": "2.0.13", "models": {');
    expect((await read(undefined, { GROK_HOME: home }))[0]!.displayName).toBe("Composer 2.5 · fast=false");
    expect((await read())[0]!.displayName).toBe("Composer 2.5 · fast=false");
  });

  // Kiln Run It Again AC-RETRY-01: only an error that denies the read refuses a launch.
  it("tells an error of Grok Build's own from one that refuses the read", async () => {
    const answered = (message: string) => read(undefined, { KILN_CURSOR_FIXTURE: "unreadable", KILN_CURSOR_FIXTURE_ERROR: message }).catch((error: Error) => error);
    const [own, denied, signedOut] = await Promise.all(["internal error", "access denied", "Please log in first"].map(answered));
    expect(own).toBeInstanceOf(MetadataUnanswered); expect((own as Error).message).toContain("internal error");
    for (const refusal of [denied, signedOut]) { expect(refusal).not.toBeInstanceOf(MetadataUnanswered); expect((refusal as Error).message).toContain("Grok Build refused the model catalog request"); }
  });

  it("keeps the last list, as unanswered, after an error that refuses nothing, and drops it after a refusal", async () => {
    const env: NodeJS.ProcessEnv = { ...sandbox.env, KILN_CURSOR_FIXTURE: "personal", KILN_CURSOR_FIXTURE_GROK: "1" };
    const info = new AgentInfo({ agentId: "cursor", executable: { claude: "unused", cursor }, cwd: sandbox.root, claudeCwd: sandbox.root, env });
    try {
      await info.refresh();
      const offered = info.state.models?.map(entry => entry.value);
      expect(offered).toContain("composer-2.5[fast=false]"); expect(info.state.unanswered).toBeUndefined();
      Object.assign(env, { KILN_CURSOR_FIXTURE: "unreadable", KILN_CURSOR_FIXTURE_ERROR: "internal error" });
      await info.refresh();
      expect(info.state.models?.map(entry => entry.value)).toEqual(offered); expect(info.state.unanswered).toContain("internal error");
      env.KILN_CURSOR_FIXTURE_ERROR = "access denied";
      await info.refresh();
      expect(info.state.models).toBeUndefined(); expect(info.state.unanswered).toBeUndefined();
      expect(info.state.blockers).toEqual([expect.stringContaining("Grok Build refused the model catalog request")]);
    } finally { info.close(); }
  });

  it("publishes the entries and names the account it read them for", async () => {
    const published: string[][] = [];
    let scope = "";
    await read({ publish: entries => published.push(entries.map(entry => entry.value)), scope: id => { scope = id; } });
    expect(published).toEqual([["composer-2.5[fast=false]", "claude-opus-4-8[reasoning_effort=high]"]]);
    expect(JSON.parse(scope)).toMatchObject({ user: "fixture-user", version: "2.0.13" });
  });
});
