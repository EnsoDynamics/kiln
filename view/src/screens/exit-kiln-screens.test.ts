// Exit Kiln from any page (Kiln Home Status and Navigation AC-EXIT-01 to 08; the prototype's Exit
// page, Waiting to exit and Exited states), rendered to HTML: where the header's Exit Kiln leads, that
// no page has another, the home screen's and a run's own exit page, what a page says while an exit
// waits, a held run's header, and the page after an exit. That the choices stop what they say is
// proved against real runs in src/home/home-exit.integration.test.ts and src/engine/exit-hold.integration.test.ts.
process.env.TZ = "America/New_York";

import { render } from "svelte/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ExitNotice } from "../../../src/engine/engine.js";
import type { Snapshot } from "../../../src/engine/snapshot.js";
import type { HomeExit, HomeList } from "../../../src/home/home.js";
import type { HomeItem } from "../../../src/home/scan.js";
import { completeSnapshot, needsYouMessageSnapshot, pausedSnapshot, RUNNING_NOW, runningSnapshot, USAGE_LIMIT_NOW, waitingSnapshot } from "../../../src/test-support/sample-snapshots.js";
import ExitWaitingBanner from "../components/ExitWaitingBanner.svelte";
import StateHeader from "../components/StateHeader.svelte";
import TopBar from "../components/TopBar.svelte";
import { exitedLabel, exitHome, keepHomeOpen, runExitHref } from "../lib/exit.js";
import { routeOf } from "../lib/router.svelte.js";
import Complete from "./Complete.svelte";
import Exited from "./Exited.svelte";
import Home from "./Home.svelte";
import NeedsYou from "./NeedsYou.svelte";
import Paused from "./Paused.svelte";
import RunExit from "./RunExit.svelte";
import Waiting from "./Waiting.svelte";

const strip = (markup: string) => markup.replace(/<!--[\s\S]*?-->/g, "");
const text = (markup: string) => strip(markup).replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&#39;|&apos;/g, "'").replace(/\s+/g, " ").replace(/ ([.,?])/g, "$1").trim();
const COMMAND = "kiln run docs/prds/customer-returns";
const HOME = "http://127.0.0.1:4790/home";
const exitLink = (markup: string) => strip(markup).match(/<a [^>]*data-exit-kiln[^>]*>Exit Kiln<\/a>/)?.[0];
const buttons = (markup: string) => [...strip(markup).matchAll(/<button[^>]*>([^<]*)<\/button>/g)].map(match => match[1]!.trim());
const bar = (props: Record<string, unknown>) => strip(render(TopBar, { props: { connected: true, lastEventAt: 10_000, now: 12_000, build: { kind: "release" }, ...props } }).body);
const config = { token: "t", base: "/customer-returns" };

const line = (title: string, change: Partial<HomeItem> = {}): HomeItem => ({ id: `acme-shop:${title}`, repository: "acme-shop", checkout: "/x/acme-shop", title, path: `docs/prds/${title}`, where: `docs/prds/${title}/`, group: "workingNow", canSetAside: false, canPutBack: false, alsoChanges: [], ...change });
const SINCE = new Date(Date.now() - 42 * 60_000).toISOString();
function homeList(exit: Partial<HomeExit> = {}, change: Partial<HomeList> = {}): HomeList {
  return {
    scope: { kind: "repository", name: "acme-shop", sharedBranch: "develop", repositories: ["acme-shop"], nothingFound: [] },
    plan: { status: "read" },
    counts: { needsYou: 1, working: 2 },
    fetch: { state: "idle", unreachable: [] },
    exit: {
      state: "open", token: "token-1",
      stops: [{ id: "acme-shop:Customer returns", title: "Customer returns", doing: { text: "Implementing phase 3", since: SINCE } }, { id: "acme-shop:Bulk price update", title: "Bulk price update", unreadable: true }],
      keepsRunning: [{ id: "acme-shop:Staff schedule import", title: "Staff schedule import", doing: { text: "Writing the PRD" } }],
      ...exit,
    },
    needsYou: [line("Purchase approvals", { group: "needsYou", button: "open", state: { kind: "review", words: "Waiting for your review" } })],
    workingNow: [line("Customer returns", { startedHere: true, button: "open", state: { kind: "working", words: "Implementing phase 3", since: SINCE } }), line("Staff schedule import", { button: "open", state: { kind: "working", words: "Writing the PRD" } })],
    idle: [], ready: [], notReady: [], finished: [], setAside: [],
    ...change,
  };
}
const home = (list: HomeList, path?: string, exited?: ExitNotice) => strip(render(Home, { props: { config: { token: "t", base: "/home" }, initial: list, ...(path ? { path } : {}), ...(exited ? { exited } : {}) } }).body);
const runExit = (snapshot: Snapshot) => strip(render(RunExit, { props: { snapshot, config, connected: true, now: RUNNING_NOW } }).body);
function withExit(snapshot: Snapshot, exit: Partial<NonNullable<Snapshot["exit"]>> = {}): Snapshot {
  snapshot.exit = { available: true, command: COMMAND, modes: ["nothing_working"], working: false, ...exit };
  return snapshot;
}

