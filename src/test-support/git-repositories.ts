// Real temporary Git repositories for integration tests, isolated from the person's own Git
// configuration, with a local bare repository available as `origin`.

import { execFileSync, spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { findExecutable } from "../platform/helper-process.js";
import { fileURLToPath } from "node:url";
import { expect } from "vitest";

export interface Sandbox {
  root: string;
  /** Environment for every git call in the test and for Kiln itself: no global or system Git config. */
  env: NodeJS.ProcessEnv;
  /** Removes the sandbox; on Windows it waits out processes still ending. */
  cleanup(): Promise<void>;
}

/** A native fixture path quoted for the real POSIX shell used by scripted provider calls. */
export function posixShellPath(path: string): string {
  const native = process.platform === "win32" ? path.replaceAll("\\", "/") : path;
  return "'" + native.replaceAll("'", "'\\''") + "'";
}

/**
 * Matches the same moment however Git wrote it: some versions print a UTC commit date with `Z`, others with `+00:00`.
 *
 *   expect(line.lastChanged).toEqual(sameInstant("2026-10-04T12:00:00Z"));
 */
export const sameInstant = (iso: string) => expect.toSatisfy((shown: string) => Date.parse(shown) === Date.parse(iso), `the instant ${iso}`);

/** A test CLI sees its fixture agents without discovering the developer's signed-in providers. */
export function fixtureAgentPath(env: NodeJS.ProcessEnv, ...fixtureBins: string[]): string {
  const directories = (env.PATH ?? env.Path ?? "").split(delimiter);
  const system = directories.filter(path => !["claude", "codex", "agent", "agy"].some(name => findExecutable(name, { PATH: path, PATHEXT: env.PATHEXT })));
  return [...fixtureBins, ...system].join(delimiter);
}

export function createSandbox(): Sandbox {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), "kiln-test-")));
  const globalConfig = join(root, "empty.gitconfig");
  // No automatic maintenance: after a commit of thousands of files git would start a detached `git maintenance`
  // that keeps repacking .git/objects after the test has ended, and the sandbox then can't be removed.
  writeFileSync(globalConfig, "[gc]\n\tauto = 0\n[maintenance]\n\tauto = false\n");
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    GIT_CONFIG_GLOBAL: globalConfig,
    GIT_CONFIG_NOSYSTEM: "1",
    GIT_AUTHOR_NAME: "Kiln Test",
    GIT_AUTHOR_EMAIL: "kiln-test@example.com",
    GIT_COMMITTER_NAME: "Kiln Test",
    GIT_COMMITTER_EMAIL: "kiln-test@example.com",
    NO_COLOR: "1",
    // Kiln's state goes in the sandbox, never the person's own state folder.
    XDG_STATE_HOME: join(root, "state"),
    LOCALAPPDATA: join(root, "state"),
    // Session transcripts, which the stand-in claude keeps and Stayed in the workspace reads, stay in the sandbox too.
    CLAUDE_CONFIG_DIR: join(root, "claude-config"),
    // So does Cursor CLI's home: Kiln reads its model cache from there.
    GROK_HOME: join(root, "grok-home"),
  };
  // Keep CLI scenarios from probing signed-in providers on every refresh. Homebrew
  // can install tmux beside agy, so preserve each tool's original PATH selection.
  // Windows fixtures opt in individually as before, since symlinks may be restricted.
  if (process.platform !== "win32") {
    env.PATH = fixtureAgentPath(process.env);
    const tools = join(root, "system-tools");
    for (const name of ["tmux", "pwsh", "sh", "git", "node", "npm"]) {
      const executable = findExecutable(name, process.env);
      if (!executable || executable === findExecutable(name, env)) continue;
      mkdirSync(tools, { recursive: true });
      symlinkSync(executable, join(tools, name));
    }
    if (existsSync(tools)) env.PATH = tools + delimiter + env.PATH;
  }
  const skills = ["delivery-audit", "test-audit", "implement-from-requirements", "deliverable-review", "test-hardening", "refactor-pass", "implementation-lifecycle", "engineering-principles", "pre-commit-validation", "continuation-prompt", "phase-split"];
  for (const name of skills) {
    const directory = join(root, "claude-config", "skills", name);
    mkdirSync(directory, { recursive: true });
    writeFileSync(join(directory, "SKILL.md"), `---\nname: ${name}\ndescription: Kiln test fixture\n---\n# ${name}\n`);
  }
  // On Windows a folder can't be removed while a process that just ended still holds it, and
  // taskkill returns before the tree it ends is gone. rmSync's own retries don't cover an EBUSY
  // on its first rmdir. Elsewhere a helper the test started (an account or usage read, a stand-in)
  // can still be writing a file as the folder is emptied, which leaves it not empty. Cleanup
  // retries for up to 10 seconds itself, then names what is left and what may hold it.
  const cleanup = async () => {
    const deadline = Date.now() + 10_000;
    for (;;) {
      try {
        rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
        return;
      } catch (error) {
        const code = (error as NodeJS.ErrnoException).code;
        const retried = process.platform === "win32" ? code === "EBUSY" || code === "EPERM" : code === "ENOTEMPTY";
        if (!retried) throw error;
        if (Date.now() < deadline) {
          await new Promise((resolve) => setTimeout(resolve, 250));
          continue;
        }
        if (process.platform !== "win32") {
          const left = spawnSync("find", [root], { encoding: "utf8" }).stdout.split("\n").slice(0, 40).join("\n");
          const processes = spawnSync("ps", ["-A", "-o", "pid=,ppid=,command="], { encoding: "utf8" }).stdout.split("\n").filter(line => line.includes(root)).join("\n");
          throw new Error(`${(error as Error).message}\nStill in the sandbox:\n${left}\nProcesses naming it:\n${processes}`, { cause: error });
        }
        const list = "Get-CimInstance Win32_Process | Where-Object { @('node.exe','cmd.exe','git.exe','sh.exe','bash.exe','sleep.exe','powershell.exe') -contains $_.Name } | ForEach-Object { \"$($_.ProcessId) $($_.ParentProcessId) $($_.Name) $($_.CommandLine)\" }";
        const processes = spawnSync("powershell", ["-NoProfile", "-Command", list], { encoding: "utf8" });
        throw new Error(`${(error as Error).message}\nTest process ${process.pid}; processes that may hold it:\n${processes.stdout}`, { cause: error });
      }
    }
  };
  return { root, env, cleanup };
}

