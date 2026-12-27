// The Settings tab pressed in real Chrome, from the built view under Kiln's Content Security Policy
// (Kiln Follow Your Run UI AC-SETTINGS-01, 02 and 04, AC-DEFAULTS-01 and 02, AC-PARALLEL-01,
// AC-KEEP-01): each change is saved as it is made; whatever lets Kiln merge, or skips deliverable
// review, asks first under its own row and saves nothing until agreed; a refused change goes back
// and says why; and the button over the run's cards writes the one setting. What the engine does
// with each is proved in the engine's own integration tests.
import { afterEach, expect, it } from "vitest";
import type { Snapshot } from "../engine/snapshot.js";
import { launchChrome, type BrowserPage, type HeadlessChrome } from "../test-support/headless-chrome.js";
import { openTab } from "../test-support/prd-page.js";
import { documentsFoundRepositoriesSnapshot, documentsFoundSnapshot, RUNNING_NOW, runningRepositoriesSnapshot, runningSnapshot } from "../test-support/sample-snapshots.js";
import { sampleSettingsRows } from "../test-support/sample-tabs.js";
import { serveViewFixture, type ViewFixtureServer } from "../test-support/view-fixture-server.js";

let chrome: HeadlessChrome | undefined;
let server: ViewFixtureServer | undefined;
afterEach(async () => { await chrome?.close(); await server?.close(); chrome = undefined; server = undefined; });

type Rows = Parameters<typeof sampleSettingsRows>;
const RUN = { runStarted: true } as const;
const withRows = (snapshot: Snapshot, ...rows: Rows): Snapshot => ({ ...snapshot, settingsRows: sampleSettingsRows(...rows) });
const text = (page: BrowserPage, selector: string) => page.evaluate<string>(`(document.querySelector(${JSON.stringify(selector)})?.innerText ?? "").replace(/\\s+/g, " ").trim()`);
const saves = () => server!.commands.filter(command => command.startsWith("POST /api/settings"));
async function saved(count: number): Promise<string[]> { for (let wait = 0; saves().length < count && wait < 100; wait++) await new Promise(resolve => setTimeout(resolve, 50)); return saves(); }
const press = (page: BrowserPage, within: string, name: string) => page.evaluate(`[...document.querySelectorAll(${JSON.stringify(`${within} button`)})].find(one => (one.getAttribute("aria-label") ?? one.innerText).trim().startsWith(${JSON.stringify(name)})).click()`);
const DIALOG = "[data-settings-tab] [role=alertdialog]";
const answer = async (page: BrowserPage, name: string) => { await press(page, DIALOG, name); await page.waitFor(`!document.querySelector("${DIALOG}")`); };
async function open(snapshot: Snapshot, options: Partial<Parameters<typeof serveViewFixture>[0]> = {}, width?: number): Promise<BrowserPage> {
  server = await serveViewFixture({ port: 0, folder: "customer-returns", snapshot, ...options });
  chrome ??= await launchChrome();
  const page = await chrome.open(server.address, { clock: RUNNING_NOW, timeZone: "America/New_York", ...(width ? { width } : {}) });
  await openTab(page, "settings");
  return page;
}

