// The commands Kiln gives a person to run in a terminal of their own (Kiln v1 AC-STOP-05; Kiln
// Follow Your Run UI AC-STOP-02, technical design "Terminal Commands"). Each is one line that
// starts by changing to the work's folder, shown under `~/` and quoted only where the shell needs it.

import { cursorModelArguments } from "../session/cursor-admission.js";
import type { AgentId, SessionRecord } from "../state/records.js";
import { displayPath } from "./worktree-setup.js";

/**
 * The command that reopens a Claude Code conversation. On Windows, the PowerShell form.
 *
 *   resumeCommand("/home/me/acme shop", "7c1e9f2a")  // "cd ~/'acme shop' && claude --resume 7c1e9f2a"
 */
export function resumeCommand(worktreePath: string, sessionId: string, platform: NodeJS.Platform = process.platform): string {
  return claudeCommand(worktreePath, `--resume ${sessionId}`, platform);
}

/** `cd <folder> && claude`, with any arguments already quoted. */
export function claudeCommand(worktreePath: string, args?: string, platform: NodeJS.Platform = process.platform): string {
  return `${inFolder(worktreePath, platform)}claude${args === undefined ? "" : ` ${args}`}`;
}

/** Changing to a folder, as the start of a command: what follows runs only once that worked, except in PowerShell, whose older versions have no `&&`. */
function inFolder(folder: string, platform: NodeJS.Platform): string {
  return `cd ${folderArgument(folder, platform)}${platform === "win32" ? "; " : " && "}`;
}

/** A folder as an argument: under `~/` where the shell opens that, quoted only where it needs it. */
function folderArgument(folder: string, platform: NodeJS.Platform): string {
  if (platform === "win32") return shellArgument(folder, platform);
  const shown = displayPath(folder);
  return shown === "~" ? "~" : shown.startsWith("~/") ? `~/${shellArgument(shown.slice(2), platform)}` : shellArgument(shown, platform);
}

function shellArgument(value: string, platform: NodeJS.Platform): string {
  // PowerShell takes a curly single quotation mark for a straight one.
  if (platform === "win32") return `'${value.replace(/['\u2018-\u201B]/g, "$&$&")}'`;
  return /^[A-Za-z0-9_@%+=:,./-]+$/.test(value) ? value : `'${value.replaceAll("'", "'\\''")}'`;
}

/** The Cursor CLI on the session's saved model, resuming its conversation when it has one, or opening on a prompt. */
export function cursorCommand(folder: string, model: string, session?: SessionRecord, prompt?: string): string {
  const args = ["agent", ...cursorModelArguments(model), ...(session?.cursor?.chatId ? ["--resume", session.cursor.chatId] : []), ...(prompt === undefined ? [] : [prompt])];
  return inFolder(folder, "darwin") + args.map(arg => shellArgument(arg, "darwin")).join(" ");
}

export function codexCommand(folder: string, args: string[] = [], platform: NodeJS.Platform = process.platform, codexHome?: string): string {
  const home = codexHome ? platform === "win32" ? `$env:CODEX_HOME=${shellArgument(codexHome, platform)}; ` : `CODEX_HOME=${shellArgument(codexHome, platform)} ` : "";
  return `${inFolder(folder, platform)}${home}codex${args.length ? ` ${args.map(arg => shellArgument(arg, platform)).join(" ")}` : ""}`;
}

export function codexResumeCommand(folder: string, session: SessionRecord, platform: NodeJS.Platform = process.platform): string {
  if (!session.conversation?.threadId) throw new Error("Codex conversation identity is missing.");
  return codexCommand(folder, ["resume", session.conversation.threadId, "--model", session.model, ...(session.effort ? ["-c", `model_reasoning_effort=${JSON.stringify(session.effort)}`] : [])], platform, session.conversation.codexHome);
}

/** `agy`, with any arguments: a fresh Antigravity CLI session in a terminal. */
export function antigravityCommand(folder: string, args: string[] = [], platform: NodeJS.Platform = process.platform): string {
  return `${inFolder(folder, platform)}agy${args.length ? ` ${args.map(arg => shellArgument(arg, platform)).join(" ")}` : ""}`;
}

