// Where Kiln is running and what Ctrl+C would interrupt, as pure functions (Kiln Home Find Your Work AC-WHERE-01 to 03,
// AC-STOP-01; technical design "Verification", What a press names): the run reading the scan's placing and a Ctrl+C press
// share, the terminal tab's title, the question and the line a second press prints, and `kiln status`'s lead.

import { expect, it } from "vitest";
import { join, parse, resolve } from "node:path";
import { createSandbox } from "../test-support/git-repositories.js";
import type { RunProbe } from "../control/client.js";
import type { RunLine } from "../control/run-line.js";
import type { PrdRecord } from "../state/records.js";
import { composeHomeList, ctrlCQuestion, homeExit, homeScope, interruptingLine, setAsideRefusal, shownPath, SLOW_RUN_HOLD_MS, steadyProbe, terminalTitle, type HomeScope } from "./home.js";
import { homeScreensLead, type HomeScreenRow } from "./home-screens.js";
import { placeWork, type PlaceFacts } from "./place.js";
import { linePath, runActivity, type HomeItem, type RepositoryScan } from "./scan.js";

const prd = { prdDirectory: "docs/prds/store-credit", startedAt: "2026-12-15T14:00:00Z" } as unknown as PrdRecord;
const line = (change: Partial<RunLine>): RunLine => ({ working: false, held: false, paused: false, ...change });
const live = (feature: string, change?: Partial<RunLine>): RunProbe => ({ state: "working", feature, ...(change ? { line: line(change) } : {}) });
const quiet: PlaceFacts = { unreadable: false, unconfirmed: false, everyPhaseBuilt: false, merged: false, working: false, stoppedAtNeedsYou: false, reviewReady: false, onlyMergeLeft: false, folderMissing: false, roundPartWay: false, setAside: false };

// Catches a press naming a run the scan doesn't put under Working now, or missing one it does.
it("reads a run as the scan places it: merging, setting up, waiting for usage or an older Kiln implementing is working; held or waiting for a review is not; no answer can't be read; source material not started has no line", () => {
  const cases: [string, PrdRecord | undefined, RunProbe | undefined, "working" | "unconfirmed" | "unreadable" | "neither", boolean][] = [
    ["merging", prd, live("merging", { working: true, doing: { text: "Merging into develop" } }), "working", true],
    ["setting up after Start", prd, live("implementing", { working: true, doing: { text: "Setting up the worktree…" } }), "working", true],
    ["waiting for usage", prd, live("waiting", { working: true, doing: { text: "Implementing phase 2" }, limit: { label: "Claude Code limit" } }), "working", true],
    ["an older Kiln implementing", prd, live("implementing"), "working", true],
    ["an older Kiln waiting for usage", prd, live("waiting"), "working", true],
    ["checking its session", prd, live("implementing", { working: false, unconfirmed: { since: "2026-12-22T14:00:00Z", reason: "ps timed out" } }), "unconfirmed", true],
    ["held until the home exits", prd, live("implementing", { working: false, held: true }), "neither", true],
    ["waiting for a review", prd, live("early_review", { working: false }), "neither", true],
    ["an older Kiln at its review", prd, live("early_review"), "neither", true],
    ["no answer", prd, { state: "unreadable" }, "unreadable", true],
    ["not running", prd, { state: "not_running" }, "neither", true],
    ["source material, Start not yet saved", { origin: { path: "source-material/returns" } } as unknown as PrdRecord, { state: "unreadable" }, "unreadable", false],
    ["no record", undefined, { state: "unreadable" }, "unreadable", false],
  ];
  for (const [name, record, probe, state, ownLine] of cases) {
    const read = runActivity(record, probe);
    expect([name, read.state, read.ownLine]).toEqual([name, state, ownLine]);
    // The scan places a run under Working now exactly when this reading says working.
    expect([name, placeWork({ ...quiet, working: read.state === "working", unconfirmed: read.state === "unconfirmed", unreadable: read.state === "unreadable" }) === "workingNow"]).toEqual([name, state === "working"]);
  }
  expect(runActivity(prd, live("waiting", { working: true, doing: { text: "Implementing phase 2", since: "2026-12-15T14:00:00Z" }, limit: { label: "Claude Code limit" } })).doing)
    .toMatchObject({ kind: "usage_limit", words: expect.stringMatching(/^Waiting for /), since: "2026-12-15T14:00:00Z" });
  expect(runActivity(prd, live("implementing")).doing).toEqual({ kind: "working", words: "Working" });
});

