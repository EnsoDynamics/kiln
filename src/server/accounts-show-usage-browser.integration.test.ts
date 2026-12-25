// Show usage and Hide usage on an account the run doesn't use, pressed in real Chrome on the built
// view under Show every limit (Kiln Accounts and Usage AC-ACCT-04, Kiln Follow Your Run UI AC-ACCOUNTS-01): the one line opens into the full entry in place, and
// Hide usage brings the line back. What the server puts in the entry is proved in
// src/engine/accounts.test.ts; the server render of both forms in view/src/components/AccountsCard.test.ts.
import { afterEach, expect, it } from "vitest";
import { accountsSample, RUNNING_NOW, runningSnapshot } from "../test-support/sample-snapshots.js";
import { launchChrome, type BrowserPage, type HeadlessChrome } from "../test-support/headless-chrome.js";
import { serveViewFixture, type ViewFixtureServer } from "../test-support/view-fixture-server.js";

let chrome: HeadlessChrome | undefined;
let server: ViewFixtureServer | undefined;
afterEach(async () => { await chrome?.close(); await server?.close(); chrome = undefined; server = undefined; });

/** Cursor CLI's entry, as an expression the page evaluates. */
const CURSOR = `[...document.querySelectorAll(".acct")].find(one => one.querySelector(".aname")?.textContent === "Cursor CLI")`;
const cursorState = (page: BrowserPage) => page.evaluate<{ text: string; meters: string[]; place: number }>(`(() => {
  const entry = ${CURSOR};
  return { text: entry.innerText.replace(/\\s+/g, " ").trim(), meters: [...entry.querySelectorAll("[role=meter]")].map(one => one.getAttribute("aria-label")), place: [...document.querySelectorAll(".acct")].indexOf(entry) };
})()`);
const press = (page: BrowserPage, label: string) => page.evaluate(`(() => { [...${CURSOR}.querySelectorAll("button")].find(one => one.textContent === ${JSON.stringify(label)}).click(); return true; })()`);

it("Show usage opens the one line into the full entry in place, and Hide usage closes it", async () => {
  const snapshot = runningSnapshot();
  snapshot.accounts = accountsSample("near_limit");
  server = await serveViewFixture({ port: 0, folder: "customer-returns", snapshot });
  chrome = await launchChrome();
  const page = await chrome.open(server.address, { clock: RUNNING_NOW, timeZone: "America/New_York" });
  // No choice of this PRD names Cursor CLI, so it is listed only once every limit is shown.
  await page.waitFor(`document.querySelector("[data-every-limit]")`);
  expect(await page.evaluate(`!!${CURSOR}`)).toBe(false);
  await page.click("[data-every-limit]");
  await page.waitFor(`${CURSOR}`);

  const line = await cursorState(page);
  expect(line.text).toBe("Cursor CLI Always-approve Not used by this run Cursor models 64% used, resets in 14d Show usage");
  expect(line.meters).toEqual([]);

  await press(page, "Show usage");
  await page.waitFor(`${CURSOR}.innerText.includes("Hide usage")`);
  const opened = await cursorState(page);
  expect(opened.text).toMatch(/^Cursor CLI Always-approve Not used by this run sam@acme\.example · Pro plan Hide usage Cursor models resets in 14d 64% /);
  // Cursor CLI gives no figure for the pool other providers' models draw on.
  expect(opened.text).toContain("Cursor models resets in 14d 64% Other models Not reported");
  expect(opened.text).not.toContain("Show usage");
  expect(opened.meters).toHaveLength(1);
  // In place: the entry keeps its position in the card.
  expect(opened.place).toBe(line.place);

  await press(page, "Hide usage");
  await page.waitFor(`${CURSOR}.innerText.includes("Show usage")`);
  expect(await cursorState(page)).toEqual(line);
  expect(page.problems).toEqual([]);
});

// Cursor CLI's Always-approve tag (Kiln Cursor CLI and Ordered Fallbacks AC-RUN-08): its explanation
// shows only when the tag is pointed at, its information control focused, or pressed.
it("shows why Cursor runs in always-approve mode on pointing, focus and press, and hides it otherwise", async () => {
  const snapshot = runningSnapshot();
  snapshot.accounts = accountsSample("near_limit");
  server = await serveViewFixture({ port: 0, folder: "customer-returns", snapshot });
  chrome = await launchChrome();
  const page = await chrome.open(server.address, { clock: RUNNING_NOW, timeZone: "America/New_York", width: 1200 });
  const tag = "[data-always-approve]";
  await page.waitFor(`document.querySelector("[data-every-limit]")`);
  await page.click("[data-every-limit]");
  await page.waitFor(`document.querySelector(${JSON.stringify(tag)})`);
  expect(await page.evaluate<string[]>(`[...document.querySelectorAll(${JSON.stringify(tag)})].map(one => one.closest(".acct").querySelector(".aname").textContent)`)).toEqual(["Cursor CLI"]);
  const shown = () => page.evaluate<string>(`getComputedStyle(document.querySelector(${JSON.stringify(`${tag} [role="tooltip"]`)})).display`);
  const button = `document.querySelector(${JSON.stringify(`${tag} button.info`)})`;

  await page.pointAt(undefined);
  expect(await shown()).toBe("none");
  expect(await page.evaluate<string>(`${CURSOR}.innerText`)).not.toContain("auto-review");

  await page.pointAt(tag);
  await page.waitFor(`getComputedStyle(document.querySelector(${JSON.stringify(`${tag} [role="tooltip"]`)})).display === "flex"`);
  expect(await page.evaluate<string>(`document.querySelector(${JSON.stringify(`${tag} [role="tooltip"]`)}).innerText.replace(/\\s+/g, " ")`)).toBe("Cursor sessions approve their own actions Cursor CLI's auto-review stops for a person on some ordinary commands, such as a commit written with $(…), so an unattended phase would wait at Needs you. Kiln starts Cursor in always-approve mode instead: no Cursor safety review, though Kiln's own checks still apply. A later Kiln release goes back to auto-review once Cursor CLI can approve these commands.");
  await page.pointAt(undefined);
  expect(await shown()).toBe("none");

  await page.evaluate(`${button}.focus()`);
  expect(await shown()).toBe("flex");
  await page.evaluate(`${button}.blur()`);
  expect(await shown()).toBe("none");

  await page.evaluate(`${button}.click()`);
  await page.waitFor(`${button}.getAttribute("aria-expanded") === "true"`);
  expect(await page.evaluate<boolean>(`document.activeElement === ${button}`)).toBe(false);
  expect(await shown()).toBe("flex");
  await page.evaluate(`${button}.click()`);
  await page.waitFor(`${button}.getAttribute("aria-expanded") === "false"`);
  expect(await shown()).toBe("none");
  expect(page.problems).toEqual([]);
});
