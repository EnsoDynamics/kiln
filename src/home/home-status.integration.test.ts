// `kiln status` lists the running home screens (Kiln Home Find Your Work AC-WHERE-03; technical
// design "Verification", `kiln status`): two real home screens for different folders, asked from a
// third, in text and `--json`, and stand-ins for a home from before this change, one that hangs, one
// handing over and one whose token is gone. No paid calls.

import { spawn, type ChildProcess } from "node:child_process";
import { createHash } from "node:crypto";
import { createServer, type Server } from "node:http";
import { mkdirSync, writeFileSync } from "node:fs";
import { delimiter, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, expect, it } from "vitest";
import { landingSession, waitFor } from "../test-support/engine-harness.js";
import { prdDirectoryFiles } from "../test-support/fixture-documents.js";
import { commitFiles, createGithubOrigin, createRepository, createSandbox, git, installStandIns, type Sandbox } from "../test-support/git-repositories.js";
import { reservePort } from "../test-support/os-ports.js";
import { processStartTime } from "../platform/process-start-time.js";
import { prdStateDirectory, readJson, stateRoot, writeJsonAtomically } from "../state/state-files.js";
import { allLines } from "./place.js";
import type { HomeList } from "./home.js";
import { homeScreens, type HomeScreenRow } from "./home-screens.js";

const CLI = fileURLToPath(new URL("../../dist/cli.js", import.meta.url));
let sandbox: Sandbox | undefined;
const started: ChildProcess[] = [];
const pids: number[] = [];
const servers: Server[] = [];
const alive = (pid: number) => { try { process.kill(pid, 0); return true; } catch { return false; } };
afterEach(async () => {
  for (const server of servers.splice(0)) { server.closeAllConnections(); server.close(); }
  const live = [...started.filter(one => one.exitCode === null).map(one => one.pid!), ...pids];
  for (const pid of live) { try { process.kill(pid, "SIGTERM"); } catch { /* Already ended. */ } }
  const deadline = Date.now() + 20_000;
  while (live.some(alive) && Date.now() < deadline) await new Promise(resolve => setTimeout(resolve, 100));
  for (const pid of live) { try { process.kill(pid, "SIGKILL"); } catch { /* Already ended. */ } }
  started.length = 0; pids.length = 0;
  await sandbox?.cleanup(); sandbox = undefined;
});

function kiln(cwd: string, args: string[], env: NodeJS.ProcessEnv) {
  const child = spawn(process.execPath, [CLI, ...args], { cwd, env, stdio: ["ignore", "pipe", "pipe"] });
  started.push(child);
  let out = "";
  child.stdout!.setEncoding("utf8").on("data", (text: string) => (out += text));
  child.stderr!.setEncoding("utf8").on("data", (text: string) => (out += text));
  const exited = new Promise<number | null>(resolve => child.once("exit", code => resolve(code)));
  return { child, out: () => out, exited };
}

interface StatusAnswer { ok: boolean; inventory_complete: boolean; counts: Record<string, number>; runs: unknown[]; home_screens: HomeScreenRow[]; errors: { code: string; message: string }[] }