it("titles the tab Kiln, then what it is for, then the number Ctrl+C would interrupt, without a folder name's control characters (AC-WHERE-02)", () => {
  expect(terminalTitle("acme", 2)).toBe("Kiln · acme · 2 working");
  expect(terminalTitle("acme", 0)).toBe("Kiln · acme");
  expect(terminalTitle("ac\x1b]0;evil\x07me", 1)).toBe("Kiln · ac]0;evilme · 1 working");
});

it("uses the filesystem root as Home's scope name when it has no basename (AC-WHERE-02)", async () => {
  const root = parse(process.cwd()).root;
  const scope = await homeScope(root, "git", process.env);
  expect(scope.path).toBe(root);
  expect(terminalTitle(scope.name, 0)).toBe(`Kiln · ${root}`);
});

it("shows a path under the person's home folder with ~ (AC-WHERE-01)", () => {
  expect(shownPath("/home/sam/code/acme", "/home/sam")).toBe("~/code/acme");
  expect(shownPath("/home/sam", "/home/sam/")).toBe("~");
  expect(shownPath("/home/samuel/code", "/home/sam")).toBe("/home/samuel/code");
  expect(shownPath("/srv/acme", undefined)).toBe("/srv/acme");
  const root = parse(resolve("/")).root;
  expect(shownPath(root, root)).toBe("~");
  expect(shownPath(join(root, "code", "acme"), root)).toBe(join("~", "code", "acme"));
});

it("does not retain ownership on a reused scan when a run ends before the next repository publishes (AC-WHERE-02, AC-STOP-01)", async () => {
  const sandbox = createSandbox();
  try {
    const paths = ["shop", "warehouse"].map(name => ({ name, path: join(sandbox.root, name) }));
    const scope: HomeScope = { kind: "folder", name: "work", path: sandbox.root, repositories: paths };
    const scans: RepositoryScan[] = paths.map(({ name, path }) => {
      const item: HomeItem = { id: name, title: name, group: "workingNow", repository: name, checkout: path, path: "docs/prds/returns", where: "docs/prds/returns/", alsoChanges: [], canSetAside: false, canPutBack: false };
      return { name, path, items: [item], workedSinceAside: [], checks: [] };
    });
    const first = await composeHomeList(scope, sandbox.env, scans, { status: "none" }, { startedHere: () => true, exitState: "waiting" });
    expect(first.exit.stops.map(run => run.id)).toEqual(["shop", "warehouse"]);
    expect(first.workingNow.every(line => line.waitedFor)).toBe(true);
    // The warehouse refresh lands first. The shop's earlier scan still shows it working.
    const refreshed = { ...scans[1]!, items: scans[1]!.items.map(line => ({ ...line })) };
    const second = await composeHomeList(scope, sandbox.env, [scans[0], refreshed], { status: "none" }, { startedHere: line => line.checkout === refreshed.path });
    expect(second.exit.stops.map(run => run.id)).toEqual(["warehouse"]);
    expect(second.workingNow.find(line => line.id === "shop")).not.toHaveProperty("startedHere");
    expect(second.workingNow.every(line => !line.waitedFor)).toBe(true);
    expect(first.workingNow.every(line => line.waitedFor)).toBe(true);
  } finally { await sandbox.cleanup(); }
});