it("asks under the row before Kiln may merge, before a run and during it, saves only once agreed, and turns either off without asking (AC-SETTINGS-04)", async () => {
  const AUTO = "[data-setting=pull_request]"; const EARLY = "[data-setting=early_merges]";
  const branches = [{ label: "acme-shop", target: { repository: "github.com/acme/acme-shop", baseBranch: "develop" }, covered: false, setUp: false }];
  // Before a run.
  const page = await open(withRows(documentsFoundSnapshot(), {}, {}, { mergeBranches: branches }));
  await press(page, AUTO, "Merge automatically");
  await page.waitFor(`document.querySelector("${DIALOG}")`);
  // In place, under its own row, with nothing chosen yet.
  expect(await page.evaluate<boolean>(`document.querySelector("${AUTO}").nextElementSibling === document.querySelector("${DIALOG}")`)).toBe(true);
  expect(await page.evaluate<string>(`document.querySelector("${AUTO} [aria-pressed=true]").innerText.trim()`)).toBe("Wait for me");
  expect(await text(page, DIALOG)).toBe("Merge into develop without waiting for you? Kiln brings develop in, resolves conflicts, waits for the checks on GitHub and merges. CI/CD on develop may deploy once it lands. Yes, merge automatically Cancel");
  await answer(page, "Cancel");
  expect(saves()).toEqual([]);
  await press(page, AUTO, "Merge automatically");
  await page.waitFor(`document.querySelector("${DIALOG}")`);
  await answer(page, "Yes, merge automatically");
  // A Yes says which branches it was asked about, so one that is out of date can be refused (Kiln Start the Build Repositories AC-MERGE-02).
  expect(await saved(1)).toEqual(['POST /api/settings {"autoMerge":true,"autoMergeTargets":[{"repository":"github.com/acme/acme-shop","baseBranch":"develop"}]}']);

  await press(page, EARLY, "Allow early merges");
  await page.waitFor(`document.querySelector("${DIALOG}")`);
  expect(await page.evaluate<boolean>(`document.querySelector("${EARLY}").nextElementSibling === document.querySelector("${DIALOG}")`)).toBe(true);
  expect(await text(page, DIALOG)).toBe("Allow Kiln to merge into develop during the build? CI/CD on develop may deploy as soon as a merge lands. Yes, allow early merges Cancel");
  await answer(page, "Cancel");
  expect(saves()).toHaveLength(1);
  // With no base branch readable there is nothing to agree to, so the row says that in place of the question.
  server!.send("snapshot", withRows(documentsFoundSnapshot(), {}, {}, { mergeBranches: [{ label: "acme-shop", covered: false, setUp: false }] }));
  await page.waitFor(`document.querySelector("${EARLY} .help").textContent.includes("the base branch")`);
  await press(page, EARLY, "Allow early merges");
  await page.waitFor(`document.querySelector("${EARLY} + [role=alert]")`);
  expect(await text(page, `${EARLY} + [role=alert]`)).toBe("Kiln can’t read acme-shop’s base branch yet, so there is nowhere to merge. Try again once it can.");
  expect(await page.evaluate<boolean>(`!!document.querySelector("${DIALOG}")`)).toBe(false);
  expect(saves()).toHaveLength(1);

  // During a run in several repositories: the same question, naming each one's base branch, and those are what is allowed.
  const several = [["product", "main"], ["returns-api", "develop"]].map(([label, baseBranch]) => ({ label: label!, target: { repository: `github.com/acme/${label}`, baseBranch: baseBranch! }, covered: false, setUp: true }));
  // One the build has started without is asked about only for Merge automatically.
  const later = { label: "storefront", target: { repository: "github.com/acme/storefront", baseBranch: "trunk" }, covered: false, setUp: false, automaticOnly: true as const };
  server!.send("snapshot", withRows(runningRepositoriesSnapshot(), RUN, { autoMerge: false }, { mergeBranches: [...several, later] }));
  await page.waitFor(`document.querySelector("[data-setting=branch]").dataset.canChange === "false"`);
  await press(page, AUTO, "Merge automatically");
  await page.waitFor(`document.querySelector("${DIALOG}")`);
  expect(await page.evaluate<boolean>(`document.querySelector("${AUTO}").nextElementSibling === document.querySelector("${DIALOG}")`)).toBe(true);
  expect(await text(page, DIALOG)).toBe("Merge into main in product, develop in returns-api and trunk in storefront without waiting for you? Kiln brings each base branch in, resolves conflicts, waits for the checks on GitHub and merges. CI/CD on main, develop or trunk may deploy once it lands. Yes, merge automatically Cancel");
  await answer(page, "Cancel");
  expect(saves()).toHaveLength(1);
  await press(page, AUTO, "Merge automatically");
  await page.waitFor(`document.querySelector("${DIALOG}")`);
  await answer(page, "Yes, merge automatically");
  expect((await saved(2))[1]).toBe('POST /api/settings {"autoMerge":true,"autoMergeTargets":[{"repository":"github.com/acme/product","baseBranch":"main"},{"repository":"github.com/acme/returns-api","baseBranch":"develop"},{"repository":"github.com/acme/storefront","baseBranch":"trunk"}]}');
  await press(page, EARLY, "Allow early merges");
  await page.waitFor(`document.querySelector("${DIALOG}")`);
  expect(await text(page, DIALOG)).toBe("Allow Kiln to merge into main in product and develop in returns-api during the build? CI/CD on main or develop may deploy as soon as a merge lands. The session working now carries on without it; the next one can merge. Yes, allow early merges Cancel");
  await answer(page, "Yes, allow early merges");
  expect((await saved(3))[2]).toBe('POST /api/settings {"earlyMerges":true,"earlyMergeTargets":[{"repository":"github.com/acme/product","baseBranch":"main"},{"repository":"github.com/acme/returns-api","baseBranch":"develop"}]}');

  // Kiln answers with both on; turning either off saves at once.
  const on = withRows(runningRepositoriesSnapshot(), RUN, { autoMerge: true, earlyMerges: true }, { mergeBranches: several.map(one => ({ ...one, covered: true })) });
  on.settings.earlyMerges = { on: true, pending: true };
  server!.send("snapshot", on);
  await page.waitFor(`document.querySelector("[data-early-pending]")`);
  expect(await text(page, "[data-early-pending]")).toBe("Starts with the next session.");
  await press(page, EARLY, "Allow early merges");
  await saved(4);
  await press(page, AUTO, "Wait for me");
  expect((await saved(5)).slice(3)).toEqual(['POST /api/settings {"earlyMerges":false}', 'POST /api/settings {"autoMerge":false}']);
  expect(await page.evaluate<boolean>(`!!document.querySelector("${DIALOG}")`)).toBe(false);

  // A repository added since isn't covered: the question names it, and it alone is what is asked for.
  server!.send("snapshot", withRows(runningRepositoriesSnapshot(), RUN, { earlyMerges: true }, { mergeBranches: several.map((one, index) => ({ ...one, covered: index === 0 })) }));
  await page.waitFor(`document.querySelector("[data-early-uncovered]")`);
  expect(await text(page, "[data-early-uncovered]")).toBe("develop in returns-api isn’t covered. Allow early merges there too");
  await press(page, "[data-early-uncovered]", "Allow early merges there too");
  await page.waitFor(`document.querySelector("${DIALOG}")`);
  expect(await text(page, DIALOG)).toContain("Allow Kiln to merge into develop in returns-api during the build?");
  await answer(page, "Yes, allow early merges");
  expect((await saved(6))[5]).toBe('POST /api/settings {"earlyMerges":true,"earlyMergeTargets":[{"repository":"github.com/acme/returns-api","baseBranch":"develop"}]}');
  expect(page.problems).toEqual([]);
}, 30_000);