async function setUp() {
  sandbox = createSandbox();
  const bin = join(sandbox.root, "bin");
  installStandIns(bin);
  const release = join(sandbox.root, "release");
  const scenario = join(sandbox.root, "sessions.json");
  writeFileSync(scenario, JSON.stringify({ sessions: [{ actions: [{ waitForFile: release }, ...landingSession("src/intake.txt").actions] }] }));
  // Read at each use: creating an origin adds what reaches it to the sandbox's environment.
  const env = () => ({ ...sandbox!.env, GIT_OPTIONAL_LOCKS: "0", KILN_STANDIN_SCENARIO: scenario, KILN_STANDIN_GH_STATE: join(sandbox!.root, "gh-state.json"), KILN_NO_BROWSER: "1", PATH: [bin, sandbox!.env.PATH ?? process.env.PATH ?? ""].join(delimiter) });
  const elsewhere = join(sandbox.root, "elsewhere");
  mkdirSync(elsewhere);
  /** `kiln status` from a third folder, as text and as JSON. */
  const status = async () => {
    // The person's home folder is the sandbox here, so the lead shows each path under it with "~".
    const text = kiln(elsewhere, ["status"], { ...env(), HOME: sandbox!.root });
    const json = kiln(elsewhere, ["status", "--json"], { ...env(), HOME: sandbox!.root });
    const [textCode, jsonCode] = await Promise.all([text.exited, json.exited]);
    return { text: text.out(), textCode, jsonCode, json: JSON.parse(json.out()) as StatusAnswer };
  };
  /** A home screen for a new repository, started in it; `open` opens and starts a line in a Kiln the home starts. */
  const home = async (name: string) => {
    const origin = createGithubOrigin(sandbox!, "acme", name);
    const repo = createRepository(sandbox!, name, origin.url);
    commitFiles(sandbox!, repo, "docs/prds/customer-returns", prdDirectoryFiles());
    git(sandbox!, repo, "push", "-qu", "origin", "develop");
    const root = stateRoot(env());
    const homeDirectory = join(root, "home", createHash("sha256").update(repo).digest("hex").slice(0, 8));
    const runDirectory = prdStateDirectory(root, repo, name, "docs/prds/customer-returns");
    const [homePort, runPort] = await Promise.all([reservePort(), reservePort()]);
    const registry = join(root, "ports.json");
    const lastServedAt = new Date().toISOString();
    // Home and its run each get an OS-assigned port so neither can use another fixture's adjacent port.
    writeJsonAtomically(registry, { ...readJson<Record<string, unknown>>(registry), [homeDirectory]: { port: homePort, lastServedAt }, [runDirectory]: { port: runPort, lastServedAt } });
    const one = kiln(repo, [], { ...env(), KILN_PORT_RANGE: `${Math.min(homePort, runPort)}-${Math.max(homePort, runPort)}` });
    await waitFor(() => /is at (http:\S+\/home)/.test(one.out()), 30_000);
    const address = /is at (http:\S+\/home)/.exec(one.out())![1]!;
    const homeOrigin = new URL(address).origin;
    const token = /name="kiln-token" content="([^"]+)"/.exec(await (await fetch(address)).text())![1]!;
    const headers = { "X-Kiln-Token": token, Origin: homeOrigin, "Content-Type": "application/json" };
    const list = async () => await (await fetch(`${homeOrigin}/api/home/list`, { headers })).json() as HomeList;
    const startWorking = async (title: string) => {
      await waitFor(async () => allLines(await list()).some(item => item.title === title), 20_000);
      const item = allLines(await list()).find(line => line.title === title)!;
      const opened = await fetch(`${homeOrigin}/api/home/open`, { method: "POST", headers, body: JSON.stringify({ item: item.id }) });
      const openedRun = await opened.json() as { address: string; reason?: string };
      expect(opened.status, openedRun.reason).toBe(200);
      const runAddress = openedRun.address;
      expect(new URL(runAddress).port).toBe(String(runPort));
      const runOrigin = new URL(runAddress).origin;
      const runToken = /name="kiln-token" content="([^"]+)"/.exec(await (await fetch(runAddress)).text())![1]!;
      const runHeaders = { "X-Kiln-Token": runToken, Origin: runOrigin, "Content-Type": "application/json" };
      pids.push((await (await fetch(`${runOrigin}/api/control/v1/capabilities`, { headers: runHeaders })).json() as { instance: { pid: number } }).instance.pid);
      await waitFor(async () => (await (await fetch(`${runOrigin}/api/snapshot`, { headers: runHeaders })).json() as { home?: { startedHere?: boolean } }).home?.startedHere === true, 20_000);
      let answer = "";
      await waitFor(async () => {
        const response = await fetch(`${runOrigin}/api/start`, { method: "POST", headers: runHeaders, body: JSON.stringify({ refinementConfirmed: true }) });
        answer = await response.text();
        return response.status === 200;
      }, 30_000).catch(error => { throw new Error(answer, { cause: error }); });
      await waitFor(async () => (await list()).exit.stops.some(stop => stop.doing?.text === "Implementing phase 1" && !!stop.doing.since), 45_000);
    };
    return { repo, address, pid: one.child.pid!, startWorking, list };
  };
  /**
   * A stand-in home screen: a lock naming this live test process and a port it serves `handle` on, with a token beside it unless
   * `token` is false, as an older Kiln, a hung home or a home handing over leaves them.
   */
  const standIn = async (folder: string, handle: (respond: (status: number, body: unknown, type?: "text/plain") => void) => void, token = true) => {
    const directory = join(stateRoot(env()), "home", folder);
    mkdirSync(directory, { recursive: true });
    const server = createServer((_request, response) => handle((status, body, type) => {
      response.writeHead(status, { "Content-Type": type ?? "application/json" });
      response.end(type === "text/plain" ? String(body) : JSON.stringify(body));
    }));
    servers.push(server);
    await new Promise<void>(done => server.listen(0, "127.0.0.1", done));
    const port = (server.address() as { port: number }).port;
    if (token) writeFileSync(join(directory, "token"), "stand-in-token", { mode: 0o600 });
    writeFileSync(join(directory, "instance.lock"), JSON.stringify({ modelSettingsSchema: 3, pid: process.pid, processStartTime: await processStartTime(process.pid), port }), { mode: 0o600 });
    return { address: `http://127.0.0.1:${port}/home`, pid: process.pid };
  };
  return { status, home, standIn, env };
}

