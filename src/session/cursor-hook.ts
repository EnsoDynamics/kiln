// Executed by the attempt's plugin hooks on Cursor CLI 2.x. The controller must answer before a
// tool or a prompt can proceed, including after a controller crash.
import { createHash } from "node:crypto";
import { join } from "node:path";
import { writeJsonAtomically } from "../state/state-files.js";
import { request } from "node:http";
import { readFileSync } from "node:fs";
const [socketPath, event, results] = process.argv.slice(2);
/** The events whose failure must stop what they guard. Exit 2 on any other would feed stderr to the model or keep its turn going. */
const guarded = event === "PreToolUse" || event === "UserPromptSubmit";
try {
  const body = readFileSync(0);
  if (!socketPath || !event || body.length > 4 * 1024 * 1024) throw new Error("Invalid Grok Build hook.");
  // A completion can arrive after the controller exits. Preserve only its native identity so
  // recovery can settle the matching admitted operation.
  if (results && (event === "PostToolUse" || event === "PostToolUseFailure")) {
    const payload = JSON.parse(body.toString("utf8"));
    if (payload.hook_event_name === event && typeof payload.tool_use_id === "string") {
      const name = createHash("sha256").update(payload.tool_use_id).digest("hex");
      writeJsonAtomically(join(results, name + ".json"), { chat: payload.session_id, tool: payload.tool_name, id: payload.tool_use_id });
    }
  }
  const result = await new Promise<string>((resolve, reject) => {
    const call = request({ socketPath, path: "/" + event, method: "POST", timeout: 4_000 }, response => {
      let text = "";
      response.setEncoding("utf8").on("data", chunk => { text += chunk; });
      response.on("end", () => response.statusCode === 200 ? resolve(text) : reject(new Error("Admission closed.")));
      response.on("error", reject);
    });
    call.on("error", reject).on("timeout", () => call.destroy(new Error("Admission timed out.")));
    call.end(body);
  });
  process.stdout.write(result);
} catch {
  // Exit 2 denies a tool and blocks a prompt.
  process.stderr.write("Kiln could not account for this Grok Build operation. Resume from Kiln.");
  process.exitCode = guarded ? 2 : 1;
}
