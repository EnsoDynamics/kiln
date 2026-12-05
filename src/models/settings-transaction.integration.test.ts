// Independent Node processes use the distributed settings module, as standalone Kiln commands do.
import { execFile } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { expect, it } from "vitest";
import { settingsRevision } from "./model-defaults.js";

it("compares both revisions under the process lock and merges disjoint unversioned commands", async () => {
  const root = mkdtempSync(join(tmpdir(), "kiln-settings-writers-"));
  const paths = { defaultsPath: join(root, "model-defaults.json"), settingsPath: join(root, "prd", "model-settings.json") };
  mkdirSync(join(root, "prd"));
  const save = async (change: object, revision?: string) => {
    const module = new URL("../../dist/models/model-defaults-edit.js", import.meta.url).href;
    const script = `import {saveSettings} from ${JSON.stringify(module)};
      const [paths, change, revision] = JSON.parse(process.argv[1]);
      console.log(JSON.stringify(saveSettings(paths, "every_prd", change, {}, revision ?? undefined)));`;
    const { stdout } = await promisify(execFile)(process.execPath, ["--input-type=module", "-e", script, JSON.stringify([paths, change, revision])]);
    return JSON.parse(stdout);
  };
  try {
    writeFileSync(paths.settingsPath, JSON.stringify({ schemaVersion: 2 }));
    const revision = settingsRevision(paths);
    const result = await Promise.all([save({ fallback: { threshold: 77 } }, revision), save({ fallback: { threshold: 83 } }, revision)]);
    expect(result.filter(answer => answer.ok)).toHaveLength(1);
    expect(result.find(answer => !answer.ok)).toMatchObject({ status: 409 });
    const read = (file: string) => JSON.parse(readFileSync(file, "utf8"));
    const won = result[0].ok ? 77 : 83;
    for (const file of Object.values(paths)) expect(read(file).fallback.thresholds).toEqual({ claude_code: won, codex: won, cursor: won });
    expect(await Promise.all([save({ rows: { standard: { fallbacks: [] } } }), save({ fallback: { use: "threshold" } })])).toEqual([{ ok: true }, { ok: true }]);
    for (const file of Object.values(paths)) expect(read(file)).toEqual({ schemaVersion: 5, rows: { standard: { fallbacks: [] } }, fallback: { thresholds: { claude_code: won, codex: won, cursor: won }, use: "threshold" } });
  } finally { rmSync(root, { recursive: true, force: true }); }
});

it.each(["before", "after"])("recovers both scopes when the writer exits %s journal publication", async moment => {
  const root = mkdtempSync(join(tmpdir(), "kiln-settings-crash-"));
  const paths = { defaultsPath: join(root, "model-defaults.json"), settingsPath: join(root, "prd", "model-settings.json") };
  try {
    mkdirSync(join(root, "prd"));
    const previous = { schemaVersion: 2, fallback: { threshold: 82 } };
    for (const file of Object.values(paths)) writeFileSync(file, JSON.stringify(previous));
    const module = new URL("../../dist/models/model-defaults-edit.js", import.meta.url).href;
    // Exit at a precise filesystem boundary in a disposable writer. All other I/O, locks and replay are real.
    const script = `import fs from "node:fs"; import {syncBuiltinESMExports} from "node:module";
      const [paths, moment] = JSON.parse(process.argv[1]);
      const rename = fs.renameSync;
      fs.renameSync = (from, to) => {
        if (moment === "before" && to.endsWith("model-settings-transaction.json")) process.exit(61);
        if (moment === "after" && to === paths.settingsPath) process.exit(61);
        rename(from, to);
      };
      syncBuiltinESMExports();
      const {saveSettings} = await import(${JSON.stringify(module)});
      saveSettings(paths, "every_prd", {fallback:{threshold:93}}, {});`;
    await expect(promisify(execFile)(process.execPath, ["--input-type=module", "-e", script, JSON.stringify([paths, moment])])).rejects.toMatchObject({ code: 61 });
    for (let read = 0; read < 2; read++) {
      const revision = settingsRevision(paths);
      expect(revision).not.toMatch(/pending|unreadable/);
      for (const file of Object.values(paths)) expect(JSON.parse(readFileSync(file, "utf8"))).toEqual(moment === "before" ? previous : { schemaVersion: 5, fallback: { thresholds: { claude_code: 93, codex: 93, cursor: 93 } } });
    }
  } finally { rmSync(root, { recursive: true, force: true }); }
});
