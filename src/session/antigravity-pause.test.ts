// What a pending Pause now waits for in an Antigravity CLI session and when it cancels the turn
// (Kiln Antigravity CLI technical design, "Pause now"; AC-CTRL-01). The driver's tests run these
// rules against real processes; these pin each rule alone.

import { describe, expect, it } from "vitest";
import { actionKind, isCommandProcess, onlyChecks, parseChildren, PauseLedger, type ChildProcess } from "./antigravity-pause.js";

const at = "2026-12-18T10:00:00.000Z";
const command = (pid: number, stat = "Ss+"): ChildProcess => ({ pid, stat, startTime: `Fri Dec 18 10:00:0${pid % 10} 2026` });
const run = (line: string) => ["run_command", { CommandLine: line }] as const;

describe("actions that only check", () => {
  it("reads them from the action's name and input, and counts every other action", () => {
    for (const [name, input] of [
      ["manage_task", { Action: "list" }], ["manage_task", { Action: "status", TaskId: "3" }], ["manage_subagents", { Action: "list" }],
      ["schedule", { DurationSeconds: 45, Prompt: "check the run" }], ["update_steps", {}],
      ["read_file", { Path: "/work/.system_generated/tasks/3.log" }], ["read_file", { Path: "/home/.gemini/antigravity-cli/subagents/7/transcript.jsonl" }],
    ] as const) expect([name, onlyChecks(name, input)]).toEqual([name, true]);
    for (const [name, input] of [
      ["manage_task", { Action: "kill", TaskId: "3" }], ["manage_task", { Action: "send_input", Input: "y" }], ["manage_subagents", { Action: "kill_all" }],
      ["read_file", { Path: "/work/src/a.ts" }], ["read_file", { Path: "/work/docs/subagent-notes.md" }], ["run_command", { CommandLine: "npm test" }],
      ["edit_file", { Path: "/work/.system_generated/x" }], ["invoke_subagent", { Prompt: "review" }], ["manage_task", undefined],
    ] as const) expect([name, input, onlyChecks(name, input)]).toEqual([name, input, false]);
  });
  it("sorts an action by how a pause treats it", () => {
    expect(actionKind(...run("npm test"))).toBe("command");
    expect(actionKind("run_command", { CommandLine: "npm run dev", IsDaemon: true })).toBe("daemon");
    expect(actionKind("schedule", { DurationSeconds: 45 })).toBe("timer");
    expect(actionKind("manage_task", { Action: "status" })).toBe("check");
    expect(actionKind("edit_file", { Path: "/work/a.ts" })).toBe("other");
  });
});

describe("the program's child processes", () => {
  it("counts a direct child as a command only when it leads its own session on a terminal", () => {
    expect(["Ss+", "Ss", "S+", "S", "R+", "Rs+"].map(isCommandProcess)).toEqual([true, false, false, false, false, true]);
  });
  it("reads only the program's direct children from one scan, each with its state and start time", () => {
    const scan = "  812   640 Ss+  Sat Oct 17 18:48:00 2026\n  640     1 S    Sat Oct 17 18:40:11 2026\n  813   812 S+   Sat Oct 17 18:48:01 2026\n  814   640 S    Sat Oct 17 18:48:02 2026\nnot a row\n";
    expect(parseChildren(scan, 640, undefined)).toBeUndefined();
    expect(parseChildren(scan, 640, "Sat Oct 17 18:40:10 2026")).toBeUndefined();
    expect(parseChildren(scan, 640, "Sat Oct 17 18:40:11 2026")).toEqual([{ pid: 812, stat: "Ss+", startTime: "Sat Oct 17 18:48:00 2026" }, { pid: 814, stat: "S", startTime: "Sat Oct 17 18:48:02 2026" }]);
  });
});

