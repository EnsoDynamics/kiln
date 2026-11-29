// Controlled native /usage panel. Each disposable workspace gets its own terminal state.
// Any command outside the passive menu protocol is a fixture failure.
import { readFileSync, writeFileSync } from "node:fs";
const args = process.argv.slice(2);
const command = args[4];
const path = ".usage-panel-stage";
switch (command) {
  case "new-session":
    writeFileSync(path, "prompt");
    break;
  case "send-keys": {
    const stage = readFileSync(path, "utf8");
    if (stage === "prompt" && args.at(-1) === "/usage") writeFileSync(path, "menu");
    else if (stage === "menu" && args.at(-1) === "Enter") writeFileSync(path, "report");
    else process.exitCode = 1;
    break;
  }
  case "capture-pane": {
    const screen = {
      prompt: "Ask anything", menu: "/usage    Monthly plan and on-demand usage",
      report: "Monthly plan and on-demand usage\nCursor Models 0% used\nOther Models 97% used\nOn-Demand Disabled",
    };
    process.stdout.write(screen[readFileSync(path, "utf8")]);
    break;
  }
  case "kill-server": break;
  default: process.exitCode = 1;
}
