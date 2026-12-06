// The Models card on Documents found in real Chrome against a real engine and real settings files
// (Kiln Accounts and Usage AC-MODELS-01, AC-MODELS-02, AC-NAME-01; mockups 1 and 10 E and F),
// from the built view under Kiln's Content Security Policy. The card says how models are picked in
// two labelled settings, follows the settings files as they change, has no control of its own, and
// its one link, Change in Model defaults, opens Model defaults for this PRD in the page. Only a real
// browser shows the files reaching the card and a person's click reaching the other page.
import { afterEach, expect, it } from "vitest";
import { createHarness, type Harness } from "../test-support/engine-harness.js";
import { documentsFoundSnapshot } from "../test-support/sample-snapshots.js";
import { writePrdSettings, writeSettings } from "../test-support/model-choices.js";
import { launchChrome, type BrowserPage, type HeadlessChrome } from "../test-support/headless-chrome.js";
import { readPlanAt, recordedPlan } from "../engine/plan-reading.js";
import { startLocalServer, type LocalServer } from "./local-server.js";

let h: Harness | undefined;
let server: LocalServer | undefined;
let chrome: HeadlessChrome | undefined;
afterEach(async () => { await chrome?.close(); await server?.close(); await h?.cleanup(); chrome = undefined; server = undefined; h = undefined; });

/** Customer returns' Documents found, with the Model defaults file as `before` wrote it. */
async function opened(before: (h: Harness) => void = () => {}) {
  h = await createHarness({ sessions: [] });
  const read = readPlanAt(h.repository, "docs/prds/customer-returns");
  if (!read.ok) throw new Error(read.problem);
  h.engine.record.plan = recordedPlan(read.plan);
  before(h);
  await h.engine.refreshAgents();
  server = await startLocalServer({ engine: h.engine, documents: documentsFoundSnapshot().documents!, port: 0, folderName: "customer-returns", featureName: "Customer returns", token: h.engine.record.token });
  chrome = await launchChrome();
  const page = await chrome.open(server.address, { width: 1200 });
  await page.waitFor(`document.querySelector("[data-models-card]") !== null`);
  return { h, page };
}

const card = (page: BrowserPage) => page.evaluate<string>(`document.querySelector("[data-models-card]").innerText.replace(/\\s+/g, " ").trim()`);

it("shows how models are picked in two labelled settings that follow the settings files, with no control of its own, and its link opens Model defaults (AC-MODELS-01, AC-MODELS-02)", async () => {
  const { h, page } = await opened(h => writeSettings(h.env, { fallback: { use: "threshold", threshold: 90 } }));

  // At a threshold: each account the run uses that has usage limits, with the threshold the settings give its agent.
  expect(await page.evaluate<string>(`document.querySelector("[data-models-card]").dataset.modelsMode`)).toBe("recommended");
  expect(await card(page)).toMatch(/^Models Using Model for each kind of work Fallbacks At each account's threshold (Claude Code 90%( · |\s)?)+Change in Model defaults$/);
  // Nothing in the card acts, and nothing on the page switches the way models are picked or changes the one model.
  expect(await page.evaluate<number>(`document.querySelector("[data-models-card]").querySelectorAll("input, select, button, textarea").length`)).toBe(0);
  const offered = `document.querySelector('input[name="prd-mode"]') !== null || document.querySelector('[aria-label^="One model for"]') !== null || [...document.querySelectorAll("button")].some(b => b.textContent.trim() === "Use my defaults here")`;
  expect(await page.evaluate<boolean>(offered)).toBe(false);
  expect(await page.evaluate<string>(`document.body.innerText`)).not.toContain("Recommended model for each phase");

  // The settings change on disk, as a save on Model defaults or a command writes them: the card follows.
  writeSettings(h.env, { fallback: { use: "never" } });
  await page.waitFor(`document.querySelector("[data-models-card]").innerText.includes("A phase waits at its account's limit.")`);
  expect(await card(page)).toBe("Models Using Model for each kind of work Fallbacks Off A phase waits at its account's limit. Change in Model defaults");
  writePrdSettings(h.stateDirectory, { mode: "one_model", oneModel: { agentId: "claude_code", family: "opus", effort: "high" } });
  await page.waitFor(`document.querySelector("[data-own-settings]") !== null`);
  expect(await card(page)).toMatch(/^Models Using One model for everything Claude Code · Opus \d+(\.\d+)* · high Fallbacks Not used One model has no fallback\. At a usage limit this PRD waits and picks up again\. This PRD has its own settings\. Change in Model defaults$/);
  expect(await page.evaluate<string>(`document.querySelector("[data-models-card]").dataset.modelsMode`)).toBe("one_model");
  expect(await page.evaluate<boolean>(offered)).toBe(false);

  // The one link opens Model defaults for this PRD, inside the page.
  await page.evaluate(`[...document.querySelectorAll("[data-models-card] a")].find(a => a.textContent.trim() === "Change in Model defaults").click()`);
  await page.waitFor(`location.pathname === "/customer-returns/model-defaults" && /Model/.test(document.querySelector("h1")?.textContent ?? "")`);
  expect(await page.evaluate<boolean>(`document.querySelector("[data-models-card]") === null`)).toBe(true);
  expect(page.problems).toEqual([]);
});
