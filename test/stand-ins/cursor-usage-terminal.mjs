// Controlled native /usage panel. Each disposable workspace gets its own terminal state.
// Any command outside the passive menu protocol is a fixture failure.
// KILN_CURSOR_USAGE_PANEL names a file whose text replaces the report; KILN_CURSOR_USAGE_CAPTURE_FAILS makes reading
// the report fail; KILN_CURSOR_USAGE_SWITCH_USER names a file that reading the report writes another user into, as a
// sign-in on another account while the panel is open (cursor-picker.mjs reads it through KILN_CURSOR_FIXTURE_USER_FILE).
// KILN_CURSOR_USAGE_COUNT names a file that gains one line for each panel read started.
import { appendFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
const args = process.argv.slice(2);
const command = args[4];
const path = ".usage-panel-stage";
switch (command) {
  case "new-session":
    writeFileSync(path, "prompt");
    if (process.env.KILN_CURSOR_USAGE_COUNT) appendFileSync(process.env.KILN_CURSOR_USAGE_COUNT, "read\n");
    break;
  case "send-keys": {
    const stage = readFileSync(path, "utf8");
    if (stage === "prompt" && args.at(-1) === "/usage") writeFileSync(path, "menu");
    else if (stage === "menu" && args.at(-1) === "Enter") writeFileSync(path, "report");
    else process.exitCode = 1;
    break;
  }
  case "capture-pane": {
    const stage = readFileSync(path, "utf8");
    if (stage === "report" && process.env.KILN_CURSOR_USAGE_CAPTURE_FAILS) { process.exitCode = 1; break; }
    if (stage === "report" && process.env.KILN_CURSOR_USAGE_SWITCH_USER) writeFileSync(process.env.KILN_CURSOR_USAGE_SWITCH_USER, "other-user");
    const panel = process.env.KILN_CURSOR_USAGE_PANEL;
    if (stage === "report" && panel && existsSync(panel)) { process.stdout.write(readFileSync(panel, "utf8")); break; }
    const screen = {
      prompt: "Ask anything", menu: "/usage    Monthly plan and on-demand usage",
      report: "Monthly plan and on-demand usage\nCursor Models 0% used\nOther Models 97% used\nOn-Demand Disabled",
    };
    process.stdout.write(screen[stage]);
    break;
  }
  case "kill-server": break;
  default: process.exitCode = 1;
}