it("asks again about the branches there are now when they changed after the question was drawn (Kiln Start the Build Repositories AC-MERGE-02)", async () => {
  const branches = (baseBranch: string) => ({ mergeBranches: [{ label: "acme-shop", target: { repository: "github.com/acme/acme-shop", baseBranch }, covered: false, setUp: false }] });
  const reason = "The repositories or base branches changed since the question was shown. Nothing was saved. Look at them again, then agree.";
  const page = await open(withRows(documentsFoundSnapshot(), {}, {}, branches("develop")), { respond: async () => ({ status: 409, body: { ok: false, reason, settingsRows: sampleSettingsRows({}, {}, branches("release")) } }) });
  const AUTO = "[data-setting=pull_request]";
  await press(page, AUTO, "Merge automatically");
  await page.waitFor(`document.querySelector("${DIALOG}")`);
  await answer(page, "Yes, merge automatically");
  await page.waitFor(`document.querySelector("${AUTO} + .problem")`);
  expect(await text(page, `${AUTO} + .problem`)).toBe(reason);
  await page.waitFor(`document.querySelector("${AUTO} [aria-pressed=true]").innerText.trim() === "Wait for me"`);
  await press(page, AUTO, "Merge automatically");
  await page.waitFor(`document.querySelector("${DIALOG}")`);
  expect(await text(page, DIALOG)).toContain("Merge into release without waiting for you?");
}, 30_000);

it("keeps a fixed switch beside a name that can still be read on a phone (AC-SAME-03)", async () => {
  const page = await open(withRows(runningSnapshot(), { ...RUN, buildOver: true, pullRequestOpen: true, mergeStarted: true }), {}, 390);
  const rows = await page.evaluate<{ key: string; name: number; inside: boolean; apart: boolean }[]>(`[...document.querySelectorAll("[data-settings-tab] .beside")].map(row => { const box = one => row.querySelector(one).getBoundingClientRect(); const all = row.getBoundingClientRect(); return { key: row.dataset.setting, name: box(".what").width / all.width, inside: box(".control").right <= all.right + 1, apart: box(".what").right <= box(".control").left }; })`);
  expect(rows.map(row => row.key)).toEqual(["early_merges", "resume_after_usage_limit", "keep_awake"]);
  for (const row of rows) { expect(row, row.key).toMatchObject({ inside: true, apart: true }); expect(row.name, row.key).toBeGreaterThan(0.38); }
  expect(await page.evaluate<boolean>(`document.documentElement.scrollWidth <= 390`)).toBe(true);
}, 30_000);

