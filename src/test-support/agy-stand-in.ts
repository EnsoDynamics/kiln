// The stand-in `agy` (test/stand-ins/agy-stand-in.mjs) installed for a test: what its readings
// answer, the sessions its `acp` runs play, and what it logged.

import { chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { METHOD_ENTRY_SKILL, METHOD_SKILLS } from "../agents/codex-metadata.js";

export interface AgyFacts {
  version?: string; models?: string; signedOut?: boolean;
  config?: Record<string, unknown>;
  /** `agy usage --json`'s groups, or the whole reply as text. */
  usage?: { groups: unknown[] } | string;
  skills?: { name: string; path: string }[];
  signIn?: { email: string; authMethod: string } | null;
  tier?: { name: string; id: string } | null;
  acpNotSignedIn?: boolean;
  /** Why the terminal sandbox can't run, as `agy` logs it: `auto` mode is then refused. */
  noSandbox?: string;
  refuseConfig?: string;
  readsBack?: Record<string, string>;
  resumeError?: { code: number; message: string };
}
/** One conversation's turns, each a list of the stand-in's actions. */
export interface AgySession { turns: Record<string, unknown>[][] }
export interface AgyPrompt { conversation: string; resumed: boolean; model: string; thought_level: string; mode: string; cwd: string; args: string[]; text: string }

export interface AgyStandIn {
  executable: string;
  /** What a process running it needs: where its state is, and a home for its saved conversations. */
  env: { KILN_AGY_STANDIN: string; HOME: string };
  folder: string;
  setFacts(facts: AgyFacts): void;
  setSessions(sessions: AgySession[]): void;
  runs(): { args: string[]; cwd: string; hooks?: string; owner?: string; env: Record<string, string> }[];
  prompts(): AgyPrompt[];
  /** Every setting Kiln asked a conversation for, in order. */
  configs(): { conversation: string; resumed: boolean; configId: string; value: string }[];
  permissions(): { toolCall: { name: string }; reply: { result?: { outcome?: { outcome?: string; optionId?: string } } } }[];
  requests(): { method: string; reply: { error?: { code: number } } }[];
  daemons(): number[];
  /** Where the stand-in saves a conversation, as `agy` does under the person's home. */
  conversationPath(id: string): string;
}

/** The usage report with one limit's remaining fraction changed, such as `usageWith({ "gemini-5h": 0 })`. */
export function usageWith(remaining: Partial<Record<"gemini-5h" | "gemini-weekly" | "3p-5h" | "3p-weekly", number>>, models = { gemini: "Gemini 4 Neon, Gemini 4 Hydrogen", other: "Claude Opus 5.5" }): { groups: unknown[] } {
  return { groups: [
    { name: "Gemini Models", description: `Models within this group: ${models.gemini}`, buckets: [
      { id: "gemini-weekly", window: "weekly", remaining_fraction: remaining["gemini-weekly"] ?? 0.9, reset_time: "2099-01-07T00:00:00Z" }, { id: "gemini-5h", window: "5h", remaining_fraction: remaining["gemini-5h"] ?? 0.8, reset_time: "2099-01-01T05:00:00Z" }] },
    { name: "Claude and GPT models", description: `Models within this group: ${models.other}`, buckets: [
      { id: "3p-weekly", window: "weekly", remaining_fraction: remaining["3p-weekly"] ?? 1 }, { id: "3p-5h", window: "5h", remaining_fraction: remaining["3p-5h"] ?? 1 }] },
  ] };
}

/**
 * The method's skills as files under `root`, as `agy -p /skills` lists them: every skill a run
 * needs, plus the optional ones a test names.
 *
 *   methodSkillFiles(sandbox.root)  // [{ name: "implement-from-requirements", path: "<root>/agy-skills/implement-from-requirements/SKILL.md" }, …]
 */
export function methodSkillFiles(root: string, names: readonly string[] = [...METHOD_SKILLS, METHOD_ENTRY_SKILL, "delivery-audit", "test-audit"]): { name: string; path: string }[] {
  return names.map(name => {
    const path = join(root, "agy-skills", name, "SKILL.md");
    mkdirSync(join(root, "agy-skills", name), { recursive: true });
    writeFileSync(path, `---\nname: ${name}\n---\n\n# ${name}\n`);
    return { name, path };
  });
}

/**
 *   const agy = installAgy(sandbox.root, { sessions: [{ turns: [[{ text: "Done." }]] }] });
 *   spawn(agy.executable, ["acp"], { env: { ...env, ...agy.env } });
 */
export function installAgy(root: string, options: { facts?: AgyFacts; sessions?: AgySession[] } = {}): AgyStandIn {
  const folder = join(root, "agy-stand-in");
  const home = join(root, "agy-home");
  mkdirSync(folder, { recursive: true }); mkdirSync(home, { recursive: true });
  const script = fileURLToPath(new URL("../../test/stand-ins/agy-stand-in.mjs", import.meta.url));
  const executable = join(folder, process.platform === "win32" ? "agy.cmd" : "agy");
  if (process.platform === "win32") writeFileSync(executable, `@"${process.execPath}" "${script}" %*\r\n`);
  else { writeFileSync(executable, `#!/bin/sh\nexec "${process.execPath}" "${script}" "$@"\n`); chmodSync(executable, 0o755); }
  const lines = <T>(name: string): T[] => existsSync(join(folder, name)) ? readFileSync(join(folder, name), "utf8").trim().split("\n").filter(Boolean).map(line => JSON.parse(line) as T) : [];
  const standIn: AgyStandIn = {
    executable, folder, env: { KILN_AGY_STANDIN: folder, HOME: home },
    setFacts: facts => writeFileSync(join(folder, "facts.json"), JSON.stringify(facts)),
    setSessions: sessions => writeFileSync(join(folder, "scenario.json"), JSON.stringify({ sessions })),
    runs: () => lines("runs.jsonl"), prompts: () => lines("prompts.jsonl"), configs: () => lines("configs.jsonl"), permissions: () => lines("permissions.jsonl"), requests: () => lines("requests.jsonl"),
    daemons: () => lines<{ pid: number }>("daemons.jsonl").map(one => one.pid),
    conversationPath: id => join(home, ".gemini", "antigravity-cli", "conversations", `${id}.db`),
  };
  standIn.setFacts(options.facts ?? {});
  standIn.setSessions(options.sessions ?? []);
  return standIn;
}

/** A refresh token planted in the person's own Antigravity sign-in file, to show Kiln never reads, keeps or passes it on. */
export const SIGN_IN_TOKEN = "1//sign-in-refresh-canary";

/**
 * The person's own Antigravity setup under `home`, as `agy` keeps it: its sign-in, its settings and
 * skills in both folders Antigravity reads. Returns the files written, by path under `home`.
 */
export function plantOwnSetup(home: string): string[] {
  const own: Record<string, string> = {
    [join(".gemini", "antigravity-cli", "oauth_creds.json")]: JSON.stringify({ refresh_token: SIGN_IN_TOKEN, token_type: "Bearer" }),
    [join(".gemini", "antigravity-cli", "settings.json")]: JSON.stringify({ toolPermission: "request-review", useG1Credits: false, model: "gemini-4-hydrogen" }),
    [join(".gemini", "config", "skills", "own-notes", "SKILL.md")]: "---\nname: own-notes\n---\n",
    [join(".agents", "skills", "own-review", "SKILL.md")]: "---\nname: own-review\n---\n",
  };
  for (const [path, text] of Object.entries(own)) { mkdirSync(dirname(join(home, path)), { recursive: true }); writeFileSync(join(home, path), text); }
  return Object.keys(own);
}

/**
 * Every file under the person's own Antigravity folders (`.gemini`, `.agents`), by path under
 * `home`, with its text. The conversations `agy` saves are its own and left out, as is any path in `except`.
 */
export function ownSetup(home: string, except: string[] = []): Record<string, string> {
  const files = (folder: string): string[] => readdirSync(folder, { withFileTypes: true, recursive: true }).filter(one => one.isFile()).map(one => join(one.parentPath, one.name));
  return Object.fromEntries([".gemini", ".agents"].flatMap(folder => existsSync(join(home, folder)) ? files(join(home, folder)) : [])
    .filter(file => !relative(home, file).startsWith(join(".gemini", "antigravity-cli", "conversations")) && !except.includes(file))
    .map(file => [relative(home, file), readFileSync(file, "utf8")]));
}
