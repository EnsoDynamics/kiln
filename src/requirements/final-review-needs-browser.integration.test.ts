// The final review in a real browser, from the start card to each repository's row and back (Kiln
// Start the Build Repositories AC-CARD-01, AC-CARD-02, AC-HOLD-01, AC-HOLD-03, AC-HOLD-04,
// AC-LIST-03, AC-LIST-04): every need the card names settled from its own row, one that comes up
// just before the press, and a checkout the person pointed to once its repository is being set up.
// A real engine and disposable Git, with the scripted stand-in as each session.
import { existsSync, mkdirSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, afterEach, expect, it } from "vitest";
import { displayPath } from "../engine/worktree-setup.js";
import { readRememberedLocation } from "../state/repository-locations.js";
import { waitFor } from "../test-support/engine-harness.js";
import { atFinalReview, BRANCH, card, checked, endFinalReview, h, holds, repository, requirements, row, serve, server, worktree } from "../test-support/final-review.js";
import { git } from "../test-support/git-repositories.js";
import { launchChrome, type BrowserPage } from "../test-support/headless-chrome.js";
import { runInTerminal, terminalShells } from "../test-support/terminal.js";

let chrome: Awaited<ReturnType<typeof launchChrome>> | undefined;
afterAll(async () => { await chrome?.close(); });
afterEach(endFinalReview);

const at = (...parts: string[]) => join(h.sandbox.root, ...parts);
const START = `document.querySelector("[data-action=start-build]")`;

/** The final review's page, short enough that a link has to bring its row into view. */
async function reviewPage() {
  chrome ??= await launchChrome();
  const page = await chrome.open(server!.address, { height: 420, reducedMotion: true });
  await page.waitFor(START);
  return page;
}
const li = (name: string) => `document.querySelector('[data-repository="${name}"]')`;
/** A repository's row as it reads. */
const read = (page: BrowserPage, name: string) => page.evaluate<string>(`${li(name)}.innerText.replace(/\\s+/g, " ").trim()`);
/** What its base branch can be set to, or nothing where there is nothing to choose. */
const choices = (page: BrowserPage, name: string) => page.evaluate<string[] | null>(`(() => { const field = ${li(name)}.querySelector("select:not([disabled])"); return field && [...field.options].map(one => one.value); })()`);
const choose = (page: BrowserPage, name: string, base: string) => page.evaluate(`(() => { const field = ${li(name)}.querySelector("select"); field.value = ${JSON.stringify(base)}; field.dispatchEvent(new Event("change", { bubbles: true })); })()`);
/** What the page's card says holds the build, by its links' order. */
const held = (page: BrowserPage) => page.evaluate<string[]>(`[...document.querySelectorAll("[data-hold=repository] p")].map(one => one.textContent)`);
/** Whether a point of an element, down from its top, is where the person sees it. */
const inView = (selector: string, down: 0 | 0.5) => `(() => { const box = document.querySelector('${selector}')?.getBoundingClientRect(); const at = box && box.top + box.height * ${down}; return !!box && box.height > 0 && at >= -1 && at < innerHeight; })()`;

