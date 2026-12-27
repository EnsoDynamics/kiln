// The final review of a PRD in several repositories, from what each needs to the build it starts
// (Kiln Start the Build Repositories AC-LIST-01 to 04, AC-CARD-01, AC-CARD-02, AC-HOLD-01 to 04,
// AC-TAKEN-01 to 03, AC-SETUP-01 to 03, AC-PLAN-01, AC-PLAN-02): a real engine, HTTP, a browser and
// disposable Git, with the scripted stand-in as each session. Every kind of need, and every place a
// setup can stop, is proved on its own in src/engine/final-review-repositories.integration.test.ts.
import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";
import { processStartTime } from "../platform/process-start-time.js";
import { writePrdRecord } from "../state/records.js";
import { writeJsonAtomically } from "../state/state-files.js";
import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, afterEach, expect, it, onTestFinished, vi } from "vitest";
import { reviewFacts, reviewText } from "../control/review-repositories.js";
import { discardResetState, freshResetRecord } from "../engine/reset.js";
import { EXIT_HOLD_HOME_REASON } from "../engine/engine.js";
import { runFacts } from "../engine/run-facts.js";
import { withRunView } from "../engine/run-view.js";
import { buildSnapshot } from "../engine/snapshot.js";
import { displayPath } from "../engine/worktree-setup.js";
import { startLocalServer, type LocalServer } from "../server/local-server.js";
import { createHarness, waitFor, type Harness, type ScenarioSession } from "../test-support/engine-harness.js";
import { ASSUMPTIONS, DESIGN, PRD } from "../test-support/fixture-documents.js";
import { createGithubOrigin, createRepository, git } from "../test-support/git-repositories.js";
import { launchChrome } from "../test-support/headless-chrome.js";
import { boundPort } from "../test-support/os-ports.js";
import { runInTerminal, terminalShells } from "../test-support/terminal.js";

let chrome: Awaited<ReturnType<typeof launchChrome>> | undefined;
afterAll(async () => { await chrome?.close(); });
let h: Harness;
let server: LocalServer | undefined;
afterEach(async () => { await server?.close(); server = undefined; await h?.cleanup(); });

const folder = "count-boxes";
const dir = `docs/prds/${folder}`;
const BRANCH = `feature/${folder}`;
const review = `${dir}/${folder}-stakeholder-review.html`;
const phaseFile = (id: number) => `${dir}/phase-${id}-part.md`;
const phaseDoc = (id: number, repositories?: string) => `# Phase ${id}: Part ${id}\n${repositories ? `\n**Repositories:** ${repositories}\n` : ""}\n## Acceptance criteria covered\nAC-RET-01\n\n## Phase dependencies\n${id === 1 ? "None" : id - 1}\n`;
const report = (messages: string[] = [], by = "this_session") => ({ result: "```kiln-report\n" + JSON.stringify({
  kilnReport: 1, ran: [{ skill: "phase-split", title: "phase-split" }], finished: true, next: { kind: "build", skill: "build", title: "build", reaches: [] },
  milestones: ["prd_refined", "design_ready", "requirements_finished", "review_made"].map(name => ({ name, by })), prdDirectory: dir,
  ...(messages.length ? { messages: messages.map(id => ({ id, outcome: "worked_in" })), changes: ["The plan's repositories."] } : {}),
}) + "\n```" });
/** One session that writes everything up to the final review, over the repositories each phase names. */
const requirements = (...phases: (string | undefined)[]): ScenarioSession => ({ actions: [
  { write: { path: `${dir}/${folder}-prd.md`, content: PRD } }, { write: { path: `${dir}/technical-design.md`, content: DESIGN } }, { write: { path: `${dir}/${folder}-assumptions.md`, content: ASSUMPTIONS } },
  ...phases.map((repositories, at) => ({ write: { path: phaseFile(at + 1), content: phaseDoc(at + 1, repositories) } })),
  { write: { path: review, content: "<h1>Final</h1>" } }, { commit: "requirements" }, report(), { exit: 0 }] });
/** Feedback worked in: the phases' repositories as it leaves them, once `go` is there. */
const feedbackSession = (message: string, marks: { working: string; go: string }, phases: Record<number, string>, by?: string): ScenarioSession => ({ actions: [
  { touch: marks.working }, { waitForFile: marks.go }, ...Object.entries(phases).map(([id, repositories]) => ({ write: { path: phaseFile(Number(id)), content: phaseDoc(Number(id), repositories) } })),
  { write: { path: review, content: `<h1>Final after ${message}</h1>` } }, { commit: message }, report([message], by), { exit: 0 }] });

/** What a session says when the requirements go on after it, with the milestones reached so far. */
const goesOn = (next: string, milestones: string[], messages: string[] = []) => ({ result: "```kiln-report\n" + JSON.stringify({
  kilnReport: 1, ran: [{ skill: "phase-split", title: "phase-split" }], finished: true, next: { kind: "requirements", skill: next, title: next, reaches: [] },
  milestones: milestones.map(name => ({ name, by: "this_session" })), prdDirectory: dir,
  ...(messages.length ? { messages: messages.map(id => ({ id, outcome: "worked_in" })), changes: ["The plan is cut again."] } : {}),
}) + "\n```" });

/** A repository on GitHub with `develop` and `main`, checked out beside the PRD's when `beside`. */
function repository(name: string, beside = true, owner = "acme") {
  const origin = createGithubOrigin(h.sandbox, owner, name);
  const checkout = createRepository(h.sandbox, !beside ? `.seed/${name}` : owner === "acme" ? name : `${owner}-${name}`, origin.url);
  git(h.sandbox, checkout, "commit", "-q", "--allow-empty", "-m", "released"); git(h.sandbox, checkout, "push", "-q", "origin", "develop:refs/heads/main");
  git(h.sandbox, checkout, "reset", "-q", "--hard", "HEAD~"); git(h.sandbox, checkout, "push", "-q", "origin", "develop");
  if (!beside) rmSync(join(h.sandbox.root, ".seed"), { recursive: true });
  return { bare: origin.bare, checkout, git: (...args: string[]) => git(h.sandbox, checkout, ...args).trim(), onOrigin: (branch: string) => git(h.sandbox, origin.bare, "rev-parse", branch).trim() };
}
/** A run at its final review, its repositories on GitHub, the search confined to the sandbox. */
async function atFinalReview(sessions: ScenarioSession[], options: Parameters<typeof createHarness>[0] extends infer O ? Partial<O> : never, beside: () => void | Promise<void>) {
  h = await createHarness({ sourceBrief: "# Count boxes\n", folder, sessions, ...options });
  const hosted = createGithubOrigin(h.sandbox, "acme", "acme-shop");
  git(h.sandbox, h.origin, "push", "-q", "--mirror", hosted.bare);
  git(h.sandbox, h.repository, "remote", "set-url", "origin", hosted.url);
  h.env.GIT_SSH_COMMAND = h.sandbox.env.GIT_SSH_COMMAND;
  h.env.HOME = h.sandbox.root; h.env.USERPROFILE = h.sandbox.root;
  await beside();
  expect(await h.engine.start()).toMatchObject({ ok: true });
  await h.engine.settled();
  expect(h.engine.reviewStop).toBe("final");
}
async function serve() {
  server = await startLocalServer({ engine: h.engine, port: 0, folderName: folder, featureName: folder, token: h.engine.record.token });
  const origin = `http://127.0.0.1:${boundPort(server.address)}`;
  return async (path: string, body: unknown = {}) => {
    const response = await fetch(`${origin}/api/${path}`, { method: "POST", headers: { Origin: origin, "X-Kiln-Token": h.engine.record.token, "X-Kiln-Status": h.engine.controlView().token, "X-Kiln-Command-Id": randomUUID(), "Content-Type": "application/json" }, body: JSON.stringify(body) });
    return { status: response.status, body: await response.json() as Record<string, unknown> };
  };
}
const snapshot = () => { const built = buildSnapshot(h.engine); return withRunView(built, runFacts(h.engine, built, { includeTiming: false })); };
const row = (name: string) => snapshot().repositories.find(one => one.name === name)!;
const card = () => snapshot().start!;
const holds = () => card().holds.filter(hold => hold.repository !== undefined).map(hold => [hold.repository, hold.text]);
const checked = () => waitFor(() => h.engine.checkingRepositories === undefined);
const endedBy = (key = "pull_request") => snapshot().settingsRows.rows.find(one => one.key === key)!.endedBy;
const worktree = (name: string) => join(h.engine.worktreePath, "..", name);
const signals = () => { const at = mkdtempSync(join(tmpdir(), "kiln-final-build-")); onTestFinished(() => rmSync(at, { recursive: true, force: true })); return (name: string) => ({ working: join(at, `${name}-working`), go: join(at, `${name}-go`) }); };

it("says what each repository needs, takes every answer on the page, and builds from the base branches chosen, to a pull request into each", async () => {
  const landing = (name: string) => [{ write: { repository: name, path: "src/count.ts", content: "count\n" } }, { commit: "feat: count", repository: name }, { push: true, repository: name }];
  const sessions: ScenarioSession[] = [
    requirements("acme-shop, notifications, acme/loyalty-api"),
    { actions: [{ skill: "enso-method:implement-from-requirements" }, ...landing("notifications"), ...landing("loyalty-api"), { close: true }, { commit: "docs: close the phase", repository: "acme-shop" }, { push: true, repository: "acme-shop" }, { result: "Phase 1 landed." }, { exit: 0 }] },
    { actions: [{ openPullRequest: { number: 1, repository: "acme-shop" } }, { openPullRequest: { number: 2, repository: "notifications" } }, { openPullRequest: { number: 3, repository: "loyalty-api" } }, { result: "Opened three." }, { exit: 0 }] },
  ];
  let notifications!: ReturnType<typeof repository>, loyalty!: ReturnType<typeof repository>;
  await atFinalReview(sessions, { preflight: true }, () => {
    notifications = repository("notifications"); loyalty = repository("loyalty-api", false);
    // Work of the person's own, under the name the build needs.
    notifications.git("checkout", "-q", "-b", BRANCH); notifications.git("commit", "-q", "--allow-empty", "-m", "mine"); notifications.git("checkout", "-q", "develop");
    writeFileSync(h.scenarioPath, JSON.stringify({ sessions, preflightSessions: [{ actions: [{ result: "Preflight: ready\n\n1 phase. The build runs to the end without stopping." }, { exit: 0 }] }] }));
  });
  const mine = notifications.git("rev-parse", BRANCH);
  const post = await serve();
  await checked();
  // Everything needed is on the card at once, and the build is refused in the same words.
  const needed = [["notifications", `Free the branch name ${BRANCH} in notifications.`], ["loyalty-api", "Tell Kiln where acme/loyalty-api is, or clone it."]];
  expect([holds(), card().repositories]).toEqual([needed, { line: "3, and 2 need an answer", checking: false }]);
  expect(await post("build/start")).toMatchObject({ status: 409, body: { reason: needed.map(([, text]) => text).join("\n") } });
  expect([h.engine.reviewStop, h.engine.record.repositories.map(one => one.name)]).toEqual(["final", ["acme-shop"]]);

  chrome ??= await launchChrome();
  const page = await chrome.open(server!.address);
  const at = (name: string) => `[data-repository="${name}"]`;
  await page.waitFor(`document.querySelectorAll("[data-hold=repository]").length === 2`);
  expect(await page.evaluate(`document.querySelector("[data-action=start-build]").disabled`)).toBe(true);
  // Each need's link goes to its repository's own row (AC-HOLD-01).
  const inView = (name: string) => `(() => { const row = document.querySelector('${at(name)}'); const box = row?.getBoundingClientRect(); return !!box && box.height > 0 && box.top < innerHeight && box.bottom > 0; })()`;
  await page.click('[data-hold="repository"]:last-of-type [data-opens="repository"]');
  await page.waitFor(inView("loyalty-api"));
  expect(await page.evaluate(`document.querySelector("#panel-settings").hidden`)).toBe(false);
  // The person runs what each row gives in a terminal, then checks again (AC-HOLD-03, AC-TAKEN-02).
  const [shell] = terminalShells(process.env);
  for (const name of ["notifications", "loyalty-api"]) {
    const command = await page.evaluate<string>(`document.querySelector('${at(name)} [data-command]').dataset.command`);
    const ran = runInTerminal(shell!, command, h.sandbox.root, h.env);
    expect(ran.ok, `${command}\n${ran.said}`).toBe(true);
  }
  await page.click(`${at("loyalty-api")} [data-check-repositories]`);
  await page.waitFor(`!document.querySelector("[data-hold=repository]") && !document.querySelector("[data-action=start-build]").disabled`, 20_000);
  expect(notifications.git("rev-parse", `${BRANCH}-old`)).toBe(mine);
  expect([row("loyalty-api").checkoutFolder, row("loyalty-api").phases, row("notifications").phases, row("acme-shop").baseSet]).toEqual([displayPath(join(h.sandbox.root, "loyalty-api")), ["1"], ["1"], "run_start"]);

  // A base branch is chosen from what origin has, and is judged by it (AC-LIST-02, AC-LIST-03).
  expect((await post("settings", { bases: { notifications: "gone" } }))).toMatchObject({ status: 422 });
  expect((await post("settings", { bases: { elsewhere: "main" } }))).toMatchObject({ status: 422 });
  for (const fixed of [{ baseBranch: "main" }, { featureBranch: "feature/other" }, { workspaceFolder: join(h.sandbox.root, "elsewhere") }]) expect(await post("settings", fixed)).toMatchObject({ status: 409, body: { code: "setting_fixed" } });
  await page.evaluate(`(() => { const field = document.querySelector('${at("notifications")} select'); field.value = "main"; field.dispatchEvent(new Event("change", { bubbles: true })); })()`);
  await waitFor(() => h.engine.record.settings.bases.notifications === "main" && h.engine.checkingRepositories === undefined);
  await page.waitFor(`document.querySelector('[data-kept="repositories"]').innerText.includes("2 from develop, 1 from main") && !document.querySelector("[data-action=start-build]").disabled`);
  // Kept over a restart, with nothing asked again.
  expect(page.problems).toEqual([]);
  await page.close(); await server!.close(); h.reopen(); await serve(); await waitFor(() => h.engine.checkingRepositories === undefined && row("notifications").baseBranches !== undefined);
  expect([row("notifications").baseBranch, holds(), card().repositories!.line]).toEqual(["main", [], "2 from develop, 1 from main"]);

  const again = await chrome.open(server!.address);
  await again.waitFor(`document.querySelector("[data-action=start-build]") && !document.querySelector("[data-action=start-build]").disabled`, 20_000);
  await again.click("[data-action=start-build]");
  await waitFor(() => h.engine.record.completedAt !== undefined, 60_000);
  // Each branch starts from its own base as origin has it, in the run's workspace folder (AC-SETUP-01).
  expect(h.engine.record.repositories.map(one => [one.name, one.kind, one.baseBranch, one.addedInPhase])).toEqual([["acme-shop", "prd", "develop", undefined], ["notifications", "named", "main", undefined], ["loyalty-api", "named", "develop", undefined]]);
  expect(h.engine.record.repositories.slice(1).map(one => one.baseCommit)).toEqual([notifications.onOrigin("main"), loyalty.onOrigin("develop")]);
  // The preflight and the phase work in the worktrees Kiln made, each told its base; nothing is left to set up later.
  const [, preflight, phase, pull] = h.claudeCalls().map(call => call.prompt);
  expect(preflight).toContain(`- notifications: ${worktree("notifications")}, base main`);
  expect(preflight).not.toContain("not set up yet");
  expect(phase).toContain(`- \`notifications\` (\`acme/notifications\`): \`${worktree("notifications")}\`, base \`main\``);
  expect(phase).toContain(`- \`loyalty-api\` (\`acme/loyalty-api\`): \`${worktree("loyalty-api")}\`, base \`develop\``);
  expect(pull).toContain("`notifications`");
  expect(snapshot().pullRequests!.map(one => [one.repository, one.base])).toEqual([["acme-shop", "develop"], ["notifications", "main"], ["loyalty-api", "develop"]]);
  expect(again.problems).toEqual([]);
  await again.close();
}, 120_000);