it("leaves a repository its name beside a base branch list with a long name in it, on a phone and a tablet (Kiln Start the Build Repositories AC-LIST-01, AC-LIST-02)", async () => {
  const sample = documentsFoundRepositoriesSnapshot();
  const repositories = sample.repositories.map(one => ({ ...one, baseBranches: [...one.baseBranches ?? [], "dependabot/npm_and_yarn/eslint-plugin-react-hooks-7.1.0-and-types"] }));
  for (const width of [390, 768]) {
    const page = await open({ ...sample, repositories }, {}, width);
    const names = await page.evaluate<{ name: string; lines: number }[]>(`[...document.querySelectorAll("[data-repository] label")].map(one => ({ name: one.innerText, lines: Math.round(one.getBoundingClientRect().height / parseFloat(getComputedStyle(one).lineHeight)) }))`);
    expect(names, `${width}`).toEqual(repositories.map(one => ({ name: one.label, lines: 1 })));
    await server!.close();
  }
}, 30_000);

it("saves each other setting as it is pressed, explains what sits behind an icon, and asks only before deliverable review is skipped (AC-SETTINGS-01, AC-KEEP-01)", async () => {
  const page = await open(withRows(documentsFoundSnapshot(), { requirements: { refined: false, early: "ahead", final: "ahead" } }));
  await press(page, "[data-setting=early_review]", "Carry on without me");
  await press(page, "[data-setting=resume_after_usage_limit]", "Resume after a usage limit");
  await press(page, "[data-setting=keep_awake]", "Keep this computer awake");
  await press(page, "[data-setting=delivery_audit_loops]", "Fewer delivery audit loops");
  await press(page, "[data-setting=test_audit_loops]", "More test audit loops");
  await press(page, "[data-setting=extra_steps]", "Refactor pass");
  expect((await saved(6)).map(one => one.replace("POST /api/settings ", "")).sort()).toEqual(['{"auditLoops":{"deliveryLimit":3}}', '{"auditLoops":{"testLimit":5}}', '{"keepAwake":false}', '{"resumeAfterUsageLimit":false}', '{"steps":{"refactorPass":false}}', '{"waitAtEarlyReview":false}']);

  // What each step and each loop is stands behind its icon, and goes away on a second press.
  for (const [row, icon, shown, says] of [
    ["extra_steps", "What each step does", "[data-steps-explained]", "Deliverable review A fresh reviewer checks the phase built what its criteria ask for."],
    ["delivery_audit_loops", "What a delivery audit loop is", "[data-loops-explained=delivery]", "Each loop is one delivery audit plus the work it finds."],
    ["test_audit_loops", "What a test audit loop is", "[data-loops-explained=test]", "Each loop is one test audit plus the work it finds."],
  ] as const) {
    expect(await page.evaluate<boolean>(`!!document.querySelector("${shown}")`)).toBe(false);
    await press(page, `[data-setting=${row}]`, icon);
    await page.waitFor(`document.querySelector("${shown}")`);
    expect(await text(page, shown)).toContain(says);
    await press(page, `[data-setting=${row}]`, icon);
    await page.waitFor(`!document.querySelector("${shown}")`);
  }

  // Skipping the only check inside a phase asks first (Kiln Optional Implementation Steps AC-STEPS-04).
  const REVIEW = `document.querySelector("[data-step=deliverable_review]").getAttribute("aria-pressed")`;
  await press(page, "[data-setting=extra_steps]", "Deliverable review");
  await page.waitFor(`document.querySelector("${DIALOG}")`);
  expect(await text(page, DIALOG)).toBe("Skip deliverable review? It is the only check inside a phase that the build does what the requirements ask. Without it, a missed criterion is first caught by the delivery audit after the last phase, and repairing it then takes another phase. Skip it Keep it on");
  expect(await page.evaluate<string>(REVIEW)).toBe("true");
  await answer(page, "Keep it on");
  expect(saves()).toHaveLength(6);
  await press(page, "[data-setting=extra_steps]", "Deliverable review");
  await page.waitFor(`document.querySelector("${DIALOG}")`);
  await answer(page, "Skip it");
  expect((await saved(7))[6]).toBe('POST /api/settings {"steps":{"deliverableReview":false}}');
  expect(page.problems).toEqual([]);
}, 30_000);

