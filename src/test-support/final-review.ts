// A run at its final review, over several repositories on GitHub, for the tests of Kiln Start the
// Build Repositories: a real engine, disposable Git and the scripted stand-in as each session. One
// run at a time: `h` and `server` are the ones `atFinalReview` and `serve` made last. Register
// `afterEach(endFinalReview)`.
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, onTestFinished } from "vitest";
import { runKilnCommand } from "../kiln-command.js";
import type { reviewFacts } from "../control/review-repositories.js";
import { NEW_COMMAND_ID } from "../control/waiver-facts.js";
import { runFacts } from "../engine/run-facts.js";
import { withRunView } from "../engine/run-view.js";
import { buildSnapshot } from "../engine/snapshot.js";
import { processStartTime } from "../platform/process-start-time.js";
import { startLocalServer, type LocalServer } from "../server/local-server.js";
import { writeJsonAtomically } from "../state/state-files.js";
import { createHarness, waitFor, type Harness, type ScenarioSession } from "./engine-harness.js";
import { ASSUMPTIONS, DESIGN, PRD } from "./fixture-documents.js";
import { createGithubOrigin, createRepository, git } from "./git-repositories.js";
import { boundPort } from "./os-ports.js";

export let h: Harness;
export let server: LocalServer | undefined;
export async function closeServer() { await server?.close(); server = undefined; }
export async function endFinalReview() { await closeServer(); await h?.cleanup(); }

export const folder = "count-boxes";
export const dir = `docs/prds/${folder}`;
export const BRANCH = `feature/${folder}`;
export const review = `${dir}/${folder}-stakeholder-review.html`;
export const phaseFile = (id: number) => `${dir}/phase-${id}-part.md`;
export const phaseDoc = (id: number, repositories?: string) => `# Phase ${id}: Part ${id}\n${repositories ? `\n**Repositories:** ${repositories}\n` : ""}\n## Acceptance criteria covered\nAC-RET-01\n\n## Phase dependencies\n${id === 1 ? "None" : id - 1}\n`;
export const report = (messages: string[] = [], by = "this_session") => ({ result: "```kiln-report\n" + JSON.stringify({
  kilnReport: 1, ran: [{ skill: "phase-split", title: "phase-split" }], finished: true, next: { kind: "build", skill: "build", title: "build", reaches: [] },
  milestones: ["prd_refined", "design_ready", "requirements_finished", "review_made"].map(name => ({ name, by })), prdDirectory: dir,
  ...(messages.length ? { messages: messages.map(id => ({ id, outcome: "worked_in" })), changes: ["The plan's repositories."] } : {}),
}) + "\n```" });
/** One session that writes everything up to the final review, over the repositories each phase names. */
export const requirements = (...phases: (string | undefined)[]): ScenarioSession => ({ actions: [
  { write: { path: `${dir}/${folder}-prd.md`, content: PRD } }, { write: { path: `${dir}/technical-design.md`, content: DESIGN } }, { write: { path: `${dir}/${folder}-assumptions.md`, content: ASSUMPTIONS } },
  ...phases.map((repositories, at) => ({ write: { path: phaseFile(at + 1), content: phaseDoc(at + 1, repositories) } })),
  { write: { path: review, content: "<h1>Final</h1>" } }, { commit: "requirements" }, report(), { exit: 0 }] });
/** Feedback worked in: the phases' repositories as it leaves them, once `go` is there. */
export const feedbackSession = (message: string, marks: { working: string; go: string }, phases: Record<number, string>, by?: string): ScenarioSession => ({ actions: [
  { touch: marks.working }, { waitForFile: marks.go }, ...Object.entries(phases).map(([id, repositories]) => ({ write: { path: phaseFile(Number(id)), content: phaseDoc(Number(id), repositories) } })),
  { write: { path: review, content: `<h1>Final after ${message}</h1>` } }, { commit: message }, report([message], by), { exit: 0 }] });

/** What a session says when the requirements go on after it, with the milestones reached so far. */
export const goesOn = (next: string, milestones: string[], messages: string[] = []) => ({ result: "```kiln-report\n" + JSON.stringify({
  kilnReport: 1, ran: [{ skill: "phase-split", title: "phase-split" }], finished: true, next: { kind: "requirements", skill: next, title: next, reaches: [] },
  milestones: milestones.map(name => ({ name, by: "this_session" })), prdDirectory: dir,
  ...(messages.length ? { messages: messages.map(id => ({ id, outcome: "worked_in" })), changes: ["The plan is cut again."] } : {}),
}) + "\n```" });

