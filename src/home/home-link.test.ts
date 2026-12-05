// A run's link to the home screen that lists it (Kiln Home Status and Navigation AC-NAV-02,
// AC-NAV-03, AC-NAV-05; technical design "One Tab"): which home's message it takes, and how it
// notices that home is gone. Real processes and pipes are proved in src/home/home.integration.test.ts.

import { PassThrough } from "node:stream";
import { afterEach, describe, expect, it, vi } from "vitest";
import { HomeLink, homeMessageOf, startingHome, type HomeMessage } from "./home-link.js";

const message = (pid: number, start = "Thu Dec  3 10:00:00 2026", change: Partial<HomeMessage> = {}): HomeMessage => ({
  home: { directory: "/work/acme", address: `http://127.0.0.1:${4000 + pid}/home`, name: "acme", pid, process_start_time: start },
  needs_you: 2, working: 1, exit: "open", ...change,
});

afterEach(() => { vi.useRealTimers(); });

describe("the home a run follows", () => {
  it("reads the starting home's identity from the environment, and none for a run started with kiln run", () => {
    expect(startingHome({ KILN_HOME_PID: "41", KILN_HOME_PROCESS_START_TIME: "Thu Dec  3 10:00:00 2026" })).toEqual({ pid: 41, processStartTime: "Thu Dec  3 10:00:00 2026" });
    expect(startingHome({})).toBeUndefined();
    expect(startingHome({ KILN_HOME_PID: "41" })).toBeUndefined();
    expect(startingHome({ KILN_HOME_PID: "x", KILN_HOME_PROCESS_START_TIME: "t" })).toBeUndefined();
  });

  it("takes messages only from the home that started it, by pid and start time", () => {
    const link = new HomeLink({ started: { pid: 41, processStartTime: "Thu Dec  3 10:00:00 2026" }, alive: () => true });
    expect(link.view()).toBeUndefined();
    expect(link.receive(message(52))).toBe(false);
    // The same pid, reused by another process, is not the home that started the run.
    expect(link.receive(message(41, "Thu Dec  3 11:00:00 2026"))).toBe(false);
    expect(link.follows).toBe(false);
    expect(link.receive(message(41))).toBe(true);
    expect(link.view()).toEqual({ address: "http://127.0.0.1:4041/home", name: "acme", needsYou: 2, working: 1, startedHere: true });
    link.dispose();
  });

  it("with no starting home, follows the first home that messages it until that home's pid is gone, then the next (AC-NAV-05)", () => {
    vi.useFakeTimers();
    let alive = true;
    const link = new HomeLink({ alive: () => alive, platform: "darwin" });
    const changes: number[] = [];
    link.onChange(() => changes.push(changes.length));
    expect(link.receive(message(41))).toBe(true);
    expect(link.startedHere).toBe(false);
    expect(link.receive(message(52))).toBe(false);
    // A repeated message changes nothing; a new count does.
    link.receive(message(41));
    link.receive(message(41, undefined, { needs_you: 3 }));
    expect(changes).toHaveLength(2);
    vi.advanceTimersByTime(5_000);
    expect(link.follows).toBe(true);
    alive = false;
    vi.advanceTimersByTime(5_000);
    expect(link.view()).toBeUndefined();
    expect(changes).toHaveLength(3);
    alive = true;
    expect(link.receive(message(52))).toBe(true);
    expect(link.view()?.address).toBe("http://127.0.0.1:4052/home");
    link.dispose();
  });

  it("drops the home that started it when its standard input ends, polls nothing on that pipe, and then follows another home", () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    const stdin = new PassThrough();
    const alive = vi.fn(() => true);
    const link = new HomeLink({ started: { pid: 41, processStartTime: "Thu Dec  3 10:00:00 2026" }, stdin, alive, platform: "darwin" });
    link.receive(message(41));
    vi.advanceTimersByTime(20_000);
    expect(alive).not.toHaveBeenCalled();
    stdin.end();
    return new Promise<void>(resolve => setImmediate(resolve)).then(() => {
      expect(link.follows).toBe(false);
      // Started by no live home now, it follows the next home that messages it, as a run started with kiln run does.
      expect(link.receive(message(52))).toBe(true);
      expect(link.startedHere).toBe(false);
      link.dispose();
    });
  });

  it("on Windows also checks the starting home's pid, since a forced kill there isn't proved to end the pipe", () => {
    vi.useFakeTimers();
    let alive = true;
    const link = new HomeLink({ started: { pid: 41, processStartTime: "Thu Dec  3 10:00:00 2026" }, stdin: new PassThrough(), alive: () => alive, platform: "win32" });
    link.receive(message(41));
    alive = false;
    vi.advanceTimersByTime(5_000);
    expect(link.follows).toBe(false);
    link.dispose();
  });
});

describe("the home's message", () => {
  it("is accepted only with a home on this computer, its identity and two counts", () => {
    expect(homeMessageOf(message(41))).toEqual(message(41));
    expect(homeMessageOf({ ...message(41), home: { ...message(41).home, address: "http://example.com:80/home" } })).toBe("The home's address must be on this computer.");
    expect(homeMessageOf({ ...message(41), needs_you: -1 })).toBe("needs_you must be a count.");
    expect(homeMessageOf({ ...message(41), exit: "gone" })).toBe("exit must be open or waiting.");
    expect(homeMessageOf({ ...message(41), home: { ...message(41).home, pid: 0 } })).toBe("The home's pid is missing.");
    expect(homeMessageOf([])).toBe("Send the home's message.");
  });
});
