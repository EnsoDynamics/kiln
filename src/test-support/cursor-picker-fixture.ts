import type { Harness } from "./engine-harness.js";
import { runPrdOn } from "./model-choices.js";
import { chmodSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

/** Install the metadata-only ACP fixture alongside the other agents on a test's private PATH. */
export function installCursorPicker(directory: string): string {
  return installFixture(directory, "agent", "cursor-picker.mjs");
}

function installFixture(directory: string, name: string, fixture: string): string {
  const script = fileURLToPath(new URL("../../test/stand-ins/" + fixture, import.meta.url));
  const win = process.platform === "win32";
  const executable = join(directory, win ? `${name}.cmd` : name);
  writeFileSync(executable, win ? `@"${process.execPath}" "${script}" %*\r\n` : `#!/bin/sh\nexec "${process.execPath}" "${script}" "$@"\n`);
  chmodSync(executable, 0o755);
  return executable;
}

/** Installs Cursor CLI for an engine opened after this, signed in, beside the agents a harness already has. */
export function installCursorBeside(h: Harness): void {
  const root = h.sandbox.root;
  Object.assign(h.env, { HOME: root, KILN_CURSOR_TEST_ROOT: root, KILN_CURSOR_FIXTURE: "personal", KILN_CURSOR_FIXTURE_COMPOSER: "1" });
  symlinkSync(h.env.CLAUDE_CONFIG_DIR!, join(root, ".claude"));
  Object.assign(h.tools, { cursor: installCursorPicker(join(root, "bin")) });
}

/** Runs the PRD on Cursor's qualified parent configuration, Composer 2.5 at standard speed, on a Cursor-only machine. */
export async function configureCursorOnly(h: Harness) {
  const root = h.sandbox.root;
  installCursorBeside(h);
  Object.assign(h.tools, { claude: join(root, "missing-claude"), codex: join(root, "missing-codex") });
  const engine = h.reopenFromDisk();
  await runPrdOn(engine, { agentId: "cursor", model: "composer-2.5", parameters: { fast: false } });
  return engine;
}
