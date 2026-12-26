// The final review of a PRD in several repositories, from what each needs to the build it starts
// (Kiln Start the Build Repositories AC-LIST-01 to 04, AC-CARD-01, AC-CARD-02, AC-HOLD-01 to 04,
// AC-TAKEN-01 to 03, AC-SETUP-01 to 03, AC-PLAN-01, AC-PLAN-02): a real engine, HTTP, a browser and
// disposable Git, with the scripted stand-in as each session. Every kind of need, and every place a
// setup can stop, is proved on its own in src/engine/final-review-repositories.integration.test.ts.
import { randomUUID } from "node:crypto";
import { existsSync, mkdtempSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, it, onTestFinished } from "vitest";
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

let h: Harness;
let server: LocalServer | undefined;
afterEach(async () => { await server?.close(); server = undefined; await h?.cleanup(); });

const folder = "count-boxes";
const dir = `docs/prds/${folder}`;
const BRANCH = `feature/${folder}`;
const review = `${dir}/${folder}-stakeholder-review.html`;
const phaseFile = (id: number) => `${dir}/phase-${id}-part.md`;
const phaseDoc = (id: number, repositories?: string) => `# Phase ${id}: Part ${id}\n${repositories ? `\n**Repositories:** ${repositories}\n` : ""}\n## Acceptance criteria covered\nAC-RET-01\n\n## Phase dependencies\n${id === 1 ? "None" : id - 1}\n`;
const report = (messages: string[] = []) => ({ result: "```kiln-report\n" + JSON.stringify({
  kilnReport: 1, ran: [{ skill: "phase-split", title: "phase-split" }], finished: true, next: { kind: "build", skill: "build", title: "build", reaches: [] },
  milestones: ["prd_refined", "design_ready", "requirements_finished", "review_made"].map(name => ({ name, by: "this_session" })), prdDirectory: dir,
  ...(messages.length ? { messages: messages.map(id => ({ id, outcome: "worked_in" })), changes: ["The plan's repositories."] } : {}),
}) + "\n```" });
/** One session that writes everything up to the final review, over the repositories each phase names. */
const requirements = (...phases: (string | undefined)[]): ScenarioSession => ({ actions: [
  { write: { path: `${dir}/${folder}-prd.md`, content: PRD } }, { write: { path: `${dir}/technical-design.md`, content: DESIGN } }, { write: { path: `${dir}/${folder}-assumptions.md`, content: ASSUMPTIONS } },
  ...phases.map((repositories, at) => ({ write: { path: phaseFile(at + 1), content: phaseDoc(at + 1, repositories) } })),
  { write: { path: review, content: "<h1>Final</h1>" } }, { commit: "requirements" }, report(), { exit: 0 }] });
/** Feedback worked in: the phases' repositories as it leaves them, once `go` is there. */
const feedbackSession = (message: string, marks: { working: string; go: string }, phases: Record<number, string>): ScenarioSession => ({ actions: [
  { touch: marks.working }, { waitForFile: marks.go }, ...Object.entries(phases).map(([id, repositories]) => ({ write: { path: phaseFile(Number(id)), content: phaseDoc(Number(id), repositories) } })),
  { write: { path: review, content: `<h1>Final after ${message}</h1>` } }, { commit: message }, report([message]), { exit: 0 }] });

