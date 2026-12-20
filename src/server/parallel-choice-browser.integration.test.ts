import { existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";
import { documentsFound } from "../engine/snapshot.js";
import { readPhasePlan } from "../plan/phase-plan.js";
import { readPrdRecord } from "../state/records.js";
import { createHarness, waitFor } from "../test-support/engine-harness.js";
import { prdDirectoryFiles, PHASES } from "../test-support/fixture-documents.js";
import { launchChrome } from "../test-support/headless-chrome.js";
import { writeSettings } from "../test-support/model-choices.js";
import { startLocalServer } from "./local-server.js";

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
      const chrome = await launchChrome();
      try {
        const page = await chrome.open(server.address, { width: 1200, height: 900 });
        const text = "document.body.innerText";
        const choice = '[aria-label="Phases run"] button';
        const maximum = '[aria-label="At most, at once"] button';
        const fallback = () => page.evaluate<string[]>(`[...document.querySelectorAll(".phases-setting .fallback > span")].map(span => span.textContent)`);
        await page.waitFor(`document.querySelector('${choice}[aria-pressed="true"]')?.textContent === "One at a time"`);
        expect(await page.evaluate(`document.querySelector('${maximum}')`)).toBeNull();
        expect(await fallback()).toEqual([]);
        await page.click(choice + ":last-child");
        await page.waitFor(`${text}.includes("Up to about 6% more") && ${text}.includes("At 90% of a limit")`);
        expect(await fallback()).toEqual(["Fallback", "At 90% of a limit while two phases are in progress on an account, 95% with one."]);
        const selectedNumbers = await page.evaluate<string[]>(`[...document.querySelectorAll('${maximum}')].map(button => button.textContent + ":" + button.getAttribute("aria-pressed"))`);
        expect(selectedNumbers).toEqual(["2:true", "3:false"]);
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
        await page.waitFor(`document.querySelector('[aria-label="Change how phases run"]') && ${text}.includes("In parallel, up to 3 at once")`);
        const summaryRows = await page.evaluate<{ text: string; top: number }[]>(`(() => {
          const change = document.querySelector('[aria-label="Change how phases run"]');
          const row = change.closest(".summary");
          return [...row.querySelectorAll(".line-value > span"), change].map(element =>
            ({text: element.textContent, top: element.getBoundingClientRect().top}));
        })()`);
        expect(summaryRows.every(row => Math.abs(row.top - summaryRows[0]!.top) < 5), JSON.stringify(summaryRows)).toBe(true);
        await page.click('[aria-label="Change how phases run"]');
        await page.waitFor(`${text}.includes("ESTIMATE FOR THE PHASES THAT HAVEN’T STARTED") && ${text}.includes("6 of 7")`);
        expect(await fallback()).toEqual(["Fallback", "At 85% of a limit while three phases are in progress on an account, 90% with two, 95% with one."]);
        if (process.env.KILN_SCREENSHOTS) writeFileSync(join(process.env.KILN_SCREENSHOTS, "parallel-run-settings.png"), await page.screenshot());
        for (const [id, change, max] of [
          ["phase-run-maximum-two", { atMost: 2 }, 2],
          ["phase-run-maximum-three", { atMost: 3 }, 3],
          ["phase-run-keep-maximum", { choice: "in_parallel" }, 3],
        ] as const) {
          const response = await post(change, id);
          expect(response.status).toBe(200);
          expect(await response.json()).toMatchObject({ operation: { state: "completed", settings: { phases_run: "in_parallel", at_most: max } } });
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
        expect(page.problems).toEqual([]);
      } finally {
        if (existsSync(engine.worktreePath)) writeFileSync(join(engine.worktreePath, releasePath), "");
        await chrome.close();
      }
    } finally { await server.close(); }
  } finally { await harness.cleanup(); }
});
