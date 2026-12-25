// Model defaults' two views and its one save for each change, through the local server against
// real Git with the stand-in claude (Kiln Accounts and Usage AC-VIEW-01, AC-VIEW-02, AC-VIEW-03,
// AC-VIEW-07, AC-VIEW-08, AC-MODELS-03; technical design "Model Defaults" and "Interfaces", HTTP):
// what each view reads, which one file a save writes and what its answer says, a PRD returning to
// the defaults, and the audits going back to the Audits row when the PRD's record holds a choice
// for them, before Start, in a run underway and in a complete run, with each refusal writing
// nothing.

import { existsSync, readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { installCodexMetadataFixture } from "../test-support/codex-metadata-fixture.js";
import { createHarness, type Harness, type ScenarioSession } from "../test-support/engine-harness.js";
import { startLocalServer, type LocalServer } from "../server/local-server.js";
import { modelDefaultsPath, type FamilyChoice } from "../models/model-defaults.js";
import { readPrdRecord } from "../state/records.js";
import type { Engine } from "./engine.js";
import { readPlanAt, recordedPlan } from "./plan-reading.js";
import { buildSnapshot, type PhaseView } from "./snapshot.js";

let harness: Harness | undefined;
let server: LocalServer | undefined;
afterEach(async () => { vi.restoreAllMocks(); await server?.close(); server = undefined; await harness?.cleanup(); harness = undefined; });

async function fixture(sessions: ScenarioSession[] = [], withCodex = false) {
  const h = harness = await createHarness({ sessions });
  if (withCodex) {
    const codex = installCodexMetadataFixture(h.sandbox);
    codex.set({ models: [["gpt-6.2-sol", ["low", "high", "xhigh"]]] });
    Object.assign(h.env, { KILN_CODEX_METADATA: codex.env.KILN_CODEX_METADATA });
    Object.assign(h.tools, { codex: codex.executable });
  }
  const read = readPlanAt(h.repository, "docs/prds/customer-returns");
  if (!read.ok) throw new Error(read.problem);
  h.engine.record.plan = recordedPlan(read.plan);
  h.engine.modelChoicesChanged();
  await h.engine.refreshAgents();
  server = await startLocalServer({ engine: h.engine, port: 0, folderName: "customer-returns", featureName: "Customer returns", token: h.engine.record.token });
  return h;
}

type Answer = { status: number; body: Record<string, unknown>; exit: string | null };
async function post(path: string, body: unknown): Promise<Answer> {
  const response = await fetch(new URL(path, server!.address), { method: "POST", headers: { "X-Kiln-Token": harness!.engine.record.token, "Content-Type": "application/json", Origin: new URL(server!.address).origin }, body: JSON.stringify(body) });
  return { status: response.status, body: await response.json() as Record<string, unknown>, exit: response.headers.get("X-Kiln-Exit") };
}
async function get(path: string): Promise<Answer> {
  const response = await fetch(new URL(path, server!.address), { headers: { "X-Kiln-Token": harness!.engine.record.token } });
  return { status: response.status, body: await response.json() as Record<string, unknown>, exit: response.headers.get("X-Kiln-Exit") };
}
const save = (target: "every_prd" | "this_prd", changes: Record<string, unknown>) => post("/api/model-defaults", { save: { target, changes } });

const defaultsFile = (h: Harness) => modelDefaultsPath(h.env);
const ownFile = (h: Harness) => h.engine.settingsPaths.settingsPath;
const json = (path: string) => JSON.parse(readFileSync(path, "utf8")) as Record<string, unknown>;
const opus = (effort: string) => ({ agentId: "claude_code", family: "opus", effort });
const sonnet = (effort: string) => ({ agentId: "claude_code", family: "sonnet", effort });
const rows = (engine: Engine): PhaseView[] => buildSnapshot(engine).activities ?? [];
const row = (engine: Engine, id: string) => rows(engine).find(one => one.id === id);
/** The PRD's own choice for its audits, as `POST /api/model` and Change on an audit's row save it. */
const ownAudits = { agentId: "claude_code" as const, model: "sonnet", effort: "low" };
const auditsEntry = (h: Harness) => readPrdRecord(h.stateDirectory)!.settings.modelChoices.audits;

describe("the two views of Model defaults (AC-VIEW-01, AC-VIEW-02)", () => {
  it("reads Model defaults in Every PRD whatever the PRD has, and the settings in force in This PRD only, each saying whether the PRD follows the defaults", async () => {
    const h = await fixture();
    expect((await get("/api/model-defaults")).body).toMatchObject({ view: "every_prd", source: "defaults", follows: true, prd: "Customer returns" });
    expect((await get("/api/model-defaults?view=this_prd")).body).toMatchObject({ view: "this_prd", source: "defaults", follows: true });
    expect(await save("this_prd", { fallback: { use: "everything" } })).toMatchObject({ status: 200, body: { view: "this_prd", source: "prd", follows: false, fallback: { use: "everything" }, saved: { target: "this_prd" } } });
    // The settings in force are now the PRD's own, which no view of every PRD shows.
    expect((await get("/api/model-defaults")).body).toMatchObject({ view: "this_prd", source: "prd", follows: false, fallback: { use: "everything" } });
    expect((await get("/api/model-defaults?view=every_prd")).body).toMatchObject({ view: "every_prd", source: "defaults", follows: false, fallback: { use: "never" } });
    expect(existsSync(defaultsFile(h))).toBe(false);
    expect(await get("/api/model-defaults?view=both")).toMatchObject({ status: 400, body: { reason: "view is every_prd or this_prd." } });
    // Each family carries its newest model's ID for every agent, which the picker passes to the counted-limits rule.
    const agents = (await get("/api/model-defaults")).body.agents as { agentId: string; families: { family: string; model?: string }[] }[];
    expect(agents.find(agent => agent.agentId === "claude_code")!.families.find(family => family.family === "opus")).toMatchObject({ model: "opus" });
  });
});

describe("one save writes one file, and its answer says where it was saved (AC-VIEW-02, AC-VIEW-07, AC-VIEW-08)", () => {
  it("saves for every PRD to Model defaults alone from a PRD with its own settings, and returns the PRD to the defaults when its settings come to match", async () => {
    const h = await fixture();
    expect((await save("this_prd", { fallback: { use: "everything" } })).status).toBe(200);
    const own = readFileSync(ownFile(h), "utf8");
    // A save for every PRD answers with Model defaults' view and leaves the PRD's own settings as they were.
    const every = await save("every_prd", { rows: { standard: { first: sonnet("low") } } });
    expect(every).toMatchObject({ status: 200, body: { view: "every_prd", source: "defaults", follows: false, rows: { standard: { first: { family: "sonnet", effort: "low", set: true } } }, fallback: { use: "never" }, saved: { target: "every_prd" } } });
    expect((every.body.saved as object)).not.toHaveProperty("followsAgain");
    expect(readFileSync(ownFile(h), "utf8")).toBe(own);
    expect(json(defaultsFile(h))).toMatchObject({ rows: { standard: { first: sonnet("low") } } });
    // The PRD's own settings differ from the defaults in two things; the save that ends the last difference removes them.
    expect(await save("this_prd", { rows: { standard: { first: sonnet("low") } } })).toMatchObject({ status: 200, body: { source: "prd", follows: false, saved: { target: "this_prd" } } });
    const again = await save("this_prd", { fallback: { use: "never" } });
    expect(again).toMatchObject({ status: 200, body: { view: "this_prd", source: "defaults", follows: true, saved: { target: "this_prd", followsAgain: true } } });
    expect(existsSync(ownFile(h))).toBe(false);
    // A save that leaves a PRD already following the defaults with nothing of its own says so with no followsAgain.
    const still = await save("this_prd", { fallback: { use: "never" } });
    expect(still).toMatchObject({ status: 200, body: { source: "defaults", follows: true, saved: { target: "this_prd" } } });
    expect(still.body.saved).toEqual({ target: "this_prd" });
    expect(existsSync(ownFile(h))).toBe(false);
  });

  it("removes the PRD's own settings at once with Use my defaults here, and no longer accepts the Models block's choose (AC-VIEW-03)", async () => {
    const h = await fixture();
    expect((await save("this_prd", { mode: "one_model", oneModel: sonnet("high") })).status).toBe(200);
    expect(await post("/api/model-defaults", { choose: { mode: "recommended" } })).toMatchObject({ status: 400, body: { ok: false, reason: "choose is no longer accepted. Send save with a target." } });
    expect(json(ownFile(h))).toMatchObject({ mode: "one_model" });
    expect(await post("/api/model-defaults", { useDefaults: true })).toMatchObject({ status: 200, body: { view: "this_prd", source: "defaults", follows: true, mode: "recommended", saved: { target: "this_prd", followsAgain: true } } });
    expect(existsSync(ownFile(h))).toBe(false);
    // While the pull request session is being launched, the rows it closes keep what they ran with (Kiln Follow Your Run UI AC-DEFAULTS-02).
    expect((await save("this_prd", { rows: { standard: { first: sonnet("low") } } })).status).toBe(200);
    const moments = h.engine.settingMoments;
    vi.spyOn(h.engine, "settingMoments", "get").mockReturnValue({ ...moments, launching: "pull_request" });
    expect((await post("/api/model-defaults", { useDefaults: true })).status).toBe(200);
    expect(existsSync(ownFile(h))).toBe(false);
    expect(buildSnapshot(h.engine).modelsTab!.table!.rows.standard).toMatchObject({ canChange: false, first: { family: "sonnet", effort: "low" } });
    // Save as my defaults keeps them too.
    vi.restoreAllMocks();
    delete h.engine.record.modelRowsOver;
    expect((await save("this_prd", { rows: { standard: { first: sonnet("low") } } })).status).toBe(200);
    delete h.engine.record.modelRowsOver;
    const { revision } = (await get("/api/model-defaults?view=this_prd")).body;
    vi.spyOn(h.engine, "settingMoments", "get").mockReturnValue({ ...moments, launching: "pull_request" });
    expect(await post("/api/model-defaults", { saveAsDefaults: true, revision })).toMatchObject({ status: 200 });
    expect(readPrdRecord(h.stateDirectory)!.modelRowsOver?.rows.standard).toMatchObject({ first: { family: "sonnet", effort: "low" } });
  });

  it("saves one position of a row, its removal, or both positions of a swap in one save", async () => {
    const h = await fixture([], true);
    const codex = { agentId: "codex", family: "sol", effort: "high" };
    // A Codex family carries its newest model's ID too: the picker's headline compares a Codex limit's model with it (AC-DEFAULTS-04).
    const agents = (await get("/api/model-defaults")).body.agents as { agentId: string; families: { family: string; model?: string }[] }[];
    expect(agents.find(agent => agent.agentId === "codex")!.families.find(family => family.family === "sol")).toMatchObject({ model: "gpt-6.2-sol" });
    expect(await save("every_prd", { rows: { standard: { removeFallback: 1 } } })).toMatchObject({ status: 200, body: { rows: { standard: { fallbacks: [] } } } });
    expect(await save("every_prd", { rows: { standard: { fallback: codex } } })).toMatchObject({ status: 200, body: { rows: { standard: { fallbacks: [{ agentId: "codex", family: "sol" }] } } } });
    // The two positions trade places in one save, which the row's check passes as it stands after the whole change.
    expect(await save("every_prd", { rows: { standard: { first: codex, fallback: opus("medium") } } })).toMatchObject({ status: 200, body: { rows: { standard: { first: { agentId: "codex" }, fallbacks: [{ agentId: "claude_code", family: "opus", effort: "medium" }] } } } });
    // One position alone that would leave both on one agent is refused, and nothing is written.
    const before = readFileSync(defaultsFile(h), "utf8");
    expect(await save("every_prd", { rows: { standard: { fallback: codex } } })).toMatchObject({ status: 422, body: { ok: false, reason: expect.stringContaining("would both be on Codex") } });
    expect(await save("every_prd", { rows: { standard: { removeFallback: 2 } } })).toMatchObject({ status: 422, body: { reason: "There is no fallback in that position." } });
    expect(await save("every_prd", { rows: { standard: { removeFallback: 3 } } })).toMatchObject({ status: 400 });
    expect(readFileSync(defaultsFile(h), "utf8")).toBe(before);
  });
});

describe("the audits' and the pull request's rows before Start (AC-MODELS-03, MODELS-004; Kiln Cursor CLI and Ordered Fallbacks AC-ROUTE-05)", () => {
  it("lists the Delivery audit, Test audit and Pull request rows with what each will run on and Change (Kiln Follow Your Run UI AC-PLAN-02)", async () => {
    const h = await fixture();
    const planned = rows(h.engine).filter(one => one.plannedActivity);
    expect(planned.map(one => [one.id, one.kind, one.title, one.state])).toEqual([["planned-delivery-audit", "delivery_audit", "Delivery audit", "planned"], ["planned-test-audit", "test_audit", "Test audit", "planned"], ["planned-pull-request", "final_delivery", "Pull request", "planned"]]);
    for (const one of planned) {
      expect(one.model).toMatchObject({ state: "will_run_on", from: "model_defaults", choice: { agent: "Claude Code", modelName: "Opus 5.5", effort: "high" } });
      // Each row's choices with their standings (Kiln Home Status and Navigation AC-BILL-05).
      expect(one.model!.choices).toEqual([{ slot: 0, standing: "used", choice: { agent: "Claude Code", agentId: "claude_code", model: "opus", modelName: "Opus 5.5", effort: "high" } }]);
      expect(one.model).toMatchObject({ change: { available: true } });
      expect(one.model).not.toHaveProperty("useDefault");
    }
    // The rows follow the Audits row as it is saved for this PRD.
    expect((await save("this_prd", { rows: { audits: { first: sonnet("low") } } })).status).toBe(200);
    expect(row(h.engine, "planned-test-audit")!.model).toMatchObject({ choice: { modelName: "Sonnet 5.5", effort: "low" } });
    // The pull request row follows its own Pull request row of Model defaults, not the Audits row.
    expect(row(h.engine, "planned-pull-request")!.model).toMatchObject({ choice: { modelName: "Opus 5.5", effort: "high" } });
    expect((await save("this_prd", { rows: { pull_request: { first: sonnet("medium") } } })).status).toBe(200);
    expect(row(h.engine, "planned-pull-request")!.model!.choices).toEqual([{ slot: 0, standing: "used", choice: expect.objectContaining({ agent: "Claude Code", modelName: "Sonnet 5.5", effort: "medium" }) }]);
    expect(row(h.engine, "planned-test-audit")!.model).toMatchObject({ choice: { modelName: "Sonnet 5.5", effort: "low" } });
    // With development deployments on, the session Start will authorize is Finalize delivery, and the row says so.
    const target = { repository: "github.com/acme/acme-shop", baseBranch: "develop", environment: "test-development" };
    expect(await h.engine.changeSettings({ developmentDeployments: { enabled: true, targets: [{ target, confirmedTarget: target, confirmedNonProduction: true }] } })).toMatchObject({ ok: true });
    expect(row(h.engine, "planned-pull-request")).toMatchObject({ title: "Finalize delivery", kind: "final_delivery" });
  });

  it("says of each audit row's and the pull request row's choices which will be used and which is skipped, and why", async () => {
    const h = await fixture([], true);
    const standings = (id: string) => row(h.engine, id)!.model!.choices!.map(one => [one.slot, one.choice.agent, one.standing, one.why]);
    // At a threshold the first choice is used, and the fallback, whose usage this computer can't read, is skipped with why.
    expect((await save("every_prd", { fallback: { use: "threshold", threshold: 95 } })).status).toBe(200);
    for (const id of ["planned-delivery-audit", "planned-test-audit", "planned-pull-request"]) expect(standings(id), id).toEqual([[0, "Claude Code", "used", undefined], [1, "Codex", "skipped", "Codex's usage couldn't be read."]]);
    // Always: the first choice is skipped, with why, and the fallback is used.
    expect((await save("every_prd", { fallback: { use: "everything" } })).status).toBe(200);
    for (const id of ["planned-delivery-audit", "planned-test-audit", "planned-pull-request"]) expect(standings(id), id).toEqual([[0, "Claude Code", "skipped", "The fallback is used for everything."], [1, "Codex", "used", undefined]]);
  });
});

describe("a save of the Audits row for this PRD returns the audits to the row (AC-MODELS-03, MODELS-005)", () => {
  it("clears the record's choice before Start, even when the row's value is unchanged, so the audits run on the row the page shows", async () => {
    const h = await fixture();
    expect(await h.engine.changeModel("audits", ownAudits)).toEqual({ ok: true });
    expect(row(h.engine, "planned-delivery-audit")!.model).toMatchObject({ from: "changed", choice: { modelName: "Sonnet 5.5", effort: "low" } });
    // Done on the Audits row's first position re-sends the choice the row already shows.
    expect(await save("this_prd", { rows: { audits: { first: opus("high") } } })).toMatchObject({ status: 200, body: { saved: { target: "this_prd" } } });
    expect(auditsEntry(h)).toBe("default");
    for (const id of ["planned-delivery-audit", "planned-test-audit"]) expect(row(h.engine, id)!.model).toMatchObject({ from: "model_defaults", choice: { modelName: "Opus 5.5", effort: "high" } });
    expect(buildSnapshot(h.engine).settings.models.audits.changedByYou).toBe(false);
    // The preflight and the final pull request return to their rows the same way (Kiln Follow Your Run UI AC-PLAN-02).
    for (const [entry, kept] of [["preflight", "preflight"], ["pull_request", "pullRequest"]] as const) {
      expect(await h.engine.changeModel(entry, ownAudits)).toEqual({ ok: true });
      expect(readPrdRecord(h.stateDirectory)!.settings.modelChoices[kept]).toEqual(ownAudits);
      expect((await save("this_prd", { rows: { [entry]: { first: opus("high") } } })).status).toBe(200);
      expect(readPrdRecord(h.stateDirectory)!.settings.modelChoices[kept]).toBe("default");
    }
    expect(row(h.engine, "planned-pull-request")!.model).toMatchObject({ from: "model_defaults", choice: { modelName: "Opus 5.5" } });
  });

  it("clears a choice kept for the whole PRD on a record with no audits entry, on Restore for this PRD", async () => {
    const h = await fixture();
    h.engine.record.settings.modelChoices.kept = ownAudits;
    expect(h.engine.planEntriesGivenUp({ rows: { audits: { first: opus("high") as FamilyChoice } } })).toEqual(["audits"]);
    expect(row(h.engine, "planned-test-audit")!.model).toMatchObject({ choice: { modelName: "Sonnet 5.5", effort: "low" } });
    expect((await save("this_prd", { restore: true })).status).toBe(200);
    // The entry is set to the row's own choice, not removed, so the kept choice can't apply to the audits again.
    expect(auditsEntry(h)).toBe("default");
    expect(readPrdRecord(h.stateDirectory)!.settings.modelChoices.kept).toEqual(ownAudits);
    expect(row(h.engine, "planned-test-audit")!.model).toMatchObject({ from: "model_defaults", choice: { modelName: "Opus 5.5" } });
  });

  it("leaves the record's choice alone for every other save: a fallback position, how models are picked, the one model, a save for every PRD, Save as my defaults, and Use my defaults here", async () => {
    const h = await fixture();
    expect(await h.engine.changeModel("audits", ownAudits)).toEqual({ ok: true });
    const kept = () => expect(auditsEntry(h)).toEqual(ownAudits);
    expect((await save("this_prd", { rows: { audits: { removeFallback: 1 } } })).status).toBe(200); kept();
    expect((await save("this_prd", { rows: { standard: { first: sonnet("low") } } })).status).toBe(200); kept();
    expect((await save("this_prd", { fallback: { use: "everything" } })).status).toBe(200); kept();
    expect((await save("every_prd", { rows: { audits: { first: sonnet("high") } } })).status).toBe(200); kept();
    expect((await save("every_prd", { restore: true })).status).toBe(200); kept();
    expect((await save("this_prd", { mode: "one_model", oneModel: sonnet("high") })).status).toBe(200); kept();
    // Under One model for everything the record's choice still outranks the one model for the audits.
    expect(row(h.engine, "planned-test-audit")!.model).toMatchObject({ from: "changed", choice: { modelName: "Sonnet 5.5", effort: "low" } });
    // Saving them as the defaults first keeps the rows a launch under way is closing, as the other saves do (Kiln Follow Your Run UI AC-DEFAULTS-02).
    const keepsRows = vi.spyOn(h.engine, "holdLaunchingRows");
    expect((await post("/api/model-defaults", { saveAsDefaults: true, revision: h.engine.modelsTab.view().revision })).status).toBe(200); kept();
    expect(keepsRows).toHaveBeenCalledOnce(); keepsRows.mockRestore();
    expect((await save("this_prd", { rows: { standard: { first: opus("low") } } })).status).toBe(200); kept();
    expect((await post("/api/model-defaults", { useDefaults: true })).status).toBe(200); kept();
  });

  it("is refused whole, writing nothing, while the record can't be changed: an instruction in flight, the run being set up, or a continuation being prepared", async () => {
    const h = await fixture();
    expect(await h.engine.changeModel("audits", ownAudits)).toEqual({ ok: true });
    const attempt = () => save("this_prd", { rows: { audits: { first: sonnet("high") } } });
    const refusedWith = async (reason: string, code = "control_unavailable") => {
      const answer = await attempt();
      expect(answer).toMatchObject({ status: 409, body: { ok: false, code, reason } });
      // No `source`: this is not a file that can't be read. Neither the settings file nor the record changed.
      expect(existsSync(ownFile(h))).toBe(false);
      expect(auditsEntry(h)).toEqual(ownAudits);
    };
    const busy = vi.spyOn(h.engine.commands, "busy", "get").mockReturnValue(true);
    await refusedWith("Kiln is applying an instruction. Change the Audits row when it has finished.");
    // A save that doesn't touch the record goes ahead while an instruction is in flight.
    expect((await save("this_prd", { rows: { audits: { removeFallback: 1 } } })).status).toBe(200);
    expect((await post("/api/model-defaults", { useDefaults: true })).status).toBe(200);
    busy.mockRestore();
    h.engine.settingUp = true;
    await refusedWith("Kiln is setting up the run. Change the Audits row once it has started.");
    h.engine.settingUp = false;
    // A complete run whose continuation is being prepared or is held: the new run takes the choices copied when Continue was pressed.
    const record = h.engine.record;
    record.startedAt = record.setupCompletedAt = record.completedAt = new Date().toISOString();
    for (const state of ["preparing", "blocked"] as const) {
      record.continuation = { currentAcceptanceId: "acceptance-1", acceptances: [{ id: "acceptance-1", completedExecutionId: record.executionId!, state }], executions: [] } as unknown as NonNullable<typeof record.continuation>;
      // Every model row is fixed until the new run starts (Kiln Follow Your Run UI AC-MODELS-04).
      await refusedWith("Audits can’t be changed now: Set until the new phases start.", "setting_fixed");
    }
    // A finished run's Audits row is over; once its new phases are offered the row is open again, and
    // the record is written directly, since a continuation copies its choices.
    delete record.continuation;
    await refusedWith("Audits can’t be changed now: Done.", "setting_fixed");
    record.completedPlanCheck = { status: "available", attemptedAt: record.completedAt, errors: [], result: { added: [{ id: "4", title: "Exchanges" }] } } as unknown as NonNullable<typeof record.completedPlanCheck>;
    expect((await attempt()).status).toBe(200);
    expect(h.engine.record.settings.modelChoices.audits).toBe("default");
    expect(json(ownFile(h))).toMatchObject({ rows: { audits: { first: sonnet("high") } } });
  });

  it("says the row was saved and the audits keep their earlier choice when the record can't be written after the file was", async () => {
    const h = await fixture();
    expect(await h.engine.changeModel("audits", ownAudits)).toEqual({ ok: true });
    vi.spyOn(h.engine as unknown as { save(): void }, "save").mockImplementationOnce(() => { throw new Error("The record couldn't be written."); });
    expect(await save("this_prd", { rows: { audits: { first: sonnet("high") } } })).toEqual({ status: 500, exit: null, body: { ok: false, reason: "The Audits row was saved, but this PRD's audits keep their earlier choice. The record couldn't be written." } });
    expect(json(ownFile(h))).toMatchObject({ rows: { audits: { first: sonnet("high") } } });
    expect(auditsEntry(h)).toEqual(ownAudits);
    // The running Kiln keeps the earlier choice too, as its message says, and not only the record on disk.
    expect(h.engine.record.settings.modelChoices.audits).toEqual(ownAudits);
    expect(h.engine.planEntriesGivenUp({ rows: { audits: { first: opus("high") as FamilyChoice } } })).toEqual(["audits"]);
  });

  it("goes through the instruction journal in a run underway, and is refused while the model control is unavailable", async () => {
    // Phase 1 answers and stops at Needs you: the run is underway and nothing is running.
    const h = await fixture([{ actions: [{ result: "I think this is done." }] }]);
    await h.engine.start({ refinementConfirmed: true });
    await h.engine.settled();
    expect(h.engine.stoppedPhaseKey()).toBe("1");
    expect((await post("/api/model", { target: "audits", choice: ownAudits })).status).toBe(200);
    expect(row(h.engine, "planned-test-audit")!.model).toMatchObject({ from: "changed", useDefault: true });
    const instructions = h.engine.commands.all().length;
    // The PRD's own Audits row: Sonnet at high, which the audits now run on in place of the record's choice.
    expect(await save("this_prd", { rows: { audits: { first: sonnet("high") } } })).toMatchObject({ status: 200, body: { source: "prd", saved: { target: "this_prd" } } });
    expect(h.engine.commands.all()).toHaveLength(instructions + 1);
    expect(h.engine.commands.all().at(-1)).toMatchObject({ state: "completed", instruction: { action: "model", inputs: { audits: true, use_default: true } } });
    expect(auditsEntry(h)).toBe("default");
    expect(row(h.engine, "planned-test-audit")!.model).toMatchObject({ from: "model_defaults", choice: { modelName: "Sonnet 5.5", effort: "high" } });
    expect(row(h.engine, "planned-test-audit")!.model).not.toHaveProperty("useDefault");
    // While billing is being read the model control is withdrawn, and the save with it.
    expect((await post("/api/model", { target: "audits", choice: ownAudits })).status).toBe(200);
    const own = readFileSync(ownFile(h), "utf8");
    vi.spyOn(h.engine.billing, "busy", "get").mockReturnValue(true);
    expect(await save("this_prd", { rows: { audits: { first: sonnet("low") } } })).toMatchObject({ status: 409, body: { ok: false, code: "control_unavailable", reason: "Kiln is checking, dispatching or reconciling an instruction." } });
    expect(readFileSync(ownFile(h), "utf8")).toBe(own);
    expect(auditsEntry(h)).toEqual(ownAudits);
  });
});

describe("`POST /api/control/v1/model-defaults`, the controller's save for a command (AC-MODELS-03; \"Command line\")", () => {
  it("is advertised as a feature, runs the page's save for this PRD only, and reports a refused record write as the control's refusal", async () => {
    const h = await fixture();
    expect(((await get("/api/control/v1/capabilities")).body.features as string[])).toContain("model_defaults");
    expect(await h.engine.changeModel("audits", ownAudits)).toEqual({ ok: true });
    const control = (body: unknown) => post("/api/control/v1/model-defaults", body);
    // Only a save for this PRD, and going back to the defaults or saving them as such on their own, are taken.
    for (const body of [{ save: { target: "every_prd", changes: { restore: true } } }, { useDefaults: false }, { useDefaults: true, saveAsDefaults: true }, { saveAsDefaults: true }, { save: { target: "this_prd", changes: { restore: true } }, revision: "x" }]) {
      expect(await control(body)).toMatchObject({ status: 400, exit: "2", body: { ok: false, errors: [{ code: "invalid_input" }] } });
    }
    const busy = vi.spyOn(h.engine.commands, "busy", "get").mockReturnValue(true);
    expect(await control({ save: { target: "this_prd", changes: { rows: { audits: { first: sonnet("high") } } } } })).toMatchObject({ status: 409, exit: "3", body: { ok: false, errors: [{ code: "control_unavailable", message: "Kiln is applying an instruction. Change the Audits row when it has finished." }] } });
    busy.mockRestore();
    expect(auditsEntry(h)).toEqual(ownAudits);
    // A check of the row is the save's own refusal.
    expect(await control({ save: { target: "this_prd", changes: { rows: { audits: { first: { agentId: "claude_code", family: "nonesuch" } } } } } })).toMatchObject({ status: 400, exit: "2", body: { errors: [{ code: "invalid_input" }] } });
    const saved = await control({ save: { target: "this_prd", changes: { rows: { audits: { first: sonnet("high") } } } } });
    expect(saved).toMatchObject({ status: 200, exit: "0", body: { ok: true, execution_id: h.engine.record.executionId, data: { view: "this_prd", source: "prd", saved: { target: "this_prd" }, rows: { audits: { first: { family: "sonnet", effort: "high" } } } } } });
    expect(auditsEntry(h)).toBe("default");
    // The record write that fails after the file was written is state, not a refusal of the control.
    expect(await h.engine.changeModel("audits", ownAudits)).toEqual({ ok: true });
    vi.spyOn(h.engine as unknown as { save(): void }, "save").mockImplementationOnce(() => { throw new Error("The record couldn't be written."); });
    expect(await control({ save: { target: "this_prd", changes: { rows: { audits: { first: sonnet("low") } } } } })).toMatchObject({ status: 503, exit: "4", body: { errors: [{ code: "state_unavailable", message: expect.stringContaining("The Audits row was saved, but this PRD's audits keep their earlier choice.") }] } });
  });
});
