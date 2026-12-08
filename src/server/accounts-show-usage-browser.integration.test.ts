// Show usage and Hide usage on an account the run doesn't use, pressed in real Chrome on the built
// view (Kiln Accounts and Usage AC-ACCT-04): the one line opens into the full entry in place, and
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
  await page.waitFor(`${CURSOR}`);

  const line = await cursorState(page);
  expect(line.text).toBe("Cursor CLI Not used by this run Cursor models 64% used, resets in 14d Show usage");
  expect(line.meters).toEqual([]);

  await press(page, "Show usage");
  await page.waitFor(`${CURSOR}.innerText.includes("Hide usage")`);
  const opened = await cursorState(page);
  expect(opened.text).toMatch(/^Cursor CLI Not used by this run sam@acme\.example · Pro plan Hide usage Cursor models resets in 14d 64% /);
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
