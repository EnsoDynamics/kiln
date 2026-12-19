// Kiln Update Notice: one Kiln process's update state, against real stand-ins for what it reaches. A loopback HTTP server
// answers as npm's registry and as Kiln's changelog, and an `npm` script on the PATH answers `npm root -g` with a temporary
// global folder and installs into it as `npm install -g` would, or fails as npm does when refused permission.
// AC-UPD-01, 02, 05, 06, 07, 11, 12, 13.

import { createHash } from "node:crypto";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync, realpathSync } from "node:fs";
import { createServer, type IncomingHttpHeaders, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { KilnUpdate, npmErrorLine, releaseHighlights } from "./kiln-update.js";
import { failureAdvice, keepsBuildingText, staysText } from "./kiln-update-text.js";

const CHANGELOG = `# Changelog

## [Unreleased]

### Highlights

- Something not released yet.

## [1.7.0] - 2026-12-18

### Highlights

- **Kiln** can update itself
  from the [home screen](https://example.com) with \`kiln\`.
- Parallel phases.

### Added

- Not a highlight.

## [1.6.2] - 2026-12-10

### Highlights

- A fix to the run page.

## [1.6.1] - 2026-12-01

### Highlights

- Already running this one.
`;

const NPM = `#!/bin/sh
echo "$@" >> "$KILN_TEST_NPM_LOG"
if [ "$1" = "root" ]; then echo "$KILN_TEST_GLOBAL"; exit 0; fi
if [ "$1" = "install" ]; then
  if [ -n "$KILN_TEST_NPM_REFUSE" ]; then
    echo "npm error code EACCES" >&2
    echo "npm error syscall mkdir" >&2
    echo "npm error path $KILN_TEST_GLOBAL/@ensodynamics" >&2
    echo "npm error Error: EACCES: permission denied, mkdir '$KILN_TEST_GLOBAL/@ensodynamics'" >&2
    exit 243
  fi
  version="\${3#@ensodynamics/kiln@}"
  printf '{"name":"@ensodynamics/kiln","version":"%s"}' "$version" > "$KILN_TEST_GLOBAL/@ensodynamics/kiln/package.json"
  exit 0
fi
exit 1
`;

let server: Server;
let base: string;
let registryLatest: string;
let changelogStatus: number;
let requests: { url: string | undefined; headers: IncomingHttpHeaders }[];
let folder: string;
let globalRoot: string;
let globalPackage: string;
let env: NodeJS.ProcessEnv;
let lines: string[];

beforeAll(async () => {
  server = createServer((request, response) => {
    requests.push({ url: request.url, headers: request.headers });
    if (request.url === "/changelog") return void response.writeHead(changelogStatus, { "Content-Type": "text/plain" }).end(CHANGELOG);
    response.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify({ name: "@ensodynamics/kiln", version: registryLatest }));
  });
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => new Promise<void>(resolve => { server.closeAllConnections(); server.close(() => resolve()); }));

beforeEach(() => {
  requests = []; lines = []; registryLatest = "1.7.0"; changelogStatus = 200;
  folder = realpathSync(mkdtempSync(join(tmpdir(), "kiln-update-")));
  globalRoot = join(folder, "global");
  globalPackage = join(globalRoot, "@ensodynamics", "kiln");
  mkdirSync(globalPackage, { recursive: true });
  writeFileSync(join(globalPackage, "package.json"), JSON.stringify({ name: "@ensodynamics/kiln", version: "1.6.1" }));
  const bin = join(folder, "bin");
  mkdirSync(bin);
  writeFileSync(join(bin, "npm"), NPM);
  chmodSync(join(bin, "npm"), 0o755);
  env = { PATH: `${bin}${delimiter}${process.env.PATH}`, XDG_STATE_HOME: join(folder, "state"), KILN_NPM_REGISTRY: base, KILN_CHANGELOG_URL: `${base}/changelog`, KILN_TEST_GLOBAL: globalRoot, KILN_TEST_NPM_LOG: join(folder, "npm.log") };
});
afterEach(() => rmSync(folder, { recursive: true, force: true }));

const at = () => new Date(2026, 11, 19, 11, 42);
function kilnUpdate(overrides: Partial<ConstructorParameters<typeof KilnUpdate>[0]> = {}): KilnUpdate {
  return new KilnUpdate({ version: "1.6.1", build: { kind: "release" }, env, where: "home", write: line => lines.push(line), packageRoot: globalPackage, now: at, ...overrides });
}
async function until(check: () => boolean): Promise<void> {
  for (let tries = 0; !check(); tries++) {
    if (tries > 200) throw new Error("timed out");
    await new Promise(resolve => setTimeout(resolve, 25));
  }
}

describe("releaseHighlights", () => {
  it("gives each release's highlights after the running one, newest first, with continuation lines joined (AC-UPD-05)", () => {
    expect(releaseHighlights(CHANGELOG, "1.6.1", "1.7.0")).toEqual([
      { version: "1.7.0", lines: ["Kiln can update itself from the home screen with kiln.", "Parallel phases."] },
      { version: "1.6.2", lines: ["A fix to the run page."] },
    ]);
  });

  it("is unreadable when no release in range has highlights", () => {
    expect(releaseHighlights("# Changelog\n\nnothing here", "1.6.1", "1.7.0")).toBe("unreadable");
  });
});

describe("npmErrorLine", () => {
  it("takes npm's Error line, else its first error line that isn't a labelled fact, else the last line (AC-UPD-11)", () => {
    expect(npmErrorLine("npm error code EACCES\nnpm error syscall mkdir\nnpm error Error: EACCES: permission denied, mkdir '/usr/local/lib'")).toBe("npm error EACCES: permission denied, mkdir '/usr/local/lib'");
    expect(npmErrorLine("npm error code E404\nnpm error 404 Not Found - GET https://registry.npmjs.org/@ensodynamics%2fkiln")).toBe("npm error 404 Not Found - GET https://registry.npmjs.org/@ensodynamics%2fkiln");
    expect(npmErrorLine("something odd\nlast words")).toBe("last words");
  });
});

describe("KilnUpdate", () => {
  it("prints the notice once per version, with the command and Update Kiln where it can install (AC-UPD-01, AC-UPD-02)", async () => {
    const update = kilnUpdate();
    await update.check();
    expect(lines).toEqual([`▲ Kiln 1.7.0 is out. You're on 1.6.1.\n  To update, run:  npm install -g @ensodynamics/kiln\n  Or press Update Kiln on the home screen. What's new: https://ensomethod.org/kiln/release-notes/`]);
    await update.check();
    expect(lines).toHaveLength(1);
    // A newer release found by a recheck is noticed, and reopens a strip folded away (AC-UPD-02, AC-UPD-06).
    update.later();
    registryLatest = "1.7.1";
    await update.check();
    expect(lines).toHaveLength(2);
    expect(update.view()).toMatchObject({ latest: "1.7.1", folded: false });
    // A recheck that can't reach npm leaves what is shown as it is (AC-UPD-12).
    env.KILN_NPM_REGISTRY = "http://127.0.0.1:1";
    await update.check();
    expect(update.view().latest).toBe("1.7.1");
    expect(lines).toHaveLength(2);
  });

  it("asks npm again on its own every recheck interval while it runs (AC-UPD-02, UPD-002)", async () => {
    const update = kilnUpdate({ recheckMs: 50 });
    update.start();
    try {
      await update.ready();
      expect(update.view().latest).toBe("1.7.0");
      registryLatest = "1.7.1";
      await until(() => update.view().latest === "1.7.1" && lines.length === 2);
      expect(lines[1]).toContain("▲ Kiln 1.7.1 is out.");
    } finally { update.stop(); }
  });

  it("says Update Kiln is on the run's page in a run's terminal notice (AC-UPD-01)", async () => {
    const update = kilnUpdate({ where: "run" });
    await update.check();
    expect(lines[0]).toMatch(/\n {2}Or press Update Kiln on the run's page\. What's new: https:\/\/ensomethod\.org\/kiln\/release-notes\/$/);
  });

  it("offers no Update Kiln, and leaves its sentence out, where Kiln wasn't installed with npm -g (UPD-001)", async () => {
    const checkout = join(folder, "checkout");
    mkdirSync(checkout);
    const update = kilnUpdate({ packageRoot: checkout, where: "run" });
    await update.check();
    expect(lines[0]).not.toContain("Update Kiln");
    expect(update.view()).toMatchObject({ canUpdate: false, latest: "1.7.0" });
    expect(update.update()).toMatchObject({ ok: false });
  });

  it("offers Update Kiln to a Kiln running from the launcher's copy of npm's global package (AC-UPG-01)", async () => {
    const hash = createHash("sha256").update(globalPackage).digest("hex").slice(0, 8);
    const copy = join(folder, "state", "kiln-installs", `1.6.1-${hash}`);
    mkdirSync(copy, { recursive: true });
    const update = kilnUpdate({ packageRoot: copy });
    await update.check();
    expect(update.view().canUpdate).toBe(true);
    // The launcher's copy of another install, such as a project's own node_modules, is not npm's global Kiln.
    const other = join(folder, "state", "kiln-installs", "1.6.1-0badc0de");
    mkdirSync(other, { recursive: true });
    const elsewhere = kilnUpdate({ packageRoot: other });
    await elsewhere.check();
    expect(elsewhere.view().canUpdate).toBe(false);
  });

  it("shows nothing for a development build, or when npm has nothing newer (AC-UPD-12)", async () => {
    const development = kilnUpdate({ build: { kind: "development", builtAt: "2026-12-19T00:00:00Z", commit: "abc1234" } });
    await development.check();
    expect(development.view().latest).toBeUndefined();
    registryLatest = "1.6.1";
    const current = kilnUpdate();
    await current.check();
    expect(current.view().latest).toBeUndefined();
    expect(lines).toEqual([]);
    expect(requests).toHaveLength(1);
  });

  it("reads what's new from the changelog, or says it couldn't (AC-UPD-05)", async () => {
    const update = kilnUpdate();
    await update.check();
    expect(update.view().highlights).toEqual(releaseHighlights(CHANGELOG, "1.6.1", "1.7.0"));
    changelogStatus = 404;
    const unread = kilnUpdate();
    await unread.check();
    expect(unread.view().highlights).toBe("unreadable");
  });

  it("asks npm and GitHub for nothing of the person's (AC-UPD-13)", async () => {
    await kilnUpdate().check();
    expect(requests.map(one => one.url)).toEqual(["/@ensodynamics/kiln/latest", "/changelog"]);
    for (const { headers } of requests) expect(Object.keys(headers).sort()).toEqual(expect.not.arrayContaining(["authorization", "cookie", "referer"]));
  });

  it("shows a later release after an update's own states, on the home and on a run's page (AC-UPD-02)", async () => {
    const home = kilnUpdate();
    home.updated("1.6.0", ["Gift card balance"]);
    home.close();
    const run = kilnUpdate({ where: "run" });
    run.onInstalled = async () => undefined;
    await run.check();
    run.update();
    await until(() => run.view().stage === "installed");
    registryLatest = "1.7.1";
    await home.check();
    await run.check();
    for (const update of [home, run]) expect(update.view()).toMatchObject({ stage: "idle", latest: "1.7.1", closed: false, folded: false });
    expect(home.view().finishing).toBeUndefined();
  });

  it("folds into the pill with Later and opens again with the pill (AC-UPD-06)", async () => {
    const update = kilnUpdate();
    await update.check();
    update.later();
    expect(update.view().folded).toBe(true);
    update.show();
    expect(update.view().folded).toBe(false);
  });

  it("installs the newer release with npm, saying so in the terminal, and hands the version on (AC-UPD-07)", async () => {
    const update = kilnUpdate();
    const installed: string[] = [];
    update.onInstalled = async version => { installed.push(version); };
    await update.check();
    lines = [];
    expect(update.update()).toEqual({ ok: true });
    expect(update.view()).toMatchObject({ stage: "installing", target: "1.7.0" });
    expect(update.update()).toMatchObject({ ok: false });
    await until(() => update.view().stage === "installed");
    expect(installed).toEqual(["1.7.0"]);
    expect(update.installedVersion()).toBe("1.7.0");
    expect(lines).toEqual(["11:42  Updating Kiln to 1.7.0, from the home screen…"]);
    // npm is asked exactly what `npm install -g` would be, and nothing of the person's (AC-UPD-13).
    expect(readFileSync(env.KILN_TEST_NPM_LOG!, "utf8").trim().split("\n")).toEqual(["root -g", "install -g @ensodynamics/kiln@1.7.0"]);
  });

  it("says why npm couldn't install, and what to run, when it is refused permission (AC-UPD-11)", async () => {
    env.KILN_TEST_NPM_REFUSE = "1";
    const update = kilnUpdate({ where: "run" });
    await update.check();
    lines = [];
    update.update();
    await until(() => update.view().stage === "failed");
    expect(update.view().failure).toEqual({ line: `npm error EACCES: permission denied, mkdir '${globalRoot}/@ensodynamics'`, permission: true });
    expect(lines).toEqual([
      "11:42  Updating Kiln to 1.7.0, from the run's page…",
      `11:42  ✗ npm couldn't install it: EACCES: permission denied, mkdir '${globalRoot}/@ensodynamics'`,
      "       Run it yourself:  npm install -g @ensodynamics/kiln  (with sudo in front if it asks for permission again)",
    ]);
    // On Windows the command is run from a terminal run as administrator.
    const windows = kilnUpdate({ where: "run", platform: "win32" });
    await windows.check();
    windows.update();
    await until(() => windows.view().stage === "failed");
    expect(lines.at(-1)).toBe("       Run it yourself:  npm install -g @ensodynamics/kiln  (from a terminal run as administrator)");
    expect(windows.view().windows).toBe(true);
    // Try Update Kiln again is the same press.
    delete env.KILN_TEST_NPM_REFUSE;
    expect(update.update()).toEqual({ ok: true });
    await until(() => update.view().stage === "installed");
  });
});

describe("the update's wording", () => {
  it("names the working runs, with the version only when it is known (AC-UPD-04)", () => {
    expect(keepsBuildingText([])).toBeUndefined();
    expect(keepsBuildingText(["Gift card balance"], "1.6.1")).toBe("Updating stops nothing. Gift card balance keeps building on 1.6.1 until it finishes.");
    expect(keepsBuildingText(["Gift card balance", "Store credit", "Returns"])).toBe("Updating stops nothing. Gift card balance, Store credit and Returns keep building until they finish.");
  });

  it("says why the home screen stays and what to do, for each case (AC-UPD-10)", () => {
    expect(staysText("exiting", "1.6.1")).toBe("This home screen is exiting, so it stays on 1.6.1. Run kiln again once it has exited.");
    expect(staysText("no_hand_over", "1.6.1")).toBe("This home screen can't start again by itself here, so it stays on 1.6.1. Use Exit Kiln once nothing is working, then run kiln again.");
    expect(staysText("failed", "1.6.1", "couldn't read the lock.")).toBe("The home screen couldn't start again on it: couldn't read the lock. It stays on 1.6.1. Use Exit Kiln once nothing is working, then run kiln again.");
    expect(staysText("exit_waiting", "1.6.1", undefined, "run")).toBe("The home screen is waiting to exit after the current step, so it stays on 1.6.1. Run kiln again once it has exited.");
  });

  it("advises by whether npm was refused permission, and on which system (AC-UPD-11)", () => {
    expect(failureAdvice(false, false)).toBe("Run the command yourself in a terminal to see what npm needs.");
    expect(failureAdvice(true, false)).toContain("with sudo in front if it asks for permission again");
    expect(failureAdvice(true, true)).toContain("in a terminal run as administrator");
  });
});