it("with no home screen running, leads with Home screens: none and keeps every key it had (AC-WHERE-03)", async () => {
  const s = await setUp();
  const answer = await s.status();
  expect(answer.text.startsWith("Home screens: none\n\nschema_version: 1\n")).toBe(true);
  expect(answer.text).toContain("\nhome_screens: none\n");
  expect([answer.textCode, answer.jsonCode]).toEqual([0, 0]);
  expect(answer.json).toMatchObject({ ok: true, inventory_complete: true, runs: [], home_screens: [], errors: [] });
  expect(Object.keys(answer.json)).toEqual(["schema_version", "ok", "observed_at", "collection_started_at", "inventory_complete", "counts", "runs", "home_screens", "errors"]);
}, 60_000);

it("lists two real home screens from a third folder, each with the runs a Ctrl+C there would interrupt, the same in text and JSON (AC-WHERE-03)", async () => {
  const s = await setUp();
  const beforeStart = Date.now();
  const acme = await s.home("acme-shop");
  const acmeUp = Date.now();
  const garden = await s.home("garden-planner");
  const gardenUp = Date.now();
  await acme.startWorking("Customer returns");
  const answer = await s.status();
  expect([answer.textCode, answer.jsonCode]).toEqual([0, 0]);
  const [first, second] = answer.json.home_screens;
  expect(answer.json.home_screens).toHaveLength(2);
  expect(first).toMatchObject({ name: "acme-shop", path: acme.repo, address: acme.address, pid: acme.pid, unknown_reason: null,
    interrupts: [{ title: "Customer returns", doing: "Implementing phase 1", unreadable: false }] });
  for (const at of [first!.started_at!, first!.interrupts![0]!.since!]) expect(Date.parse(at)).toBeGreaterThanOrEqual(Math.floor(beforeStart / 1000) * 1000);
  for (const at of [first!.started_at!, first!.interrupts![0]!.since!]) expect(Date.parse(at)).toBeLessThanOrEqual(Date.now());
  // Each home's start is its own, from before its address was served, not the time the list was asked for.
  expect(Date.parse(first!.started_at!)).toBeLessThanOrEqual(acmeUp);
  expect(Date.parse(second!.started_at!)).toBeGreaterThanOrEqual(Math.floor(acmeUp / 1000) * 1000);
  expect(Date.parse(second!.started_at!)).toBeLessThanOrEqual(gardenUp);
  expect(second).toMatchObject({ name: "garden-planner", path: garden.repo, address: garden.address, pid: garden.pid, interrupts: [], unknown_reason: null });
  expect(answer.json).toMatchObject({ ok: true, inventory_complete: true, errors: [] });
  // The text leads with the home screens in the terminal mockup's layout, the home folder as "~", then the dump it gave before.
  const lead = answer.text.slice(0, answer.text.indexOf("\n\nschema_version: 1"));
  expect(lead).toMatch(new RegExp(`^Home screens: 2\\n {2}~/acme-shop {8}started \\w{3} \\d+, \\d+:\\d\\d [AP]M \\S+ {3}${acme.address.replace(/\./g, "\\.")}\\n {4}working {3}Customer returns {3}Implementing phase 1\\n {2}~/garden-planner {3}started .+ {3}${garden.address.replace(/\./g, "\\.")}\\n {4}nothing it started is working$`));
  expect(answer.text).toMatch(/\nhome_screens: +- +name: acme-shop\n/);
}, 240_000);

