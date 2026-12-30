// The final review beside a start from finished documents, on the same repositories and the same
// computer (Kiln Start the Build Repositories AC-HOLD-02, AC-LIST-02): the same questions word for
// word, the same answers taken and refused, each one's answers used by the other and by a later
// run, the same base branches offered, and each PRD's own choice kept to itself. Two real runs, one
// of them the `kiln run` command, in a browser, over disposable Git.
import { EventEmitter } from "node:events";
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, afterEach, expect, it } from "vitest";
import type { Snapshot } from "../engine/snapshot.js";
import { displayPath } from "../engine/worktree-setup.js";
import { runKilnCommand } from "../kiln-command.js";
import { readRememberedLocation } from "../state/repository-locations.js";
import { waitFor } from "../test-support/engine-harness.js";
import { atFinalReview, checked, endFinalReview, h, holds, repository, requirements, row, serve, server } from "../test-support/final-review.js";
import { FOLDER, prdDirectoryFiles } from "../test-support/fixture-documents.js";
import { commitFiles, fixtureAgentPath, git } from "../test-support/git-repositories.js";
import { launchChrome, type BrowserPage } from "../test-support/headless-chrome.js";
import { reservePortRange } from "../test-support/os-ports.js";
import { nextViewSnapshot, viewEventReader } from "../test-support/view-event-stream.js";

let chrome: Awaited<ReturnType<typeof launchChrome>> | undefined;
const open: (() => Promise<unknown>)[] = [];
afterAll(async () => { await chrome?.close(); });
afterEach(async () => { for (const stop of open.splice(0)) await stop(); await endFinalReview(); });

const at = (...parts: string[]) => join(h.sandbox.root, ...parts);

/** A PRD whose documents are finished, naming these repositories, beside the one at its final review. */
function finishedPrd(folder: string, repositories: string) {
  const files = Object.fromEntries(Object.entries(prdDirectoryFiles()).map(([name, content]) => {
    const [title, ...rest] = content.split("\n");
    return [name === `${FOLDER}-prd.md` ? `${folder}-prd.md` : name, name.startsWith("phase-1-") ? [title, "", `**Repositories:** ${repositories}`, ...rest].join("\n") : content];
  }));
  commitFiles(h.sandbox, h.repository, `docs/prds/${folder}`, files);
  git(h.sandbox, h.repository, "push", "-q", "origin", "develop");
}

