// A change saved for this PRD only, through the Model defaults page's route against real Git and
// real settings files (Kiln Model Modes AC-SAVE-04, AC-SAVE-05; Kiln Accounts and Usage AC-VIEW-02,
// AC-VIEW-07 and AC-MODELS-02; technical design "HTTP" and
// "Storage"): the PRD takes its choices from its own copy, which reaches no other PRD and not the
// defaults, adds nothing to the repository, is still there when Kiln starts again, and is forgotten
// by a reset; and the route's refusals, which only the page sees.

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import { discardResetState } from "../engine/reset.js";
import type { Engine } from "../engine/engine.js";
import { readPlanAt, recordedPlan } from "../engine/plan-reading.js";
import { modelDefaultsPath, prdSettingsPath } from "../models/model-defaults.js";
import { createHarness, type Harness } from "../test-support/engine-harness.js";
import { git } from "../test-support/git-repositories.js";
import { startLocalServer, type LocalServer } from "./local-server.js";

let harness: Harness | undefined;
let server: LocalServer | undefined;
afterEach(async () => { await server?.close(); server = undefined; await harness?.cleanup(); harness = undefined; });

/** Reads the PRD's plan into the engine, as Documents found does before Start. */
async function withPlan(h: Harness, engine: Engine, folder: string): Promise<Engine> {
  const read = readPlanAt(h.repository, `docs/prds/${folder}`);
  if (!read.ok) throw new Error(read.problem);
  engine.record.plan = recordedPlan(read.plan);
  engine.modelChoicesChanged();
  await engine.refreshAgents();
  return engine;
}

async function opened() {
  const h = harness = await createHarness({ sessions: [], extraFolders: ["gift-cards"] });
  await withPlan(h, h.engine, "customer-returns");
  server = await startLocalServer({ engine: h.engine, port: 0, folderName: "customer-returns", featureName: "Customer returns", token: h.engine.record.token });
  const address = server.address;
  const headers = { "X-Kiln-Token": h.engine.record.token, "Content-Type": "application/json", Origin: new URL(address).origin };
  const post = async (body: unknown) => { const response = await fetch(new URL("/api/model-defaults", address), { method: "POST", headers, body: JSON.stringify(body) }); return { status: response.status, body: await response.json() as Record<string, unknown> }; };
  const get = async () => { const response = await fetch(new URL("/api/model-defaults", address), { headers }); return { status: response.status, body: await response.json() as Record<string, unknown> }; };
  const json = (path: string) => JSON.parse(readFileSync(path, "utf8")) as unknown;
  return { h, post, get, json, defaults: modelDefaultsPath(h.env), own: prdSettingsPath(h.stateDirectory) };
}

