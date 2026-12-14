import { EXIT_SIGNALLED, runKilnCommand } from "./kiln-command.js";

// A run a home screen started writes its lines to pipes that home reads. Once that home is gone,
// however it ended, the run carries on (Kiln Home Status and Navigation technical design, "Noticing
// the home is gone"), so a line with no reader left is dropped rather than ending the run.
if (process.env.KILN_HOME_PID) {
  for (const stream of [process.stdout, process.stderr]) stream.on("error", (error: NodeJS.ErrnoException) => { if (error.code !== "EPIPE") throw error; });
}

const code = await runKilnCommand(process.argv.slice(2), {
  cwd: process.cwd(),
  env: process.env,
  stdout: process.stdout,
  stderr: process.stderr,
  signals: process,
  // Standard input is touched only by a run a home screen started, which watches it end.
  ...(process.env.KILN_HOME_PID ? { stdin: process.stdin } : {}),
});
// After a stop Kiln exits at once, once its last line is written, rather than waiting on any
// git or gh call it abandoned.
if (Object.values(EXIT_SIGNALLED).includes(code)) process.stdout.write("", () => process.exit(code));
else process.exitCode = code;
