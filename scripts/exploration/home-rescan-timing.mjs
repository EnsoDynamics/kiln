#!/usr/bin/env node
// Question (Kiln Home Find Your Work, design refinement Q5): how long does the home's per-repository
// rescan take on a real repository, so the Ctrl+C fresh read's bound (3 seconds in the technical
// design, §Ctrl+C) can be judged against it, including when that read waits behind a scan already
// running?
//
// Read-only: runs `scanForHome` (the scan `rescanOne` runs) and `probeRun` against the real state root
// and repository. It writes nothing: composeHomeList, the only list step that edits the set-aside
// file, is not called, and the commit-read cache lives in this process's memory.
//
// Usage: node scripts/exploration/home-rescan-timing.mjs <built dist folder> <repository main checkout> [warm runs]
//   node scripts/exploration/home-rescan-timing.mjs ../kiln-build/dist ../kiln 8

import { execFileSync } from "node:child_process";
import { realpathSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { performance } from "node:perf_hooks";
import { pathToFileURL } from "node:url";

const [dist, repoArg, runsArg] = process.argv.slice(2);
if (!dist || !repoArg) { console.error("Usage: home-rescan-timing.mjs <dist> <repository> [warm runs]"); process.exit(2); }
const load = (file) => import(pathToFileURL(join(resolve(dist), file)).href);
const { scanForHome } = await load("home/home.js");
const { enumerateWork } = await load("control/private-state.js");
const { probeRun } = await load("control/client.js");

const path = realpathSync(resolve(repoArg));
const repository = { name: basename(path), path };
const env = process.env;
const git = "git";
const warmRuns = Number(runsArg ?? 6);

const worktrees = execFileSync(git, ["-C", path, "worktree", "list", "--porcelain"], { encoding: "utf8" }).match(/^worktree /gm)?.length ?? 0;
const ms = (start) => Math.round(performance.now() - start);
const stats = (values) => { const sorted = [...values].sort((a, b) => a - b); return { min: sorted[0], median: sorted[Math.floor(sorted.length / 2)], max: sorted.at(-1) }; };

async function scan() {
  const start = performance.now();
  const result = await scanForHome(repository, env, git, { evidence: "defer" });
  return { took: ms(start), result };
}

const cold = await scan();
console.log(`repository ${path}: ${worktrees} worktrees, ${cold.result.items.length} lines, ${cold.result.checks.length} deferred checks`);
console.log(`cold scan (empty commit-read cache): ${cold.took} ms`);

const warm = [];
for (let i = 0; i < warmRuns; i++) warm.push((await scan()).took);
console.log(`warm scans x${warmRuns}: ${JSON.stringify(stats(warm))} ms`);

// The scan while its deferred history reads run two at a time, as during the home's start-up.
const checks = [...(await scan()).result.checks];
let checking = 0;
const runChecks = () => new Promise(done => {
  const next = () => {
    if (!checks.length && !checking) return done();
    while (checking < 2 && checks.length) { checking++; checks.shift()().catch(() => undefined).finally(() => { checking--; next(); }); }
  };
  next();
});
const checkStart = performance.now();
const [, during] = await Promise.all([runChecks(), scan()]);
console.log(`scan beside its deferred checks: ${during.took} ms (checks took ${ms(checkStart)} ms)`);

// Each recorded run of this repository, probed as a scan probes it (2-second deadline).
{
  const own = enumerateWork(env).work.filter(work => resolve(work.record.repository.mainCheckoutPath) === path);
  for (const work of own) {
    const start = performance.now();
    const probe = await probeRun(work);
    if (probe.state !== "not_running") console.log(`probe ${basename(work.directory)}: ${probe.state} in ${ms(start)} ms`);
  }
  console.log(`${own.length} recorded runs probed`);
}

// A branch tip that moved (a run's commit, a fetch): the commit reads keyed by that tip miss the cache. Needs a build whose
// requirements/commit-reads.js ends with `export const __cache = cache;` (added by hand to a throwaway build, never to src).
const { __cache } = await load("requirements/commit-reads.js");
if (__cache) {
  const tips = execFileSync(git, ["-C", path, "worktree", "list", "--porcelain"], { encoding: "utf8" }).match(/^HEAD .+$/gm).map(line => line.slice(5));
  const shared = execFileSync(git, ["-C", path, "rev-parse", "develop", "origin/develop"], { encoding: "utf8" }).trim().split("\n");
  for (const tip of [...new Set([...tips, ...shared])]) {
    let dropped = 0;
    for (const key of [...__cache.keys()]) if (key.includes(tip)) { __cache.delete(key); dropped++; }
    const after = await scan();
    console.log(`tip ${tip.slice(0, 8)} moved (${dropped} cached reads dropped): scan ${after.took} ms`);
  }
}

const median = stats(warm).median;
console.log(`a read joining the scan queued behind a running one: up to ~${2 * median} ms (two warm scans)`);