describe("a change saved for this PRD only (AC-SAVE-04)", () => {
  it("gives the PRD its own copy, which reaches no other PRD, adds nothing to the repository, outlasts a restart of Kiln and is forgotten by a reset", async () => {
    const { h, post, get, json, defaults, own } = await opened();
    const status = () => git(h.sandbox, h.repository, "status", "--porcelain", "--untracked-files=all");
    const clean = status();
    const sonnet = { agentId: "claude_code", family: "sonnet", effort: "low" };
    expect((await post({ save: { target: "every_prd", changes: { rows: { standard: { first: sonnet } } } } })).status).toBe(200);
    expect(await get()).toMatchObject({ status: 200, body: { source: "defaults", prd: "Customer returns", holdsSettings: true } });

    // Saved for this PRD only: the copy starts from what Model defaults holds, with the change.
    const saved = await post({ save: { target: "this_prd", changes: { fallback: { use: "everything" } } } });
    expect(saved).toMatchObject({ status: 200, body: { source: "prd", prd: "Customer returns", fallback: { use: "everything", enabled: true, threshold: 95 }, rows: { standard: { first: { familyName: "Sonnet", set: true }, fallback: { set: false } } } } });
    expect(json(own)).toEqual({ schemaVersion: 7, rows: { standard: { first: sonnet } }, fallback: { use: "everything" }, changedHere: ["fallback"] });
    expect(json(defaults)).toEqual({ schemaVersion: 6, rows: { standard: { first: sonnet } } });
    // Its activities that haven't started take their choices and fallbacks from the copy, at once.
    expect(h.engine.notStartedChoice("3")).toMatchObject({ agentId: "codex", ownSettings: true });
    // The copy is kept outside every repository.
    expect(status()).toBe(clean);

    // A change saved later for every PRD from another PRD's page doesn't reach it; that PRD and the defaults get it.
    const other = await withPlan(h, await h.engineFor("gift-cards"), "gift-cards");
    const second = await startLocalServer({ engine: other, port: 0, folderName: "gift-cards", featureName: "Gift cards", token: other.record.token });
    try {
      expect(other.notStartedChoice("3")).toMatchObject({ agentId: "claude_code", model: "sonnet", from: "model_defaults" });
      const response = await fetch(new URL("/api/model-defaults", second.address), { method: "POST", headers: { "X-Kiln-Token": other.record.token, "Content-Type": "application/json", Origin: new URL(second.address).origin }, body: JSON.stringify({ save: { target: "every_prd", changes: { rows: { standard: { first: { ...sonnet, effort: "high" } } } } } }) });
      expect(response.status).toBe(200);
      expect(await response.json()).toMatchObject({ source: "defaults", prd: "Gift cards" });
      expect(other.notStartedChoice("3")).toMatchObject({ model: "sonnet", effort: "high", from: "model_defaults" });
      expect(other.settingsInForce.source).toBe("defaults");
    } finally { await second.close(); other.close(); }
    expect(json(own)).toEqual({ schemaVersion: 7, rows: { standard: { first: sonnet } }, fallback: { use: "everything" }, changedHere: ["fallback"] });

    // Kiln stopped and started again: the PRD still has its own settings.
    const again = await withPlan(h, h.reopen(), "customer-returns");
    expect(again.settingsInForce.source).toBe("prd");
    expect(again.notStartedChoice("3")).toMatchObject({ agentId: "codex", ownSettings: true });

    // A reset of Kiln for the PRD forgets them with the rest of its state, and the PRD follows the defaults again (SAVE-007).
    discardResetState(h.stateDirectory);
    expect(existsSync(own)).toBe(false);
    again.modelChoicesChanged();
    expect(again.settingsInForce.source).toBe("defaults");
    expect(again.notStartedChoice("3")).toMatchObject({ agentId: "claude_code", model: "sonnet", effort: "high", from: "model_defaults" });
  });

  it("returns to the defaults with useDefaults, and refuses what the page can't save, changing nothing", async () => {
    const { h, post, get, json, defaults, own } = await opened();
    expect((await post({ save: { target: "this_prd", changes: { mode: "one_model", oneModel: { agentId: "claude_code", family: "sonnet", effort: "low" } } } })).body).toMatchObject({ source: "prd", mode: "one_model" });
    expect(h.engine.notStartedChoice("3")).toMatchObject({ model: "sonnet", effort: "low", from: "one_model" });
    const before = readFileSync(own, "utf8");

    // Malformed bodies, the bodies the page sent before it saved on Save among them: 400.
    for (const body of [{}, { set: { row: "standard", first: { agentId: "claude_code", family: "opus", effort: "low" } } }, { restore: true }, { fallback: { enabled: true } }, { save: { target: "all", changes: { restore: true } } }, { save: { target: "this_prd", changes: {} } }, { save: { target: "this_prd", changes: { mode: "fastest" } } }, { save: { target: "this_prd", changes: { rows: { tiny: { first: { agentId: "codex", family: "sol" } } } } } }, { save: { target: "this_prd", changes: { rows: { standard: {} } } } }, { save: { target: "this_prd", changes: { fallback: { use: "always" } } } }, { save: { target: "this_prd", changes: { fallback: { enabled: true } } } }, { useDefaults: false }, { save: { target: "this_prd", changes: { restore: true } }, useDefaults: true }]) {
      expect((await post(body)).status, JSON.stringify(body)).toBe(400);
    }
    // A choice or value Kiln won't save: 422 with the reason.
    expect(await post({ save: { target: "this_prd", changes: { fallback: { threshold: 0 } } } })).toEqual({ status: 422, body: { ok: false, reason: "The threshold is a whole-number percent from 1 to 100." } });
    expect(await post({ save: { target: "this_prd", changes: { rows: { standard: { fallback: { agentId: "claude_code", family: "opus", effort: "high" } } } } } })).toMatchObject({ status: 422, body: { reason: expect.stringContaining("would both be on Claude Code") } });
    // A save for every PRD from this PRD's page is checked against Model defaults alone, and a refusal writes nothing.
    writeFileSync(defaults, JSON.stringify({ schemaVersion: 2, rows: { standard: { first: { agentId: "codex", family: "sol", effort: "high" }, fallback: { agentId: "claude_code", family: "opus", effort: "high" } } } }));
    expect(await post({ save: { target: "every_prd", changes: { rows: { standard: { first: { agentId: "claude_code", family: "opus", effort: "low" } } } } } })).toMatchObject({ status: 422, body: { reason: expect.stringMatching(/^The Standard row's first choice and fallback would both be on Claude Code\./) } });
    expect(readFileSync(own, "utf8")).toBe(before);

    // One that is saved writes Model defaults alone: the PRD's own settings stay as they were (Kiln Accounts and Usage AC-VIEW-02).
    const conflicting = readFileSync(defaults, "utf8");
    writeFileSync(defaults, JSON.stringify({ schemaVersion: 2 }));
    expect(await post({ save: { target: "every_prd", changes: { fallback: { use: "threshold", threshold: 80 } } } })).toMatchObject({ status: 200, body: { view: "every_prd", fallback: { use: "threshold", threshold: 80 }, saved: { target: "every_prd" } } });
    expect(json(defaults)).toEqual({ schemaVersion: 6, fallback: { use: "threshold", thresholds: { claude_code: 80, codex: 80, cursor: 80, antigravity: 80 } } });
    expect(readFileSync(own, "utf8")).toBe(before);
    writeFileSync(defaults, conflicting);

    // Own settings that can't be read: the read and every save answer 409 with the file and whether Use my defaults here is allowed.
    writeFileSync(own, "{ broken");
    const unread = { source: "prd", path: own, canRestore: true, reason: expect.stringContaining("isn't valid JSON") };
    const damaged = await get();
    expect(damaged).toMatchObject({ status: 409, body: { ...unread, revision: expect.any(String) } });
    writeFileSync(own, before);
    expect(await post({ useDefaults: true, revision: damaged.body.revision })).toMatchObject({ status: 409, body: { reason: expect.stringMatching(/changed/i) } });
    expect(readFileSync(own, "utf8")).toBe(before);
    writeFileSync(own, "{ broken");
    expect(await post({ save: { target: "this_prd", changes: { restore: true } } })).toMatchObject({ status: 409, body: unread });
    expect(readFileSync(own, "utf8")).toBe("{ broken");
    // Use my defaults here removes them at once, and the PRD follows the defaults again.
    expect(await post({ useDefaults: true })).toMatchObject({ status: 200, body: { source: "defaults", mode: "recommended" } });
    expect(existsSync(own)).toBe(false);
    expect(h.engine.notStartedChoice("3")).toMatchObject({ agentId: "codex", from: "model_defaults" });
    expect(json(defaults)).toMatchObject({ rows: { standard: { first: { agentId: "codex" } } } });

    // Over Model defaults that can't be read, useDefaults still removes the PRD's own settings, then answers with their error.
    writeFileSync(own, JSON.stringify({ schemaVersion: 2 }));
    writeFileSync(defaults, "{ broken");
    expect(await get()).toMatchObject({ status: 200, body: { source: "prd", holdsSettings: true } });
    expect(await post({ useDefaults: true })).toMatchObject({ status: 409, body: { source: "defaults", path: defaults, canRestore: true } });
    expect(existsSync(own)).toBe(false);
    // Creating own settings copies Model defaults, so it is refused while they can't be read.
    expect(await post({ save: { target: "this_prd", changes: { fallback: { use: "everything" } } } })).toMatchObject({ status: 409, body: { source: "defaults" } });
    expect(existsSync(own)).toBe(false);
  });
});

describe("how models are picked, saved for this PRD only (Kiln Accounts and Usage AC-MODELS-02, AC-VIEW-07)", () => {
  const opus = { agentId: "claude_code", family: "opus", effort: "high" };
  const sonnet = { agentId: "claude_code", family: "sonnet", effort: "low" };

  it("applies to this PRD alone at once, gives it its own settings while what the page shows differs from the defaults, and returns it to the defaults when it matches", async () => {
    const { h, post, json, defaults, own } = await opened();
    // The page's saves for this PRD only: a mode changed to one model carries the one model shown.
    const pick = (changes: Record<string, unknown>) => post({ save: { target: "this_prd", changes } });
    const other = await withPlan(h, await h.engineFor("gift-cards"), "gift-cards");
    try {
      expect((await post({ save: { target: "every_prd", changes: { fallback: { use: "threshold", threshold: 80 } } } })).status).toBe(200);
      const defaultsBefore = readFileSync(defaults, "utf8");

      // One model for everything: own settings created from Model defaults, carrying the one model.
      expect(await pick({ mode: "one_model", oneModel: opus })).toMatchObject({ status: 200, body: { source: "prd", mode: "one_model", oneModel: opus, fallback: { use: "threshold", threshold: 80 }, saved: { target: "this_prd" } } });
      expect(json(own)).toEqual({ schemaVersion: 7, changedHere: ["mode"], mode: "one_model", oneModel: opus, fallback: { use: "threshold", thresholds: { claude_code: 80, codex: 80, cursor: 80, antigravity: 80 } } });
      expect(h.engine.notStartedChoice("3")).toMatchObject({ agentId: "claude_code", model: "opus", effort: "high", from: "one_model", ownSettings: true });
      // Nothing changes for another PRD or the defaults.
      expect(readFileSync(defaults, "utf8")).toBe(defaultsBefore);
      expect(other.notStartedChoice("3")).toMatchObject({ from: "model_defaults" });

      // Picking the one model's agent, model or effort applies at once too.
      expect(await pick({ oneModel: sonnet })).toMatchObject({ status: 200, body: { source: "prd", mode: "one_model", oneModel: { family: "sonnet", effort: "low" } } });
      expect(h.engine.notStartedChoice("3")).toMatchObject({ model: "sonnet", effort: "low", from: "one_model" });

      // Back to a model for each kind of work: what the page shows equals the defaults, the hidden one model apart, so the PRD follows them again.
      expect(await pick({ mode: "recommended" })).toMatchObject({ status: 200, body: { source: "defaults", mode: "recommended", follows: true, saved: { target: "this_prd", followsAgain: true } } });
      expect(existsSync(own)).toBe(false);
      expect(h.engine.notStartedChoice("3")).toMatchObject({ from: "model_defaults" });
      expect(h.engine.notStartedChoice("3")).not.toHaveProperty("ownSettings");

      // A PRD whose own settings still differ in another field the page shows keeps them after the same choice.
      expect((await pick({ mode: "one_model", oneModel: sonnet, fallback: { use: "everything" } })).status).toBe(200);
      const kept = await pick({ mode: "recommended" });
      expect(kept).toMatchObject({ status: 200, body: { source: "prd", mode: "recommended", fallback: { use: "everything" }, saved: { target: "this_prd" } } });
      expect((kept.body.saved as Record<string, unknown>)).not.toHaveProperty("followsAgain");
      expect(json(own)).toMatchObject({ mode: "recommended", fallback: { use: "everything" } });
      // And the defaults saying one model, a save of the same one model returns the PRD to them.
      expect((await post({ useDefaults: true })).status).toBe(200);
      writeFileSync(defaults, JSON.stringify({ schemaVersion: 2, mode: "one_model", oneModel: sonnet }));
      expect(await pick({ mode: "recommended" })).toMatchObject({ status: 200, body: { source: "prd", mode: "recommended" } });
      expect(await pick({ mode: "one_model", oneModel: sonnet })).toMatchObject({ status: 200, body: { source: "defaults", mode: "one_model", oneModel: { family: "sonnet" } } });
      expect(existsSync(own)).toBe(false);

      writeFileSync(defaults, defaultsBefore);

      // Each difference the comparison covers keeps the PRD's own settings: a row's side, the threshold alone, and the one model under one model.
      expect(await pick({ rows: { standard: { first: sonnet } } })).toMatchObject({ status: 200, body: { source: "prd", rows: { standard: { first: { family: "sonnet" } } } } });
      expect((await post({ useDefaults: true })).status).toBe(200);
      expect(await pick({ fallback: { threshold: 70 } })).toMatchObject({ status: 200, body: { source: "prd", fallback: { use: "threshold", threshold: 70 } } });
      expect((await post({ useDefaults: true })).status).toBe(200);
      writeFileSync(defaults, JSON.stringify({ schemaVersion: 2, mode: "one_model", oneModel: sonnet }));
      expect(await pick({ oneModel: opus })).toMatchObject({ status: 200, body: { source: "prd", mode: "one_model", oneModel: { family: "opus" } } });
      expect((await post({ useDefaults: true })).status).toBe(200);

      // Own settings over Model defaults that can't be read: the change is written as usual, and the PRD keeps them, never moving onto a file Kiln can't read.
      writeFileSync(defaults, defaultsBefore);
      expect((await pick({ mode: "one_model", oneModel: opus })).body).toMatchObject({ source: "prd" });
      writeFileSync(defaults, "{ broken");
      expect(await pick({ mode: "recommended" })).toMatchObject({ status: 200, body: { source: "prd", mode: "recommended" } });
      expect(existsSync(own)).toBe(true);
      expect((await post({ useDefaults: true })).status).toBe(409);
      writeFileSync(defaults, defaultsBefore);

      // Refusals change nothing: the Models block's old request is 400, a model Kiln won't save 422, and Model defaults that can't be read 409.
      expect(await post({ choose: { mode: "one_model" } })).toMatchObject({ status: 400, body: { reason: "choose is no longer accepted. Send save with a target." } });
      expect(await pick({ oneModel: { agentId: "claude_code", family: "nonesuch", effort: "high" } })).toMatchObject({ status: 422 });
      expect(existsSync(own)).toBe(false);
      writeFileSync(defaults, "{ broken");
      expect(await pick({ mode: "recommended" })).toMatchObject({ status: 409, body: { source: "defaults", path: defaults } });
      expect(existsSync(own)).toBe(false);
    } finally { other.close(); }
  });

  it("reaches the activities that haven't started in a run underway", async () => {
    const { h, post } = await opened();
    h.engine.record.startedAt = new Date().toISOString();
    expect(await post({ save: { target: "this_prd", changes: { mode: "one_model", oneModel: opus } } })).toMatchObject({ status: 200, body: { source: "prd", mode: "one_model" } });
    expect(h.engine.notStartedChoice("3")).toMatchObject({ agentId: "claude_code", model: "opus", effort: "high", from: "one_model" });
  });
});
