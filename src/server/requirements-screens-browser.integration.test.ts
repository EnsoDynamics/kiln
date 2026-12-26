// The requirements screens in real Chrome against a real engine, from the built view (Kiln
// Requirements Stages mockups 4, 6, 8, 9, 11, 13 and 15): the screen before Start, a stage
// running, the early review, the final review, and Needs you for a stage. Sessions are the
// scripted stand-in; Git, the plan read, the snapshot and the page are real. Set
// KILN_SCREENSHOT_DIR to keep a picture of every screen as it is checked, and
// KILN_SCREENSHOT_WIDTH to take them at another width.
import { EventEmitter } from "node:events";
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { afterEach, expect, it } from "vitest";
import { buildSnapshot } from "../engine/snapshot.js";
import { createHarness, waitFor, type Harness } from "../test-support/engine-harness.js";
import { ASSUMPTIONS, DESIGN, PHASES, PRD } from "../test-support/fixture-documents.js";
import { createGithubOrigin, git } from "../test-support/git-repositories.js";
import { launchChrome, type BrowserPage, type HeadlessChrome } from "../test-support/headless-chrome.js";
import { openTab } from "../test-support/prd-page.js";
import { reservePortRange } from "../test-support/os-ports.js";
import { runKilnCommand } from "../kiln-command.js";
import { startLocalServer, type LocalServer } from "./local-server.js";

let h: Harness | undefined;
let server: LocalServer | undefined;
let chrome: HeadlessChrome | undefined;
afterEach(async () => { await chrome?.close(); await server?.close(); await h?.cleanup(); chrome = undefined; server = undefined; h = undefined; });

const folder = "count-boxes";
const dir = `docs/prds/${folder}`;
const prd = `${dir}/${folder}-prd.md`;
const review = `${dir}/${folder}-stakeholder-review.html`;
const phase = "phase-1-return-intake.md";

type Stage = [skill: string, title: string, reaches?: string[]];
const METHOD: Stage[] = [
  ["prd-writing-standards", "Write the PRD"], ["autonomous-prd-refinement", "Refine the PRD", ["prd_refined"]],
  ["technical-design-writing-standards", "Technical design"], ["review-technical-design", "Design review"],
  ["autonomous-design-refinement", "Refine the design", ["design_ready"]], ["phase-split", "Phase plan", ["requirements_finished"]],
];
const titleOf = (skill: string) => METHOD.find(([one]) => one === skill)?.[1] ?? "Stakeholder review";
const planSession = { actions: [{ result: "The method's stages:\n```kiln-plan\n" + JSON.stringify({ kilnPlan: 1, stages: METHOD.map(([skill, title, reaches]) => ({ skill, title, reaches: reaches ?? [] })), reviewSkill: { skill: "stakeholder-review-package", title: "Stakeholder review" } }) + "\n```" }, { exit: 0 }] };
const report = (ran: string[], next: string, milestones: string[], more: Record<string, unknown> = {}) => ({ result: "```kiln-report\n" + JSON.stringify({
  kilnReport: 1, ran: ran.map(skill => ({ skill, title: titleOf(skill) })), finished: true,
  next: { kind: next === "build" ? "build" : "requirements", skill: next, title: titleOf(next), reaches: METHOD.find(([one]) => one === next)?.[2] ?? [] },
  milestones: milestones.map(name => ({ name, by: "this_session" })), prdDirectory: dir, ...more,
}) + "\n```" });
const reviewReport = { result: "```kiln-report\n" + JSON.stringify({ kilnReport: 1, ran: [{ skill: "stakeholder-review-package", title: "Stakeholder review" }], finished: true }) + "\n```" };

function hosted(harness: Harness) {
  const remote = createGithubOrigin(harness.sandbox, "acme", "acme-shop");
  git(harness.sandbox, harness.origin, "push", "-q", "--mirror", remote.bare);
  git(harness.sandbox, harness.repository, "remote", "set-url", "origin", remote.url);
  harness.env.GIT_SSH_COMMAND = harness.sandbox.env.GIT_SSH_COMMAND;
}

