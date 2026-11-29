// Native picker protocol fixture: a shared model ID, two contexts and an automatic router.
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline";

const signedIn = process.env.KILN_CURSOR_FIXTURE !== "signed-out";
const model = "claude-opus-4-8";
const build = !!process.env.KILN_CURSOR_TEST_ROOT;
const values = { context: "300k", fast: "false", ...(build ? { thinking: "true", effort: "high" } : {}) };
const configOptions = () => Object.entries(values).map(([id, currentValue]) => ({
  id, currentValue, options: (id === "context" ? ["300k", "1m"] : [currentValue]).map(value => ({ value })),
}));
const result = data => process.stdout.write(JSON.stringify(data) + "\n");
switch (process.argv[2]) {
  case "status": result({ isAuthenticated: signedIn, userInfo: { userId: "fixture-user" } }); break;
  case "about": result({ cliVersion: "fixture", ...(process.env.KILN_CURSOR_FIXTURE ? { subscriptionTier: "Pro", agentHost: null, userEmail: "cursor@example.test" } : {}) }); break;
  case "team": result({ teams: process.env.KILN_CURSOR_FIXTURE === "managed" ? [{ isActive: true, id: 9 }] : process.env.KILN_CURSOR_FIXTURE === "unidentified-team" ? [{ isActive: true }] : [] }); break;
  case "bedrock": process.stdout.write("Enabled: " + (process.env.KILN_CURSOR_FIXTURE === "external" ? "yes" : "no") + "\n"); break;
  case "acp":
    for await (const line of createInterface({ input: process.stdin })) {
      const { id, method, params } = JSON.parse(line);
      let response;
      switch (method) {
        case "initialize": case "authenticate": response = {}; break;
        case "cursor/list_available_models":
          if (process.env.KILN_CURSOR_FIXTURE === "unreadable") { result({ id, error: { code: -1 } }); continue; }
          response = { models: [{ value: "auto", name: "Auto", configOptions: [] }, ...(process.env.KILN_CURSOR_FIXTURE === "empty" ? [] : [{ value: model, name: "Opus 4.8", configOptions: configOptions() }])] };
          break;
        case "session/new":
          response = { sessionId: "picker", models: { availableModels: [{ modelId: "auto[]", name: "Auto" }, { modelId: model + "[" + Object.entries(values).map(([k, v]) => k + "=" + v).join(",") + "]", name: "Opus 4.8" }] } };
          break;
        case "session/set_config_option":
          if (params.configId !== "model") values[params.configId] = params.value;
          writeFileSync(join(process.env.CURSOR_CONFIG_DIR, "cli-config.json"), JSON.stringify({ selectedModel: { modelId: model, parameters: Object.entries(values).map(([id, value]) => ({ id, value })) } }));
          response = { configOptions: [{ id: "model", currentValue: model }, ...configOptions()] };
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
