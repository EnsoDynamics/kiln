// Native picker protocol fixture: a shared model ID, two contexts and an automatic router.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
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
let current = model;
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
// KILN_CURSOR_FIXTURE_ACCOUNT_FAILS makes every optional account read exit 1, as when the native account commands are unavailable.
if (process.env.KILN_CURSOR_FIXTURE_ACCOUNT_FAILS && ["status", "about", "team"].includes(process.argv[2])) process.exit(1);
switch (process.argv[2]) {
  // KILN_CURSOR_FIXTURE_USER signs a different person in, as after `agent login` on another account.
  case "status": result({ isAuthenticated: signedIn, userInfo: { userId: user ?? "fixture-user" } }); break;
  // KILN_CURSOR_FIXTURE_TIER, KILN_CURSOR_FIXTURE_HOST and KILN_CURSOR_FIXTURE_NO_VERSION change the plan, set an agent host and drop the CLI version.
  case "about": result({ ...(process.env.KILN_CURSOR_FIXTURE_NO_VERSION ? {} : { cliVersion: "fixture" }), ...(process.env.KILN_CURSOR_FIXTURE ? { subscriptionTier: process.env.KILN_CURSOR_FIXTURE_TIER ?? "Pro", agentHost: process.env.KILN_CURSOR_FIXTURE_HOST ?? null, userEmail: (user ?? "cursor") + "@example.test" } : {}) }); break;
  // KILN_CURSOR_FIXTURE_TEAM_FAILS names a file holding how many team reads exit 1 first, as the native CLI now and then does.
  case "team": {
    const fails = process.env.KILN_CURSOR_FIXTURE_TEAM_FAILS;
    if (fails && existsSync(fails) && Number(readFileSync(fails, "utf8")) > 0) { writeFileSync(fails, String(Number(readFileSync(fails, "utf8")) - 1)); process.exit(1); }
  }
    result({ teams: process.env.KILN_CURSOR_FIXTURE === "managed" ? [{ isActive: true, id: 9 }] : process.env.KILN_CURSOR_FIXTURE === "unidentified-team" ? [{ isActive: true }] : [] }); break;
  case "bedrock": process.stdout.write("Enabled: " + (process.env.KILN_CURSOR_FIXTURE === "external" ? "yes" : "no") + "\n"); break;
  case "acp":
    for await (const line of createInterface({ input: process.stdin })) {
      const { id, method, params } = JSON.parse(line);
      let response;
      switch (method) {
        case "initialize": case "authenticate": response = {}; break;
        case "cursor/list_available_models":
          if (process.env.KILN_CURSOR_FIXTURE === "unreadable") { result({ id, error: { code: -1 } }); continue; }
          response = { models: [{ value: "auto", name: "Auto", configOptions: [] }, ...(router ? [{ value: router, name: "Opus Router", configOptions: configOptions() }] : []), ...(process.env.KILN_CURSOR_FIXTURE === "empty" ? [] : [{ value: model, name: displayName, configOptions: configOptions() }]), ...(variants ? [{ value: variant, name: "Quill Thinker", configOptions: configOptions() }] : []), ...(unqualified ? [{ value: unqualified, name: "GPT-6.2-Sol", configOptions: configOptions() }] : [])] };
          break;
        case "session/new":
          response = { sessionId: "picker", models: { availableModels: [{ modelId: "auto[]", name: "Auto" }, ...(router ? [{ modelId: router + "[context=300k]", name: "Opus Router" }] : []), { modelId: model + "[" + Object.entries(values).map(([k, v]) => k + "=" + v).join(",") + "]", name: displayName }, ...(variants ? [{ modelId: variant + "[" + Object.entries(values).map(([k, v]) => k + "=" + v).join(",") + "]", name: "Quill Thinker" }] : []), ...(unqualified ? [{ modelId: unqualified + "[" + Object.entries(values).map(([k, v]) => k + "=" + v).join(",") + "]", name: "GPT-6.2-Sol" }] : [])] } };
          break;
        case "session/set_config_option":
          if (params.configId === "model") current = params.value; else values[params.configId] = params.value;
          writeFileSync(join(process.env.CURSOR_CONFIG_DIR, "cli-config.json"), JSON.stringify({ selectedModel: { modelId: current, parameters: Object.entries(values).map(([id, value]) => ({ id, value })) } }));
          response = { configOptions: [{ id: "model", currentValue: current }, ...configOptions()] };
          break;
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