afterEach(() => { vi.unstubAllGlobals(); });

describe("Exit Kiln is in the header of every page, and no page has another (AC-EXIT-01)", () => {
  it("leads from the home screen to its exit page", () => {
    expect(exitLink(home(homeList()))).toContain('href="/home/exit"');
  });

  it("leads from a run the home screen started to that home's exit page, and from any other run to the run's own", () => {
    const started = { address: HOME, name: "acme-shop", needsYou: 1, working: 2, startedHere: true };
    expect(runExitHref({ home: started }, "/customer-returns")).toBe(`${HOME}/exit`);
    // A run a home screen lists but didn't start, and a run no home screen lists, exit alone (AC-EXIT-08).
    expect(runExitHref({ home: { ...started, startedHere: false } }, "/customer-returns")).toBe("/customer-returns/exit");
    expect(runExitHref({}, "/customer-returns")).toBe("/customer-returns/exit");
    expect(exitLink(bar({ exitHref: `${HOME}/exit` }))).toContain(`href="${HOME}/exit"`);
    expect(routeOf("/customer-returns/exit", "/customer-returns")).toEqual({ screen: "exit" });
    expect(routeOf("/home/exit", "/home")).toEqual({ screen: "exit" });
  });

  it("is on no page of a run, finished or not: not the finished page, the merged card, a merge stop or a merge session's wait", () => {
    const merged = withExit(completeSnapshot());
    merged.afterDelivery = { pullRequests: [{ repository: "acme-shop", number: 218, state: "merged", mergedAt: "2026-10-17T19:19:00Z", mergeCommit: "8e41c0d0000000000000000000000000000000000", readAt: "2026-10-17T19:19:00Z" }], waiting: false, offer: { kind: "all_merged", available: false }, merge: { state: "done", summary: "Merged #218.", pullRequests: [{ repository: "acme-shop", number: 218 }], folder: "~/w" } };
    const stop = withExit(needsYouMessageSnapshot());
    stop.needsYou = { ...stop.needsYou!, phaseId: "merge", kind: "merge_check", resumeOffered: true, finalMessage: "A required review is missing.", checks: [] };
    const wait = withExit(waitingSnapshot());
    wait.waiting = { ...wait.waiting!, phaseId: "merge" };
    const pages = [
      render(Complete, { props: { snapshot: withExit(completeSnapshot()), connected: true, now: RUNNING_NOW, lastSeenAt: undefined, config } }).body,
      render(Complete, { props: { snapshot: merged, connected: true, now: RUNNING_NOW, lastSeenAt: undefined, config } }).body,
      render(NeedsYou, { props: { snapshot: stop, now: RUNNING_NOW } }).body,
      render(Waiting, { props: { snapshot: wait, now: USAGE_LIMIT_NOW } }).body,
    ];
    for (const page of pages) expect(strip(page)).not.toMatch(/>\s*Exit Kiln\s*</);
  });
});