it("keeps what a stopped setup made out of the feedback that follows, and finishes it at the next press", async () => {
  const mark = signals()("feedback");
  writeFileSync(mark.go, "");
  let docs!: ReturnType<typeof repository>, notifications!: ReturnType<typeof repository>, web!: ReturnType<typeof repository>;
  await atFinalReview([requirements("acme-shop, notifications", "docs", "web", undefined), feedbackSession("m-1", mark, {}), { actions: [{ result: "Held." }, { exit: 0 }] }], {}, () => { notifications = repository("notifications"); docs = repository("docs"); web = repository("web"); });
  let post = await serve();
  await checked();
  // A phase that names no repository is the PRD's repository's own (AC-LIST-01).
  expect([holds(), card().repositories!.line, row("acme-shop").phases, row("web").phases]).toEqual([[], "All 4 start from develop", ["1", "4"], ["3"]]);
  // Git makes the branch in docs, then can't write its files.
  writeFileSync(join(docs.checkout, ".git", "info", "attributes"), "* filter=full-disk\n");
  docs.git("config", "filter.full-disk.smudge", "exit 1"); docs.git("config", "filter.full-disk.required", "true");
  const stopped = await post("build/start");
  expect(stopped).toMatchObject({ status: 409, body: { reason: expect.stringMatching(/^Kiln made docs’s branch, but couldn’t make its worktree\. git said: [\s\S]+ notifications is set up\. Start the build again, and Kiln makes only what’s missing\.$/) } });
  await checked();
  expect([h.engine.reviewStop, h.engine.record.plan, card().refused, card().starting, holds()]).toEqual(["final", undefined, stopped.body.reason, undefined, []]);
  const fixed = () => snapshot().repositories.map(one => [one.name, one.baseSet, one.baseBranches !== undefined]);
  expect(fixed()).toEqual([["acme-shop", "run_start", false], ["notifications", "build_start", false], ["docs", "build_start", false], ["web", undefined, true]]);
  expect(await post("settings", { bases: { docs: "main" } })).toMatchObject({ status: 409, body: { code: "setting_fixed", reason: "docs’s base branch can’t be changed now: Set when you pressed Start the build." } });
  // Its checkout gone, it is asked for, also while the plan can't be read; put back, what was made there stands (AC-HOLD-03).
  renameSync(docs.checkout, `${docs.checkout}-away`);
  const second = join(h.engine.worktreePath, dir, "phase-1-again.md");
  for (const unreadable of [false, true]) {
    if (unreadable) writeFileSync(second, "# Phase 1: a second one\n");
    expect((await post("start/check")).status).toBe(200);
    expect([snapshot().requirements!.build!.checksFailed?.length ?? 0, holds()], String(unreadable)).toEqual([unreadable ? expect.any(Number) : 0, [["docs", expect.stringMatching(/Put its checkout there, then check again\.$/)]]]);
  }
  rmSync(second); renameSync(`${docs.checkout}-away`, docs.checkout);
  expect((await post("start/check")).status).toBe(200);
  expect([holds(), fixed()[2]]).toEqual([[], ["docs", "build_start", false]]);

  // The same, had Kiln been killed as it made docs: opened again, it settles that before it checks anything (AC-SETUP-03).
  const { record } = h.engine;
  const entry = record.repositories.find(one => one.name === "docs")!;
  entry.baseCommit = entry.createdBranch!.commit; delete entry.createdBranch; delete record.requirements!.finalBuildRefusal;
  (h.engine as unknown as { save(): void }).save();
  await server!.close(); h.reopenFromDisk(); post = await serve();
  await waitFor(() => h.engine.checkingRepositories === undefined && row("web").baseBranches !== undefined);
  expect([card().refused, holds(), fixed()[2]]).toEqual(["Kiln stopped while it was setting up the repositories. notifications is set up. Start the build again, and Kiln makes only what’s missing.", [], ["docs", "build_start", false]]);

  // Feedback runs in the PRD's worktree, told of no other repository, and pushes nothing but the PRD's (AC-SETUP-03).
  writeFileSync(join(worktree("notifications"), "notes.txt"), "the person's\n");
  expect((await post("feedback", { text: "One more change." })).status).toBe(202);
  await h.engine.settled();
  const told = h.claudeCalls().at(-1)!;
  expect([told.cwd, told.prompt.includes("notifications")]).toEqual([h.engine.worktreePath, false]);
  expect([h.engine.reviewStop, git(h.sandbox, notifications.bare, "branch", "--list", BRANCH), git(h.sandbox, docs.bare, "branch", "--list", BRANCH)]).toEqual(["final", "", ""]);
  await checked();
  expect(await post("settings", { bases: { web: "main" } })).toMatchObject({ status: 200 });
  await checked();
  rmSync(join(docs.checkout, ".git", "info", "attributes"));
  const kept = structuredClone(h.engine.record.repositories[1]!);
  expect(await post("build/start")).toMatchObject({ status: 200 });
  await h.engine.settled();
  expect(h.engine.record.requirements!.phase).toBe("closed");
  expect(await post("settings", { bases: { web: "develop" } })).toMatchObject({ status: 409, body: { code: "setting_fixed" } });
  expect(h.engine.record.repositories[1]).toEqual(kept);
  expect(h.engine.record.repositories.map(one => [one.name, one.baseBranch, git(h.sandbox, worktree(one.name), "branch", "--show-current").trim()])).toEqual([["acme-shop", "develop", BRANCH], ["notifications", "develop", BRANCH], ["docs", "develop", BRANCH], ["web", "main", BRANCH]]);
  expect(git(h.sandbox, worktree("web"), "rev-parse", "HEAD").trim()).toBe(web.onOrigin("main"));
  expect(h.claudeCalls().at(-1)!.prompt).toContain(`phase-1-part.md`);
}, 120_000);

