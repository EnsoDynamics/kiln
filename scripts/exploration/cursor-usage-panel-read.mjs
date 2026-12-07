/* global AbortSignal */
// Exploration script — not part of the main program.
// Kiln Accounts and Usage, READ-001: does the installed Cursor CLI's usage panel list both pools
// (Cursor Models, Other Models) with a percentage and a reset day? Runs one real, passive account
// reading through Kiln's own code (`readCursorAccount`: the status checks, the panel read in a
// private tmux server, the final account check) and prints what the account reading would show.
// No prompt is sent and no model turn is used. Identity is reported only as present or absent.
// It also prints the last screen the panel read captured, raw but with any email address masked,
// so a real screen can be checked in as a fixture for `parseCursorPanel`.
//
//   npm run build && node scripts/exploration/cursor-usage-panel-read.mjs [agent-executable]
import { readCursorAccount } from "../../dist/billing/cursor.js";
import { cursorAccountOf } from "../../dist/agents/metadata.js";
import { accountReadingOf } from "../../dist/engine/account-readings.js";

const executable = process.argv[2] ?? "agent";
let screen = "";
const reading = await readCursorAccount(executable, process.cwd(), process.env, AbortSignal.timeout(180_000), capture => { screen = capture; });
console.log("--- last captured screen (raw, emails masked) ---");
console.log(screen ? screen.replace(/[^\s@│┃║]+@[^\s@│┃║]+\.[^\s@│┃║]+/g, "<email>") : "(no panel was read)");
console.log("--- end of screen ---");
const account = cursorAccountOf(reading);
const shown = accountReadingOf("cursor", reading.failed ? { account, at: reading.at, outcome: "failed" } : { account, at: reading.at, outcome: reading.signedOut ? "signed_out" : "read" }, { needed: false, reading: false });
console.log(JSON.stringify({
  startedAt: reading.startedAt, at: reading.at, signedOut: !!reading.signedOut, failed: !!reading.failed,
  problem: reading.problem ?? null, usageProblem: reading.usageProblem ?? null,
  identity: { email: !!reading.account?.email, id: !!reading.account?.id }, plan: reading.account?.plan ?? null,
  panel: reading.usage ? { pools: reading.usage.pools, resetsOn: reading.usage.resetsOn ?? null, onDemand: reading.usage.onDemand, observedAt: reading.usage.observedAt } : null,
  accountReading: { status: shown.status, usageProblem: shown.usageProblem ?? null, limits: shown.limits.map(({ label, state, percent, resetsOn }) => ({ label, state, percent, resetsOn })) },
  read001: !!reading.usage && reading.usage.pools.length === 2 && !!reading.usage.resetsOn,
}, null, 2));
