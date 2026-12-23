import { existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, expect, it } from "vitest";
import { readPlanAt, recordedPlan } from "../engine/plan-reading.js";
import { documentsFound } from "../engine/snapshot.js";
import { readPhasePlan } from "../plan/phase-plan.js";
import { readPrdRecord } from "../state/records.js";
import { createHarness, waitFor } from "../test-support/engine-harness.js";
import { prdDirectoryFiles, PHASES } from "../test-support/fixture-documents.js";
import { launchChrome, type HeadlessChrome } from "../test-support/headless-chrome.js";
import { openTab } from "../test-support/prd-page.js";
import { writeSettings } from "../test-support/model-choices.js";
import { startLocalServer } from "./local-server.js";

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
        const text = "document.body.innerText";
        const choice = '[aria-label="Phases run"] button';
        const maximum = '[aria-label="At most, at once"] button';
        const fallback = () => page.evaluate<string[]>(`[...document.querySelectorAll(".phases-setting .fallback > span")].map(span => span.textContent)`);
        await openTab(page, "settings");
        await page.waitFor(`document.querySelector('${choice}[aria-pressed="true"]')?.textContent === "One at a time"`);
        expect(await page.evaluate(`document.querySelector('${maximum}')`)).toBeNull();
        expect(await fallback()).toEqual([]);
        await page.click(choice + ":last-child");
        await page.waitFor(`${text}.includes("Up to about 6% more") && ${text}.includes("At 90% of a limit")`);
        expect(await fallback()).toEqual(["Fallback", "At 90% of a limit while two phases are in progress on an account, 95% with one."]);
        const selectedNumbers = await page.evaluate<string[]>(`[...document.querySelectorAll('${maximum}')].map(button => button.textContent + ":" + button.getAttribute("aria-pressed"))`);
        expect(selectedNumbers).toEqual(["2:true", "3:false"]);
        expect(await page.evaluate('document.querySelector(".maximum-label").textContent')).toBe("At most, at once");
        for (const limit of [1, 4]) {
          const refused = await post({ atMost: limit });
          expect(refused.status).toBe(400);
          expect(await refused.json()).toMatchObject({ reason: "At most, at once takes 2 or 3." });
          expect(readPrdRecord(harness.stateDirectory)?.settings.phasesRun).toEqual({ max: 2 });
        }
        expect(await page.evaluate<string[]>('[...document.querySelectorAll(".phases-setting .parallel :is(button, input, select, textarea)")].map(control => control.textContent)')).toEqual(["2", "3"]);
        expect(await page.evaluate<string[]>('[...document.querySelectorAll(".phases-setting .figures dt")].map(figure => figure.textContent)')).toEqual(["Phases", "Time", "Tokens"]);
        const estimate = () => page.evaluate<string>('document.querySelector(".phases-setting .estimate").innerText');
        expect(await estimate()).toContain("A third less");
        expect(await estimate()).toContain("8 planned phases in the time of 5. Audits and delivery not counted.");
        expect(await estimate()).toContain("Phases the audits add are counted when they are added.");
        const diagramLabel = () => page.evaluate<string>('document.querySelector(".groups").getAttribute("aria-label")');
        expect(await diagramLabel()).toBe("Phase 1, then Phase 2, then Phases 3, 4 together, then Phases 5, 6 together, then Phases 7, 8 together");
        expect(await page.evaluate<string>(text)).not.toContain("Every phase works here in turn");
        expect(await page.evaluate<string>('document.querySelector(".phases-setting .parallel > p:last-child").innerText'))
          .toBe("Each phase that may run beside another gets a worktree of its own next to the PRD’s worktree. Kiln removes it once the phase has merged back.");
        await waitFor(() => readPrdRecord(harness.stateDirectory)?.settings.phasesRun?.max === 2);
        const mixedThresholds = { use: "threshold", thresholds: { claude_code: 95, codex: 85, cursor: 80 } } as const;
        const mixedText = "Each account's threshold drops 5 percentage points for each phase on it after the first, to a minimum of 1%.";
        writeSettings(harness.env, { fallback: mixedThresholds });
        engine.modelChoicesChanged();
        await page.waitFor('document.querySelector(".phases-setting .fallback")?.innerText.includes("drops 5 percentage points")');
        expect(await fallback()).toEqual(["Fallback", `${mixedText} Up to 2 phases at once.`]);
        writeSettings(harness.env, { fallback: { use: "threshold", thresholds: { claude_code: 95, codex: 95, cursor: 80 } } });
        engine.modelChoicesChanged();
        await page.waitFor(`${text}.includes("At 90% of a limit")`);
        await page.waitFor(`!document.querySelector('${maximum}:last-child').disabled`);
        await page.click(maximum + ":last-child");
        await page.waitFor(`${text}.includes("Half the time") && ${text}.includes("Up to about 8% more") && ${text}.includes("At 85% of a limit")`);
        expect(await fallback()).toEqual(["Fallback", "At 85% of a limit while three phases are in progress on an account, 90% with two, 95% with one."]);
        expect(await diagramLabel()).toBe("Phase 1, then Phase 2, then Phases 3, 4, 6 together, then Phases 5, 7, 8 together");
        await waitFor(() => readPrdRecord(harness.stateDirectory)?.settings.phasesRun?.max === 3);
        writeSettings(harness.env, { fallback: mixedThresholds });
        engine.modelChoicesChanged();
        await page.waitFor('document.querySelector(".phases-setting .fallback")?.innerText.includes("drops 5 percentage points")');
        expect(await fallback()).toEqual(["Fallback", `${mixedText} Up to 3 phases at once.`]);
        writeSettings(harness.env, { fallback: { use: "never" } });
        engine.modelChoicesChanged();
        await page.waitFor('document.querySelector(".phases-setting .estimate") && !document.querySelector(".phases-setting .fallback")');
        writeSettings(harness.env, { fallback: { use: "everything", threshold: 95 } });
        engine.modelChoicesChanged();
        await page.navigate("location.reload()");
        await page.waitFor('document.querySelector(".phases-setting .figures dd")');
        expect(await fallback()).toEqual([]);
        writeSettings(harness.env, { mode: "one_model", fallback: { use: "threshold", threshold: 95 } });
        engine.modelChoicesChanged();
        await page.navigate("location.reload()");
        await page.waitFor('document.querySelector(".phases-setting .figures dd")');
        expect(await fallback()).toEqual([]);
        writeSettings(harness.env, { fallback: { use: "threshold", thresholds: { claude_code: 95, codex: 95, cursor: 80 } } });
        engine.modelChoicesChanged();
        await page.navigate("location.reload()");
        await page.waitFor(`document.querySelector('${maximum}[aria-pressed="true"]')?.textContent === "3"`);
        if (process.env.KILN_SCREENSHOTS) {
          writeFileSync(join(process.env.KILN_SCREENSHOTS, "parallel-setup.png"), await page.screenshot());
          const narrow = await chrome.open(server.address, { width: 390, height: 844 });
          try {
            await narrow.waitFor('document.body.innerText.includes("Up to about 8% more")');
            expect(await narrow.evaluate<boolean>('document.documentElement.scrollWidth <= innerWidth')).toBe(true);
            writeFileSync(join(process.env.KILN_SCREENSHOTS, "parallel-setup-narrow.png"), await narrow.screenshot());
          } finally { await narrow.close(); }
        }

        await waitFor(() => engine.baseCheck === "ok");
        expect(await engine.start({ refinementConfirmed: true })).toEqual({ ok: true });
        await waitFor(() => engine.current?.processRunning === true && harness.claudeCalls().length === 1);
        expect(readPrdRecord(harness.stateDirectory)?.plan?.find(phase => phase.id === "7")?.waits).toEqual(["3", "4"]);
        await openTab(page, "settings");
        await page.waitFor(`document.querySelector('[aria-label="Change how phases run"]') && ${text}.includes("In parallel, up to 3 at once")`);
        const summaryRows = await page.evaluate<{ text: string; top: number }[]>(`(() => {
          const change = document.querySelector('[aria-label="Change how phases run"]');
          const row = change.closest(".summary");
          return [...row.querySelectorAll(".line-value > span"), change].map(element =>
            ({text: element.textContent, top: element.getBoundingClientRect().top}));
        })()`);
        expect(summaryRows.map(row => row.text)).toEqual(["Phases run", "In parallel, up to 3 at once", "Change"]);
        expect(summaryRows.every(row => Math.abs(row.top - summaryRows[0]!.top) < 5), JSON.stringify(summaryRows)).toBe(true);
        await page.click('[aria-label="Change how phases run"]');
        await page.waitFor(`${text}.includes("ESTIMATE FOR THE PHASES THAT HAVEN’T STARTED") && ${text}.includes("6 of 7")`);
        expect(await page.evaluate<string[]>(`[...document.querySelectorAll('${choice}')].map(button => button.textContent + ':' + button.getAttribute('aria-pressed'))`))
          .toEqual(["One at a time:false", "In parallel:true"]);
        expect(await page.evaluate<string[]>(`[...document.querySelectorAll('.phases-setting .parallel :is(button, input, select, textarea)')].map(control => control.textContent + ':' + control.getAttribute('aria-pressed'))`))
          .toEqual(["2:false", "3:true"]);
        expect(await fallback()).toEqual(["Fallback", "At 85% of a limit while three phases are in progress on an account, 90% with two, 95% with one."]);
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
          await page.waitFor(`document.querySelector('${maximum}[aria-pressed="true"]')?.textContent === "${max}"`);
        }
        await page.click(choice + ":first-child");
        await page.waitFor(`document.querySelector('${choice}[aria-pressed="true"]')?.textContent === "One at a time"`);
        await waitFor(() => readPrdRecord(harness.stateDirectory)?.settings.phasesRun === undefined);
        const echo = readPrdRecord(harness.stateDirectory)?.controlApplied?.settings;
        expect(echo?.phases_run).toBe("one_at_a_time");
        expect(echo?.at_most).toBeUndefined();
        const refused = await post({ atMost: 3 }, "phase-run-refused-maximum");
        expect(refused.ok).toBe(false);
        expect(await refused.json()).toMatchObject({ reason: expect.stringContaining("Choose In parallel first") });
        expect(readPrdRecord(harness.stateDirectory)?.settings.phasesRun).toBeUndefined();
        expect(harness.claudeCalls()).toHaveLength(1);
        await page.waitFor('!document.querySelector(".phases-setting .done").disabled');
        await page.click('.phases-setting .done');
        const sequentialSummary = await page.evaluate<{ text: string; top: number }[]>(`[...document.querySelectorAll('.phases-setting .summary :is(.line-value > span, button)')].map(element => ({text: element.textContent, top: element.getBoundingClientRect().top}))`);
        expect(sequentialSummary.map(row => row.text)).toEqual(["Phases run", "One at a time", "Change"]);
        expect(sequentialSummary.every(row => Math.abs(row.top - sequentialSummary[0]!.top) < 5)).toBe(true);
        await page.click('[aria-label="Change how phases run"]');
        expect(await page.evaluate(`document.querySelector('${choice}[aria-pressed="true"]').textContent`)).toBe("One at a time");
        expect(await page.evaluate(`document.querySelector('${maximum}')`)).toBeNull();
        expect(page.problems).toEqual([]);
      } finally {
        if (existsSync(engine.worktreePath)) writeFileSync(join(engine.worktreePath, releasePath), "");
        await page.close();
      }
    } finally { await server.close(); }
  } finally { await harness.cleanup(); }
});