describe("the home screen's exit page (AC-EXIT-02, AC-EXIT-03, AC-EXIT-04, AC-EXIT-06)", () => {
  it("lists exactly the runs it stops, each marked with an X that is not a control, in a list that scrolls by itself", () => {
    const page = home(homeList(), "/home/exit");
    const words = text(page);
    expect(words).toContain("Exit Kiln and stop 2 runs?");
    expect(words).toContain("Customer returns Implementing phase 3 · 42 min on this step");
    expect(words).toContain("Bulk price update Kiln can't read its state");
    // Lines that aren't stopped are not listed: the Needs you line, and the run started in its own terminal.
    const list = page.slice(page.indexOf("data-stops"), page.indexOf("</ul>", page.indexOf("data-stops")));
    expect(list).not.toContain("Purchase approvals");
    expect(list).not.toContain("Staff schedule import");
    expect(list.match(/<li /g)).toHaveLength(2);
    // The X is drawn, hidden from assistive technology, and nothing in the list can be pressed or ticked.
    expect(list.match(/<svg class="stopmark[^"]*" aria-hidden="true"/g)).toHaveLength(2);
    expect(list).not.toMatch(/<button|<input|role="checkbox"/);
    expect(page).toMatch(/<ul class="stops[^"]*"/);
  });

  it("names the working run it doesn't stop in one quiet line, set apart from the list", () => {
    const page = home(homeList(), "/home/exit");
    const keeps = page.slice(page.indexOf("data-keeps"));
    expect(page.indexOf("data-keeps")).toBeGreaterThan(page.indexOf("</section>"));
    expect(text(`<p ${keeps}`)).toContain("Not affected. Staff schedule import was started in its own terminal and keeps running.");
  });

  it("offers the two ways to exit and Keep Kiln open while runs are working", () => {
    expect(buttons(home(homeList(), "/home/exit")).filter(label => label !== "Fetch")).toEqual(["Exit after the current step", "Exit now", "Keep Kiln open"]);
  });

  it("with nothing working, says nothing is interrupted and offers one Exit Kiln", () => {
    const page = home(homeList({ stops: [], keepsRunning: [] }), "/home/exit");
    expect(text(page)).toContain("Exit Kiln? Nothing it started is working, so nothing is interrupted.");
    expect(buttons(page)).toEqual(["Exit Kiln", "Keep Kiln open"]);
    expect(page).not.toContain("data-keeps");
  });

  it("sends the token of the list it showed, and on a stale token brings the new list to choose from again", async () => {
    const fresh = homeList({ token: "token-2", stops: [{ id: "acme-shop:Customer returns", title: "Customer returns", doing: { text: "Implementing phase 4" } }] });
    const fetchStub = vi.fn(async () => new Response(JSON.stringify({ ok: false, code: "stale_status_token", reason: "What exiting stops has changed. Choose again.", list: fresh }), { status: 409 }));
    vi.stubGlobal("fetch", fetchStub);
    const answer = await exitHome({ token: "t", base: "/home" }, "now", "token-1");
    expect(fetchStub).toHaveBeenCalledWith("/api/home/exit", expect.objectContaining({ method: "POST", body: JSON.stringify({ mode: "now", stops: "token-1" }) }));
    expect(answer).toEqual({ ok: false, code: "stale_status_token", reason: "What exiting stops has changed. Choose again.", list: fresh });
    // The page then shows the new list's runs.
    const words = text(home(fresh, "/home/exit"));
    expect(words).toContain("Exit Kiln and stop 1 run? Customer returns Implementing phase 4");
    expect(words).not.toContain("Bulk price update");
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ ok: true }), { status: 200 })));
    expect(await keepHomeOpen({ token: "t", base: "/home" })).toEqual({ ok: true });
  });
});

