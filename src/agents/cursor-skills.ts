// Cursor loads local skills from its native roots and the Claude, Codex and agents
// compatibility roots. Links to the same installation identify one source.
import { existsSync, readdirSync, realpathSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { basename, join } from "node:path";

export function cursorSkills(workspaces: readonly string[], env: NodeJS.ProcessEnv): Map<string, Set<string>> {
  const skills = new Map<string, Set<string>>();
  const visited = new Set<string>();
  function scan(directory: string) {
    const path = realpathSync(directory);
    if (visited.has(path)) return;
    visited.add(path);
    const file = join(directory, "SKILL.md");
    if (existsSync(file)) {
      const name = basename(directory);
      const paths = skills.get(name) ?? new Set<string>();
      paths.add(realpathSync(file));
      skills.set(name, paths);
      return;
    }
    for (const child of readdirSync(directory, { withFileTypes: true })) {
      const next = join(directory, child.name);
      if (child.isDirectory() || (child.isSymbolicLink() && existsSync(next) && statSync(next).isDirectory())) scan(next);
    }
  }
  for (const root of [...workspaces, env.HOME ?? homedir()]) {
    for (const provider of [".agents", ".cursor", ".claude", ".codex"]) {
      const directory = join(root, provider, "skills");
      if (existsSync(directory)) scan(directory);
    }
  }
  return skills;
}