const shots = process.env.KILN_SCREENSHOT_DIR;
// The window is 1280 wide unless KILN_SCREENSHOT_WIDTH gives another width, such as a phone at 390.
const width = Number(process.env.KILN_SCREENSHOT_WIDTH ?? 1280);
async function shot(page: BrowserPage, name: string) {
  // No screen scrolls sideways at the width it is shown at.
  expect(await page.evaluate<number>("document.documentElement.scrollWidth - window.innerWidth"), `${name} is wider than its window`).toBeLessThanOrEqual(0);
  if (!shots) return;
  mkdirSync(shots, { recursive: true });
  writeFileSync(join(shots, `${name}.png`), await page.screenshot());
}
// Presses Fewer or More on an audit's limit until it reads the number.
const setLimit = async (page: BrowserPage, audit: "delivery" | "test", to: number) => {
  const row = `document.querySelector("[data-setting=${audit}_audit_loops]")`;
  for (;;) {
    const now = Number(await page.evaluate<string>(`${row}.querySelector("[data-loops]").textContent`));
    if (now === to) return;
    const next = now > to ? now - 1 : now + 1;
    await page.waitFor(`!${row}.querySelector("button[aria-label^=${now > to ? "Fewer" : "More"}]").matches(":disabled")`);
    await page.evaluate(`${row}.querySelector("button[aria-label^=${now > to ? "Fewer" : "More"}]").click()`);
    await page.waitFor(`${row}.querySelector("[data-loops]").textContent === "${next}"`);
  }
};
const text = (page: BrowserPage, selector = "body") => page.evaluate<string>(`(document.querySelector(${JSON.stringify(selector)})?.innerText ?? "").replace(/\\s+/g, " ").trim()`);
const state = () => buildSnapshot(h!.engine).feature.state;
// Eyebrows are set in capitals by the stylesheet, so the page is compared in lower case.
const shown = async (page: BrowserPage, selector = "body") => (await text(page, selector)).toLowerCase();
const stageStates = (page: BrowserPage) => page.evaluate<string[]>(`[...document.querySelectorAll("#plan-requirements [data-plan-row]")].map(row => row.dataset.state)`);
// A stage is never named as a phase, by its activity key or by a count of phases.
const PHASE_WORDING = /phase req-|req-[0-9a-f]{8}|of 0\b/;

async function open() {
  server = await startLocalServer({ engine: h!.engine, port: 0, folderName: folder, featureName: folder, token: h!.engine.record.token });
  chrome = await launchChrome();
  return chrome.open(server.address, { width });
}