// Catches an exit list read from lines a failed scan left behind, over what the runs themselves last answered.
it("lists a run by its own latest answer over its line, and leaves out a run that has ended (AC-WHERE-02, AC-WHERE-03, AC-STOP-01)", () => {
  const line = (id: string, group: HomeItem["group"]): HomeItem => ({ id, title: `The ${id}`, group, repository: "shop", checkout: "/shop", path: id, where: id, alsoChanges: [], canSetAside: false, canPutBack: false, startedHere: true, ...(group === "workingNow" ? { state: { kind: "working", words: "Implementing phase 1" } } : {}) });
  const lines = [line("started", "idle"), line("stopped", "workingNow"), line("unasked", "workingNow"), line("unreadable", "idle"), { ...line("ended", "workingNow"), startedHere: undefined }, { ...line("elsewhere", "workingNow"), startedHere: undefined }] as HomeItem[];
  const owned = new Map(([["started", { state: "working", doing: { kind: "working", words: "Implementing phase 2", since: "2026-12-15T14:00:00Z" } }], ["stopped", { state: "neither" }], ["unasked", undefined], ["unreadable", { state: "unreadable" }], ["unlisted", { state: "unreadable" }]] as const)
    .map(([id, activity]) => [id, { id, title: `Opened ${id}`, ...(activity ? { activity } : {}) }] as const));
  const exit = homeExit(lines, "open", owned, new Set(["ended"]));
  expect(exit.stops).toEqual([
    { id: "started", title: "The started", doing: { text: "Implementing phase 2", since: "2026-12-15T14:00:00Z" } },
    { id: "unasked", title: "The unasked", doing: { text: "Implementing phase 1" } },
    { id: "unreadable", title: "The unreadable", unreadable: true },
    { id: "unlisted", title: "Opened unlisted", unreadable: true },
  ]);
  expect(exit.keepsRunning.map(run => run.id)).toEqual(["elsewhere"]);
});

// Catches an exit that would interrupt a run without naming it, or a run hidden, while its session can't be checked (Kiln Run It Again AC-LIVE-01).
it("lists a run whose session can't be checked among those an exit stops, and won't set it aside", () => {
  const line = { id: "returns", title: "Customer returns", group: "idle", state: { kind: "unconfirmed", words: "Checking session" }, startedHere: true } as HomeItem;
  expect(homeExit([line], "open").stops).toEqual([{ id: "returns", title: "Customer returns", kind: "unconfirmed", doing: { text: "Checking session" } }]);
  expect(homeExit([line], "open", new Map([["returns", { id: "returns", title: "Customer returns", activity: { state: "unconfirmed", doing: { kind: "unconfirmed", words: "Checking session" } } }]])).stops).toEqual([{ id: "returns", title: "Customer returns", kind: "unconfirmed", doing: { text: "Checking session" } }]);
  const waitingLine = { id: "gift-cards", title: "Gift cards", group: "workingNow", state: { kind: "usage_limit", words: "Waiting for usage" }, startedHere: true } as HomeItem;
  expect(homeExit([waitingLine], "open").stops).toEqual([{ id: "gift-cards", title: "Gift cards", kind: "waiting", doing: { text: "Waiting for usage" } }]);
  expect(setAsideRefusal(line)).toBe("Kiln is checking whether this run's session is still running; it can't be set aside.");
});