describe("what a pending Pause now waits for", () => {
  it("cancels at once when nothing is under way, and waits for nothing before the hold", () => {
    const ledger = new PauseLedger();
    expect(ledger.verdict()).toBe("wait");
    ledger.hold();
    expect(ledger.verdict()).toBe("cancel");
  });

  it("waits for the action announced before the hold, through actions that only check, and cancels once it completes", () => {
    const ledger = new PauseLedger();
    ledger.announce("call_1", ...run("npm test"), at);
    ledger.hold();
    expect(ledger.waitedKeys()).toEqual(["call_1"]);
    expect(ledger.verdict()).toBe("wait");
    for (const [id, name, input] of [["call_2", "manage_task", { Action: "status" }], ["call_3", "schedule", { DurationSeconds: 45 }], ["call_4", "read_file", { Path: "/w/.system_generated/tasks/1.log" }]] as const) {
      ledger.announce(id, name, input, at);
      expect(ledger.verdict()).toBe("wait");
    }
    // Nothing announced after the hold is added to what it waits for.
    expect(ledger.waitedKeys()).toEqual(["call_1"]);
    ledger.settle("call_1");
    expect(ledger.verdict()).toBe("cancel");
  });

  it("cancels when the session announces an action that does more than check, which never started", () => {
    const ledger = new PauseLedger();
    ledger.announce("call_1", ...run("npm test"), at);
    ledger.processes([command(8)]);
    ledger.hold();
    const trigger = ledger.announce("call_2", ...run("sleep 30"), at);
    expect(ledger.verdict()).toBe("cancel");
    // The command that triggered the cancel claims no process even before stop() finishes its gate write.
    expect(ledger.processes([command(8), command(9)])).toEqual([]);
    expect(trigger.process).toBeUndefined();
    ledger.stop();
    expect(ledger.announce("call_3", ...run("npm run build"), at)).toMatchObject({ afterStop: true });
    // A command announced once the stop is recorded claims no process.
    expect(ledger.processes([command(8), command(10)])).toEqual([]);
  });

  it("lets a command announced after the hold claim a process once Cancel pause withdraws the hold", () => {
    const ledger = new PauseLedger();
    ledger.announce("call_1", ...run("npm test"), at);
    ledger.processes([command(8)]);
    ledger.hold();
    const next = ledger.announce("call_2", ...run("npm run build"), at);
    expect(ledger.verdict()).toBe("cancel");
    ledger.release();
    expect(ledger.processes([command(8), command(9)])).toEqual([next]);
    expect(next.process).toEqual({ pid: 9, startTime: command(9).startTime });
  });

  it("never waits for a timer or a daemon, and a timer announced after the hold doesn't cancel", () => {
    const ledger = new PauseLedger();
    ledger.announce("call_1", "run_command", { CommandLine: "npm run dev", IsDaemon: true }, at);
    ledger.announce("call_2", "schedule", { DurationSeconds: 60 }, at);
    ledger.hold();
    expect(ledger.waitedKeys()).toEqual([]);
    expect(ledger.verdict()).toBe("cancel");
  });

  it("tracks an action by its announcement, so a call ID announced again is its own action", () => {
    const ledger = new PauseLedger();
    expect(ledger.announce("call_1", "invoke_subagent", { Prompt: "review" }, at).key).toBe("call_1");
    ledger.settle("call_1");
    expect(ledger.announce("call_1", ...run("npm test"), at).key).toBe("call_1#2");
    ledger.hold();
    expect(ledger.waitedKeys()).toEqual(["call_1#2"]);
    // An update settles the latest unsettled announcement with its ID.
    expect(ledger.settle("call_1")).toMatchObject({ key: "call_1#2", kind: "command" });
    expect(ledger.settle("call_1")).toBeUndefined();
    expect(ledger.verdict()).toBe("cancel");
  });

  it("gives a new command process to the oldest announced command without one, and leaves a daemon's out of what it waits for", () => {
    const ledger = new PauseLedger();
    const first = ledger.announce("call_1", ...run("npm test"), at);
    const daemon = ledger.announce("call_2", "run_command", { CommandLine: "npm run dev", IsDaemon: true }, at);
    // A helper and a hook are classified once and ignored.
    expect(ledger.processes([command(5, "S"), command(6, "S+")])).toEqual([]);
    expect(ledger.processes([command(5, "S"), command(11)])).toEqual([first]);
    expect(first.process).toEqual({ pid: 11, startTime: command(11).startTime });
    expect(ledger.processes([command(11), command(12)])).toEqual([daemon]);
    // Seen again, nothing is claimed twice.
    expect(ledger.processes([command(11), command(12)])).toEqual([]);
    ledger.hold();
    ledger.settle("call_1");
    // The daemon's process still runs and holds nothing.
    expect(ledger.verdict()).toBe("cancel");
  });

  it("waits for a subagent's command running at the hold, and cancels when it ends", () => {
    const ledger = new PauseLedger();
    // Nobody announced it, so it is a subagent's.
    ledger.processes([command(21)]);
    ledger.hold();
    expect(ledger.verdict()).toBe("wait");
    ledger.processes([command(21)]);
    expect(ledger.verdict()).toBe("wait");
    ledger.processes([]);
    expect(ledger.verdict()).toBe("cancel");
  });

  it("cancels at a subagent's new command only when none of the session's own actions is still waited for", () => {
    const waiting = new PauseLedger();
    waiting.announce("call_1", ...run("npm test"), at);
    waiting.processes([command(31)]);
    waiting.hold();
    // A long test run the agent is waiting on finishes, even while a subagent works beside it.
    waiting.processes([command(31), command(32)]);
    expect(waiting.verdict()).toBe("wait");
    waiting.settle("call_1");
    expect(waiting.verdict()).toBe("cancel");

    const alone = new PauseLedger();
    alone.processes([command(41)]);
    alone.hold();
    alone.processes([command(41), command(42)]);
    expect(alone.verdict()).toBe("cancel");
  });

  it("carries on as before once the hold is withdrawn", () => {
    const ledger = new PauseLedger();
    ledger.announce("call_1", ...run("npm test"), at);
    ledger.hold();
    ledger.release();
    expect(ledger.held).toBe(false);
    ledger.announce("call_2", ...run("npm run build"), at);
    ledger.settle("call_1");
    expect(ledger.verdict()).toBe("wait");
    // A later hold notes what is running then.
    ledger.hold();
    expect(ledger.waitedKeys()).toEqual(["call_2"]);
    expect(ledger.verdict()).toBe("wait");
  });
});