it("shows the requirements run on Kiln's own screens from before Start to the final review", async () => {
  const signals = mkdtempSync(join(tmpdir(), "kiln-screens-"));
  const hold = (name: string) => [{ touch: join(signals, `${name}-running`) }, { waitForFile: join(signals, `${name}-go`) }];
  const go = (name: string) => writeFileSync(join(signals, `${name}-go`), "");
  const running = (name: string) => waitFor(() => existsSync(join(signals, `${name}-running`)), 30_000);
  h = await createHarness({ sourceBrief: "# Count boxes\n", folder, planSessions: [planSession], sessions: [
    { actions: [{ text: "Drafting the PRD." }, ...hold("draft"), { write: { path: prd, content: PRD } }, { commit: "draft" },
      report(["prd-writing-standards"], "autonomous-prd-refinement", [], { draft: { statements: ["Staff count boxes at receiving on a handheld.", "A count that differs from the order is flagged for the buyer."], leftOut: ["Counting loose items.", "Counts made at the store."] } }), { exit: 0 }] },
    { actions: [{ text: "Refining the PRD." }, ...hold("refine"), { write: { path: prd, content: PRD + "\nRefined.\n" } }, { commit: "refine" }, report(["autonomous-prd-refinement"], "technical-design-writing-standards", ["prd_refined"]), { exit: 0 }] },
    { actions: [{ write: { path: review, content: "<h1>Early review</h1>" } }, { commit: "review" }, reviewReport, { exit: 0 }] },
    { actions: [{ write: { path: `${dir}/technical-design.md`, content: DESIGN } }, { write: { path: `${dir}/${folder}-assumptions.md`, content: ASSUMPTIONS } }, { commit: "design" }, report(["technical-design-writing-standards", "review-technical-design", "autonomous-design-refinement"], "phase-split", ["design_ready"]), { exit: 0 }] },
    { actions: [{ write: { path: `${dir}/${phase}`, content: PHASES[phase]! } }, { commit: "plan" }, report(["phase-split"], "build", ["requirements_finished"]), { exit: 0 }] },
    { actions: [{ write: { path: review, content: "<h1>Final review</h1>" } }, { commit: "final review" }, reviewReport, { exit: 0 }] },
  ] });
  hosted(h);
  await h.engine.refreshAgents();
  await waitFor(() => h!.engine.planView().status === "read", 20_000);
  const page = await open();

  // Before Start (mockup 4).
  await page.waitFor(`document.querySelector("#start-card h2")`);
  await shot(page, "1-before-start");
  // The start page, Models open beside the start card (Kiln Follow Your Run UI AC-START-01, AC-START-02).
  expect(await page.evaluate<string[]>(`[document.querySelector("main.prd").dataset.page, document.querySelector("[role=tab][aria-selected=true]").id, document.querySelector("#start-card h2").textContent]`)).toEqual(["start", "tab-models", "Ready to start?"]);
  await openTab(page, "plan");
  expect(await stageStates(page)).toEqual(["next", "planned", "planned", "planned", "planned", "planned", "planned", "planned"]);
  const before = await shown(page);
  expect(before).toContain("r3 early stakeholder review waits for you will run stakeholder-review-package");
  expect(before).toContain("waits for you at both stakeholder reviews and the final pull request");
  expect(await page.evaluate<string>(`document.querySelector('[data-action="start"]').textContent.trim()`)).toBe("Start the requirements");
  // A phase's steps and the audit loop limits can be set before Start, and Start keeps them (Kiln Optional Implementation Steps AC-STEPS-01).
  await openTab(page, "settings");
  await page.click("[data-step=refactor_pass]");
  await setLimit(page, "test", 2);
  await setLimit(page, "delivery", 0);
  await waitFor(() => h!.engine.record.settings.stepsOff?.includes("refactor_pass") === true && h!.engine.record.settings.auditLoops?.testLimit === 2 && h!.engine.record.settings.auditLoops?.deliveryLimit === 0, 10_000);
  await page.waitFor(`document.querySelector("[data-step=refactor_pass]").getAttribute("aria-pressed") === "false"`);

  await waitFor(() => buildSnapshot(h!.engine).settings.baseCheck === "ok", 20_000);
  expect(await h.engine.start()).toMatchObject({ ok: true });
  await running("draft");
  await page.waitFor(`document.body.innerText.includes("Write the PRD")`);
  await shot(page, "2-running-draft");
  go("draft");
  await running("refine");
  await page.waitFor(`document.body.innerText.includes("Staff count boxes at receiving")`);
  await shot(page, "3-running-refinement");
  // The running card names the stage, its place in the plan and its skill, with no build steps (AC-STAGE-03).
  const card = await shown(page, "[data-work-card]");
  expect(card).toContain("now · requirements stage 2 of 8");
  expect(card).toContain("refine the prd");
  expect(card).toContain("skill autonomous-prd-refinement");
  expect(card).not.toMatch(/implementing|deliverable review|test hardening/);
  expect(await shown(page)).not.toMatch(PHASE_WORDING);
  expect(await stageStates(page)).toEqual(["done", "running", "next", "planned", "planned", "planned", "planned", "planned"]);
  // The feedback box is a field of Kiln's own, not the browser's white default.
  expect(await page.evaluate<string>(`getComputedStyle(document.querySelector("[data-message-field=feedback] textarea")).backgroundColor`)).not.toBe("rgb(255, 255, 255)");
  go("refine");
  await waitFor(() => state() === "early_review", 60_000);
  await page.waitFor(`document.querySelector('[data-review="early"]')`);
  await shot(page, "4-early-review");
  const early = await shown(page);
  expect(early).toContain("needs you waiting for you your early stakeholder review");
  expect(early).toContain("your early review is ready");
  // Kiln's review row keeps Kiln's name once it has run, and is the row the run waits at.
  await openTab(page, "plan");
  expect(await shown(page)).toContain("r3 early stakeholder review ran stakeholder-review-package");
  expect(await shown(page, '#plan-requirements')).toMatch(/r3 early stakeholder review .*needs you/);
  expect(early).not.toMatch(PHASE_WORDING);

  // The review can show while Kiln is still finishing the stage, and Continue pressed then is refused. The reset line opens once Kiln has finished.
  await page.waitFor(`document.querySelector(".open-reset").disabled === false`);
  await page.click('[data-action="continue"]');
  await waitFor(() => state() === "final_review", 90_000);
  await page.waitFor(`document.querySelector('[data-review="final"]')`);
  await shot(page, "5-final-review");
  expect(page.problems).toEqual([]);
  const final = await shown(page);
  expect(final).toContain("needs you waiting for you your final stakeholder review");
  expect(final).toContain("requirements 5 of 6 done");
  expect(await page.evaluate<string[]>(`[document.querySelector("main.prd").dataset.page, document.querySelector("[role=tab][aria-selected=true]").id, document.querySelector("#start-card h2").textContent]`)).toEqual(["start", "tab-review", "Happy with it?"]);
  await openTab(page, "plan");
  expect(await shown(page, "#plan-phases")).toContain("return intake");
  expect(await page.evaluate<boolean>(`document.querySelector('[data-action="start-build"]').disabled`)).toBe(false);
  // The final review shows the choices made before Start and changes them before the build (AC-STEPS-01).
  expect(await page.evaluate<string[]>(`[document.querySelector("[data-step=refactor_pass]").getAttribute("aria-pressed"), ...[...document.querySelectorAll("[data-loops]")].map(one => one.textContent)]`)).toEqual(["false", "0", "2"]);
  // The review can show while Kiln is still finishing the last stage, and a change pressed then can be refused as stale. The reset line opens once Kiln has finished.
  await page.waitFor(`document.querySelector(".open-reset").disabled === false`);
  await openTab(page, "settings");
  await page.click("[data-step=test_hardening]");
  await setLimit(page, "test", 0);
  await waitFor(() => ["refactor_pass", "test_hardening"].every(step => h!.engine.record.settings.stepsOff?.includes(step as "refactor_pass")) && h!.engine.record.settings.auditLoops?.testLimit === 0 && h!.engine.record.settings.auditLoops?.deliveryLimit === 0, 10_000);
}, 240_000);