it("goes from each need on the card to the row that settles it, and holds the build until the last, a later phase's own (AC-CARD-01, AC-HOLD-01, AC-HOLD-03, AC-HOLD-04, AC-LIST-03, AC-LIST-04)", async () => {
  const made: Record<string, ReturnType<typeof repository>> = {};
  await atFinalReview([requirements("acme-shop, acme/web, acme/loyalty, acme/site, api, tools", "acme-shop", "docs", "reports")], {}, () => {
    for (const name of ["web", "site", "api", "tools", "docs"]) made[name] = repository(name);
    repository("loyalty", false);
    // web is checked out twice, and site where Kiln doesn't look.
    mkdirSync(at("clones"));
    git(h.sandbox, at("clones"), "clone", "-q", made.web!.git("remote", "get-url", "origin"), "web");
    renameSync(at("site"), at(".site"));
    // tools has neither a develop nor a default branch, so nothing can be filled in.
    git(h.sandbox, made.tools!.bare, "symbolic-ref", "HEAD", "refs/heads/gone"); made.tools!.git("push", "-q", "origin", ":develop");
    made.api!.git("push", "-q", "origin", "develop:refs/heads/release/2.4");
  });
  const { api, docs } = made as Record<"api" | "docs", ReturnType<typeof repository>>;
  const post = await serve();
  await checked();
  expect(await post("settings", { bases: { api: "release/2.4" } })).toMatchObject({ status: 200 });
  await checked();
  api.git("push", "-q", "origin", ":release/2.4");
  renameSync(docs.bare, `${docs.bare}-away`);
  expect((await post("start/check")).status).toBe(200);

  const page = await reviewPage();
  const missing = `reports: phase-4-part.md names reports, which isn’t in ${displayPath(h.sandbox.root)}/. Put its checkout there, then check again.`;
  const needs = {
    web: "Choose which checkout of acme/web Kiln uses.", loyalty: "Tell Kiln where acme/loyalty is, or clone it.", site: "Tell Kiln where acme/site is, or clone it.",
    api: "api’s base branch: release/2.4 isn’t on origin.", tools: "tools’s base branch: Choose a base branch.", docs: holds().find(([name]) => name === "docs")?.[1] ?? "", reports: missing,
  };
  expect(needs.docs).toMatch(/^docs’s base branch: Couldn’t reach origin: .*acme\/docs\.git/);
  await page.waitFor(`document.querySelectorAll("[data-hold=repository]").length === 7`);
  expect(await held(page)).toEqual(Object.values(needs));
  expect(card().repositories!.line).toBe("8, and 7 need an answer");

  // The line's own link opens the whole list (AC-CARD-01).
  const another = `document.querySelector("[role=tab]:not(#tab-settings)").click(); scrollTo(0, 0)`;
  /** The link has brought it into view. */
  const seen = async (selector: string, down: 0 | 0.5) => {
    await page.waitFor(inView(selector, down), 5_000).catch(() => {});
    expect(await page.evaluate(inView(selector, down)), selector).toBe(true);
  };
  await page.evaluate(another);
  await page.waitFor(`document.querySelector("#panel-settings").hidden`);
  await page.click("[data-kept=repositories] a");
  await seen("[data-repositories]", 0);
  expect(await page.evaluate(`[document.querySelector("#panel-settings").hidden, [...document.querySelectorAll("[data-repositories] [data-repository]")].map(one => one.dataset.repository)]`)).toEqual([false, ["acme-shop", ...Object.keys(needs)]]);

  // Each need's link brings its own repository's row into view.
  for (const [place, name] of Object.keys(needs).entries()) {
    await page.evaluate(another);
    await page.waitFor(`document.querySelector("#panel-settings").hidden`);
    await page.click(`[data-holds] > [data-hold=repository]:nth-child(${place + 2}) a`);
    await seen(`[data-repository="${name}"]`, 0.5);
  }
  // The rows ask or say what to do.
  expect(await read(page, "web")).toContain("Kiln found two checkouts of acme/web. Which should it use?");
  expect(await page.evaluate<string[]>(`[...${li("web")}.querySelectorAll(".option")].map(one => one.querySelector(".folder, .another-label").textContent)`)).toEqual([...[at("clones", "web"), at("web")].sort().map(displayPath), "Another folder"]);
  for (const name of ["loyalty", "site"]) expect(await read(page, name)).toContain(`Kiln couldn’t find a checkout of acme/${name}. It searched outward from ${displayPath(h.sandbox.root)}/`);
  expect([await read(page, "api"), await choices(page, "api")]).toEqual([expect.stringContaining("release/2.4 isn’t on origin."), expect.arrayContaining(["develop", "main"])]);
  expect([await read(page, "tools"), await choices(page, "tools")]).toEqual([expect.stringContaining("Choose a base branch."), ["", "main"]]);
  // What git said, and nothing about the branches there.
  expect(await read(page, "docs")).toMatch(/Couldn’t reach origin: .*docs/);
  expect(await page.evaluate(`!!${li("docs")}.querySelector("[data-taken-branch]")`)).toBe(false);
  // Kiln can't read reports at all, so its row gives no base branch and no time it was set (AC-LIST-03).
  expect(await read(page, "reports")).toBe(`reports Phase 4 ${missing.slice("reports: ".length)}`);
  expect(await page.evaluate(`(() => { const row = ${li("reports")}; return [row.querySelector("select"), row.querySelector(".value").textContent, row.querySelector("[data-base-set]")]; })()`)).toEqual([null, "", null]);

  // Each choice and each answer has every repository read again, not only its own (AC-HOLD-04).
  const blocked = async (...names: (keyof typeof needs | "taken")[]) => {
    const left = names.map(name => name === "taken" ? `Free the branch name ${BRANCH} in api.` : needs[name]);
    await page.waitFor(`JSON.stringify([...document.querySelectorAll("[data-hold=repository] p")].map(one => one.textContent)) === ${JSON.stringify(JSON.stringify(left))} && !document.querySelector("[data-kept=repositories]").innerText.includes("Checking")`, 10_000).catch(() => {});
    expect(await held(page)).toEqual(left);
    expect(await page.evaluate(`${START}.disabled`)).toBe(true);
  };
  /** The card's own Check again, once its last one has answered. */
  const checkAgain = async () => { await page.waitFor(`document.querySelector("[data-holds] [data-action=check-start]:not([disabled])")`); await page.click("[data-holds] [data-action=check-start]"); };
  repository("reports");
  await choose(page, "api", "main");
  await blocked("web", "loyalty", "site", "tools", "docs");
  expect([await choices(page, "reports"), row("reports").baseBranch]).toEqual([expect.arrayContaining(["develop", "main"]), "develop"]);
  api.git("branch", BRANCH);
  await page.evaluate(`[...${li("web")}.querySelectorAll("label.option")].find(one => one.innerText.includes(${JSON.stringify(displayPath(at("clones", "web")))})).querySelector("input").click()`);
  await page.click(`[data-repository="web"] .use`);
  await blocked("loyalty", "site", "taken", "tools", "docs");
  expect(row("web")).toMatchObject({ located: "answer", checkoutFolder: displayPath(at("clones", "web")) });
  api.git("branch", "-D", BRANCH);
  await choose(page, "tools", "main");
  await blocked("loyalty", "site", "docs");
  await page.evaluate(`(() => { const field = ${li("site")}.querySelector("input"); field.value = ${JSON.stringify(at(".site"))}; field.dispatchEvent(new Event("input", { bubbles: true })); })()`);
  await page.click(`[data-repository="site"] .use`);
  await blocked("loyalty", "docs");

  // The whole command is copied, and the card's own Check again finds the clone, with no answer given (AC-HOLD-03).
  await page.evaluate(`Object.defineProperty(navigator, "clipboard", { value: { writeText: async text => { window.copied = text; } } }); true`);
  await page.click(`[data-repository="loyalty"] [data-command] .copy`);
  await page.waitFor("window.copied");
  const copied = await page.evaluate<string>("window.copied");
  expect(copied).toBe(row("loyalty").question!.clone!.command);
  expect(await read(page, "loyalty")).toContain(`clone it into ${displayPath(at("loyalty"))}, next to acme-shop`);
  expect(runInTerminal(terminalShells(process.env)[0]!, copied, h.sandbox.root, h.env)).toMatchObject({ ok: true });
  await checkAgain();
  // Only a repository a later phase names is left, and it alone holds the build (AC-HOLD-01).
  await blocked("docs");
  expect([row("loyalty").checkoutFolder, row("loyalty").located, readRememberedLocation(h.env, "acme/loyalty")]).toEqual([displayPath(at("loyalty")), "search", { kind: "none" }]);
  expect([row("docs").phases, await post("build/start")]).toMatchObject([["3"], { status: 409, body: { reason: needs.docs } }]);
  renameSync(`${docs.bare}-away`, docs.bare);
  await checkAgain();
  await page.waitFor(`!document.querySelector("[data-holds]") && !${START}.disabled`);

  // A need that comes up after the last check is found at the press, which sets nothing up (AC-HOLD-04).
  docs.git("branch", BRANCH);
  const folders = ["web", "loyalty", "site", "api", "tools", "docs", "reports"];
  const refs = () => ["clones/web", "loyalty", ".site", "api", "tools", "docs", "reports"].map(name => git(h.sandbox, at(name), "for-each-ref", "refs/heads"));
  const before = refs();
  const taken = [["docs", `Free the branch name ${BRANCH} in docs.`]];
  await page.click("[data-action=start-build]");
  await page.waitFor(`document.querySelector("[data-hold=repository]")`, 10_000).catch(() => {});
  await waitFor(() => !h.engine.settingUp);
  await checked();
  expect([h.engine.reviewStop, holds(), await held(page)]).toEqual(["final", taken, [taken[0]![1]]]);
  expect([refs(), folders.filter(name => existsSync(worktree(name))), h.engine.record.repositories.map(one => one.name), h.engine.record.requirements!.phase]).toEqual([before, [], ["acme-shop"], "final_review"]);
  expect(await read(page, "docs")).toContain(`docs already has a branch named ${BRANCH}, in its checkout but not on origin.`);
  docs.git("branch", "-D", BRANCH);
  await page.click(`[data-repository="docs"] [data-check-repositories]`);
  await page.waitFor(`!document.querySelector("[data-holds]") && !${START}.disabled`);

  // A press that sets web up and stops with site's branch made ends Change on both, while api's row can still be changed (AC-LIST-04).
  const offersChange = () => page.evaluate(`["web", "site"].map(name => [...document.querySelectorAll(\`[data-repository="\${name}"] button\`)].some(one => one.innerText === "Change"))`);
  expect(await offersChange()).toEqual([true, true]);
  writeFileSync(at(".site", ".git", "info", "attributes"), "* filter=full-disk\n");
  git(h.sandbox, at(".site"), "config", "filter.full-disk.smudge", "exit 1"); git(h.sandbox, at(".site"), "config", "filter.full-disk.required", "true");
  await page.click("[data-action=start-build]");
  await page.waitFor(`document.querySelector("[data-refused]") && document.querySelector('[data-repository="site"] [data-base-set]')`);
  await checked(); await waitFor(() => !h.engine.stepUnderWay);
  const entry = (name: string) => h.engine.record.repositories.find(one => one.name === name);
  expect([entry("web")!.setupCompletedAt !== undefined, entry("site")!.setupCompletedAt, git(h.sandbox, at(".site"), "branch", "--list", BRANCH).trim(), entry("api")]).toEqual([true, undefined, BRANCH, undefined]);
  expect([await offersChange(), await choices(page, "api")]).toEqual([[false, false], expect.arrayContaining(["develop", "main"])]);
  for (const name of ["web", "site"]) {
    const folder = row(name).checkoutFolder;
    expect(await post("repository-location/change", { repository: `acme/${name}` }), name).toMatchObject({ status: 409 });
    expect(await post("repository-location", { repository: `acme/${name}`, folder: at("web") }), name).toMatchObject({ status: 409 });
    expect([row(name).checkoutFolder, row(name).question], name).toEqual([folder, undefined]);
  }
  // Nothing went wrong on the page but the two presses that were refused.
  expect(page.problems).toEqual(Array(2).fill(expect.stringMatching(/409 \(Conflict\) .*\/api\/build\/start$/)));
  await page.close();
}, 120_000);

it("shows neither the line nor the list for a PRD in one repository, and starts it with one press (AC-CARD-02)", async () => {
  await atFinalReview([requirements("acme-shop"), { actions: [{ result: "Working." }, { exit: 0 }] }], {}, () => {});
  await serve();
  await checked();
  const page = await reviewPage();
  await page.click("#tab-settings");
  await page.waitFor(`!document.querySelector("#panel-settings").hidden && !${START}.disabled`);
  expect(await page.evaluate(`["[data-kept=repositories]", "[data-repositories]", "[data-repository]", "[data-holds]", "[data-action=check-start]"].filter(one => document.querySelector(one))`)).toEqual([]);
  expect(await page.evaluate(`document.querySelector("[data-start=final_review]").innerText`)).not.toContain("Repositories");
  await page.click("[data-action=start-build]");
  await waitFor(() => h.engine.record.requirements!.phase === "closed" && h.claudeCalls().length === 2);
  await h.engine.settled();
  expect(h.claudeCalls()[1]!.prompt).toContain("phase-1-part.md");
  expect(page.problems).toEqual([]);
  await page.close();
}, 60_000);
