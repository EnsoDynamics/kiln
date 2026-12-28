// The final review of a PRD in several repositories from a terminal (Kiln Start the Build
// Repositories AC-CLI-01, AC-CLI-02): what `kiln status` says of each repository, in text and in
// JSON, with every command it gives run against disposable Git, and each answer's effect and
// refusals beside the page's own; and a checkout chosen there kept as the plan changes (AC-PLAN-01).
import { existsSync, mkdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import { displayPath } from "../engine/worktree-setup.js";
import { waitFor } from "../test-support/engine-harness.js";
import { atFinalReview, BRANCH, card, checked, endFinalReview, feedbackSession, h, holds, phaseDoc, phaseFile, repository, requirements, review, row, serve, signals, snapshot, terminal, worktree } from "../test-support/final-review.js";
import { git } from "../test-support/git-repositories.js";
import { runInTerminal, terminalShells } from "../test-support/terminal.js";

afterEach(endFinalReview);

const [shell] = terminalShells(process.env);
/** Runs a command `kiln status` gives in the person's own terminal. */
const inShell = (command: string) => { const ran = runInTerminal(shell!, command, h.sandbox.root, h.env); expect(ran.ok, `${command}\n${ran.said}`).toBe(true); };
/** How every command `kiln status` gives ends. */
const CONTROL = "--only-if-status-matches <token> --command-id '<new-command-id>'";
const at = (...parts: string[]) => join(h.sandbox.root, ...parts);

it("chooses among the checkouts found, refuses a folder as the page does, changes an answer, gives a first one during feedback, and keeps them as the plan changes (AC-CLI-01, AC-CLI-02, AC-PLAN-01)", async () => {
  const mark = signals()("feedback");
  await atFinalReview([requirements("acme-shop, acme/web, acme/docs", "api"), feedbackSession("m-1", mark, { 1: "acme-shop, acme/web", 2: "api, tools" })], {}, () => {
    repository("web"); repository("api"); repository("tools"); repository("docs", false);
    mkdirSync(at("clones"));
    git(h.sandbox, at("clones"), "clone", "-q", git(h.sandbox, at("web"), "remote", "get-url", "origin").trim(), "web");
  });
  const post = await serve();
  await checked();
  const kiln = await terminal();
  const web = async () => (await kiln.status()).review_repositories!.repositories.find(one => one.address_path === "acme/web")!;

  // Each checkout found comes with the command that chooses it, in JSON and in text.
  const first = await web();
  expect(first).toMatchObject({ base_can_change: false, checkout_folder: null, needs: [{ kind: "which", text: "Choose which checkout of acme/web Kiln uses." }] });
  const offered = first.needs![0]!.checkouts!;
  expect(offered.map(one => one.folder).sort()).toEqual([at("clones", "web"), at("web")].sort());
  const answer = (folder: string) => `    kiln locate-repository ${kiln.path} acme/web ${folder} ${CONTROL}`;
  expect(await kiln.said("acme/web")).toEqual(["  acme/web (phases 1) — checkout unknown — base unknown (can’t change now)", "    Choose which checkout of acme/web Kiln uses.", answer("'<folder>'"), ...offered.map(one => answer(one.folder))]);
  // Nothing about its base branch can be chosen while Kiln asks, from the page or here.
  const asked = { text: "web’s base branch can’t be changed yet. Choose which checkout of acme/web Kiln uses." };
  expect(await post("settings", { bases: { web: "main" } })).toMatchObject({ status: 409, body: { reason: asked.text } });
  expect((await kiln.change("settings", "--repository", "acme/web", "--base-branch", "main")).operation).toMatchObject({ state: "failed", reason: asked.text });

  // A folder that isn't its checkout changes nothing, and is refused in the page's words.
  const refused = await post("repository-location", { repository: "acme/web", folder: at("api") });
  expect(refused).toMatchObject({ status: 422, body: { code: "folder_not_accepted", reason: "That checkout’s origin is acme/api, not acme/web." } });
  expect((await kiln.change("locate-repository", "acme/web", at("api"))).operation).toMatchObject({ state: "completed", outcome: "folder_not_accepted", reason: refused.body.reason });
  expect((await web()).needs).toMatchObject([{ kind: "which" }]);
  // Nor is one Kiln doesn't ask about taken.
  const unasked = "The final review isn’t asking where acme/api is.";
  expect(await post("repository-location", { repository: "acme/api", folder: at("api") })).toMatchObject({ status: 409, body: { reason: unasked } });
  expect((await kiln.change("locate-repository", "acme/api", at("api"))).operation).toMatchObject({ state: "failed", reason: unasked });

  // The command given for a listed checkout chooses it, and another answer changes it at the review.
  const chosen = (await web()).needs![0]!.checkouts!.find(one => one.folder === at("clones", "web"))!;
  expect((await kiln.asGiven(chosen.next_argv!)).operation).toMatchObject({ state: "completed", outcome: "located" });
  expect(await web()).toMatchObject({ located_by: "answer", checkout_folder: at("clones", "web"), base_can_change: true, needs: [] });
  expect((await kiln.change("locate-repository", "acme/web", at("web"))).operation).toMatchObject({ state: "completed", outcome: "located" });
  expect(await web()).toMatchObject({ located_by: "answer", checkout_folder: at("web"), needs: [] });
  expect(row("web").checkoutFolder).toBe(displayPath(at("web")));

  // Fixed ones are refused as on the page: the PRD's, whose branch was cut when the run started.
  const fixed = "acme-shop’s base branch can’t be changed now: Set when the run started.";
  expect((await kiln.change("settings", "--repository", "acme/acme-shop", "--base-branch", "main")).operation).toMatchObject({ state: "failed", outcome: "setting_fixed", reason: fixed });

  // While feedback is worked in, a repository never answered for takes its first answer.
  expect((await post("feedback", { text: "Check the plan." })).status).toBe(202);
  await waitFor(() => existsSync(mark.working));
  const docs = async () => (await kiln.status()).review_repositories!.repositories.find(one => one.address_path === "acme/docs")!;
  const asking = (await docs()).needs![0]!;
  expect(asking).toMatchObject({ kind: "where", text: "Tell Kiln where acme/docs is, or clone it.", clone_folder: at("docs") });
  inShell(asking.git_command!);
  expect((await kiln.asGiven(asking.next_argv!)).operation).toMatchObject({ state: "completed", outcome: "located" });
  expect(await docs()).toMatchObject({ located_by: "answer", checkout_folder: at("docs"), base_branch: "develop", base_can_change: true, needs: [] });
  // A base branch origin doesn't have is refused then too, with the ones it has.
  expect((await kiln.change("settings", "--repository", "acme/docs", "--base-branch", "gone")).errors).toMatchObject([{ code: "invalid_input", message: expect.stringMatching(/develop.*main/) }]);
  expect((await docs()).base_branch).toBe("develop");
  expect((await kiln.change("settings", "--repository", "acme/web", "--base-branch", "main")).operation).toMatchObject({ state: "completed" });
  writeFileSync(mark.go, "");
  await h.engine.settled();
  await checked();
  // The feedback took docs off the plan and added tools. web is still checked out twice, and keeps the one chosen and its base branch, whatever reads the plan again (AC-PLAN-01).
  const kept = async (names: string[]) => {
    expect(snapshot().repositories.map(one => one.name)).toEqual(names);
    expect(await web()).toMatchObject({ located_by: "answer", checkout_folder: at("web"), base_branch: "main", needs: [] });
    expect([row(names.at(-1)!).baseBranch, holds()]).toEqual(["develop", []]);
  };
  await kept(["acme-shop", "web", "api", "tools"]);
  expect((await kiln.change("check-again")).operation).toMatchObject({ state: "completed" });
  await kept(["acme-shop", "web", "api", "tools"]);
  // And once Recheck the documents reads a plan changed by hand.
  repository("extra");
  writeFileSync(join(h.engine.worktreePath, phaseFile(2)), phaseDoc(2, "api, extra"));
  writeFileSync(join(h.engine.worktreePath, review), "<h1>Final, by hand</h1>");
  git(h.sandbox, h.engine.worktreePath, "commit", "-qam", "docs: use extra in place of tools");
  expect(await h.engine.resume()).toMatchObject({ ok: true });
  await h.engine.settled();
  await checked();
  await kept(["acme-shop", "web", "api", "extra"]);
}, 60_000);

it("says each need word for word, with what settles it, and settles it when that is run (AC-CLI-01)", async () => {
  const mark = signals()("feedback");
  const made: Record<string, ReturnType<typeof repository>> = {};
  await atFinalReview([requirements("acme-shop, acme/api, acme/web", "acme/docs, acme/tools", "acme/site"), feedbackSession("m-1", mark, {})], {}, () => {
    for (const name of ["api", "web", "docs", "tools", "site"]) made[name] = repository(name);
  });
  const post = await serve();
  await checked();
  const kiln = await terminal();
  const { api, web, docs, tools } = made as Record<"api" | "web" | "docs" | "tools", ReturnType<typeof repository>>;
  // A row that needs nothing is one line.
  expect(await kiln.said("acme/api")).toEqual([`  acme/api (phases 1) — ${at("api")} — develop (can change)`]);
  web.git("push", "-q", "origin", "develop:refs/heads/release/2.4");
  await kiln.change("check-again");
  expect((await kiln.change("settings", "--repository", "acme/web", "--base-branch", "release/2.4")).operation).toMatchObject({ state: "completed" });

  renameSync(api.bare, `${api.bare}-away`);
  web.git("push", "-q", "origin", ":release/2.4");
  // Someone's own branches: one commit in docs's checkout, none of its own on tools's origin, where another PRD Kiln started has it.
  h.sandbox.env.GIT_COMMITTER_DATE = "2025-12-02T12:00:00Z";
  docs.git("switch", "-q", "-c", BRANCH); docs.git("commit", "-q", "--allow-empty", "-m", "mine"); docs.git("switch", "-q", "develop");
  delete h.sandbox.env.GIT_COMMITTER_DATE;
  const mine = docs.git("rev-parse", BRANCH);
  tools.git("push", "-q", "origin", `develop:refs/heads/${BRANCH}`);
  const earlier = join(h.stateDirectory, "..", "gift-cards");
  mkdirSync(earlier, { recursive: true });
  writeFileSync(join(earlier, "prd.json"), JSON.stringify({ startedAt: "2026-11-01T09:00:00.000Z", featureName: "Gift cards", settings: { featureBranch: BRANCH }, repositories: [{ name: "tools", mainCheckoutPath: tools.checkout }] }));
  mkdirSync(worktree("site"), { recursive: true }); writeFileSync(join(worktree("site"), "notes.txt"), "mine");
  expect((await kiln.change("check-again")).operation).toMatchObject({ state: "completed" });

  const again = `    kiln check-again ${kiln.path} ${CONTROL}`;
  const status = async (address: string) => (await kiln.status()).review_repositories!.repositories.find(one => one.address_path === address)!;
  expect((await kiln.status()).review_repositories!.line).toBe("6, and 5 need an answer");
  // Origin can't be reached: what git said, with nothing guessed of its branches (AC-HOLD-01).
  const unreached = await kiln.said("acme/api");
  expect(unreached[0]).toBe(`  acme/api (phases 1) — ${at("api")} — develop (can change)`);
  expect(unreached[1]).toMatch(/^ {4}api’s base branch: Couldn’t reach origin: \S/);
  expect(unreached.at(-1)).toBe(again);
  expect(await status("acme/api")).toMatchObject({ needs: [{ kind: "origin", git_command: null, taken_branch: null }] });
  // A base branch gone from origin, with the choice that settles it.
  expect(await kiln.said("acme/web")).toEqual([`  acme/web (phases 1) — ${at("web")} — release/2.4 (can change)`, "    web’s base branch: release/2.4 isn’t on origin.",
    `    kiln settings ${kiln.path} --repository acme/web --base-branch '<branch>' ${CONTROL}`]);
  expect(await status("acme/web")).toMatchObject({ base_can_change: true, base_branches: expect.arrayContaining(["develop", "main"]) });
  // The name in use in the checkout alone, which renaming doesn't touch on GitHub, and on origin alone, where it does.
  const [freesDocs, freesTools] = [(await status("acme/docs")).needs![0]!, (await status("acme/tools")).needs![0]!];
  expect(freesDocs.taken_branch).toMatchObject({ where: "checkout", commits_not_in_base: 1, renames_on_origin: false });
  expect(await kiln.said("acme/docs")).toEqual([`  acme/docs (phases 2) — ${at("docs")} — develop (can change)`, `    Free the branch name ${BRANCH} in docs.`,
    `    docs already has a branch named ${BRANCH}, in its checkout but not on origin, with 1 commit that isn’t in develop. It was made on Dec 2, 2025.`, `    ${freesDocs.git_command}`, again]);
  expect(freesTools).toMatchObject({ other_prd: "Gift cards", taken_branch: { where: "origin", commits_not_in_base: 0, last_commit_at: null, renames_on_origin: true } });
  expect(await kiln.said("acme/tools")).toEqual([`  acme/tools (phases 2) — ${at("tools")} — develop (can change)`, `    Free the branch name ${BRANCH} in tools.`,
    `    tools already has a branch named ${BRANCH}, on origin but not in its checkout. It holds nothing that develop doesn’t.`,
    "    That branch is the feature branch of Gift cards, which Kiln has started. If that PRD isn’t finished, finish it before you rename the branch. Its run can’t go on without it.",
    "    This renames it on GitHub too, which closes any pull request open from it.", `    ${freesTools.git_command}`, again]);
  // Anything else says what to put right before checking again.
  const stands = `site: Kiln can’t make its worktree at ${displayPath(worktree("site"))}, because that folder already exists and isn’t empty. Move or delete it, then check again.`;
  expect(await kiln.said("acme/site")).toEqual([`  acme/site (phases 3) — ${at("site")} — develop (can change)`, `    ${stands}`, again]);

  // Each is settled by what status gave: the choice, the commands in a terminal, then checking again.
  const [choose] = (await status("acme/web")).needs!;
  expect((await kiln.asGiven(choose!.next_argv!, { "<branch>": "main" })).operation).toMatchObject({ state: "completed" });
  inShell(freesDocs.git_command!); inShell(freesTools.git_command!);
  expect([docs.git("rev-parse", `${BRANCH}-old`), docs.git("branch", "--list", BRANCH), tools.onOrigin(`${BRANCH}-old`)]).toEqual([mine, "", tools.onOrigin("develop")]);
  renameSync(`${api.bare}-away`, api.bare);
  expect((await kiln.asGiven((await status("acme/site")).needs![0]!.next_argv!)).operation).toMatchObject({ state: "completed" });
  expect(holds()).toEqual([["site", stands]]);
  expect((await status("acme/web")).base_branch).toBe("main");

  // While feedback is worked in no command checks the repositories again, so none is given.
  expect((await post("feedback", { text: "Check the plan." })).status).toBe(202);
  await waitFor(() => existsSync(mark.working));
  await checked();
  expect(await kiln.said("acme/site")).toEqual([`  acme/site (phases 3) — ${at("site")} — develop (can change)`, `    ${stands}`]);
  expect((await status("acme/site")).needs).toMatchObject([{ kind: "other", git_command: null, next_argv: null, next_command: null }]);
  writeFileSync(mark.go, "");
  await h.engine.settled();
}, 60_000);

it("refuses kiln start-build for a check still running, a branch changed since the last one, and a setup that stops, each as the page says it, then starts (AC-CLI-02)", async () => {
  let local!: ReturnType<typeof repository>, fresh!: ReturnType<typeof repository>;
  await atFinalReview([requirements("acme-shop, local, fresh"), { actions: [{ result: "Working." }, { exit: 0 }] }], {}, async () => {
    git(h.sandbox, h.repository, "branch", BRANCH, "develop");
    local = repository("local"); local.git("branch", BRANCH);
    fresh = repository("fresh");
    expect(await h.engine.changeStart({ from: "existing", bringUpToDate: false })).toMatchObject({ ok: true });
    expect(await h.engine.changeSettings({ featureBranch: BRANCH })).toMatchObject({ ok: true });
  });
  await serve();
  await checked();
  const kiln = await terminal();
  const startBuild = async () => (await kiln.change("start-build")).operation;
  const nothingMade = () => expect([h.engine.reviewStop, h.engine.record.repositories.map(one => one.name)]).toEqual(["final", ["acme-shop"]]);

  // While a check the person waits for runs, the press waits, as the page's button does.
  let release = () => {};
  const inner = h.engine as unknown as { readReview: (...args: unknown[]) => Promise<unknown> }, readReview = inner.readReview.bind(h.engine);
  const slow = vi.spyOn(inner, "readReview").mockImplementation(async (...args) => { await new Promise<void>(resolve => { release = resolve; }); return readReview(...args); });
  void h.engine.rerunStartChecks(true);
  await waitFor(() => h.engine.reviewRepositories.waiting);
  expect((await kiln.status()).review_repositories).toMatchObject({ checking: true, line: "Checking 3 repositories…" });
  expect(await startBuild()).toMatchObject({ state: "refused", reason: "Kiln is still checking the repositories." });
  slow.mockRestore(); release();
  await checked();
  nothingMade();

  // The branch moved after the check the person waited for: the press pauses, with the card's words, and nothing is set up.
  local.git("branch", "-f", BRANCH, "origin/main");
  const paused = await startBuild();
  const { detail, caution } = card().paused!;
  expect(detail).toContain("local");
  expect(paused).toMatchObject({ state: "failed", outcome: "start_changed", reason: expect.stringContaining(detail) });
  expect((await kiln.status()).review_repositories!.reason).toBe(`${detail} ${caution}`);
  nothingMade();

  // Told, the next press goes on, until git can't write fresh's files.
  const attributes = join(fresh.checkout, ".git", "info", "attributes");
  mkdirSync(join(attributes, ".."), { recursive: true });
  writeFileSync(attributes, "* filter=full-disk\n"); fresh.git("config", "filter.full-disk.smudge", "exit 1"); fresh.git("config", "filter.full-disk.required", "true");
  const stopped = await startBuild();
  await checked();
  expect(stopped).toMatchObject({ state: "failed", reason: expect.stringMatching(/^Kiln made fresh’s branch, but couldn’t make its worktree\. git said: [\s\S]+ local is set up\. Start the build again, and Kiln makes only what’s missing\.$/) });
  expect([card().refused, (await kiln.status()).review_repositories!.reason, h.engine.reviewStop]).toEqual([stopped.reason, stopped.reason, "final"]);
  // What it made is fixed, and says so.
  expect(await kiln.said("acme/fresh")).toEqual([`  acme/fresh (phases 1) — ${at("fresh")} — develop (fixed)`]);
  expect((await kiln.status()).review_repositories!.repositories.slice(1)).toMatchObject([{ label: "local", base_can_change: false, base_set: "build_start" }, { label: "fresh", base_can_change: false, base_set: "build_start" }]);

  writeFileSync(attributes, "");
  await waitFor(() => !h.engine.stepUnderWay);
  expect(await startBuild()).toMatchObject({ state: "completed" });
  await h.engine.settled();
  expect(h.engine.record.requirements!.phase).toBe("closed");
  expect(git(h.sandbox, worktree("fresh"), "branch", "--show-current").trim()).toBe(BRANCH);
}, 60_000);

it("checks the final review of a PRD in one repository again from the terminal (AC-CLI-02)", async () => {
  await atFinalReview([requirements(undefined)], {}, () => {});
  await serve();
  const kiln = await terminal();
  const start = async () => (await kiln.status()).controls.find(one => one.name === "start-build")!;
  await waitFor(() => h.engine.buildRouteHold() === undefined);
  expect([(await kiln.status()).review_repositories, (await start()).available]).toEqual([null, true]);
  const stray = join(h.engine.worktreePath, "stray.txt");
  writeFileSync(stray, "mine");
  expect((await kiln.change("check-again")).operation).toMatchObject({ state: "completed" });
  expect(await start()).toMatchObject({ available: false, reason: expect.stringContaining("uncommitted") });
  expect(card().holds.map(hold => hold.text).join()).toContain("uncommitted");
  rmSync(stray);
  expect((await kiln.change("check-again")).operation).toMatchObject({ state: "completed" });
  expect(await start()).toMatchObject({ available: true });
}, 60_000);