/** A repository on GitHub with `develop` and `main`, checked out beside the PRD's when `beside`. */
function repository(name: string, beside = true) {
  const origin = createGithubOrigin(h.sandbox, "acme", name);
  const checkout = createRepository(h.sandbox, beside ? name : `.seed/${name}`, origin.url);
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

  const chrome = await launchChrome();
  onTestFinished(() => chrome.close());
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
  writeFileSync(gate, "");
  expect(await post("settings", { bases: { notifications: "main" } })).toMatchObject({ status: 200 });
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

  // While feedback is worked in, a base branch can still be chosen, from the repositories already listed, whatever the plan holds meanwhile.
  expect((await post("feedback", { text: "Cover the labs repository too.", startBuild: true })).status).toBe(202);
  await waitFor(() => existsSync(first.working));
  const half = join(h.engine.worktreePath, phaseFile(9));
  writeFileSync(half, "# Phase 9: half written\n\n**Repositories:** acme/not-yet\n");
  expect(await post("settings", { bases: { notifications: "develop" } })).toMatchObject({ status: 200 });
  await checked();
  expect([snapshot().repositories.map(one => [one.name, one.baseBranch]), card().waits?.queued]).toEqual([[["acme-shop", "develop"], ["notifications", "develop"]], true]);
  expect(await post("settings", { bases: { notifications: "main" } })).toMatchObject({ status: 200 });
  await checked();
  rmSync(half);
  writeFileSync(gate, "");
  writeFileSync(first.go, "");
  // The build the feedback goes on to is being checked: nothing it is judged on can change under it.
  await waitFor(() => h.engine.settingUp, 30_000);
  expect(await post("settings", { bases: { notifications: "develop" } })).toMatchObject({ status: 409 });
  expect((await post("feedback", { text: "And one more." })).status).toBe(409);
  const before = opened;
  rmSync(gate);
  await h.engine.settled();
  // It can't start: the review opens again and says why, the repository the feedback added first (AC-PLAN-02).
  const why = "Your feedback is in, and the plan now changes loyalty-api too. Kiln needs to know where it is first.";
  expect([h.engine.reviewStop, opened - before, card().refused, holds()]).toEqual(["final", 1, why, [["loyalty-api", "Tell Kiln where acme/loyalty-api is, or clone it."]]]);
  // The one with the same short name takes nothing from the one whose base branch was chosen (AC-PLAN-01).
  const listed = () => snapshot().repositories.map(one => [one.label, one.baseBranch, one.phases]);
  expect(listed()).toEqual([["acme-shop", "develop", ["1"]], ["acme/notifications", "main", ["1"]], ["acme-labs/notifications", "develop", ["2"]], ["loyalty-api", "", ["2"]]]);
  await server!.close(); h.reopenFromDisk(); post = await serve();
  await waitFor(() => h.engine.checkingRepositories === undefined && holds().length === 1);
  expect([card().refused, listed()[1]]).toEqual([why, ["acme/notifications", "main", ["1"]]]);
  // Opened again on a plan that can't be read, it still lists them as they were, and only the plan's problem is said.
  const broken = join(h.engine.worktreePath, dir, "phase-1-again.md");
  writeFileSync(broken, "# Phase 1: a second one\n");
  await server!.close(); h.reopenFromDisk(); post = await serve();
  await waitFor(() => h.engine.checkingRepositories === undefined && !!snapshot().requirements?.build?.checksFailed?.length);
  expect([snapshot().repositories.map(one => [one.addressPath, one.baseBranch]), holds()]).toEqual([[["acme/acme-shop", "develop"], ["acme/notifications", "main"], ["acme-labs/notifications", "develop"], ["acme/loyalty-api", ""]], []]);
  rmSync(broken);
  expect((await post("start/check")).status).toBe(200);
  await checked();
  expect([card().refused, holds().length]).toEqual([why, 1]);

  // An answer is checked and remembered as before a start from finished documents, and can be changed (AC-HOLD-02).
  const outside = mkdtempSync(join(tmpdir(), "kiln-outside-")); onTestFinished(() => rmSync(outside, { recursive: true, force: true }));
  const loyalty = createGithubOrigin(h.sandbox, "acme", "loyalty-api");
  git(h.sandbox, notifications.checkout, "push", "-q", loyalty.bare, "develop");
  git(h.sandbox, outside, "clone", "-q", loyalty.url, "loyalty");
  const locate = (at: string) => post("repository-location", { repository: "acme/loyalty-api", folder: at });
  expect(await locate(notifications.checkout)).toMatchObject({ status: 422, body: { code: "folder_not_accepted" } });
  expect(row("loyalty-api").question!.fieldError).toContain("acme/notifications");
  expect(await locate(join(outside, "loyalty"))).toMatchObject({ status: 200 });
  await checked();
  expect([row("loyalty-api").located, holds(), card().refused, h.engine.record.requirements!.finalBuildNeeds]).toEqual(["answer", [], undefined, undefined]);
  expect((await post("repository-location/change", { repository: "acme/loyalty-api" })).status).toBe(200);
  expect([holds(), row("loyalty-api").question!.clone]).toEqual([[["loyalty-api", expect.stringMatching(/^(Tell Kiln where|Choose which checkout of) acme\/loyalty-api/)]], undefined]);
  expect((await post("start/check")).status).toBe(200);
  expect(holds()).toEqual([]);

  // Feedback that takes them off the plan takes them off the list, and the first keeps its base branch.
  expect((await post("feedback", { text: "Leave those two out." })).status).toBe(202);
  await waitFor(() => existsSync(second.working));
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
  renameSync(notifications.bare, `${notifications.bare}-away`);
  await open();
  expect(await post("settings", { bases: { notifications: "develop" } })).toMatchObject({ status: 503, body: { reason: expect.stringMatching(/^notifications’s base branch can’t be changed yet\. Couldn’t reach origin: /) } });
  expect(h.engine.record.settings.bases).toEqual({ notifications: "main" });
  writeFileSync(mark.go, "");
}, 120_000);
