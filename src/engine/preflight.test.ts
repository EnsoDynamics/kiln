// The build preflight's report line and saved state (build preflight "Reading the Result", "When the Preflight Is Due").
import { describe, expect, it } from "vitest";
import { assertPreflightState, preflightSettled, readPreflightReport, setPreflightDue, type PendingRepository } from "./preflight.js";
import { pendingRepositories, type NamedRepositoryRow, type PlanReach } from "./plan-repositories.js";
import { preflightSessionPrompt } from "../session/prompts.js";
import type { RepositoryEntry } from "../state/records.js";
import { activityKeyKind, isPreflightKey, preflightKey } from "../state/activity-keys.js";
import type { PrdRecord } from "../state/records.js";

describe("reading a preflight's report (AC-PREFLIGHT-02, AC-PREFLIGHT-03, AC-PREFLIGHT-06)", () => {
  it("reads the first non-blank line, trimmed, as ready", () => {
    expect(readPreflightReport("\n  Preflight: ready  \n\n5 phases. The build runs to the end without stopping.")).toEqual({ outcome: "ready" });
  });

  it("reads a Grok Build session's report from its heading line, after the closing narration Grok Build saves with it", () => {
    const final = "All five checks are done. Node 26.9.0 satisfies the requirement and I changed nothing.\n\nPreflight: ready\n\n2 phases. The build runs to the end without stopping.";
    expect(readPreflightReport(final, true)).toEqual({ outcome: "ready" });
    expect(readPreflightReport("Two checks failed.\n\nPreflight: 1 item needs you\n\n1. Run `gh auth login`.", true)).toEqual({ outcome: "items", headline: "Preflight: 1 item needs you", items: ["Run `gh auth login`."] });
    // Other agents keep the first-line rule, and a Cursor message with no heading still has no report.
    expect(readPreflightReport(final)).toEqual({ outcome: "no_report" });
    expect(readPreflightReport("I could not finish.", true)).toEqual({ outcome: "no_report" });
  });

  it("reads a ready report that lists stops as ready alone, carrying none of its stops (AC-PREFLIGHT-02)", () => {
    expect(readPreflightReport("Preflight: ready\n\n4 phases.\n\n**The build will stop** at phase 3, which needs you at the console.")).toEqual({ outcome: "ready" });
  });

  it("reads items with their headline verbatim, each item without its marker, continuation lines joined, inline markdown kept", () => {
    const report = [
      "Preflight: 2 items need you",
      "",
      "1. The cloud sign-in for the development account expires in 8 hours.",
      "   Run `aws sso login --profile app-dev-longlived`.",
      "2. The repository's instructions say to ask before spending past the limit, and phase 4 will pass it.",
      "Nothing in the requirements authorizes that.",
      "",
      "**The build will stop** at phase 1, which needs you at the vendor's console (marked Attended).",
    ].join("\n");
    expect(readPreflightReport(report)).toEqual({
      outcome: "items",
      headline: "Preflight: 2 items need you",
      items: [
        "The cloud sign-in for the development account expires in 8 hours. Run `aws sso login --profile app-dev-longlived`.",
        "The repository's instructions say to ask before spending past the limit, and phase 4 will pass it. Nothing in the requirements authorizes that.",
      ],
    });
  });

  it("reads the singular form, keeps the session's order and duplicates, and never extracts the stop lines", () => {
    expect(readPreflightReport("Preflight: 1 item needs you\n\n1. Run `gh auth login`.\n\nThe build will stop at phase 2.")).toEqual({ outcome: "items", headline: "Preflight: 1 item needs you", items: ["Run `gh auth login`."] });
    expect(readPreflightReport("Preflight: 3 items need you\n\n1. B\n2. A\n3. B")).toMatchObject({ items: ["B", "A", "B"] });
    // A real session wrote the count with the plural verb; the line still reads as items.
    expect(readPreflightReport("Preflight: 1 item need you\n\n1. Set `TOKEN`.")).toMatchObject({ outcome: "items", items: ["Set `TOKEN`."] });
  });

  it("keeps the opening line and one item saying the items are in the full report when no numbered item is found", () => {
    expect(readPreflightReport("Preflight: 2 items need you\n\nSee above.")).toEqual({ outcome: "items", headline: "Preflight: 2 items need you", items: ["The items are in the full report."] });
  });

  it("reads anything else, a zero count or no final message as no report", () => {
    for (const text of [undefined, "", "   \n", "I could not finish the preflight.", "Preflight: 0 items need you", "preflight: ready", "Here is the report:\nPreflight: ready"]) expect(readPreflightReport(text)).toEqual({ outcome: "no_report" });
  });
});