it("follows the plan as feedback changes it, and asks for what its own build needs before it starts", async () => {
  const marks = signals(); const [first, second] = [marks("first"), marks("second")];
  let opened = 0;
  let notifications!: ReturnType<typeof repository>;
  await atFinalReview([requirements("acme-shop, notifications", "notifications"), feedbackSession("m-1", first, { 2: "acme-labs/notifications, acme/loyalty-api" }), feedbackSession("m-2", second, { 2: "notifications" })],
    { engineOptions: { openStakeholderReview: async () => { opened++; } } }, () => {
      notifications = repository("notifications");
      const labs = createRepository(h.sandbox, "labs/notifications", createGithubOrigin(h.sandbox, "acme-labs", "notifications").url);
      git(h.sandbox, labs, "push", "-q", "origin", "develop");
    });
  // An origin that answers once the test lets it.
  const gate = join(h.sandbox.root, "labs-origin-waits"), slow = join(h.sandbox.root, "slow-ssh.sh");
  writeFileSync(slow, `for last; do :; done\ncase "$last" in *acme-labs/*|*acme/notifications*) while [ -e '${gate.replaceAll("\\", "/")}' ]; do sleep 0.05; done;; esac\nexec ${h.sandbox.env.GIT_SSH_COMMAND} "$@"\n`);
  h.env.GIT_SSH_COMMAND = `sh '${slow.replaceAll("\\", "/")}'`;
  let post = await serve();
  await checked();
  // Kiln checks after a choice, and says so while Start the build waits (AC-HOLD-04).
  const targets = () => h.engine.mergeBranches().map(one => one.target!);
  const before = targets();
  writeFileSync(gate, "");
  expect(await post("settings", { bases: { notifications: "main" } })).toMatchObject({ status: 200 });
  // The merge questions name it from that moment, and a Yes to the question from before the change saves nothing (AC-MERGE-01, AC-MERGE-02).
  expect([before, targets()].map(asked => asked.map(one => one.baseBranch))).toEqual([["develop", "develop"], ["develop", "main"]]);
  const outdated = async (named: typeof before) => { expect(await post("settings", { autoMerge: true, autoMergeTargets: named })).toMatchObject({ status: 409, body: { reason: expect.stringContaining("Nothing was saved"), settingsRows: { mergeBranches: targets().map(target => ({ target })) } } }); expect(h.engine.record.settings.autoMerge).not.toBe(true); };
  await outdated(before);
  expect([card().repositories, card().holds.map(hold => hold.waiting)]).toEqual([{ line: "Checking 2 repositories…", checking: true }, [true]]);
  expect(await post("build/start")).toMatchObject({ status: 409, body: { reason: "Kiln is still checking the repositories." } });
  rmSync(gate);
  await checked();
  expect(card().repositories).toEqual({ line: "1 from develop, 1 from main", checking: false });
  // A checkout that is away for one check needs putting back, and its base branch waits for it.
  renameSync(notifications.checkout, `${notifications.checkout}-away`);
  expect((await post("start/check")).status).toBe(200);
  expect([holds().map(([name]) => name), h.engine.record.settings.bases]).toEqual([["notifications"], { notifications: "main" }]);
  renameSync(`${notifications.checkout}-away`, notifications.checkout);
  expect((await post("start/check")).status).toBe(200);
  expect([holds(), row("notifications").baseBranch]).toEqual([[], "main"]);

  const all = targets();
  expect(await post("settings", { autoMerge: true, autoMergeTargets: all, earlyMerges: true, earlyMergeTargets: all })).toMatchObject({ status: 200 });
  // While feedback is worked in, a base branch can still be chosen, from the repositories already listed, whatever the plan holds meanwhile.
  expect((await post("feedback", { text: "Cover the labs repository too.", startBuild: true })).status).toBe(202);
  await waitFor(() => existsSync(first.working));
  const half = join(h.engine.worktreePath, phaseFile(9));
  writeFileSync(half, "# Phase 9: half written\n\n**Repositories:** acme/not-yet\n");
  expect(await post("settings", { bases: { notifications: "develop" } })).toMatchObject({ status: 200, body: { ended: ["merge_automatically", "early_merges"] } });
  await checked();
  expect(h.engine.mergeBranches().map(one => one.covered)).toEqual([true, false]);
  await outdated(all);
  expect([snapshot().repositories.map(one => [one.name, one.baseBranch]), card().waits?.queued]).toEqual([[["acme-shop", "develop"], ["notifications", "develop"]], true]);
  expect(await post("settings", { bases: { notifications: "main" } })).toMatchObject({ status: 200 });
  await checked();
  expect(await post("settings", { autoMerge: true, autoMergeTargets: targets() })).toMatchObject({ status: 200 });
  rmSync(half);
  writeFileSync(gate, "");
  writeFileSync(first.go, "");
  // The build the feedback goes on to is being checked: nothing it is judged on can change under it.
  await waitFor(() => h.engine.settingUp, 30_000);
  expect(await post("settings", { bases: { notifications: "develop" } })).toMatchObject({ status: 409 });
  expect((await post("feedback", { text: "And one more." })).status).toBe(409);
  const reviews = opened;
  rmSync(gate);
  await h.engine.settled();
  // It can't start: the review opens again and says why, the repository the feedback added first (AC-PLAN-02).
  const why = "Your feedback is in, and the plan now changes loyalty-api too. Kiln needs to know where it is first.";
  expect([h.engine.reviewStop, opened - reviews, card().refused, holds()]).toEqual(["final", 1, why, [["loyalty-api", "Tell Kiln where acme/loyalty-api is, or clone it."]]]);
  expect(h.engine.record.settings.autoMerge).toBe(true);
  expect(h.engine.mergeBranches().map(one => one.covered)).toEqual([true, false, false, false]);
  // The one with the same short name takes nothing from the one whose base branch was chosen (AC-PLAN-01).
  const listed = () => snapshot().repositories.map(one => [one.label, one.baseBranch, one.phases]);
  expect(listed()).toEqual([["acme-shop", "develop", ["1"]], ["acme/notifications", "main", ["1"]], ["acme-labs/notifications", "develop", ["2"]], ["loyalty-api", "", ["2"]]]);
  await server!.close(); h.reopenFromDisk(); post = await serve();
  await waitFor(() => h.engine.checkingRepositories === undefined && holds().length === 1);
  expect([card().refused, listed()[1]]).toEqual([why, ["acme/notifications", "main", ["1"]]]);
  // Opened again on a plan that can't be read, it still lists them as they were and says what each needs, beside the plan's problem (AC-LIST-04, AC-HOLD-01).
  const broken = join(h.engine.worktreePath, dir, "phase-1-again.md");
  writeFileSync(broken, "# Phase 1: a second one\n");
  await server!.close(); h.reopenFromDisk(); post = await serve();
  await waitFor(() => h.engine.checkingRepositories === undefined && !!snapshot().requirements?.build?.checksFailed?.length);
  expect([snapshot().repositories.map(one => [one.addressPath, one.baseBranch]), holds()]).toEqual([[["acme/acme-shop", "develop"], ["acme/notifications", "main"], ["acme-labs/notifications", "develop"], ["acme/loyalty-api", ""]], [["loyalty-api", "Tell Kiln where acme/loyalty-api is, or clone it."]]]);
  rmSync(broken);
  expect((await post("start/check")).status).toBe(200);
  await checked();
  expect([card().refused, holds().length]).toEqual([why, 1]);

  // Opened again with the PRD's worktree away, nothing can be read; put back, the review comes back checked (AC-HOLD-04).
  renameSync(h.engine.worktreePath, `${h.engine.worktreePath}-away`);
  await server!.close(); h.reopenFromDisk(); post = await serve();
  await h.engine.folderGuard({ gather: true });
  await h.engine.reviewRepositories.settled();
  expect(h.engine.folderMissing).toBeDefined();
  renameSync(`${h.engine.worktreePath}-away`, h.engine.worktreePath);
  await h.engine.folderGuard();
  await checked();
  expect([h.engine.folderMissing, h.engine.reviewStop, snapshot().requirements!.build!.checksFailed ?? [], holds()]).toEqual([undefined, "final", [], [["loyalty-api", "Tell Kiln where acme/loyalty-api is, or clone it."]]]);
  expect(snapshot().repositories[1]!.baseBranches).toEqual(expect.arrayContaining(["develop", "main"]));

  // An answer is checked and remembered as before a start from finished documents, and can be changed (AC-HOLD-02).
  const outside = mkdtempSync(join(tmpdir(), "kiln-outside-")); onTestFinished(() => rmSync(outside, { recursive: true, force: true }));
  const loyalty = createGithubOrigin(h.sandbox, "acme", "loyalty-api");
  git(h.sandbox, notifications.checkout, "push", "-q", loyalty.bare, "develop");
  git(h.sandbox, outside, "clone", "-q", loyalty.url, "loyalty");
  const locate = (at: string) => post("repository-location", { repository: "acme/loyalty-api", folder: at });
  expect(await locate(notifications.checkout)).toMatchObject({ status: 422, body: { code: "folder_not_accepted" } });
  expect(row("loyalty-api").question!.fieldError).toContain("acme/notifications");
  // Git couldn't check it: nothing is remembered, and the page's next try with the same folder is a new instruction.
  const config = join(outside, "loyalty", ".git", "config"), sound = readFileSync(config, "utf8");
  writeFileSync(config, "[core\n");
  expect(await locate(join(outside, "loyalty"))).toMatchObject({ status: 503, body: { code: "check_unavailable", retryWithNewCommand: true } });
  writeFileSync(config, sound);
  expect(await locate(join(outside, "loyalty"))).toMatchObject({ status: 200 });
  await checked();
  // An answer whose folder has gone is forgotten, and the terminal says why.
  const said = () => h.events.flatMap(event => event.kind === "repository_line" ? [event.text] : []).filter(line => line.startsWith("Kiln no longer remembers acme/loyalty-api at "));
  renameSync(join(outside, "loyalty"), join(outside, "moved"));
  expect((await post("start/check")).status).toBe(200);
  expect([said(), holds().length]).toEqual([[`Kiln no longer remembers acme/loyalty-api at ${displayPath(join(outside, "loyalty"))}. That folder doesn’t exist.`], 1]);
  renameSync(join(outside, "moved"), join(outside, "loyalty"));
  expect(await locate(join(outside, "loyalty"))).toMatchObject({ status: 200 });
  await checked();
  expect([row("loyalty-api").located, holds(), card().refused, h.engine.record.requirements!.finalBuildNeeds]).toEqual(["answer", [], undefined, undefined]);
  // A folder refused while nothing was asked isn't said beside the question Change opens.
  expect(await locate(notifications.checkout)).toMatchObject({ status: 422, body: { code: "folder_not_accepted" } });
  expect((await post("repository-location/change", { repository: "acme/loyalty-api" })).status).toBe(200);
  expect(row("loyalty-api").question!.fieldError).toBeUndefined();
  expect([holds(), row("loyalty-api").question!.clone]).toEqual([[["loyalty-api", expect.stringMatching(/^(Tell Kiln where|Choose which checkout of) acme\/loyalty-api/)]], undefined]);
  // It is on this computer, so the card doesn't say Kiln can't find it (AC-CARD-01), and nothing offers a base branch until it is answered (AC-CLI-01, AC-CLI-02).
  expect(card().repositories!.line).toBe("4, and 1 needs an answer");
  const fact = (path: string) => reviewFacts(h.engine.record, dir, h.engine, h.engine.controlView())!.repositories.find(one => one.address_path === path)!;
  expect(fact("acme/loyalty-api")).toMatchObject({ base_can_change: false, base_set: null });
  expect(reviewText(reviewFacts(h.engine.record, dir, h.engine))).toMatch(/acme\/loyalty-api .*\(can’t change now\)/);
  expect(await post("settings", { bases: { "loyalty-api": "develop" } })).toMatchObject({ status: 409, body: { reason: expect.stringMatching(/^loyalty-api’s base branch can’t be changed yet\. /) } });
  // Meanwhile the merge questions still name it at its base branch (AC-MERGE-01).
  expect(targets().map(one => one.baseBranch)).toEqual(["develop", "main", "develop", "develop"]);
  expect((await post("start/check")).status).toBe(200);
  expect(holds()).toEqual([]);
  // While the plan can't be read, a checkout can still be changed and answered, beside the plan's own problem (AC-LIST-04).
  writeFileSync(broken, "# Phase 1: a second one\n");
  expect((await post("repository-location/change", { repository: "acme/loyalty-api" })).status).toBe(200);
  expect([holds().map(([name]) => name), snapshot().requirements!.build!.checksFailed!.length > 0, listed().length]).toEqual([["loyalty-api"], true, 4]);
  // While the check after the answer waits on an origin, a base branch is still taken, and the newer check reads both (AC-HOLD-02).
  writeFileSync(gate, "");
  const answering = locate(join(outside, "loyalty"));
  await waitFor(() => row("loyalty-api").located === "answer" && h.engine.checkingRepositories !== undefined);
  // Its name while another on the list is called the same.
  const { name } = snapshot().repositories[1]!;
  const choosing = post("settings", { bases: { [name]: "develop" } });
  await waitFor(() => h.engine.record.settings.bases[name] === "develop");
  // So are Change and another answer.
  const changing = post("repository-location/change", { repository: "acme/loyalty-api" });
  await waitFor(() => h.engine.reviewRepositories.changing.size > 0);
  const again = locate(join(outside, "loyalty"));
  await waitFor(() => h.engine.reviewRepositories.changing.size === 0);
  expect(existsSync(gate)).toBe(true);
  rmSync(gate);
  expect(await Promise.all([answering, choosing, changing, again])).toMatchObject([200, 200, 200, 200].map(status => ({ status })));
  await checked();
  expect([holds(), row("loyalty-api").baseBranch, row(name).baseBranch]).toEqual([[], "develop", "develop"]);
  rmSync(broken);
  expect(await post("settings", { bases: { [name]: "main" } })).toMatchObject({ status: 200 });
  await checked();
  // With no branch on its origin there is none to choose, so what's next is to check again.
  const tip = git(h.sandbox, loyalty.bare, "rev-parse", "refs/heads/develop").trim();
  git(h.sandbox, loyalty.bare, "update-ref", "-d", "refs/heads/develop");
  expect((await post("start/check")).status).toBe(200);
  expect(fact("acme/loyalty-api")).toMatchObject({ base_can_change: false, needs: [{ kind: "base", next_command: expect.stringMatching(/^kiln check-again /) }] });
  expect(await post("settings", { bases: { "loyalty-api": "main" } })).toMatchObject({ status: 503, body: { reason: expect.stringContaining("Its origin has no branches.") } });
  git(h.sandbox, loyalty.bare, "update-ref", "refs/heads/develop", tip);
  expect((await post("start/check")).status).toBe(200);
  expect([holds(), fact("acme/loyalty-api").base_can_change]).toEqual([[], true]);

  // Feedback that takes them off the plan takes them off the list, and the first keeps its base branch.
  expect((await post("feedback", { text: "Leave those two out." })).status).toBe(202);
  await waitFor(() => existsSync(second.working));
  // An answer lost meanwhile is said in the terminal too (AC-HOLD-02).
  renameSync(join(outside, "loyalty"), join(outside, "moved"));
  expect((await post("repository-location/change", { repository: "acme/loyalty-api" })).status).toBe(200);
  expect([said().length, holds().map(([name]) => name)]).toEqual([2, ["loyalty-api"]]);
  renameSync(join(outside, "moved"), join(outside, "loyalty"));
  expect(await locate(join(outside, "loyalty"))).toMatchObject({ status: 200 });
  await checked();
  // Meanwhile a checkout can still be changed, and answered again (AC-LIST-04, AC-HOLD-02).
  expect((await post("repository-location/change", { repository: "acme/loyalty-api" })).status).toBe(200);
  expect(holds().map(([name]) => name)).toEqual(["loyalty-api"]);
  expect(await locate(join(outside, "loyalty"))).toMatchObject({ status: 200 });
  await checked();
  expect([row("loyalty-api").located, holds()]).toEqual(["answer", []]);
  writeFileSync(second.go, "");
  await h.engine.settled();
  await checked();
  expect([listed(), h.engine.record.settings.bases]).toEqual([[["acme-shop", "develop", ["1"]], ["notifications", "main", ["1", "2"]]], { notifications: "main" }]);
  // Recheck the documents reads the list again too, after a change made by hand (AC-PLAN-01).
  writeFileSync(join(h.engine.worktreePath, phaseFile(2)), phaseDoc(2, "notifications, acme/loyalty-api"));
  writeFileSync(join(h.engine.worktreePath, review), "<h1>Final, by hand</h1>");
  git(h.sandbox, h.engine.worktreePath, "commit", "-qam", "docs: put the loyalty API back");
  expect(await h.engine.resume()).toMatchObject({ ok: true });
  await h.engine.settled();
  await checked();
  expect([h.engine.reviewStop, listed()]).toEqual(["final", [["acme-shop", "develop", ["1"]], ["notifications", "main", ["1", "2"]], ["loyalty-api", "develop", ["2"]]]]);
}, 120_000);

it("lists what the plan comes to name before a check has read it, through a failed check and the feedback that follows, and checks the review a set up folder brings back", async () => {
  const mark = signals()("feedback");
  await atFinalReview([requirements("acme-shop"), feedbackSession("m-1", mark, {})], {}, () => { repository("docs"); });
  const post = await serve();
  await checked();
  const names = () => snapshot().repositories.map(one => one.name);
  expect([names(), card().repositories]).toEqual([["acme-shop"], undefined]);
  // One repository came to be two, and the check that would have read them failed.
  writeFileSync(join(h.engine.worktreePath, phaseFile(1)), phaseDoc(1, "acme-shop, docs"));
  const failing = vi.spyOn(h.engine as unknown as { readReview: () => Promise<never> }, "readReview").mockRejectedValue(new Error("The disk is full."));
  await h.engine.rerunStartChecks(false);
  await h.engine.reviewRepositories.settled();
  expect([names(), card().repositories]).toEqual([["acme-shop", "docs"], { line: "2, and Kiln hasn’t checked them yet", checking: false }]);
  expect(reviewFacts(h.engine.record, dir, h.engine)!.repositories.map(one => one.needs)).toEqual([null, null]);
  failing.mockRestore();
  // Feedback before any check has read the plan as it is: what it names is read while the session works.
  expect((await post("feedback", { text: "One more change." })).status).toBe(202);
  await waitFor(() => existsSync(mark.working));
  await waitFor(() => row("docs")?.baseBranches !== undefined);
  expect([names(), card().repositories]).toEqual([["acme-shop", "docs"], { line: "Both start from develop", checking: false }]);
  // The PRD's folder goes while the session works and comes back: nothing read while it was gone is left (AC-CLI-01).
  renameSync(h.engine.worktreePath, `${h.engine.worktreePath}-away`);
  await h.engine.folderGuard({ gather: true });
  await h.engine.reviewRepositories.check("background");
  expect([h.engine.folderMissing !== undefined, holds()[0]?.[0]]).toEqual([true, "acme-shop"]);
  renameSync(`${h.engine.worktreePath}-away`, h.engine.worktreePath);
  expect(await h.engine.folderGuard({ gather: true })).toBe(true);
  await h.engine.reviewRepositories.settled();
  expect(reviewFacts(h.engine.record, dir, h.engine)!.repositories.map(one => one.needs)).toEqual([[], []]);
  writeFileSync(mark.go, "");
  await h.engine.settled();
  await checked();
  expect(h.engine.reviewStop).toBe("final");

  // The run's folder set up again from its Folder missing page brings the review back checked, with nothing left of the folder's absence (AC-HOLD-04).
  git(h.sandbox, h.engine.worktreePath, "push", "-q", "origin", "HEAD:develop");
  rmSync(h.engine.worktreePath, { recursive: true });
  await h.engine.rerunStartChecks(true);
  await h.engine.reviewRepositories.settled();
  expect(h.engine.finalStartProblems).not.toEqual([]);
  await h.engine.folderGuard({ gather: true });
  await h.engine.changeFolderPanel({ start: "branch", fields: {} });
  const panel = h.engine.folderPanel;
  if (!panel || !("previewId" in panel)) throw new Error(`No setup panel: ${JSON.stringify(panel)}`);
  expect(await h.engine.folderSetupStartCommand({ commandId: randomUUID(), factsId: h.engine.folderMissing!.factsId, previewId: panel.previewId, start: panel.selected, fields: {} })).toMatchObject({ ok: true });
  await h.engine.settled();
  await checked();
  expect([h.engine.folderMissing, h.engine.reviewStop, h.engine.finalStartProblems, names(), holds()]).toEqual([undefined, "final", [], ["acme-shop", "docs"], []]);
}, 120_000);

