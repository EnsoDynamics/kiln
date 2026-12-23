// The status answer's `line` from a live engine (Kiln Home Status and Navigation, technical design
// "Interfaces", the status `line` and "What working means"; AC-GROUP-03): the run's own words, since
// when its current session run began, what comes next, and paused once a pause takes effect.

import { join } from "node:path";
import { writeFileSync } from "node:fs";
import { afterEach, expect, it } from "vitest";
import { readWork } from "./private-state.js";
import { statusProjection } from "./projection.js";
import { stateRoot } from "../state/state-files.js";
import { createHarness, landingSession, waitFor, type Harness } from "../test-support/engine-harness.js";

let harness: Harness | undefined;
afterEach(async () => { await harness?.cleanup(); harness = undefined; });

it("gives a live run's words, since when, what comes next and its paused state, with no relative time", async () => {
  harness = await createHarness({ sessions: [] });
  const h = harness;
  const release = join(h.sandbox.root, "release-phase-1");
  writeFileSync(h.scenarioPath, JSON.stringify({ sessions: [{ actions: [{ waitForFile: release }, ...landingSession().actions] }, landingSession("src/b.txt")] }));
  const line = () => (statusProjection(readWork(stateRoot(h.env), h.stateDirectory), h.engine) as { line?: unknown }).line;
  expect(line()).toEqual({ working: false, held: false, paused: false, words: { kind: "not_started", label: "Not started" } });
  await h.engine.start({ refinementConfirmed: true });
  await waitFor(() => h.claudeCalls().length === 1 && !!h.engine.current?.session?.runs.at(-1)?.startedAt);
  const since = h.engine.current!.session!.runs.at(-1)!.startedAt;
  // Phase 2 is split and 2a is already closed, so the first row after phase 1 that runs is 2b.
  const steps = { current: { title: "Phase 1", skill: "implement-from-requirements" }, following: { title: "Phase 2b", skill: "implement-from-requirements" } };
  expect(line()).toEqual({ working: true, held: false, paused: false, words: { kind: "implementing", label: "Running phase 1" }, doing: { text: "Running phase 1", since }, next: "phase 2b", ...steps });
  // Asked again later, the line is the same: the clock alone never changes it.
  await new Promise(done => setTimeout(done, 20));
  expect(line()).toEqual({ working: true, held: false, paused: false, words: { kind: "implementing", label: "Running phase 1" }, doing: { text: "Running phase 1", since }, next: "phase 2b", ...steps });
  h.engine.pause();
  writeFileSync(release, "");
  await h.engine.settled();
  expect(line()).toEqual({ working: false, held: false, paused: true, words: { kind: "paused", label: "Paused" }, next: "phase 2b", following: steps.following });
});