export function git(sandbox: Sandbox, cwd: string, ...args: string[]): string {
  return execFileSync("git", args, { cwd, env: sandbox.env, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
}

/**
 * Stores file contents in the repository's objects, as one pack once there are 100 or more
 * (git fast-import's unpack limit), so that a following `git add` of thousands of new files finds
 * every blob already stored. Without it each file is written as its own loose object, about
 * 1.7 ms apiece on macOS: 17 seconds for 10,000 files, against under half a second this way. The
 * commit, index and working tree come out the same.
 *
 *   for (const [name, text] of files) writeFileSync(join(directory, name), text);
 *   storeBlobs(sandbox, repository, files.map(([, text]) => text));
 *   git(sandbox, repository, "add", "-A");
 */
export function storeBlobs(sandbox: Sandbox, repository: string, contents: string[]): void {
  const stream = contents.map((text) => `blob\ndata ${Buffer.byteLength(text)}\n${text}\n`).join("");
  execFileSync("git", ["fast-import", "--quiet"], { cwd: repository, env: sandbox.env, input: stream, stdio: ["pipe", "pipe", "pipe"] });
}

/** A repository on `develop` with one commit, its `origin` set to `originUrl` when given. */
export function createRepository(sandbox: Sandbox, name: string, originUrl?: string): string {
  const path = join(sandbox.root, name);
  mkdirSync(path, { recursive: true });
  git(sandbox, path, "init", "-q", "-b", "develop");
  writeFileSync(join(path, "README.md"), `# ${name}\n`);
  git(sandbox, path, "add", "-A");
  git(sandbox, path, "commit", "-q", "-m", "initial commit");
  if (originUrl) git(sandbox, path, "remote", "add", "origin", originUrl);
  return path;
}

/** Writes files into a directory of the repository and commits them. */
export function commitFiles(sandbox: Sandbox, repository: string, directory: string, files: Record<string, string>): void {
  const target = join(repository, directory);
  mkdirSync(target, { recursive: true });
  for (const [name, content] of Object.entries(files)) writeFileSync(join(target, name), content);
  git(sandbox, repository, "add", "-A");
  git(sandbox, repository, "commit", "-q", "-m", `add ${directory}`);
}

/**
 * Records both whole-PRD audits on the current branch as the Enso Method commits them by hand: an
 * empty clean delivery audit commit, then `test-audit.md` with a Status line that reads Done, both
 * under the PRD folder's name as their scope (Kiln Home Next Step AC-PATH-09).
 */
export function commitWholePrdAudits(sandbox: Sandbox, repository: string, directory: string): void {
  const scope = directory.split("/").at(-1)!;
  git(sandbox, repository, "commit", "-q", "--allow-empty", "-m", `docs(${scope}): delivery audit complete (whole PRD), every criterion implemented`);
  writeFileSync(join(repository, directory, "test-audit.md"), "# Test audit\n\n**Status:** Done 2026-11-03\n");
  git(sandbox, repository, "add", "-A");
  git(sandbox, repository, "commit", "-q", "-m", `docs(${scope}): test audit complete, every criterion Adequate or better`);
}

/**
 * Writes a stand-in executable that prints `stderr` and exits with `exitCode`: a shell script
 * on macOS and Linux, a .cmd file on Windows. Given `expectedArgs`, it exits 2 for any other
 * arguments, so a test also proves how Kiln called it. Returns its path.
 */
export function writeStandIn(directory: string, name: string, exitCode: number, stderr = "", expectedArgs?: string): string {
  mkdirSync(directory, { recursive: true });
  if (process.platform === "win32") {
    const path = join(directory, `${name}.cmd`);
    const guard = expectedArgs ? `if not "%*"=="${expectedArgs}" exit /b 2\r\n` : "";
    writeFileSync(path, `@echo off\r\n${guard}${stderr ? `echo ${stderr} 1>&2\r\n` : ""}exit /b ${exitCode}\r\n`);
    return path;
  }
  const path = join(directory, name);
  const guard = expectedArgs ? `[ "$*" = "${expectedArgs}" ] || exit 2\n` : "";
  writeFileSync(path, `#!/bin/sh\n${guard}${stderr ? `echo '${stderr}' >&2\n` : ""}exit ${exitCode}\n`);
  chmodSync(path, 0o755);
  return path;
}

/** A bare repository standing in for GitHub as `origin`. */
export function createBareOrigin(sandbox: Sandbox, name: string): string {
  const path = join(sandbox.root, `${name}.git`);
  git(sandbox, sandbox.root, "init", "-q", "--bare", "-b", "develop", path);
  return path;
}

/**
 * Installs the stand-in `claude` and `gh` (test/stand-ins/) in a folder as commands: a shell
 * script on macOS and Linux, a .cmd file on Windows, each running the script with this Node.
 */
export function installStandIns(directory: string): { claude: string; gh: string } {
  mkdirSync(directory, { recursive: true });
  const standIns = fileURLToPath(new URL("../../test/stand-ins/", import.meta.url));
  const install = (name: string, script: string) => {
    const target = join(standIns, script);
    if (process.platform === "win32") {
      const path = join(directory, `${name}.cmd`);
      writeFileSync(path, `@"${process.execPath}" "${target}" %*\r\n`);
      return path;
    }
    const path = join(directory, name);
    // A literal version probe needs only the wrapper. Keep delayed and failing
    // probes, and the stand-in's default version, in the full script.
    const version = name === "claude" ? `if [ "$1" = "--version" ] && [ -n "$KILN_STANDIN_VERSION" ] && [ -z "$KILN_STANDIN_VERSION_WAIT$KILN_STANDIN_VERSION_FAILS" ]; then
  printf '%s\\n' "$KILN_STANDIN_VERSION"
  exit 0
fi
` : "";
    writeFileSync(path, `#!/bin/sh\n${version}exec "${process.execPath}" "${target}" "$@"\n`);
    chmodSync(path, 0o755);
    return path;
  };
  return { claude: install("claude", "claude-stand-in.mjs"), gh: install("gh", "gh-stand-in.mjs") };
}

/**
 * A bare repository that Git reaches as `git@github.com:<owner>/<name>.git`, so the start
 * checks see origin on GitHub while every fetch and push stays on this machine: the sandbox's
 * GIT_SSH_COMMAND runs the requested `git-upload-pack` or `git-receive-pack` against
 * `<sandbox>/github/<owner>/<name>.git` instead of connecting anywhere. Returns the URL.
 */
export function createGithubOrigin(sandbox: Sandbox, owner: string, name: string): { url: string; bare: string } {
  const github = join(sandbox.root, "github");
  const bare = join(github, owner, `${name}.git`);
  mkdirSync(join(github, owner), { recursive: true });
  git(sandbox, sandbox.root, "init", "-q", "--bare", "-b", "develop", bare);
  const script = join(sandbox.root, "ssh-stand-in.sh");
  // git runs it as `<script> [options] git@github.com "git-upload-pack 'owner/name.git'"`.
  writeFileSync(script, `#!/bin/sh\nfor last; do :; done\ncd '${github.replace(/\\/g, "/")}' && eval "git \${last#git-}"\n`);
  chmodSync(script, 0o755);
  sandbox.env.GIT_SSH_COMMAND = `sh '${script.replace(/\\/g, "/")}'`;
  return { url: `git@github.com:${owner}/${name}.git`, bare };
}

/**
 * Installs `kiln` as a command in a folder, running the built `dist/cli.js` with this Node, so a
 * stand-in session can run `kiln add-repository` as a real one does. Returns its path.
 */
export function installKiln(directory: string): string {
  mkdirSync(directory, { recursive: true });
  const cli = fileURLToPath(new URL("../../dist/cli.js", import.meta.url));
  if (process.platform === "win32") {
    const path = join(directory, "kiln.cmd");
    writeFileSync(path, `@"${process.execPath}" "${cli}" %*\r\n`);
    return path;
  }
  const path = join(directory, "kiln");
  writeFileSync(path, `#!/bin/sh\nexec "${process.execPath}" "${cli}" "$@"\n`);
  chmodSync(path, 0o755);
  return path;
}