describe("the preflight's saved state (When the Preflight Is Due)", () => {
  const record = (preflight: PrdRecord["preflight"], phases: PrdRecord["phases"] = {}) => ({ preflight, phases }) as unknown as PrdRecord;
  const facts = (doneAt?: string) => ({ sessionIds: [], finishedByPerson: false, repositories: {}, ...(doneAt ? { doneAt } : {}) });
  const activity = (id: string, outcome?: "ready" | "items" | "no_report") => ({ activityId: id, sequence: 1, createdAt: "2026-11-15T10:00:00Z", trigger: "start" as const, ...(outcome ? { result: { outcome, at: "2026-11-15T10:05:00Z" } } : {}) });

  it("is settled by a finished preflight that reported ready or was marked complete, never by no report", () => {
    expect(preflightSettled(record(undefined))).toBe(false);
    expect(preflightSettled(record({ activities: [activity("a", "ready")] }, { [preflightKey("a")]: facts("2026-11-15T10:05:00Z") }))).toBe(true);
    expect(preflightSettled(record({ activities: [activity("a")] }, { [preflightKey("a")]: facts("2026-11-15T10:05:00Z") }))).toBe(true);
    expect(preflightSettled(record({ activities: [activity("a", "no_report")] }, { [preflightKey("a")]: facts("2026-11-15T10:05:00Z") }))).toBe(false);
    expect(preflightSettled(record({ activities: [activity("a", "items")] }, { [preflightKey("a")]: facts() }))).toBe(false);
    // Mark complete at an items stop finishes the activity with its items as they were: settled, so Resume runs none.
    expect(preflightSettled(record({ activities: [activity("a", "items")] }, { [preflightKey("a")]: facts("2026-11-15T10:06:00Z") }))).toBe(true);
    // One no-report activity beside a later one marked complete is still settled.
    expect(preflightSettled(record({ activities: [activity("a", "no_report"), activity("b", "items")] }, { [preflightKey("a")]: facts("2026-11-15T10:05:00Z"), [preflightKey("b")]: facts("2026-11-15T10:09:00Z") }))).toBe(true);
  });

  it("sets the due mark with its trigger", () => {
    const one = record(undefined);
    setPreflightDue(one, "unpause", "2026-11-15T10:00:00Z");
    expect(one.preflight).toEqual({ due: { trigger: "unpause", at: "2026-11-15T10:00:00Z" }, activities: [] });
  });
});

describe("the shared key classifier (build preflight \"Data Models\")", () => {
  it("never classifies a phase as a preflight or a preflight as a phase", () => {
    expect(activityKeyKind("preflight-0b1c")).toBe("preflight");
    expect(activityKeyKind("audit-0b1c")).toBe("audit");
    expect(activityKeyKind("pr")).toBe("final_delivery");
    for (const phase of ["1", "2a", "2a1", "10", "pre", "preflight"]) expect(activityKeyKind(phase)).toBe("phase");
    expect(isPreflightKey(preflightKey("x"))).toBe(true);
    expect(isPreflightKey(undefined)).toBe(false);
  });
});

