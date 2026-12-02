import type { Harness } from "./engine-harness.js";
import { runPrdOn } from "./model-choices.js";
import { chmodSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

/** Install the metadata-only ACP fixture alongside the other agents on a test's private PATH. */
export function installCursorPicker(directory: string): string {
  return installFixture(directory, "agent", "cursor-picker.mjs");
}

export function installCursorUsageTerminal(directory: string): void {
  installFixture(directory, "tmux", "cursor-usage-terminal.mjs");
}

function installFixture(directory: string, name: string, fixture: string): string {
  const script = fileURLToPath(new URL("../../test/stand-ins/" + fixture, import.meta.url));
  const win = process.platform === "win32";
  const executable = join(directory, win ? `${name}.cmd` : name);
  writeFileSync(executable, win ? `@"${process.execPath}" "${script}" %*\r\n` : `#!/bin/sh\nexec "${process.execPath}" "${script}" "$@"\n`);
  chmodSync(executable, 0o755);
  return executable;
}


/** `current` selects the preset as the catalog offers it now, without the retired fast parameter. */
export async function configureCursorOnly(h: Harness, current = false) {
  const root = h.sandbox.root;
  Object.assign(h.env, { HOME: root, KILN_CURSOR_TEST_ROOT: root, KILN_CURSOR_FIXTURE: "personal", ...(current ? { KILN_CURSOR_FIXTURE_PRESET: "current" } : {}) });
  symlinkSync(h.env.CLAUDE_CONFIG_DIR!, join(root, ".claude"));
  Object.assign(h.tools, { cursor: installCursorPicker(join(root, "bin")), claude: join(root, "missing-claude"), codex: join(root, "missing-codex") });
  const engine = h.reopenFromDisk();
  await runPrdOn(engine, { agentId: "cursor", model: "claude-opus-4-8", parameters: { context: "300k", ...(current ? {} : { fast: false }), thinking: true, effort: "high" } });
  return engine;
}
