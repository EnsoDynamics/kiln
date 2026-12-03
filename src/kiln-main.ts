import { EXIT_SIGNALLED, runKilnCommand } from "./kiln-command.js";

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