// Catches Exit Kiln saying nothing would be interrupted while a run it started works on behind a held instruction (Kiln Run It Again AC-HOLD-02).
it("lists a run whose step goes on while it waits for the person: what an exit stops or, started elsewhere, what keeps running", () => {
  const goingOn = { words: "Implementing phase 1", since: "2026-12-15T14:00:00Z" };
  const read = runActivity(prd, live("needs_you", { going_on: { text: goingOn.words, since: goingOn.since } }));
  expect(read).toEqual({ ownLine: true, state: "neither", goingOn });
  const elsewhere = { id: "returns", title: "Customer returns", group: "needsYou", goingOn } as HomeItem;
  const line: HomeItem = { ...elsewhere, startedHere: true };
  const earlier = { id: "returns", title: "Customer returns", group: "needsYou", startedHere: true } as HomeItem;
  const stops = [{ id: "returns", title: "Customer returns", doing: { text: goingOn.words, since: goingOn.since } }];
  expect(homeExit([line], "open")).toMatchObject({ stops, keepsRunning: [] });
  // The run's own latest answer decides, over the line: still at its step, or stopped since.
  expect(homeExit([earlier], "open", new Map([["returns", { id: "returns", title: "Customer returns", activity: read }]])).stops).toEqual(stops);
  expect(homeExit([line], "open", new Map([["returns", { id: "returns", title: "Customer returns", activity: { state: "neither" } }]])).stops).toEqual([]);
  expect(homeExit([elsewhere], "open")).toMatchObject({ stops: [], keepsRunning: stops });
});

it("asks with each run by name and what it is in the middle of, or that its state can't be read, says nothing has stopped and gives the seconds (AC-STOP-01)", () => {
  const now = new Date("2026-12-15T15:00:00Z");
  expect(ctrlCQuestion([{ title: "Warehouse Pick Lists", doing: { text: "Implementing phase 3", since: "2026-12-15T14:18:00Z" } }, { title: "Supplier price updates", unreadable: true }], now)).toBe([
    "Ctrl+C would interrupt 2 runs this home screen started:",
    "  Warehouse Pick Lists     Implementing phase 3 · 42 min on this step",
    "  Supplier price updates   Kiln can't read its state",
    "Nothing has stopped. Press Ctrl+C again within 10 seconds to stop them and exit.",
    "To let each finish its current step first, use Exit Kiln on the page.",
    ""].join("\n"));
  expect(ctrlCQuestion([{ title: "Store credit", doing: { text: "Refining the design" } }], now)).toContain("1 run this home screen started:\n  Store credit   Refining the design\nNothing has stopped. Press Ctrl+C again within 10 seconds to stop it and exit.\nTo let it finish its current step first");
  expect(interruptingLine(["Warehouse Pick Lists", "Supplier price updates", "Store credit"])).toBe("Interrupting Warehouse Pick Lists, Supplier price updates and Store credit…");
  expect(interruptingLine(["Store credit"])).toBe("Interrupting Store credit…");
});

it("leads kiln status with each home screen, its runs, and what it can't tell (AC-WHERE-03)", () => {
  const now = new Date("2026-12-15T15:20:00Z");
  const rows: HomeScreenRow[] = [
    { name: "acme", path: "/home/sam/code/acme", address: "http://127.0.0.1:4790/home", pid: 11, started_at: "2026-12-15T14:12:00Z", interrupts: [{ title: "Warehouse Pick Lists", doing: "Implementing phase 3", since: null, unreadable: false }, { title: "Store credit", doing: null, since: null, unreadable: true }], unknown_reason: null },
    { name: "garden", path: "/home/sam/code/garden-planner", address: "http://127.0.0.1:4802/home", pid: 12, started_at: "2026-12-13T21:40:00Z", interrupts: [], unknown_reason: null },
    { name: "old", path: null, address: "http://127.0.0.1:4803/home", pid: 13, started_at: null, interrupts: null, unknown_reason: "It runs a Kiln from before home screens said where they run from." },
    { name: null, path: null, address: "http://127.0.0.1:4804/home", pid: 14, started_at: null, interrupts: null, unknown_reason: "it gave no answer in time." },
  ];
  expect(homeScreensLead(rows, now, "/home/sam", { locale: "en-US", timeZone: "America/New_York" })).toBe([
    "Home screens: 4",
    "  ~/code/acme             started Dec 15, 9:12 AM EST   http://127.0.0.1:4790/home",
    "    working   Warehouse Pick Lists   Implementing phase 3",
    "    unknown   Store credit           Kiln can't read its state",
    "  ~/code/garden-planner   started Dec 13, 4:40 PM EST   http://127.0.0.1:4802/home",
    "    nothing it started is working",
    "  unknown                 started unknown   http://127.0.0.1:4803/home",
    "    what it started is unknown",
    "  http://127.0.0.1:4804/home   process 14   it gave no answer in time.",
    ""].join("\n"));
  expect(homeScreensLead([], now)).toBe("Home screens: none\n");
  // Waiting for usage and unconfirmed sessions are labelled waiting / checking, never working (Kiln Run It Again AC-LIVE-01).
  const mixed = homeScreensLead([{
    name: "shop", path: "/work/shop", address: "http://127.0.0.1:4801/home", pid: 10, started_at: "2026-12-15T14:00:00Z", unknown_reason: null,
    interrupts: [
      { title: "Returns", doing: "Implementing phase 1", since: null, unreadable: false, state: "working" },
      { title: "Gift cards", doing: "Waiting for usage", since: null, unreadable: false, state: "waiting" },
      { title: "Invoices", doing: "Checking session", since: null, unreadable: false, state: "unconfirmed" },
      { title: "Credits", doing: null, since: null, unreadable: true },
    ],
  }], now);
  expect(mixed).toContain("    working    Returns      Implementing phase 1");
  expect(mixed).toContain("    waiting    Gift cards   Waiting for usage");
  expect(mixed).toContain("    checking   Invoices     Checking session");
  expect(mixed).toContain("    unknown    Credits      Kiln can't read its state");
  expect(mixed).not.toMatch(/working\s+Gift cards|working\s+Invoices/);
});