it("lists a repository a plan of several gains at once, with the phases as they are now, and lets the person choose and answer while a terminal's check runs (AC-LIST-01, AC-LIST-02, AC-CARD-01, AC-HOLD-02)", async () => {
  const mark = signals()("feedback");
  let gate!: string;
  await atFinalReview([requirements("acme-shop, api", "acme-shop"), feedbackSession("m-1", mark, {})], {}, () => {
    repository("api"); repository("docs"); repository("away", false);
    gate = join(h.sandbox.root, "origin-waits");
    const slow = join(h.sandbox.root, "slow-ssh.sh");
    writeFileSync(slow, `while [ -e '${gate.replaceAll("\\", "/")}' ]; do sleep 0.05; done\nexec ${h.sandbox.env.GIT_SSH_COMMAND} "$@"\n`);
    h.env.GIT_SSH_COMMAND = `sh '${slow.replaceAll("\\", "/")}'`;
  });
  const post = await serve();
  await checked();
  const listed = () => snapshot().repositories.map(one => [one.name, one.phases]);
  const facts = () => reviewFacts(h.engine.record, dir, h.engine)!.repositories.map(one => [one.label, one.phases]);
  expect(listed()).toEqual([["acme-shop", ["1", "2"]], ["api", ["1"]]]);
  // The plan gains one, and the check that would have read it fails: it is listed in its place, and not counted as read.
  writeFileSync(join(h.engine.worktreePath, phaseFile(1)), phaseDoc(1, "acme-shop, docs, api"));
  const failing = vi.spyOn(h.engine as unknown as { readReview: () => Promise<never> }, "readReview").mockRejectedValue(new Error("The disk is full."));
  expect((await post("start/check")).status).toBe(200);
  const gained = [["acme-shop", ["1", "2"]], ["docs", ["1"]], ["api", ["1"]]];
  expect([listed(), facts(), card().repositories]).toEqual([gained, gained, { line: "3, and Kiln hasn’t checked them yet", checking: false }]);
  expect(await post("settings", { bases: { docs: "main" } })).toMatchObject({ status: 503, body: { code: "check_unavailable" } });
  failing.mockRestore();
  // An edit that only moves names between phases shows without a check, and stays when feedback is sent.
  writeFileSync(join(h.engine.worktreePath, phaseFile(1)), phaseDoc(1, "acme-shop, docs, acme/away"));
  writeFileSync(join(h.engine.worktreePath, phaseFile(2)), phaseDoc(2, "api"));
  expect((await post("start/check")).status).toBe(200);
  writeFileSync(join(h.engine.worktreePath, phaseFile(2)), phaseDoc(2, "api, docs"));
  const moved = [["acme-shop", ["1"]], ["docs", ["1", "2"]], ["away", ["1"]], ["api", ["2"]]];
  expect([listed(), facts()]).toEqual([moved, moved]);

  // kiln check-again waits for its check, and holds up neither an answer nor a base branch.
  writeFileSync(gate, "");
  const id = randomUUID(), { token } = h.engine.controlView();
  expect(h.engine.commands.submit({ command_id: id, execution_id: h.engine.record.executionId!, status_token: token, action: "check-again", inputs: {} })).toMatchObject({ ok: true });
  await waitFor(() => h.engine.checkingRepositories !== undefined && !h.engine.commands.busy);
  expect(h.engine.commands.lookup(id).operation).toMatchObject({ state: "in_progress" });
  renameSync(repository("elsewhere").checkout, join(h.sandbox.root, ".clone"));
  git(h.sandbox, join(h.sandbox.root, ".clone"), "remote", "set-url", "origin", h.sandbox && git(h.sandbox, h.repository, "remote", "get-url", "origin").trim().replace("acme-shop", "away"));
  // Sent together: the base branch waits for the answer being accepted, never for its check.
  const answered = post("repository-location", { repository: "acme/away", folder: join(h.sandbox.root, ".clone") });
  expect(await post("settings", { bases: { api: "main" } })).toMatchObject({ status: 200 });
  expect([existsSync(gate), h.engine.checkingRepositories !== undefined, h.engine.record.settings.bases["api"], row("api").baseBranch]).toEqual([true, true, "main", "main"]);
  rmSync(gate);
  expect(await answered).toMatchObject({ status: 200, body: { outcome: "located" } });
  await h.engine.commands.settled(id);
  expect(h.engine.commands.lookup(id).operation).toMatchObject({ state: "completed", outcome: "completed" });
  await checked();
  expect([row("away").located, row("api").baseBranch, holds()]).toEqual(["answer", "main", []]);
  expect((await post("feedback", { text: "One more change." })).status).toBe(202);
  await waitFor(() => existsSync(mark.working));
  expect([listed(), facts()]).toEqual([moved, moved]);
  writeFileSync(mark.go, "");
  await h.engine.settled();
}, 120_000);

it.each(["a pause", "an exit"])("shows the plan as feedback left it while %s holds the run before its build (AC-PLAN-01)", async (hold) => {
  const mark = signals()("feedback");
  await atFinalReview([requirements("acme-shop, api", "acme-shop"), feedbackSession("m-1", mark, { 1: "acme-shop, docs", 2: "api, docs" }), { actions: [{ result: "Working." }, { exit: 0 }] }], {}, () => { repository("api"); repository("docs"); });
  const post = await serve();
  await checked();
  expect(await post("settings", { bases: { api: "main" } })).toMatchObject({ status: 200 });
  await checked();
  expect((await post("feedback", { text: "One more change.", startBuild: true })).status).toBe(202);
  await waitFor(() => existsSync(mark.working));
  if (hold === "a pause") await waitFor(async () => (await post("pause")).status === 200); else h.engine.holdForHomeExit();
  const listed = () => snapshot().repositories.map(one => [one.name, one.phases, one.baseBranch]);
  expect(listed()).toEqual([["acme-shop", ["1", "2"], "develop"], ["api", ["1"], "main"]]);
  writeFileSync(mark.go, "");
  await waitFor(() => h.engine.record.pause.activeSince !== undefined || h.engine.controlView().controls.length > 0 && h.engine.record.requirements!.stages.at(-1)!.task === "feedback" && !h.engine.current);
  await waitFor(() => row("docs")?.baseBranches !== undefined);
  await checked();
  const after = [["acme-shop", ["1"], "develop"], ["docs", ["1", "2"], "develop"], ["api", ["2"], "main"]];
  expect([h.engine.reviewStop, listed()]).toEqual([undefined, after]);
  // Check again reads the plan as it is now too, and a base branch can be chosen for the one it gained.
  writeFileSync(join(h.engine.worktreePath, phaseFile(2)), phaseDoc(2, "acme-shop, api, docs"));
  expect((await post("start/check")).status).toBe(200);
  expect(h.engine.record.requirements!.reviewedPhases!.map(phase => phase.repositories)).toEqual([["acme-shop", "docs"], ["acme-shop", "api", "docs"]]);
  expect(await post("settings", { bases: { docs: "main" } })).toMatchObject({ status: 200 });
  expect(row("docs").baseBranch).toBe("main");
  await checked();
}, 60_000);

it("keeps the plan feedback left in view while its review is made again, and still says which repository the feedback added (AC-PLAN-01, AC-LIST-01)", async () => {
  const at = signals(), mark = at("feedback"), again = at("review");
  // Its session leaves the review out of date, so another makes it again before the build.
  const { actions } = feedbackSession("m-1", mark, { 1: "acme-shop, acme/away", 2: "api" }) as { actions: { write?: { path: string } }[] };
  const outdated = { actions: actions.filter(one => one.write?.path !== review) } as ScenarioSession;
  await atFinalReview([requirements("acme-shop, api", "acme-shop"), outdated, feedbackSession("the review", again, {})], {}, () => { repository("api"); repository("away", false); });
  const post = await serve();
  await checked();
  expect((await post("feedback", { text: "One more change.", startBuild: true })).status).toBe(202);
  writeFileSync(mark.go, "");
  await waitFor(() => existsSync(again.working));
  await checked();
  const now = [["acme-shop", ["1"]], ["away", ["1"]], ["api", ["2"]]];
  const listed = () => snapshot().repositories.map(one => [one.name, one.phases]);
  expect([listed(), row("away").question?.kind]).toEqual([now, "where"]);
  // Check again goes by it too, whatever that session has half written.
  writeFileSync(join(h.engine.worktreePath, phaseFile(2)), phaseDoc(2, "acme/half-written"));
  expect((await post("start/check")).status).toBe(200);
  expect(listed()).toEqual(now);
  writeFileSync(join(h.engine.worktreePath, phaseFile(2)), phaseDoc(2, "api"));
  writeFileSync(again.go, "");
  await h.engine.settled();
  expect([h.engine.reviewStop, card().refused]).toEqual(["final", "Your feedback is in, and the plan now changes away too. Kiln needs to know where it is first."]);
}, 60_000);

it.each([["one repository", "acme-shop"], ["two that the feedback makes one", "acme-shop, docs"]])("asks for the refinement to be confirmed first after feedback, whatever else holds the build, in a PRD in %s (AC-CARD-02)", async (_what, before) => {
  const mark = signals()("feedback");
  await atFinalReview([requirements(before), feedbackSession("m-1", mark, { 1: "acme-shop" }, "earlier")], {}, () => { repository("docs"); });
  const post = await serve();
  await checked();
  h.engine.record.requirements!.reachedByKiln = [];
  expect((await post("feedback", { text: "One more change.", startBuild: true })).status).toBe(202);
  await waitFor(() => existsSync(mark.working));
  // A file the person leaves in the worktree once the session is done, so a start check fails too.
  const engine = h.engine as unknown as { startRequirementsBuild(confirmed: boolean, afterFeedback: boolean): Promise<unknown> };
  const start = engine.startRequirementsBuild.bind(h.engine);
  engine.startRequirementsBuild = (...asked) => { writeFileSync(join(h.engine.worktreePath, "stray.txt"), "mine"); return start(...asked); };
  writeFileSync(mark.go, "");
  await h.engine.settled();
  await checked();
  expect([h.engine.reviewStop, h.engine.finalStartProblems.length > 0, h.engine.record.requirements!.finalBuildRefusal]).toEqual(["final", true, "Confirm the documents have been through requirements refinement first."]);
}, 60_000);

it("has a session take only the branch Kiln made, as its row says, and says to switch a folder that has it open (AC-TAKEN-03)", async () => {
  const mark = signals()("feedback");
  let api!: ReturnType<typeof repository>;
  await atFinalReview([requirements("acme-shop, api"), feedbackSession("m-1", mark, {})], {}, () => { api = repository("api"); });
  const post = await serve();
  await checked();
  // A press makes api's branch and stops there.
  writeFileSync(join(api.checkout, ".git", "info", "attributes"), "* filter=full-disk\n");
  api.git("config", "filter.full-disk.smudge", "exit 1"); api.git("config", "filter.full-disk.required", "true");
  expect((await post("build/start")).status).toBe(409);
  rmSync(join(api.checkout, ".git", "info", "attributes"));
  await checked(); await waitFor(() => !h.engine.stepUnderWay);
  expect((await post("feedback", { text: "One more change." })).status).toBe(202);
  await waitFor(() => existsSync(mark.working));
  const made = api.git("rev-parse", BRANCH), path = worktree("api");
  const taken = { ok: false, status: 422, reason: `That branch already exists in api. Kiln adds a repository only where ${BRANCH} is free.` };
  const add = async () => { const answer = await h.engine.addRepository("api"); await h.engine.reviewRepositories.settled(); return [answer, row("api").needs!.map(need => need.kind)]; };
  // Kiln's own, open in the person's checkout, then in a worktree of theirs that has gone since.
  api.git("switch", "-q", BRANCH);
  expect(await add()).toEqual([{ ok: false, status: 422, reason: `${BRANCH} is checked out in ${displayPath(api.checkout)}. Switch that folder to another branch, then ask again.` }, ["other"]]);
  api.git("switch", "-q", "develop");
  const looking = join(h.sandbox.root, "looking");
  api.git("worktree", "add", "-q", looking, BRANCH); rmSync(looking, { recursive: true });
  expect(await add()).toMatchObject([{ ok: false, reason: expect.stringMatching(/^git still lists a worktree at .+looking, though that folder is gone\. Clear it with git .+ worktree prune, then ask again\.$/) }, ["other"]]);
  api.git("worktree", "prune");
  // In the folder Kiln would use, on origin, then moved on: another's by now.
  api.git("worktree", "add", "-q", path, BRANCH);
  api.git("push", "-q", "origin", BRANCH);
  expect(await add()).toEqual([taken, ["taken"]]);
  api.git("push", "-q", "origin", `:${BRANCH}`);
  git(h.sandbox, path, "commit", "-q", "--allow-empty", "-m", "someone's");
  expect(await add()).toEqual([taken, ["taken", "other"]]);
  expect(h.engine.record.repositories.find(one => one.name === "api")?.setupCompletedAt).toBeUndefined();
  // Back where Kiln made it, the session goes on from it.
  git(h.sandbox, path, "reset", "-q", "--hard", made);
  expect(await add()).toMatchObject([{ ok: true, added: true, baseBranch: "develop" }, []]);
  writeFileSync(mark.go, "");
  await h.engine.settled();
}, 60_000);

