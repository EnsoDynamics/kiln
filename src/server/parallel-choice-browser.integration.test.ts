// How many phases to build at once on the Settings tab, in real Chrome against a real engine and real
// plans (Kiln Follow Your Run UI AC-SETTINGS-02, AC-SETTINGS-03; Kiln Parallel Phases AC-MODE-01,
// AC-EST-01, AC-EST-02): each choice's figures and diagram come from the PRD's own plan, are saved
// as they are pressed, follow the phases left once a run is under way, and reach one PRD only.
import { existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, expect, it } from "vitest";
import { readPlanAt, recordedPlan } from "../engine/plan-reading.js";
import { documentsFound } from "../engine/snapshot.js";
import { readPhasePlan } from "../plan/phase-plan.js";
import { readPrdRecord } from "../state/records.js";
import { createHarness, waitFor } from "../test-support/engine-harness.js";
import { prdDirectoryFiles, PHASES } from "../test-support/fixture-documents.js";
import { launchChrome, type BrowserPage, type HeadlessChrome } from "../test-support/headless-chrome.js";
import { openTab } from "../test-support/prd-page.js";
import { writeSettings } from "../test-support/model-choices.js";
import { startLocalServer } from "./local-server.js";

const ROW = "[data-setting=phases_at_once]";
/** Each choice with its figures; the one pressed carries a tick. */
const cards = (page: BrowserPage) => page.evaluate<string[]>(`[...document.querySelectorAll('${ROW} [data-value]')].map(card => (card.getAttribute("aria-pressed") === "true" ? "✓ " : "") + [...card.children].map(line => line.innerText).join(" · "))`);
const rounds = (page: BrowserPage) => page.evaluate<string>(`document.querySelector('${ROW} [data-rounds]')?.getAttribute("aria-label") ?? ""`);
const note = (page: BrowserPage) => page.evaluate<string>(`document.querySelector('${ROW} .note').innerText`);
const picked = (value: number) => `document.querySelector('${ROW} [data-value="${value}"]').getAttribute("aria-pressed") === "true"`;

let chrome: HeadlessChrome;
beforeAll(async () => { chrome = await launchChrome(); });
afterAll(async () => { await chrome?.close(); });