/** `kiln run` on it, as far as its start page. */
async function startPage(folder: string) {
  const signals = new EventEmitter(), quiet = { write: () => true };
  let serving!: (address: string) => void;
  const address = new Promise<string>(resolve => (serving = resolve));
  const done = runKilnCommand(["run", `docs/prds/${folder}/`], { cwd: h.repository, env: { ...h.env, PATH: fixtureAgentPath(h.sandbox.env, at("bin")), KILN_PORT_RANGE: await reservePortRange(), KILN_NO_BROWSER: "1" },
    stdout: quiet, stderr: quiet, signals, openBrowser: async () => ({ kind: "opened" as const }), onServing: serving });
  const stop = async () => { signals.emit("SIGINT"); await done; };
  open.push(stop);
  const page = await address, { origin } = new URL(page);
  const token = /<meta name="kiln-token" content="([0-9a-f]+)">/.exec(await (await fetch(page)).text())![1]!;
  const send = async (method: string, path: string, body?: unknown) => {
    const response = await fetch(`${origin}/api/${path}`, { method, headers: { "X-Kiln-Token": token, Origin: origin, "Content-Type": "application/json" }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    return { status: response.status, body: await response.json() as Record<string, unknown> };
  };
  const snapshot = async () => (await send("GET", "snapshot")).body as unknown as Snapshot;
  const its = async (name: string) => (await snapshot()).repositories.find(one => one.name === name)!;
  /** Once nothing reads the repositories. */
  const settled = () => waitFor(async () => { const now = await snapshot(); return now.settings.baseCheck !== undefined && now.settings.baseCheck !== "checking" && now.repositories.every(one => one.baseCheck !== "checking"); });
  // The base branches are read once a page connects.
  const connected = new AbortController();
  await nextViewSnapshot(viewEventReader(await fetch(`${origin}/api/events?token=${token}`, { signal: connected.signal })));
  connected.abort();
  await settled();
  const again = async () => { expect((await send("POST", "start/check", {})).status).toBe(200); await settled(); };
  return { address: page, post: (path: string, body: unknown) => send("POST", path, body), row: its, settled, again, stop: async () => { open.splice(open.indexOf(stop), 1); await stop(); } };
}

/** The Settings tab of a run's page. */
async function settingsOf(address: string) {
  chrome ??= await launchChrome();
  const page = await chrome.open(address);
  await page.waitFor(`document.querySelector("#tab-settings")`);
  await page.click("#tab-settings");
  await page.waitFor(`document.querySelector("[data-repositories]")`);
  return page;
}
const li = (name: string) => `document.querySelector('[data-repository="${name}"]')`;
/** The question a row asks, as the page words it. */
const question = async (page: BrowserPage, name: string) => { await page.waitFor(`${li(name)}?.querySelector(".question")`); return page.evaluate<string>(`${li(name)}.querySelector(".question").innerText.replace(/\\s+/g, " ").trim()`); };
const bases = async (page: BrowserPage, name: string) => { await page.waitFor(`${li(name)}?.querySelector("select:not([disabled])")?.options.length > 1`); return page.evaluate<string[]>(`[...${li(name)}.querySelector("select").options].map(one => one.value)`); };

it("asks, offers, refuses and remembers what a start from finished documents does, and keeps each PRD's base branches its own (AC-HOLD-02, AC-LIST-02)", async () => {
  const named = "acme-shop, acme/web, acme/docs, api";
  let api!: ReturnType<typeof repository>;
  await atFinalReview([requirements(named)], {}, () => {
    const web = repository("web");
    mkdirSync(at("clones"));
    for (const [from, to] of [["clones", "web"], [".", ".web"]] as const) git(h.sandbox, at(from), "clone", "-q", web.git("remote", "get-url", "origin"), to);
    repository("docs"); renameSync(at("docs"), at(".docs"));
    // One branch only origin has, and one only the checkout has.
    api = repository("api");
    api.git("push", "-q", "origin", "develop:refs/heads/release/2.4"); api.git("branch", "mine-only");
    git(h.sandbox, api.checkout, "update-ref", "-d", "refs/remotes/origin/release/2.4");
  });
  finishedPrd("gift-cards", named); finishedPrd("loyalty", named);
  const post = await serve();
  await checked();
  const finished = await startPage("gift-cards");
  const [review, start] = [await settingsOf(server!.address), await settingsOf(finished.address)];

  // Which checkout, and where one is, are asked in the same words, and the same base branches are offered.
  const [which, where] = [await question(review, "web"), await question(review, "docs")];
  expect([which, where]).toEqual([
    `Kiln found two checkouts of acme/web. Which should it use? ${[at("clones", "web"), at("web")].map(displayPath).sort().map(folder => `${folder} git@github.com:acme/web.git`).join(" ")} Another folder Kiln remembers this on this computer only. Nothing is written to any repository. Use this checkout`,
    expect.stringMatching(/^Kiln couldn’t find a checkout of acme\/docs\. .* Where is it on this computer\? Use this folder Kiln remembers this on this computer only\. .* git clone /),
  ]);
  expect([await question(start, "web"), await question(start, "docs")]).toEqual([which, where]);
  const offered = await bases(review, "api");
  expect(await bases(start, "api")).toEqual(offered);
  expect([...offered].sort()).toEqual(["develop", "main", "release/2.4"]);

  // A folder that can't be it is refused for the same reason by both, and neither remembers it.
  git(h.sandbox, at(".docs"), "worktree", "add", "-q", "-b", "looking", at("docs-worktree"));
  mkdirSync(at("plain"));
  const config = at(".docs", ".git", "config"), sound = readFileSync(config, "utf8");
  const wrong: [string, string | RegExp][] = [
    ["docs", "Enter a full path, starting with / or ~."], [at("nowhere"), "That folder doesn’t exist."], [at("plain"), "That folder isn’t a Git checkout."], [api.checkout, "That checkout’s origin is acme/api, not acme/docs."],
    [at("docs-worktree"), `That folder is a worktree of ${displayPath(at(".docs"))}. Give the checkout itself.`], [at(".docs"), /^Couldn't read .+\.docs's checkout: .*bad config/],
  ];
  for (const [folder, why] of wrong) {
    if (folder === at(".docs")) writeFileSync(config, "[core\n");
    const [here, there] = [await post("repository-location", { repository: "acme/docs", folder }), await finished.post("repository-location", { repository: "acme/docs", folder })];
    expect([here.status >= 400, here.body.reason], folder).toEqual([true, typeof why === "string" ? why : expect.stringMatching(why)]);
    expect([there.status >= 400, there.body.reason], folder).toEqual([true, here.body.reason]);
    expect(readRememberedLocation(h.env, "acme/docs"), folder).toEqual({ kind: "none" });
  }
  writeFileSync(config, sound);

  // An answer given at either is remembered the same way, and the other uses it without asking.
  const remembered = (name: string) => { const read = readRememberedLocation(h.env, `acme/${name}`); return read.kind === "remembered" ? read.location.folder : read.kind; };
  expect(await finished.post("repository-location", { repository: "acme/web", folder: at("clones", "web") })).toMatchObject({ status: 200 });
  expect((await post("start/check")).status).toBe(200);
  expect([remembered("web"), row("web").located, row("web").checkoutFolder, holds().map(([name]) => name)]).toEqual([at("clones", "web"), "answer", displayPath(at("clones", "web")), ["docs"]]);
  expect(await post("repository-location", { repository: "acme/docs", folder: at(".docs") })).toMatchObject({ status: 200 });
  await checked(); await finished.settled(); await finished.again();
  expect([remembered("docs"), await finished.row("docs")]).toMatchObject([at(".docs"), { located: "answer", checkoutFolder: displayPath(at(".docs")), needs: [] }]);
  // Change asks again in the same words too, and Another folder takes one Kiln didn't list.
  for (const page of [review, start]) {
    const change = `[...${li("web")}.querySelectorAll("button")].find(one => one.innerText === "Change" && !one.disabled)`;
    await page.waitFor(change, 10_000).catch(() => {});
    expect(await page.evaluate(`(() => { const button = ${change}; button?.click(); return !!button; })()`)).toBe(true);
    await page.waitFor(`${li("web")}.querySelector(".question")`, 10_000).catch(() => {});
    expect(await page.evaluate(`!!${li("web")}.querySelector(".question")`)).toBe(true);
  }
  await checked(); await finished.settled();
  const asked = await question(review, "web");
  expect(await question(start, "web")).toBe(asked);
  await review.evaluate(`(() => { const field = ${li("web")}.querySelector(".question input[type=text]"); field.value = ${JSON.stringify(at(".web"))}; field.dispatchEvent(new Event("input", { bubbles: true })); })()`);
  await review.click(`[data-repository="web"] .question .use`);
  await waitFor(() => remembered("web") === at(".web"));
  await checked();
  expect([row("web").checkoutFolder, holds()]).toEqual([displayPath(at(".web")), []]);

  // Each PRD's choice is its own, over a check and a restart of either (AC-LIST-02).
  expect(await post("settings", { bases: { api: "release/2.4" } })).toMatchObject({ status: 200 });
  await checked();
  await finished.again();
  expect((await finished.row("api")).baseBranch).toBe("develop");
  expect(await finished.post("settings", { bases: { api: "main" } })).toMatchObject({ status: 200 });
  await finished.settled();
  for (const page of [review, start]) await page.close();
  await finished.stop();
  await server!.close(); h.reopenFromDisk(); await serve();
  await waitFor(() => h.engine.checkingRepositories === undefined && row("api").baseBranches !== undefined);
  expect([row("api").baseBranch, row("web").checkoutFolder, holds()]).toEqual(["release/2.4", displayPath(at(".web")), []]);
  // The first opened again keeps its own; a run that is new starts from the default, and asks for neither checkout.
  for (const [folder, base] of [["gift-cards", "main"], ["loyalty", "develop"]] as const) {
    const run = await startPage(folder);
    expect([(await run.row("api")).baseBranch, (await run.row("web")).checkoutFolder, (await run.row("docs")).checkoutFolder], folder).toEqual([base, displayPath(at(".web")), displayPath(at(".docs"))]);
    await run.stop();
  }
}, 120_000);
