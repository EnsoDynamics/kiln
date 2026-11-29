import { chmodSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

/** Install the metadata-only ACP fixture alongside the other agents on a test's private PATH. */
export function installCursorPicker(directory: string): string {
  const script = fileURLToPath(new URL("../../test/stand-ins/cursor-picker.mjs", import.meta.url));
  const win = process.platform === "win32";
  const executable = join(directory, win ? "agent.cmd" : "agent");
  writeFileSync(executable, win ? `@"${process.execPath}" "${script}" %*\r\n` : `#!/bin/sh\nexec "${process.execPath}" "${script}" "$@"\n`);
  chmodSync(executable, 0o755);
  return executable;
}