/** The arguments that reopen a session's Antigravity CLI conversation on its model: the base model with its effort, as `agy models` lists it. */
export function antigravityResumeArguments(session: SessionRecord): string[] {
  if (!session.antigravity?.conversationId) throw new Error("Antigravity CLI conversation identity is missing.");
  return ["--conversation", session.antigravity.conversationId, "--model", session.effort ? `${session.antigravity.base}-${session.effort}` : session.antigravity.base];
}

/**
 * The command that reopens an Antigravity CLI conversation (Kiln Antigravity CLI, "Take over and hand back").
 *
 *   antigravityResumeCommand("/work/acme-shop", session)  // "cd /work/acme-shop && agy --conversation 5f0c… --model gemini-4-neon-high"
 */
export function antigravityResumeCommand(folder: string, session: SessionRecord, platform: NodeJS.Platform = process.platform): string {
  return antigravityCommand(folder, antigravityResumeArguments(session), platform);
}

/** The command that reopens a saved conversation in the agent it ran on. */
export function reopenCommand(folder: string, session: SessionRecord): string {
  return session.cursor ? cursorCommand(folder, session.cursor.launchSpec, session)
    : session.agentId === "codex" ? codexResumeCommand(folder, session)
    : session.agentId === "antigravity" ? antigravityResumeCommand(folder, session)
    : resumeCommand(folder, session.sessionId);
}

/**
 * The command that starts a new session, on an opening prompt when one is given. Cursor CLI's names
 * its model; the other agents open on the person's own.
 *
 *   newSessionCommand("codex", "/work/acme-shop", "", "Phase 3 stopped. Read /state/phase-3.md first and follow it.")
 *   // "cd /work/acme-shop && codex 'Phase 3 stopped. Read /state/phase-3.md first and follow it.'"
 */
export function newSessionCommand(agentId: AgentId, folder: string, model: string, prompt?: string, platform: NodeJS.Platform = process.platform): string {
  switch (agentId) {
    case "cursor": return cursorCommand(folder, model, undefined, prompt);
    case "codex": return codexCommand(folder, prompt === undefined ? [] : [prompt], platform);
    case "antigravity": return antigravityCommand(folder, prompt === undefined ? [] : ["-i", prompt], platform);
    case "claude_code": return claudeCommand(folder, prompt === undefined ? undefined : shellArgument(prompt, platform), platform);
  }
}

const SIGN_IN: Record<AgentId, string> = { claude_code: "claude auth login", codex: "codex login", cursor: "agent login", antigravity: "agy login" };
/** The command that signs in to an agent's account, or to another one of it. */
export const signInCommand = (agentId: AgentId): string => SIGN_IN[agentId];

/**
 * The command that clones a repository into a folder Kiln finds it in (Kiln Start the Build
 * Repositories AC-HOLD-03): one line in every shell.
 *
 *   cloneCommand("git@github.com:acme/loyalty-api.git", "/home/me/acme shop/loyalty-api")
 *   // "git clone git@github.com:acme/loyalty-api.git ~/'acme shop/loyalty-api'"
 */
export function cloneCommand(address: string, folder: string, platform: NodeJS.Platform = process.platform): string {
  return `git clone ${shellArgument(address, platform)} ${folderArgument(folder, platform)}`;
}

/**
 * The command that clears a checkout's worktrees whose folders are gone.
 *
 *   pruneWorktreesCommand("/home/me/acme shop/loyalty-api")  // "git -C ~/'acme shop/loyalty-api' worktree prune"
 */
export const pruneWorktreesCommand = (checkout: string, platform: NodeJS.Platform = process.platform): string => `git -C ${folderArgument(checkout, platform)} worktree prune`;

/** The command that lets git clear a worktree the person had it lock. */
export const unlockWorktreeCommand = (checkout: string, worktree: string, platform: NodeJS.Platform = process.platform): string => `git -C ${folderArgument(checkout, platform)} worktree unlock ${folderArgument(worktree, platform)}`;

