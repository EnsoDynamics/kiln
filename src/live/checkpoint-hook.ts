/** Packaged CLI hook; no controller token or user text crosses argv. */
import { runCheckpoint } from "./checkpoint-handler.js";

const result = await runCheckpoint(process.argv[2], process.stdin);
if (result.stdout) process.stdout.write(result.stdout);
if (result.stderr) process.stderr.write(result.stderr);
process.exitCode = result.status;
