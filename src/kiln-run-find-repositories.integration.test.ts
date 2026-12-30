import { nextViewSnapshot, viewEventReader } from "./test-support/view-event-stream.js";
import { acceptFixtureWarning } from "./test-support/model-choices.js";
// `kiln run` on a PRD whose phase documents name repositories by the path in their remote
// address (find repositories anywhere, Phase 1): found by origin wherever the search reaches,
// asked about on Documents found when Kiln can't tell, the answer remembered on this computer,
// Change, Start refused while a row asks, and two repositories with one short name kept apart.
// Real git throughout, a temporary home folder, origins reached as github.com through an SSH stand-in.

import { EventEmitter } from "node:events";
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Snapshot } from "./engine/snapshot.js";
import { displayPath } from "./engine/worktree-setup.js";
import { runKilnCommand } from "./kiln-command.js";
import { readPrdRecord, type PrdRecord } from "./state/records.js";
import { forgetLocation, readRememberedLocation } from "./state/repository-locations.js";
import { prdStateDirectory, readJsonLines, stateRoot } from "./state/state-files.js";
import { waitFor } from "./test-support/engine-harness.js";
import { FOLDER, prdDirectoryFiles } from "./test-support/fixture-documents.js";
import { commitFiles, createGithubOrigin, createRepository, createSandbox, fixtureAgentPath, git, installKiln, installStandIns, type Sandbox } from "./test-support/git-repositories.js";
import { reservePortRange } from "./test-support/os-ports.js";

let PORTS = "";
beforeEach(async () => { PORTS = await reservePortRange(); });

interface Feature { sandbox: Sandbox; home: string; product: string; env: NodeJS.ProcessEnv }
let feature: Feature | undefined;
afterEach(() => feature?.sandbox.cleanup());

/**
 * The PRD's repository at `~/code/acme/product`, its phase documents naming repositories by the
 * lines given, and each code repository at the folder given (relative to the sandbox), with a
 * GitHub origin for its address path.
 */
function createFeature(lines: Record<string, string>, code: Record<string, string>): Feature {
  const sandbox = createSandbox();
  const home = join(sandbox.root, "home");
  mkdirSync(home, { recursive: true });
  const productOrigin = createGithubOrigin(sandbox, "acme", "product");
  const product = createRepository(sandbox, "home/code/acme/product", productOrigin.url);
  const files = prdDirectoryFiles();
  for (const [file, line] of Object.entries(lines)) {
    const [title, ...rest] = files[file]!.split("\n");
    files[file] = [title, "", line, ...rest].join("\n");
  }
  commitFiles(sandbox, product, `docs/prds/${FOLDER}`, files);
  git(sandbox, product, "push", "-q", "origin", "develop");
  for (const [addressPath, at] of Object.entries(code)) {
    const [owner, name] = addressPath.split("/");
    const origin = createGithubOrigin(sandbox, owner!, name!);
    const checkout = createRepository(sandbox, at, origin.url);
    git(sandbox, checkout, "push", "-q", "origin", "develop");
  }
  const bin = join(sandbox.root, "bin");
  installStandIns(bin);
  installKiln(bin);
  const scenarioPath = join(sandbox.root, "scenario.json");
  writeFileSync(scenarioPath, JSON.stringify({ sessions: [] }));
  writeFileSync(join(sandbox.root, "gh-state.json"), JSON.stringify({ pulls: [] }));
  const base = Object.fromEntries(Object.entries(sandbox.env).filter(([key]) => key.toUpperCase() !== "PATH"));
  const env = {
    ...base,
    HOME: home,
    PATH: fixtureAgentPath(sandbox.env, bin),
    KILN_STANDIN_SCENARIO: scenarioPath,
    KILN_STANDIN_GH_STATE: join(sandbox.root, "gh-state.json"),
    KILN_PORT_RANGE: PORTS,
    KILN_NO_BROWSER: "1",
  };
  feature = { sandbox, home, product, env };
  return feature;
}

function startKiln(f: Feature, options: { colors?: boolean } = {}) {
  let stdout = "";
  const signals = new EventEmitter();
  let resolveAddress!: (address: string) => void;
  const address = new Promise<string>((resolve) => (resolveAddress = resolve));
  const done = runKilnCommand(["run", `docs/prds/${FOLDER}/`], {
    cwd: f.product,
    env: options.colors ? { ...f.env, NO_COLOR: "" } : f.env,
    stdout: { write: (text: string) => (stdout += text), ...(options.colors ? { isTTY: true } : {}) },
    stderr: { write: (text: string) => (stdout += text) },
    signals,
    openBrowser: async () => ({ kind: "opened" as const }),
    onServing: resolveAddress,
  });
  const lines = () => stdout.split("\n").filter((line, index) => line !== "" && !line.startsWith("✗ Can’t keep this computer awake") && !(index === 0 && /^Kiln \d+\.\d+\.\d+/.test(line)));
  return { done, lines, signals, address };
}

