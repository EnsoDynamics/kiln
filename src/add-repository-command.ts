import { startPath } from "./requirements/run-path.js";
// `kiln add-repository <name>`: a session (or a person) in a PRD's workspace asks the Kiln
// running for that PRD to add a repository (multi-repo PRD AC-ADD-01, CLI-001; technical design,
// "The command"). It is a client of the running Kiln's HTTP API, like the browser view.

import { readdirSync, realpathSync } from "node:fs";
import { request } from "node:http";
import { basename, join, resolve } from "node:path";
import { isInWorkspace } from "./engine/phase-workspace.js";
import { comparable, displayPath, expandHome, isWithin, realPathOfNearestAncestor } from "./engine/worktree-setup.js";
import { TOKEN_HEADER } from "./server/local-server.js";
import { liveInstance } from "./state/instance-lock.js";
import { readPrdRecord, type PrdRecord } from "./state/records.js";
import { prdKey, stateRoot } from "./state/state-files.js";

interface CommandStreams {
  cwd: string;
  env: NodeJS.ProcessEnv;
  stdout: { write(text: string): unknown };
  stderr: { write(text: string): unknown };
}

const USAGE = "Usage: kiln add-repository <owner>/<repository>, the path in the repository's remote address";

/**
 * Runs `kiln add-repository` and returns its exit code: 0 when the repository is in the
 * workspace, 1 when Kiln refused or couldn't be reached, 2 for a usage error.
 *
 *   await runAddRepository(["notifications"], context)
 *   // prints "Added notifications at ~/acme/.worktrees/customer-returns/notifications, on feature/customer-returns from main."
 *   //   and "Read its CLAUDE.md and AGENTS.md, if it has them, before you change it." on the line under it
 */
export async function runAddRepository(args: string[], context: CommandStreams): Promise<number> {
  if (args.length !== 1 || args[0]!.startsWith("-")) {
    context.stderr.write(`${USAGE}\n`);
    return 2;
  }
  const name = args[0]!;
  const fail = (message: string) => {
    context.stderr.write(`kiln: ${message}\n`);
    return 1;
  };

  const directory = realpathSync.native(resolve(context.cwd));
  const found = await findPrd(stateRoot(context.env), directory);
  if (found.kind === "none") return fail(`${directory} isn't in a Kiln workspace.`);
  if (found.kind === "several") {
    return fail(`${directory} is in the workspace of more than one PRD (${found.featureNames.join(", ")}); run it from inside a repository's worktree.`);
  }
  const { record, stateDirectory, phaseId } = found;
  const instance = await liveInstance(stateDirectory);
  if (!instance) return fail(`kiln run isn't running for ${record.featureName}, so nothing was added.`);

  let answer: { status: number; body: Record<string, unknown> };
  try {
    answer = await post(instance.port, record.token, { name, ...(phaseId === undefined ? {} : { phase: phaseId }) });
  } catch (error) {
    return fail(`Couldn't reach Kiln at 127.0.0.1:${instance.port}: ${(error as Error).message}`);
  }
  const { body } = answer;
  // Kiln's answer when it would ask a person where the repository is: its own words, nothing added (find repositories anywhere AC-SESSION-01).
  if (answer.status !== 200 && body.asked === true && typeof body.reason === "string") {
    context.stderr.write(`${body.reason}\n`);
    return 1;
  }
  if (answer.status !== 200) return fail(typeof body.reason === "string" ? body.reason : `Kiln answered ${answer.status}.`);
  const label = typeof body.label === "string" ? body.label : name;
  if (body.added === false) {
    context.stdout.write(`${label} is already in the workspace at ${String(body.worktreePath)}.\n`);
    return 0;
  }
  // Two lines, the path as Kiln shows paths, as the drawing of a session's request has them (find repositories anywhere AC-SEE-05).
  context.stdout.write(
    `Added ${label} at ${displayPath(String(body.worktreePath))}, on ${String(body.branch)} from ${String(body.baseBranch)}.\nRead its CLAUDE.md and AGENTS.md, if it has them, before you change it.\n`,
  );
  return 0;
}

interface FoundPrd { record: PrdRecord; stateDirectory: string; /** The phase whose own workspace the folder is in (Kiln Parallel Phases, "Helper commands a session runs"). */ phaseId?: string }
type PrdLookup = { kind: "found" } & FoundPrd | { kind: "none" } | { kind: "several"; featureNames: string[] };

