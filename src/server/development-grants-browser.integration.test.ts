/** Real browser -> authenticated API -> private files and real product/API/web Git workspaces. */
import { afterEach, describe, expect, it } from "vitest";
import { Engine } from "../engine/engine.js";
import { documentsFound } from "../engine/snapshot.js";
import { readPlanAt } from "../engine/plan-reading.js";
import { createHarness, waitFor, type Harness } from "../test-support/engine-harness.js";
import { createGithubOrigin, createRepository, git } from "../test-support/git-repositories.js";
import { launchChrome, type BrowserPage, type HeadlessChrome } from "../test-support/headless-chrome.js";
import { openTab } from "../test-support/prd-page.js";
import { startLocalServer, type LocalServer } from "./local-server.js";
import { join } from "node:path";
let h: Harness | undefined; let engine: Engine | undefined; let chrome: HeadlessChrome | undefined; let server: LocalServer | undefined;
afterEach(async () => { await chrome?.close(); await server?.close(); engine?.close(); await h?.cleanup(); chrome = undefined; server = undefined; engine = undefined; h = undefined; });
const EARLY = "[data-setting=early_merges]"; const DIALOG = "[data-settings-tab] [role=alertdialog]"; const UNCOVERED = "[data-early-uncovered]";
const text = (page: BrowserPage, selector: string) => page.evaluate<string>(`(document.querySelector(${JSON.stringify(selector)})?.innerText ?? "").replace(/\\s+/g, " ").trim()`);
// The switch is disabled while the previous save is in flight, and a click then is ignored; wait for it first.
async function flip(page: BrowserPage) { const box = `document.querySelector("${EARLY} [role=switch]")`; await page.waitFor(`${box} && !${box}.disabled`); await page.evaluate(`${box}.click()`); }
async function agree(page: BrowserPage) { await page.waitFor(`document.querySelector("${DIALOG}")`); await page.evaluate(`[...document.querySelectorAll("${DIALOG} button")].find(one => one.innerText.startsWith("Yes")).click()`); await page.waitFor(`!document.querySelector("${DIALOG}")`); }
describe("current PRD targets and grant browser controls", () => {
  it("allows every branch at once or those left out, notices a base changed afterwards, and separately approves a repository added after Start", async () => {
    h = await createHarness({ sessions: [{ actions: [] }], files: { "customer-returns-prd.md": "# PRD: Customer returns\n\n## Acceptance Criteria\n- [ ] **AC-RET-01 — Deliver API/web.** Verify development.\n", "technical-design.md": "# Technical Design\n\nAPI/web are separate from the documents-only product repository.\n", "phase-1-deliver.md": "# Phase 1: Deliver\n\n**Repositories:** returns-api, returns-web\n\n## Acceptance criteria covered\nAC-RET-01\n" } });
    const named = ["returns-api", "returns-web"].map(name => { const origin = createGithubOrigin(h!.sandbox, "acme", name); const mainCheckoutPath = createRepository(h!.sandbox, name, origin.url); git(h!.sandbox, mainCheckoutPath, "push", "origin", "develop"); git(h!.sandbox, mainCheckoutPath, "push", "origin", "develop:preview"); return { name, mainCheckoutPath, github: `acme/${name}` }; });
    h.env.GIT_SSH_COMMAND = h.sandbox.env.GIT_SSH_COMMAND;
    h.engine.close();
    engine = new Engine({ paths: h.engine.paths, record: h.engine.record, stateDirectory: h.stateDirectory, tools: h.tools, env: h.env, prdTree: git(h.sandbox, h.repository, "rev-parse", `HEAD:${h.engine.paths.prdDirectoryFromRoot}`).trim(), namedRepositories: named, originRetryMs: 0, sleepReader: { next: () => Promise.resolve([]) } });
    await engine.refreshAgents();
    const plan = readPlanAt(h.repository, engine.paths.prdDirectoryFromRoot); if (!plan.ok) throw new Error(plan.problem);
    const documents = documentsFound(join(h.repository, engine.paths.prdDirectoryFromRoot), "customer-returns", plan.plan, { designFile: "technical-design.md", phaseDocCount: 1, repositories: named }, "acme-shop");
    server = await startLocalServer({ engine, documents, port: 0, folderName: "customer-returns", featureName: "Customer returns", token: engine.record.token });
    chrome = await launchChrome(); let page = await chrome.open(server.address);
    await openTab(page, "settings");
    const chosen = () => engine!.record.settings.developmentDeployments;
    const [shop, api, web] = [["acme-shop", "develop"], ["returns-api", "develop"], ["returns-web", "develop"]].map(([name, baseBranch]) => ({ target: { repository: `github.com/acme/${name}`, baseBranch: baseBranch! } }));
    // Permission given to one branch says which are still not covered, and can be given to those too.
    expect(await engine.changeSettings({ earlyMerges: true, earlyMergeTargets: [shop!.target] })).toMatchObject({ ok: true });
    await page.waitFor(`document.querySelector("${UNCOVERED}")`);
    expect(await text(page, UNCOVERED)).toBe("develop in returns-api and develop in returns-web aren’t covered. Allow early merges there too");
    await page.click(`${UNCOVERED} button`);
    await page.waitFor(`document.querySelector("${DIALOG}")`);
    expect(await text(page, DIALOG)).toContain("Allow Kiln to merge into develop in returns-api and develop in returns-web during the build?");
    await agree(page);
    await waitFor(() => chosen()?.targets.length === 3);
    expect(chosen()).toEqual({ enabled: true, targets: [shop, api, web] });
    // Off takes no question, and withdraws them all.
    await flip(page);
    await waitFor(() => chosen()?.enabled === false);
    expect(chosen()?.targets).toEqual([]);
    // On again asks for every branch at once; a base changed afterwards is a branch nobody agreed to.
    await flip(page); await agree(page);
    await waitFor(() => chosen()?.targets.length === 3);
    await page.evaluate(`(() => { const input = document.querySelector('[data-repository="returns-api"] select'); input.value = 'preview'; input.dispatchEvent(new Event('change', { bubbles: true })); })()`);
    await page.waitFor(`document.querySelector("${UNCOVERED}")?.innerText.includes("preview in returns-api isn’t covered")`);
    await page.click(`${UNCOVERED} button`); await agree(page);
    await page.waitFor(`!document.querySelector("${UNCOVERED}")`);
    await page.close(); page = await chrome.open(server.address);
    await openTab(page, "settings");
    await page.waitFor(`document.querySelector("${EARLY} [role=switch]").getAttribute("aria-checked") === "true"`);
    expect(await page.evaluate<boolean>(`!!document.querySelector("${UNCOVERED}")`)).toBe(false);
    expect(engine.record.developmentAuthorization?.enabled).toBe(false);
    // In the order each was agreed to.
    const targets = [{ repository: "github.com/acme/acme-shop", baseBranch: "develop" }, { repository: "github.com/acme/returns-web", baseBranch: "develop" }, { repository: "github.com/acme/returns-api", baseBranch: "preview" }];
    expect(chosen()?.targets.map(one => one.target)).toEqual(targets);
    for (const retired of ["rememberForPrdRepository", "useSavedTargetsForThisPrd", "preferenceRevision"]) {
      const response = await fetch(new URL("/api/settings", server.address), { method: "POST", headers: { "Content-Type": "application/json", "X-Kiln-Token": engine.record.token, Origin: new URL(server.address).origin }, body: JSON.stringify({ developmentDeployments: { enabled: true, targets: engine.record.settings.developmentDeployments!.targets, [retired]: retired === "preferenceRevision" ? 1 : true } }) });
      expect(response.status).toBe(400);
      expect(await response.text()).toContain("Unknown development-deployment setting");
    }
    await page.evaluate(`if (!document.querySelector('[data-start] .refined input').checked) document.querySelector('[data-start] .refined input').click()`);
    await page.waitFor(`[...document.querySelectorAll('button')].find(e => e.textContent.trim() === 'Start the build')?.disabled === false`);
    await page.evaluate(`[...document.querySelectorAll('button')].find(e => e.textContent.trim() === 'Start the build').click()`);
    await engine.settled();
    await page.waitFor(`document.querySelector('article[aria-label="Early merges for acme-shop"]').innerText.includes('Authorized for this run')`, 20_000);
    expect(engine.record.developmentAuthorization?.grants.map(one => one.target)).toEqual(targets);
    expect(engine.record.settings.developmentDeployments?.targets.map(one => one.target)).toEqual(targets);
    expect(await page.evaluate(`document.querySelectorAll('.merge-target button').length`)).toBe(0);
    const origin = createGithubOrigin(h.sandbox, "acme", "returns-late");
    const checkout = createRepository(h.sandbox, "returns-late", origin.url);
    git(h.sandbox, checkout, "push", "origin", "develop");
    h.env.GIT_SSH_COMMAND = h.sandbox.env.GIT_SSH_COMMAND;
    expect(await engine.addRepository("returns-late")).toMatchObject({ ok: true, added: true });
    expect(engine.record.developmentAuthorization?.grants.map(one => one.target)).toEqual(targets);
    await page.waitFor(`document.querySelector('article[aria-label="Early merges for returns-late"] button')`);
    const calls = h.claudeCalls().length;
    await page.evaluate(`document.querySelector('article[aria-label="Early merges for returns-late"] button').click()`);
    await waitFor(() => engine!.record.developmentAuthorization!.grants.length === 4);
    expect(engine.record.developmentAuthorization?.grants.at(-1)?.target).toEqual({ repository: "github.com/acme/returns-late", baseBranch: "develop" });
    expect(h.claudeCalls()).toHaveLength(calls); expect(engine.record.phases["1"]?.stop).toBeDefined();
    await page.waitFor(`document.querySelector('article[aria-label="Early merges for returns-late"]').innerText.includes('Authorized for this run')`);
    expect(await page.evaluate(`document.querySelector('.delivery input[type=text]') === null && !document.querySelector('.delivery').innerText.includes('non-production')`)).toBe(true);
    const handoff = await page.evaluate<string>(`document.querySelector('.handoff details pre').textContent`);
    expect(handoff).toContain("replaces earlier blanket restrictions");
    expect(handoff).toContain("repository and baseBranch");
    expect(handoff).toContain("Never bypass protections");
    // Changed permissions retain fresh-session setup without adding a paste step to Resume.
    expect(await page.evaluate(`document.querySelector('.handoff details').parentElement.querySelectorAll('pre').length`)).toBe(2);
    expect(await page.evaluate(`[...document.querySelectorAll('button')].some(button => button.textContent.trim() === 'Copy recovery prompt')`)).toBe(false);
    expect(page.problems).toEqual([]);
  });
});