describe("the repositories a preflight's prompt lists as not set up yet (build preflight \"The Preflight Session\")", () => {
  const found = (name: string, github: string): PlanReach => ({ kind: "repository", row: { written: [name], name, shortName: name, addressPath: github, found: { name, mainCheckoutPath: `/code/acme/${name}`, github, located: "beside" } } });
  const asked = (addressPath: string): PlanReach => ({ kind: "repository", row: { written: [addressPath], name: "billing", shortName: "billing", addressPath, question: { kind: "where", repository: addressPath, searchedFrom: "/code/acme", checkouts: [], found: 0 } } as NamedRepositoryRow });
  const entry = (name: string, setUp: boolean): RepositoryEntry => ({ name, kind: "added", mainCheckoutPath: `/code/acme/${name}`, github: `acme/${name}`, baseBranch: "develop", worktreePath: `/code/acme/.worktrees/returns/${name}`, ...(setUp ? { setupCompletedAt: "2026-12-20T10:00:00Z" } : {}) });
  const phases = [
    { id: "1", repositories: ["storefront"] },
    { id: "2", repositories: ["returns-api", "acme/returns-api"] },
    { id: "2a", repositories: ["storefront"] },
    { id: "2b", repositories: ["shop", "admin", "unfinished", "ghost", "acme/billing"] },
  ];
  const byName = new Map<string, PlanReach>([
    ["storefront", found("storefront", "acme/storefront")],
    // A folder name and an address path that reach one repository.
    ["returns-api", found("returns-api", "acme/returns-api")], ["acme/returns-api", found("returns-api", "acme/returns-api")],
    ["admin", { kind: "entry", name: "admin" }], ["unfinished", { kind: "entry", name: "unfinished" }],
    ["ghost", { kind: "problem", problem: "phase-2b-store-credit.md names ghost, which isn’t in /code/acme/." }],
    ["acme/billing", asked("acme/billing")],
  ]);
  const entries = [entry("admin", true), entry("unfinished", false)];

  it("gives each repository not set up once, with the first leaf still to build that names it, itself or through its split record", () => {
    // Phase 1 is closed, so storefront waits for 2a; the split record's returns-api is added before 2a, its first leaf.
    expect(pendingRepositories([{ id: "2a" }, { id: "2b" }], phases, "shop", entries, { byName, problems: [] })).toEqual([
      { name: "returns-api", phase: "2a", addressPath: "acme/returns-api", checkout: "/code/acme/returns-api" },
      { name: "storefront", phase: "2a", addressPath: "acme/storefront", checkout: "/code/acme/storefront" },
      // The PRD's repository and a set-up entry are left out; an entry whose setup never finished is still to set up.
      { name: "unfinished", phase: "2b", addressPath: "acme/unfinished", checkout: "/code/acme/unfinished" },
      { name: "ghost", phase: "2b", problem: "phase-2b-store-credit.md names ghost, which isn’t in /code/acme/." },
      { name: "acme/billing", phase: "2b", problem: "Kiln couldn’t find a checkout of acme/billing." },
    ]);
    expect(pendingRepositories([], phases, "shop", entries, { byName, problems: [] })).toEqual([]);
  });

  it("says why when the names couldn't be given at all", () => {
    expect(pendingRepositories([{ id: "1" }], phases, "shop", [], { byName: new Map(), problems: ["Two repositories would both be named acme+admin."] }))
      .toEqual([{ name: "storefront", phase: "1", problem: "Two repositories would both be named acme+admin." }]);
  });

  const values = { skillName: "build-preflight", skillPath: "/skills/build-preflight/SKILL.md", prdFile: "docs/prds/returns/returns-prd.md", branch: "feature/returns", workspaceFolder: "/code/acme/.worktrees/returns",
    repositories: [{ name: "shop", github: "acme/shop", worktreePath: "/code/acme/.worktrees/returns/shop", baseBranch: "main", isPrd: true }] };
  const pending: PendingRepository[] = [
    { name: "returns-api", phase: "2a", addressPath: "acme/returns-api", checkout: "/code/acme/returns-api" },
    { name: "acme/billing", phase: "2b", problem: "Kiln couldn’t find a checkout of acme/billing." },
  ];

  it("tells the session Kiln sets the found ones up before their phases, and which phase stops on one it can't reach", () => {
    const prompt = preflightSessionPrompt({ ...values, pending });
    expect(prompt).toContain("Repositories:\n- shop: /code/acme/.worktrees/returns/shop, base main\n\nThe plan also names the repositories below, which are not set up yet. Kiln sets each one up\nitself, as part of the build, before the first phase that names it: it creates feature/returns in the");
    expect(prompt).toContain("adds its worktree under /code/acme/.worktrees/returns.");
    expect(prompt).toContain("That phase stops at Needs\nyou only if Kiln can't do this then, as when feature/returns already exists in the repository or its\norigin can't be reached.");
    expect(prompt).toContain("changing nothing there:\n- returns-api (acme/returns-api): checkout /code/acme/returns-api, set up before phase 2a\n\nKiln cannot set these up as things stand.");
    expect(prompt).toContain("settles what Kiln found:\n- phase 2b: Kiln couldn’t find a checkout of acme/billing.\n\nThis preflight changes nothing in those worktrees.");
    // Each block only when it has a line.
    expect(preflightSessionPrompt({ ...values, pending: [pending[0]!] })).not.toContain("Kiln cannot set these up");
    expect(preflightSessionPrompt({ ...values, pending: [pending[1]!] })).not.toContain("The plan also names");
  });

  it("leaves the prompt as it was when every named repository is set up", () => {
    const prompt = preflightSessionPrompt(values);
    expect(prompt).toContain("Repositories:\n- shop: /code/acme/.worktrees/returns/shop, base main\nThis preflight changes nothing in those worktrees.");
    expect(preflightSessionPrompt({ ...values, pending: [] })).toBe(prompt);
  });

  it("refuses saved state whose pending list is malformed", () => {
    const state = (list: unknown) => ({ activities: [{ activityId: "a", sequence: 1, createdAt: "2026-12-20T10:00:00Z", trigger: "start", pending: list }] });
    expect(() => assertPreflightState(state(pending))).not.toThrow();
    for (const bad of ["returns-api", [{ name: "returns-api", phase: "1" }], [{ name: "returns-api", phase: "1", addressPath: "acme/returns-api" }], [{ phase: "1", problem: "x" }]]) expect(() => assertPreflightState(state(bad))).toThrow("Malformed preflight state.");
  });
});