/** The command that removes a worktree and keeps its branch. Git refuses while it holds files that aren't committed. */
export const removeWorktreeCommand = (checkout: string, worktree: string, platform: NodeJS.Platform = process.platform): string => `git -C ${folderArgument(checkout, platform)} worktree remove ${folderArgument(worktree, platform)}`;

/** A branch to rename out of the way of the one a build makes. */
export interface BranchRename {
  /** The checkout the command runs in. */
  folder: string;
  name: string;
  /** The free name it takes. */
  free: string;
  /** The checkout has a branch of that name. */
  local: boolean;
  /** Where origin's branch of that name is, when it has one. */
  originCommit?: string;
  /** The checkout's branch follows origin's of that name, whether or not origin still has it. */
  follows: boolean;
}

/**
 * The command that renames a branch, each step only once the one before it worked (Kiln Start the
 * Build Repositories AC-TAKEN-02). Origin goes first, in one push that git refuses whole when the
 * branch has moved since `originCommit`, so a refused push leaves both names as they were. Nor is
 * anything renamed when someone has taken `free` since the check.
 *
 *   renameBranchCommand({ folder: "/home/me/acme/notifications", name: "prd/returns", free: "prd/returns-old", local: true, follows: false })
 *   // "cd ~/acme/notifications && git ls-remote origin HEAD && ! git ls-remote --exit-code origin refs/heads/prd/returns-old && git branch -m prd/returns prd/returns-old"
 */
export function renameBranchCommand(rename: BranchRename, platform: NodeJS.Platform = process.platform): string {
  const { name, free, originCommit } = rename;
  const taken = `refs/heads/${free}`;
  // A step that looks for the free name, and lets the next one run only when nothing has it.
  const steps: { args: string[]; findsNone?: true }[] = [
    ...(originCommit === undefined ? [] : [
      { args: ["fetch", "origin", name] },
      // In the checkout, git refuses the name also while another branch's goes on from it.
      { args: ["ls-remote", "--exit-code", ".", taken, `${taken}/*`], findsNone: true as const },
    ]),
    // Without the fetch above, this is what stops the command while origin can't be reached: the look for the free name would take that for none.
    ...(originCommit === undefined ? [{ args: ["ls-remote", "origin", "HEAD"] }] : []),
    // The push's lease isn't enough: git passes over it when the free name is already at the same commit.
    { args: ["ls-remote", "--exit-code", "origin", taken], findsNone: true },
    ...(originCommit === undefined ? [] : [{ args: ["push", "--atomic", `--force-with-lease=${name}:${originCommit}`, `--force-with-lease=${free}:`, "origin", `${originCommit}:${taken}`, `:refs/heads/${name}`] }]),
    ...(rename.local ? [{ args: ["branch", "-m", name, free] }] : []),
    // Left as it was, it would follow the branch Kiln pushes under the old name.
    ...(rename.local && rename.follows ? [{ args: originCommit === undefined ? ["branch", "--unset-upstream", free] : ["branch", "-u", `origin/${free}`, free] }] : []),
  ];
  // On Windows each argument that holds a branch name is quoted.
  const commands = steps.map(({ args, findsNone }) => ({ findsNone, command: `git ${args.map(arg => platform === "win32" && !arg.includes(name) ? arg : shellArgument(arg, platform)).join(" ")}` }));
  if (platform !== "win32") return inFolder(rename.folder, platform) + commands.map(({ command, findsNone }) => findsNone ? `! ${command}` : command).join(" && ");
  // Windows PowerShell has no `&&`, and can count a git command that writes its progress as failed, so each git step is judged by its exit code; 2 is `ls-remote` finding none.
  const nested = commands.reduceRight((after, { command, findsNone }) => after === "" ? command : `${command}; if ($LASTEXITCODE -eq ${findsNone ? 2 : 0}) { ${after} }`, "");
  return `cd ${folderArgument(rename.folder, platform)}; if ($?) { ${nested} }`;
}
