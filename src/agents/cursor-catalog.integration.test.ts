// Cursor's model catalog from ACP's read-only model list (Kiln Cursor CLI and Ordered Fallbacks AC-MODEL-01;
// technical design, "Choosing and saving a model" and "Cursor CLI 2.x (Grok Build)"), read from the native-CLI
// stand-in listing the models as Cursor CLI 2.0.13 does. The stand-in fails any picker change, so every read
// here also proves the catalog sets nothing in the person's own model preference.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { readCursorCatalog } from "./cursor-catalog.js";
import { installCursorPicker } from "../test-support/cursor-picker-fixture.js";
import { createSandbox } from "../test-support/git-repositories.js";

let sandbox: ReturnType<typeof createSandbox>;
let cursor: string;
beforeAll(() => { sandbox = createSandbox(); cursor = installCursorPicker(sandbox.root); });
afterAll(async () => { await sandbox.cleanup(); });
const read = (request?: Parameters<typeof readCursorCatalog>[2]) =>
  readCursorCatalog(cursor, { cwd: sandbox.root, env: { ...sandbox.env, KILN_CURSOR_FIXTURE: "personal", KILN_CURSOR_FIXTURE_GROK: "1" }, signal: AbortSignal.timeout(20000) }, request);

describe("the catalog on Cursor CLI 2.x", () => {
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

  it("publishes the entries and names the account it read them for", async () => {
    const published: string[][] = [];
    let scope = "";
    await read({ publish: entries => published.push(entries.map(entry => entry.value)), scope: id => { scope = id; } });
    expect(published).toEqual([["composer-2.5[fast=false]", "claude-opus-4-8[reasoning_effort=high]"]]);
    expect(JSON.parse(scope)).toMatchObject({ user: "fixture-user", version: "2026.11.22-fixture" });
  });
});
