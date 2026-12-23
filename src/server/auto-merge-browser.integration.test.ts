// Auto merge when done in the run's settings in real Chrome, from the built view under Kiln's Content Security
// Policy (Kiln After Delivery AC-MERGE-10; the Kiln Auto Merge When Done prototype): switching it on asks first,
// naming the base branch and its CI/CD, and saves only once confirmed; Cancel saves nothing; switching it off
// saves at once with no question. What the engine does with it is proved in
// src/engine/auto-merge-when-done.integration.test.ts.
import { afterEach, expect, it } from "vitest";
import { RUNNING_NOW, runningRepositoriesSnapshot, runningSnapshot } from "../test-support/sample-snapshots.js";
import { launchChrome, type HeadlessChrome } from "../test-support/headless-chrome.js";
import { openTab } from "../test-support/prd-page.js";
import { serveViewFixture, type ViewFixtureServer } from "../test-support/view-fixture-server.js";

let chrome: HeadlessChrome | undefined;
let server: ViewFixtureServer | undefined;
afterEach(async () => { await chrome?.close(); await server?.close(); chrome = undefined; server = undefined; });

const SWITCH = `document.querySelector("[data-auto-merge] input[type=checkbox]")`;
const DIALOG = `document.querySelector("[data-auto-merge] [role=alertdialog]")`;
const saves = () => server!.commands.filter(command => command.startsWith("POST /api/settings"));
const withAutoMerge = (on: boolean) => { const snapshot = runningSnapshot(); snapshot.settings.autoMerge = { on, canChange: true }; return snapshot; };

it("asks before switching Auto merge when done on, saves only once confirmed, and switches off without asking", async () => {
  server = await serveViewFixture({ port: 0, folder: "customer-returns", snapshot: withAutoMerge(false) });
  chrome = await launchChrome();
  const page = await chrome.open(server.address, { clock: RUNNING_NOW, timeZone: "America/New_York" });
  await openTab(page, "settings");
  await page.waitFor(SWITCH);

  await page.click("[data-auto-merge] input[type=checkbox]");
  await page.waitFor(DIALOG);
  expect(await page.evaluate<boolean>(`${SWITCH}.checked`)).toBe(false);
  const asked = (await page.evaluate<string>(`${DIALOG}.innerText`)).replace(/\s+/g, " ").trim();
  expect(asked).toBe("Merge into develop as soon as every phase is done? When the pull request opens, Kiln starts the merge session without waiting for you. It brings develop in, resolves conflicts, waits for the required checks and merges. CI/CD on develop may deploy once it lands. Auto merge when done Cancel");
  await page.evaluate(`[...${DIALOG}.querySelectorAll("button")].find(b => b.textContent.trim() === "Cancel").click()`);
  await page.waitFor(`!${DIALOG}`);
  expect(saves()).toEqual([]);

  await page.click("[data-auto-merge] input[type=checkbox]");
  await page.waitFor(DIALOG);
  await page.evaluate(`[...${DIALOG}.querySelectorAll("button")].find(b => b.textContent.trim() === "Auto merge when done").click()`);
  await page.waitFor(`!${DIALOG}`);
  expect(saves()).toEqual(['POST /api/settings {"autoMerge":true}']);

  // Kiln answers with it on; switching it off saves at once.
  server.send("snapshot", withAutoMerge(true));
  await page.waitFor(`${SWITCH}.checked`);
  await page.click("[data-auto-merge] input[type=checkbox]");
  for (let wait = 0; saves().length < 2 && wait < 100; wait++) await new Promise(resolve => setTimeout(resolve, 50));
  expect(await page.evaluate<boolean>(`!!${DIALOG}`)).toBe(false);
  expect(saves()).toEqual(['POST /api/settings {"autoMerge":true}', 'POST /api/settings {"autoMerge":false}']);

  // With several repositories, the question names each one's base branch.
  const several = runningRepositoriesSnapshot();
  several.settings.autoMerge = { on: false, canChange: true, bases: [{ label: "storefront", baseBranch: "develop" }, { label: "notifications", baseBranch: "main" }] };
  server.send("snapshot", several);
  await page.waitFor(`!${SWITCH}.checked && !${SWITCH}.disabled`);
  await page.click("[data-auto-merge] input[type=checkbox]");
  await page.waitFor(DIALOG);
  expect((await page.evaluate<string>(`${DIALOG}.innerText`)).replace(/\s+/g, " ").trim()).toBe("Merge into these branches as soon as every phase is done? storefront into develop notifications into main When the pull requests open, Kiln starts the merge session without waiting for you. It brings each base branch in, resolves conflicts, waits for the required checks and merges. Their CI/CD may deploy once a merge lands. Auto merge when done Cancel");
  expect(page.problems).toEqual([]);
});