it("saves and redraws the plan estimate before Start and edits the remaining plan during a run", async () => {
  const files = prdDirectoryFiles();
  for (const name of Object.keys(PHASES)) delete files[name];
  const waits = ["None", "1", "2", "2", "3", "2", "3 and 4", "6"];
  for (const [index, dependencies] of waits.entries()) {
    const id = index + 1;
    files[`phase-${id}-returns.md`] = `# Phase ${id}: Returns ${id}\n\n## Acceptance criteria covered\nAC-RET-01\n\n## Phase dependencies\n${dependencies}\n`;
  }
  const plan = readPhasePlan(Object.entries(files).map(([fileName, markdown]) => ({ fileName, markdown })));
  const releasePath = "release-session";
  const harness = await createHarness({
    files,
    sessions: [{ actions: [{ text: "Working on the first phase." }, { waitForFile: releasePath }, { result: "Stopped" }, { exit: 0 }] }],
    engineOptions: { startPlan: plan, stopWaitMs: 50, killGraceMs: 50 },
  });
  const engine = harness.engine;
  try {
    writeSettings(harness.env, { fallback: { use: "threshold", thresholds: { claude_code: 95, codex: 95, cursor: 80 } } });
    engine.modelChoicesChanged();
    const token = engine.record.token;
    const directory = join(harness.repository, engine.paths.prdDirectoryFromRoot);
    const documents = documentsFound(directory, "customer-returns", plan, { designFile: "technical-design.md", assumptionsFile: "assumptions.md", phaseDocCount: waits.length, repositories: [] }, "acme-shop");
    const server = await startLocalServer({ engine, documents, port: 0, folderName: "customer-returns", featureName: "Customer returns", token });
    try {
      const origin = new URL(server.address).origin;
      const post = (phasesRun: unknown, commandId?: string) => fetch(origin + "/api/settings", {
        method: "POST", headers: { Origin: origin, "X-Kiln-Token": token, "Content-Type": "application/json", ...(commandId ? { "X-Kiln-Command-Id": commandId } : {}) },
        body: JSON.stringify({ phasesRun }),
      });
      for (const invalid of [null, {}, { choice: "parallel" }, { atMost: 4 }, { choice: "one_at_a_time", atMost: 2 }, { choice: "in_parallel", threshold: 90 }, { atMost: 3 }]) {
        expect((await post(invalid)).status, JSON.stringify(invalid)).toBe(400);
      }
      const initial = await fetch(origin + "/api/snapshot", { headers: { "X-Kiln-Token": token } });
      expect(await initial.json()).toMatchObject({
        settings: { phasesRun: { choice: "one_at_a_time" } },
        estimates: { 2: { tokenIncrease: 6 }, 3: { tokenIncrease: 8 } },
      });
      const page = await chrome.open(server.address, { width: 1200, height: 900 });
      try {
        await openTab(page, "settings");
        await page.waitFor(picked(1));
        expect(await cards(page)).toEqual(["✓ One at a time · One after another · No extra tokens", "Up to 2 at once · A third less time · About 6% more tokens", "Up to 3 at once · Half the time · About 8% more tokens"]);
        // One at a time has no order to draw, and nothing says anything about worktrees.
        expect(await rounds(page)).toBe("");
        expect(await note(page)).toBe("Worked out from this plan. The audits and the merge aren’t counted. More at once also reaches a usage limit sooner.");
        expect(await page.evaluate<string>(`document.querySelector('${ROW}').innerText`)).not.toMatch(/worktree|every phase works here/i);
        await page.click(`${ROW} [data-value="2"]`);
        await waitFor(() => readPrdRecord(harness.stateDirectory)?.settings.phasesRun?.max === 2);
        expect(await rounds(page)).toBe("phase 1, then phase 2, then phases 3 and 4 together, then phases 5 and 6 together, then phases 7 and 8 together");
        for (const limit of [1, 4]) {
          const refused = await post({ atMost: limit });
          expect(refused.status).toBe(400);
          expect(await refused.json()).toMatchObject({ reason: "The number of phases at once is 2 or 3." });
          expect(readPrdRecord(harness.stateDirectory)?.settings.phasesRun).toEqual({ max: 2 });
        }
        await page.click(`${ROW} [data-value="3"]`);
        await waitFor(() => readPrdRecord(harness.stateDirectory)?.settings.phasesRun?.max === 3);
        expect(await rounds(page)).toBe("phase 1, then phase 2, then phases 3, 4 and 6 together, then phases 5, 7 and 8 together");
        await page.navigate("location.reload()");
        await openTab(page, "settings");
        await page.waitFor(picked(3));
        if (process.env.KILN_SCREENSHOTS) writeFileSync(join(process.env.KILN_SCREENSHOTS, "parallel-setup.png"), await page.screenshot());

        await waitFor(() => engine.baseCheck === "ok");
        expect(await engine.start({ refinementConfirmed: true })).toEqual({ ok: true });
        await waitFor(() => engine.current?.processRunning === true && harness.claudeCalls().length === 1);
        expect(readPrdRecord(harness.stateDirectory)?.plan?.find(phase => phase.id === "7")?.waits).toEqual(["3", "4"]);
        // Under way: worked out for the seven phases that haven't started, and the first one carries on.
        await page.waitFor(`document.querySelector('${ROW} .note').innerText.startsWith("For the phases")`);
        expect(await note(page)).toBe("For the phases that haven’t started; phase 1 carries on. The audits and the merge aren’t counted. More at once also reaches a usage limit sooner.");
        expect(await cards(page)).toEqual(["One at a time · One after another · No extra tokens", "Up to 2 at once · A third less time · About 6% more tokens", "✓ Up to 3 at once · Half the time · About 8% more tokens"]);
        expect(await rounds(page)).toBe("phase 2, then phases 3, 4 and 6 together, then phases 5, 7 and 8 together");
        if (process.env.KILN_SCREENSHOTS) writeFileSync(join(process.env.KILN_SCREENSHOTS, "parallel-run-settings.png"), await page.screenshot());
        for (const [id, change, max] of [
          ["phase-run-keep-maximum", { choice: "in_parallel" }, 3],
          ["phase-run-maximum-two", { atMost: 2 }, 2],
          ["phase-run-maximum-three", { atMost: 3 }, 3],
        ] as const) {
          const response = await post(change, id);
          expect(response.status).toBe(200);
          expect(await response.json()).toMatchObject({ operation: { state: "completed", settings: { phases_run: "in_parallel", at_most: max } } });
          // These requests bypass the page. See 2 and then 3 on the live page before
          // clicking with its status token, even though the initial maximum was also 3.
          await page.waitFor(picked(max));
        }
        await page.click(`${ROW} [data-value="1"]`);
        await waitFor(() => readPrdRecord(harness.stateDirectory)?.settings.phasesRun === undefined);
        const echo = readPrdRecord(harness.stateDirectory)?.controlApplied?.settings;
        expect(echo?.phases_run).toBe("one_at_a_time");
        expect(echo?.at_most).toBeUndefined();
        const refused = await post({ atMost: 3 }, "phase-run-refused-maximum");
        expect(refused.ok).toBe(false);
        expect(await refused.json()).toMatchObject({ reason: expect.stringContaining("One phase runs at a time") });
        expect(readPrdRecord(harness.stateDirectory)?.settings.phasesRun).toBeUndefined();
        expect(harness.claudeCalls()).toHaveLength(1);
        await page.waitFor(picked(1));
        expect(await rounds(page)).toBe("");
        expect(page.problems).toEqual([]);
      } finally {
        if (existsSync(engine.worktreePath)) writeFileSync(join(engine.worktreePath, releasePath), "");
        await page.close();
      }
    } finally { await server.close(); }
  } finally { await harness.cleanup(); }
});

