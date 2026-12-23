// Built browser UI: Allow early merges on the Settings tab and at a stop, with long names, on a phone and a desktop.
import { afterEach, expect, it } from "vitest";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { documentsFoundSnapshot, needsYouMessageSnapshot, RUNNING_NOW } from "../test-support/sample-snapshots.js";
import { launchChrome, type HeadlessChrome } from "../test-support/headless-chrome.js";
import { openTab } from "../test-support/prd-page.js";
import { sampleSettingsRows } from "../test-support/sample-tabs.js";
import { serveViewFixture, type ViewFixtureServer } from "../test-support/view-fixture-server.js";
let chrome: HeadlessChrome | undefined;
let server: ViewFixtureServer | undefined;
afterEach(async () => { await chrome?.close(); await server?.close(); chrome = undefined; server = undefined; });
it.each([390, 1280])("names every branch without environment inputs at %s pixels and disables grants while checking", async width => {
  const setup = documentsFoundSnapshot();
  setup.repositories[0]!.github = "github.com/acme/pricing";
  setup.repositories[0]!.name = "pricing";
  setup.repositories[0]!.label = "pricing";
  setup.repositories[0]!.baseBranch = "develop";
  const long = { ...setup.repositories[0]!, name: "long-repository-name-".repeat(4), label: "long-repository-name-".repeat(4), github: `github.com/example/${"long-repository-name-".repeat(4)}`, baseBranch: "development-integration-".repeat(4) };
  setup.repositories.push(long);
  const unavailable = { ...setup.repositories[0]!, name: "unavailable", label: "unavailable", baseBranch: "" };
  delete unavailable.github;
  setup.repositories.push(unavailable);
  setup.settingsRows = sampleSettingsRows({}, {}, { mergeBranches: setup.repositories.map(one => ({ label: one.label, covered: false, setUp: false, ...(one.github ? { target: { repository: one.github, baseBranch: one.baseBranch } } : {}) })) });
  server = await serveViewFixture({ port: 0, folder: "customer-returns", snapshot: setup });
  chrome = await launchChrome();
  const page = await chrome.open(server.address, { width, height: 900, clock: RUNNING_NOW });
  await openTab(page, "settings");
  const ROW = "[data-setting=early_merges]";
  await page.waitFor(`document.querySelector("${ROW}")`);
  // One switch for every branch, which its line names; nothing about environments, and no list of cards.
  const words = await page.evaluate<string>(`document.querySelector("${ROW}").innerText`);
  expect(words).toContain(`Merge into develop in pricing and ${long.baseBranch} in ${long.label} during the build`);
  expect(words).not.toContain("non-production");
  expect(await page.evaluate(`document.querySelectorAll('.merge-target').length`)).toBe(0);
  await page.click(`${ROW} [role=switch]`);
  await page.waitFor(`document.querySelector("[data-settings-tab] [role=alertdialog]")`);
  expect(await page.evaluate<string>(`document.querySelector("[data-settings-tab] [role=alertdialog]").innerText`)).toContain("unavailable isn’t covered: Kiln can’t read its base branch yet.");
  const capture = async (state: string, within: string) => {
    const layout = await page.evaluate<{ width: number; scroll: number; right: number }>(`(() => { const e=document.querySelector("${within}");return {width:e.clientWidth,scroll:e.scrollWidth,right:e.getBoundingClientRect().right};})()`);
    expect(layout.scroll).toBeLessThanOrEqual(layout.width + 1);
    expect(layout.right).toBeLessThanOrEqual(width);
    const folder = process.env.KILN_SCREENSHOTS;
    if (folder) { mkdirSync(folder, { recursive: true }); writeFileSync(join(folder, `early-merges-${state}-${width}.png`), await page.screenshot()); }
  };
  await capture("setup", "[data-settings-tab]");
  const stopped = needsYouMessageSnapshot();
  stopped.repositories = setup.repositories;
  stopped.developmentDelivery = { executionId: "layout", revision: 0, authorization: { revision: 0, enabled: false, grants: [] }, assessments: [], splits: [], checkpoints: [], repositoryResults: [] };
  // It stands on the stopped work's card, for what that work asks to merge into (Kiln Follow Your Run UI AC-KEEP-01).
  stopped.needsYou!.earlyMergeRequest = stopped.repositories.map(repository => repository.name);
  server.send("snapshot", stopped);
  await page.waitFor(`document.querySelector('[data-work-card] .merge-target button')`);
  expect(await page.evaluate(`document.querySelector('.merge-target button').disabled`)).toBe(false);
  expect(await page.evaluate(`document.querySelector('.merge-target h4').textContent`)).toBe("Allow merging into pricing / develop");
  expect(await page.evaluate(`document.querySelectorAll('.delivery input').length`)).toBe(0);
  expect(await page.evaluate(`document.querySelector('.merge-target:last-child button').disabled`)).toBe(true);
  await capture("needs-you", ".delivery");
  stopped.needsYou!.checking = true; server.send("snapshot", stopped);
  await page.waitFor(`document.querySelector('.merge-target button').disabled`);
  expect(page.problems).toEqual([]);
});
