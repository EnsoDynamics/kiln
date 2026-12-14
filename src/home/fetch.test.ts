// What the home's fetch asks Git for (Kiln Home Status and Navigation AC-FETCH-03; technical design
// "Fetching Origin"). What it does to real repositories is proved in src/home/home-fetch.integration.test.ts.

import { expect, it } from "vitest";
import { fetchArguments, negativeRefspecs } from "./fetch.js";

it("excludes only refs the person's configuration writes into origin/ from something other than the same-named branch", () => {
  expect(negativeRefspecs(["+refs/heads/*:refs/remotes/origin/*"])).toEqual([]);
  expect(negativeRefspecs(["+refs/heads/*:refs/remotes/origin/*", "+refs/pull/*/head:refs/remotes/origin/pr/*"])).toEqual(["^refs/heads/pr/*"]);
  // A narrowed clone's same-name mapping excludes nothing; a mapping elsewhere is outside origin/.
  expect(negativeRefspecs(["+refs/heads/develop:refs/remotes/origin/develop", "+refs/heads/*:refs/remotes/upstream/*"])).toEqual([]);
  expect(negativeRefspecs(["refs/tags/v1:refs/remotes/origin/release", "^refs/heads/skip", "", "refs/heads/x"])).toEqual(["^refs/heads/release"]);
});

it("fetches every branch into origin/ with no refmap, tags, submodules, FETCH_HEAD or origin/HEAD, and prunes", () => {
  const args = fetchArguments(["+refs/pull/*/head:refs/remotes/origin/pr/*"]);
  expect(args.slice(0, 2)).toEqual(["-c", "remote.origin.followRemoteHEAD=never"]);
  expect(args).toEqual(expect.arrayContaining(["fetch", "--no-tags", "--prune", "--no-recurse-submodules", "--no-write-fetch-head", "--refmap="]));
  expect(args.slice(-3)).toEqual(["origin", "+refs/heads/*:refs/remotes/origin/*", "^refs/heads/pr/*"]);
});
