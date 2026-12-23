// Allow early merges in the run's settings in real Chrome, from the built view under Kiln's Content Security
// Policy (Kiln Development Deployments AC-PERMIT-04; the Kiln Run Settings and Early Merges prototype):
// switching it on asks first, naming each repository with its base, and saves only once confirmed; Cancel
// saves nothing; switching it off saves at once with no question. What the engine does with the change is
// proved in src/engine/development-grants.integration.test.ts.
import { afterEach, expect, it } from "vitest";
import type { Snapshot } from "../engine/snapshot.js";
import { RUNNING_NOW, runningRepositoriesSnapshot, runningSnapshot } from "../test-support/sample-snapshots.js";
import { launchChrome, type HeadlessChrome } from "../test-support/headless-chrome.js";
import { openTab } from "../test-support/prd-page.js";
import { serveViewFixture, type ViewFixtureServer } from "../test-support/view-fixture-server.js";

let chrome: HeadlessChrome | undefined;
let server: ViewFixtureServer | undefined;
afterEach(async () => { await chrome?.close(); await server?.close(); chrome = undefined; server = undefined; });

const SWITCH = `document.querySelector("[data-early-merges] input[type=checkbox]")`;
const saves = () => server!.commands.filter(command => command.startsWith("POST /api/settings"));

it("asks before switching early merges on, saves only once confirmed, and switches off without asking", async () => {
  const snapshot = runningRepositoriesSnapshot();
  server = await serveViewFixture({ port: 0, folder: "customer-returns", snapshot });
  chrome = await launchChrome();
  const page = await chrome.open(server.address, { clock: RUNNING_NOW, timeZone: "America/New_York" });
  await openTab(page, "settings");
  await page.waitFor(SWITCH);
  const dialog = `document.querySelector("[data-early-merges] [role=alertdialog]")`;

  await page.click("[data-early-merges] input[type=checkbox]");
  await page.waitFor(dialog);
  expect(await page.evaluate<boolean>(`${SWITCH}.checked`)).toBe(false);
  const asked = (await page.evaluate<string>(`${dialog}.innerText`)).replace(/\s+/g, " ").trim();
  expect(asked).toBe("Let Kiln merge into these branches before the PRD finishes? product into main returns-api into develop storefront into develop notifications into main Their CI/CD may deploy as soon as a merge lands. Required checks and reviews still apply. The session working now carries on without it; the next one can merge. Allow early merges Cancel");
  // Cancel asks nothing more and saves nothing.
  await page.evaluate(`[...${dialog}.querySelectorAll("button")].find(b => b.textContent.trim() === "Cancel").click()`);
  await page.waitFor(`!${dialog}`);
  expect(saves()).toEqual([]);

  await page.click("[data-early-merges] input[type=checkbox]");
  await page.waitFor(dialog);
  await page.evaluate(`[...${dialog}.querySelectorAll("button")].find(b => b.textContent.trim() === "Allow early merges").click()`);
  await page.waitFor(`!${dialog}`);
  expect(saves()).toEqual(['POST /api/settings {"earlyMerges":true}']);

  // Kiln answers with the switch on, waiting for the next session; switching it off saves at once.
  const on = runningRepositoriesSnapshot();
  on.settings.earlyMerges = { ...on.settings.earlyMerges!, on: true, pending: true };
  server.send("snapshot", on);
  await page.waitFor(`document.body.innerText.includes("Starts with the next session.")`);
  expect(await page.evaluate<boolean>(`${SWITCH}.checked`)).toBe(true);
  await page.click("[data-early-merges] input[type=checkbox]");
  for (let wait = 0; saves().length < 2 && wait < 100; wait++) await new Promise(resolve => setTimeout(resolve, 50));
  expect(await page.evaluate<boolean>(`!!${dialog}`)).toBe(false);
  expect(saves()).toEqual(['POST /api/settings {"earlyMerges":true}', 'POST /api/settings {"earlyMerges":false}']);

  // The statement starts collapsed and opens to its lines.
  expect(await page.evaluate<boolean>(`document.querySelector("[data-early-merges] details").open`)).toBe(false);
  await page.click("[data-early-merges] summary");
  await page.waitFor(`document.querySelector("[data-early-merges] details").open`);
  expect(await page.evaluate<string>(`document.querySelector("[data-early-merges] details").innerText`)).toContain("Merges into the base branch early when a phase needs a deployment");
  expect(page.problems).toEqual([]);
});

it("saves the requirements' Allow early merges beside Start the build at once, with no question (AC-PERMIT-01)", async () => {
  const base = runningSnapshot();
  const snapshot: Snapshot = { ...base, feature: { ...base.feature, state: "final_review" }, requirements: {
    origin: { kind: "prd", path: "docs/changes/return-labels", title: "Return labels", files: ["docs/changes/return-labels/return-labels-prd.md"], commit: "b".repeat(40), committedAt: "2026-11-27T14:05:00Z" },
    plan: { status: "none", agent: "Claude Code", canReadAgain: true }, rows: [{ key: "build", title: "Build", state: "planned" }], feedback: [],
    review: { kind: "final", file: "docs/changes/return-labels/return-labels-stakeholder-review.html", readySince: "2026-11-27T15:00:00Z", openAssumptions: 0, freshSessionCommand: "claude" }, build: { refinementConfirmation: "not_needed" },
  } };
  server = await serveViewFixture({ port: 0, folder: "customer-returns", snapshot });
  chrome = await launchChrome();
  const page = await chrome.open(server.address, { clock: RUNNING_NOW, timeZone: "America/New_York" });
  await openTab(page, "settings");
  await page.waitFor(SWITCH);
  await page.click("[data-early-merges] input[type=checkbox]");
  for (let wait = 0; !saves().length && wait < 100; wait++) await new Promise(resolve => setTimeout(resolve, 50));
  expect(saves()).toEqual(['POST /api/settings {"earlyMerges":true}']);
  expect(await page.evaluate<boolean>(`!!document.querySelector("[data-early-merges] [role=alertdialog]")`)).toBe(false);
  expect(page.problems).toEqual([]);
});
