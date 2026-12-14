// Fetching origin for the home screen (Kiln Home Status and Navigation AC-FETCH-01 to 04,
// AC-BRANCH-01; technical design "Fetching Origin"). Every branch on origin is read into
// `refs/remotes/origin/*`, named explicitly with no refmap, so a clone narrowed to one branch is read
// in full and nothing the person's own fetch configuration maps elsewhere is written. Remote-tracking
// branches origin no longer has are pruned, except refs the person's configuration writes into
// `origin/*` from something other than the same-named branch, which negative refspecs exclude. No
// tags, no submodules, no FETCH_HEAD, never `origin/HEAD`, and no local branch, checkout or worktree
// changes. A request made while a fetch runs joins it.

import { runGit, type GitContext } from "../engine/git-reads.js";

/** The `fetch` block of the home list. */
export interface FetchState {
  state: "fetching" | "idle";
  /** When the last fetch of every repository finished. */
  lastFetchedAt?: string;
  /** The repositories whose origin couldn't be reached by the last fetch (AC-FETCH-04). */
  unreachable: string[];
}

/** Each repository's fetch runs under this limit. */
const FETCH_TIMEOUT_MS = 60_000;
/** Repositories fetched at once. */
const AT_ONCE = 4;
const EVERY_BRANCH = "+refs/heads/*:refs/remotes/origin/*";

/**
 * The negative refspecs that keep the fetch from writing or pruning refs the person's own fetch
 * configuration maps into `refs/remotes/origin/` from anything other than the branch of the same
 * name. An entry mapping into the whole of `refs/remotes/origin/*` adds none, so it can never
 * exclude every branch.
 *
 *   negativeRefspecs(["+refs/heads/*:refs/remotes/origin/*", "+refs/pull/*\/head:refs/remotes/origin/pr/*"])  // ["^refs/heads/pr/*"]
 */
export function negativeRefspecs(configured: string[]): string[] {
  const found = new Set<string>();
  for (const entry of configured) {
    const spec = entry.trim().replace(/^\+/, "");
    if (!spec || spec.startsWith("^")) continue;
    const at = spec.indexOf(":");
    if (at < 0) continue;
    const source = spec.slice(0, at);
    const destination = spec.slice(at + 1);
    if (!destination.startsWith("refs/remotes/origin/")) continue;
    const name = destination.slice("refs/remotes/origin/".length);
    if (!name || name === "*" || source === `refs/heads/${name}`) continue;
    found.add(`^refs/heads/${name}`);
  }
  return [...found];
}

/** The fetch's arguments for a repository whose `remote.origin.fetch` entries are `configured`. */
export function fetchArguments(configured: string[]): string[] {
  // `followRemoteHEAD=never` keeps a Git that follows origin's HEAD on fetch from creating or moving `origin/HEAD`.
  return ["-c", "remote.origin.followRemoteHEAD=never", "fetch", "--quiet", "--no-tags", "--prune", "--no-recurse-submodules", "--no-write-fetch-head", "--refmap=", "origin", EVERY_BRANCH, ...negativeRefspecs(configured)];
}

/**
 * Fetches one repository's origin. `no_origin` for a repository with none, which is not a failure.
 *
 *   await fetchOrigin(git, "/work/acme-shop")  // "fetched"
 */
export async function fetchOrigin(git: GitContext, cwd: string): Promise<"fetched" | "no_origin" | "unreachable"> {
  const url = await runGit(git, cwd, ["config", "--get", "remote.origin.url"]);
  if (url.exitCode !== 0 || !url.stdout.trim()) return "no_origin";
  const configured = await runGit(git, cwd, ["config", "--get-all", "remote.origin.fetch"]);
  const entries = configured.exitCode === 0 ? configured.stdout.split(/\r?\n/).filter(Boolean) : [];
  const fetched = await runGit(git, cwd, fetchArguments(entries), FETCH_TIMEOUT_MS);
  return fetched.exitCode === 0 ? "fetched" : "unreachable";
}

/**
 * The home's fetch of every repository it lists, four at a time. `fetch()` starts one, or joins the
 * one running, and resolves with the state once it has finished.
 *
 *   const fetcher = new OriginFetcher(git, repositories, () => publish());
 *   await fetcher.fetch()  // { state: "idle", lastFetchedAt: "2026-12-03T15:04:05.000Z", unreachable: [] }
 */
export class OriginFetcher {
  state: FetchState = { state: "idle", unreachable: [] };
  private running: Promise<FetchState> | undefined;

  constructor(private readonly git: GitContext, private readonly repositories: { name: string; path: string }[], private readonly changed: (state: FetchState) => void, private readonly now: () => Date = () => new Date()) {}

  fetch(): Promise<FetchState> {
    if (this.running) return this.running;
    this.state = { ...this.state, state: "fetching" };
    this.changed(this.state);
    this.running = this.fetchAll().then(unreachable => {
      this.state = { state: "idle", lastFetchedAt: this.now().toISOString(), unreachable };
      this.running = undefined;
      this.changed(this.state);
      return this.state;
    });
    return this.running;
  }

  private async fetchAll(): Promise<string[]> {
    const queue = [...this.repositories];
    const unreachable = new Set<string>();
    const worker = async () => {
      for (let next = queue.shift(); next; next = queue.shift()) {
        const outcome = await fetchOrigin(this.git, next.path).catch(() => "unreachable" as const);
        if (outcome === "unreachable") unreachable.add(next.name);
      }
    };
    await Promise.all(Array.from({ length: Math.min(AT_ONCE, queue.length) }, worker));
    return this.repositories.map(one => one.name).filter(name => unreachable.has(name));
  }
}
