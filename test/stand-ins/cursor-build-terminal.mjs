// Controlled native terminal for build/recovery integration, paired with real Cursor qualification.
import { execFileSync, spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
const args = process.argv.slice(2);
const arg = name => args[args.indexOf(name) + 1];
const root = process.env.KILN_CURSOR_TEST_ROOT;
if (!root || !process.cwd().startsWith(root + "/")) throw Error("This fixture requires its private test workspace.");
const resume = args.includes("--resume");
const chat = resume ? arg("--resume") : randomUUID();
const profile = process.env.CURSOR_CONFIG_DIR;
const model = arg("--model");
const transcript = join(process.env.HOME, ".cursor/projects/fixture/agent-transcripts", chat, chat + ".jsonl");
mkdirSync(dirname(transcript), { recursive: true });
const publish = async prompt => {
  const previous = existsSync(transcript) ? readFileSync(transcript, "utf8").trim().split("\n").map(JSON.parse).filter(row => row.role) : [];
  const scenario = JSON.parse(readFileSync(join(root, "cursor-scenario.json"), "utf8"));
  if (scenario.resetInSeconds) {
    scenario.error += " Resets at " + new Date(Date.now() + 1000 * scenario.resetInSeconds).toISOString();
    delete scenario.resetInSeconds;
  }
  if (!resume && scenario.preparationRelease) {
    if (!existsSync(scenario.preparationRelease)) {
      setTimeout(() => publish(prompt), 50);
      return;
    }
    const { hooks } = JSON.parse(readFileSync(join(arg("--plugin-dir"), "hooks/hooks.json"), "utf8"));
    const generation = randomUUID();
    for (const command of ["git diff --quiet HEAD && git rev-parse HEAD && ./validate", 'touch "$KILN_TEST_REPAIR"', "git diff --quiet HEAD && git rev-parse HEAD && ./validate"]) {
      const event = { conversation_id: chat, generation_id: generation, tool_name: "Shell", tool_use_id: randomUUID(), cwd: process.cwd(), tool_input: { command } };
      const hook = (name, extra) => execFileSync("/bin/sh", ["-c", hooks[name][0].command], { input: JSON.stringify({ ...event, ...extra, hook_event_name: name }) });
      hook("preToolUse", {});
      const result = spawnSync("sh", ["-c", command], { encoding: "utf8" });
      hook(result.status === 0 ? "postToolUse" : "postToolUseFailure", { tool_output: JSON.stringify({ exitCode: result.status, stdout: result.stdout, stderr: result.stderr }) });
    }
  }
  if (scenario.audit && prompt.includes("Pinned CLI:")) {
    const { auditReportFixture } = await import("./audit-report-fixture.mjs");
    await auditReportFixture({ prompt, toolCall: () => randomUUID(), toolResult: () => {} });
  }
  appendFileSync(join(root, "cursor-turns.jsonl"), JSON.stringify({ chat, model, prompt, cwd: process.cwd(), resume }) + "\n");
  const rows = [...previous, { role: "user", message: { content: [{ type: "text", text: "<user_query>\n" + prompt + "\n</user_query>" }] } },
    { role: "assistant", message: { content: [{ type: "text", text: "Fixture build progress." }] } }, { type: "turn_ended", ...scenario }];
  if (scenario.exitAfterInput) rows.splice(-2);
  writeFileSync(transcript, rows.map(row => JSON.stringify(row)).join("\n") + "\n");
  if (scenario.exitAfterInput) setTimeout(() => process.exit(1), 600);
};
if (resume) {
  if (!existsSync(transcript)) throw Error("Saved conversation missing");
  publish(args.at(-1));
} else {
  const [modelId, suffix] = model.split("[");
  const parameters = suffix.slice(0, -1).split(",").map(pair => { const [id, value] = pair.split("="); return { id, value }; });
  writeFileSync(join(profile, "cli-config.json"), JSON.stringify({ selectedModel: { modelId, parameters } }));
  const config = JSON.parse(readFileSync(join(arg("--plugin-dir"), "hooks/hooks.json"), "utf8"));
  execFileSync("/bin/sh", ["-c", config.hooks.sessionStart[0].command], { input: JSON.stringify({ hook_event_name: "sessionStart", conversation_id: chat, model: "claude-opus-4-8-thinking-high", workspace_roots: [process.cwd()] }) });
  process.stdin.setRawMode(true);
  process.stdout.write("\x1b[?2004h→ Plan, search, build anything\n");
  let input = "";
  process.stdin.on("data", chunk => {
    input += chunk.toString();
    if (input.endsWith("\x1b[201~\r")) {
      publish(input.slice("\x1b[200~".length, -7).replaceAll("\r", "\n"));
      input = "";
    }
  });
}
setInterval(() => {}, 3600000);
