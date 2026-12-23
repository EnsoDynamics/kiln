// A stop saved before the engine merged repeated check names must still render:
// Svelte rejects a duplicate key only in the browser, so these open the built view in real Chrome.
import { afterAll, beforeAll, expect, it } from "vitest";
import type { Snapshot } from "../engine/snapshot.js";
import type { CheckResult } from "../state/records.js";
import { launchChrome, type HeadlessChrome } from "../test-support/headless-chrome.js";
import { needsYouMessageSnapshot, noReportAuditSnapshot } from "../test-support/sample-snapshots.js";
import { serveViewFixture } from "../test-support/view-fixture-server.js";

let chrome: HeadlessChrome;
beforeAll(async () => { chrome = await launchChrome(); });
afterAll(async () => { await chrome?.close(); });

const repeated: CheckResult[] = [
  { name: "Audit result recorded", passed: true, facts: ["Outcome needs_you."] },
  { name: "Everything committed", passed: true, facts: ["Every assigned worktree is clean."] },
  { name: "Pushed", passed: true, facts: ["Every assigned head matches origin."] },
  { name: "Audit work resolved", passed: false, facts: ["Restore the named evidence."] },
  { name: "Everything committed", passed: true, facts: ["Every assigned worktree is clean."] },
  { name: "Pushed", passed: true, facts: ["Every assigned head matches origin."] },
];

async function rowsShown(snapshot: Snapshot, path: string, heading: string, selector: string) {
  const server = await serveViewFixture({ port: 0, folder: "customer-returns", snapshot });
  const page = await chrome.open(`${server.address}${path}`, { width: 1200, height: 1000 });
  try {
    await page.waitFor(`document.body.innerText.includes(${JSON.stringify(heading)})`);
    return await page.evaluate<number>(`document.querySelectorAll(${JSON.stringify(selector)}).length`);
  } finally { await page.close(); await server.close(); }
}

it("lists every check a stop still misses, though a name is repeated (Kiln Follow Your Run UI AC-STOP-01)", async () => {
  const snapshot = needsYouMessageSnapshot();
  const missing = repeated.map(check => ({ ...check, passed: false }));
  snapshot.needsYou = { ...snapshot.needsYou!, checks: missing };
  expect(await rowsShown(snapshot, "", "Check again", ".missing li")).toBe(missing.length);
});

it("renders a waived completion with every saved row", async () => {
  const snapshot = noReportAuditSnapshot();
  const row = snapshot.activities!.find(activity => activity.waivedCompletion)!;
  row.waivedCompletion = { ...row.waivedCompletion!, checks: repeated };
  expect(await rowsShown(snapshot, `/phase/${row.id}`, "not verified by Kiln", "ul.checks li")).toBe(repeated.length);
});
