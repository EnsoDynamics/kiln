// Cursor CLI fixture: the account commands, `usage --json`, ACP's read-only model list, and the build terminal.
import { appendFileSync, existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline";

const signedIn = process.env.KILN_CURSOR_FIXTURE !== "signed-out";
const model = "claude-opus-4-8";
// KILN_CURSOR_FIXTURE_NAME gives the model a display name that shares no word with its ID.
const displayName = process.env.KILN_CURSOR_FIXTURE_NAME ?? "Opus 4.8";
const build = !!process.env.KILN_CURSOR_TEST_ROOT;
// KILN_CURSOR_FIXTURE_VARIANTS adds a named variant with a display name of its own, and offers
// two effort values on every named model, so each variant and effort is a separate preset.
const variants = !!process.env.KILN_CURSOR_FIXTURE_VARIANTS;
const variant = "claude-opus-4-8-thinking";
const values = { context: "300k", fast: "false", ...(build ? { thinking: "true", effort: "high" } : variants ? { effort: "high" } : {}) };
// The catalog as it stands since 2026-11-30 UTC, with no fast parameter for this model.
if (process.env.KILN_CURSOR_FIXTURE_PRESET === "current") delete values.fast;
// KILN_CURSOR_FIXTURE_SPEEDS offers fast on and off, so speed variants are separate presets.
const speeds = !!process.env.KILN_CURSOR_FIXTURE_SPEEDS;
const configOptions = () => Object.entries(values).map(([id, currentValue]) => ({
  id, currentValue, options: (id === "context" ? ["300k", "1m"] : id === "fast" && speeds ? ["false", "true"] : id === "effort" && variants ? ["high", "medium"] : [currentValue]).map(value => ({ value })),
}));
// KILN_CURSOR_FIXTURE_ROUTER also lists a family-shaped automatic router with its own presets.
const router = process.env.KILN_CURSOR_FIXTURE_ROUTER ? "claude-opus-4-8-router" : undefined;
// KILN_CURSOR_FIXTURE_UNQUALIFIED also lists a named model outside the models Kiln has qualified for Cursor's billing.
const unqualified = process.env.KILN_CURSOR_FIXTURE_UNQUALIFIED ? "gpt-6.2-sol" : undefined;
const result = data => process.stdout.write(JSON.stringify(data) + "\n");
// KILN_CURSOR_FIXTURE_USER_FILE names a file that, once it exists, holds the signed-in user in place of KILN_CURSOR_FIXTURE_USER.
const userFile = process.env.KILN_CURSOR_FIXTURE_USER_FILE;
const user = userFile && existsSync(userFile) ? readFileSync(userFile, "utf8").trim() : process.env.KILN_CURSOR_FIXTURE_USER;
// KILN_CURSOR_USAGE_SWITCH_TIER names a file the usage read writes the Business plan into, as a plan that changed during it.
const switchedTier = process.env.KILN_CURSOR_USAGE_SWITCH_TIER;
// KILN_CURSOR_FIXTURE_ACCOUNT_FAILS makes every optional account read exit 1, as when the native account commands are unavailable.
if (process.env.KILN_CURSOR_FIXTURE_ACCOUNT_FAILS && ["status", "about", "team"].includes(process.argv[2])) process.exit(1);
// `--trust --cwd <folder> status`: Cursor CLI 2.x records the folder as trusted, then answers the read.
if (process.argv[2] === "--trust" && process.argv[3] === "--cwd" && process.argv[5] === "status") {
  const home = process.env.GROK_HOME || join(process.env.HOME, ".grok");
  mkdirSync(home, { recursive: true });
  // A scenario's `trustNothing` leaves the folder untrusted, as when the person's settings keep it so.
  const scenario = process.env.KILN_CURSOR_TEST_ROOT && existsSync(join(process.env.KILN_CURSOR_TEST_ROOT, "cursor-scenario.json")) ? JSON.parse(readFileSync(join(process.env.KILN_CURSOR_TEST_ROOT, "cursor-scenario.json"), "utf8")) : {};
  // `trustCrashes` ends it before it answers, saying nothing.
  if (scenario.trustCrashes) process.exit(1);
  // `trustSays` has it refuse in those words.
  if (scenario.trustSays) { console.error(scenario.trustSays); process.exit(1); }
  if (!scenario.trustNothing) appendFileSync(join(home, "trusted_folders.toml"), `[folders.${JSON.stringify(realpathSync(process.argv[4]))}]\ntrusted = true\n`);
  process.argv.splice(2, 3);
}
switch (process.argv[2]) {
  // KILN_CURSOR_FIXTURE_USER signs a different person in, as after `agent login` on another account.
  case "status": result({ isAuthenticated: signedIn, userInfo: { userId: user ?? "fixture-user" } }); break;
  // KILN_CURSOR_FIXTURE_TIER, KILN_CURSOR_FIXTURE_HOST and KILN_CURSOR_FIXTURE_NO_VERSION change the plan, set an agent host and drop the CLI version;
  // KILN_CURSOR_FIXTURE_VERSION reports another version, such as the older "2026.11.22-e9042b2". The default is the 2.x form Kiln's session driver was qualified on.
  case "about": result({ ...(process.env.KILN_CURSOR_FIXTURE_NO_VERSION ? {} : { cliVersion: process.env.KILN_CURSOR_FIXTURE_VERSION ?? "2.0.13" }), ...(process.env.KILN_CURSOR_FIXTURE ? { subscriptionTier: switchedTier && existsSync(switchedTier) ? readFileSync(switchedTier, "utf8") : process.env.KILN_CURSOR_FIXTURE_TIER ?? "Pro", agentHost: process.env.KILN_CURSOR_FIXTURE_HOST ?? null, userEmail: (user ?? "cursor") + "@example.test" } : {}) }); break;
  // KILN_CURSOR_FIXTURE_TEAM_FAILS names a file holding how many team reads exit 1 first, as the native CLI now and then does.
  case "team": {
    const fails = process.env.KILN_CURSOR_FIXTURE_TEAM_FAILS;
    if (fails && existsSync(fails) && Number(readFileSync(fails, "utf8")) > 0) { writeFileSync(fails, String(Number(readFileSync(fails, "utf8")) - 1)); process.exit(1); }
  }
    result({ teams: process.env.KILN_CURSOR_FIXTURE === "managed" ? [{ isActive: true, id: 9 }] : process.env.KILN_CURSOR_FIXTURE === "unidentified-team" ? [{ isActive: true }] : [] }); break;
  // KILN_CURSOR_USAGE_REPORT names a file whose text replaces the report; in a build test, cursor-usage.json in its root does,
  // and with no file the read exits 1, so usage reads as unknown. KILN_CURSOR_USAGE_FAILS makes the read exit 1;
  // KILN_CURSOR_USAGE_SWITCH_USER names a file the read writes another user into, as a sign-in on another account during it
  // (read back through KILN_CURSOR_FIXTURE_USER_FILE); KILN_CURSOR_USAGE_COUNT names a file that gains one line per read.
  case "usage": {
    if (process.argv[3] !== "--json") throw new Error("Unexpected usage command");
    if (process.env.KILN_CURSOR_USAGE_COUNT) appendFileSync(process.env.KILN_CURSOR_USAGE_COUNT, "read\n");
    if (process.env.KILN_CURSOR_USAGE_FAILS) process.exit(1);
    if (process.env.KILN_CURSOR_USAGE_SWITCH_USER) writeFileSync(process.env.KILN_CURSOR_USAGE_SWITCH_USER, "other-user");
    if (switchedTier) writeFileSync(switchedTier, "Business");
    const report = process.env.KILN_CURSOR_USAGE_REPORT ?? (build ? join(process.env.KILN_CURSOR_TEST_ROOT, "cursor-usage.json") : undefined);
    if (report && existsSync(report)) process.stdout.write(readFileSync(report, "utf8"));
    else if (build) process.exit(1);
    else result({ status: "ok", plan: "Pro", period: "monthly", usedPercent: 97, resetsAt: "2026-12-24T16:44:36Z", payAsYouGo: { mode: "disabled" }, partialFailure: null });
    break;
  }
  // KILN_CURSOR_FIXTURE_BEDROCK_FAILS makes the Bedrock read exit 1 with nothing printed.
  case "bedrock": if (process.env.KILN_CURSOR_FIXTURE_BEDROCK_FAILS) process.exit(1); process.stdout.write("Enabled: " + (process.env.KILN_CURSOR_FIXTURE === "external" ? "yes" : "no") + "\n"); break;
  case "acp":
    for await (const line of createInterface({ input: process.stdin })) {
      const { id, method } = JSON.parse(line);
      let response;
      switch (method) {
        case "initialize": case "authenticate": response = {}; break;
        case "cursor/list_available_models": {
          // KILN_CURSOR_FIXTURE_ERROR words the error an unreadable catalog answers with.
          if (process.env.KILN_CURSOR_FIXTURE === "unreadable") { result({ id, error: { code: -1, message: process.env.KILN_CURSOR_FIXTURE_ERROR } }); continue; }
          // KILN_CURSOR_FIXTURE_GROK lists the models as Cursor CLI 2.0.13 did on 2026-12-07: settings with labelled values.
          if (process.env.KILN_CURSOR_FIXTURE_GROK) {
            const setting = (id, currentValue, values) => ({ id, currentValue, options: values.map(value => ({ value, name: value })) });
            response = { models: [{ value: "auto", name: "Auto", configOptions: [] }, { value: "composer-2.5", name: "Composer 2.5", configOptions: [setting("fast", "false", ["false", "true"])] },
              { value: "claude-opus-4-8", name: "Claude Opus 4.8", configOptions: [setting("reasoning_effort", "high", ["low", "medium", "high"])] }] };
            break;
          }
          // KILN_CURSOR_FIXTURE_COMPOSER also lists Composer 2.5, the one model Cursor's reported limit counts for.
          const composer = process.env.KILN_CURSOR_FIXTURE_COMPOSER ? [{ value: "composer-2.5", name: "Composer 2.5", configOptions: [{ id: "fast", currentValue: "false", options: [{ value: "false" }, { value: "true" }] }] }] : [];
          response = { models: [{ value: "auto", name: "Auto", configOptions: [] }, ...composer, ...(router ? [{ value: router, name: "Opus Router", configOptions: configOptions() }] : []), ...(process.env.KILN_CURSOR_FIXTURE === "empty" ? [] : [{ value: model, name: displayName, configOptions: configOptions() }]), ...(variants ? [{ value: variant, name: "Quill Thinker", configOptions: configOptions() }] : []), ...(unqualified ? [{ value: unqualified, name: "GPT-6.2-Sol", configOptions: configOptions() }] : [])] };
          break;
        }
        // A picker change would rewrite the person's own preference on Cursor CLI 2.x, so any other method fails the test.
        default: throw new Error("Unexpected picker method " + method);
      }
      result({ jsonrpc: "2.0", id, result: response });
    }
    break;
  case "--trust":
    if (!build) throw new Error("Unexpected execution");
    await import("./cursor-build-terminal.mjs");
    break;
  default: throw new Error("Unexpected picker command");
}