/** A repository on GitHub with `develop` and `main`, checked out beside the PRD's when `beside`. */
export function repository(name: string, beside = true, owner = "acme") {
  const origin = createGithubOrigin(h.sandbox, owner, name);
  const checkout = createRepository(h.sandbox, !beside ? `.seed/${name}` : owner === "acme" ? name : `${owner}-${name}`, origin.url);
  git(h.sandbox, checkout, "commit", "-q", "--allow-empty", "-m", "released"); git(h.sandbox, checkout, "push", "-q", "origin", "develop:refs/heads/main");
  git(h.sandbox, checkout, "reset", "-q", "--hard", "HEAD~"); git(h.sandbox, checkout, "push", "-q", "origin", "develop");
  if (!beside) rmSync(join(h.sandbox.root, ".seed"), { recursive: true });
  return { bare: origin.bare, checkout, git: (...args: string[]) => git(h.sandbox, checkout, ...args).trim(), onOrigin: (branch: string) => git(h.sandbox, origin.bare, "rev-parse", branch).trim() };
}
/** A run at its final review, its repositories on GitHub, the search confined to the sandbox. */
export async function atFinalReview(sessions: ScenarioSession[], options: Parameters<typeof createHarness>[0] extends infer O ? Partial<O> : never, beside: () => void | Promise<void>) {
  h = await createHarness({ sourceBrief: "# Count boxes\n", folder, sessions, ...options });
  const hosted = createGithubOrigin(h.sandbox, "acme", "acme-shop");
  git(h.sandbox, h.origin, "push", "-q", "--mirror", hosted.bare);
  git(h.sandbox, h.repository, "remote", "set-url", "origin", hosted.url);
  h.env.GIT_SSH_COMMAND = h.sandbox.env.GIT_SSH_COMMAND;
  h.env.HOME = h.sandbox.root; h.env.USERPROFILE = h.sandbox.root;
  await beside();
  expect(await h.engine.start()).toMatchObject({ ok: true });
  await h.engine.settled();
  expect(h.engine.reviewStop).toBe("final");
}
export async function serve() {
  server = await startLocalServer({ engine: h.engine, port: 0, folderName: folder, featureName: folder, token: h.engine.record.token });
  const origin = `http://127.0.0.1:${boundPort(server.address)}`;
  return async (path: string, body: unknown = {}) => {
    const response = await fetch(`${origin}/api/${path}`, { method: "POST", headers: { Origin: origin, "X-Kiln-Token": h.engine.record.token, "X-Kiln-Status": h.engine.controlView().token, "X-Kiln-Command-Id": randomUUID(), "Content-Type": "application/json" }, body: JSON.stringify(body) });
    return { status: response.status, body: await response.json() as Record<string, unknown> };
  };
}
export const snapshot = () => { const built = buildSnapshot(h.engine); return withRunView(built, runFacts(h.engine, built, { includeTiming: false })); };
export const row = (name: string) => snapshot().repositories.find(one => one.name === name)!;
export const card = () => snapshot().start!;
export const holds = () => card().holds.filter(hold => hold.repository !== undefined).map(hold => [hold.repository, hold.text]);
export const checked = () => waitFor(() => h.engine.checkingRepositories === undefined);
export const endedBy = (key = "pull_request") => snapshot().settingsRows.rows.find(one => one.key === key)!.endedBy;
export const worktree = (name: string) => join(h.engine.worktreePath, "..", name);
export const signals = () => { const at = mkdtempSync(join(tmpdir(), "kiln-final-build-")); onTestFinished(() => rmSync(at, { recursive: true, force: true })); return (name: string) => ({ working: join(at, `${name}-working`), go: join(at, `${name}-go`) }); };

/** `kiln` at a terminal, for the review being served: the command itself, over the same connection a person's or a bot's takes. */
export async function terminal() {
  const lock = join(h.stateDirectory, "instance.lock");
  writeJsonAtomically(lock, { pid: process.pid, processStartTime: await processStartTime(process.pid), port: boundPort(server!.address) });
  const path = join(h.repository, h.engine.record.origin!.path);
  const run = async (...args: string[]) => {
    let out = "", err = "";
    const code = await runKilnCommand(args, { cwd: h.sandbox.root, env: h.env, stdout: { write: text => { out += text; return true; } }, stderr: { write: text => { err += text; return true; } } });
    if (err) throw new Error(`kiln ${args.join(" ")} printed to stderr: ${err}`);
    return { code, out };
  };
  const read = async (...args: string[]) => JSON.parse((await run(...args, "--json")).out) as TerminalAnswer;
  const status = () => read("status", path);
  /** What `kiln status` says of one repository, its row and everything under it, with the status token written `<token>`. */
  const said = async (repository: string) => {
    const { status_token } = await status();
    const lines = (await run("status", path)).out.replaceAll(status_token, "<token>").split("\n");
    const from = lines.findIndex(line => line.startsWith(`  ${repository} (`));
    return lines.slice(from, lines.findIndex((line, at) => at > from && !line.startsWith("    ")));
  };
  /** A command that changes the run, with the status token a bot has just read. */
  const change = async (name: string, ...args: string[]) => read(name, path, ...args, "--only-if-status-matches", (await status()).status_token, "--command-id", randomUUID());
  /** Runs a command exactly as `kiln status` gives it, with the new command id it asks for. */
  const asGiven = (argv: readonly string[], values: Record<string, string> = {}) => read(...argv.slice(1).map(arg => arg === NEW_COMMAND_ID ? randomUUID() : values[arg] ?? arg));
  return { path, run, read, status, said, change, asGiven };
}
export interface TerminalAnswer {
  ok: boolean; status_token: string;
  review_repositories: NonNullable<ReturnType<typeof reviewFacts>> | null;
  controls: { name: string; available: boolean; reason: string | null }[];
  operation: { state: string; outcome: string | null; reason: string | null; ended?: string[] };
  errors: { code: string; message: string }[];
}