describe("while the home screen waits to exit (AC-EXIT-05)", () => {
  const waiting = () => {
    const list = homeList({ state: "waiting", stops: [{ id: "acme-shop:Customer returns", title: "Customer returns", doing: { text: "Implementing phase 3", since: SINCE } }] });
    list.workingNow[0] = { ...list.workingNow[0]!, waitedFor: true };
    list.idle = [line("Push notification settings", { group: "idle", startedHere: true, button: "open", state: { kind: "held", words: "Step finished · ends when the home screen exits" } })];
    return list;
  };

  it("says it is exiting and what it waits for, marks each run it waits for, and offers Keep Kiln open", () => {
    const page = home(waiting());
    const words = text(page);
    expect(words).toContain("The home screen exits when Customer returns finishes its current step. Keep Kiln open");
    const returns = page.slice(page.indexOf('data-item="acme-shop:Customer returns"'));
    expect(text(returns.slice(0, returns.indexOf("</li>")))).toContain("Home screen exits after this");
    const other = page.slice(page.indexOf('data-item="acme-shop:Staff schedule import"'));
    expect(other.slice(0, other.indexOf("</li>"))).not.toContain("data-waited-for");
    // A run that finished its step holds under Idle with the home's words.
    expect(words).toContain("Step finished · ends when the home screen exits");
  });

  it("names a run whose state Kiln can't read in what it waits for", () => {
    const list = homeList({ state: "waiting" });
    expect(text(home(list))).toContain("The home screen exits when 2 runs finish their current step. Kiln can't read Bulk price update's state.");
  });

  it("keeps Exit now on the exit page, with the waiting words in place of Exit after the current step", () => {
    const page = home(waiting(), "/home/exit");
    expect(text(page)).toContain("The home screen exits when Customer returns finishes its current step.");
    expect(buttons(page)).toEqual(["Exit now", "Keep Kiln open"]);
  });
});

describe("a run's own exit page (AC-EXIT-08)", () => {
  it("while the run is working, names it with what it is doing and for how long, and offers the two choices", () => {
    const snapshot = withExit(runningSnapshot(), { working: true, modes: ["after_current_step", "now"], doing: { text: "Implementing phase 2b", since: "2026-10-17T14:58:00Z" } });
    const page = runExit(snapshot);
    expect(text(page)).toContain("Exit Kiln and stop 1 run? Customer returns Implementing phase 2b · 49 min on this step");
    expect(page).toMatch(/<svg class="stopmark[^"]*" aria-hidden="true"/);
    expect(buttons(page)).toEqual(["Exit after the current step", "Exit now", "Keep Kiln open"]);
    expect(page).not.toContain("data-keeps");
  });

  it("otherwise says nothing is interrupted and offers one Exit Kiln; a home screen that lists it keeps running", () => {
    const snapshot = withExit(completeSnapshot());
    snapshot.home = { address: HOME, name: "acme-shop", needsYou: 0, working: 1, startedHere: false };
    const page = runExit(snapshot);
    expect(text(page)).toContain("Exit Kiln? This run isn't working, so nothing is interrupted.");
    expect(buttons(page)).toEqual(["Exit Kiln", "Keep Kiln open"]);
    expect(text(page)).toContain("Not affected. The acme-shop home screen keeps running, with the runs it started.");
  });

  it("while it waits on its own exit, every page says it exits after its current step, naming it, and offers Keep Kiln open", () => {
    const snapshot = withExit(runningSnapshot(), { working: true, waiting: true, modes: ["now"], doing: { text: "Implementing phase 2b" } });
    const banner = strip(render(ExitWaitingBanner, { props: { snapshot, config, connected: true } }).body);
    expect(text(banner)).toBe("Customer returns exits after its current step: Implementing phase 2b. Keep Kiln open");
    expect(buttons(banner)).toEqual(["Keep Kiln open"]);
    expect(buttons(runExit(snapshot))).toEqual(["Exit now", "Keep Kiln open"]);
    // A page that has lost its Kiln names no step as under way (Kiln Run It Again AC-LIVE-01).
    const lost = "Last known: Customer returns was waiting to exit.";
    expect(text(render(ExitWaitingBanner, { props: { snapshot, config, connected: false } }).body)).toBe(`${lost} Keep Kiln open`);
    const exitPage = text(render(RunExit, { props: { snapshot, config, connected: false, now: RUNNING_NOW } }).body);
    expect(exitPage).toContain(lost); expect(exitPage).not.toContain("exits after its current step");
    // Nothing waits: no banner.
    expect(text(render(ExitWaitingBanner, { props: { snapshot: withExit(runningSnapshot()), config, connected: true } }).body)).toBe("");
  });
});

