// The checks on a pull request, from what GitHub answers (Kiln Follow Your Run UI AC-MERGE-03).
import { describe, expect, it } from "vitest";
import { checksWords, githubChecks } from "./github-facts.js";

const run = (name: string, values: Record<string, unknown> = {}) => ({ __typename: "CheckRun", workflowName: "CI", name, status: "COMPLETED", conclusion: "SUCCESS", startedAt: "2026-12-16T00:50:00Z", completedAt: "2026-12-16T00:55:00Z", detailsUrl: `https://github.com/acme/acme-shop/actions/runs/1/job/${name}`, ...values });
const status = (context: string, state: string, values: Record<string, unknown> = {}) => ({ __typename: "StatusContext", context, state, startedAt: "2026-12-16T00:50:00Z", targetUrl: "https://ci.example.com/7", ...values });

describe("githubChecks", () => {
  it("reads both of GitHub's shapes into one list", () => {
    expect(githubChecks([run("Tests"), status("deploy/preview", "PENDING")])).toEqual([
      { name: "Tests", workflow: "CI", state: "passed", url: "https://github.com/acme/acme-shop/actions/runs/1/job/Tests" },
      { name: "deploy/preview", state: "running", url: "https://ci.example.com/7" },
    ]);
  });
  it.each([
    [run("x", { conclusion: "NEUTRAL" }), "passed"], [run("x", { conclusion: "SKIPPED" }), "passed"],
    [run("x", { conclusion: "FAILURE" }), "failed"], [run("x", { conclusion: "CANCELLED" }), "failed"], [run("x", { conclusion: "TIMED_OUT" }), "failed"], [run("x", { conclusion: "ACTION_REQUIRED" }), "failed"],
    [run("x", { status: "QUEUED", conclusion: "" }), "running"], [run("x", { status: "IN_PROGRESS", conclusion: "" }), "running"],
    [status("x", "SUCCESS"), "passed"], [status("x", "FAILURE"), "failed"], [status("x", "ERROR"), "failed"], [status("x", "EXPECTED"), "running"],
  ])("reads %o as %s", (row, state) => expect(githubChecks([row])[0]!.state).toBe(state));
  it("counts only the newest run of a check, and keeps the same name in two workflows apart", () => {
    const rows = githubChecks([
      run("Tests", { conclusion: "FAILURE" }), run("Tests", { workflowName: "Nightly", conclusion: "FAILURE" }),
      run("Tests", { startedAt: "2026-12-16T01:10:00Z" }),
    ]);
    expect(rows.map(row => [row.workflow, row.name, row.state])).toEqual([["CI", "Tests", "passed"], ["Nightly", "Tests", "failed"]]);
  });
  it("counts a run that hasn't started as the newest, whichever GitHub lists first", () => {
    const queued = run("Tests", { status: "QUEUED", conclusion: "", startedAt: "0001-01-01T00:00:00Z" });
    for (const rows of [[queued, run("Tests")], [run("Tests"), queued]]) expect(githubChecks(rows)).toMatchObject([{ state: "running" }]);
  });
  it("links only to an https address, and refuses an answer that is no list", () => {
    expect(githubChecks([status("x", "SUCCESS", { targetUrl: "javascript:alert(1)" })])[0]).toEqual({ name: "x", state: "passed" });
    expect(() => githubChecks(undefined)).toThrow("no list of checks");
  });
});

describe("checksWords", () => {
  const rows = (...states: ("passed" | "failed" | "running")[]) => states.map((state, index) => ({ name: `${index}`, state }));
  it.each([
    [rows("passed", "passed"), "All 2 passed"], [rows("passed"), "It passed"], [rows("passed", "failed", "failed"), "1 passed, 2 failed"],
    [rows("running", "passed", "failed"), "1 passed, 1 failed, 1 running"], [rows("failed"), "1 failed"],
  ])("counts %o as %s", (given, words) => expect(checksWords(given)).toBe(words));
});