async function api(address: string, token: string, method: string, path: string, body?: unknown) {
  if (method === "POST" && path === "/api/start") {
    await waitFor(async () => ((await api(address, token, "GET", "/api/snapshot")).body as unknown as Snapshot).agents.every((agent) => !agent.pending));
  }
  if (method === "POST" && path === "/api/start") await acceptFixtureWarning(address, token);
  const origin = new URL(address).origin;
  const response = await fetch(`${origin}${path}`, {
    method,
    headers: { "X-Kiln-Token": token, Origin: origin, ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  return { status: response.status, body: (await response.json()) as Record<string, unknown> };
}

async function tokenOf(address: string): Promise<string> {
  const html = await (await fetch(address)).text();
  return /<meta name="kiln-token" content="([0-9a-f]+)">/.exec(html)![1]!;
}

/** A view connecting to the event stream, as a page load does: on a page a reset built, the start checks run again first. */
async function connectOnce(address: string, token: string): Promise<Snapshot> {
  const abort = new AbortController();
  const response = await fetch(`${new URL(address).origin}/api/events?token=${token}`, { signal: abort.signal });
  const readEvent = viewEventReader(response);
  try {
    return await nextViewSnapshot(readEvent);
  } finally { abort.abort(); }
}

const snapshotOf = async (address: string, token: string) => (await api(address, token, "GET", "/api/snapshot")).body as unknown as Snapshot;
/**
 * Waits until no field check runs. A reload starts none while one reads the same repositories, and the running one shows what it read
 * when it began, so a test changes what Kiln will find, or reads what a reload found, only once the page has settled.
 * It can be awaited straight after a reload: the server marks that reload's check as running before it sends the first snapshot.
 */
const checksSettled = (address: string, token: string) => waitFor(async () => { const now = await snapshotOf(address, token); return now.settings.baseCheck !== "checking" && now.repositories.every((row) => row.baseCheck !== "checking"); });
const recordOf = (f: Feature): PrdRecord => readPrdRecord(prdStateDirectory(stateRoot(f.env), f.product, "product", `docs/prds/${FOLDER}`))!;

describe("kiln run on a plan that names repositories by their address path", () => {
  it("prints the Located line in the drawing's colours: the address path plain, the rest grey (AC-SEE-04)", async () => {
    const f = createFeature(
      { "phase-1-return-intake.md": "**Repositories:** acme/returns-api", "phase-3-returns-dashboard.md": "**Repositories:** acme-labs/storefront, returns-api" },
      { "acme/returns-api": "home/code/acme/returns-api", "acme-labs/storefront": "volumes/work/storefront" },
    );
    const storefront = join(f.sandbox.root, "volumes", "work", "storefront");
    const kiln = startKiln(f, { colors: true });
    const address = await kiln.address;
    const token = await tokenOf(address);
    await waitFor(() => kiln.lines().length >= 2);
    expect(await api(address, token, "POST", "/api/repository-location", { repository: "acme-labs/storefront", folder: storefront })).toMatchObject({ status: 200 });
    const grey = (text: string) => `\x1b[38;2;140;133;119m${text}\x1b[39m`;
    const located = kiln.lines().find((line) => line.includes("Located acme-labs/storefront"))!;
    // eslint-disable-next-line no-control-regex -- the terminal's grey is an escape sequence
    const time = /^\x1b\[38;2;140;133;119m( ?\d+:\d\d {2})\x1b\[39m/.exec(located)?.[1];
    expect(time).toBeDefined();
    expect(located).toBe(`${grey(time!)}Located acme-labs/storefront${grey(` at ${storefront}. Kiln will remember that on this computer.`)}`);
    kiln.signals.emit("SIGINT");
    await kiln.done;
  });

  it("finds one by its origin, asks where another is, remembers the answer, offers Change, and starts once nothing asks", async () => {
    const f = createFeature(
      { "phase-1-return-intake.md": "**Repositories:** acme/returns-api", "phase-3-returns-dashboard.md": "**Repositories:** acme-labs/storefront, returns-api" },
      { "acme/returns-api": "home/code/acme/returns-api", "acme-labs/storefront": "volumes/work/storefront" },
    );
    const storefront = join(f.sandbox.root, "volumes", "work", "storefront");
    const kiln = startKiln(f);
    const address = await kiln.address;
    const token = await tokenOf(address);

    // AC-SEE-02: the count of repositories to locate replaces "all checks passed", and the line under it says what to tell Kiln.
    await waitFor(() => kiln.lines().length >= 2);
    expect(kiln.lines()[0]).toBe("Customer returns  ·  PRD, technical design, assumptions, 5 phase docs, 3 repositories  ·  1 repository to locate");
    expect(kiln.lines()[1]).toBe(`● Opened ${address}. Tell Kiln where acme-labs/storefront is there, then review it and press Start the build.`);

    // AC-ASK-01, AC-SEE-01: the row asks, the others show their address path and checkout; a folder name and an address path for returns-api are one row.
    let snapshot = await snapshotOf(address, token);
    expect(snapshot.feature.multiRepository).toBe(true);
    expect(snapshot.repositories.map((row) => [row.name, row.label, row.addressPath, row.checkoutFolder, row.located, row.question?.kind])).toEqual([
      ["product", "product", "acme/product", displayPath(f.product), undefined, undefined],
      // Phase 3 also names it by folder name, so that folder is its checkout, with no search (Names, step 4).
      ["returns-api", "returns-api", "acme/returns-api", displayPath(join(f.home, "code", "acme", "returns-api")), "beside", undefined],
      ["storefront", "storefront", "acme-labs/storefront", undefined, undefined, "where"],
    ]);
    await connectOnce(address, token);
    await waitFor(async () => (snapshot = await snapshotOf(address, token)).settings.baseCheck === "ok");
    expect(snapshot.start!.repositories).toEqual({ line: "3, and Kiln can’t find 1 of them", checking: false });
    expect(snapshot.start!.holds).toContainEqual(expect.objectContaining({ repository: "storefront", text: "Tell Kiln where acme-labs/storefront is, or clone it." }));
    expect(snapshot.repositories[2]!.question!.clone).toMatchObject({ command: expect.stringContaining("git clone"), folder: expect.stringContaining("storefront") });
    expect(snapshot.repositories[2]!.question).toMatchObject({ repository: "acme-labs/storefront", searchedFrom: displayPath(join(f.home, "code", "acme")), checkouts: [], found: 0 });
    expect(snapshot.documents!.checks.find((check) => check.locate)).toEqual({ name: "1 repository to locate", passed: true, locate: true });
    expect(snapshot.settings.startBlockedBy).toBe("Tell Kiln where acme-labs/storefront is to start.");
    // Each phase's repositories are shown by label.
    expect(snapshot.documents!.plan!.phases.find((phase) => phase.id === "3")!.repositories).toEqual(["storefront", "returns-api"]);

    // Start is refused while a row asks.
    expect(await api(address, token, "POST", "/api/start", { refinementConfirmed: true })).toEqual({ status: 409, body: { ok: false, reason: "Tell Kiln where acme-labs/storefront is to start." } });

    // AC-ASK-03: a refused answer says which check failed, beside the field, and nothing is remembered.
    expect(await api(address, token, "POST", "/api/repository-location", { repository: "ACME-LABS/Storefront", folder: "volumes/work/storefront" })).toEqual({ status: 422, body: { ok: false, reason: "Enter a full path, starting with / or ~." } });
    snapshot = await snapshotOf(address, token);
    expect(snapshot.repositories[2]!.question!.fieldError).toBe("Enter a full path, starting with / or ~.");
    expect(readRememberedLocation(f.env, "acme-labs/storefront")).toEqual({ kind: "none" });
    // Every other failed check is refused the same way: a worktree, and a checkout of another repository.
    const worktree = join(f.sandbox.root, "volumes", "wt-storefront");
    git(f.sandbox, storefront, "worktree", "add", "-q", "-b", "wt", worktree);
    const wrong = createRepository(f.sandbox, "volumes/work/old", "git@github.com:acme/storefront-old.git");
    for (const [folder, reason] of [
      [worktree, `That folder is a worktree of ${displayPath(storefront)}. Give the checkout itself.`],
      [wrong, "That checkout’s origin is acme/storefront-old, not acme-labs/storefront."],
    ] as const) {
      expect(await api(address, token, "POST", "/api/repository-location", { repository: "acme-labs/storefront", folder })).toEqual({ status: 422, body: { ok: false, reason } });
      snapshot = await snapshotOf(address, token);
      expect(snapshot.repositories[2]!.question!.fieldError).toBe(reason);
      expect(snapshot.repositories[2]!.checkoutFolder).toBeUndefined();
      expect(readRememberedLocation(f.env, "acme-labs/storefront")).toEqual({ kind: "none" });
    }
    git(f.sandbox, storefront, "worktree", "remove", "--force", worktree);
    git(f.sandbox, storefront, "branch", "-q", "-D", "wt");
    // Only a repository a row asks about can be answered.
    expect(await api(address, token, "POST", "/api/repository-location", { repository: "acme/returns-api", folder: storefront })).toMatchObject({ status: 409 });

    // AC-ASK-04: an accepted answer is remembered on this computer, and the terminal says so.
    expect(await api(address, token, "POST", "/api/repository-location", { repository: "acme-labs/storefront", folder: storefront })).toEqual({ status: 200, body: { repository: "acme-labs/storefront", folder: storefront } });
    expect(readRememberedLocation(f.env, "acme-labs/storefront")).toMatchObject({ kind: "remembered", location: { addressPath: "acme-labs/storefront", folder: storefront } });
    expect(kiln.lines()).toContainEqual(expect.stringMatching(new RegExp(`^ ?\\d+:\\d\\d  Located acme-labs/storefront at ${storefront.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\. Kiln will remember that on this computer\\.$`)));
    snapshot = await snapshotOf(address, token);
    expect(snapshot.repositories[2]).toMatchObject({ name: "storefront", addressPath: "acme-labs/storefront", checkoutFolder: displayPath(storefront), located: "answer" });
    expect(snapshot.repositories[2]!.question).toBeUndefined();
    expect(snapshot.documents!.checks.map((check) => check.name)).toContain("Repositories found on this computer");
    expect(snapshot.settings.startBlockedBy).toBeUndefined();

    // AC-ASK-05: Change asks again with the remembered folder in the field; the answer stands until another is accepted.
    expect(await api(address, token, "POST", "/api/repository-location/change", { repository: "acme-labs/storefront" })).toEqual({ status: 200, body: { ok: true } });
    snapshot = await snapshotOf(address, token);
    expect(snapshot.repositories[2]!.question).toMatchObject({ kind: "where", field: displayPath(storefront) });
    expect(readRememberedLocation(f.env, "acme-labs/storefront").kind).toBe("remembered");
    // It is on this computer, so the card neither offers a clone nor says Kiln can't find it (Kiln Start the Build Repositories AC-CARD-01, AC-SAME-01).
    await checksSettled(address, token);
    snapshot = await snapshotOf(address, token);
    expect([snapshot.repositories[2]!.needs, snapshot.start!.repositories!.line]).toEqual([[{ kind: "where", text: "Tell Kiln where acme-labs/storefront is." }], "3, and 1 needs an answer"]);
    // While Kiln asks, both merge questions still name it at its base, and a base changed on a page drawn before Change ends what was agreed (Kiln Start the Build Repositories AC-MERGE-01, AC-MERGE-02).
    const merges = (rows = snapshot.settingsRows) => rows.mergeBranches.map((one) => [one.label, one.target?.baseBranch, one.covered]);
    expect(merges()).toEqual([["product", "develop", false], ["returns-api", "develop", false], ["storefront", "develop", false]]);
    const named = snapshot.settingsRows.mergeBranches.map((one) => one.target!);
    expect(await api(address, token, "POST", "/api/settings", { autoMerge: true, autoMergeTargets: named, earlyMerges: true, earlyMergeTargets: named })).toMatchObject({ status: 200 });
    expect(await api(address, token, "POST", "/api/settings", { bases: { storefront: "main" } })).toMatchObject({ status: 200, body: { ended: ["merge_automatically", "early_merges"] } });
    snapshot = await snapshotOf(address, token);
    expect(merges()).toEqual([["product", "develop", true], ["returns-api", "develop", true], ["storefront", "main", false]]);
    expect(snapshot.settingsRows.rows.filter((row) => row.endedBy).map((row) => [row.key, row.endedBy])).toEqual([["pull_request", { label: "storefront", branch: "main" }]]);
    expect(await api(address, token, "POST", "/api/settings", { bases: { storefront: "develop" }, earlyMerges: false })).toMatchObject({ status: 200 });
    // Check again returns the row to its answer, and Start then has nothing left to ask (Kiln Follow Your Run UI AC-START-07).
    expect((await api(address, token, "POST", "/api/start/check")).status).toBe(200);
    snapshot = await snapshotOf(address, token);
    expect([snapshot.repositories[2]!.question, snapshot.settings.startBlockedBy, snapshot.repositories[2]!.located]).toEqual([undefined, undefined, "answer"]);
    expect(await api(address, token, "POST", "/api/repository-location/change", { repository: "acme-labs/storefront" })).toMatchObject({ status: 200 });
    // Change is offered only for a remembered answer.
    expect(await api(address, token, "POST", "/api/repository-location/change", { repository: "acme/returns-api" })).toMatchObject({ status: 409 });
    // An answer accepted after Change replaces the remembered one.
    const answeredBefore = (readRememberedLocation(f.env, "acme-labs/storefront") as { location: { answeredAt: string } }).location.answeredAt;
    const copy = join(f.sandbox.root, "volumes", "copy", "storefront");
    git(f.sandbox, f.sandbox.root, "clone", "-q", storefront, copy);
    git(f.sandbox, copy, "remote", "set-url", "origin", "git@github.com:acme-labs/storefront.git");
    expect(await api(address, token, "POST", "/api/repository-location", { repository: "acme-labs/storefront", folder: copy })).toMatchObject({ status: 200 });
    expect(readRememberedLocation(f.env, "acme-labs/storefront")).toMatchObject({ kind: "remembered", location: { folder: copy } });
    expect((readRememberedLocation(f.env, "acme-labs/storefront") as { location: { answeredAt: string } }).location.answeredAt >= answeredBefore).toBe(true);
    expect((await snapshotOf(address, token)).repositories[2]).toMatchObject({ checkoutFolder: displayPath(copy), located: "answer" });
    // Its folder gone, neither Change nor a press of Start waits for a check to give the command that clones it (Kiln Start the Build Repositories AC-SAME-01).
    await checksSettled(address, token);
    const cloned = async () => (await snapshotOf(address, token)).repositories[2]!.question?.clone?.command;
    renameSync(copy, `${copy}-away`);
    expect(await api(address, token, "POST", "/api/start", { refinementConfirmed: true })).toMatchObject({ status: 409, body: { reason: "Tell Kiln where acme-labs/storefront is to start." } });
    expect(await cloned()).toMatch(/^git clone .*acme-labs\/storefront/);
    renameSync(`${copy}-away`, copy);
    expect(await api(address, token, "POST", "/api/repository-location", { repository: "acme-labs/storefront", folder: copy })).toMatchObject({ status: 200 });
    await checksSettled(address, token);
    renameSync(copy, `${copy}-away`);
    expect(await api(address, token, "POST", "/api/repository-location/change", { repository: "acme-labs/storefront" })).toMatchObject({ status: 200 });
    expect(await cloned()).toMatch(/^git clone .*acme-labs\/storefront/);
    renameSync(`${copy}-away`, copy);
    expect(await api(address, token, "POST", "/api/repository-location", { repository: "acme-labs/storefront", folder: copy })).toMatchObject({ status: 200 });
    // Changed back to the first folder for the rest of the run.
    expect(await api(address, token, "POST", "/api/repository-location/change", { repository: "acme-labs/storefront" })).toMatchObject({ status: 200 });
    expect(await api(address, token, "POST", "/api/repository-location", { repository: "acme-labs/storefront", folder: storefront })).toMatchObject({ status: 200 });
    // Kiln writes nothing into any repository or document (AC-ASK-04).
    expect(git(f.sandbox, f.product, "status", "--porcelain")).toBe("");
    expect(git(f.sandbox, storefront, "status", "--porcelain")).toBe("");

    // Start sets each repository up from the checkout found or given, once the base check the answer began is done, as the page waits.
    await waitFor(async () => { const now = await snapshotOf(address, token); return now.settings.baseCheck !== "checking" && now.repositories.every((row) => row.baseCheck !== "checking"); });
    expect(await api(address, token, "POST", "/api/start", { refinementConfirmed: true })).toEqual({ status: 200, body: { ok: true } });
    await waitFor(() => recordOf(f).setupCompletedAt !== undefined);
    const workspace = join(f.home, "code", "acme", ".worktrees", FOLDER);
    expect(recordOf(f).repositories.map((entry) => [entry.name, entry.kind, entry.mainCheckoutPath, entry.github, entry.shortName])).toEqual([
      ["product", "prd", f.product, "acme/product", undefined],
      ["returns-api", "named", join(f.home, "code", "acme", "returns-api"), "acme/returns-api", undefined],
      ["storefront", "named", storefront, "acme-labs/storefront", undefined],
    ]);
    expect(existsSync(join(workspace, "storefront"))).toBe(true);
    // AC-SEE-04: the settings while Kiln works show each row's address path and checkout, fixed, with no Change.
    snapshot = await snapshotOf(address, token);
    expect(snapshot.repositories.map((row) => [row.label, row.addressPath, row.checkoutFolder, row.fixed, row.located])).toEqual([
      ["product", "acme/product", displayPath(f.product), true, undefined],
      ["returns-api", "acme/returns-api", displayPath(join(f.home, "code", "acme", "returns-api")), true, undefined],
      ["storefront", "acme-labs/storefront", displayPath(storefront), true, undefined],
    ]);
    kiln.signals.emit("SIGINT");
    await kiln.done;
  }, 90_000);

  it("gives two repositories with one short name separate worktree folders and shows both by their whole path", async () => {
    const f = createFeature(
      { "phase-1-return-intake.md": "**Repositories:** acme/admin", "phase-3-returns-dashboard.md": "**Repositories:** acme-labs/admin" },
      { "acme/admin": "home/code/acme/admin", "acme-labs/admin": "home/code/acme-labs/admin" },
    );
    // A checkout the search finds doesn't have to be clean (AC-FIND-03).
    writeFileSync(join(f.home, "code", "acme-labs", "admin", "notes.txt"), "work in progress\n");
    const kiln = startKiln(f);
    const address = await kiln.address;
    const token = await tokenOf(address);
    let snapshot = await snapshotOf(address, token);
    // AC-FOLDER-02: both by their whole address path, on the rows and the plan.
    expect(snapshot.repositories.map((row) => [row.name, row.label, row.located, row.checkoutFolder])).toEqual([
      ["product", "product", undefined, displayPath(f.product)],
      // Each found by its origin, one checkout each, used without asking (AC-FIND-01).
      ["acme+admin", "acme/admin", "search", displayPath(join(f.home, "code", "acme", "admin"))],
      ["acme-labs+admin", "acme-labs/admin", "search", displayPath(join(f.home, "code", "acme-labs", "admin"))],
    ]);
    expect(snapshot.documents!.plan!.phases.find((phase) => phase.id === "1")!.repositories).toEqual(["acme/admin"]);
    // A base is chosen by Kiln's name for the repository.
    expect(await api(address, token, "POST", "/api/settings", { bases: { "acme-labs+admin": "develop" } })).toMatchObject({ status: 200 });
    expect(await api(address, token, "POST", "/api/start", { refinementConfirmed: true })).toEqual({ status: 200, body: { ok: true } });
    await waitFor(() => recordOf(f).setupCompletedAt !== undefined);
    // AC-FOLDER-01: each its own worktree folder, built from the whole path, with its short name kept beside it.
    const workspace = join(f.home, "code", "acme", ".worktrees", FOLDER);
    expect(recordOf(f).repositories.map((entry) => [entry.name, entry.shortName, entry.worktreePath])).toEqual([
      ["product", undefined, expect.stringContaining("product")],
      ["acme+admin", "admin", displayPath(join(workspace, "acme+admin"))],
      ["acme-labs+admin", "admin", displayPath(join(workspace, "acme-labs+admin"))],
    ]);
    expect(git(f.sandbox, join(workspace, "acme-labs+admin"), "remote", "get-url", "origin").trim()).toBe("git@github.com:acme-labs/admin.git");
    snapshot = await snapshotOf(address, token);
    expect(snapshot.repositories.map((row) => row.label)).toEqual(["product", "acme/admin", "acme-labs/admin"]);
    expect(kiln.lines()).toContainEqual(expect.stringMatching(/Started {2}· {2}feature\/customer-returns in 3 repositories$/));
    // kiln status's heading names each by its label, never Kiln's name for it (AC-FOLDER-02).
    let status = "";
    // The heading leads the progress block, which shows once phase 1 has a row.
    await waitFor(async () => {
      status = "";
      await runKilnCommand(["status", join(f.product, "docs", "prds", FOLDER)], { cwd: f.sandbox.root, env: f.env, stdout: { write: (text: string) => (status += text) }, stderr: { write: () => true } });
      return status.startsWith("Customer returns · ");
    });
    expect(status.split("\n")[0]).toBe(`Customer returns · product, acme/admin, acme-labs/admin · docs/prds/${FOLDER}`);
    kiln.signals.emit("SIGINT");
    await kiln.done;
  }, 90_000);

  it("keeps each repository's base branch, label and place in the merge questions as names come and go and the plan breaks (Kiln Start the Build Repositories AC-MERGE-01, AC-SAME-01)", async () => {
    const f = createFeature(
      { "phase-1-return-intake.md": "**Repositories:** acme-labs/billing" },
      { "acme/billing": "home/code/acme/billing", "acme-labs/billing": "home/code/acme-labs/billing" },
    );
    const labs = join(f.home, "code", "acme-labs", "billing"), beside = join(f.home, "code", "acme", "billing");
    git(f.sandbox, labs, "push", "-q", "origin", "develop:refs/heads/main");
    let kiln = startKiln(f);
    let address = await kiln.address;
    let token = await tokenOf(address);
    await checksSettled(address, token);
    // The start card's line, counted from the base branches chosen (AC-CARD-01).
    const line = async () => (await snapshotOf(address, token)).start!.repositories!.line;
    const shown = async () => { const now = await snapshotOf(address, token); return { rows: now.repositories.map((row) => [row.label, row.baseBranch]), merges: now.settingsRows.mergeBranches.map((one) => [one.label, one.target?.baseBranch]) }; };
    const check = async () => { expect((await api(address, token, "POST", "/api/start/check")).status).toBe(200); await checksSettled(address, token); return shown(); };
    await check();
    expect(await line()).toBe("Both start from develop");
    expect(await api(address, token, "POST", "/api/settings", { bases: { billing: "main" } })).toMatchObject({ status: 200 });
    await checksSettled(address, token);
    const alone = [["product", "develop"], ["billing", "main"]];
    expect(await shown()).toEqual({ rows: alone, merges: alone });
    expect(await line()).toBe("1 from develop, 1 from main");
    // What the person agrees to is for these, and stays with each whatever it comes to be called; no other gains it.
    const named = (await snapshotOf(address, token)).settingsRows.mergeBranches.map((one) => one.target!);
    expect(await api(address, token, "POST", "/api/settings", { autoMerge: true, autoMergeTargets: named, earlyMerges: true, earlyMergeTargets: named })).toMatchObject({ status: 200 });
    const covered = async () => (await snapshotOf(address, token)).settingsRows.mergeBranches.map((one) => [one.label, one.covered]);
    const agreed = [["product", true], ["acme-labs/billing", true], ["acme/billing", false]];

    // The plan comes to name another with its short name, by its folder: the choice follows the repository, not the name.
    const phase = join(f.product, `docs/prds/${FOLDER}`, "phase-3-returns-dashboard.md");
    const [title, ...rest] = readFileSync(phase, "utf8").split("\n");
    writeFileSync(phase, [title, "", "**Repositories:** billing", ...rest].join("\n"));
    git(f.sandbox, f.product, "commit", "-qam", "name billing"); git(f.sandbox, f.product, "push", "-q", "origin", "develop");
    const both = [["product", "develop"], ["acme-labs/billing", "main"], ["acme/billing", "develop"]];
    expect(await check()).toEqual({ rows: both, merges: both });
    expect(await line()).toBe("2 from develop, 1 from main");
    expect(await covered()).toEqual(agreed);
    // Asked about, once its checkout can't be found, it is still told apart at its base branch.
    const hidden = join(f.home, "code", "acme-labs", ".billing");
    renameSync(labs, hidden);
    expect((await check()).merges).toEqual([both[0], both[2], both[1]]);
    expect((await snapshotOf(address, token)).repositories.find((row) => row.label === "acme-labs/billing")!.question).toMatchObject({ kind: "where" });
    renameSync(hidden, labs);
    expect(await check()).toEqual({ rows: both, merges: both });

    // The other's folder goes: this one keeps its name and base branch, and the questions tell the two apart.
    renameSync(beside, `${beside}-away`);
    const gone = await check();
    expect(gone.merges).toEqual(both);
    expect(await covered()).toEqual(agreed);
    expect(gone.rows.map(([, base]) => base)).toEqual(["develop", "main", ""]);
    expect((await snapshotOf(address, token)).start!.holds.filter((one) => one.text.includes("names billing"))).toHaveLength(1);
    // With a problem in the plan too, what was listed stays, with what it needs.
    const twin = join(f.product, `docs/prds/${FOLDER}`, "phase-1-twin.md");
    writeFileSync(twin, readFileSync(join(f.product, `docs/prds/${FOLDER}`, "phase-1-return-intake.md")));
    expect(await check()).toEqual(gone);
    const broken = await snapshotOf(address, token);
    expect(broken.documents!.checksFailed).toBe(true);
    expect(await covered()).toEqual(agreed);
    expect(broken.start!.repositories!.line).toBe("3, and 1 needs an answer");
    expect(broken.start!.holds.filter((one) => one.repository !== undefined)).toHaveLength(1);
    renameSync(`${beside}-away`, beside);
    expect(await check()).toEqual({ rows: both, merges: both });
    rmSync(twin);
    expect(await check()).toEqual({ rows: both, merges: both });

    // On a branch that exists, which names both, they are told apart the same way.
    git(f.sandbox, f.product, "branch", "feature/by-hand"); git(f.sandbox, f.product, "push", "-q", "origin", "feature/by-hand");
    const begin = async (from: "new" | "existing", featureBranch: string) => { expect(await api(address, token, "POST", "/api/settings", { featureBranch, start: { from, bringUpToDate: false } })).toMatchObject({ status: 200 }); };
    await begin("existing", "feature/by-hand");
    expect(await check()).toEqual({ rows: both, merges: both });
    expect(await line()).toBe("2 into develop, 1 into main");
    const chosen = (await snapshotOf(address, token)).repositories.find((row) => row.label === "acme-labs/billing")!.name;
    const choose = async (base: string) => { expect(await api(address, token, "POST", "/api/settings", { bases: { [chosen]: base } })).toMatchObject({ status: 200 }); await checksSettled(address, token); };
    await choose("develop");
    expect(await line()).toBe("All 3 merge into develop");
    await choose("main");
    expect(await check()).toEqual({ rows: both, merges: both });

    // Opened again once the checkout's plan names only one of them, its base branch is still the one chosen, before the branch is read too.
    kiln.signals.emit("SIGINT");
    await kiln.done;
    git(f.sandbox, f.product, "revert", "--no-edit", "HEAD"); git(f.sandbox, f.product, "push", "-q", "origin", "develop");
    kiln = startKiln(f); address = await kiln.address; token = await tokenOf(address);
    expect((await shown()).merges[1]![1]).toBe("main");
    expect(await check()).toEqual({ rows: both, merges: both });
    // With neither plan to read, what the branch's own named stays, not the checkout's one repository.
    writeFileSync(twin, readFileSync(join(f.product, `docs/prds/${FOLDER}`, "phase-1-return-intake.md")));
    const origin = git(f.sandbox, f.product, "remote", "get-url", "origin").trim();
    git(f.sandbox, f.product, "remote", "set-url", "origin", join(f.sandbox.root, "gone.git"));
    expect((await check()).merges).toEqual(both);
    git(f.sandbox, f.product, "remote", "set-url", "origin", origin); rmSync(twin);
    await begin("new", "feature/afresh");
    expect(await check()).toEqual({ rows: alone, merges: alone });
    kiln.signals.emit("SIGINT");
    await kiln.done;
  }, 90_000);

  it("labels a plan folder name by the repository its folder reaches, and the PRD's repository in the header and the clean check (AC-FOLDER-02)", async () => {
    const f = createFeature(
      { "phase-1-return-intake.md": "**Repositories:** acme-labs/admin, other/product", "phase-3-returns-dashboard.md": "**Repositories:** admin" },
      // `admin` beside the PRD's repository is acme/admin; acme-labs/admin, first in plan order, shares its short name.
      { "acme/admin": "home/code/acme/admin", "acme-labs/admin": "home/code/acme-labs/admin", "other/product": "home/code/other/product" },
    );
    const kiln = startKiln(f);
    const address = await kiln.address;
    const snapshot = await snapshotOf(address, await tokenOf(address));
    const phases = snapshot.documents!.plan!.phases;
    expect(phases.find((phase) => phase.id === "1")!.repositories).toEqual(["acme-labs/admin", "other/product"]);
    expect(phases.find((phase) => phase.id === "3")!.repositories).toEqual(["acme/admin"]);
    // The PRD's repository shares its short name with other/product, so it is shown by its address path.
    expect(snapshot.feature).toMatchObject({ repositoryName: "product", repositoryLabel: "acme/product" });
    expect(snapshot.documents!.checks.map((check) => check.name)).toContain("This PRD’s documents are committed");
    kiln.signals.emit("SIGINT");
    await kiln.done;
  }, 90_000);

  it("shows a repository added after Start by its whole path in the line that adds it, once another has its short name (AC-FOLDER-02)", async () => {
    const f = createFeature({ "phase-1-return-intake.md": "**Repositories:** acme/admin" }, { "acme/admin": "home/code/acme/admin", "acme-labs/admin": "home/code/acme-labs/admin" });
    // Phase 1's session names acme-labs/admin for phase 2, so Kiln adds it before 2b's session.
    const phase2 = `docs/prds/${FOLDER}/phase-2-refunds.md`;
    const [title, ...rest] = prdDirectoryFiles()["phase-2-refunds.md"]!.split("\n");
    writeFileSync(f.env.KILN_STANDIN_SCENARIO!, JSON.stringify({ sessions: [
      { actions: [{ write: { repository: "product", path: phase2, content: [title, "", "**Repositories:** acme-labs/admin", ...rest].join("\n") } }, { close: true }, { commit: "docs: close the phase", repository: "product" }, { push: true, repository: "product" }, { result: "Phase 1 landed." }] },
      { actions: [{ result: "Stopping here." }] },
    ] }));
    const kiln = startKiln(f);
    const address = await kiln.address;
    const token = await tokenOf(address);
    expect((await snapshotOf(address, token)).repositories.map((row) => row.label)).toEqual(["product", "admin"]);
    expect(await api(address, token, "POST", "/api/start", { refinementConfirmed: true })).toEqual({ status: 200, body: { ok: true } });
    await waitFor(() => existsSync(`${f.env.KILN_STANDIN_SCENARIO}.calls.jsonl`) && readJsonLines(`${f.env.KILN_STANDIN_SCENARIO}.calls.jsonl`).length === 2, 60_000);
    expect(recordOf(f).repositories.find((entry) => entry.github === "acme-labs/admin")).toMatchObject({ kind: "added", addedInPhase: "2b" });
    const lines = kiln.lines();
    expect(lines).toContainEqual(expect.stringMatching(/ 2b +Store credit +added acme-labs\/admin$/));
    expect(lines.some((line) => / added (admin|acme-labs\+admin)$/.test(line))).toBe(false);
    // From then on the one set up as admin is shown as acme/admin too.
    expect((await snapshotOf(address, token)).repositories.map((row) => row.label)).toEqual(["product", "acme/admin", "acme-labs/admin"]);
    kiln.signals.emit("SIGINT");
    await kiln.done;
  }, 90_000);

  it("reports a folder-named repository gone from beside the PRD's repository on Documents found after a reset, with no search or question (AC-FIND-04)", async () => {
    const f = createFeature({ "phase-3-returns-dashboard.md": "**Repositories:** billing" }, { "acme/billing": "home/code/acme/billing" });
    writeFileSync(f.env.KILN_STANDIN_SCENARIO!, JSON.stringify({ sessions: [{ actions: [{ result: "Waiting for a decision." }] }] }));
    const kiln = startKiln(f);
    const address = await kiln.address;
    const token = await tokenOf(address);
    await waitFor(async () => { const now = await snapshotOf(address, token); return now.settings.baseCheck !== "checking" && now.repositories.every((row) => row.baseCheck !== "checking"); });
    expect(await api(address, token, "POST", "/api/start", { refinementConfirmed: true })).toEqual({ status: 200, body: { ok: true } });
    await waitFor(async () => (await snapshotOf(address, token)).reset?.available === true, 60_000);
    // The folder goes, and a checkout of the same repository the search would find is elsewhere.
    rmSync(join(f.home, "code", "acme", "billing"), { recursive: true, force: true });
    createRepository(f.sandbox, "home/code/archive/billing", "git@github.com:acme/billing.git");
    const before = await snapshotOf(address, token);
    const reset = await fetch(`${new URL(address).origin}/api/reset`, { method: "POST", headers: { "X-Kiln-Token": token, Origin: new URL(address).origin, "X-Kiln-Status": before.controlToken!, "X-Kiln-Command-Id": "reset-find-04" } });
    expect(reset.status, await reset.clone().text()).toBe(200);
    await checksSettled(address, token);
    // The page still open has its row, count, link and place in the merge questions at once (Kiln Start the Build Repositories AC-SAME-01, AC-MERGE-01).
    const open = await snapshotOf(address, token);
    expect(open.repositories.map((row) => row.needs?.map((need) => need.kind))).toEqual([[], ["other"]]);
    expect(open.start!.repositories!.line).toBe("2, and 1 needs an answer");
    expect(open.start!.holds.filter((one) => one.text.includes("names billing"))).toMatchObject([{ repository: "billing" }]);
    expect(open.settingsRows.mergeBranches.map((one) => one.label)).toContain("billing");
    await connectOnce(address, token);
    await waitFor(async () => (await snapshotOf(address, token)).documents?.checksFailed === true, 30_000);
    const snapshot = await snapshotOf(address, token);
    expect(snapshot.feature.state).toBe("not_started");
    expect(snapshot.documents!.checks.filter((check) => !check.passed).map((check) => check.name)).toEqual([`phase-3-returns-dashboard.md names billing, which isn’t in ${displayPath(join(f.home, "code", "acme"))}/.`]);
    expect(snapshot.documents!.checks.some((check) => check.locate || / to locate$/.test(check.name))).toBe(false);
    expect(snapshot.repositories.some((row) => row.question !== undefined || row.checkoutFolder === displayPath(join(f.home, "code", "archive", "billing")))).toBe(false);
    expect(snapshot.settings.startBlockedBy).toBe("Fix what failed, then press Check again.");
    // The questions that let Kiln merge name it all the same (Kiln Follow Your Run UI AC-SETTINGS-04).
    expect(snapshot.settingsRows.mergeBranches.map((one) => one.label)).toContain("billing");
    expect(snapshot.start!.holds.filter(one => one.text.includes("names billing"))).toMatchObject([{ repository: "billing" }]);
    // The start card says which check failed (Kiln Follow Your Run UI AC-START-07).
    expect(snapshot.settings.startCheckFailures).toEqual([expect.stringMatching(/^phase-3-returns-dashboard\.md names billing, which isn’t in /)]);
    kiln.signals.emit("SIGINT");
    await kiln.done;
  }, 120_000);

  it("reports another start check that fails as today, and asks only once it passes (AC-ASK-01)", async () => {
    const f = createFeature({ "phase-3-returns-dashboard.md": "**Repositories:** acme-labs/storefront" }, { "acme-labs/storefront": "volumes/work/storefront" });
    writeFileSync(join(f.product, `docs/prds/${FOLDER}`, "notes.md"), "work in progress\n");
    const kiln = startKiln(f);
    expect(await kiln.done).toBe(1);
    expect(kiln.lines().some((line) => line.includes("has uncommitted changes in 1 file: notes.md"))).toBe(true);
    expect(kiln.lines().join("\n")).not.toContain("to locate");
    // Once the other check passes, Kiln asks.
    const { rmSync } = await import("node:fs");
    rmSync(join(f.product, `docs/prds/${FOLDER}`, "notes.md"));
    const again = startKiln(f);
    await again.address;
    await waitFor(() => again.lines().length >= 1);
    expect(again.lines()[0]).toMatch(/ {2}· {2}1 repository to locate$/);
    again.signals.emit("SIGINT");
    await again.done;
  });

  it("on a page a reset built, reports a failing start check and asks only once a reload finds it passing (AC-ASK-01)", async () => {
    const f = createFeature({ "phase-3-returns-dashboard.md": "**Repositories:** acme-labs/storefront" }, { "acme-labs/storefront": "volumes/work/storefront" });
    writeFileSync(f.env.KILN_STANDIN_SCENARIO!, JSON.stringify({ sessions: [{ actions: [{ result: "Waiting for a decision." }] }] }));
    const storefront = join(f.sandbox.root, "volumes", "work", "storefront");
    const kiln = startKiln(f);
    const address = await kiln.address;
    const token = await tokenOf(address);
    expect(await api(address, token, "POST", "/api/repository-location", { repository: "acme-labs/storefront", folder: storefront })).toMatchObject({ status: 200 });
    await checksSettled(address, token);
    expect(await api(address, token, "POST", "/api/start", { refinementConfirmed: true })).toEqual({ status: 200, body: { ok: true } });
    await waitFor(async () => (await snapshotOf(address, token)).reset?.available === true, 60_000);

    // Another start check fails after the reset: an uncommitted file in the PRD's checkout.
    writeFileSync(join(f.product, `docs/prds/${FOLDER}`, "notes.md"), "work in progress\n");
    const before = await snapshotOf(address, token);
    const reset = await fetch(`${new URL(address).origin}/api/reset`, { method: "POST", headers: { "X-Kiln-Token": token, Origin: new URL(address).origin, "X-Kiln-Status": before.controlToken!, "X-Kiln-Command-Id": "reset-ask-01" } });
    expect(reset.status, await reset.clone().text()).toBe(200);
    // Change, which would ask again, waits for the failed check too.
    expect((await snapshotOf(address, token)).repositories.find((row) => row.name === "storefront")).toMatchObject({ located: "answer" });
    expect(await api(address, token, "POST", "/api/repository-location/change", { repository: "acme-labs/storefront" })).toEqual({ status: 409, body: { ok: false, reason: "Fix what failed, then press Check again." } });

    // Kiln no longer remembers the answer, so a reload's checks would ask; the failed check still holds the question.
    // The reset's own check found the repository by that answer: it is let finish first, so the reload starts a check that reads without it.
    await checksSettled(address, token);
    forgetLocation(f.env, "acme-labs/storefront");
    await connectOnce(address, token);
    await waitFor(async () => (await snapshotOf(address, token)).repositories.find((row) => row.name === "storefront")!.checkoutFolder === undefined, 30_000);

    // The failed check is reported, and the question about the repository waits.
    await checksSettled(address, token);
    let snapshot = await snapshotOf(address, token);
    expect(snapshot.feature.state).toBe("not_started");
    expect(snapshot.documents!.checksFailed).toBe(true);
    expect(snapshot.documents!.checks.some((check) => !check.passed && check.name.includes("notes.md"))).toBe(true);
    expect(snapshot.documents!.checks.some((check) => check.locate || / to locate$/.test(check.name))).toBe(false);
    expect(snapshot.repositories.find((row) => row.name === "storefront")).toMatchObject({ addressPath: "acme-labs/storefront" });
    expect(snapshot.repositories.some((row) => row.question !== undefined)).toBe(false);
    // It still counts on the card, whose link leads to a row that says when Kiln asks (Kiln Start the Build Repositories AC-SAME-01).
    expect(snapshot.start!.repositories).toEqual({ line: "2, and Kiln can’t find 1 of them", checking: false });
    expect(snapshot.start!.holds).toContainEqual(expect.objectContaining({ repository: "storefront", text: "Tell Kiln where acme-labs/storefront is, or clone it." }));
    expect(snapshot.repositories.find((row) => row.name === "storefront")!.needs).toMatchObject([{ kind: "where", detail: "Kiln asks where its checkout is once the start checks pass." }]);
    expect(snapshot.settings.startBlockedBy).toBe("Fix what failed, then press Check again.");
    expect(snapshot.settings.startCheckFailures).toEqual([expect.stringContaining("notes.md")]);
    // An answer waits too.
    expect(await api(address, token, "POST", "/api/repository-location", { repository: "acme-labs/storefront", folder: storefront })).toEqual({ status: 409, body: { ok: false, reason: "Fix what failed, then press Check again." } });
    expect(readRememberedLocation(f.env, "acme-labs/storefront")).toEqual({ kind: "none" });

    // Fixed, a reload finds every check passing, and the row asks.
    await checksSettled(address, token);
    rmSync(join(f.product, `docs/prds/${FOLDER}`, "notes.md"));
    await connectOnce(address, token);
    await checksSettled(address, token);
    await waitFor(async () => (await snapshotOf(address, token)).documents!.checksFailed === undefined, 30_000);
    snapshot = await snapshotOf(address, token);
    expect(snapshot.documents!.checks.filter((check) => !check.passed)).toEqual([]);
    expect(snapshot.repositories.find((row) => row.name === "storefront")!.question).toMatchObject({ kind: "where", repository: "acme-labs/storefront" });
    expect(snapshot.documents!.checks.find((check) => check.locate)).toEqual({ name: "1 repository to locate", passed: true, locate: true });
    expect(snapshot.settings.startBlockedBy).toBe("Tell Kiln where acme-labs/storefront is to start.");
    expect(await api(address, token, "POST", "/api/repository-location", { repository: "acme-labs/storefront", folder: storefront })).toMatchObject({ status: 200 });
    kiln.signals.emit("SIGINT");
    await kiln.done;
    // The answer's checks were still reading the branch's pull request when Kiln stopped: no gh starts once Kiln has exited.
    const ghCalls = () => readJsonLines(join(f.sandbox.root, "gh-state.json.calls.jsonl")).length;
    const atExit = ghCalls();
    await new Promise((resolve) => setTimeout(resolve, 1000));
    expect(ghCalls()).toBe(atExit);
  }, 120_000);

  it("asks about two repositories at once and keeps Start unavailable until both are answered (AC-ASK-01)", async () => {
    const f = createFeature(
      { "phase-3-returns-dashboard.md": "**Repositories:** acme-labs/storefront, acme-labs/ledger" },
      { "acme-labs/storefront": "volumes/work/storefront", "acme-labs/ledger": "volumes/work/ledger" },
    );
    const storefront = join(f.sandbox.root, "volumes", "work", "storefront");
    const ledger = join(f.sandbox.root, "volumes", "work", "ledger");
    const kiln = startKiln(f);
    const address = await kiln.address;
    const token = await tokenOf(address);
    await waitFor(() => kiln.lines().length >= 2);
    expect(kiln.lines()[0]).toBe("Customer returns  ·  PRD, technical design, assumptions, 5 phase docs, 3 repositories  ·  2 repositories to locate");
    expect(kiln.lines()[1]).toBe(`● Opened ${address}. Tell Kiln where 2 repositories are there, then review it and press Start the build.`);
    let snapshot = await snapshotOf(address, token);
    expect(snapshot.repositories.map((row) => [row.addressPath, row.question?.kind])).toEqual([["acme/product", undefined], ["acme-labs/storefront", "where"], ["acme-labs/ledger", "where"]]);
    expect(snapshot.documents!.checks.find((check) => check.locate)).toEqual({ name: "2 repositories to locate", passed: true, locate: true });
    expect(snapshot.settings.startBlockedBy).toBe("Tell Kiln where 2 repositories are to start.");
    expect(await api(address, token, "POST", "/api/start", { refinementConfirmed: true })).toEqual({ status: 409, body: { ok: false, reason: "Tell Kiln where 2 repositories are to start." } });

    // One answered: Start still waits, now on the other.
    expect(await api(address, token, "POST", "/api/repository-location", { repository: "acme-labs/storefront", folder: storefront })).toMatchObject({ status: 200 });
    snapshot = await snapshotOf(address, token);
    expect(snapshot.documents!.checks.find((check) => check.locate)).toEqual({ name: "1 repository to locate", passed: true, locate: true });
    expect(snapshot.settings.startBlockedBy).toBe("Tell Kiln where acme-labs/ledger is to start.");
    expect(await api(address, token, "POST", "/api/start", { refinementConfirmed: true })).toEqual({ status: 409, body: { ok: false, reason: "Tell Kiln where acme-labs/ledger is to start." } });

    // Both answered: Start goes.
    expect(await api(address, token, "POST", "/api/repository-location", { repository: "acme-labs/ledger", folder: ledger })).toMatchObject({ status: 200 });
    snapshot = await snapshotOf(address, token);
    expect(snapshot.settings.startBlockedBy).toBeUndefined();
    expect(snapshot.documents!.checks.some((check) => check.locate)).toBe(false);
    await waitFor(async () => { const now = await snapshotOf(address, token); return now.settings.baseCheck !== "checking" && now.repositories.every((row) => row.baseCheck !== "checking"); });
    expect(await api(address, token, "POST", "/api/start", { refinementConfirmed: true })).toEqual({ status: 200, body: { ok: true } });
    kiln.signals.emit("SIGINT");
    await kiln.done;
  }, 90_000);

  it("takes a listed checkout picked on the page, as the snapshot gives its folder, and sets that checkout up (AC-ASK-02)", async () => {
    const f = createFeature({ "phase-3-returns-dashboard.md": "**Repositories:** acme-labs/storefront" }, { "acme-labs/storefront": "home/code/acme-labs/storefront" });
    const archive = join(f.home, "code", "archive", "storefront");
    git(f.sandbox, f.sandbox.root, "clone", "-q", join(f.home, "code", "acme-labs", "storefront"), archive);
    git(f.sandbox, archive, "remote", "set-url", "origin", "git@github.com:acme-labs/storefront.git");
    const kiln = startKiln(f);
    const address = await kiln.address;
    const token = await tokenOf(address);
    const question = (await snapshotOf(address, token)).repositories.find((row) => row.question)!.question!;
    expect(question).toMatchObject({ kind: "which", found: 2 });
    // AC-ASK-01: while the row asks which, Start stays unavailable and says why.
    expect((await snapshotOf(address, token)).settings.startBlockedBy).toBe("Tell Kiln which checkout of acme-labs/storefront to use to start.");
    expect(await api(address, token, "POST", "/api/start", { refinementConfirmed: true })).toEqual({ status: 409, body: { ok: false, reason: "Tell Kiln which checkout of acme-labs/storefront to use to start." } });
    const picked = question.checkouts.find((one) => one.folder === displayPath(archive))!;
    expect(picked.pickable).toBe(true);
    expect(await api(address, token, "POST", "/api/repository-location", { repository: question.repository, folder: picked.folder })).toMatchObject({ status: 200 });
    const snapshot = await snapshotOf(address, token);
    expect(snapshot.repositories.find((row) => row.name === "storefront")).toMatchObject({ located: "answer", checkoutFolder: displayPath(archive) });
    await waitFor(async () => { const now = await snapshotOf(address, token); return now.settings.baseCheck !== "checking" && now.repositories.every((row) => row.baseCheck !== "checking"); });
    expect(await api(address, token, "POST", "/api/start", { refinementConfirmed: true })).toEqual({ status: 200, body: { ok: true } });
    await waitFor(() => recordOf(f).setupCompletedAt !== undefined);
    expect(recordOf(f).repositories.find((entry) => entry.name === "storefront")?.mainCheckoutPath).toBe(archive);
    kiln.signals.emit("SIGINT");
    await kiln.done;
  }, 90_000);

  it("refuses a plan that names a repository by a full remote address or another host, naming the file (AC-NAME-01)", async () => {
    const f = createFeature({ "phase-1-return-intake.md": "**Repositories:** git@github.com:acme/returns-api.git", "phase-3-returns-dashboard.md": "**Repositories:** git.example.com:acme-labs/storefront" }, {});
    const kiln = startKiln(f);
    expect(await kiln.done).toBe(1);
    expect(kiln.lines()).toContain("    phase-1-return-intake.md names git@github.com:acme/returns-api.git, a full remote address. Name the repository by the path in it, acme/returns-api.");
    expect(kiln.lines()).toContain("    phase-3-returns-dashboard.md names git.example.com:acme-labs/storefront. Kiln delivers only to GitHub, so it can’t deliver a repository on git.example.com.");
  });
});