it("redraws the figures and the diagram as a choice is pressed, before it is saved, and leaves a separate PRD with an older dependency list as it was", async () => {
  const files = prdDirectoryFiles();
  for (const name of Object.keys(PHASES)) delete files[name];
  for (const [index, dependencies] of ["None", "1", "2", "2", "2", "2", "2"].entries()) {
    const id = index + 1;
    files[`phase-${id}-returns.md`] = `# Phase ${id}: Returns ${id}\n\n## Acceptance criteria covered\nAC-RET-01\n\n## Phase dependencies\n${dependencies}\n`;
  }
  // Gift cards uses the standard fixture, whose last phase's dependency list contains unreadable prose.
  const harness = await createHarness({ files, sessions: [], extraFolders: ["gift-cards"] });
  try {
    writeSettings(harness.env, { fallback: { use: "threshold", threshold: 95 } });
    harness.engine.modelChoicesChanged();
    const giftCards = await harness.engineFor("gift-cards");
    const openDocuments = async (engine: typeof harness.engine, folderName: string, featureName: string) => {
      const read = readPlanAt(harness.repository, engine.paths.prdDirectoryFromRoot);
      if (!read.ok) throw new Error(read.problem);
      engine.record.plan = recordedPlan(read.plan);
      const directory = join(harness.repository, engine.paths.prdDirectoryFromRoot);
      const documents = documentsFound(directory, folderName, read.plan, { designFile: "technical-design.md", assumptionsFile: "assumptions.md", phaseDocCount: read.plan.phases.length, repositories: [] }, "acme-shop");
      return startLocalServer({ engine, documents, port: 0, folderName, featureName, token: engine.record.token });
    };
    const returns = await openDocuments(harness.engine, "customer-returns", "Customer returns");
    try {
      const older = await openDocuments(giftCards, "gift-cards", "Gift cards");
      try {
        const first = await chrome.open(returns.address, { width: 1200, height: 900 });
        const second = await chrome.open(older.address, { width: 1200, height: 900 });
        try {
          const FIGURES = ["One at a time · One after another · No extra tokens", "Up to 2 at once · A quarter less time · About 4% more tokens", "Up to 3 at once · A third less time · About 6% more tokens"];
          const chosen = (figures: string[], value: number) => figures.map((one, index) => index === value - 1 ? `✓ ${one}` : one);
          // Where no two phases can run together, a choice says so.
          const NONE = ["One at a time · One after another · No extra tokens", "Up to 2 at once · No change · No extra tokens", "Up to 3 at once · No change · No extra tokens"];
          for (const page of [first, second]) { await openTab(page, "settings"); await page.waitFor(picked(1)); }
          expect(await cards(first)).toEqual(chosen(FIGURES, 1));
          expect(await cards(second)).toEqual(chosen(NONE, 1));
          await first.click(`${ROW} [data-value="2"]`);
          await waitFor(() => readPrdRecord(harness.stateDirectory)?.settings.phasesRun?.max === 2);
          expect(await rounds(first)).toBe("phase 1, then phase 2, then phases 3 and 4 together, then phases 5 and 6 together, then phase 7");
          expect(await first.evaluate(`(() => {
            const row = document.querySelector('${ROW}');
            const cards = [...row.querySelectorAll('[data-value]')].map(card => card.getBoundingClientRect());
            return {
              sideBySide: cards.every((card, index) => card.top === cards[0].top && card.height === cards[0].height && (index === 0 || cards[index - 1].right <= card.left)),
              ordered: cards[0].bottom <= row.querySelector('[data-rounds]').getBoundingClientRect().top,
            };
          })()`)).toEqual({ sideBySide: true, ordered: true });
          // Hold the real settings request before it leaves Chrome. The choice and the diagram change together while the saved choice is still 2.
          await first.evaluate(`(() => {
            const fetch = window.fetch;
            const gate = new Promise(resolve => {
              window.releaseSettingsRequest = () => { window.fetch = fetch; resolve(); };
            });
            window.fetch = async (url, init) => {
              if (url === '/api/settings' && init?.method === 'POST') await gate;
              return fetch(url, init);
            };
          })()`);
          try {
            await first.click(`${ROW} [data-value="3"]`);
            await first.waitFor(picked(3));
            expect(readPrdRecord(harness.stateDirectory)?.settings.phasesRun?.max).toBe(2);
            expect(await cards(first)).toEqual(chosen(FIGURES, 3));
            expect(await rounds(first)).toBe("phase 1, then phase 2, then phases 3, 4 and 5 together, then phases 6 and 7 together");
          } finally { await first.evaluate("window.releaseSettingsRequest()"); }
          await waitFor(() => readPrdRecord(harness.stateDirectory)?.settings.phasesRun?.max === 3);
          await second.navigate("location.reload()");
          await openTab(second, "settings");
          await second.waitFor(picked(1));
          await second.click(`${ROW} [data-value="3"]`);
          await second.waitFor(picked(3));
          expect(await cards(second)).toEqual(chosen(NONE, 3));
          expect(await rounds(second)).toBe("phase 1, then phase 2b, then phase 3");
          expect(readPrdRecord(harness.stateDirectory)?.settings.phasesRun).toEqual({ max: 3 });
        } finally { await Promise.all([first.close(), second.close()]); }
      } finally { await older.close(); }
    } finally { await returns.close(); }
  } finally { await harness.cleanup(); }
});