it("puts a refused change back and says why under its row, whatever the row holds (AC-SETTINGS-01)", async () => {
  const page = await open(withRows(runningSnapshot(), RUN), { refuse: { "POST /api/settings": "Kiln couldn’t write the PRD’s record." } });
  const PRESSED = `[...document.querySelectorAll("[data-step]")].map(one => one.getAttribute("aria-pressed")).join()`;
  await press(page, "[data-setting=extra_steps]", "Test hardening");
  await page.waitFor(`document.querySelector("[data-setting=extra_steps] + .problem")`);
  expect(await text(page, "[data-setting=extra_steps] + .problem")).toBe("Kiln couldn’t write the PRD’s record.");
  await page.waitFor(`${PRESSED} === "true,true,true"`);
  await press(page, "[data-setting=resume_after_usage_limit]", "Resume after a usage limit");
  await page.waitFor(`document.querySelector("[data-setting=resume_after_usage_limit] + .problem")`);
  await page.waitFor(`document.querySelector("[data-setting=resume_after_usage_limit] [role=switch]").getAttribute("aria-checked") === "true"`);
  // The earlier refusal was about another row.
  expect(await page.evaluate<boolean>(`!!document.querySelector("[data-setting=extra_steps] + .problem")`)).toBe(false);
  // Chrome's own line for each refused request, and nothing else.
  expect(page.problems.filter(problem => !problem.includes("409 (Conflict)"))).toEqual([]);
}, 30_000);

it("saves the tab as the person's defaults, or goes back to them, for the tab as it was drawn, until something changes (AC-DEFAULTS-01, AC-DEFAULTS-02)", async () => {
  const own = withRows(runningSnapshot(), RUN, { resumeAfterUsageLimit: false });
  const followed = sampleSettingsRows(RUN, {}, { revision: "saved-again" });
  const page = await open(own, { respond: async (command, body) => {
    if (command === "POST /api/settings-defaults") return JSON.parse(body).action === "save" ? { status: 200, body: { ok: true, settingsRows: sampleSettingsRows(RUN, { resumeAfterUsageLimit: false }, { standing: "defaults", canSave: false, canGoBack: false, revision: "saved" }) } } : { status: 200, body: { ok: true, settingsRows: followed } };
    if (command === "POST /api/settings") return { status: 200, body: { ok: true, settingsRows: sampleSettingsRows(RUN, { resumeAfterUsageLimit: false, keepAwake: false }) } };
    return { status: 200, body: { ok: true } };
  } });
  const LINE = "[data-settings-tab] [data-tab-line]";
  expect(await text(page, LINE)).toBe("Saved for this PRD only.");
  await press(page, "[data-settings-tab]", "Save as my defaults");
  await page.waitFor(`document.querySelector("${LINE}").innerText.includes("Saved as your defaults")`);
  expect(await text(page, LINE)).toBe("Saved as your defaults. Every new PRD starts with them, except where a row says otherwise.");
  expect(server!.commands.find(one => one.includes("settings-defaults"))).toBe('POST /api/settings-defaults {"action":"save","revision":"sample-settings"}');
  // Something that differs again, wherever it was changed, ends the line, and so does the pull request opening (AC-DEFAULTS-01).
  const line = (moments: object, tab: object) => server!.send("snapshot", withRows(runningSnapshot(), { ...RUN, ...moments }, { resumeAfterUsageLimit: false }, tab));
  const kept = { standing: "defaults", canSave: false, canGoBack: false, revision: "saved" } as const;
  line({}, {});
  await page.waitFor(`document.querySelector("${LINE}").innerText.trim() === "Saved for this PRD only."`);
  line({}, kept);
  await page.waitFor(`document.querySelector("${LINE}").innerText.includes("These are your defaults")`);
  line({}, {});
  await page.waitFor(`document.querySelector("${LINE}").innerText.trim() === "Saved for this PRD only."`);
  await press(page, "[data-settings-tab]", "Save as my defaults");
  await page.waitFor(`document.querySelector("${LINE}").innerText.includes("Saved as your defaults")`);
  line({ buildOver: true, pullRequestOpen: true }, {});
  await page.waitFor(`document.querySelector("${LINE}").innerText.includes("What this PRD ran with")`);
  line({}, kept);
  await page.waitFor(`document.querySelector("${LINE}").innerText.includes("These are your defaults")`);
  // The next change here is this PRD's own again.
  await press(page, "[data-setting=keep_awake]", "Keep this computer awake");
  await page.waitFor(`document.querySelector("${LINE}").innerText.trim() === "Saved for this PRD only."`);
  await press(page, "[data-settings-tab]", "Go back to my defaults");
  await page.waitFor(`document.querySelector("${LINE}").innerText.includes("These are your defaults")`);
  expect(await page.evaluate<string>(`document.querySelector("[data-setting=resume_after_usage_limit] [role=switch]").getAttribute("aria-checked")`)).toBe("true");
  expect(await page.evaluate<number>(`[...document.querySelectorAll("[data-settings-tab] .way")].length`)).toBe(0);
  expect(page.problems).toEqual([]);
}, 30_000);