/**
 * The PRD and phase whose own workspace contains the directory, else the PRD whose recorded
 * worktree contains it, else the one whose workspace folder does, found among Kiln's state directories (`<root>/<repository>-<hash>/<PRD key>/prd.json`).
 *
 * Only a record in the folder Kiln itself would name for it counts: a copy of a PRD's state set
 * aside beside the original (`<PRD key>.reset-20261111`) still claims the same worktree, and is
 * not a PRD. When several PRDs do claim the folder, the one a running Kiln holds is the answer.
 */
export async function findPrd(root: string, directory: string): Promise<PrdLookup> {
  const inPhase: FoundPrd[] = [];
  const inWorktree: FoundPrd[] = [];
  const inWorkspace: FoundPrd[] = [];
  for (const stateDirectory of prdStateDirectories(root)) {
    let record: PrdRecord | undefined;
    try {
      record = readPrdRecord(stateDirectory);
    } catch {
      continue;
    }
    if (!record || basename(stateDirectory) !== prdKey(startPath(record))) continue;
    const phase = Object.entries(record.phases).find(([, facts]) => facts.parallel && facts.parallel.removedAt === undefined && isInWorkspace(directory, facts.parallel));
    if (phase) { inPhase.push({ record, stateDirectory, phaseId: phase[0] }); continue; }
    const worktrees = record.repositories.length > 0 ? record.repositories.map((entry) => entry.worktreePath) : [record.settings.worktreePath];
    if (worktrees.some((path) => contains(path, directory))) inWorktree.push({ record, stateDirectory });
    else if (contains(record.settings.workspaceFolder, directory)) inWorkspace.push({ record, stateDirectory });
  }
  for (const level of [inPhase, inWorktree, inWorkspace]) {
    if (level.length === 1) return { kind: "found", ...level[0]! };
    if (level.length > 1) {
      const running: typeof level = [];
      for (const candidate of level) if (await liveInstance(candidate.stateDirectory)) running.push(candidate);
      if (running.length === 1) return { kind: "found", ...running[0]! };
      return { kind: "several", featureNames: level.map((candidate) => candidate.record.featureName) };
    }
  }
  return { kind: "none" };
}

/** Why a command that needs exactly one running Kiln for this folder found none or several. */
export function lookupProblem(found: Exclude<PrdLookup, { kind: "found" }>, directory: string): string {
  return found.kind === "none"
    ? `${directory} isn't in a Kiln workspace.`
    : `${directory} is in the workspace of more than one PRD (${found.featureNames.join(", ")}), and Kiln is not running for exactly one of them.`;
}

function prdStateDirectories(root: string): string[] {
  const directories: string[] = [];
  const list = (path: string) => {
    try {
      return readdirSync(path, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => join(path, entry.name));
    } catch {
      return [];
    }
  };
  for (const repository of list(root)) directories.push(...list(repository));
  return directories;
}

function contains(folder: string, directory: string): boolean {
  if (folder === "") return false;
  return isWithin(comparable(directory), comparable(realPathOfNearestAncestor(resolve(expandHome(folder)))));
}

/**
 * `POST /api/repositories` with the PRD's token, Host and Origin as Kiln's checks require. It
 * waits with no response timeout at all: setup can take Kiln's 30-minute setup timeout, and
 * Node's `fetch` gives up waiting for headers after 5 minutes.
 */
function post(port: number, token: string, body: unknown): Promise<{ status: number; body: Record<string, unknown> }> {
  const text = JSON.stringify(body);
  return new Promise((resolvePost, reject) => {
    const req = request(
      {
        host: "127.0.0.1",
        port,
        method: "POST",
        path: "/api/repositories",
        headers: {
          Host: `127.0.0.1:${port}`,
          Origin: `http://127.0.0.1:${port}`,
          "Content-Type": "application/json",
          "Content-Length": Buffer.byteLength(text),
          [TOKEN_HEADER]: token,
        },
      },
      (response) => {
        let data = "";
        response.setEncoding("utf8");
        response.on("data", (chunk: string) => (data += chunk));
        response.on("end", () => {
          try {
            resolvePost({ status: response.statusCode ?? 0, body: JSON.parse(data) as Record<string, unknown> });
          } catch {
            resolvePost({ status: response.statusCode ?? 0, body: { reason: data.trim() } });
          }
        });
        response.on("error", reject);
      },
    );
    req.setTimeout(0);
    req.on("error", reject);
    req.end(text);
  });
}