it("explains a taken branch name beside its field, offers the next free one in a click, and names the branch above the title (AC-BEGIN-06, AC-BEGIN-07)", async () => {
  h = await createHarness({ sourceBrief: "# Count boxes\n", folder, planSessions: [planSession], sessions: [] });
  hosted(h);
  const taken = h.engine.record.settings.featureBranch;
  const side = git(h.sandbox, h.repository, "commit-tree", "HEAD^{tree}", "-p", "HEAD", "-m", "Side work").trim();
  git(h.sandbox, h.repository, "branch", taken, side);
  await h.engine.refreshAgents();
  await waitFor(() => h!.engine.planView().status === "read", 20_000);
  const page = await open();
  await page.waitFor(`document.querySelector("#start-card h2")`);
  await openTab(page, "settings");
  await page.waitFor(`document.querySelector('[data-action="use-free-branch"]')`);
  await shot(page, "branch-name-taken");
  const base = h.engine.record.settings.baseBranch;
  const field = await text(page, '[data-setting="branch"] .field .message');
  expect(field).toContain(`${taken} already exists in this checkout, with 1 commit ${base} doesn’t have; the last, “Side work”`);
  expect(await text(page, '[data-action="use-free-branch"]')).toBe(`Use ${taken}-2`);
  expect(await page.evaluate<boolean>(`document.querySelector('[data-action="start"]').disabled`)).toBe(true);
  // The start card says it too, and offers to look again once it is settled (Kiln Follow Your Run UI AC-START-07).
  expect(await text(page, "[data-holds]")).toContain(`To settle first Feature branch: ${taken} already exists in this checkout, with 1 commit ${base} doesn’t have`);
  expect(await text(page, ".where")).toContain(`Source material source-material/${folder}/ on ${base}`);
  await page.click('[data-action="use-free-branch"]');
  await waitFor(() => h!.engine.record.settings.featureBranch === `${taken}-2`, 10_000);
  await page.waitFor(`document.querySelector('[data-setting="branch"] input').value === ${JSON.stringify(`${taken}-2`)} && !document.querySelector('[data-action="use-free-branch"]')`);
  await waitFor(() => buildSnapshot(h!.engine).settings.fieldErrors.featureBranch === undefined, 20_000);
});

it("shows Needs you for a requirements stage that ended without its report", async () => {
  h = await createHarness({ sourceBrief: "# Count boxes\n", folder, planSessions: [planSession], sessions: [
    { actions: [{ write: { path: prd, content: PRD } }, { result: "I can't finish the PRD: the brief doesn't say who counts the boxes." }, { exit: 0 }] },
  ] });
  hosted(h);
  await h.engine.refreshAgents();
  await waitFor(() => h!.engine.planView().status === "read", 20_000);
  const page = await open();
  await waitFor(() => buildSnapshot(h!.engine).settings.baseCheck === "ok", 20_000);
  const started = await h.engine.start();
  expect(started, JSON.stringify(started)).toMatchObject({ ok: true });
  await waitFor(() => state() === "needs_you", 60_000);
  await page.waitFor(`document.querySelector("[data-stop-found]")?.innerText.includes("It ended before the stage was done")`);
  await shot(page, "6-needs-you-stage");
  expect(page.problems).toEqual([]);
  const stopped = await shown(page);
  expect(stopped).toContain("needs you waiting for you stage 1, which ended early");
  // What it lacks, what its agent said last and its two ways on are on the stage's one card (Kiln Follow Your Run UI AC-STOP-01, AC-STOP-02).
  expect(stopped).toMatch(/it ended before the stage was done.* not yet .*claude said last i can't finish the prd: the brief doesn't say who counts the boxes\./);
  expect(stopped).toMatch(/ resume or finish it in a terminal, then check again .*claude --resume .* check again read the session/);
  // Going on without a fix waits until the person has had it checked again (AC-WAIVE-01).
  expect(stopped).not.toContain("done anyway");
  expect(stopped).not.toMatch(PHASE_WORDING);
  expect(stopped).not.toMatch(/finish the phase|requirements stage ended before/);
  // Feedback is part of the page, not appended below it.
  expect(await page.evaluate<boolean>(`!!document.querySelector("#run-cards [data-feedback]")`)).toBe(true);
}, 120_000);