describe("a run its waiting home screen started (AC-EXIT-05, technical design \"Its header\")", () => {
  const started = { address: HOME, name: "acme-shop", needsYou: 0, working: 1, startedHere: true };
  it("says the home screen exits after this step", () => {
    const snapshot = withExit(runningSnapshot(), { available: false, reason: "Exit the home screen instead." });
    snapshot.home = { ...started, exiting: true };
    snapshot.exit = { ...snapshot.exit!, working: true };
    expect(text(render(ExitWaitingBanner, { props: { snapshot, config, connected: true } }).body)).toContain("The home screen exits after this step.");
    expect(text(render(ExitWaitingBanner, { props: { snapshot, config, connected: false } }).body)).toContain("Last known: the home screen was waiting to exit.");
    // A run with no step under way has no step to finish: it says the home is exiting and this run starts nothing.
    snapshot.exit = { ...snapshot.exit!, working: false };
    const idle = text(render(ExitWaitingBanner, { props: { snapshot, config, connected: true } }).body);
    expect(idle).toContain("The home screen is exiting. This run starts nothing more; Keep Kiln open there carries on.");
    expect(idle).not.toContain("after this step");
    for (const home of [snapshot.home, { ...snapshot.home, held: true as const }]) expect(text(render(ExitWaitingBanner, { props: { snapshot: { ...snapshot, home }, config, connected: false } }).body)).toContain("Last known: the home screen was waiting to exit.");
  });

  it("once it holds, its header says Home screen exiting in place of the step it would start next", () => {
    const snapshot = withExit(runningSnapshot(), { available: false, reason: "Exit the home screen instead." });
    snapshot.home = { ...started, exiting: true, held: true };
    const header = text(render(StateHeader, { props: { snapshot, connected: true, now: RUNNING_NOW } }).body);
    expect(header).toContain("Home screen exiting");
    expect(header).toContain("The home screen is exiting after the current step; Keep Kiln open there carries on");
    expect(text(render(StateHeader, { props: { snapshot: runningSnapshot(), connected: true, now: RUNNING_NOW } }).body)).not.toContain("Home screen exiting");
  });
});

describe("a held run's pages (technical design \"Exit after the current step\", Controls)", () => {
  const HOLDS = "The home screen is exiting after the current step; Keep Kiln open there carries on.";
  const disabledButton = (markup: string, label: RegExp) => [...strip(markup).matchAll(/<button([^>]*)>([\s\S]*?)<\/button>/g)].filter(match => label.test(match[2]!.replace(/<[^>]+>/g, "").trim())).map(match => /\sdisabled(=|\s|$)/.test(match[1]!));
  it("disables Resume at a Needs you stop and Start on the Paused page while the hold is in place, as a press is refused", () => {
    const stopped = needsYouMessageSnapshot();
    expect(disabledButton(render(NeedsYou, { props: { snapshot: stopped, now: RUNNING_NOW } }).body, /^(Send and resume|Resume)$/)).toContain(false);
    stopped.exit = { ...stopped.exit!, holds: HOLDS };
    const resume = disabledButton(render(NeedsYou, { props: { snapshot: stopped, now: RUNNING_NOW } }).body, /^(Send and resume|Resume)$/);
    expect(resume.length).toBeGreaterThan(0);
    expect(resume.every(Boolean)).toBe(true);
    const paused = pausedSnapshot();
    expect(disabledButton(render(Paused, { props: { snapshot: paused, connected: true, now: RUNNING_NOW, lastSeenAt: RUNNING_NOW } }).body, /Start|Continue/)).toContain(false);
    paused.exit = { ...paused.exit!, holds: HOLDS };
    const start = disabledButton(render(Paused, { props: { snapshot: paused, connected: true, now: RUNNING_NOW, lastSeenAt: RUNNING_NOW } }).body, /Start|Continue/);
    expect(start.length).toBeGreaterThan(0);
    expect(start.every(Boolean)).toBe(true);
  });
});