it("gives a repository a session sets up during feedback the base branch chosen for it, and shows it at once (AC-LIST-02, AC-LIST-03, AC-SETUP-01)", async () => {
  const mark = signals()("feedback");
  let api!: ReturnType<typeof repository>, notifications!: ReturnType<typeof repository>, docs!: ReturnType<typeof repository>, extra!: ReturnType<typeof repository>;
  await atFinalReview([requirements("acme-shop, api, notifications, docs"), feedbackSession("m-1", mark, {}), { actions: [{ result: "Working." }, { exit: 0 }] }], {}, () => { api = repository("api"); notifications = repository("notifications"); docs = repository("docs"); extra = repository("extra"); });
  const post = await serve();
  await checked();
  expect(await post("settings", { bases: { api: "main", notifications: "main", docs: "main" } })).toMatchObject({ status: 200 });
  await checked();
  const full = (one: typeof api) => { writeFileSync(join(one.checkout, ".git", "info", "attributes"), "* filter=full-disk\n"); one.git("config", "filter.full-disk.smudge", "exit 1"); one.git("config", "filter.full-disk.required", "true"); return () => rmSync(join(one.checkout, ".git", "info", "attributes")); };
  // A press makes api's branch and stops there.
  const space = full(api);
  expect((await post("build/start")).status).toBe(409);
  space();
  await checked(); await waitFor(() => !h.engine.stepUnderWay);
  expect((await post("feedback", { text: "One more change." })).status).toBe(202);
  await waitFor(() => existsSync(mark.working));
  const shown = (name: string) => { const { baseBranch, baseSet, baseBranches } = row(name); return [baseBranch, baseSet, baseBranches !== undefined]; };
  const head = (name: string) => git(h.sandbox, worktree(name), "rev-parse", "HEAD").trim();

  expect(await h.engine.addRepository("notifications")).toMatchObject({ ok: true });
  // Fixed at once, before the check that follows has read anything.
  expect([shown("notifications"), head("notifications")]).toEqual([["main", "session", false], notifications.onOrigin("main")]);
  // One a press had made the branch of keeps when its base branch was set.
  expect(await h.engine.addRepository("api")).toMatchObject({ ok: true });
  expect([shown("api"), head("api")]).toEqual([["main", "build_start", false], api.onOrigin("main")]);
  // One the plan doesn't name is listed too. The person chooses its base branch while the session's request is still reading origin: the choice counts.
  const repositories = h.engine.reviewRepositories as { chosenBase: (address: string) => string | undefined }, { chosenBase } = repositories;
  let asked = 0;
  repositories.chosenBase = address => address === "acme/extra" ? asked++ ? "main" : "develop" : chosenBase(address);
  expect(await h.engine.addRepository("extra")).toMatchObject({ ok: true, baseBranch: "main" });
  repositories.chosenBase = chosenBase;
  expect([shown("extra"), row("extra").phases, head("extra")]).toEqual([["main", "session", false], [], extra.onOrigin("main")]);

  // The branch chosen has gone from origin: the session is told, and nothing else is used in its place.
  const main = docs.onOrigin("main");
  git(h.sandbox, docs.bare, "update-ref", "-d", "refs/heads/main");
  expect(await h.engine.addRepository("docs")).toMatchObject({ ok: false, status: 422, reason: "docs's base branch, main, isn’t on origin. Choose another in Kiln's Settings tab, then ask again." });
  expect([row("docs").baseSet, docs.git("branch", "--list", BRANCH)]).toEqual([undefined, ""]);
  git(h.sandbox, docs.bare, "update-ref", "refs/heads/main", main);
  // One that fails after git made the branch has fixed it too.
  const room = full(docs);
  expect(await h.engine.addRepository("docs")).toMatchObject({ ok: false });
  expect([shown("docs"), docs.git("rev-parse", BRANCH)]).toEqual([["main", "session", false], main]);
  room();
  await checked();
  const after = [["acme-shop", "run_start"], ["api", "build_start"], ["notifications", "session"], ["docs", "session"], ["extra", "session"]];
  const set = () => snapshot().repositories.map(one => [one.name, one.baseSet]);
  expect([set(), holds()]).toEqual([after, []]);
  // Each addition has them read again, so none is left unread.
  await h.engine.reviewRepositories.settled();
  expect(reviewFacts(h.engine.record, dir, h.engine)!.repositories.map(one => one.needs)).toEqual([[], [], [], [], []]);
  writeFileSync(mark.go, "");
  await h.engine.settled(); await checked();
  // Start the build makes only what is missing, and changes nothing about when each was set.
  expect(await post("build/start")).toMatchObject({ status: 200 });
  expect([head("docs"), h.engine.record.repositories.map(one => [one.name, one.baseBranch, one.setupCompletedAt !== undefined])]).toEqual([main, [["acme-shop", "develop", true], ["api", "main", true], ["notifications", "main", true], ["docs", "main", true], ["extra", "main", true]]]);
  await h.engine.settled();
}, 60_000);

it("lists and reads a repository a session adds to a PRD whose plan names only its own (AC-LIST-03)", async () => {
  const mark = signals()("feedback");
  await atFinalReview([requirements("acme-shop"), feedbackSession("m-1", mark, {})], {}, () => { repository("docs"); });
  const post = await serve();
  await checked();
  expect((await post("feedback", { text: "One more change." })).status).toBe(202);
  await waitFor(() => existsSync(mark.working));
  expect(await h.engine.addRepository("docs")).toMatchObject({ ok: true });
  await h.engine.reviewRepositories.settled();
  expect(snapshot().repositories.map(one => [one.name, one.baseSet])).toEqual([["acme-shop", "run_start"], ["docs", "session"]]);
  expect(reviewFacts(h.engine.record, dir, h.engine)!.repositories.map(one => one.needs)).toEqual([[], []]);
  writeFileSync(mark.go, "");
  await h.engine.settled();
}, 60_000);

it("takes one answer for a repository both a feedback session's stop and the list ask about (AC-HOLD-02, AC-HOLD-04)", async () => {
  const mark = signals()("feedback");
  await atFinalReview([requirements("acme-shop, acme/loyalty-api"), { actions: [{ touch: mark.working }, { waitForFile: mark.go }, { result: "I need the loyalty API." }, { exit: 0 }] }], {}, () => {});
  const post = await serve();
  await checked();
  expect((await post("feedback", { text: "One more change." })).status).toBe(202);
  await waitFor(() => existsSync(mark.working));
  expect(await h.engine.addRepository("acme/loyalty-api")).toMatchObject({ ok: false });
  writeFileSync(mark.go, "");
  await h.engine.settled();
  const asked = () => snapshot().needsYou?.locate?.map(one => one.repository) ?? [];
  await waitFor(() => asked().length > 0);
  expect([asked(), holds().map(([name]) => name)]).toEqual([["acme/loyalty-api"], ["loyalty-api"]]);
  const { checkout } = repository("loyalty-api");
  renameSync(checkout, join(h.sandbox.root, ".kept"));
  expect(await post("repository-location", { repository: "acme/loyalty-api", folder: join(h.sandbox.root, ".kept") })).toMatchObject({ status: 200 });
  await waitFor(() => row("loyalty-api").baseBranches !== undefined);
  await checked();
  expect([asked(), holds(), row("loyalty-api").located]).toEqual([[], [], "answer"]);
}, 60_000);

it("names each repository at the base branch chosen while feedback sends the work back to an earlier stage and the review is made again (AC-MERGE-01)", async () => {
  const marks = signals(); const [stage, making] = [marks("stage"), marks("making")];
  await atFinalReview([requirements("acme-shop, notifications, globex/notifications, globex-returns"),
    { actions: [{ write: { path: `${dir}/${folder}-prd.md`, content: `${PRD}\nNeeds another look.\n` } }, { commit: "m-1" }, goesOn("phase-split", ["prd_refined", "design_ready"], ["m-1"]), { exit: 0 }] },
    { actions: [{ touch: stage.working }, { waitForFile: stage.go }, goesOn("stakeholder-review-package", ["prd_refined", "design_ready", "requirements_finished"]), { exit: 0 }] },
    { actions: [{ touch: making.working }, { waitForFile: making.go }, { exit: 0 }] },
  ], {}, () => { repository("notifications"); repository("notifications", true, "globex"); repository("returns", true, "globex"); });
  let post = await serve();
  await checked();
  const early = h.engine.mergeBranches().map(one => one.target!).filter(one => one.repository.endsWith("acme/notifications"));
  expect(await post("settings", { autoMerge: true, autoMergeTargets: h.engine.mergeBranches().map(one => one.target!), earlyMerges: true, earlyMergeTargets: early })).toMatchObject({ status: 200 });
  const { name } = h.engine.buildRepositories.find(one => one.addressPath === "acme/notifications")!;
  expect(await post("settings", { bases: { [name]: "main" } })).toMatchObject({ status: 200, body: { ended: ["merge_automatically", "early_merges"] } });
  await checked();
  const asked = h.engine.mergeBranches().map(one => one.target!);
  expect(asked.map(one => one.baseBranch)).toEqual(["develop", "main", "develop", "develop"]);
  // Two are called the same, so each is named with its owner, wherever the work is and with one of their folders gone; the last has its folder's name (AC-MERGE-01).
  const labels = () => h.engine.mergeBranches().map(one => one.label).sort();
  const targets = () => h.engine.mergeBranches().map(one => one.target!).sort((a, b) => a.repository < b.repository ? -1 : 1);
  const named = ["acme-shop", "acme/notifications", "globex/notifications", "globex-returns"].sort();
  expect(labels()).toEqual(named);
  // Its folder moved away, the question still names the branch saved for it, which a Yes covers once it is back.
  const checkouts = ["notifications", "globex-returns"].map(one => join(h.sandbox.root, one));
  for (const checkout of checkouts) renameSync(checkout, `${checkout}-away`);
  await h.engine.rerunStartChecks(true);
  expect([row("notifications").addressPath, targets(), labels()]).toEqual([undefined, asked, named]);
  await server!.close(); h.reopenFromDisk(); post = await serve();
  await checked();
  expect([row("notifications").addressPath, targets(), labels()]).toEqual([undefined, asked, named]);
  expect((await post("feedback", { text: "Cut the plan again." })).status).toBe(202);
  for (const { working, go } of [stage, making]) {
    await waitFor(() => existsSync(working), 30_000);
    await waitFor(() => h.engine.atReview() === undefined);
    // Neither the plan being read again nor the folder still being away changes anything about them, so the question never leaves one out.
    expect(targets()).toEqual(asked);
    expect(labels()).toEqual(named);
    // The line that says what ended a permission still names whose base branch it was, with one repository listed (AC-MERGE-02, AC-MERGE-03).
    expect([snapshot().repositories.length, endedBy(), endedBy("early_merges")]).toEqual([1, { label: "acme/notifications", branch: "main" }, { label: "acme/notifications", branch: "main" }]);
    if (go === stage.go) {
      // Its base branch gone from origin, a session is told what can be done now: no base branch can be chosen before the final review.
      const bare = join(h.sandbox.root, "github", "globex", "notifications.git"), tip = git(h.sandbox, bare, "rev-parse", "develop").trim();
      git(h.sandbox, bare, "update-ref", "-d", "refs/heads/develop");
      expect(await h.engine.addRepository("globex/notifications")).toMatchObject({ ok: false, status: 422, reason: expect.stringMatching(/base branch, develop, isn’t on origin\. Put it back there, or choose another at the final review, then ask again\.$/) });
      git(h.sandbox, bare, "update-ref", "refs/heads/develop", tip);
    }
    writeFileSync(go, "");
  }
  for (const checkout of checkouts) renameSync(`${checkout}-away`, checkout);
  // Opened again while no finished plan stands, Kiln still names them all, so a Yes that names one of them turns nothing on.
  await h.engine.settled();
  const { standing } = h.engine.record.requirements!;
  if (standing && "milestones" in standing) standing.milestones = standing.milestones.filter(one => one.name !== "requirements_finished");
  (h.engine as unknown as { save(): void }).save();
  await server!.close(); h.reopenFromDisk(); post = await serve();
  expect([h.engine.plannedPhases, targets()]).toEqual([undefined, asked]);
  expect(await post("settings", { autoMerge: true, autoMergeTargets: asked.slice(0, 1) })).toMatchObject({ status: 409 });
  expect(await post("settings", { autoMerge: true, autoMergeTargets: asked })).toMatchObject({ status: 200 });
}, 120_000);

it("on an existing branch, never calls its name taken elsewhere, and takes a base branch chosen just after Kiln is opened again during feedback", async () => {
  const mark = signals()("feedback");
  let notifications!: ReturnType<typeof repository>;
  await atFinalReview([requirements("acme-shop, notifications"), feedbackSession("m-1", mark, {})], { engineOptions: { stopWaitMs: 200 } }, async () => {
    notifications = repository("notifications");
    // The run works on a branch both repositories have already.
    for (const run of [notifications.git, (...args: string[]) => git(h.sandbox, h.repository, ...args)]) { run("branch", BRANCH, "develop"); run("push", "-q", "origin", BRANCH); }
    expect(await h.engine.changeStart({ from: "existing", bringUpToDate: false })).toMatchObject({ ok: true });
    expect(await h.engine.changeSettings({ featureBranch: BRANCH })).toMatchObject({ ok: true });
  });
  let post = await serve();
  await checked();
  expect([holds(), card().repositories]).toEqual([[], { line: "Both merge into develop", checking: false }]);
  expect((await post("feedback", { text: "One more change." })).status).toBe(202);
  await waitFor(() => existsSync(mark.working));
  const open = async () => { await server!.close(); await h.engine.stop("sigint"); h.reopenFromDisk(); post = await serve(); };
  await open();
  expect(await post("settings", { bases: { notifications: "main" } })).toMatchObject({ status: 200 });
  expect(h.engine.record.settings.bases).toEqual({ notifications: "main" });
  // A branch that shares nothing with its base is settled by choosing another, also while feedback is worked in (AC-CLI-01).
  await checked();
  const shared = notifications.git("rev-parse", BRANCH);
  const alone = (at: string) => { notifications.git("update-ref", `refs/heads/${BRANCH}`, at); notifications.git("push", "-qf", "origin", BRANCH); };
  alone(notifications.git("commit-tree", `${shared}^{tree}`, "-m", "alone"));
  await h.engine.reviewRepositories.check("background");
  const settles = ["kiln", "settings", dir, "--repository", "acme/notifications", "--base-branch", "<branch>"];
  expect(reviewFacts(h.engine.record, dir, h.engine, h.engine.controlView())!.repositories[1]!.needs).toMatchObject([{ kind: "other", text: expect.stringContaining("shares no history with main"), next_argv: expect.arrayContaining(settles) }]);
  alone(shared);
  renameSync(notifications.bare, `${notifications.bare}-away`);
  await open();
  // Kiln reads the repositories though no page connects, so the terminal's status says what each needs. While feedback is worked in no command settles that, even where check-again would read its session's stop again (AC-CLI-01).
  await waitFor(() => h.engine.reviewRepositories.finished);
  const control = h.engine.controlView();
  const offered = { ...control, controls: control.controls.map(one => one.name === "check-again" ? { ...one, available: true } : one) };
  const facts = reviewFacts(h.engine.record, dir, h.engine, offered)!;
  expect(facts).toMatchObject({ line: "2, and 1 needs an answer", repositories: [{ needs: [] }, { needs: [{ kind: "origin", next_argv: null, next_command: null }] }] });
  expect(reviewText(facts)).toContain("Couldn’t reach origin: ");
  expect(await post("settings", { bases: { notifications: "develop" } })).toMatchObject({ status: 503, body: { reason: expect.stringMatching(/^notifications’s base branch can’t be changed yet\. Couldn’t reach origin: /) } });
  expect(h.engine.record.settings.bases).toEqual({ notifications: "main" });
  writeFileSync(mark.go, "");
}, 120_000);

