// Independent Node processes use the distributed settings module, as standalone Kiln commands do.
import { execFile } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { expect, it } from "vitest";
import { settingsRevision } from "./model-defaults.js";

it("compares both files' revisions under the process lock and merges disjoint unversioned commands into Model defaults alone", async () => {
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
    // The PRD's own settings: a save for every PRD checks their revision and never writes them (Kiln Accounts and Usage AC-VIEW-02).
    const own = JSON.stringify({ schemaVersion: 2 });
    writeFileSync(paths.settingsPath, own);
    const revision = settingsRevision(paths);
    const result = await Promise.all([save({ fallback: { threshold: 77 } }, revision), save({ fallback: { threshold: 83 } }, revision)]);
    expect(result.filter(answer => answer.ok)).toHaveLength(1);
    expect(result.find(answer => !answer.ok)).toMatchObject({ status: 409 });
    const read = (file: string) => JSON.parse(readFileSync(file, "utf8"));
    const won = result[0].ok ? 77 : 83;
    expect(read(paths.defaultsPath).fallback.thresholds).toEqual({ claude_code: won, codex: won, cursor: won, antigravity: won });
    expect(await Promise.all([save({ rows: { standard: { fallbacks: [] } } }), save({ fallback: { use: "threshold" } })])).toEqual([{ ok: true }, { ok: true }]);
    expect(read(paths.defaultsPath)).toEqual({ schemaVersion: 6, rows: { standard: { fallbacks: [] } }, fallback: { thresholds: { claude_code: won, codex: won, cursor: won, antigravity: won }, use: "threshold" } });
    expect(readFileSync(paths.settingsPath, "utf8")).toBe(own);
  } finally { rmSync(root, { recursive: true, force: true }); }
});
