// Which Kiln takes over a home screen, and what `kiln` says about one it opens (Kiln One Home Screen
// AC-ONE-02, AC-ONE-05; technical design "The Home's Lock Records Its Build", "The New Kiln").

import { expect, it } from "vitest";
import { createServer, type Server } from "node:http";
import { askToHandOver, holderLine, isNewerBuild, keepsRunningText, parseProcessPlace, processPlace, tmuxPane, waitForEnd, type KilnBuild } from "./hand-over.js";
import type { InstanceLockContent } from "../state/instance-lock.js";

const dev = (version: string, builtAt: string, commit = "70282d01"): KilnBuild => ({ version, build: { kind: "development", builtAt, commit } });
const release = (version: string): KilnBuild => ({ version, build: { kind: "release" } });

it("counts a higher version, or the same version built later from development, as newer, and nothing else", () => {
  expect(isNewerBuild(release("1.6.0"), release("1.5.9"))).toBe(true);
  expect(isNewerBuild(release("1.10.0"), release("1.9.0"))).toBe(true);
  expect(isNewerBuild(release("2.0.0"), dev("1.9.9", "2026-12-20T00:00:00Z"))).toBe(true);
  expect(isNewerBuild(release("1.5.9"), release("1.6.0"))).toBe(false);
  expect(isNewerBuild(release("1.5.1"), release("1.5.1"))).toBe(false);
  expect(isNewerBuild(dev("1.5.1", "2026-12-10T03:33:00Z"), dev("1.5.1", "2026-12-08T21:59:00Z"))).toBe(true);
  expect(isNewerBuild(dev("1.5.1", "2026-12-08T21:59:00Z"), dev("1.5.1", "2026-12-10T03:33:00Z"))).toBe(false);
  expect(isNewerBuild(dev("1.5.1", "2026-12-08T21:59:00Z"), dev("1.5.1", "2026-12-08T21:59:00Z"))).toBe(false);
  // A release and a development build of one version, or a build run from source, never take a home screen from each other.
  expect(isNewerBuild(dev("1.5.1", "2026-12-10T03:33:00Z"), release("1.5.1"))).toBe(false);
  expect(isNewerBuild(release("1.5.1"), dev("1.5.1", "2026-12-08T21:59:00Z"))).toBe(false);
  expect(isNewerBuild({ version: "1.5.1" }, dev("1.5.1", "2026-12-08T21:59:00Z"))).toBe(false);
  expect(isNewerBuild(release("1.6.0-beta.1"), release("1.5.0"))).toBe(false);
});

it("reads when a process started and its terminal from ps, in every elapsed-time form", () => {
  const now = new Date("2026-12-11T13:42:22Z");
  expect(parseProcessPlace("2-00:01:11 pts/29\n", now)).toEqual({ startedAt: new Date("2026-12-09T13:41:11Z"), terminal: "pts/29" });
  expect(parseProcessPlace("  01:02:03 ttys003", now)).toEqual({ startedAt: new Date("2026-12-11T12:40:19Z"), terminal: "ttys003" });
  expect(parseProcessPlace("05:02 ??", now)).toEqual({ startedAt: new Date("2026-12-11T13:37:20Z") });
  expect(parseProcessPlace("00:07 ?", now)).toEqual({ startedAt: new Date("2026-12-11T13:42:15Z") });
  expect(parseProcessPlace("", now)).toEqual({});
});

it("finds the tmux session and pane a terminal belongs to", () => {
  const listing = "/dev/pts/2 94207:1.1\n/dev/pts/29 returns-kiln:1.1\n/dev/pts/290 other:2.1\n";
  expect(tmuxPane(listing, "pts/29")).toBe("returns-kiln:1.1");
  expect(tmuxPane(listing, "pts/3")).toBeUndefined();
  expect(tmuxPane("", "pts/29")).toBeUndefined();
});

it("reads this process's own place from ps", async () => {
  const place = await processPlace(process.pid);
  if (process.platform === "win32") { expect(place).toEqual({}); return; }
  expect(place.startedAt!.getTime()).toBeLessThanOrEqual(Date.now());
  expect(Date.now() - place.startedAt!.getTime()).toBeLessThan(60 * 60 * 1000);
});

const holder = (extra: Partial<InstanceLockContent> = {}): InstanceLockContent => ({ pid: 41873, processStartTime: "276165814", port: 4913, ...extra });
const format = { locale: "en-US", timeZone: "America/New_York" };
const now = new Date("2026-12-11T13:30:00Z");
const startedAt = new Date("2026-12-10T13:41:11Z");

