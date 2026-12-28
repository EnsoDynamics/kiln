// How a repository that isn't on this computer is cloned (Kiln Start the Build Repositories
// AC-HOLD-03; technical design, "What the Person Can Change"): the address, in the form the PRD's
// repository's own `origin` has, and a new folder beside its checkout, where the search looks
// first. Kiln shows the command and never runs it.

import { lstatSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { parseGithubOrigin } from "../github-origin.js";
import { lastPart, wholePathForm } from "../plan/repository-names.js";
import type { GitContext } from "./git-reads.js";
import { repositoriesParent } from "./repositories.js";
import { homeFolder, passesOver, readOrigin } from "./repository-search.js";
import { cloneCommand } from "./terminal-commands.js";

/** The command that clones a repository, and the folder it makes. */
export interface CloneOffer {
  command: string;
  folder: string;
}

/**
 * The address to clone a repository from: another repository's `origin` with this one's path in
 * place of its own, so git connects the way that already works there. A user name or token in a
 * web address is left out.
 *
 *   cloneAddress("https://ada:t0ken@github.com/acme/shop.git", "acme/loyalty-api")  // "https://github.com/acme/loyalty-api.git"
 *   cloneAddress("git@github.com:acme/shop", "acme/loyalty-api")  // "git@github.com:acme/loyalty-api"
 */
export function cloneAddress(origin: string, addressPath: string): string | undefined {
  const form = /^(https?:\/\/)(?:[^@/]*@)?([^/]+\/)[^/]+\/[^/]+?(\.git)?\/?$/i.exec(origin.trim())
    ?? /^(ssh:\/\/)((?:[^@/]*@)?[^/]+\/)[^/]+\/[^/]+?(\.git)?\/?$/i.exec(origin.trim())
    ?? /^()((?:[^@/:]+@)?[^/:]+:)[^/]+\/[^/]+?(\.git)?\/?$/.exec(origin.trim());
  return form ? `${form[1]}${form[2]}${addressPath}${form[3] ?? ""}` : undefined;
}

/** The names in a folder, lower-cased; none in one this computer won't let Kiln list, where each name is looked for by itself. */
function namesIn(folder: string): string[] {
  try { return readdirSync(folder).map((name) => name.toLowerCase()); }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code === undefined) throw error;
    return [];
  }
}

/** Whether something is there; what can't be read counts as nothing, since git never clones over what is. */
function standsAt(path: string): boolean {
  try { return lstatSync(path, { throwIfNoEntry: false }) !== undefined; } catch { return false; }
}

/**
 * A clone offer for each address path, in order. Where the PRD's repository's `origin` can't be
 * read, or no longer leads to GitHub, the address is GitHub's own over https. A folder already
 * there, one an earlier offer makes, and a name the search passes over give way to the whole-path
 * form, then to that with `-2` and so on.
 *
 *   await cloneOffers(git, "/home/me/acme/shop", ["acme/loyalty-api"])
 *   // Map { "acme/loyalty-api" => { command: "git clone git@github.com:acme/loyalty-api.git ~/acme/loyalty-api", folder: "/home/me/acme/loyalty-api" } }
 */
export async function cloneOffers(git: GitContext, prdMainCheckoutPath: string, addressPaths: string[], platform?: NodeJS.Platform): Promise<Map<string, CloneOffer>> {
  const offers = new Map<string, CloneOffer>();
  if (!addressPaths.length) return offers;
  const origin = await readOrigin(git, prdMainCheckoutPath);
  const parent = repositoriesParent(prdMainCheckoutPath);
  const where = { home: homeFolder(git.env), ...(platform ? { platform } : {}) };
  const taken = new Set(namesIn(parent));
  for (const addressPath of addressPaths) {
    const address = (origin.kind === "url" && parseGithubOrigin(origin.url) ? cloneAddress(origin.url, addressPath) : undefined) ?? `https://github.com/${addressPath}.git`;
    const short = lastPart(addressPath);
    const free = (name: string) => !taken.has(name.toLowerCase()) && !standsAt(join(parent, name));
    let name = short;
    if (passesOver(parent, short, where) || !free(short)) {
      const whole = wholePathForm(addressPath);
      name = whole;
      for (let n = 2; !free(name); n++) name = `${whole}-${n}`;
    }
    taken.add(name.toLowerCase());
    const folder = join(parent, name);
    offers.set(addressPath, { command: cloneCommand(address, folder), folder });
  }
  return offers;
}
