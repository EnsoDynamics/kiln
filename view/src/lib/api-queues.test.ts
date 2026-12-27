// Which browser actions wait behind another (Kiln Run It Again, "Settling"): a launch's answer
// comes only once its session has begun or Kiln has stopped trying, so it must hold up nothing else.

import { afterEach, expect, it, vi } from "vitest";
import { changeRepositoryLocation, changeSettings, checkAgain, checkStart, keepGoing, locateRepository, pause, resume, startAgain, startBuild, stopWaiting, type PageConfig } from "./api.js";
import { Connection } from "./connection.svelte.js";
import { cancelRunExit, exitRun } from "./exit.js";

afterEach(() => vi.unstubAllGlobals());

/** Records each request as it is sent, and answers none until `answer(path)`. */
function heldAnswers() {
  const sent: string[] = [];
  const waiting = new Map<string, () => void>();
  vi.stubGlobal("fetch", (path: string, init: { method: string; headers: Record<string, string> }) => {
    const name = `${init.method} ${path}${init.headers["X-Kiln-Phase"] ? ` ${init.headers["X-Kiln-Phase"]}` : ""}`;
    sent.push(name);
    return new Promise(resolve => waiting.set(name, () => resolve({ ok: true, status: 200, json: async () => ({}) })));
  });
  return { sent, answer: (name: string) => waiting.get(name)!() };
}
/** The page's own config, as a snapshot of a run at its start card or already started leaves it. */
function pageOf(feature: { startedAt?: string }): PageConfig {
  let receive!: (event: { lastEventId: string; data: string }) => void;
  vi.stubGlobal("EventSource", class { addEventListener(name: string, listener: typeof receive) { if (name === "snapshot") receive = listener; } close() {} });
  const config: PageConfig = { token: "page", base: "/x" };
  const connection = new Connection(config);
  connection.open();
  receive({ lastEventId: "1", data: JSON.stringify({ controlToken: "run", feature, inProgress: [] }) });
  connection.close();
  return config;
}
const turn = () => new Promise(resolve => setTimeout(resolve, 0));

it("sends Exit Kiln, Pause and another phase's action while a launch is unanswered, and holds only that phase's next one", async () => {
  const { sent, answer } = heldAnswers();
  const config: PageConfig = { token: "page", controlToken: "run", base: "/x", phase: { key: "2", token: "two" }, phases: { 2: "two", 3: "three" } };
  const launch = resume(config, "", true);
  void checkAgain(config);
  void pause(config); void keepGoing(config);
  void exitRun(config, "now"); void stopWaiting(config); void cancelRunExit(config);
  config.phase = { key: "3", token: "three" };
  void startAgain(config, false);
  await turn();
  // A pause and its cancel stay in the order they were pressed.
  expect([...sent].sort()).toEqual(["POST /api/exit", "POST /api/exit/cancel", "POST /api/pause", "POST /api/resume 2", "POST /api/start-again 3", "POST /api/stop-waiting"]);
  answer("POST /api/pause"); await turn();
  expect(sent.at(-1)).toBe("DELETE /api/pause");
  answer("POST /api/resume 2"); await launch; await turn();
  // It goes to the phase it was pressed on, though the page has moved to another.
  expect(sent.at(-1)).toBe("POST /api/check-again 2");
});

it("sends a base branch and an answer at once while a check of the repositories is unanswered, and holds the run's other actions (Kiln Start the Build Repositories AC-LIST-02, AC-HOLD-02)", async () => {
  const { sent, answer } = heldAnswers();
  const config = pageOf({ startedAt: "2026-12-27T12:00:00.000Z" });
  const [check, location, change] = ["POST /api/start/check", "POST /api/repository-location", "POST /api/repository-location/change"] as const;
  void checkStart(config); void locateRepository(config, "acme/api", "~/api"); void changeRepositoryLocation(config, "acme/docs");
  // Another action pressed first waits its turn without holding up the choice after it.
  void startBuild(config, false);
  void changeSettings(config, { bases: { web: "main" } }); void changeSettings(config, { keepAwake: true });
  await turn();
  // The settings keep the order they were changed in.
  expect(sent).toEqual([check, location, change, "POST /api/settings"]);
  answer("POST /api/settings"); await turn();
  expect(sent.slice(4)).toEqual(["POST /api/settings"]);
  answer("POST /api/settings"); answer(check); answer(location); await turn();
  expect(sent.length).toBe(5);
  answer(change); await turn();
  expect(sent.slice(5)).toEqual(["POST /api/build/start"]);
});

it("reads the repositories in the order pressed before Start, where no newer check replaces one still running", async () => {
  const { sent, answer } = heldAnswers();
  const config = pageOf({});
  void checkStart(config); void locateRepository(config, "acme/api", "~/api"); void changeSettings(config, { keepAwake: true });
  await turn();
  expect(sent).toEqual(["POST /api/start/check"]);
  answer("POST /api/start/check"); await turn();
  expect(sent.slice(1)).toEqual(["POST /api/repository-location"]);
  answer("POST /api/repository-location"); await turn();
  expect(sent.slice(2)).toEqual(["POST /api/settings"]);
});

it("gives Stop waiting a new command ID once an answer settled the last one, though the run then couldn't be read", async () => {
  const ids: string[] = [];
  const answers = [{ status: 503, body: { ok: false, code: "check_unavailable", reason: "The plan can't be read.", operation: { state: "failed" } } }, { status: 200, body: { ok: true } }];
  vi.stubGlobal("fetch", async (_path: string, init: { headers: Record<string, string> }) => { ids.push(init.headers["X-Kiln-Command-Id"]!); const { status, body } = answers.shift()!; return { ok: status === 200, status, headers: new Headers(), json: async () => body }; });
  const config: PageConfig = { token: "page", controlToken: "run", base: "/x" };
  expect(await stopWaiting(config)).toMatchObject({ ok: false, code: "check_unavailable", reason: "The plan can't be read." });
  expect(await stopWaiting(config)).toMatchObject({ ok: true });
  expect(new Set(ids).size).toBe(2);
});
