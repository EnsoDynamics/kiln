// `kiln exit` with its two modes and `kiln cancel-exit` (Kiln Home Status and Navigation AC-CLI-01,
// AC-EXIT-08; technical design "Command line" and "Compatibility"): each flag sends its mode in the
// journal's `exit` action, `cancel-exit` is its own action, a run without the `home` feature refuses
// both before anything is sent while plain `kiln exit` still reaches it, and a run a live home
// started gives `kiln home exit` as the refusal's next step. A stand-in controller stands for the run.

import { createServer, type IncomingMessage } from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { afterEach, expect, it } from "vitest";
import { runKilnCommand } from "../kiln-command.js";
import { EXIT_STARTED_BY_HOME_REASON } from "../engine/engine.js";
import { createHarness, type Harness } from "../test-support/engine-harness.js";
import { FOLDER } from "../test-support/fixture-documents.js";
import { processStartTime } from "../platform/process-start-time.js";
import { writeJsonAtomically } from "../state/state-files.js";

let h: Harness | undefined;
let close: (() => Promise<void>) | undefined;
afterEach(async () => { await close?.(); close = undefined; await h?.cleanup(); h = undefined; });
const target = () => join(h!.repository, `docs/prds/${FOLDER}`);
const body = (request: IncomingMessage) => new Promise<string>(resolve => { let text = ""; request.on("data", chunk => text += String(chunk)); request.on("end", () => resolve(text)); });

/** A stand-in controller for the harness's run advertising `features`; it records each instruction, and refuses each with `refusal` when given. */
async function standIn(features: string[], refusal?: { code: string; message: string }) {
  const posted: Record<string, unknown>[] = [];
  const canonical = target(); const execution = h!.engine.record.executionId;
  const fake = createServer(async (request, response) => {
    response.setHeader("Content-Type", "application/json");
    if (request.method === "GET" && request.url === "/api/control/v1/capabilities") { response.end(JSON.stringify({ protocol_major: 1, execution_id: execution, prd_path: canonical, instance: { pid: process.pid, process_start_time: null }, features })); return; }
    if (request.method === "POST" && request.url === "/api/control/v1/commands") {
      const instruction = JSON.parse(await body(request)) as Record<string, unknown>; posted.push(instruction);
      const errors = refusal ? [{ ...refusal, retryable: false, next_command: `kiln status ${canonical} --json`, next_argv: ["kiln", "status", canonical, "--json"] }] : [];
      response.end(JSON.stringify({ schema_version: "1", ok: !refusal, observed_at: new Date().toISOString(), prd_path: canonical, execution_id: execution, command_id: instruction.command_id, operation: { state: refusal ? "refused" : "accepted", action: instruction.action, outcome: refusal?.code ?? null }, errors })); return;
    }
    response.writeHead(404); response.end("{}");
  });
  await new Promise<void>((resolve, reject) => { fake.once("error", reject); fake.listen(0, "127.0.0.1", resolve); });
  writeJsonAtomically(join(h!.stateDirectory, "instance.lock"), { pid: process.pid, processStartTime: await processStartTime(process.pid), port: (fake.address() as AddressInfo).port });
  close = () => new Promise<void>(resolve => { fake.closeAllConnections(); fake.close(() => resolve()); });
  return posted;
}

async function kiln(args: string[]) {
  let stdout = ""; let stderr = "";
  const code = await runKilnCommand(args, { cwd: h!.sandbox.root, env: h!.env, stdout: { write: (text: string) => (stdout += text) }, stderr: { write: (text: string) => (stderr += text) } });
  return { code, stderr, json: () => JSON.parse(stdout) as { ok: boolean; errors: { code: string; message: string; next_command: string | null; next_argv: string[] | null }[] } };
}
const safety = (id: string) => ["--only-if-status-matches", `${h!.engine.record.executionId}:token`, "--command-id", id, "--json"];

it("sends kiln exit's mode and kiln cancel-exit to a run with the home feature", async () => {
  h = await createHarness({ sessions: [] });
  const posted = await standIn(["status", "commands", "command_status", "after_delivery", "home"]);
  expect((await kiln(["exit", target(), "--after-current-step", ...safety("exit-1")])).code).toBe(0);
  expect((await kiln(["exit", target(), "--now", ...safety("exit-2")])).code).toBe(0);
  expect((await kiln(["exit", target(), ...safety("exit-3")])).code).toBe(0);
  expect((await kiln(["cancel-exit", target(), ...safety("keep-1")])).code).toBe(0);
  expect(posted.map(one => [one.action, one.inputs])).toEqual([
    ["exit", { via: "command_line", mode: "after_current_step" }],
    ["exit", { via: "command_line", mode: "now" }],
    // With neither flag the run reads no mode as the one Exit Kiln, which is what an older command line sends.
    ["exit", { via: "command_line" }],
    ["cancel-exit", {}],
  ]);
  // Both flags at once is invalid, before anything is sent.
  expect((await kiln(["exit", target(), "--now", "--after-current-step", ...safety("exit-4")])).code).toBe(2);
  expect(posted).toHaveLength(4);
});

it("refuses either flag and kiln cancel-exit on a run from an older Kiln, which still takes plain kiln exit", async () => {
  h = await createHarness({ sessions: [] });
  const posted = await standIn(["status", "commands", "command_status", "after_delivery"]);
  for (const args of [["exit", target(), "--now"], ["exit", target(), "--after-current-step"], ["cancel-exit", target()]]) {
    const answer = await kiln([...args, ...safety(`old-${args.length}-${args[2] ?? ""}`)]);
    expect(answer.code, args.join(" ")).toBe(4);
    expect(answer.json().errors[0]).toMatchObject({ code: "instance_incompatible", message: expect.stringContaining("Restart the run with updated Kiln") });
  }
  expect(posted).toEqual([]);
  expect((await kiln(["exit", target(), ...safety("old-plain")])).code).toBe(0);
  expect(posted.map(one => one.inputs)).toEqual([{ via: "command_line" }]);
});

it("gives kiln home exit as the next step when the run a live home started refuses kiln exit", async () => {
  h = await createHarness({ sessions: [] });
  await standIn(["status", "commands", "command_status", "after_delivery", "home"], { code: "control_unavailable", message: EXIT_STARTED_BY_HOME_REASON });
  const answer = await kiln(["exit", target(), ...safety("from-home")]);
  expect(answer.code).toBe(3);
  expect(answer.json().errors[0]).toMatchObject({ code: "control_unavailable", next_command: "kiln home exit", next_argv: ["kiln", "home", "exit"], message: expect.stringContaining("kiln home exit") });
});