it("keeps the list and its phases while feedback is worked in, though Kiln was opened again before its first check and the plan is half written, and says what its build waits for", async () => {
  const marks = signals(); const [mark, more] = [marks("feedback"), marks("more")];
  const first = requirements("acme-shop, notifications, missing");
  (first as { actions: unknown[] }).actions.unshift(
    { write: { path: `${dir}/phase-2-part.md`, content: `# Phase 2: Part 2 — split into 2a\n\n**Repositories:** notifications\n\n## Split into\n\n| Phase | Document | Covers |\n|---|---|---|\n| [2a](phase-2a-part.md) | Part 2a | AC-RET-01 |\n\n## Phase dependencies\n1\n` } },
    { write: { path: `${dir}/phase-2a-part.md`, content: phaseDoc(2).replace("Phase 2: Part 2", "Phase 2a: Part 2a") } });
  let notifications!: ReturnType<typeof repository>;
  await atFinalReview([first, feedbackSession("m-1", mark, { 1: "acme-shop, notifications, missing" }, "earlier"), feedbackSession("m-2", more, {})], { engineOptions: { stopWaitMs: 200 } }, () => { notifications = repository("notifications"); });
  await serve();
  await checked();
  // A split phase that names a repository itself is one of its phases (AC-LIST-01, AC-CLI-01).
  const listed = [["acme-shop", ["1", "2a"]], ["notifications", ["1", "2"]], ["missing", ["1"]]];
  const shown = () => snapshot().repositories.map(one => [one.label, one.phases]);
  const facts = () => reviewFacts(h.engine.record, dir)!.repositories.map(one => [one.label, one.phases]);
  expect([shown(), facts()]).toEqual([listed, listed]);

  // Opened again as it was before any check had been saved, with one that can't finish.
  const gate = join(h.sandbox.root, "origin-waits"), slow = join(h.sandbox.root, "slow-ssh.sh");
  writeFileSync(slow, `while [ -e '${gate.replaceAll("\\", "/")}' ]; do sleep 0.05; done\nexec ${h.sandbox.env.GIT_SSH_COMMAND} "$@"\n`);
  const { requirements: state } = h.engine.record;
  delete state!.repositories; delete state!.reviewedPhases;
  // The refinement was the person's own, and nobody has confirmed it.
  state!.reachedByKiln = [];
  (h.engine as unknown as { save(): void }).save();
  // A first check that fails has read nothing, so the list stays as the plan names it.
  h.reopenFromDisk();
  const failing = vi.spyOn(h.engine as unknown as { readReview: () => Promise<never> }, "readReview").mockRejectedValue(new Error("The disk is full."));
  await h.engine.rerunStartChecks(false);
  await h.engine.reviewRepositories.settled();
  expect([failing.mock.calls.length > 0, h.engine.checkingRepositories, shown()]).toEqual([true, undefined, listed]);
  // Nothing was read, so nothing says where they start from, and nothing says a check runs (AC-CARD-01).
  expect(card().repositories).toEqual({ line: "3, and Kiln hasn’t checked them yet", checking: false });
  expect(reviewFacts(h.engine.record, dir, h.engine)).toMatchObject({ checking: false, line: "3, and Kiln hasn’t checked them yet", repositories: [{ needs: null }, { needs: null }, { needs: null }] });
  h.env.GIT_SSH_COMMAND = `sh '${slow.replaceAll("\\", "/")}'`; writeFileSync(gate, "");
  await server!.close(); h.reopenFromDisk(); let post = await serve();
  expect([shown(), h.engine.record.requirements!.repositories]).toEqual([listed, undefined]);
  expect((await post("feedback", { text: "One more change.", startBuild: true })).status).toBe(202);
  await waitFor(() => existsSync(mark.working), 30_000);
  writeFileSync(join(h.engine.worktreePath, phaseFile(1)), phaseDoc(1, "acme-shop"));
  expect([shown(), facts()]).toEqual([listed, listed]);

  // The feedback goes on to the build, which nobody confirmed: what the repository needs is still said as feedback's build says it (AC-PLAN-02).
  rmSync(gate);
  // The check that was running when the feedback was sent takes nothing from the plan as the session has left it (AC-LIST-01).
  await h.engine.reviewRepositories.settled();
  expect([shown(), facts()]).toEqual([listed, listed]);
  writeFileSync(mark.go, "");
  await h.engine.settled();
  expect(h.engine.needsRefinementConfirmation).toBe(true);
  expect([h.engine.reviewStop, card().refused, holds().map(([name]) => name)]).toEqual(["final", "Your feedback is in. Kiln needs missing’s problem fixed first.", ["missing"]]);
  expect(notifications.git("branch", "--list", BRANCH)).toBe("");

  // One the last feedback added is kept, though Kiln was opened again before a check had read the plan that names it.
  const { requirements: older } = h.engine.record;
  older!.reviewedPhases = older!.reviewedPhases!.map(phase => ({ ...phase, repositories: phase.repositories.filter(name => name !== "missing") }));
  (h.engine as unknown as { save(): void }).save();
  writeFileSync(gate, "");
  await server!.close(); h.reopenFromDisk(); post = await serve();

  // Kiln stopped in the middle of more feedback, and opened again: a check reads the names the review had, not the plan as it was left.
  expect((await post("feedback", { text: "And another." })).status).toBe(202);
  await waitFor(() => existsSync(more.working), 30_000);
  writeFileSync(join(h.engine.worktreePath, phaseFile(1)), phaseDoc(1, "acme-shop"));
  await server!.close(); await h.engine.stop("sigint"); h.reopenFromDisk(); post = await serve();
  expect([shown(), facts()]).toEqual([listed, listed]);
  rmSync(gate);
  expect((await post("start/check")).status).toBe(200);
  await checked();
  expect([shown(), facts(), row("missing").needs!.map(need => need.kind)]).toEqual([listed, listed, ["other"]]);
}, 120_000);

it("adopts dirty worktrees, starts absent and remote branches and pauses on a change even through a background check", async () => {
  let local!: ReturnType<typeof repository>, outside!: string;
  await atFinalReview([requirements("acme-shop, local, remote, dirty, fresh"), { actions: [{ result: "Working." }, { exit: 0 }] }], {}, async () => {
    git(h.sandbox, h.repository, "branch", BRANCH, "develop");
    local = repository("local");
    local.git("branch", BRANCH);
    repository("remote").git("push", "-q", "origin", `develop:refs/heads/${BRANCH}`);
    const dirty = repository("dirty");
    outside = join(h.sandbox.root, "my-work");
    dirty.git("worktree", "add", "-q", "-b", BRANCH, outside);
    writeFileSync(join(outside, "mine"), "unfinished");
    repository("fresh");
    expect(await h.engine.changeStart({ from: "existing", bringUpToDate: true })).toMatchObject({ ok: true });
    expect(await h.engine.changeSettings({ featureBranch: BRANCH })).toMatchObject({ ok: true });
  });
  const post = await serve();
  await checked();
  expect(await post("settings", { bases: { remote: "main", fresh: "main" } })).toMatchObject({ status: 200 });
  await checked();
  expect(holds()).toEqual([]);
  expect(snapshot().requirements!.start).toMatchObject({ catchUp: { repositories: [{ name: "remote" }] }, bringUpToDate: true });
  const token = h.engine.controlView().token;
  chrome ??= await launchChrome();
  const settings = await chrome.open(server!.address);
  await settings.waitFor(`document.querySelector("#tab-settings")`);
  await settings.click("#tab-settings");
  const tick = "[data-setting=branch] .offer input";
  await settings.waitFor(`document.querySelector("${tick}")?.checked`);
  const words = await settings.evaluate<string>("document.querySelector('[data-setting=branch]').innerText");
  expect(words).toContain(`${displayPath(outside)} with 1 uncommitted file`);
  expect(words).toContain("The branch isn’t here yet.");
  expect(words).toContain("In remote, the branch is 1 commit behind main.");
  await settings.click(tick);
  await waitFor(() => h.engine.record.start?.bringUpToDate === false);
  await settings.close();
  expect(h.engine.controlView().token).not.toBe(token);
  local.git("branch", "-f", BRANCH, "origin/main");
  await h.engine.rerunStartChecks(false);
  await h.engine.reviewRepositories.settled();
  expect(await post("build/start")).toMatchObject({ status: 409, body: { code: "start_changed" } });
  expect(h.engine.record.repositories).toHaveLength(1);
  await h.engine.rerunStartChecks(false);
  await h.engine.reviewRepositories.settled();
  expect(card().paused?.detail).toContain("local");
  chrome ??= await launchChrome();
  const page = await chrome.open(server!.address);
  await page.waitFor(`document.querySelector("[data-paused]")`);
  await page.click("#tab-settings");
  await page.waitFor(`document.querySelector("[data-setting=branch] .changed")`);
  expect(await page.evaluate("document.querySelector('[data-setting=branch] .changed').textContent")).toBe(BRANCH);
  expect(await page.evaluate(`document.querySelector("${tick}").checked`)).toBe(false);
  await page.click(tick);
  await waitFor(() => h.engine.record.start?.bringUpToDate === true);
  await page.close();
  expect(await post("build/start")).toMatchObject({ status: 200 });
  const head = (name: string) => git(h.sandbox, worktree(name), "rev-parse", "HEAD").trim();
  expect(head("local")).toBe(local.onOrigin("main"));
  expect(head("remote")).toBe(git(h.sandbox, worktree("remote"), "rev-parse", "origin/main").trim());
  expect(h.engine.record.branchCatchUps).toMatchObject([{ repository: "remote", commits: 1 }]);
  expect(head("fresh")).toBe(git(h.sandbox, worktree("fresh"), "rev-parse", "origin/main").trim());
  expect(h.engine.record.repositories.find(one => one.name === "dirty")).toMatchObject({ adoptedWorktree: true, worktreePath: outside });
  expect(git(h.sandbox, outside, "status", "--porcelain")).toContain("?? mine");
  await h.engine.settled();
  expect(h.claudeCalls().at(-1)!.prompt).toContain(`This build uses a worktree that already existed, and ${displayPath(outside)} has 1 uncommitted file`);
}, 120_000);