it("lists a home from before this change with what it can tell, and one that hangs, hands over or lost its token with its address and why, making the inventory incomplete (AC-WHERE-03)", async () => {
  const s = await setUp();
  const older = await s.standIn("older", respond => respond(200, { scope: { kind: "repository", name: "old-shop" }, exit: { state: "open", token: "x", stops: [{ id: "old-shop:docs/prds/a", title: "Price updates", doing: { text: "Refining the design" } }], keepsRunning: [] } }));
  const hung = await s.standIn("hung", () => undefined);
  const leaving = await s.standIn("leaving", respond => respond(503, { ok: false, reason: "This home screen is handing over to a newer Kiln." }));
  const tokenless = await s.standIn("tokenless", respond => respond(200, {}), false);
  const before = await s.status();
  expect([before.textCode, before.jsonCode]).toEqual([4, 4]);
  const rows = before.json.home_screens;
  const row = (address: string) => rows.find(one => one.address === address);
  expect(row(older.address)).toMatchObject({ name: "old-shop", path: null, pid: older.pid, interrupts: [{ title: "Price updates", doing: "Refining the design", since: null, unreadable: false }], unknown_reason: "It runs a Kiln from before home screens said where they run from." });
  expect(row(older.address)!.started_at).not.toBeNull();
  expect(row(hung.address)).toEqual({ name: null, path: null, address: hung.address, pid: hung.pid, started_at: null, interrupts: null, unknown_reason: "it gave no answer in time." });
  expect(row(leaving.address)).toMatchObject({ name: null, interrupts: null, unknown_reason: "This home screen is handing over to a newer Kiln." });
  expect(row(tokenless.address)).toMatchObject({ name: null, interrupts: null, unknown_reason: "Kiln couldn't read its token" });
  expect(before.json).toMatchObject({ ok: false, inventory_complete: false, counts: { live_controllers: 0, working: 0, waiting: 0, needs_you: 0, paused: 0, stopped_unfinished: 0, unknown: 0 } });
  const codes = before.json.errors.map(one => one.code);
  expect(codes[0]).toBe("inventory_incomplete");
  expect(codes.filter(code => code === "controller_unreachable")).toHaveLength(2);
  expect(before.json.errors.find(one => one.code === "state_unavailable")!.message).toBe(`A home screen is running at ${tokenless.address} (process ${tokenless.pid}), but Kiln couldn't read its token.`);
  expect(before.json.errors.find(one => one.message.includes(hung.address))!.message).toContain(`(process ${hung.pid})`);
  // The text names each home that didn't answer by its address, process and why.
  expect(before.text).toContain(`  ${hung.address}   process ${hung.pid}   it gave no answer in time.`);
  // With no path known for any of them, the homes are ordered by address, so the older one's place depends on its port.
  expect(rows.map(one => one.address)).toEqual(rows.map(one => one.address).sort((a, b) => a.localeCompare(b)));
  expect(before.text).toMatch(/^Home screens: 4\n/);
  expect(before.text).toContain(`\n  unknown   started `);
  expect(before.text).toMatch(new RegExp(` {3}${older.address.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\n {4}working {3}Price updates {3}Refining the design\n`));
  // A home not asked before the inventory's deadline is unprobed, as a run is; the one whose token is gone is never asked.
  const late = await homeScreens(s.env(), Date.now() - 1);
  for (const address of [older.address, hung.address, leaving.address]) expect(late.rows.find(one => one.address === address)).toMatchObject({ name: null, interrupts: null, unknown_reason: "the inventory ran out of time before asking it." });
  expect(late.errors.map(one => one.code).sort()).toEqual(["inventory_incomplete", "inventory_incomplete", "inventory_incomplete", "state_unavailable"]);
}, 60_000);

