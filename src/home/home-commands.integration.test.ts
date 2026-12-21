// `kiln home` (Kiln Home Status and Navigation AC-CLI-01, AC-CLI-02; technical design "Command
// line"): the home screen's list, Set aside, Put back, Fetch and the exit choices from a terminal,
// for the home screen of the folder the command is run in, with no home screen running (the work
// done in the command's own process, the exits stopping nothing) and with one running (asked).
// Real Git repositories with a local bare origin; the home runs in this process as `kiln` runs it.

import { EventEmitter } from "node:events";
import { writeFileSync } from "node:fs";
import { delimiter, join } from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";
import { runKilnCommand } from "../kiln-command.js";
import { waitFor } from "../test-support/engine-harness.js";
import { DESIGN, PHASES } from "../test-support/fixture-documents.js";
import { commitFiles, commitWholePrdAudits, createGithubOrigin, createRepository, createSandbox, git, installStandIns, type Sandbox } from "../test-support/git-repositories.js";
import { reservePortRange } from "../test-support/os-ports.js";
import { stateRoot } from "../state/state-files.js";
import { runHome, type HomeList } from "./home.js";
import { sessionCommand } from "./session-command.js";
import { readSetAside } from "./set-aside.js";

let sandbox: Sandbox | undefined;
let ports = "";
beforeEach(async () => { ports = await reservePortRange(); });
afterEach(async () => { await sandbox?.cleanup(); sandbox = undefined; });