it("on an existing branch, finishes a setup Kiln was killed in or git stopped, with what it had made kept, pushed and told", async () => {
  const mark = signals()("feedback"); writeFileSync(mark.go, "");
  let moved!: ReturnType<typeof repository>, fetched!: ReturnType<typeof repository>;
  await atFinalReview([requirements("acme-shop, moved, fetched, acme/fresh"), feedbackSession("m-1", mark, {}), { actions: [{ result: "Working." }, { exit: 0 }] }], {}, async () => {
    git(h.sandbox, h.repository, "branch", BRANCH, "develop");
    // Only its checkout has the branch, one commit behind main; only origin has the next one's; the last has none, and an earlier PRD's record still names one there.
    moved = repository("moved"); moved.git("branch", BRANCH);
    fetched = repository("fetched"); fetched.git("push", "-q", "origin", `develop:refs/heads/${BRANCH}`);
    repository("fresh", false);
    expect(await h.engine.changeStart({ from: "existing", bringUpToDate: true })).toMatchObject({ ok: true });
    expect(await h.engine.changeSettings({ featureBranch: BRANCH })).toMatchObject({ ok: true });
  });
  const outside = mkdtempSync(join(tmpdir(), "kiln-outside-")); onTestFinished(() => rmSync(outside, { recursive: true, force: true }));
  const checkout = join(outside, "fresh");
  git(h.sandbox, outside, "clone", "-q", git(h.sandbox, h.repository, "remote", "get-url", "origin").trim().replace("acme-shop", "fresh"), checkout);
  const inFresh = (...args: string[]) => git(h.sandbox, checkout, ...args).trim();
  const earlier = join(h.stateDirectory, "..", "gift-cards");
  mkdirSync(earlier, { recursive: true });
  writeFileSync(join(earlier, "prd.json"), JSON.stringify({ startedAt: "2026-11-01T09:00:00.000Z", featureName: "Gift cards", settings: { featureBranch: BRANCH }, repositories: [{ name: "fresh", mainCheckoutPath: checkout }] }));
  let post = await serve();
  await checked();
  expect(await post("repository-location", { repository: "acme/fresh", folder: checkout })).toMatchObject({ status: 200 });
  await checked();
  expect(await post("settings", { bases: { moved: "main", fetched: "main" } })).toMatchObject({ status: 200 });
  await checked();
  expect([holds(), row("fresh").located, h.engine.record.repositories.length]).toEqual([[], "answer", 1]);
  const entry = (name: string) => h.engine.record.repositories.find(one => one.name === name);
  /** The check after a press that stopped has ended, and so has the run's own step after it: the next press is taken. */
  const ready = async () => { await checked(); await waitFor(() => !h.engine.stepUnderWay); };
  /** Presses Start the build and kills Kiln as it saves what `reached` first finds in the record; Kiln then opens again from what it had saved. */
  const killedOnce = async (reached: () => boolean) => {
    const engine = h.engine as unknown as { save: () => void };
    const save = engine.save;
    engine.save = function (this: typeof engine) { if (reached()) throw new Error("Killed."); save.call(this); };
    await post("build/start").catch(() => undefined);
    await server!.close(); h.reopenFromDisk(); post = await serve();
    await waitFor(() => h.engine.reviewRepositories.finished);
    await ready();
    expect([h.engine.reviewStop, card().refused]).toEqual(["final", expect.stringMatching(/^Kiln stopped while it was setting up the repositories\./)]);
  };

  // Killed once git had moved the branch forward, before the record said so: that is recorded, and is still to be pushed (AC-SETUP-03, AC-SETUP-04).
  const from = moved.git("rev-parse", BRANCH), to = moved.onOrigin("main");
  await killedOnce(() => !!h.engine.record.branchCatchUps?.length);
  expect(moved.git("rev-parse", BRANCH)).toBe(to);
  expect(h.engine.record.branchCatchUps).toMatchObject([{ repository: "moved", from, to, commits: 1 }]);
  expect([row("moved").worktreePath, entry("moved")]).toEqual([displayPath(worktree("moved")), undefined]);
  // Feedback's session works in the PRD's repository alone, so that branch is left for the build's to be told of (AC-SETUP-04).
  expect((await post("feedback", { text: "One more change." })).status).toBe(202);
  await h.engine.settled(); await ready();
  expect([h.engine.reviewStop, h.claudeCalls().at(-1)!.prompt.includes("up to date with its base")]).toEqual(["final", false]);

  // Killed once it had made the local branch from origin's: the branch follows origin's, and the repository's base branch is fixed (AC-LIST-02).
  await killedOnce(() => entry("fetched")?.createdBranch !== undefined);
  expect([entry("moved")!.setupCompletedAt !== undefined, moved.onOrigin(BRANCH)]).toEqual([true, to]);
  const fetchedFrom = fetched.onOrigin(BRANCH);
  expect(entry("fetched")!.createdBranch).toMatchObject({ name: BRANCH, commit: fetchedFrom, baseBranch: "main" });
  expect(fetched.git("rev-parse", "--abbrev-ref", `${BRANCH}@{upstream}`)).toBe(`origin/${BRANCH}`);
  expect([row("fetched").baseSet, row("fetched").baseBranch, holds()]).toEqual(["build_start", "main", []]);
  expect(await post("settings", { bases: { fetched: "develop" } })).toMatchObject({ status: 409, body: { code: "setting_fixed" } });

  // Stopped by git once it had cut the branch where there was none: it is Kiln's, whatever an earlier PRD was called, and its checkout can't be changed (AC-LIST-04).
  mkdirSync(join(checkout, ".git", "info"), { recursive: true });
  const full = join(checkout, ".git", "info", "attributes");
  writeFileSync(full, "* filter=full-disk\n"); inFresh("config", "filter.full-disk.smudge", "exit 1"); inFresh("config", "filter.full-disk.required", "true");
  // Its base branch is fixed at once, before the check that follows has read anything (AC-LIST-02).
  const repositories = h.engine.reviewRepositories, ask = repositories.check.bind(repositories);
  let closed: unknown;
  repositories.check = kind => { if (kind === "waited") closed ??= repositories.choiceProblem("fresh", "main"); return ask(kind); };
  expect(await post("build/start")).toMatchObject({ status: 409, body: { reason: expect.stringMatching(/^Kiln made fresh’s branch, but couldn’t make its worktree\. git said: /) } });
  expect(closed).toEqual({ kind: "fixed", set: "build_start" });
  rmSync(full);
  await ready();
  expect([entry("fetched")!.setupCompletedAt !== undefined, fetched.git("rev-parse", BRANCH), fetched.onOrigin(BRANCH)]).toEqual([true, fetched.onOrigin("main"), fetched.onOrigin("main")]);
  const cut = inFresh("rev-parse", BRANCH);
  expect([row("fresh").baseSet, row("fresh").located, row("fresh").needs, snapshot().requirements!.start!.repositories.map(one => one.name)]).toEqual(["build_start", undefined, [], []]);
  expect(await post("repository-location/change", { repository: "acme/fresh" })).toMatchObject({ status: 409 });
  inFresh("commit", "-q", "--allow-empty", "-m", "later"); inFresh("push", "-q", "origin", "develop");

  // Someone's commit on the branch Kiln cut holds a press until it has been seen (AC-SETUP-04).
  rmSync(earlier, { recursive: true });
  const branch = `refs/heads/${BRANCH}`;
  inFresh("update-ref", branch, inFresh("commit-tree", `${cut}^{tree}`, "-p", cut, "-m", "someone's"));
  expect(await post("build/start")).toMatchObject({ status: 409, body: { code: "start_changed" } });
  expect(card().paused?.detail).toContain("fresh");
  inFresh("update-ref", branch, cut);
  await ready();
  expect((await post("start/check")).status).toBe(200);
  await ready();

  // The next press makes only what is missing, and the build's first session is told of both branches Kiln moved.
  expect(await post("build/start")).toMatchObject({ status: 200 });
  expect(git(h.sandbox, worktree("fresh"), "rev-parse", "HEAD").trim()).toBe(cut);
  await h.engine.settled();
  const prompt = h.claudeCalls().at(-1)!.prompt;
  for (const [name, was] of [["moved", from], ["fetched", fetchedFrom]] as const) expect(prompt).toContain(`Kiln brought ${BRANCH} in ${name} up to date with its base before this session, moving it from ${was.slice(0, 7)}`);
}, 120_000);

it.each(["new", "existing"] as const)("keeps the Branch row's own actions usable once every base branch is fixed (%s branch)", async (from) => {
  let docs!: ReturnType<typeof repository>;
  await atFinalReview([requirements("acme-shop, acme/docs"), { actions: [{ result: "Working." }, { exit: 0 }] }], {}, async () => {
    docs = repository("docs");
    if (from === "new") return;
    git(h.sandbox, h.repository, "branch", BRANCH, "develop");
    docs.git("push", "-q", "origin", `develop:refs/heads/${BRANCH}`);
    expect(await h.engine.changeStart({ from, bringUpToDate: true })).toMatchObject({ ok: true });
    expect(await h.engine.changeSettings({ featureBranch: BRANCH })).toMatchObject({ ok: true });
  });
  const post = await serve();
  await checked();
  expect(await post("settings", { bases: { docs: "main" } })).toMatchObject({ status: 200 });
  await checked();
  // Git makes the branch in docs, then can't write its files.
  writeFileSync(join(docs.checkout, ".git", "info", "attributes"), "* filter=full-disk\n");
  docs.git("config", "filter.full-disk.smudge", "exit 1"); docs.git("config", "filter.full-disk.required", "true");
  expect((await post("build/start")).status).toBe(409);
  rmSync(join(docs.checkout, ".git", "info", "attributes"));
  await checked(); await waitFor(() => !h.engine.stepUnderWay);
  const branchRow = () => snapshot().settingsRows.rows.find(one => one.key === "branch");
  expect(snapshot().repositories.map(one => one.baseSet)).toEqual(["run_start", "build_start"]);
  if (from === "new") {
    expect([holds(), branchRow()]).toMatchObject([[], { canChange: false }]);
    // Someone pushes the name: its row gives the rename, with Check again beside it (AC-TAKEN-02).
    docs.git("push", "-q", "origin", BRANCH);
    expect((await post("start/check")).status).toBe(200);
    expect([holds(), branchRow()]).toMatchObject([[["docs", `Free the branch name ${BRANCH} in docs.`]], { canChange: true }]);
    docs.git("push", "-q", "origin", `:${BRANCH}`);
    expect((await post("start/check")).status).toBe(200);
    expect(holds()).toEqual([]);
  } else {
    // The offer to bring the branch up to date can still be seen and unticked, and the next press does as it says (AC-SETUP-04).
    expect([snapshot().requirements!.start, branchRow()]).toMatchObject([{ bringUpToDate: true, catchUp: { repositories: [{ name: "docs" }] } }, { canChange: true }]);
    expect(await post("settings", { start: { from, bringUpToDate: false } })).toMatchObject({ status: 200 });
    await checked();
  }
  // Its checkout is moved where Kiln doesn't look: the question can be answered, and the base branch stays what it was fixed at (AC-HOLD-01 to 03, AC-LIST-03).
  const kept = join(h.sandbox.root, ".kept");
  renameSync(docs.checkout, kept);
  expect((await post("start/check")).status).toBe(200);
  expect([holds(), row("docs"), branchRow()]).toMatchObject([[["docs", "Tell Kiln where acme/docs is, or clone it."]], { question: { kind: "where" }, baseBranch: "main", baseSet: "build_start" }, { canChange: true }]);
  expect(await post("repository-location", { repository: "acme/docs", folder: kept })).toMatchObject({ status: 200 });
  expect([holds(), row("docs").baseSet, row("docs").question]).toEqual([[], "build_start", undefined]);
  // The check that finds Kiln's branch gone from it opens the base branch, and with it the checkout the person pointed to (AC-LIST-04).
  git(h.sandbox, kept, "branch", "-D", BRANCH);
  expect((await post("start/check")).status).toBe(200);
  expect(row("docs")).toMatchObject({ located: "answer", baseBranch: "main", fixed: false });
  expect(row("docs").baseSet).toBeUndefined();
  expect(await post("build/start")).toMatchObject({ status: 200 });
  expect(git(h.sandbox, worktree("docs"), "rev-parse", "HEAD").trim()).toBe(docs.onOrigin(from === "new" ? "main" : "develop"));
  await h.engine.settled();
}, 60_000);

it("gives a way on that works when the run's own worktree is where the others would go (AC-HOLD-01)", async () => {
  await atFinalReview([requirements("acme-shop, docs"), { actions: [{ result: "Working." }, { exit: 0 }] }], {}, async () => {
    repository("docs");
    expect(await h.engine.changeSettings({ worktreePath: join(h.sandbox.root, ".worktrees", folder) })).toMatchObject({ ok: true });
  });
  await serve(); await checked();
  const [[name, said]] = holds() as [[string, string]];
  const [, command] = /^docs: .+ is inside a worktree this run already works in\. Press Reset Kiln for this PRD, .+ Then remove that worktree with (git .+), and start again on /.exec(said)!;
  expect(name).toBe("docs");
  // What a reset leaves (src/kiln-run-reset.integration.test.ts proves the press itself).
  await server!.close(); await h.engine.stop("sigterm");
  writePrdRecord(h.stateDirectory, freshResetRecord(h.engine.record, randomUUID()));
  discardResetState(h.stateDirectory);
  expect(runInTerminal(terminalShells(process.env)[0]!, command!, h.sandbox.root, h.env)).toMatchObject({ ok: true });
  h.reopenFromDisk(); await serve();
  expect(await h.engine.changeStart({ from: "existing", bringUpToDate: false })).toMatchObject({ ok: true });
  expect(await h.engine.changeSettings({ featureBranch: BRANCH })).toMatchObject({ ok: true });
  expect(await h.engine.start({ refinementConfirmed: true })).toMatchObject({ ok: true });
  await h.engine.settled();
  expect(h.engine.record.repositories.map(one => [one.name, one.setupCompletedAt !== undefined])).toEqual([["acme-shop", true], ["docs", true]]);
}, 60_000);

