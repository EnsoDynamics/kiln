// `kiln status` where Kiln can't check a home screen's process (Kiln Home Find Your Work AC-WHERE-03): a sandboxed macOS shell
// can't run `/bin/ps`, so the process check is made to fail here, the one boundary a test can't reach for real. The home screens
// are real HTTP servers with real lock and token files.

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, it, vi } from "vitest";

const check = vi.hoisted(() => ({ fails: true, start: undefined as string | undefined }));
vi.mock("../platform/process-start-time.js", async original => ({
  ...await original<typeof import("../platform/process-start-time.js")>(),
  processStartTime: async () => { if (check.fails) throw new Error("Process identity lookup failed: spawn /bin/ps EPERM"); return check.start; },
}));
const { homeScreens } = await import("./home-screens.js");

const servers: Server[] = [];
let root: string | undefined;
afterEach(() => {
  for (const server of servers.splice(0)) { server.closeAllConnections(); server.close(); }
  if (root) rmSync(root, { recursive: true, force: true });
  root = undefined;
  check.fails = true;
});

async function setUp() {
  root = mkdtempSync(join(tmpdir(), "kiln-home-screens-"));
  const env = { ...process.env, XDG_STATE_HOME: root };
  const { stateRoot } = await import("../state/state-files.js");
  const home = async (folder: string, answers: boolean) => {
    const directory = join(stateRoot(env), "home", folder);
    mkdirSync(directory, { recursive: true });
    writeFileSync(join(directory, "token"), "stand-in-token", { mode: 0o600 });
    let port: number;
    if (answers) {
      const server = createServer((request, response) => {
        const ok = request.headers["x-kiln-token"] === "stand-in-token";
        response.writeHead(ok ? 200 : 403, { "Content-Type": "application/json" });
        response.end(JSON.stringify(ok ? { scope: { kind: "repository", name: folder }, runsFrom: { path: `/work/${folder}`, startedAt: "2026-12-17T14:00:00.000Z" }, exit: { state: "open", token: "x", stops: folder === "acme-shop" ? [{ title: "Gift cards", kind: "waiting", doing: { text: "Waiting for usage" } }, { title: "Invoices", kind: "unconfirmed", doing: { text: "Checking session" } }] : [], keepsRunning: [] } } : { ok: false }));
      });
      servers.push(server);
      await new Promise<void>(done => server.listen(0, "127.0.0.1", done));
      port = (server.address() as { port: number }).port;
    } else {
      // A port nothing listens on: the server is opened and closed again.
      const server = createServer();
      await new Promise<void>(done => server.listen(0, "127.0.0.1", done));
      port = (server.address() as { port: number }).port;
      await new Promise<void>(done => server.close(() => done()));
    }
    writeFileSync(join(directory, "instance.lock"), JSON.stringify({ pid: 4242, processStartTime: "Thu Dec 17 14:00:00 2026", port }), { mode: 0o600 });
    return `http://127.0.0.1:${port}/home`;
  };
  return { env, home };
}

// Catches a home screen left out, with the inventory said to be complete, when `/bin/ps` can't run.
it("asks a home screen whose process Kiln can't check: one that answers is listed, one that doesn't is listed with why and makes the list incomplete", async () => {
  const { env, home } = await setUp();
  const answering = await home("acme-shop", true);
  const silent = await home("garden-planner", false);
  const { rows, errors } = await homeScreens(env, Date.now() + 15_000);
  expect(rows.find(one => one.address === answering)).toEqual({ name: "acme-shop", path: "/work/acme-shop", address: answering, pid: 4242, started_at: "2026-12-17T14:00:00.000Z", interrupts: [{ title: "Gift cards", doing: "Waiting for usage", since: null, unreadable: false, state: "waiting" }, { title: "Invoices", doing: "Checking session", since: null, unreadable: false, state: "unconfirmed" }], unknown_reason: null });
  const quiet = rows.find(one => one.address === silent);
  expect(quiet).toMatchObject({ name: null, path: null, pid: 4242, interrupts: null });
  expect(quiet!.unknown_reason).toContain("Kiln couldn't check whether its process is still running either (Process identity lookup failed: spawn /bin/ps EPERM).");
  expect(errors).toHaveLength(1);
  expect(errors[0]).toMatchObject({ code: "controller_unreachable" });
  expect(errors[0]!.message).toContain(`The home screen at ${silent} (process 4242) didn't answer`);
  expect(errors[0]!.message).toContain("Kiln couldn't check whether its process is still running either");
});

// Catches the fallback asking a home whose process the computer says has ended or was replaced.
it("still leaves out a home screen whose process the computer says has ended or is another process", async () => {
  const { env, home } = await setUp();
  await home("acme-shop", true);
  check.fails = false;
  check.start = undefined;
  expect(await homeScreens(env, Date.now() + 15_000)).toEqual({ rows: [], errors: [] });
  check.start = "Wed Dec 16 09:00:00 2026";
  expect(await homeScreens(env, Date.now() + 15_000)).toEqual({ rows: [], errors: [] });
  check.start = "Thu Dec 17 14:00:00 2026";
  expect((await homeScreens(env, Date.now() + 15_000)).rows).toHaveLength(1);
});