// Catches a press naming a run started from source material by its PRD folder, so a second Ctrl+C after a late rescan asks again
// instead of stopping, because the scan's line keeps the source folder's id (AC-STOP-01).
it("gives a line the path a started run began from, else the folder it reads, for the scan and a Ctrl+C press alike", () => {
  const fromSource = { startedAt: "2026-12-15T14:00:00Z", origin: { path: "source-material/returns" }, prdDirectory: "docs/prds/returns" } as unknown as PrdRecord;
  const notStarted = { origin: { path: "source-material/returns" }, prdDirectory: "docs/prds/returns" } as unknown as PrdRecord;
  expect(linePath(fromSource, "docs/prds/returns")).toBe("source-material/returns");
  expect(linePath(prd, "docs/prds/store-credit")).toBe("docs/prds/store-credit");
  expect(linePath(notStarted, "docs/prds/returns")).toBe("docs/prds/returns");
  expect(linePath(undefined, "source-material/spare")).toBe("source-material/spare");
});

it("keeps a live run's last answer while its Kiln is briefly too slow to answer, then says it can't read it", () => {
  const address = "http://127.0.0.1:4740/gift-wrap";
  const waiting: RunProbe = { state: "waiting_for_you", address, feature: "final_review" };
  const slow: RunProbe = { state: "unreadable", address };
  const last = { at: 1_000, probe: waiting };
  // One missed deadline doesn't move the line out of Needs you and back again.
  expect(steadyProbe(last, slow, 1_000 + 5_000)).toBe(waiting);
  // Silent for longer, it is unreadable.
  expect(steadyProbe(last, slow, 1_000 + SLOW_RUN_HOLD_MS)).toBe(slow);
  // A Kiln at another address, one whose lock can't be read, and one that stopped are taken as they answer.
  const elsewhere: RunProbe = { state: "unreadable", address: "http://127.0.0.1:4741/gift-wrap" };
  expect(steadyProbe(last, elsewhere, 2_000)).toBe(elsewhere);
  expect(steadyProbe(last, { state: "unreadable" }, 2_000)).toEqual({ state: "unreadable" });
  expect(steadyProbe(last, { state: "not_running" }, 2_000)).toEqual({ state: "not_running" });
  // With no earlier answer there is nothing to keep.
  expect(steadyProbe(undefined, slow, 2_000)).toBe(slow);
});