it("says which Kiln the running home screen is and where it runs, and how to get past one that can't hand over", () => {
  const recorded = holder({ home: { version: "1.5.1", build: { kind: "development", builtAt: "2026-12-08T21:59:00Z", commit: "70282d01" }, handsOver: 1 } });
  expect(holderLine(recorded, { startedAt, terminal: "pts/29" }, now, format)).toBe("It runs Kiln 1.5.1 · dev 70282d01 · built Dec 8, 4:59 PM EST, and started Dec 10, 8:41 AM EST in terminal pts/29 as process 41873.");
  expect(holderLine(recorded, { startedAt, terminal: "pts/29", tmux: "returns-kiln:1.1" }, now, format)).toBe("It runs Kiln 1.5.1 · dev 70282d01 · built Dec 8, 4:59 PM EST, and started Dec 10, 8:41 AM EST in terminal pts/29 (tmux returns-kiln:1.1) as process 41873.");
  expect(holderLine(holder({ home: { version: "1.5.2", build: { kind: "release" }, handsOver: 1 } }), {}, now, format)).toBe("It runs Kiln 1.5.2, and runs as process 41873.");
  // A home on Windows records its build but doesn't hand over.
  expect(holderLine(holder({ home: { version: "1.5.2", build: { kind: "release" }, handsOver: 0 } }), { startedAt }, now, format)).toBe("It runs Kiln 1.5.2, and started Dec 10, 8:41 AM EST as process 41873. A home screen on Windows doesn't hand over. To use this Kiln, use Exit Kiln there once nothing it started is working, then run kiln again.");
  expect(holderLine(holder(), { startedAt, terminal: "pts/29" }, now, format)).toBe("It started Dec 10, 8:41 AM EST in terminal pts/29 as process 41873, on a Kiln from before home screens could hand over. To use this Kiln, use Exit Kiln there once nothing it started is working, then run kiln again.");
  // A record this Kiln can't read is a home that doesn't hand over.
  expect(holderLine(holder({ home: { version: "1.5.1" } as never }), {}, now, format)).toMatch(/^It runs as process 41873, on a Kiln from before home screens could hand over\./);
  expect(holderLine(holder(), { startedAt: new Date("2025-12-10T13:41:11Z") }, now, format)).toMatch(/^It started Dec 10, 2025, 8:41 AM EST as process/);
});

it("names the runs that keep running", () => {
  expect(keepsRunningText([])).toBe("");
  expect(keepsRunningText(["Customer returns"])).toBe("Customer returns keeps running");
  expect(keepsRunningText(["A", "B", "C"])).toBe("A, B and C keep running");
});

const ASK = { by: "1.6.0", pid: 42, from: { pid: 7, processStartTime: "276165814" } };

/** A local server standing in for an older home's hand-over route. */
async function homeAnswering(status: number, body: unknown): Promise<{ port: number; server: Server; seen: { headers: Record<string, unknown>; body: string }[] }> {
  const seen: { headers: Record<string, unknown>; body: string }[] = [];
  const server = createServer((request, response) => {
    let text = "";
    request.on("data", chunk => (text += chunk));
    request.on("end", () => { seen.push({ headers: request.headers, body: text }); response.writeHead(status, { "Content-Type": "application/json" }); response.end(JSON.stringify(body)); });
  });
  await new Promise<void>(done => server.listen(0, "127.0.0.1", done));
  return { port: (server.address() as { port: number }).port, server, seen };
}

it("asks with the scope's token from the home's own origin, and reads each answer", async () => {
  const cases: [number, unknown, unknown][] = [
    [202, { ok: true, keepsRunning: ["Customer returns", 3] }, { kind: "accepted", keepsRunning: ["Customer returns"] }],
    [409, { code: "handing_over", to: 4242 }, { kind: "handing_over", to: 4242 }],
    [409, { code: "handing_over" }, { kind: "handing_over" }],
    [409, { code: "exit_waiting", reason: "waiting" }, { kind: "refused", code: "exit_waiting", reason: "waiting" }],
    [409, { code: "exiting" }, { kind: "refused", code: "exiting", reason: "" }],
    [403, { reason: "This request doesn't carry Kiln's token." }, { kind: "failed", reason: "it answered the request to hand over with 403: This request doesn't carry Kiln's token." }],
    [404, { reason: "No such API." }, { kind: "failed", reason: "it answered the request to hand over with 404: No such API." }],
  ];
  for (const [status, body, expected] of cases) {
    const home = await homeAnswering(status, body);
    try {
      expect(await askToHandOver(home.port, "secret", ASK)).toEqual(expected);
      expect(home.seen[0]!.headers["x-kiln-token"]).toBe("secret");
      expect(home.seen[0]!.headers.origin).toBe(`http://127.0.0.1:${home.port}`);
      expect(JSON.parse(home.seen[0]!.body)).toEqual(ASK);
    } finally { home.server.close(); }
  }
});

it("asks again while the home's server isn't listening yet, and gives up at its limit", async () => {
  const late = await homeAnswering(202, { ok: true, keepsRunning: [] });
  const port = late.port;
  await new Promise<void>(done => late.server.close(() => done()));
  // The home starts listening a moment after the request was first refused.
  setTimeout(() => late.server.listen(port, "127.0.0.1"), 300);
  try { expect(await askToHandOver(port, "secret", ASK)).toEqual({ kind: "accepted", keepsRunning: [] }); }
  finally { late.server.close(); }
  const began = Date.now();
  expect(await askToHandOver(port, "secret", ASK, 600)).toMatchObject({ kind: "failed", reason: expect.stringMatching(/^it didn't answer the request to hand over/) });
  expect(Date.now() - began).toBeGreaterThanOrEqual(400);
});

it("waits for the holder to end, and gives up after the limit", async () => {
  let checks = 0;
  expect(await waitForEnd(async () => ++checks < 3, 5_000)).toBe(true);
  expect(checks).toBe(3);
  const began = Date.now();
  expect(await waitForEnd(async () => true, 250)).toBe(false);
  expect(Date.now() - began).toBeGreaterThanOrEqual(250);
});