it("keeps the name and process start of a home whose older list has no exit section (AC-WHERE-03)", async () => {
  const s = await setUp();
  const older = await s.standIn("before-exit", respond => respond(200, {
    scope: { kind: "repository", name: "pre-exit-shop", repositories: ["pre-exit-shop"], nothingFound: [] },
    counts: { needsYou: 0, working: 0 },
  }));
  const answer = await s.status();
  expect([answer.textCode, answer.jsonCode]).toEqual([0, 0]);
  expect(answer.json).toMatchObject({ ok: true, inventory_complete: true, errors: [] });
  expect(answer.json.home_screens).toEqual([{
    ...older, name: "pre-exit-shop", path: null,
    started_at: process.platform === "win32" ? null : expect.any(String),
    interrupts: null, unknown_reason: expect.stringContaining("before"),
  }]);
  if (process.platform !== "win32") {
    const processStartedAt = Date.now() - process.uptime() * 1000;
    expect(Math.abs(Date.parse(answer.json.home_screens[0]!.started_at!) - processStartedAt)).toBeLessThan(2_000);
  }
  const [heading, location, interrupt] = answer.text.split("\n");
  expect(heading).toBe("Home screens: 1");
  expect(location).toMatch(process.platform === "win32" ? /^ {2}unknown {3}started unknown {3}/ : /^ {2}unknown {3}started (?!unknown)/);
  expect(location).toContain(`   ${older.address}`);
  expect(interrupt).toBe("    what it started is unknown");
  expect(answer.text).toContain("name: pre-exit-shop");
}, 60_000);

it("reports each unreadable reply without losing the healthy home or its unreadable run in either status format (AC-WHERE-03)", async () => {
  const s = await setUp();
  const scope = { kind: "repository", name: "shop" };
  const runsFrom = { path: process.cwd(), startedAt: "2026-12-16T12:00:00.000Z" };
  const healthy = await s.standIn("healthy", respond => respond(200, {
    scope, runsFrom, exit: { stops: [{ id: "returns", title: "Customer returns", unreadable: true }] },
  }));
  const invalid = [
    ["null-body", 200, null],
    ["non-json", 200, "not a JSON answer", "text/plain"],
    ["null-refusal", 503, null],
    ["scope", 200, { scope: { name: 5 }, exit: { stops: [] } }],
    ["null-exit", 200, { scope, exit: null }],
    ["stops", 200, { scope, exit: { stops: {} } }],
    ["null-stop", 200, { scope, exit: { stops: [null] } }],
    ["title", 200, { scope, exit: { stops: [{ title: {} }] } }],
    ["doing", 200, { scope, exit: { stops: [{ title: "Returns", doing: { text: 5 } }] } }],
    ["runs-from", 200, { scope, exit: { stops: [] }, runsFrom: { ...runsFrom, path: null } }],
    ["date-only", 200, { scope, exit: { stops: [] }, runsFrom: { ...runsFrom, startedAt: "2026-12-16" } }],
    ["impossible-date", 200, { scope, exit: { stops: [] }, runsFrom: { ...runsFrom, startedAt: "2026-02-30T12:00:00.000Z" } }],
  ] as const;
  const broken = await Promise.all(invalid.map(([folder, status, body, type]) =>
    s.standIn(folder, respond => respond(status, body, type))));
  const answer = await s.status();
  expect([answer.textCode, answer.jsonCode]).toEqual([4, 4]);
  expect(answer.json).toMatchObject({ ok: false, inventory_complete: false, runs: [], counts: { live_controllers: 0, working: 0, unknown: 0 } });
  expect(answer.json.home_screens).toHaveLength(broken.length + 1);
  expect(answer.json.home_screens[0]).toEqual({
    ...healthy, name: scope.name, path: runsFrom.path, started_at: runsFrom.startedAt, unknown_reason: null,
    interrupts: [{ title: "Customer returns", doing: null, since: null, unreadable: true }],
  });
  expect(answer.text).toContain(healthy.address);
  expect(answer.text).toContain("    unknown   Customer returns   Kiln can't read its state");
  expect(answer.text).toContain("\ninventory_complete: false\n");
  expect(answer.json.errors.map(error => error.code)).toEqual(["inventory_incomplete", ...broken.map(() => "controller_unreachable")]);
  for (const [index, { address, pid }] of broken.entries()) {
    const reason = invalid[index]![1] === 503 ? "it refused the request (503)." : "its answer couldn't be read.";
    expect(answer.json.home_screens).toContainEqual({ address, pid, name: null, path: null, started_at: null, interrupts: null, unknown_reason: reason });
    expect(answer.json.errors).toContainEqual(expect.objectContaining({ code: "controller_unreachable", message: `The home screen at ${address} (process ${pid}) didn't answer: ${reason}` }));
    expect(answer.text).toContain(`  ${address}   process ${pid}   ${reason}`);
  }
}, 60_000);