const closed = (markdown: string) => markdown.replace(/^(# .+)$/m, "$1\n\n**Closed:** 2026-11-01");

function env(): NodeJS.ProcessEnv {
  const bin = join(sandbox!.root, "bin");
  installStandIns(bin);
  const scenario = join(sandbox!.root, "home-sessions.json");
  writeFileSync(scenario, JSON.stringify({ sessions: [{ actions: [{ result: "Need a person to continue this PRD." }, { exit: 0 }] }] }));
  return { ...sandbox!.env, GIT_OPTIONAL_LOCKS: "0", KILN_STANDIN_SCENARIO: scenario, PATH: [bin, sandbox!.env.PATH ?? process.env.PATH ?? ""].join(delimiter), KILN_NO_BROWSER: "1", KILN_PORT_RANGE: ports };
}

/** A repository with a quiet PRD (Idle, can be set aside) and one built on an unmerged branch (Needs you, can too). */
function shop() {
  const origin = createGithubOrigin(sandbox!, "acme", "acme-shop");
  const repo = createRepository(sandbox!, "acme-shop", origin.url);
  commitFiles(sandbox!, repo, "docs/changes/saved-addresses", { "saved-addresses-prd.md": "# PRD: Saved addresses\n\n## Summary\n\nCustomers keep **several** addresses.\n" });
  // Every phase built and merged into develop: Finished, which can't be set aside.
  commitFiles(sandbox!, repo, "docs/prds/shipped", { "shipped-prd.md": "# PRD: Shipped\n", "phase-1-one.md": closed("# Phase 1: One\n") });
  git(sandbox!, repo, "push", "-qu", "origin", "develop");
  git(sandbox!, repo, "switch", "-q", "-c", "prd/data-viewer");
  commitFiles(sandbox!, repo, "docs/prds/data-viewer", { "data-viewer-prd.md": "# PRD: Data viewer\n", "technical-design.md": DESIGN, ...Object.fromEntries(Object.entries(PHASES).map(([file, text]) => [file, closed(text)])) });
  commitWholePrdAudits(sandbox!, repo, "docs/prds/data-viewer");
  git(sandbox!, repo, "switch", "-q", "develop");
  return { repo, bare: origin.bare };
}

interface Line { title: string; group: string; run_path: string; started_here: boolean | null; controls: { name: string; available: boolean; reason: string | null; invocation: string[] | null }[] }
interface Answer { ok: boolean; data: Record<string, unknown> & { home: { running: boolean; reason?: string } }; errors: { code: string; message: string }[] }

async function kiln(cwd: string, args: string[], environment = env()) {
  let stdout = ""; let stderr = "";
  const code = await runKilnCommand(args, { cwd, env: environment, stdout: { write: (text: string) => (stdout += text) }, stderr: { write: (text: string) => (stderr += text) } });
  return { code, stdout, stderr, json: () => JSON.parse(stdout) as Answer };
}
const lines = (answer: Answer) => ["needs_you", "working_now", "idle", "ready", "not_ready", "finished", "set_aside"].flatMap(group => answer.data[group] as Line[]);
const line = (answer: Answer, title: string) => lines(answer).find(one => one.title === title)!;

it("lists, sets aside, puts back and fetches with no home screen running, and the exits stop nothing (AC-CLI-01, AC-CLI-02)", async () => {
  sandbox = createSandbox();
  const { repo, bare } = shop();
  const environment = env();

  // Run from a folder inside the repository: its home screen is the repository's.
  const listed = await kiln(join(repo, "docs"), ["home", "list", "--json"], environment);
  expect(listed.code, listed.stdout + listed.stderr).toBe(0);
  const list = listed.json();
  expect(list.data.home).toEqual({ running: false, reason: "No home screen is running for acme-shop." });
  expect(list.data).toMatchObject({ fetch: null, exit: null, scope: { kind: "repository", name: "acme-shop" } });
  // The command for starting an agent session names the repository, not the folder inside it that Kiln was run in (AC-HOME-06).
  const command = (list.data.scope as { session_command?: string }).session_command;
  expect(command).toBe(sessionCommand(repo));
  expect(command).toContain(repo);
  expect(command).not.toContain(join(repo, "docs"));
  const quiet = line(list, "Saved addresses");
  expect(quiet).toMatchObject({ group: "idle", run_path: join(repo, "docs/changes/saved-addresses"), started_here: null, next_step: expect.any(Object), track: expect.any(Array), summary: "Customers keep several addresses." });
  // Its state, as the page words it (AC-CLI-02).
  expect((quiet as unknown as { state: unknown }).state).toEqual({ kind: "not_running", words: "Not running" });
  expect(quiet.controls).toEqual([
    { name: "set-aside", available: true, reason: null, invocation: ["kiln", "home", "set-aside", join(repo, "docs/changes/saved-addresses")] },
    { name: "put-back", available: false, reason: "This line isn't set aside.", invocation: ["kiln", "home", "put-back", join(repo, "docs/changes/saved-addresses")] },
  ]);
  expect(line(list, "Data viewer")).toMatchObject({ group: "needs_you", branch: { name: "prd/data-viewer" } });
  // Each line's next step as the page shows it, and its track's steps with their stage and status; a Finished line its landing (Kiln Home Next Step AC-CLI-01).
  const viewer = line(list, "Data viewer") as unknown as { next_step: unknown; track: { key: string; name: string; steps: { key: string; title: string; skill?: string; status: string }[] }[] };
  expect(viewer.next_step).toEqual({ state: "known", lead: "Needs you", title: "Merge prd/data-viewer into develop", detail: expect.stringMatching(/are built and both audits are done\.$/) });
  expect(viewer.track.map(stage => stage.name)).toEqual(["Source material", "PRD", "Technical design", "Review & plan", "Build", "Audits", "Merge"]);
  expect(viewer.track.at(-1)!.steps).toEqual([{ key: "merge", title: "Merge prd/data-viewer into develop", status: "needs_you" }]);
  expect(viewer.track[5]!.steps.map(step => [step.key, step.skill, step.status])).toEqual([["delivery_audit", "delivery-audit", "done"], ["test_audit", "test-audit", "done"]]);
  const shipped = line(list, "Shipped") as unknown as { next_step?: unknown; track?: unknown; finished: { landing: { kind: string; commit: string; url?: string } } };
  expect(shipped).not.toHaveProperty("track");
  expect(shipped).not.toHaveProperty("next_step");
  expect(shipped.finished.landing).toMatchObject({ commit: expect.stringMatching(/^[0-9a-f]{40}$/), url: expect.stringMatching(/^https:\/\/github\.com\/acme\/acme-shop\/commit\/[0-9a-f]{40}$/) });
  for (const one of lines(list)) expect(one).not.toHaveProperty("sentence");
  for (const one of lines(list)) expect(one).not.toHaveProperty("steps");
  expect(line(list, "Data viewer").controls[0]).toMatchObject({ name: "set-aside", available: true, reason: null });
  expect(line(list, "Shipped")).toMatchObject({ group: "finished", controls: [{ name: "set-aside", available: false, reason: "A finished line can't be set aside." }, { name: "put-back", available: false }] });
  // The home's controls: Fetch works without a home; the exits and Keep Kiln open have nothing to act on.
  const controls = list.data.controls as { name: string; mode?: string; available: boolean; reason: string | null }[];
  expect(controls.map(one => [one.name, one.mode, one.available])).toEqual([["fetch", undefined, true], ["exit", "after_current_step", false], ["exit", "now", false], ["exit", "nothing_working", false], ["keep-open", undefined, false]]);
  expect(controls[1]!.reason).toContain("No home screen is running for acme-shop.");

  // Set aside by the path kiln run takes, from the repository; it lands in the set-aside file and in Set aside.
  const aside = await kiln(repo, ["home", "set-aside", "docs/changes/saved-addresses", "--json"], environment);
  expect(aside.code, aside.stdout).toBe(0);
  expect(aside.json().data).toMatchObject({ outcome: "set_aside", line: { title: "Saved addresses", path: "docs/changes/saved-addresses" } });
  expect(readSetAside(stateRoot(environment))).toMatchObject({ ok: true, file: { repositories: { [repo]: { "docs/changes/saved-addresses": expect.any(Object) } } } });
  const after = (await kiln(repo, ["home", "list", "--json"], environment)).json();
  // A set-aside PRD keeps its track; only source material has none (Kiln Home Find Your Work AC-TRACK-01).
  expect(line(after, "Saved addresses")).toMatchObject({ group: "set_aside", track: expect.any(Array), controls: [{ name: "set-aside", available: false, reason: "This line is already set aside." }, { name: "put-back", available: true, reason: null }] });
  // Every home screen on the machine that lists the work agrees: the folder holding the repository, and a linked worktree of it (AC-ASIDE-03).
  const folderHome = (await kiln(sandbox.root, ["home", "list", "--json"], environment)).json();
  expect(folderHome.data).toMatchObject({ scope: { kind: "folder" } });
  expect(folderHome.data.scope).not.toHaveProperty("session_command");
  expect(line(folderHome, "Saved addresses").group).toBe("set_aside");
  const linked = join(sandbox.root, "linked", "acme-shop-side");
  git(sandbox, repo, "worktree", "add", "-q", "-b", "side", linked, "develop");
  expect(line((await kiln(linked, ["home", "list", "--json"], environment)).json(), "Saved addresses").group).toBe("set_aside");
  // Again succeeds; a finished line is refused with the home's reason; a path the list doesn't have is not found.
  expect((await kiln(repo, ["home", "set-aside", "docs/changes/saved-addresses", "--json"], environment)).code).toBe(0);
  const refused = await kiln(repo, ["home", "set-aside", "docs/prds/shipped", "--json"], environment);
  expect(refused.code).toBe(3);
  expect(refused.json().errors[0]).toMatchObject({ code: "control_unavailable", message: "A finished line can't be set aside." });
  expect((await kiln(repo, ["home", "set-aside", "docs/prds/nothing-here", "--json"], environment)).code).toBe(2);
  // Put back, by its PRD file this time.
  expect((await kiln(repo, ["home", "put-back", "docs/changes/saved-addresses/saved-addresses-prd.md", "--json"], environment)).code).toBe(0);
  expect(line((await kiln(repo, ["home", "list", "--json"], environment)).json(), "Saved addresses").group).toBe("idle");

  // Fetch in the command's own process: a branch new on origin arrives as origin's, and nothing local changes.
  git(sandbox, bare, "branch", "prd/gift-wrap", "develop");
  const before = git(sandbox, repo, "rev-parse", "develop");
  const fetched = await kiln(repo, ["home", "fetch", "--json"], environment);
  expect(fetched.code, fetched.stdout).toBe(0);
  expect(fetched.json().data.fetch).toMatchObject({ state: "idle", last_fetched_at: expect.any(String), unreachable: [] });
  expect(git(sandbox, repo, "branch", "-r")).toContain("origin/prd/gift-wrap");
  expect(git(sandbox, repo, "rev-parse", "develop")).toBe(before);
  expect(git(sandbox, repo, "branch", "--list", "prd/gift-wrap")).toBe("");
  // An origin that can't be reached is listed, and is not a failure.
  git(sandbox, repo, "remote", "set-url", "origin", join(sandbox.root, "no-such-origin.git"));
  const unreachable = await kiln(repo, ["home", "fetch", "--json"], environment);
  expect(unreachable.code).toBe(0);
  expect(unreachable.json().data.fetch).toMatchObject({ unreachable: ["acme-shop"] });

  // With no home screen running, the exits succeed, stopping nothing, and say so.
  // With no home running there is no list to make a token from, so none is asked for.
  for (const args of [["home", "exit"], ["home", "exit", "--after-current-step"], ["home", "exit", "--now"], ["home", "keep-open"]]) {
    const answer = await kiln(repo, [...args, "--json"], environment);
    expect(answer.code, args.join(" ")).toBe(0);
    expect(answer.json().data).toMatchObject({ home: { running: false }, outcome: "not_running", message: "No home screen is running for acme-shop. Nothing was stopped." });
  }
});

// Catches the line missing from the list, given the plan's next step or a track, or carrying the panel's files and prompt.
it("lists a folder Kiln can't start from under not_ready with its summary, a Needs you next step and a null track (Kiln Home Unrecognized Source Folders AC-CLI-01)", async () => {
  sandbox = createSandbox();
  const { repo } = shop();
  commitFiles(sandbox, repo, "source-material/store-hours-export", { "store-hours-export-notes.md": "Notes\n", "email.md": "Email\n" });
  git(sandbox, repo, "push", "-q", "origin", "develop");
  const listed = await kiln(repo, ["home", "list", "--json"], env());
  expect(listed.code, listed.stdout + listed.stderr).toBe(0);
  const folder = line(listed.json(), "Store hours export") as unknown as Record<string, unknown>;
  expect(folder).toMatchObject({ group: "not_ready", summary: "In source-material/, 2 files, none named as a brief.",
    next_step: { state: "known", lead: "Needs you", title: "One file here is probably the brief, but it isn't named store-hours-export-brief.md, so Kiln won't start from it." },
    track: null, controls: [{ name: "set-aside", available: true }, { name: "put-back", available: false }] });
  expect(folder).not.toHaveProperty("unstartable");
  expect(folder).not.toHaveProperty("button");
});

// Catches source material listed with an empty track, or losing its branch, documents folder or last change with it (Kiln Home
// Find Your Work AC-CLI-01).
it("gives a null track for a brief, an intake record and a planned PRD, set aside or not, with every other fact as before (Kiln Home Find Your Work AC-CLI-01)", async () => {
  sandbox = createSandbox();
  const { repo } = shop();
  commitFiles(sandbox, repo, "source-material/gift-wrap", { "gift-wrap-brief.md": "# Brief: Gift wrap\n" });
  commitFiles(sandbox, repo, "source-material/returns-codes", { "returns-codes-requirements-intake.md": "# Requirements intake: Returns codes\n" });
  commitFiles(sandbox, repo, "source-material/old-idea", { "old-idea-brief.md": "# Brief: Old idea\n" });
  commitFiles(sandbox, repo, "docs/initiatives/checkout", { "checkout-initiative-prds.md": "# Checkout Initiative PRDs\n\n| # | PRD | Depends on | Status |\n|---|---|---|---|\n| 1 | [Saved carts](c.md#saved-carts) | None | planned |\n", "c.md": "## Saved carts\n\n**PRD directory, when written:** `docs/prds/saved-carts`\n" });
  git(sandbox, repo, "push", "-q", "origin", "develop");
  const environment = env();
  expect((await kiln(repo, ["home", "set-aside", "source-material/old-idea", "--json"], environment)).code).toBe(0);
  const answer = (await kiln(repo, ["home", "list", "--json"], environment)).json();
  const source = lines(answer).filter(one => ["Gift wrap", "Returns codes", "Old idea"].includes(one.title) || one.title.endsWith("Saved carts")) as unknown as Record<string, unknown>[];
  expect(source.map(one => `${String(one.title).replace(/^.*Saved carts$/, "Saved carts")} ${String(one.group)} ${String(one.kind)}`).sort()).toEqual(["Gift wrap ready brief", "Old idea set_aside brief", "Returns codes ready intake", "Saved carts ready planned_prd"]);
  // Each line's documents folder, and its last change as the time of the last commit to that folder, as the page shows them (AC-FACTS-01).
  const folders: Record<string, string> = { "Gift wrap": "source-material/gift-wrap/", "Returns codes": "source-material/returns-codes/", "Old idea": "source-material/old-idea/", "Saved carts": "docs/initiatives/checkout/" };
  for (const one of source) {
    const where = folders[String(one.title).replace(/^.*Saved carts$/, "Saved carts")]!;
    const committed = git(sandbox, repo, "log", "-1", "--format=%cI", "--", where).trim();
    expect(one, String(one.title)).toMatchObject({ track: null, branch: { name: "develop", marks: [] }, where, next_step: expect.objectContaining({ state: expect.any(String) }) });
    expect(Date.parse(String(one.last_changed)), String(one.title)).toBe(Date.parse(committed));
  }
  // A line with a PRD keeps its track.
  expect(line(answer, "Saved addresses") as unknown as Record<string, unknown>).toMatchObject({ track: expect.any(Array) });
});

it("answers kiln home --help and each subcommand's help, and refuses kiln home with no subcommand", async () => {
  sandbox = createSandbox();
  const help = await kiln(sandbox.root, ["home", "--help"]);
  expect(help.code).toBe(0);
  for (const name of ["list", "set-aside", "put-back", "fetch", "exit", "keep-open"]) {
    expect(help.stdout).toContain(`Subcommand: kiln home ${name} --help`);
    const one = await kiln(sandbox.root, ["home", name, "--help"]);
    expect(one.code, name).toBe(0);
    expect(one.stdout, name).toContain(`kiln home ${name}`);
  }
  expect((await kiln(sandbox.root, ["home", "exit", "--help"])).stdout).toContain("kiln home exit [--after-current-step | --now] [--only-if-status-matches <token>] [--json]");
  // The list's help describes each line as the list now gives it: its next step and track, and a Finished line's landing, never
  // the sentence and five steps it replaced (Kiln Home Next Step AC-CLI-01).
  for (const args of [["home", "list", "--help"], ["home", "list", "--help", "--json"]]) {
    const listHelp = (await kiln(sandbox.root, args)).stdout;
    for (const field of ["next_step", "track", "review_plan", "landing", "scanning", "checking"]) expect(listHelp, `${args.join(" ")}: ${field}`).toContain(field);
    for (const gone of ["sentence", "steps (source, prd, design, plan, build", "built,"]) expect(listHelp, `${args.join(" ")}: ${gone}`).not.toContain(gone);
  }
  const bare = await kiln(sandbox.root, ["home", "--json"]);
  expect(bare.code).toBe(2);
  expect(bare.json().errors[0]).toMatchObject({ code: "invalid_input" });
});

it("asks the home screen running for the folder: its list, Set aside, Fetch, and an exit refused on a stale token (AC-CLI-01, AC-CLI-02)", async () => {
  sandbox = createSandbox();
  const { repo, bare } = shop();
  const environment = env();
  const signals = new EventEmitter();
  let out = ""; let address = "";
  const home = runHome({ cwd: repo, env: environment, signals, stdout: { write: (text: string) => (out += text) }, stderr: { write: (text: string) => (out += text) }, openBrowser: async (url: string) => { address = url; return { kind: "opened" as const }; } });
  let ended: number | undefined;
  void home.then(code => (ended = code));
  try {
    await waitFor(() => !!address || ended !== undefined, 30_000);
    expect(address, out).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/home$/);
    // The page is served before the repository is read, and a line's next step can still be checking after the scan lands (Kiln Home
    // Next Step AC-NEXT-08): the list is compared once the scan has landed and no line is still checking, or the command's answer and
    // the page's, read moments apart, can differ on a slow machine.
    const pageToken = /name="kiln-token" content="([^"]+)"/.exec(await (await globalThis.fetch(address)).text())?.[1] ?? "";
    await waitFor(async () => {
      const settling = (await (await globalThis.fetch(`${new URL(address).origin}/api/home/list`, { headers: { "X-Kiln-Token": pageToken } })).json()) as HomeList;
      return !settling.scope.scanning && [...settling.needsYou, ...settling.idle].every(one => one.nextStep?.state !== "checking");
    }, 30_000);
    const listed = await kiln(join(repo, "docs"), ["home", "list", "--json"], environment);
    expect(listed.code, listed.stdout).toBe(0);
    const list = listed.json();
    expect(list.data.home).toEqual({ running: true, address: new URL(address).origin });
    expect(list.data.fetch).toMatchObject({ state: expect.stringMatching(/^(idle|fetching)$/) });
    // Nothing this home started: none is started here, nothing to stop, so only the one Exit Kiln fits.
    expect(line(list, "Saved addresses").started_here).toBe(false);
    // The command gives what the page reads at the same tips: each line's next step and track (Kiln Home Next Step AC-CLI-01).
    const token = /name="kiln-token" content="([^"]+)"/.exec(await (await globalThis.fetch(address)).text())?.[1] ?? "";
    const page = await (await globalThis.fetch(`${new URL(address).origin}/api/home/list`, { headers: { "X-Kiln-Token": token } })).json() as HomeList;
    for (const one of [...page.needsYou, ...page.idle]) expect(line(list, one.title)).toMatchObject({ next_step: one.nextStep, track: one.track });
    const exit = list.data.exit as { token: string; stops: unknown[] };
    expect(exit).toMatchObject({ state: "open", token: expect.any(String), stops: [] });
    const controls = list.data.controls as { name: string; mode?: string; available: boolean; reason: string | null; invocation: string[] | null }[];
    expect(controls.map(one => [one.name, one.mode, one.available])).toEqual([["fetch", undefined, true], ["exit", "after_current_step", false], ["exit", "now", false], ["exit", "nothing_working", true], ["keep-open", undefined, true]]);
    // Each exit that isn't available says why (AC-CLI-02).
    expect(controls.map(one => one.reason)).toEqual([null, "Nothing this home screen started is working; the one Exit Kiln exits now.", "Nothing this home screen started is working; the one Exit Kiln exits now.", null, null]);
    expect(controls[3]!.invocation).toEqual(["kiln", "home", "exit", "--only-if-status-matches", exit.token]);

    // Set aside through the home: its list shows it at once.
    expect((await kiln(repo, ["home", "set-aside", "docs/changes/saved-addresses", "--json"], environment)).code).toBe(0);
    expect(line((await kiln(repo, ["home", "list", "--json"], environment)).json(), "Saved addresses").group).toBe("set_aside");
    expect((await kiln(repo, ["home", "put-back", "docs/changes/saved-addresses", "--json"], environment)).code).toBe(0);
    expect(line((await kiln(repo, ["home", "list", "--json"], environment)).json(), "Saved addresses").group).toBe("idle");
    const refused = await kiln(repo, ["home", "set-aside", "docs/prds/shipped", "--json"], environment);
    expect(refused.code).toBe(3);
    expect(refused.json().errors[0]).toMatchObject({ code: "control_unavailable", message: "A finished line can't be set aside." });

    // Fetch through the home: the answer is the home's fetch once it finished after the request.
    git(sandbox, bare, "branch", "prd/gift-wrap", "develop");
    const requested = Date.now();
    const fetched = await kiln(repo, ["home", "fetch", "--json"], environment);
    expect(fetched.code, fetched.stdout).toBe(0);
    const fetch = fetched.json().data.fetch as { state: string; last_fetched_at: string };
    expect(fetch.state).toBe("idle");
    expect(Date.parse(fetch.last_fetched_at)).toBeGreaterThanOrEqual(requested);
    expect(git(sandbox, repo, "branch", "-r")).toContain("origin/prd/gift-wrap");

    // A token that no longer matches the runs the exit would stop is refused, exit 3, with the current list; the home keeps running.
    const stale = await kiln(repo, ["home", "exit", "--only-if-status-matches", "not-the-token", "--json"], environment);
    expect(stale.code, stale.stdout).toBe(3);
    expect(stale.json().errors[0]).toMatchObject({ code: "stale_status_token" });
    expect(stale.json().data).toMatchObject({ list: { home: { running: true }, exit: { token: exit.token } } });
    // A running home's exit needs the token of the list it gave: without one, exit 2 and nothing stops.
    const untokened = await kiln(repo, ["home", "exit", "--json"], environment);
    expect(untokened.code, untokened.stdout).toBe(2);
    expect(untokened.json().errors[0]).toMatchObject({ code: "invalid_input" });
    expect(ended).toBeUndefined();
    // Keep Kiln open while the home isn't waiting succeeds.
    const keep = await kiln(repo, ["home", "keep-open", "--json"], environment);
    expect(keep.code, keep.stdout).toBe(0);
    expect(keep.json().data).toMatchObject({ outcome: "open" });

    // The one Exit Kiln, with nothing working, ends the home with code 0.
    const done = await kiln(repo, ["home", "exit", "--only-if-status-matches", exit.token, "--json"], environment);
    expect(done.code, done.stdout).toBe(0);
    expect(done.json().data).toMatchObject({ outcome: "exiting", mode: "nothing_working" });
    await waitFor(() => ended !== undefined, 20_000);
    expect(ended).toBe(0);
    // Once it has ended, the folder has no home screen running.
    expect((await kiln(repo, ["home", "list", "--json"], environment)).json().data.home.running).toBe(false);
  } finally {
    if (ended === undefined) signals.emit("SIGINT");
    await home;
  }
});