it("redraws all three figures and offers the same choice on a separate PRD with an older dependency list", async () => {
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
          const choice = '[aria-label="Phases run"] button';
          const maximum = '[aria-label="At most, at once"] button';
          const choices = (page: typeof first) => page.evaluate(`(() => ({
            label: document.querySelector('.choice-label').textContent,
            buttons: [...document.querySelectorAll('${choice}')].map(button => [button.textContent, button.getAttribute('aria-pressed')]),
            belowFields: ['#worktree', '#branch'].every(selector => document.querySelector(selector).getBoundingClientRect().bottom <= document.querySelector('.choice-label').getBoundingClientRect().top),
          }))()`);
          const oneAtATime = { label: "Phases run", buttons: [["One at a time", "true"], ["In parallel", "false"]], belowFields: true };
          for (const page of [first, second]) {
            await page.waitFor(`document.querySelector('${choice}[aria-pressed="true"]')`);
            expect(await choices(page)).toEqual(oneAtATime);
          }
          const figures = (page: typeof first) => page.evaluate<string[][]>(`[...document.querySelectorAll('.figures > div')].map(figure => [...figure.querySelectorAll('dt, dd')].map(line => line.textContent))`);
          const groups = (page: typeof first) => page.evaluate<string[][]>(`[...document.querySelectorAll('.groups .group')].map(group => [...group.querySelectorAll('.phase')].map(phase => phase.textContent))`);
          await first.click(choice + ":last-child");
          await first.waitFor(`document.querySelector('.figures') && !document.querySelector('${maximum}:last-child').disabled`);
          expect(await figures(first)).toEqual([
            ["Phases", "4 of 7", "can run beside another"],
            ["Time", "A quarter less", "7 planned phases in the time of 5. Audits and delivery not counted."],
            ["Tokens", "Up to about 4% more", "Merging phases back and re-running tests"],
          ]);
          expect(await groups(first)).toEqual([["1"], ["2"], ["3", "4"], ["5", "6"], ["7"]]);
          expect(await first.evaluate(`(() => {
            const bounds = selector => document.querySelector(selector).getBoundingClientRect();
            const figures = [...document.querySelectorAll('.figures > div')].map(figure => figure.getBoundingClientRect());
            const sections = ['.maximum-label', '.estimate > .eyebrow', '.figures', '.groups', '.fallback', '.parallel > p:last-child'].map(bounds);
            return {
              heading: document.querySelector('.estimate > .eyebrow').textContent,
              sideBySide: figures.every((figure, index) => figure.top === figures[0].top && (index === 0 || figures[index - 1].right <= figure.left)),
              ordered: sections.every((section, index) => index === 0 || sections[index - 1].bottom <= section.top),
            };
          })()`)).toEqual({ heading: "Estimate for this plan", sideBySide: true, ordered: true });
          // Hold the real settings request before it leaves Chrome. All outputs must change together while the saved choice is still 2.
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
            await first.click(maximum + ":last-child");
            const selected = await first.evaluate(`document.querySelector('${maximum}[aria-pressed="true"]').textContent`);
            expect(selected).toBe("3");
            expect(readPrdRecord(harness.stateDirectory)?.settings.phasesRun?.max).toBe(2);
            expect(await figures(first)).toEqual([
              ["Phases", "5 of 7", "can run beside another"],
              ["Time", "A third less", "7 planned phases in the time of 4. Audits and delivery not counted."],
              ["Tokens", "Up to about 6% more", "Merging phases back and re-running tests"],
            ]);
            expect(await groups(first)).toEqual([["1"], ["2"], ["3", "4", "5"], ["6", "7"]]);
            expect(await first.evaluate("document.querySelector('.fallback').textContent"))
              .toContain("At 85% of a limit while three phases are in progress on an account, 90% with two, 95% with one.");
          } finally { await first.evaluate("window.releaseSettingsRequest()"); }
          await waitFor(() => readPrdRecord(harness.stateDirectory)?.settings.phasesRun?.max === 3);
          await second.navigate("location.reload()");
          await second.waitFor(`document.querySelector('${choice}[aria-pressed="true"]')`);
          expect(await choices(second)).toEqual(oneAtATime);

          await second.click(choice + ":last-child");
          await second.waitFor(`document.querySelector('.figures') && !document.querySelector('${maximum}:last-child').disabled`);
          expect(await figures(second)).toEqual([
            ["Phases", "0 of 3", "can run beside another"],
            ["Time", "No change", "3 planned phases, one after another. Audits and delivery not counted."],
            ["Tokens", "No change", "No extra merges from running together"],
          ]);
          expect(await groups(second)).toEqual([["1"], ["2b"], ["3"]]);
          expect(await second.evaluate("document.querySelector('.diagram p').textContent"))
            .toBe("No planned phase can run beside another. Phases the audits add may still run together and are counted when they are added.");
          expect(await second.evaluate(`document.querySelector('${choice}[aria-pressed="true"]').textContent`)).toBe("In parallel");
          expect(readPrdRecord(harness.stateDirectory)?.settings.phasesRun).toEqual({ max: 3 });
        } finally { await Promise.all([first.close(), second.close()]); }
      } finally { await older.close(); }
    } finally { await returns.close(); }
  } finally { await harness.cleanup(); }
});
