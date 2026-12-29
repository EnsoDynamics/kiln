// AC-RUN-07: the release note labels every billing route the code accepts or refuses. Each route
// below is decided here by the billing code itself (providerTerms for Claude Code and Codex,
// inspectCursor against the native-CLI stand-in for Cursor), and the note must give it exactly
// one row whose availability matches that decision and whose evidence carries only the four
// evidence labels.

import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { providerTerms } from "./provider-terms.js";
import { inspectCursor } from "./cursor.js";
import { onDemandSpending } from "./cursor-usage.js";
import type { BillingSummary, Inspection } from "./inspection.js";
import { installCursorPicker } from "../test-support/cursor-picker-fixture.js";
import { createSandbox } from "../test-support/git-repositories.js";

const note = readFileSync(new URL("../../docs/release/kiln-cursor-macos-validation.md", import.meta.url), "utf8");
const LABELS = ["documented", "observed live", "simulated", "missing"];
/** The Cursor CLI version the note's prerequisites say was tested. */
const testedVersion = () => /tested with CLI `([^`]+)`/.exec(note)?.[1];

/** The rows of the provider-and-route table, as [route, launch and resume, billing, evidence]. */
function routeRows(): string[][] {
  const start = note.indexOf("### By provider and billing route");
  expect(start).toBeGreaterThanOrEqual(0);
  const table = note.slice(start, note.indexOf("\n### ", start + 1)).split("\n").filter(line => line.startsWith("| ") && !line.startsWith("| ---") && !line.startsWith("| Provider and route"));
  return table.map(line => line.slice(2, -2).split(" | "));
}

const summary = (fields: Partial<BillingSummary> & Pick<BillingSummary, "agentId" | "route">): Inspection => ({
  summary: { sources: [], diagnostics: [], approved: false, observedAt: new Date().toISOString(), ...fields }, identity: null, launchEnv: {},
});
const accepted = (read: Inspection) => !read.readinessError && !providerTerms(read).unavailable;

let sandbox: ReturnType<typeof createSandbox>;
let cursor: string;
beforeAll(() => { sandbox = createSandbox(); cursor = installCursorPicker(sandbox.root); });
afterAll(async () => { await sandbox.cleanup(); });
const cursorRoute = async (fixture: string, env: NodeJS.ProcessEnv = {}) => {
  const read = await inspectCursor(cursor, sandbox.root, { ...sandbox.env, KILN_CURSOR_FIXTURE: fixture, ...env }, AbortSignal.timeout(20000), "composer-2.5");
  return !read.readinessError && !!read.evidence?.subscription;
};

const routes: { row: RegExp; decide: () => Promise<boolean> | boolean }[] = [
  { row: /^Grok Build, personal Pro subscription, on-demand disabled$/, decide: () => cursorRoute("personal") },
  { row: /^Grok Build, personal Pro subscription, on-demand enabled$/, decide: () => cursorRoute("personal") },
  { row: /^Grok Build, individual Pro\+ or Ultra subscription$/, decide: async () => await cursorRoute("personal", { KILN_CURSOR_FIXTURE_TIER: "Pro+" }) && await cursorRoute("personal", { KILN_CURSOR_FIXTURE_TIER: "Ultra" }) },
  { row: /^Grok Build, team seat or any other plan$/, decide: async () => await cursorRoute("managed") || await cursorRoute("personal", { KILN_CURSOR_FIXTURE_TIER: "Business" }) },
  { row: /^Grok Build, external or unidentified billing$/, decide: async () => await cursorRoute("external") || await cursorRoute("personal", { CURSOR_API_KEY: "fixture-key" }) },
  { row: /^Claude Code, personal Pro or Max$/, decide: () => accepted(summary({ agentId: "claude_code", route: "subscription", plan: "Max plan", email: "person@example.test" })) },
  { row: /^Claude Code, identified Anthropic API organization$/, decide: () => accepted(summary({ agentId: "claude_code", route: "metered", orgId: "org", plan: "Anthropic API", provider: "Anthropic API" })) },
  { row: /^Claude Code, Bedrock, Vertex, Foundry, other cloud provider or unidentified API organization$/, decide: () => accepted(summary({ agentId: "claude_code", route: "metered", provider: "Amazon Bedrock" })) || accepted(summary({ agentId: "claude_code", route: "metered", plan: "Anthropic API", provider: "Anthropic API" })) },
  { row: /^Claude Code, Team, Enterprise or other unqualified seat$/, decide: () => accepted(summary({ agentId: "claude_code", route: "subscription", plan: "Team plan" })) },
  { row: /^Codex, personal ChatGPT Plus or Pro$/, decide: () => accepted(summary({ agentId: "codex", route: "subscription", plan: "plus" })) },
  { row: /^Codex, ChatGPT Business \(formerly Team\) workspace$/, decide: () => accepted(summary({ agentId: "codex", route: "subscription", plan: "team" })) },
  { row: /^Codex, ChatGPT Enterprise, Edu or other unqualified plan$/, decide: () => ["business", "enterprise", "edu"].some(plan => accepted(summary({ agentId: "codex", route: "subscription", plan }))) },
  { row: /^Codex, API-key-only sign-in$/, decide: () => accepted(summary({ agentId: "codex", route: "settings" })) },
];

describe("the Grok Build release note's billing routes", () => {
  it.each(routes.map(route => [route.row.source, route] as const))("labels %s as the billing code decides it", async (_, route) => {
    const rows = routeRows().filter(cells => route.row.test(cells[0]!));
    expect(rows, "one row").toHaveLength(1);
    const [, launch, , evidence] = rows[0]!;
    expect(/^Unavailable\b/.test(launch!), "availability").toBe(!await route.decide());
    const bold = [...evidence!.matchAll(/\*\*([^*]+)\*\*/g)].map(m => m[1]!.toLowerCase());
    expect(bold.length).toBeGreaterThan(0);
    expect(bold.filter(label => !LABELS.includes(label))).toEqual([]);
  });
  it("labels the evidence on every row of every table under \"What has been proven\"", () => {
    const start = note.indexOf("\n## What has been proven");
    const section = note.slice(start, note.indexOf("\n## ", start + 1));
    const rows = section.split("\n").filter(line => line.startsWith("| ") && !line.startsWith("| ---"));
    const headers = section.split("\n").filter((line, index, lines) => lines[index + 1]?.startsWith("| ---"));
    const body = rows.filter(row => !headers.includes(row));
    expect(body.length).toBeGreaterThan(20);
    for (const row of body) {
      const evidence = row.split(" | ").slice(1).join(" | ");
      const bold = [...evidence.matchAll(/\*\*([^*]+)\*\*/g)].map(m => m[1]!.toLowerCase());
      expect(bold.length, row.slice(0, 80)).toBeGreaterThan(0);
      expect(bold.filter(label => !LABELS.includes(label)), row.slice(0, 80)).toEqual([]);
    }
  });
  // AC-RUN-04 and AC-RUN-07: the packaged run is labelled observed live on a named CLI version, and records the
  // multi-phase build through both audits and the pull request, the second fallback, and every Cursor control.
  it("records the packaged run's build and every control it exercised, observed live on the tested CLI version", () => {
    const start = note.indexOf("\n### Packaged run\n");
    expect(start).toBeGreaterThanOrEqual(0);
    const section = note.slice(start, note.indexOf("\n## ", start + 1));
    const tested = section.split("\n").find(line => line.startsWith("**Observed live** on "));
    expect(tested, "observed live line").toContain(`CLI \`${testedVersion()}\``);
    // The second fallback on the tested CLI, as the proof driver checked it: the stand-in got no turn, then Fallback 2 launched.
    expect(tested).toMatch(/phase 1 launched on Fallback 2, Grok Build, after the Codex stand-in's controlled refusal[^.]*before any turn; the stand-in received no `turn\/start` call, and the session recorded attempted positions 1 and 2/);
    const record: [string, RegExp][] = [
      ["second fallback", /Phase 1 launched on Fallback 2, Grok Build/],
      ["both phases", /Both phases were built, closed, committed and pushed/],
      ["delivery audit", /delivery audit passed/],
      ["test audit with its fixing batch", /test audit found .* test-fixing session closed/],
      ["the pull request", /pull request session opened \[pull request/],
      ["steering a phase", /literal message sent while phase 1 ran/],
      ["steering an audit", /sent to the running delivery audit/],
      ["Pause now during a command, cancelled", /Pause now, cancelled[\s\S]*Pressed during phase 1's `npm test`: the command finished/],
      ["Pause after the activity, cancelled", /Pause after the activity, cancelled/],
      ["Pause now during a command, released", /Pause now to release[\s\S]*the command finished, the next tool was refused/],
      ["takeover in a terminal", /opened the chat in a terminal/],
      ["hand-back and named-model resume", /Resume with a note continued the same session and chat on the saved preset/],
      ["restart", /Kiln restart that reopened an interrupted delivery audit's own conversation/],
      ["skills read", /reads of the implementation, delivery-audit and test-audit skill files/],
      ["project tests run by the agent", /execution of project commands, including `npm test`/],
      ["session and output evidence", /retain their chat IDs, session records and command output/],
    ];
    expect(record.filter(([, pattern]) => !pattern.test(section)).map(([name]) => name)).toEqual([]);
  });
  it("names the CLI version on every observed live route and on the live control run", () => {
    const live = routeRows().filter(cells => /\*\*Observed live\*\*/.test(cells[3]!));
    expect(live.length).toBeGreaterThan(3);
    for (const cells of live) expect(cells[3], cells[0]).toMatch(/`\d+\.\d+\.\d+(?:-[0-9a-f]+)?`|\]\(#packaged-run\)/);
    const control = note.slice(note.indexOf("\n### Grok Build controls on the real CLI\n"));
    expect(control.split("\n").find(line => line.startsWith("**Observed live** on "))).toContain(`CLI \`${testedVersion()}\``);
  });
  // AC-RUN-07: a live observation says which CLI it came from, so one on a CLI Kiln no longer launches
  // can't read as evidence for the CLI it does.
  it("names the CLI version in every observed live claim in the note", () => {
    const clauses = note.split("\n").flatMap(line => [...line.matchAll(/\*\*Observed live\*\*([^*]*)/g)].map(m => [line.slice(0, 60), m[1]!] as const));
    expect(clauses.length).toBeGreaterThan(10);
    for (const [row, clause] of clauses) expect(clause, row).toMatch(/`\d+\.\d+\.\d+(?:-[0-9a-f]+)?`/);
  });
  // CLI 2.x reports whether pay-as-you-go is on and no cap, so the note claims no cap the parser can read.
  it("claims no on-demand cap the usage parser doesn't read", () => {
    expect(onDemandSpending({ state: "on" })).not.toHaveProperty("exposure");
    const row = routeRows().find(cells => cells[0] === "Grok Build, personal Pro subscription, on-demand enabled")!;
    expect(row[3]).toMatch(/reads no cap/);
    expect(row[3]).not.toMatch(/capped/);
  });
  it("labels the controlled refusal and the observed second-fallback launch separately", () => {
    const start = note.indexOf("\n### Ordered choices\n");
    const row = note.slice(start).split("\n").find(line => line.startsWith("| Packaged second fallback |"));
    expect(row).toMatch(/\*\*Simulated\*\* Codex refusal before any turn\. \*\*Observed live\*\* for the subsequent Fallback 2 launch/);
    expect(row).toContain(`on Grok Build, CLI \`${testedVersion()}\``);
  });
  // Controlled quota and paid-transition responses are labelled simulated, never observed live.
  it("labels the controlled quota and paid-transition responses as simulated", () => {
    expect(note).toMatch(/\n\*\*Simulated\*\* paid transitions through Start and dispatch: /);
    const personal = routeRows().find(cells => cells[0] === "Grok Build, personal Pro subscription, on-demand disabled")!;
    expect(personal[3]).toMatch(/\*\*Simulated\*\*: quota refusal and recovery/);
    expect(personal[3]).not.toMatch(/\*\*Observed live\*\*[^*]*quota/);
  });
  it("states the tested prerequisites and one row for each supported control", () => {
    const start = note.indexOf("\n## Prerequisites\n");
    const prerequisites = note.slice(start, note.indexOf("\n## ", start + 1));
    for (const pattern of [/\*\*macOS, with `tmux` on the PATH\.\*\*/, /signed in\*\* with `agent login`/, /tested with CLI `[^`]+`/, /\*\*A qualified named model the account offers\.\*\*/, /\*\*The Enso Method skills\*\*/, /\*\*No hook file of your own is needed\.\*\*/]) expect(prerequisites).toMatch(pattern);
    const controlsStart = note.indexOf("\n## Controls Grok Build supports\n");
    const controls = note.slice(controlsStart, note.indexOf("\n## ", controlsStart + 1)).split("\n").filter(line => line.startsWith("| ") && !line.startsWith("| ---") && !line.startsWith("| Control |")).map(line => line.split(" | ")[0]!.slice(2));
    expect(controls).toEqual(["Message Grok Build", "Pause now, and its cancellation", "Pause after the activity, and its cancellation", "Take over in a terminal", "Hand back, Resume and Verify"]);
  });
  it("covers every row of the table", () => {
    expect(routeRows().filter(cells => !routes.some(route => route.row.test(cells[0]!))).map(cells => cells[0])).toEqual(["Grok Build, installed package, multi-phase build"]);
  });
});
