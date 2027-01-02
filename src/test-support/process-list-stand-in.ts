import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { vi } from "vitest";

/** What a session's output says once its process list has gone unread for a minute. */
export const UNREAD_NOTICE = /hasn't been able to read this computer's process list for \d+ seconds/;

/** Moves the clock on by a minute, as after one the process list went unread; real waits stay real. Undo it with `mockRestore()`. */
export function aMinuteLater() {
  const { now } = Date;
  return vi.spyOn(Date, "now").mockImplementation(() => now() + 61_000);
}

/**
 * Makes the ownership helper's `/bin/ps` stall or fail while a test says so. Only that command is
 * replaced: the helper, its five-second limit, the saved records and the processes are real, and
 * `/bin/ps` answers as usual the rest of the time.
 *
 *   const list = processListStandIn(f.root);
 *   vi.stubEnv("NODE_OPTIONS", list.nodeOptions);
 *   list.become("stalled");   // every look from here times out after five seconds
 *   list.looks();             // how many have been answered this way
 *   list.become("readable");
 *   list.state;               // a program under test writes "failing" here to do the same at its own moment
 */
export function processListStandIn(directory: string) {
  const preload = join(directory, "process-list-preload.mjs");
  const state = join(directory, "process-list-state");
  const looked = join(directory, "process-list-looks");
  const programs = {
    stalled: "setInterval(() => {}, 1000)",
    failing: "process.stderr.write('ps: synthetic failure', () => process.exit(1))",
    invalid: "process.stdout.write('not a process row\\n')",
    endless: "for (let pid = 1; pid < 70000; pid++) process.stdout.write(pid + ' 1 sleep\\n'); setInterval(() => {}, 1000)",
  };
  writeFileSync(preload, `import cp from 'node:child_process';
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
const programs = ${JSON.stringify(programs)};
const spawn = cp.spawn;
cp.spawn = (file, args, options) => {
  if (file !== '/bin/ps' || args[0] !== 'eww' || !existsSync(${JSON.stringify(state)})) return spawn(file, args, options);
  appendFileSync(${JSON.stringify(looked)}, '.');
  return spawn(process.execPath, ['-e', programs[readFileSync(${JSON.stringify(state)}, 'utf8')]], { ...options, env: { ...process.env, NODE_OPTIONS: '' } });
};
syncBuiltinESMExports();\n`);
  return {
    state,
    nodeOptions: `${process.env.NODE_OPTIONS ?? ""} --import=${JSON.stringify(preload)}`.trim(),
    become: (next: keyof typeof programs | "readable") => { if (next === "readable") rmSync(state, { force: true }); else writeFileSync(state, next); },
    looks: () => existsSync(looked) ? readFileSync(looked, "utf8").length : 0,
  };
}