it("settles the final review from the terminal, keeps the other grants, and reports saved choices offline", async () => {
  const feedback = signals()("terminal");
  await atFinalReview([requirements("acme-shop, acme/api, acme/web"), feedbackSession("m-1", feedback, {})], {}, () => { repository("api"); repository("web", false); });
  await serve();
  await checked();
  const lock = join(h.stateDirectory, "instance.lock");
  const locked = async () => writeJsonAtomically(lock, { pid: process.pid, processStartTime: await processStartTime(process.pid), port: boundPort(server!.address) });
  const path = join(h.repository, h.engine.record.origin!.path);
  const cli = (args: string[], json = true) => new Promise<string>((resolve, reject) => {
    execFile(process.execPath, [fileURLToPath(new URL("../../dist/cli.js", import.meta.url)), ...args, ...(json ? ["--json"] : [])], { cwd: h.sandbox.root, env: h.env }, (error, stdout, stderr) => {
      if (stderr || !stdout) reject(new Error(stderr || String(error)));
      else resolve(stdout);
    });
  });
  const read = async (...args: string[]) => JSON.parse(await cli(args)) as { status_token: string; review_repositories: NonNullable<ReturnType<typeof import("../control/review-repositories.js").reviewFacts>>; controls: { name: string; available: boolean }[]; operation: { state: string; ended: string[] }; errors: { code: string }[] };
  const status = () => read("status", path);
  const command = (name: string, ...args: string[]) => [name, path, ...args, "--only-if-status-matches", h.engine.controlView().token, "--command-id", randomUUID()];
  // Opened again with a check that fails, Kiln has read no repository, which is not the plan naming none (AC-CLI-02).
  await server!.close(); h.reopenFromDisk();
  const failing = vi.spyOn(h.engine as unknown as { readReview: () => Promise<never> }, "readReview").mockRejectedValue(new Error("The disk is full."));
  const post = await serve(); await locked(); await checked();
  expect((await read(...command("settings", "--repository", "acme/api", "--base-branch", "main"))).errors).toMatchObject([{ code: "check_unavailable", message: "Kiln hasn’t read acme/api yet, so its base branch can’t be changed. Try again once Kiln has checked the repositories." }]);
  failing.mockRestore();
  expect((await post("start/check")).status).toBe(200);
  await checked();
  // So has one the plan has come to name since, while one it doesn't name is still said not to be there.
  writeFileSync(join(h.engine.worktreePath, phaseFile(1)), phaseDoc(1, "acme-shop, acme/api, acme/web, acme/extra"));
  const again = vi.spyOn(h.engine as unknown as { readReview: () => Promise<never> }, "readReview").mockRejectedValue(new Error("The disk is full."));
  await h.engine.rerunStartChecks(false);
  await h.engine.reviewRepositories.settled();
  for (const [name, code] of [["extra", "check_unavailable"], ["elsewhere", "invalid_input"]] as const) expect((await read(...command("settings", "--repository", `acme/${name}`, "--base-branch", "main"))).errors, name).toMatchObject([{ code }]);
  again.mockRestore();
  writeFileSync(join(h.engine.worktreePath, phaseFile(1)), phaseDoc(1, "acme-shop, acme/api, acme/web"));
  expect((await post("start/check")).status).toBe(200);
  await checked();
  const first = await status();
  expect(first.controls.find(c => c.name === "settings")).toMatchObject({ required_inputs: ["PRD-path", "[--repository <address path> --base-branch <branch>]", "--only-if-status-matches", "--command-id"] });
  expect(first.review_repositories.repositories.slice(0, 2)).toMatchObject([
    { holds_prd: true, base_branch: "develop", base_can_change: false, base_set: "run_start", checkout_folder: h.repository, needs: [] },
    { address_path: "acme/api", phases: ["1"], base_branch: "develop", base_can_change: true, base_set: null, checkout_folder: join(h.sandbox.root, "api"), needs: [] },
  ]);
  const web = first.review_repositories.repositories[2]!;
  expect(web).toMatchObject({ label: "web", phases: ["1"], needs: [{ kind: "where", clone_folder: join(h.sandbox.root, "web"), git_command: expect.stringContaining("git clone") }] });
  expect(await cli(["status", path], false)).toContain(web.needs![0]!.git_command);
  expect((await read(...command("start-build"))).operation).toMatchObject({ state: "refused", reason: "Tell Kiln where acme/web is, or clone it." });
  // Another problem with the start doesn't hide what the repository needs, and Check again reads the agents again too, as the page's does (AC-CLI-02).
  const stray = join(h.engine.worktreePath, "stray.txt"); writeFileSync(stray, "mine");
  const refreshed = vi.spyOn(h.engine, "refreshAgents");
  expect((await read(...command("check-again"))).operation.state).toBe("completed");
  expect(refreshed).toHaveBeenCalledOnce();
  h.engine.finalPagesStale = "The review page is older than its documents.";
  const { reason } = (await read(...command("start-build"))).operation as unknown as { reason: string };
  expect(reason.split("\n")).toEqual([expect.stringContaining("uncommitted"), "Tell Kiln where acme/web is, or clone it.", "The review page is older than its documents."]);
  // A plan Kiln can't read is one reason among them: the refusal says all the card does.
  const twin = join(h.engine.worktreePath, dir, "phase-1-twin.md"); writeFileSync(twin, phaseDoc(1));
  const unended = (text: string) => text.replace(/\.$/, "");
  const refusedAsHeld = async (reasons: number) => {
    expect((await read(...command("check-again"))).operation.state).toBe("completed");
    const refused = ((await read(...command("start-build"))).operation as unknown as { reason: string }).reason.split("\n").map(unended);
    expect(refused.length).toBeGreaterThanOrEqual(reasons);
    expect(refused.sort()).toEqual(card().holds.map(hold => unended(hold.text)).sort());
  };
  await refusedAsHeld(3);
  // So it does while the home screen waits to exit.
  h.engine.holdForHomeExit();
  await refusedAsHeld(4);
  expect(h.engine.controlView().controls.find(one => one.name === "start-build")!.reason).toContain(EXIT_HOLD_HOME_REASON);
  h.engine.liftExitHold("home");
  rmSync(twin); rmSync(stray);
  expect((await read(...command("check-again"))).operation.state).toBe("completed");
  expect(runInTerminal(terminalShells(process.env)[0]!, web.needs![0]!.git_command!, h.sandbox.root, h.env).ok).toBe(true);
  expect((await read(...web.needs![0]!.next_argv!.slice(1, -1), randomUUID())).operation.state).toBe("completed");
  expect((await read(...command("check-again"))).operation.state).toBe("completed");
  expect((await status()).review_repositories.repositories[2]).toMatchObject({ located_by: "answer", needs: [] });
  // And so it does when no repository needs anything.
  writeFileSync(twin, phaseDoc(1)); writeFileSync(stray, "mine");
  await refusedAsHeld(2);
  expect(holds()).toEqual([]);
  rmSync(twin); rmSync(stray);
  expect((await read(...command("check-again"))).operation.state).toBe("completed");
  // A branch name in use is said with where the branch is, what it holds, and what renaming it does on GitHub (AC-CLI-01).
  const api = join(h.sandbox.root, "api"), inApi = (...args: string[]) => git(h.sandbox, api, ...args);
  inApi("switch", "-q", "-c", BRANCH); inApi("commit", "-q", "--allow-empty", "-m", "someone's own"); inApi("push", "-q", "origin", BRANCH); inApi("switch", "-q", "develop");
  expect((await read(...command("check-again"))).operation.state).toBe("completed");
  expect((await status()).review_repositories.repositories[1]!.needs).toMatchObject([{ kind: "taken", git_command: expect.stringContaining("branch -m"),
    taken_branch: { name: BRANCH, where: "both", base_branch: "develop", commits_not_in_base: 1, last_commit_at: expect.stringMatching(/^\d{4}-/), renames_on_origin: true } }]);
  const text = await cli(["status", path], false);
  const { needs: [taken] } = row("api") as unknown as { needs: { taken: { command: string } }[] };
  for (const said of [`api already has a branch named ${BRANCH}, in its checkout and on origin, with 1 commit that isn’t in develop`, "This renames it on GitHub too, which closes any pull request open from it.", taken!.taken.command]) expect(text).toContain(said);
  inApi("branch", "-D", BRANCH); inApi("push", "-q", "origin", `:${BRANCH}`);
  expect((await read(...command("check-again"))).operation.state).toBe("completed");
  // What the check a press makes itself finds is refused with everything else that holds the build (AC-CLI-02).
  expect(h.engine.controlView().controls.find(one => one.name === "start-build")).toMatchObject({ available: true });
  const prd = join(dir, `${folder}-prd.md`), aside = join(h.sandbox.root, ".api-aside");
  const document = readFileSync(join(h.engine.worktreePath, prd), "utf8");
  writeFileSync(join(h.engine.worktreePath, prd), `${document}\nChanged since its review.\n`);
  git(h.sandbox, h.engine.worktreePath, "commit", "-qam", "change the PRD");
  renameSync(api, aside);
  const routes = vi.spyOn(h.engine as unknown as { buildRouteHolds: () => string[] }, "buildRouteHolds").mockImplementation(() => h.engine.reviewRepositories.needs.length ? ["Claude Code can’t be used."] : []);
  const all = ["Tell Kiln where acme/api is, or clone it.", "The stakeholder review needs refreshing. Press Recheck the documents.", "Claude Code can’t be used."];
  expect((await read(...command("start-build"))).operation).toMatchObject({ state: "failed", reason: all.join("\n") });
  // Changed documents alone hold it too, and a check still running hides none of the reasons.
  let release = () => {};
  const inner = h.engine as unknown as { readReview: (...args: unknown[]) => Promise<unknown> }, readReview = inner.readReview.bind(h.engine);
  const slow = vi.spyOn(inner, "readReview").mockImplementation(async (...args) => { await new Promise<void>(resolve => { release = resolve; }); return readReview(...args); });
  void h.engine.rerunStartChecks(true);
  await waitFor(() => h.engine.reviewRepositories.waiting);
  expect(h.engine.controlView().controls.find(one => one.name === "start-build")).toMatchObject({ available: false, reason: [...all, "Kiln is still checking the repositories."].join("\n") });
  expect(await h.engine.startRequirementsBuild(true)).toMatchObject({ ok: false, reason: [...all, "Kiln is still checking the repositories."].join("\n") });
  slow.mockRestore(); renameSync(aside, api); release();
  await checked();
  routes.mockRestore();
  expect(holds()).toEqual([]);
  expect(h.engine.controlView().controls.find(one => one.name === "start-build")).toMatchObject({ available: false, reason: all[1] });
  git(h.sandbox, h.engine.worktreePath, "reset", "-q", "--hard", "HEAD~");
  expect((await read(...command("check-again"))).operation.state).toBe("completed");
  // With nothing else in the way, the home screen's exit alone holds the start.
  h.engine.holdForHomeExit();
  expect(h.engine.controlView().controls.find(one => one.name === "start-build")).toMatchObject({ available: false, reason: EXIT_HOLD_HOME_REASON });
  h.engine.liftExitHold("home");
  const choose = (base: string) => command("settings", "--repository", "acme/api", "--base-branch", base);
  expect((await read(...choose("gone"))).errors).toMatchObject([{ code: "invalid_input", message: expect.stringMatching(/develop.*main/) }]);
  expect(await h.engine.changeSettings({ earlyMerges: true, earlyMergeTargets: h.engine.mergeBranches().map(one => one.target!), autoMerge: true })).toMatchObject({ ok: true });
  expect((await read(...choose("develop"))).operation.ended).toEqual([]);
  const change = choose("main");
  change[change.indexOf("--only-if-status-matches") + 1] = (await status()).status_token;
  await h.engine.rerunStartChecks(false);
  await h.engine.reviewRepositories.settled();
  const switched = await read(...change);
  expect(switched.operation).toMatchObject({ state: "completed", ended: ["merge_automatically", "early_merges"] });
  // Saved with the change, so a receipt settled after a restart says it too.
  expect(h.engine.record.controlApplied).toMatchObject({ ended_by: { label: "api", base_branch: "main", early_merges_stay_on: true } });
  expect(await cli(change, false)).toContain("api now merges into main, so Merge automatically ended. Allow early merges no longer covers it and stays on for the others. Give permission again in the browser.");
  expect((await read(...change.slice(0, -1), randomUUID())).errors).toMatchObject([{ code: "stale_status_token" }]);
  expect(h.engine.record.settings.autoMerge).toBe(false);
  expect(h.engine.mergeBranches().map(one => [one.target?.baseBranch, one.covered])).toEqual([["develop", true], ["main", false], ["develop", true]]);
  chrome ??= await launchChrome();
  const page = await chrome.open(server!.address);
  await page.waitFor(`document.querySelector("#tab-settings")`);
  await page.click("#tab-settings");
  await page.waitFor(`document.querySelector("[data-early-uncovered]")`);
  expect(await page.evaluate("document.body.innerText")).toContain("api now merges into main");
  expect(await page.evaluate("document.querySelector('[data-early-uncovered]').textContent")).toContain("main in api");
  expect(await page.evaluate(`document.querySelector('[data-setting=pull_request] [aria-pressed=true]').textContent`)).toBe("Wait for me");
  await page.click('[data-setting=pull_request] [data-value="true"]');
  await page.waitFor(`document.querySelector("[data-settings-tab] [role=alertdialog]")`);
  expect(await page.evaluate("document.querySelector('[data-settings-tab] [role=alertdialog]').innerText")).toContain("main in api");
  await page.click("[data-settings-tab] [role=alertdialog] button:last-child");
  expect(h.engine.record.settings.autoMerge).toBe(false);
  await page.click("[data-early-uncovered] button");
  await page.waitFor(`document.querySelector("[data-settings-tab] [role=alertdialog]")`);
  expect(await page.evaluate("document.querySelector('[data-settings-tab] [role=alertdialog]').innerText")).toContain("main in api");
  await page.close();
  expect((await post("feedback", { text: "Check the plan." })).status).toBe(202);
  await waitFor(() => existsSync(feedback.working));
  const working = await status();
  expect(working.controls.find(c => c.name === "check-again")?.available).toBe(false);
  expect(working.review_repositories.repositories[2]).toMatchObject({ label: "web", located_by: "answer", base_can_change: true });
  const moved = join(h.sandbox.root, "another-web");
  renameSync(web.needs![0]!.clone_folder!, moved);
  expect((await read(...command("locate-repository", "acme/web", moved))).operation).toMatchObject({ state: "completed", outcome: "located" });
  expect((await read(...command("settings", "--repository", "acme/web", "--base-branch", "main"))).operation).toMatchObject({ state: "completed", ended: ["early_merges"] });
  expect((await status()).review_repositories.repositories[2]).toMatchObject({ checkout_folder: moved, base_branch: "main", needs: [] });
  writeFileSync(feedback.go, "");
  await h.engine.settled();
  await checked();
  await server!.close(); server = undefined; rmSync(lock);
  expect((await status()).review_repositories.repositories[1]).toMatchObject({ address_path: "acme/api", phases: ["1"], base_branch: "main", needs: null });
  // A missing folder has no saved address. The plan still identifies it while the controller is closed.
  writeFileSync(join(h.engine.worktreePath, phaseFile(1)), phaseDoc(1, "acme-shop, missing"));
  await h.engine.rerunStartChecks(true);
  expect((await status()).review_repositories.repositories.find(one => one.label === "missing")).toMatchObject({ address_path: null, phases: ["1"], base_can_change: false, base_set: null, needs: null });
  // A folder that holds another checkout of the PRD's repository is no other repository, also before the check has read it (AC-CARD-02).
  git(h.sandbox, h.sandbox.root, "clone", "-q", git(h.sandbox, h.repository, "remote", "get-url", "origin").trim(), "shop-again");
  writeFileSync(join(h.engine.worktreePath, phaseFile(1)), phaseDoc(1, "acme-shop, shop-again"));
  await h.engine.rerunStartChecks(true);
  h.reopenFromDisk();
  const single = () => [h.engine.buildRepositories, card().repositories, h.engine.checkingRepositories];
  expect(single()).toEqual([[], undefined, undefined]);
  // Off the plan, the repository whose base branch changed is still the one named (AC-MERGE-02).
  expect(endedBy()).toEqual({ label: "web", branch: "main" });
  expect(reviewFacts(h.engine.record, dir)).toBeNull();
  const checking = h.engine.rerunStartChecks(true);
  expect(single().slice(0, 2)).toEqual([[], undefined]);
  await checking;
  expect(single()).toEqual([[], undefined, undefined]);
}, 120_000);
