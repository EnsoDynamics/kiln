// The bring-in panel's command (Kiln Requirements Stages AC-HOME-06): each case is run through a
// real shell where this machine has one, so the quoting is proved and not only compared to a string.

import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { sessionCommand } from "./session-command.js";

const root = realpathSync(mkdtempSync(join(tmpdir(), "kiln-session-command-")));
afterAll(() => rmSync(root, { recursive: true, force: true }));

describe("sessionCommand", () => {
  it("leaves a plain path unquoted", () => {
    expect(sessionCommand("/work/acme-shop", "darwin")).toBe("cd /work/acme-shop && claude");
  });

  it.skipIf(process.platform === "win32").each(["acme shop", "it's here", "a$b `c` \"d\"", "semi;colon & amp", "star*"])("changes to a directory named %j in a real shell", name => {
    const directory = join(root, name);
    mkdirSync(directory);
    const command = sessionCommand(directory, process.platform)!;
    expect(command.endsWith(" && claude")).toBe(true);
    // Run the `cd` half and print where the shell ended up; `claude` itself isn't started.
    const landed = execFileSync("sh", ["-c", `${command.slice(0, -" && claude".length)} && pwd -P`], { encoding: "utf8" }).trim();
    expect(landed).toBe(directory);
  });

  it("puts the two commands on two lines on Windows, with the path in double quotes", () => {
    expect(sessionCommand("C:\\work\\acme shop", "win32")).toBe('cd "C:\\work\\acme shop"\nclaude');
  });

  it("offers nothing for a path no quoting makes safe to paste", () => {
    expect(sessionCommand("/work/two\nlines", "darwin")).toBeUndefined();
    for (const name of ["100%", "a$b", "back`tick", 'quo"te', "wow!"]) expect(sessionCommand(`C:\\work\\${name}`, "win32")).toBeUndefined();
    // A drive's root ends in a backslash, which Git Bash would read as escaping the closing quote.
    expect(sessionCommand("C:\\", "win32")).toBeUndefined();
  });
});