it("shows the screen before Start when the plan couldn't be read", async () => {
  h = await createHarness({ sourceBrief: "# Count boxes\n", folder, sessions: [] });
  hosted(h);
  await h.engine.refreshAgents();
  await h.engine.refreshRequirementsPlan();
  await waitFor(() => h!.engine.planView().status === "failed", 20_000).catch(() => { throw new Error(JSON.stringify(h!.engine.planView())); });
  const page = await open();
  await page.waitFor(`document.querySelector('[data-plan="failed"]')`);
  await shot(page, "7-before-start-plan-not-read");
  expect(page.problems).toEqual([]);
  await openTab(page, "plan");
  const unread = await shown(page);
  expect(unread).toContain("kiln couldn't read the plan");
  expect(unread).toContain("what kiln already knows");
  expect(await stageStates(page)).toEqual(["next"]);
}, 120_000);

it("shows a PRD started by hand before Start, on the branch that holds it", async () => {
  const hand = "docs/prds/customer-returns";
  h = await createHarness({ files: { "customer-returns-prd.md": PRD }, sessions: [] });
  const skill = join(h.sandbox.root, "claude-config", "skills", "using-the-enso-method");
  mkdirSync(skill, { recursive: true });
  writeFileSync(join(skill, "SKILL.md"), "---\nname: using-the-enso-method\n---\n# Test method\n");
  hosted(h);
  git(h.sandbox, h.repository, "switch", "-q", "-c", "prd/customer-returns");
  writeFileSync(join(h.repository, hand, "customer-returns-prd.md"), PRD + "\nAmended by hand.\n");
  git(h.sandbox, h.repository, "commit", "-qam", "amend the PRD");
  git(h.sandbox, h.repository, "push", "-q", "-u", "origin", "prd/customer-returns");
  git(h.sandbox, h.repository, "switch", "-q", "develop");
  const env = { ...Object.fromEntries(Object.entries(h.env).filter(([key]) => key.toUpperCase() !== "PATH")), PATH: [join(h.sandbox.root, "bin"), h.env.PATH ?? ""].join(delimiter), KILN_NO_BROWSER: "1", KILN_PORT_RANGE: await reservePortRange() };
  const signals = new EventEmitter();
  let address = "";
  let code: number | undefined;
  const run = runKilnCommand(["run", hand], { cwd: h.repository, env, signals, stdout: { write: () => true }, stderr: { write: () => true }, openBrowser: async (url) => { address ||= url; return { kind: "opened" as const }; } });
  void run.then(exit => (code = exit));
  try {
    await waitFor(() => !!address || code !== undefined, 40_000);
    chrome = await launchChrome();
    const page = await chrome.open(address, { width });
    await page.waitFor(`document.querySelector("[data-stands-at]") && document.querySelector('[data-setting=branch] [aria-label="Work on"]') && document.querySelector('[data-plan="failed"]')`);
    await shot(page, "8-before-start-by-hand");
    expect(await text(page, "[data-stands-at]")).toContain("PRD written, no technical design yet");
    await openTab(page, "plan");
    expect(await shown(page)).toContain("started by hand");
    expect(await page.evaluate<string>(`document.querySelector('[data-setting=branch] [aria-label="Work on"] [aria-pressed=true]').textContent.trim()`)).toBe("A branch that exists");
    expect(await page.evaluate<string>(`document.querySelector('[data-setting=branch] [id$="-branch"]').value`)).toBe("prd/customer-returns");
    expect(page.problems).toEqual([]);
  } finally { if (code === undefined) signals.emit("SIGINT"); await run; }
}, 120_000);