describe("after an exit (AC-EXIT-07)", () => {
  const at = new Date(2026, 11, 3, 15, 24).toISOString();
  const now = new Date(2026, 11, 3, 15, 30).getTime();
  const exited = (exit: ExitNotice, runName?: string) => text(render(Exited, { props: { exit, now, ...(runName ? { runName } : {}) } }).body);

  it("after the home screen's exit, names it, each run interrupted with where, each that keeps running, and the command that opens it again", () => {
    const words = exited({ at, via: "browser", what: "home", name: "acme-shop", command: "kiln", interrupted: [{ title: "Customer returns", doing: "Implementing phase 3" }, { title: "Bulk price update", unreadable: true }], keepsRunning: [{ title: "Staff schedule import", doing: "Writing the PRD" }] });
    expect(words).toContain("The home screen has exited. You exited the home screen from this page at 3:24 PM.");
    expect(words).toContain("Customer returns Interrupted while implementing phase 3. It picks up there next time.");
    expect(words).toContain("Bulk price update Stopped; Kiln couldn't read what it was doing.");
    expect(words).toContain("Not affected. Staff schedule import was started in its own terminal and keeps running.");
    expect(words).toContain("To open the home screen again: kiln");
    expect(words).not.toContain("Kiln has exited");
    expect(words).not.toContain("Nothing is running");
  });

  it("after a run's own exit, names the run, where Exit now interrupted it, the command that opens it again, and that the page no longer updates", () => {
    const words = exited({ at, via: "command_line", what: "run", name: "Customer returns", command: COMMAND, interrupted: [{ title: "Customer returns", doing: "Implementing phase 2b" }] });
    expect(words).toContain("Customer returns has exited. It was exited from the command line at 3:24 PM. This page no longer updates.");
    expect(words).toContain("Interrupted while implementing phase 2b.");
    expect(words).toContain(`To open it again: ${COMMAND}`);
    expect(words).not.toContain("Kiln has exited");
  });

  it("reads a notice from an older Kiln, which names nothing, as the run's exit by the page's own name", () => {
    expect(exited({ at, via: "browser", command: COMMAND }, "Customer returns")).toContain("Customer returns has exited. You exited it from this page at 3:24 PM. This page no longer updates.");
  });

  it("leaves the header with no counts and no Exit Kiln, naming what exited", () => {
    const top = bar({ exited: "Home screen exited", counts: { needsYou: 1, working: 2 }, countsHref: HOME, exitHref: "/home/exit" });
    expect(exitLink(top)).toBeUndefined();
    expect(top).not.toContain('data-testid="counts"');
    expect(text(top)).toContain("Home screen exited");
    expect(text(top)).not.toContain("Kiln has exited");
    const page = home(homeList(), undefined, { at, via: "browser", what: "home", name: "acme-shop", command: "kiln" });
    expect(exitLink(page)).toBeUndefined();
    expect(text(page)).toContain("The home screen has exited.");
    // The home's header words for it (AC-EXIT-07); a real browser shows them in src/home/home-exit.integration.test.ts.
    expect(exitedLabel({ what: "home", name: "acme-shop" })).toBe("Home screen exited");
    expect(text(page)).not.toContain("What are we building?");
  });

  // Catches a run's header that says only "Run exited" (AC-EXIT-07: a run started with `kiln run` by its name).
  it("names the run in the header after a run started with kiln run exits", () => {
    const named = bar({ exited: exitedLabel({ what: "run", name: "Customer returns" }), counts: { needsYou: 1, working: 2 }, countsHref: HOME, exitHref: "/customer-returns/exit" });
    expect(text(named)).toContain("Customer returns exited");
    expect(text(named)).not.toContain("Run exited");
    expect(exitLink(named)).toBeUndefined();
    expect(named).not.toContain('data-testid="counts"');
    // A notice from an older Kiln names nothing: the page's own name for the run is used.
    expect(exitedLabel({ what: "run" }, "Customer returns")).toBe("Customer returns exited");
    expect(exitedLabel({}, "Customer returns")).toBe("Customer returns exited");
  });

  it("freezes stopLine without running duration on the home screen's exit page when disconnected (AC-LIVE-01)", () => {
    const html = strip(render(Home, { props: { config: { token: "t", base: "/home" }, initial: homeList(), path: "/home/exit", connected: false, now: RUNNING_NOW + 30 * 60_000, lastSeenAt: RUNNING_NOW } }).body);
    const words = text(html);
    expect(words).toContain("Customer returns Last known: Implementing phase 3");
    expect(words).not.toContain("on this step");
  });
});
