// What GitHub says of a pull request beside its state (Kiln Follow Your Run UI AC-MERGE-03; technical
// design, "What GitHub Says"): how its last push's checks stand, how far it is behind its base branch
// and whether it conflicts with it. Pure: `delivery-reading.ts` makes the calls.

/** One check on a pull request's head commit: the newest run of its workflow and name. */
export interface GithubCheck {
  name: string;
  /** The workflow it belongs to; a commit status has none. */
  workflow?: string;
  state: "passed" | "failed" | "running";
  url?: string;
}

/** The facts a pull request's reading holds, with when each was read. */
export interface GithubFacts {
  openedAt?: string;
  /** Whether it conflicts with its base branch, by GitHub's last definite answer for its head commit. */
  conflicts?: boolean;
  /** How many commits of the base branch it lacks. */
  behind?: { commits: number; readAt: string };
  /** The checks on its head commit. No rows when it has none. */
  checks?: { rows: GithubCheck[]; readAt: string };
  /** What the latest reading couldn't read; what it read before stays. */
  failure?: { at: string; problem: string; of: ("state" | "behind" | "checks")[] };
}

/** Neutral and skipped count as passed; every other conclusion that isn't a success is a failure. */
const PASSED = new Set(["SUCCESS", "NEUTRAL", "SKIPPED"]);
const text = (value: unknown): string => typeof value === "string" ? value : "";

/**
 * The checks on a head commit from `gh pr view --json statusCheckRollup`, where a check run and a
 * commit status come in two shapes: one row for each workflow and name, the newest run of each, in
 * the order GitHub lists them.
 *
 *   githubChecks([{ __typename: "CheckRun", workflowName: "CI", name: "Tests", status: "IN_PROGRESS", … }])
 *   // [{ workflow: "CI", name: "Tests", state: "running", url: "https://github.com/…" }]
 */
export function githubChecks(rollup: unknown): GithubCheck[] {
  if (!Array.isArray(rollup)) throw new Error("GitHub gave no list of checks.");
  const newest = new Map<string, { check: GithubCheck; at: number }>();
  for (const row of rollup as Record<string, unknown>[]) {
    const status = row.__typename === "StatusContext";
    const name = text(status ? row.context : row.name);
    if (!name) throw new Error("GitHub gave a check with no name.");
    const workflow = status ? "" : text(row.workflowName);
    const outcome = text(status ? row.state : row.conclusion);
    const running = status ? outcome === "PENDING" || outcome === "EXPECTED" : row.status !== "COMPLETED";
    const url = text(status ? row.targetUrl : row.detailsUrl);
    const started = Date.parse(text(row.startedAt));
    // GitHub gives a run that hasn't started no time, or the year 1: it was asked for after every run that has.
    const at = Number.isFinite(started) && started > 0 ? started : running ? Number.POSITIVE_INFINITY : 0;
    const key = JSON.stringify([workflow, name]);
    const held = newest.get(key);
    if (held && held.at > at) continue;
    const check: GithubCheck = { name, ...(workflow ? { workflow } : {}), state: running ? "running" : PASSED.has(outcome) ? "passed" : "failed", ...(url.startsWith("https://") ? { url } : {}) };
    // Set in place, so a check keeps where GitHub first listed it.
    newest.set(key, { check, at });
  }
  return [...newest.values()].map(one => one.check);
}

/** How many of a list of checks passed, failed and still run: "All 6 passed", "4 passed, 2 failed". */
export function checksWords(rows: readonly GithubCheck[]): string {
  const count = (state: GithubCheck["state"]) => rows.filter(row => row.state === state).length;
  if (count("passed") === rows.length) return rows.length === 1 ? "It passed" : `All ${rows.length} passed`;
  return (["passed", "failed", "running"] as const).filter(count).map(state => `${count(state)} ${state}`).join(", ");
}