it("changes the one setting from the tab or from the button over the cards, and each shows the other's change (AC-SETTINGS-02, AC-PARALLEL-01)", async () => {
  const at = (atMost?: 2 | 3) => withRows(runningSnapshot(), RUN, { phasesRun: atMost ? { choice: "in_parallel", atMost } : { choice: "one_at_a_time" } });
  const page = await open(at());
  const chosen = (within: string) => page.evaluate<string>(`document.querySelector("${within} [aria-pressed=true]")?.dataset.value ?? ""`);
  const BUTTON = "[data-at-once-button]"; const OVER = "[data-at-once-choice]"; const ROW = "[data-setting=phases_at_once]";
  expect(await text(page, BUTTON)).toBe("One phase at a time");
  expect(await page.evaluate<boolean>(`!!document.querySelector("${OVER}")`)).toBe(false);
  await page.click(BUTTON);
  await page.waitFor(`document.querySelector("${OVER}")`);
  expect(await text(page, `${OVER} h2`)).toBe("How many phases to build at once");
  await page.click(`${OVER} [data-value="2"]`);
  expect(await saved(1)).toEqual(['POST /api/settings {"phasesRun":{"choice":"in_parallel","atMost":2}}']);
  server!.send("snapshot", at(2));
  await page.waitFor(`document.querySelector("${ROW} [aria-pressed=true]")?.dataset.value === "2"`);
  expect(await text(page, BUTTON)).toBe("Up to 2 phases at once");
  // From the tab, the button's own choice follows.
  await page.click(`${ROW} [data-value="3"]`);
  expect((await saved(2))[1]).toBe('POST /api/settings {"phasesRun":{"choice":"in_parallel","atMost":3}}');
  server!.send("snapshot", at(3));
  await page.waitFor(`document.querySelector("${OVER} [aria-pressed=true]")?.dataset.value === "3"`);
  expect(await chosen(ROW)).toBe("3");
  await page.click(`${ROW} [data-value="1"]`);
  expect((await saved(3))[2]).toBe('POST /api/settings {"phasesRun":{"choice":"one_at_a_time"}}');
  // Closed again by the button that opened it.
  await page.click(BUTTON);
  await page.waitFor(`!document.querySelector("${OVER}")`);
  expect(page.problems).toEqual([]);
}, 30_000);

it("replaces saved settings that can't be read with Kiln's own on a press (AC-DEFAULTS-01)", async () => {
  const path = "/home/sam/.kiln/settings-defaults.json";
  const page = await open(withRows(documentsFoundSnapshot(), {}, {}, { unreadable: { path, reason: "It isn’t valid JSON.", canReplace: true, holdsStart: true } }));
  // The start card says it too, and its button waits for it (AC-START-07).
  await page.click("#start-card label.refined input");
  expect(await page.evaluate(`[!!document.querySelector("#start-card [data-unreadable-settings]"), document.querySelector("#start-card .go").disabled]`)).toEqual([true, true]);
  await press(page, "[data-settings-tab] [data-unreadable-settings]", "Replace it with Kiln’s settings");
  for (let wait = 0; !server!.commands.length && wait < 100; wait++) await new Promise(resolve => setTimeout(resolve, 50));
  expect(server!.commands).toEqual(['POST /api/settings-defaults {"action":"replace_unreadable"}']);
  expect(page.problems).toEqual([]);
}, 30_000);
