import { existsSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { modelDefaultsPath } from "../models/model-defaults.js";
import { writeSettings } from "../test-support/model-choices.js";
import { EventEmitter } from "node:events";
import { runKilnCommand } from "../kiln-command.js";
import { boundPort, reservePortRange } from "../test-support/os-ports.js";
import { delimiter, join } from "node:path";
import { ASSUMPTIONS, PHASES, PRD, DESIGN } from "../test-support/fixture-documents.js";
import { installCursorPicker } from "../test-support/cursor-picker-fixture.js";
import { launchChrome } from "../test-support/headless-chrome.js";
import { tabRows } from "../test-support/tab-rows.js";
import { openTab } from "../test-support/prd-page.js";
import { startLocalServer } from "../server/local-server.js";
import { afterEach, expect, it, vi } from "vitest";
import { saveSettings, useDefaults } from "../models/model-defaults-edit.js";
import type { Engine } from "../engine/engine.js";
import { createHarness, landingSession, pullRequestSession, waitFor, type Harness } from "../test-support/engine-harness.js";
import { terminalOffer } from "../test-support/terminal-offers.js";
import { atOnceCards } from "../engine/phases-at-once.js";
import { buildSnapshot } from "../engine/snapshot.js";
import { terminalColors } from "../terminal-output.js";
import { formatDecisionLine, whereItStands } from "../underway-output.js";
import { cacheSnapshot, inspectionSnapshot } from "../control/projection.js";
import { commitFiles, createGithubOrigin, createRepository, git } from "../test-support/git-repositories.js";
import { inspectSource } from "./source.js";
import { findExecutable } from "../platform/helper-process.js";
import { processStartTime } from "../platform/process-start-time.js";
import { writeJsonAtomically } from "../state/state-files.js";
import { writePrdRecord } from "../state/records.js";

let h: Harness;
afterEach(async () => { await h?.cleanup(); });

/** What the two tabs of a review hold fixed, and whether a setting of the merge and a model of the build both take there (Kiln Follow Your Run UI AC-START-03). */
async function changedAtReview(engine: Engine): Promise<{ fixedSettings: string[]; fixedModels: string[] }> {
  const pull = () => engine.settingsTab.rows().find(row => row.key === "pull_request")!.value;
  const demanding = () => engine.modelsTab.view().table!.rows.demanding.first;
  const fixedSettings = engine.settingsTab.rows().filter(row => !row.canChange).map(row => row.key);
  const fixedModels = Object.entries(engine.modelsTab.view().table!.rows).filter(([, row]) => !row.canChange).map(([key]) => key);
  const before = pull();
  expect(await engine.changeSettings({ autoMerge: !before })).toEqual({ ok: true });
  expect(pull()).toBe(!before);
  expect(await engine.changeSettings({ autoMerge: before as boolean })).toEqual({ ok: true });
  const own = demanding();
  expect(own).not.toMatchObject({ family: "sonnet", effort: "low" });
  expect(saveSettings(engine.settingsPaths, "this_prd", { rows: { demanding: { first: { agentId: "claude_code", family: "sonnet", effort: "low" } } } }, engine.modelContext.lists)).toMatchObject({ ok: true });
  engine.modelChoicesChanged();
  expect(demanding()).toMatchObject({ family: "sonnet", effort: "low" });
  // Back to the defaults, so the stages after the review run on what they would have.
  expect(useDefaults(engine.settingsPaths)).toMatchObject({ ok: true });
  engine.modelChoicesChanged();
  expect(demanding()).toEqual(own);
  return { fixedSettings, fixedModels };
}

it("holds at both reviews and refuses a build without phase documents, including after reopening", async () => {
  const folder = "count-boxes";
  const initialDir = "docs/prds/box-totals";
  const dir = "docs/prds/inventory-count";
  const draft = dir + "/inventory-count-prd.md";
  const review = dir + "/inventory-count-stakeholder-review.html";
  const report = (skill: string, next: string, milestones: string[], prdDirectory = dir) => ({
    result: "```kiln-report\n" + JSON.stringify({
      kilnReport: 1, ran: [{ skill, title: skill }], finished: true,
      next: { kind: next === "build" ? "build" : "requirements", skill: next, title: next, reaches: ["design_ready"] },
      milestones: milestones.map(name => ({ name, by: "this_session" })), prdDirectory,
    }) + "\n```",
  });
  const openedReviews: ("early" | "final" | undefined)[] = [];
  h = await createHarness({ sourceBrief: "# Count boxes\n", folder, engineOptions: {
    openStakeholderReview: async () => { openedReviews.push(h.engine.reviewStop); },
  }, sessions: [
    { actions: [{ write: { path: initialDir + "/box-totals-prd.md", content: PRD } }, { commit: "draft" }, report("refine", "design", ["prd_refined"], initialDir), { exit: 0 }] },
    { actions: [{ write: { path: initialDir + "/box-totals-stakeholder-review.html", content: "<h1>Count boxes</h1>" } }, { commit: "review" }, report("review", "design", [], initialDir), { exit: 0 }] },
    { actions: [{ waitForFile: dir + "/technical-design.md" }, { write: { path: dir + "/inventory-count-assumptions.md", content: ASSUMPTIONS } }, { write: { path: draft, content: PRD + "\nUpdated after the early review.\n" } }, { commit: "design" }, report("design", "build", ["design_ready"]), { exit: 0 }] },
    { actions: [{ write: { path: review, content: "<h1>Count boxes</h1><p>Revised final review</p>" } }, { commit: "refresh" }, report("review", "build", []), { exit: 0 }] },
    // The run is in parallel by now, so the phase lands its own branch in the feature branch.
    { actions: landingSession().actions.map(action => "push" in action ? { bash: `git fetch -q origin && git rebase -q origin/feature/${folder} && git push -q origin HEAD:feature/${folder}` } : action) }, pullRequestSession(218),
  ] });
  const hosted = createGithubOrigin(h.sandbox, "acme", "acme-shop");
  git(h.sandbox, h.origin, "push", "-q", "--mirror", hosted.bare);
  git(h.sandbox, h.repository, "remote", "set-url", "origin", hosted.url);
  h.env.GIT_SSH_COMMAND = h.sandbox.env.GIT_SSH_COMMAND;
  // The source commit exists on the local shared branch only.
  git(h.sandbox, hosted.bare, "update-ref", "refs/heads/develop", "develop~1");
  git(h.sandbox, h.repository, "fetch", "-q", "origin");
  const localTip = git(h.sandbox, h.repository, "rev-parse", "develop").trim();
  expect(git(h.sandbox, hosted.bare, "rev-parse", "develop").trim()).not.toBe(localTip);
  const engine = h.engine;
  const originalWorktree = engine.worktreePath;
  expect(engine.record.prdDirectory).toBeUndefined();
  expect(await engine.startRequirementsBuild(true)).toMatchObject({ ok: false, reason: "Start the build is available only at the final review." });
  expect(h.claudeCalls()).toHaveLength(0);
  const rowsBefore = tabRows(buildSnapshot(engine));
  // Until its phases are planned, each number of phases at once says the most it can do (Kiln Follow Your Run UI AC-SETTINGS-03).
  const atBest = () => { const { estimates } = buildSnapshot(engine); return [estimates.basis, ...atOnceCards(estimates).slice(1).map(one => [one.time, one.tokens])]; };
  const AT_BEST = ["at_best", ["As little as half the time", "Up to 6% more tokens"], ["As little as a third of the time", "Up to 8% more tokens"]];
  expect(atBest()).toEqual(AT_BEST);
  expect(await engine.start()).toMatchObject({ ok: true });
  await engine.settled();
  // The early review offers the rows that were there before the start (Kiln Follow Your Run UI AC-SAME-01).
  expect(tabRows(buildSnapshot(engine))).toEqual(rowsBefore);
  expect(atBest()).toEqual(AT_BEST);
  expect(await changedAtReview(engine)).toEqual({ fixedSettings: ["early_review", "final_review", "branch"], fixedModels: [] });
  expect(buildSnapshot(engine).requirements?.review?.kind, JSON.stringify({ facts: engine.record.phases, events: h.events, session: engine.latestSession(Object.keys(engine.record.phases)[0]!)?.runs.at(-1) })).toBe("early");
  // The terminal's last line names the review, never the pull request (Kiln Follow Your Run UI AC-JOURNEY-04).
  expect((engine as unknown as { describeStop(): { text: string; grey?: string } }).describeStop()).toEqual({ text: "Kiln stopped.", grey: "The early stakeholder review still needs you; kiln run opens it again." });
  expect(engine.record.preflight?.due).toBeUndefined();
  // What kiln run prints on opening it again says the same as the header (Kiln Follow Your Run UI AC-JOURNEY-04).
  expect(whereItStands(engine)).toBe("needs you · your early stakeholder review");
  expect(formatDecisionLine({ kind: "requirements_review", review: "early" }, engine, terminalColors({ isTTY: false }, {}))).toContain("Needs you: the early stakeholder review is ready.");
  const earlyToken = engine.controlView().token;
  expect(engine.record.prdDirectory).toBe(initialDir);
  expect(h.claudeCalls()).toHaveLength(2);
  expect(openedReviews).toEqual(["early"]);
  expect(await engine.startRequirementsBuild(true)).toMatchObject({ ok: false, reason: "Start the build is available only at the final review." });
  expect(engine.reviewStop).toBe("early");
  expect(h.claudeCalls()).toHaveLength(2);
  expect(engine.pause()).toMatchObject({ ok: false, reason: "Kiln is waiting at the stakeholder review." });
  let log = "";
  const context = { cwd: h.repository, env: h.env, stdout: { write: (s: string) => log += s }, stderr: { write: (s: string) => log += s } };
  const instance = join(h.stateDirectory, "instance.lock");
  const earlyServer = await startLocalServer({ engine, folderName: folder, featureName: folder, port: 0, token: engine.record.token });
  try {
    const origin = new URL(earlyServer.address).origin;
    const refused = await fetch(origin + "/api/build/start", {
      method: "POST", headers: { "Content-Type": "application/json", "X-Kiln-Token": engine.record.token, "X-Kiln-Status": earlyToken, "X-Kiln-Command-Id": "early-start", Origin: origin }, body: "{}",
    });
    expect(refused.status).toBe(409);
    expect(await refused.json()).toMatchObject({ reason: "Start the build is available only at the final review." });
    writeJsonAtomically(instance, { pid: process.pid, processStartTime: await processStartTime(process.pid), port: boundPort(earlyServer.address) });
    expect(await runKilnCommand(["start-build", initialDir, "--only-if-status-matches", earlyToken, "--command-id", "cli-early-start"], context)).not.toBe(0);
    expect(log).toMatch(/final review/i);
    expect(h.claudeCalls()).toHaveLength(2);
    log = "";
    expect(await runKilnCommand(["status", initialDir], context)).toBe(0);
    expect(log).toContain("Needs you: the early stakeholder review is ready.");
    // Each stage by its title while no plan numbers it, never by its key (Kiln Follow Your Run UI AC-JOURNEY-04).
    expect(log).toMatch(/^refine +complete$/m);
    expect(log).not.toContain("Phase req-");
    expect(await runKilnCommand(["continue", initialDir, "--only-if-status-matches", earlyToken, "--command-id", "continue-early-review"], context)).toBe(0);
    await waitFor(() => h.claudeCalls().length === 3);
    log = "";
    expect(await runKilnCommand(["status", initialDir], context)).toBe(0);
    expect(log).toContain("design · running");
  } finally { rmSync(instance, { force: true }); await earlyServer.close(); }
  // The method renames the draft in one commit, then revises the design after the move.
  git(h.sandbox, originalWorktree, "mv", initialDir, dir);
  git(h.sandbox, originalWorktree, "mv", dir + "/box-totals-stakeholder-review.html", review);
  git(h.sandbox, originalWorktree, "mv", dir + "/box-totals-prd.md", draft);
  git(h.sandbox, originalWorktree, "commit", "-qm", "rename the draft");
  writeFileSync(join(originalWorktree, dir, "technical-design.md"), DESIGN);
  await engine.settled();
  expect(engine.record.prdDirectory).toBe(dir);
  expect(buildSnapshot(engine).feature.prdFolder).toBe(dir + "/");
  expect(buildSnapshot(engine).requirements?.build).toMatchObject({ noPhasePlan: true });
  expect(h.claudeCalls()).toHaveLength(4);
  expect(openedReviews).toEqual(["early", "final"]);
  expect(engine.pause()).toMatchObject({ ok: false, reason: "Kiln is waiting at the stakeholder review." });
  expect(await changedAtReview(engine)).toEqual({ fixedSettings: ["early_review", "final_review", "branch"], fixedModels: [] });
  // The control's reason is the "No phase documents" fact the screen shows (AC-FINAL-06).
  expect(engine.controlView().controls.find(c => c.name === "start-build")).toMatchObject({ available: false, reason: expect.stringMatching(/^No phase documents/) });
  expect(await engine.startRequirementsBuild(true)).toMatchObject({ ok: false, reason: expect.stringMatching(/^No phase documents/) });
  expect(git(h.sandbox, hosted.bare, "rev-parse", engine.record.settings.featureBranch)).toBe(git(h.sandbox, engine.worktreePath, "rev-parse", "HEAD"));
  // Without a phase plan too, an account reading that failed holds the build, and Check again takes it again (Kiln Follow Your Run UI AC-START-07).
  h.env.KILN_STANDIN_VERSION_FAILS = "1";
  await engine.refreshBilling(true);
  expect(engine.buildRouteRecheck()).toBe(true);
  expect(buildSnapshot(engine).start!.holds).toContainEqual(expect.objectContaining({ text: expect.stringContaining("Kiln couldn't check the Claude Code account"), settle: expect.objectContaining({ checkAgain: true }) }));
  delete h.env.KILN_STANDIN_VERSION_FAILS;
  await engine.refreshBilling(true);
  // The account can no longer be read, so billing can't launch, but the review's terminal resume stays offered.
  const savedAccount = h.env.KILN_STANDIN_ACCOUNT;
  h.env.KILN_STANDIN_ACCOUNT = join(h.sandbox.root, "unreadable-account.json");
  writeFileSync(h.env.KILN_STANDIN_ACCOUNT, "unreadable");
  await engine.refreshBilling(true);
  expect(engine.billing.view.canLaunch).toBe(false);
  // The start card says it beside the missing phase plan (Kiln Follow Your Run UI AC-START-07).
  expect(engine.buildRouteHolds()).not.toEqual([]);
  expect(buildSnapshot(engine).start!.holds.map(hold => hold.text)).toEqual(expect.arrayContaining([expect.stringContaining("finished without a phase plan"), expect.stringMatching(/Claude Code/)]));
  const offered = buildSnapshot(engine).requirements?.review;
  expect(offered?.resumeCommand).toContain(`--resume ${offered?.resumeSessionId}`);
  cacheSnapshot(engine, inspectionSnapshot(engine));
  // The written PRD exists only on the feature branch. The source checkout still resolves its name.
  engine.close();
  // With Kiln stopped, `kiln handoff` stands by that command, which was offered under billing, and still refuses it
  // when the terminal's environment carries an API key (AC-SPEND-04).
  const handoff = async (env: NodeJS.ProcessEnv) => { log = ""; await runKilnCommand(["handoff", dir, "--json"], { ...context, env }); return JSON.parse(log).data as Record<string, unknown>; };
  expect(await handoff(h.env)).toMatchObject({ resumable: true, resume_argv: ["claude", "--resume", offered!.resumeSessionId] });
  expect(await handoff({ ...h.env, ANTHROPIC_API_KEY: "terminal-canary" })).toMatchObject({ resumable: false, resume_command: null });
  if (savedAccount === undefined) delete h.env.KILN_STANDIN_ACCOUNT; else h.env.KILN_STANDIN_ACCOUNT = savedAccount;
  const signals = new EventEmitter();
  let address = "", exit: number | undefined;
  const env = { ...h.env, PATH: join(h.sandbox.root, "bin") + delimiter + (h.env.PATH ?? ""), KILN_PORT_RANGE: await reservePortRange() };
  const liveContext = { ...context, env, signals };
  const sourceSignals = new EventEmitter();
  let sourceAddress = "", sourceExit: number | undefined;
  const fromSource = runKilnCommand(["run", "source-material/" + folder], { ...liveContext, signals: sourceSignals,
    openBrowser: async url => { sourceAddress = url; return { kind: "opened" }; },
  }).then(code => sourceExit = code);
  try {
    await waitFor(() => !!sourceAddress || sourceExit !== undefined);
    expect(sourceAddress, log).toMatch(/\/count-boxes\/?$/);
    log = "";
    expect(await runKilnCommand(["status", dir, "--json"], liveContext)).toBe(0);
    expect(JSON.parse(log)).toMatchObject({ state: "final_review", execution_id: engine.record.executionId });
  } finally { if (sourceExit === undefined) sourceSignals.emit("SIGINT"); await fromSource; }
  const controller = runKilnCommand(["run", dir], { ...liveContext, openBrowser: async url => { address = url; return { kind: "opened" }; } }).then(code => exit = code);
  try {
    await waitFor(() => !!address || exit !== undefined);
    expect(address, log).toMatch(/\/count-boxes\/?$/);
    const chrome = await launchChrome();
    try {
      const page = await chrome.open(address);
      await page.waitFor(`document.querySelector('[data-review="final"]')`);
      expect(await page.evaluate<string>("document.body.innerText")).toContain("The requirements finished without a phase plan. Kiln builds only from phase documents.");
      expect(await page.evaluate<boolean>('[...document.querySelectorAll("button")].find(b => b.textContent.trim() === "Start the build")?.disabled')).toBe(true);
      const command = await page.evaluate<string>('document.querySelector("[data-own-session] [data-command]")?.dataset.command');
      expect(command).toContain(engine.worktreePath);
      expect(command).toMatch(/\bclaude\b/);
    } finally { await chrome.close(); }
    log = "";
    expect(await runKilnCommand(["status", dir], liveContext)).toBe(0);
    expect(log).toContain("Needs you: the final stakeholder review is ready.");
    log = "";
    expect(await runKilnCommand(["status", "--json"], liveContext)).toBe(0);
    expect(JSON.parse(log).runs).toMatchObject([{
      execution_id: engine.record.executionId, prd_path: join(h.repository, "source-material", folder),
      prd: { directory: dir }, state: "final_review",
    }]);
    let statusToken = "";
    for (const target of ["source-material/" + folder, dir, draft]) {
      log = "";
      expect(await runKilnCommand(["status", target, "--json"], liveContext)).toBe(0);
      expect(JSON.parse(log)).toMatchObject({ state: "final_review", execution_id: engine.record.executionId });
      statusToken = JSON.parse(log).status_token as string;
      expect((JSON.parse(log).controls as { name: string; reason: string | null }[]).find(c => c.name === "start-build")?.reason).toMatch(/^No phase documents/);
    }
    log = "";
    expect(await runKilnCommand(["start-build", dir, "--only-if-status-matches", statusToken, "--command-id", "no-phase-plan"], liveContext)).not.toBe(0);
    expect(log, log).toContain("No phase documents");
    // At the final review the settings command shows and sets Phases run, so `kiln start-build` runs as chosen (Kiln Parallel Phases AC-CLI-01).
    const settingsText = async () => { log = ""; expect(await runKilnCommand(["settings", dir], liveContext)).toBe(0); return log; };
    const freshToken = async () => { log = ""; expect(await runKilnCommand(["status", dir, "--json"], liveContext)).toBe(0); return JSON.parse(log).status_token as string; };
    log = "";
    expect(await runKilnCommand(["settings", dir, "--phases-run", "in-parallel", "--at-most", "2", "--only-if-status-matches", await freshToken(), "--command-id", "final-phases-run"], liveContext), log).toBe(0);
    expect(await settingsText()).toMatch(/^How many phases to build at once: Up to 2 at once\n/);
    log = "";
    expect(await runKilnCommand(["settings", dir, "--phases-run", "one-at-a-time", "--only-if-status-matches", await freshToken(), "--command-id", "final-one-at-a-time"], liveContext), log).toBe(0);
    expect(await settingsText()).toMatch(/^How many phases to build at once: One at a time\n/);
  } finally { if (exit === undefined) signals.emit("SIGINT"); await controller; }
  const reopened = h.reopenFromDisk();
  await reopened.prepare();
  expect(reopened.reviewStop).toBe("final");
  expect(await reopened.startRequirementsBuild(true)).toMatchObject({ ok: false });
  const phase = "phase-1-return-intake.md";
  writeFileSync(join(reopened.worktreePath, dir, phase), PHASES[phase]!);
  expect(await reopened.resume()).toMatchObject({ ok: false, reason: expect.stringContaining(phase) });
  git(h.sandbox, reopened.worktreePath, "add", dir + "/" + phase);
  git(h.sandbox, reopened.worktreePath, "commit", "-qm", "plan the work");
  // The build carries on in this worktree, so a stray file anywhere in it still holds Start the build (Kiln Start Uncommitted Files AC-DIRTY-04).
  writeFileSync(join(reopened.worktreePath, "stray.txt"), "left by a session\n");
  expect(await reopened.startRequirementsBuild(true)).toMatchObject({ ok: false, reason: expect.stringContaining("has uncommitted changes in 1 file: stray.txt.") });
  rmSync(join(reopened.worktreePath, "stray.txt"));
  // A missing file is named with the folder it goes in, on the card too (Kiln Follow Your Run UI AC-START-07).
  rmSync(join(reopened.worktreePath, dir, "technical-design.md"));
  const missing = `Missing from ${dir}/: technical-design.md the technical design`;
  expect(await reopened.startRequirementsBuild(true)).toMatchObject({ ok: false, reason: expect.stringContaining(missing) });
  expect(buildSnapshot(reopened).requirements?.build?.checksFailed).toContainEqual(expect.stringContaining(missing));
  writeFileSync(join(reopened.worktreePath, dir, "technical-design.md"), DESIGN);
  expect(h.claudeCalls()).toHaveLength(4);
  const server = await startLocalServer({ engine: reopened, folderName: folder, featureName: folder, port: 0, token: reopened.record.token });
  const chrome = await launchChrome();
  try {
    const page = await chrome.open(server.address);
    await page.waitFor(`document.querySelector('[data-review="final"]')`);
    const featureBranch = "feature/count-boxes";
    const requirementsTip = git(h.sandbox, reopened.worktreePath, "rev-parse", "HEAD").trim();
    const pushedTip = () => git(h.sandbox, hosted.bare, "rev-parse", featureBranch).trim();
    expect(pushedTip()).not.toBe(requirementsTip);
    // Opening the page checks the start again, and a press made as that finishes is refused as out of date.
    await page.waitFor(`document.querySelector("[data-action=start-build]")?.disabled === false`);
    await page.click("main.prd [data-resume]");
    await waitFor(() => pushedTip() === requirementsTip);
    await openTab(page, "plan");
    await page.waitFor('document.body.innerText.includes("Return intake") && !document.body.innerText.includes("The requirements finished without a phase plan")');
    expect(buildSnapshot(reopened).requirements?.build?.checksFailed).toBeUndefined();
    expect(buildSnapshot(reopened).phases[0]?.title).toBe("Return intake");
    const origin = new URL(server.address).origin;
    const reviewPage = await fetch(origin + "/" + folder + "/stakeholder-review");
    expect(await reviewPage.text()).toContain("Revised final review");
    const policy = reviewPage.headers.get("Content-Security-Policy");
    expect(policy).toContain("sandbox allow-scripts");
    expect(policy).toContain("default-src 'none'");
    expect(policy).not.toContain("allow-same-origin");
    const continued = await fetch(origin + "/api/review/continue", {
      method: "POST", headers: { "Content-Type": "application/json", "X-Kiln-Token": reopened.record.token, Origin: origin }, body: "{}",
    });
    expect(continued.status).toBe(409);
    expect(await continued.json()).toMatchObject({ reason: "Continue is available only at the early review." });
    writeJsonAtomically(instance, { pid: process.pid, processStartTime: await processStartTime(process.pid), port: boundPort(server.address) });
    log = "";
    expect(await runKilnCommand(["continue", dir, "--only-if-status-matches", reopened.controlView().token, "--command-id", "continue-final-review"], context)).not.toBe(0);
    expect(log).toMatch(/Continue|Start the build/i);
    expect(reopened.reviewStop).toBe("final");
    expect(h.claudeCalls()).toHaveLength(4);
    const send = (token: string, id: string) => fetch(origin + "/api/build/start", {
      method: "POST", headers: { "Content-Type": "application/json", "X-Kiln-Token": reopened.record.token, "X-Kiln-Status": token, "X-Kiln-Command-Id": id, Origin: origin }, body: "{}",
    });
    expect((await send(earlyToken, "old-review")).status).toBe(409);
    expect(reopened.reviewStop).toBe("final");
    expect(buildSnapshot(reopened).requirements?.review?.openAssumptions).toBe(2);
    await openTab(page, "review");
    expect(await page.evaluate<string>('document.querySelector("[data-page=review]").innerText.replace(/\\s+/g, " ")')).toContain("2 open assumptions");
    // Every build activity needs a permitted route before Start the build, as at Start, and the final review shows the
    // audits' and the pull request's choices beside the phases (Kiln Cursor CLI and Ordered Fallbacks AC-ROUTE-05, AC-SPEND-02).
    const defaultsFile = modelDefaultsPath(h.env);
    const savedDefaults = existsSync(defaultsFile) ? readFileSync(defaultsFile, "utf8") : undefined;
    writeSettings(h.env, { rows: { audits: { first: { agentId: "claude_code", family: "fable", effort: "high" }, fallback: { agentId: "codex", family: "gpt-5.5", effort: "high" } } }, fallback: { use: "everything" } });
    reopened.modelChoicesChanged();
    expect(await reopened.startRequirementsBuild(true)).toMatchObject({ ok: false, reason: expect.stringContaining("Codex") });
    expect(reopened.record.requirements?.phase).toBe("final_review");
    expect(buildSnapshot(reopened).requirements?.build?.routeHold).toContain("Codex");
    await openTab(page, "plan");
    await page.waitFor(`!!document.querySelector('[data-plan-row="planned-delivery-audit"]') && !!document.querySelector('[data-plan-row="planned-test-audit"]') && !!document.querySelector('[data-plan-row="merge"]')`);
    expect(await page.evaluate<string>(`document.querySelector('[data-plan-row="planned-delivery-audit"]').innerText.replace(/\\s+/g, " ")`)).toContain("Codex");
    expect(await page.evaluate<boolean>('document.querySelector(\'[data-action="start-build"]\')?.disabled')).toBe(true);
    // Commands and the control API say the same.
    expect(reopened.controlView().controls.find(c => c.name === "start-build")).toMatchObject({ available: false, reason: expect.stringContaining("Codex") });
    // Separate charges are said while the audits' agent, which isn't ready, holds it too (Kiln Follow Your Run UI AC-START-07).
    writeSettings(h.env, { rows: { audits: { first: { agentId: "codex", family: "sol", effort: "high" }, fallbacks: [] } }, fallback: { use: "never" } });
    reopened.modelChoicesChanged();
    h.env.ANTHROPIC_API_KEY = "build-route-canary";
    expect(await reopened.startRequirementsBuild(true)).toMatchObject({ ok: false, reason: expect.stringContaining("Codex") });
    expect(buildSnapshot(reopened).requirements?.build).toMatchObject({ routeHold: expect.stringContaining("Codex"), otherHolds: expect.arrayContaining([expect.stringContaining("Anthropic API card")]) });
    if (savedDefaults === undefined) rmSync(defaultsFile); else writeFileSync(defaultsFile, savedDefaults);
    reopened.modelChoicesChanged();
    // A metered route the build needs holds it until approved, and its billing card shows the build's activity.
    h.env.ANTHROPIC_API_KEY = "build-route-canary";
    expect(await reopened.startRequirementsBuild(true)).toMatchObject({ ok: false, reason: expect.stringContaining("Anthropic API card") });
    expect(buildSnapshot(reopened).requirements?.build?.routeHold).toContain("Billing holds");
    expect(buildSnapshot(reopened).billingCards).toEqual(expect.arrayContaining([expect.objectContaining({ title: "Anthropic API", reading: expect.objectContaining({ route: "metered", approved: false }) })]));
    expect(reopened.controlView().controls.find(c => c.name === "start-build")).toMatchObject({ available: false, reason: expect.stringContaining("Billing holds") });
    await page.waitFor(`document.querySelector("[data-holds] [data-hold=billing]")?.innerText.includes("See Accounts") && document.querySelector('[data-action="start-build"]').disabled`);
    expect(reopened.record.requirements?.phase).toBe("final_review");
    delete h.env.ANTHROPIC_API_KEY;
    // A Claude Code reading that fails, even when taken again, holds Start the build: the hold says Kiln couldn't check the
    // account, never that the subscription or seat doesn't qualify, and Check again beside Start takes it again (AC-ROUTE-05).
    h.env.KILN_STANDIN_VERSION_FAILS = "1";
    expect(await reopened.startRequirementsBuild(true)).toMatchObject({ ok: false, reason: expect.stringContaining("Kiln couldn't check the Claude Code account") });
    const held = buildSnapshot(reopened).requirements?.build;
    expect(held).toMatchObject({ routeHold: expect.stringContaining("Kiln couldn't check the Claude Code account"), routeRecheck: true });
    expect(held?.routeHold).not.toMatch(/subscription|seat/i);
    // Nowhere on the page, the build's rows included, does it say Kiln can't use the account or route.
    expect(JSON.stringify(buildSnapshot(reopened))).not.toMatch(/Kiln can't use this account|Correct the account or route/);
    await page.waitFor(`document.querySelector("[data-holds]")?.innerText.includes("Kiln couldn't check the Claude Code account") && !!document.querySelector('[data-holds] [data-action="check-start"]') && document.querySelector('[data-action="start-build"]').disabled`);
    delete h.env.KILN_STANDIN_VERSION_FAILS;
    await page.click('[data-holds] [data-action="check-start"]');
    await page.waitFor('!document.querySelector("[data-holds]")');
    expect(buildSnapshot(reopened).requirements?.build?.routeHold).toBeUndefined();
    await reopened.refreshBilling(true);
    const startButton = 'main.prd [data-action="start-build"]';
    await page.waitFor('document.querySelector(\'[data-action="start-build"]\')?.textContent.trim() === "Start the build"');
    await page.waitFor('document.querySelector(\'[data-action="start-build"]\')?.disabled === false');
    // The final review saves how many phases to build at once through the active settings journal before Start the build.
    const AT_ONCE = "[data-setting=phases_at_once]";
    await openTab(page, "settings");
    expect(await page.evaluate<string[][]>(`[...document.querySelectorAll("${AT_ONCE} button")].map(button => [...[...button.children].map(line => line.textContent), button.getAttribute("aria-pressed")])`))
      .toEqual([["One at a time", "One after another", "No extra tokens", "true"], ["Up to 2 at once", "No change", "No extra tokens", "false"], ["Up to 3 at once", "No change", "No extra tokens", "false"]]);
    expect(await page.evaluate<string>(`document.querySelector("${AT_ONCE}").innerText`)).toContain("Worked out from this plan.");
    await page.click(`${AT_ONCE} button[data-value="3"]`);
    await waitFor(() => reopened.record.settings.phasesRun?.max === 3);
    expect(reopened.record.controlApplied?.settings).toMatchObject({ phases_run: "in_parallel", at_most: 3 });
    if (process.env.KILN_SCREENSHOTS) writeFileSync(join(process.env.KILN_SCREENSHOTS, "parallel-final-review.png"), await page.screenshot());
    await page.waitFor('!document.querySelector(\'[data-action="start-build"]\').disabled');
    await page.click(startButton);
    await waitFor(() => reopened.record.requirements?.phase === "closed");
    expect(reopened.record.settings.phasesRun).toEqual({ max: 3 });
    await reopened.settled();
    expect(reopened.record.requirements?.phase).toBe("closed");
    expect(reopened.record.planReconciliation?.baselineId, JSON.stringify({ phases: reopened.record.phases, reconcile: reopened.record.planReconciliation, preflight: reopened.record.preflight })).toBeTruthy();
    expect(h.claudeCalls()[4]?.prompt).toContain(phase);
    expect(reopened.record.settings.featureBranch).toBe(featureBranch);
    expect(reopened.worktreePath).toBe(originalWorktree);
    // With In parallel chosen here, the phase works in a worktree of its own (Kiln Parallel Phases AC-TREE-01).
    const phaseWorktree = join(h.sandbox.root, ".worktrees", "inventory-count-phase-1", "acme-shop");
    expect(h.claudeCalls().map(call => call.cwd)).toEqual([...Array<string>(4).fill(originalWorktree), phaseWorktree, originalWorktree]);
    expect(git(h.sandbox, hosted.bare, "merge-base", featureBranch, localTip).trim()).toBe(localTip);
    expect(reopened.record.pullRequests).toEqual([expect.objectContaining({ number: 218, head: featureBranch, base: "develop" })]);
    const commits = git(h.sandbox, hosted.bare, "log", "--format=%s", requirementsTip + ".." + featureBranch);
    expect(commits.split("\n")).toContain("feat: the phase");
    expect(git(h.sandbox, hosted.bare, "show", featureBranch + ":src/change.txt")).toBe("work\n");
  } finally { await chrome.close(); rmSync(instance, { force: true }); await server.close(); }
});

it("keeps an unfinished stage stopped across restart, then checks a hand-finished stage and honors a before-draft stop", async () => {
  const beforeDraft = { kilnReport: 1, ran: [], finished: false, next: { kind: "before_prd", skill: "initiative-breakdown", title: "Divide the initiative", reaches: [] }, milestones: [] };
  h = await createHarness({ sourceBrief: "# Brief: Broad initiative", sessions: [
    { actions: [{ result: "I could not finish this stage." }, { exit: 0 }] },
    { actions: [{ result: "```kiln-report\n" + JSON.stringify(beforeDraft) + "\n```" }, { exit: 0 }] },
  ] });
  expect(await h.engine.start()).toMatchObject({ ok: true });
  await h.engine.settled();
  const first = h.engine.record.requirements!.stages[0]!;
  expect(h.engine.record.phases[`req-${first.activityId}`]?.stop?.kind).toBe("done_check");
  expect(h.claudeCalls()).toHaveLength(1);
  const reopened = h.reopenFromDisk();
  await reopened.prepare();
  expect((await reopened.decide()).kind).toBe("needs_you");
  expect(await reopened.checkAgain()).toMatchObject({ ok: true });
  await reopened.settled();
  expect(reopened.record.requirements?.standing).toMatchObject({ unknown: true });
  expect(reopened.record.requirements?.stages[1]?.key).toBe("kiln:next");
  expect(buildSnapshot(reopened).requirements?.beforePrd?.skill).toBe("initiative-breakdown");
  // Its card runs that step in a new session, and stops there (Kiln Follow Your Run UI AC-STOP-02).
  const page = buildSnapshot(reopened), step = terminalOffer(reopened, page.work![0]!.key, page)!;
  expect([page.work!.length, page.work![0]!.stop]).toMatchObject([1, { resume: false, checkAgain: false }]);
  expect(step).toMatchObject({ kind: "starts_new", lead: "Run it in a terminal, commit what it writes, then reset Kiln for this PRD" });
  for (const part of ["Use the initiative-breakdown skill on `source-material/", "Run that skill only, commit what it writes, and don't write the PRD."]) expect(step.told).toContain(part);
  // The run goes no further, but its settings and models follow their own rows (Kiln Follow Your Run UI AC-SETTINGS-01, AC-DEFAULTS-01, AC-PLAN-02).
  expect(reopened.controlView().controls.filter(c => c.available).map(c => c.name).sort()).toEqual(["model", "reset", "settings"]);
  expect(await reopened.changeSettings({ phasesRun: { choice: "in_parallel", atMost: 2 } })).toEqual({ ok: true });
  // A pause still set there can be taken back (Kiln Follow Your Run UI AC-PAUSE-02).
  reopened.record.pause.requestedAt = new Date().toISOString();
  expect(reopened.controlView().controls.filter(c => c.available).map(c => c.name).sort()).toEqual(["cancel-pause", "model", "reset", "settings"]);
  expect(reopened.cancelPause()).toEqual({ ok: true });
  expect(reopened.record.pause.requestedAt).toBeUndefined();
  const server = await startLocalServer({ engine: reopened, folderName: "initiative", featureName: "Initiative", port: 0, token: reopened.record.token });
  try {
    const chrome = await launchChrome();
    try {
      const page = await chrome.open(server.address);
      await page.waitFor('document.body.innerText.includes("Divide the initiative")');
      expect(await page.evaluate<string>("document.body.innerText")).toContain("The Enso Method puts initiative-breakdown next for this work, and Kiln starts at the PRD. Run it, commit what it writes, then reset Kiln for this PRD below and start again.");
      // None of a stop's own ways on are there (Kiln Follow Your Run UI AC-STOP-01).
      expect(await page.evaluate(`[document.querySelectorAll("[data-work-card=needs_you]").length, document.querySelectorAll("[data-stop-reply], [data-resume], [data-check-again]").length]`)).toEqual([1, 0]);
    } finally { await chrome.close(); }
  } finally { await server.close(); }
});

it("preserves the requirements conversation at a usage limit without starting preflight or a build", async () => {
  const resetsAt = Math.floor(Date.now() / 1000) + 7200;
  h = await createHarness({ sourceBrief: "# Brief: Counter", preflight: true, sessions: [
    { actions: [{ text: "Reading the brief." }, { refuse: { rateLimitType: "five_hour", resetsAt } }, { exit: 1 }] },
  ] });
  expect(await h.engine.start()).toMatchObject({ ok: true });
  await h.engine.settled();
  const stage = h.engine.record.requirements!.stages[0]!;
  const key = `req-${stage.activityId}`;
  expect(h.engine.latestSession(key)?.runs[0]?.limitRefusal?.rateLimitType).toBe("five_hour");
  expect(h.engine.record.phases[key]?.wait?.sessionId).toBe(h.engine.latestSession(key)?.sessionId);
  expect(h.engine.record.preflight?.due).toBeUndefined();
  expect(h.claudeCalls()).toHaveLength(1);
});

// Kiln runs Cursor only on macOS with tmux; elsewhere Cursor is never ready, so the route checks this test makes can't pass.
it.skipIf(process.platform !== "darwin" || !findExecutable("tmux", process.env))("shows the planned Preflight row just above the build on the requirements plan, and above the first phase at the final review (AC-FINAL-04)", async () => {
  const folder = "count-boxes";
  const dir = "docs/prds/" + folder;
  const report = (skill: string, next: string, milestones: string[]) => ({ result: "```kiln-report\n" + JSON.stringify({
    kilnReport: 1, ran: [{ skill, title: skill }], finished: true, next: { kind: next === "build" ? "build" : "requirements", skill: next, title: next, reaches: [] },
    milestones: milestones.map(name => ({ name, by: "this_session" })), prdDirectory: dir }) + "\n```" });
  const phase = "phase-1-return-intake.md";
  h = await createHarness({ sourceBrief: "# Count boxes\n", folder, preflight: true, sessions: [
    { actions: [{ write: { path: `${dir}/${folder}-prd.md`, content: PRD } }, { write: { path: `${dir}/technical-design.md`, content: DESIGN } }, { write: { path: `${dir}/${phase}`, content: PHASES[phase]! } }, { commit: "requirements" },
      report("phase-split", "stakeholder-review-package", ["prd_refined", "design_ready", "requirements_finished"]), { exit: 0 }] },
    { actions: [{ write: { path: `${dir}/${folder}-stakeholder-review.html`, content: "<h1>Final</h1>" } }, { commit: "review" }, report("stakeholder-review-package", "build", []), { exit: 0 }] },
  ] });
  const hosted = createGithubOrigin(h.sandbox, "acme", "acme-shop");
  git(h.sandbox, h.origin, "push", "-q", "--mirror", hosted.bare);
  git(h.sandbox, h.repository, "remote", "set-url", "origin", hosted.url);
  h.env.GIT_SSH_COMMAND = h.sandbox.env.GIT_SSH_COMMAND;
  // Only the phases run on Cursor, so nothing reads the account for that model until the phase plan exists.
  const root = h.sandbox.root;
  Object.assign(h.tools, { cursor: installCursorPicker(join(root, "bin")) });
  Object.assign(h.env, { PATH: join(root, "bin") + delimiter + h.env.PATH, KILN_CURSOR_TEST_ROOT: root, KILN_CURSOR_FIXTURE: "personal", KILN_CURSOR_FIXTURE_COMPOSER: "1" });
  // Cursor finds the method's skills under HOME, so the sandbox's own skills stand in for the person's, as configureCursorOnly
  // does: a machine with the Enso Method installed would otherwise pass this on its real skills, and a clean one fail.
  h.env.HOME = root;
  symlinkSync(h.env.CLAUDE_CONFIG_DIR!, join(root, ".claude"));
  const composer = { first: { agentId: "cursor", model: "composer-2.5", parameters: { fast: false } } } as const;
  writeSettings(h.env, { rows: { demanding: composer, standard: composer, mechanical: composer } });
  h.reopenFromDisk();
  await h.engine.refreshAgents();
  const before = buildSnapshot(h.engine);
  expect(before.preflight?.planned).toMatchObject({ before: "build", model: { choice: { agent: "Claude Code" } } });
  expect(before.requirements!.rows.at(-1)!.key).toBe("build");
  expect(await h.engine.start()).toMatchObject({ ok: true });
  await h.engine.settled();
  expect(h.engine.reviewStop).toBe("final");
  const final = buildSnapshot(h.engine);
  expect(final.phases[0]?.id).toBe("1");
  // AC-FINAL-02: each phase carries its model with Change, as the screen before Start shows it.
  expect(final.phases[0]!.model).toMatchObject({ state: "will_run_on", change: { available: true } });
  expect(final.preflight?.planned).toMatchObject({ before: "1", model: { choice: { agent: "Claude Code" } } });
  expect(h.engine.record.preflight?.due).toBeUndefined();
  expect(h.claudeCalls()).toHaveLength(2);
  // Reaching the review read the phase's own account, with no Refresh: nothing holds Start the build on a reading nobody made
  // (Kiln Cursor CLI and Ordered Fallbacks AC-SPEND-01, AC-SPEND-02).
  await waitFor(() => h.engine.buildRouteHold() === undefined);
  expect(h.engine.controlView().controls.find(c => c.name === "start-build")).toMatchObject({ available: true });
  expect(await h.engine.startRequirementsBuild(true)).toMatchObject({ ok: true });
  await h.engine.settled();
  expect(h.claudeCalls()[2]?.prompt).toMatch(/^Run the Enso Method's build preflight on the governing PRD/);
  expect(h.engine.record.preflight?.activities).toHaveLength(1);
});

it("takes Phases run from kiln settings at the final review, so kiln start-build starts two independent phases together (Kiln Parallel Phases AC-CLI-01)", async () => {
  const folder = "count-boxes";
  const dir = "docs/prds/" + folder;
  const report = (skill: string, next: string, milestones: string[]) => ({ result: "```kiln-report\n" + JSON.stringify({
    kilnReport: 1, ran: [{ skill, title: skill }], finished: true, next: { kind: next === "build" ? "build" : "requirements", skill: next, title: next, reaches: [] },
    milestones: milestones.map(name => ({ name, by: "this_session" })), prdDirectory: dir }) + "\n```" });
  const phaseDoc = (id: number, after = "None") => `# Phase ${id}: Part ${id}\n\n## Acceptance criteria covered\nAC-RET-01\n\n## Phase dependencies\n${after}\n`;
  const holds = mkdtempSync(join(tmpdir(), "kiln-final-parallel-"));
  const go = (id: number | "review") => join(holds, `go-${id}`);
  h = await createHarness({ sourceBrief: "# Count boxes\n", folder, sessions: [
    { actions: [{ write: { path: `${dir}/${folder}-prd.md`, content: PRD } }, { write: { path: `${dir}/technical-design.md`, content: DESIGN } },
      { write: { path: `${dir}/phase-1-part.md`, content: phaseDoc(1) } }, { write: { path: `${dir}/phase-2-part.md`, content: phaseDoc(2) } }, { write: { path: `${dir}/phase-3-part.md`, content: phaseDoc(3, "1").replace("\n\n", "\n\n**Repositories:** acme/returns-extra\n\n") } }, { commit: "requirements" },
      report("phase-split", "stakeholder-review-package", ["prd_refined", "design_ready", "requirements_finished"]), { exit: 0 }] },
    { actions: [{ text: "Making the review." }, { waitForFile: go("review") }, { write: { path: `${dir}/${folder}-stakeholder-review.html`, content: "<h1>Final</h1>" } }, { commit: "review" }, report("stakeholder-review-package", "build", []), { exit: 0 }] },
    { actions: [{ waitForFile: go(1) }, { result: "Held." }, { exit: 0 }] },
    { actions: [{ waitForFile: go(2) }, { result: "Held." }, { exit: 0 }] },
  ] });
  const hosted = createGithubOrigin(h.sandbox, "acme", "acme-shop");
  git(h.sandbox, h.origin, "push", "-q", "--mirror", hosted.bare);
  git(h.sandbox, h.repository, "remote", "set-url", "origin", hosted.url);
  h.env.GIT_SSH_COMMAND = h.sandbox.env.GIT_SSH_COMMAND;
  // Phase 3 also changes a second repository, checked out beside the first.
  const extra = createRepository(h.sandbox, "returns-extra", createGithubOrigin(h.sandbox, "acme", "returns-extra").url);
  git(h.sandbox, extra, "push", "-q", "origin", "develop");
  let engine = h.engine;
  // What the tabs' rows say as the run goes on (Kiln Follow Your Run UI AC-SETTINGS-01, AC-MODELS-04).
  const saysNow = () => { const { rows } = engine.modelsTab.view().table!; return { final: engine.settingsTab.rows().find(row => row.key === "final_review")!.reason ?? "open", requirements: rows.requirements.reason ?? "open", refining: rows.refining_design.reason ?? "open" }; };
  const merges = () => engine.mergeBranches().map(one => [one.label, one.target?.baseBranch, one.setUp]);
  expect(await engine.start()).toMatchObject({ ok: true });
  // While the review is still being made, the phases already planned carry their models, and Change takes (Kiln Follow Your Run UI AC-PLAN-02).
  await waitFor(() => h!.claudeCalls().length === 2);
  const third = () => buildSnapshot(engine).plan!.plannedPhases?.find(phase => phase.id === "3")?.model;
  expect(third()).toMatchObject({ state: "will_run_on", from: "model_defaults", change: { available: true } });
  expect(await engine.changeModel({ phase: "3" }, { agentId: "claude_code", model: "sonnet", effort: "high" })).toEqual({ ok: true });
  expect(third()).toMatchObject({ from: "changed", choice: { model: "sonnet", effort: "high" } });
  expect(saysNow()).toEqual({ final: "Always waits for you", requirements: "open", refining: "open" });
  // The questions that let Kiln merge name the plan's repositories from here on (AC-SETTINGS-04).
  const both = [["acme-shop", "develop", true], ["returns-extra", "develop", false]];
  await waitFor(() => merges().length === 2);
  expect(merges()).toEqual(both);
  // A plan the stages change is read again at the session's next event, without a restart. The held stand-in sends none, so the test gives one.
  const thirdDoc = join(engine.worktreePath, dir, "phase-3-part.md"), named = readFileSync(thirdDoc, "utf8");
  const rewrite = (text: string) => { writeFileSync(thirdDoc, text); (engine as unknown as { changed(): void }).changed(); };
  rewrite(named.replace(/\*\*Repositories:.*\n\n/, ""));
  await waitFor(() => merges().length === 1);
  // One it names and Kiln can't use, having no checkout, is in the question all the same.
  rewrite(named.replace("acme/returns-extra", "acme/returns-extra, billing"));
  await waitFor(() => merges().length === 3);
  expect(merges()).toContainEqual(["billing", undefined, false]);
  rewrite(named);
  await waitFor(() => merges().length === 2);
  // So do the phases that would start on a fallback, and the accounts once the build is chosen to follow the feedback (AC-PLAN-02, AC-ACCOUNTS-02).
  const forecast = vi.spyOn(engine as unknown as { forecastDecision(key: string): unknown }, "forecastDecision").mockImplementation(() => ({ choice: { agentId: "codex", model: "gpt-6.1-sol", modelName: "GPT-6.1 Sol" }, fallback: { used: true, limit: { agentId: "claude_code", label: "Weekly", percent: 97 }, threshold: 95 } }));
  const marks = vi.spyOn(engine, "fallbackThresholds", "get").mockReturnValue({ claude_code: 95, codex: 95, cursor: 95, antigravity: 95 });
  expect(buildSnapshot(engine).plan!.plannedPhases?.find(phase => phase.id === "1")?.model?.forecast).toMatchObject({ choice: { agent: "Codex" }, threshold: 95 });
  forecast.mockRestore(); marks.mockRestore();
  const nextWork = () => engine.accountsContext(engine.current?.phaseKey, false).next?.name;
  await waitFor(() => nextWork() === undefined);
  engine.record.requirements!.afterFinalFeedback = "build";
  expect(nextWork()).toBe("phase 1");
  delete engine.record.requirements!.afterFinalFeedback;
  writeFileSync(go("review"), "");
  await engine.settled();
  expect(engine.reviewStop).toBe("final");
  // The PRD's own figures, now that its phases are planned (Kiln Follow Your Run UI AC-SETTINGS-03).
  expect(buildSnapshot(engine).estimates.basis).toBe("remaining");
  // A Kiln opened again here names the plan's repositories too, from the plan (AC-SETTINGS-04).
  engine = h.reopen();
  // Until the reopened review checks origin, the saved names can be shown without a confirmed branch.
  await waitFor(() => engine.checkingRepositories === undefined && merges().length === 2);
  expect(merges()).toEqual(both);
  // The requirements' rows stay open here, since feedback runs on them.
  expect(saysNow()).toEqual({ final: "Waiting for you now", requirements: "open", refining: "open" });
  expect(buildSnapshot(engine).phases.find(phase => phase.id === "3")?.model).toMatchObject({ from: "changed", choice: { model: "sonnet" } });
  expect(engine.record.settings.phasesRun).toBeUndefined();
  let log = "";
  const context = { cwd: h.repository, env: h.env, stdout: { write: (text: string) => log += text }, stderr: { write: (text: string) => log += text } };
  const instance = join(h.stateDirectory, "instance.lock");
  const server = await startLocalServer({ engine, folderName: folder, featureName: folder, port: 0, token: engine.record.token });
  try {
    writeJsonAtomically(instance, { pid: process.pid, processStartTime: await processStartTime(process.pid), port: boundPort(server.address) });
    const token = async () => { log = ""; expect(await runKilnCommand(["status", dir, "--json"], context), log).toBe(0); return JSON.parse(log).status_token as string; };
    // Opened again, it reads the agents first: a reading that lands between the two commands makes the token stale.
    await waitFor(() => engine.buildRouteHold() === undefined);
    // And it checks both repositories, which Start the build waits for (Kiln Start the Build Repositories AC-HOLD-04).
    await waitFor(() => engine.checkingRepositories === undefined);
    log = "";
    expect(await runKilnCommand(["settings", dir, "--phases-run", "in-parallel", "--at-most", "3", "--only-if-status-matches", await token(), "--command-id", "final-in-parallel"], context), log).toBe(0);
    expect(engine.record.settings.phasesRun).toEqual({ max: 3 });
    // Before the build, the plan lists the phases it will run and what each waits for (Kiln Follow Your Run UI AC-PLAN-03).
    expect(buildSnapshot(engine).plan!.sections[1]!.rows.filter(row => row.kind === "phase").map(row => [row.title, row.waits])).toEqual([["Part 1", undefined], ["Part 2", undefined], ["Part 3", "After phase 1"]]);
    // The question that lets Kiln merge names the repository the plan names and the build hasn't set up yet, too (AC-SETTINGS-04).
    expect(merges()).toEqual(both);
    // Agreed to for that repository alone, it stands, and gives nothing for the other.
    expect(await engine.changeSettings({ earlyMerges: true, earlyMergeTargets: engine.mergeBranches().filter(one => !one.setUp).map(one => one.target!) })).toEqual({ ok: true });
    expect(engine.mergeBranches().map(one => [one.label, one.covered])).toEqual([["acme-shop", false], ["returns-extra", true]]);
    log = "";
    expect(await runKilnCommand(["start-build", dir, "--only-if-status-matches", await token(), "--command-id", "final-start-build"], context), log).toBe(0);
    // Neither of the first two depends on the other, so both start, each in its own workspace, before either finishes.
    await waitFor(() => engine.phasesInProgress().length === 2 && h.claudeCalls().length === 4, 60_000);
    expect(h.claudeCalls().slice(2).map(call => /phase-(\d)-part\.md/.exec(call.prompt)?.[1]).sort()).toEqual(["1", "2"]);
    // The finished stage and review still say how long they ran on their session pages (Kiln Follow Your Run UI AC-SESSION-01).
    expect(buildSnapshot(engine).plan!.sections[0]!.rows.map(row => [row.title, typeof row.timing?.runningMs])).toEqual([["phase-split", "number"], ["Final stakeholder review", "number"]]);
    expect(engine.record.phases["1"]?.parallel).toBeDefined();
    expect(engine.record.phases["2"]?.parallel).toBeDefined();
    expect(saysNow()).toEqual({ final: "Done", requirements: "Done", refining: "Done" });
    // Start the build set up the repository phase 3 changes too (Kiln Start the Build Repositories AC-SETUP-01), and its permission stands.
    expect(engine.mergeBranches().map(one => [one.label, one.target?.baseBranch, one.setUp, one.covered])).toEqual([["acme-shop", "develop", true, false], ["returns-extra", "develop", true, true]]);
    // Once the build starts, early merges go to the repositories set up by then; Merge automatically still reaches one the plan names later.
    createRepository(h.sandbox, "returns-later", createGithubOrigin(h.sandbox, "acme", "returns-later").url);
    git(h.sandbox, join(h.sandbox.root, "returns-later"), "push", "-q", "origin", "develop");
    engine.record.plan!.find(phase => phase.id === "3")!.repositories.push("acme/returns-later");
    (engine as unknown as { changed(): void }).changed();
    await waitFor(() => engine.mergeBranches().length === 3);
    expect(engine.mergeBranches().map(one => [one.label, one.target?.baseBranch, one.setUp, one.automaticOnly])).toEqual([["acme-shop", "develop", true, undefined], ["returns-extra", "develop", true, undefined], ["returns-later", "develop", false, true]]);
    // So a question that names it for early merges is refused.
    const automaticOnly = engine.mergeBranches().filter(one => one.automaticOnly).map(one => one.target!);
    expect(await engine.changeSettings({ earlyMerges: true, earlyMergeTargets: automaticOnly })).toMatchObject({ ok: false, reason: expect.stringContaining("changed since the question was shown") });
    // Merge automatically is asked about all three, so its Yes names all three (Kiln Start the Build Repositories AC-MERGE-02).
    const every = engine.mergeBranches().map(one => one.target!);
    expect(await engine.changeSettings({ autoMerge: true, autoMergeTargets: every.slice(0, 2) })).toMatchObject({ ok: false, status: 409 });
    expect(await engine.changeSettings({ autoMerge: true, autoMergeTargets: every })).toEqual({ ok: true });
  } finally {
    writeFileSync(go(1), ""); writeFileSync(go(2), "");
    rmSync(instance, { force: true }); await server.close();
    await engine.settled();
    rmSync(holds, { recursive: true, force: true });
  }
});

it("passes over a default name whose branch is merged, explains a taken name with unmerged work and offers the next free one, and keeps a typed name (AC-BEGIN-06, AC-BEGIN-07)", async () => {
  h = await createHarness({ sourceBrief: "# Brief: Count boxes\n", sessions: [{ actions: [{ result: "Waiting." }, { exit: 0 }] }] });
  // A reset before the draft leaves the branch Kiln cut, at the base, so the default name is taken by a branch with nothing the base lacks.
  const taken = h.engine.record.settings.featureBranch;
  git(h.sandbox, h.repository, "branch", taken);
  await h.engine.refreshStartPreview();
  expect(h.engine.startChoice.from).toBe("new");
  expect(h.engine.startPreview?.from).toBe("new");
  h.engine.checkBase();
  await waitFor(() => h.engine.record.settings.featureBranch === `${taken}-2`);
  expect(h.engine.fieldErrors.featureBranch).toBeUndefined();
  let settings = buildSnapshot(h.engine).settings;
  expect(settings.branchNote).toBe(`${taken} already exists, holding nothing develop doesn’t have, so Kiln picked the next free name.`);
  expect(buildSnapshot(h.engine).feature.location).toMatchObject({ kind: "source_material", on: "develop" });
  // A typed name taken by a branch with work develop lacks is held, described, and offered the next free name.
  const side = git(h.sandbox, h.repository, "commit-tree", "HEAD^{tree}", "-p", "HEAD", "-m", "Side work").trim();
  git(h.sandbox, h.repository, "branch", "feature/side", side);
  expect(await h.engine.changeSettings({ featureBranch: "feature/side" })).toMatchObject({ ok: true });
  const refused = await h.engine.start({});
  expect(refused).toMatchObject({ ok: false, fieldErrors: { featureBranch: expect.stringMatching(/^feature\/side already exists in this checkout, with 1 commit develop doesn’t have; the last, “Side work”, on .+\. Kiln won’t build on a branch it didn’t make/) } });
  settings = buildSnapshot(h.engine).settings;
  expect(settings.branchSuggestion).toBe("feature/side-2");
  expect(settings.branchNote).toBeUndefined();
  expect(h.engine.record.settings.featureBranch).toBe("feature/side");
  // A branch only on origin is described there.
  git(h.sandbox, h.repository, "push", "-q", "origin", `${side}:refs/heads/feature/remote`);
  expect(await h.engine.changeSettings({ featureBranch: "feature/remote" })).toMatchObject({ ok: true });
  expect(h.engine.fieldErrors.featureBranch).toMatch(/^feature\/remote already exists on origin, with 1 commit develop doesn’t have; .* If those commits belong to this work, merge them into develop and reopen; a new name is cut from develop\.$/);
  // The offered name stays, and Start cuts that branch from develop, not from the taken one.
  expect(await h.engine.changeSettings({ featureBranch: "feature/side-2" })).toMatchObject({ ok: true });
  await h.engine.refreshStartPreview();
  expect(h.engine.record.settings.featureBranch).toBe("feature/side-2");
  expect(h.engine.fieldErrors.featureBranch).toBeUndefined();
  expect(await h.engine.start({})).toMatchObject({ ok: true });
  await h.engine.settled();
  expect(git(h.sandbox, h.engine.worktreePath, "branch", "--show-current").trim()).toBe("feature/side-2");
  expect(git(h.sandbox, h.repository, "branch", "--contains", side)).not.toContain("feature/side-2");
  expect(buildSnapshot(h.engine).feature).toMatchObject({ branch: "feature/side-2" });
  expect(buildSnapshot(h.engine).feature.location?.on).toBeUndefined();
});

it("names the source material folder, or the initiative and planned PRD, in the header until the PRD's folder exists (AC-BEGIN-07)", async () => {
  const folder = "count-boxes";
  const dir = "docs/prds/" + folder;
  const report = { kilnReport: 1, ran: [{ skill: "refine", title: "refine" }], finished: true, next: { kind: "requirements", skill: "design", title: "design", reaches: ["design_ready"] }, milestones: [{ name: "prd_refined", by: "this_session" }], prdDirectory: dir };
  h = await createHarness({ sourceBrief: "# Brief: Count boxes\n", folder, sessions: [
    { actions: [{ write: { path: dir + "/" + folder + "-prd.md", content: PRD } }, { commit: "draft" }, { result: "```kiln-report\n" + JSON.stringify(report) + "\n```" }, { exit: 0 }] },
  ] });
  expect(buildSnapshot(h.engine).feature.location).toEqual({ kind: "source_material", folder: "source-material/count-boxes/", on: "develop" });
  // A planned PRD is named by its initiative and its directory, from the origin kiln run records for one.
  const origin = h.engine.record.origin!;
  commitFiles(h.sandbox, h.repository, "docs/initiatives/shifts", { "shifts-initiative-prds.md": "# Shifts Initiative PRDs\n\n| # | PRD | Depends on | Status |\n|---|---|---|---|\n| 1 | [Rotas](c.md#rotas) | None | planned |\n", "c.md": "## Rotas\n" });
  const planned = await inspectSource({ git: h.tools.git, env: h.env }, h.repository, "docs/initiatives/shifts/rotas");
  expect(planned).toHaveProperty("origin");
  h.engine.record.origin = (planned as { origin: typeof origin }).origin;
  expect(buildSnapshot(h.engine).feature.location).toEqual({ kind: "planned_prd", initiative: "docs/initiatives/shifts/", prd: "rotas", on: "develop" });
  h.engine.record.origin = origin;
  // Once the draft names the PRD's folder, the header names that folder.
  expect(await h.engine.start({})).toMatchObject({ ok: true });
  await h.engine.settled();
  expect(h.engine.record.prdDirectory).toBe(dir);
  const snapshot = buildSnapshot(h.engine);
  expect(snapshot.feature.location).toBeUndefined();
  expect(snapshot.feature.prdFolder).toBe(dir + "/");
  // The run goes by the PRD's title from then on, and one saved under its brief's name takes it when Kiln opens it.
  expect(snapshot.feature.name).toBe("Customer returns");
  expect(h.engine.record.featureName).toBe("Customer returns");
  h.engine.record.featureName = "Count boxes, in our words";
  writePrdRecord(h.stateDirectory, h.engine.record);
  const reopened = h.reopenFromDisk();
  expect(buildSnapshot(reopened).feature.name).toBe("Customer returns");
  const server = await startLocalServer({ engine: reopened, folderName: folder, featureName: "Count boxes", port: 0, token: reopened.record.token });
  try { expect(await (await fetch(server.address)).text()).toContain("<title>Customer returns · Kiln</title>"); }
  finally { await server.close(); }
  // A PRD whose heading is gone leaves the run the name it had.
  writeFileSync(join(reopened.worktreePath, dir, `${folder}-prd.md`), "No heading.\n");
  reopened.record.featureName = "Count boxes, in our words";
  writePrdRecord(h.stateDirectory, reopened.record);
  expect(buildSnapshot(h.reopenFromDisk()).feature.name).toBe("Count boxes, in our words");
});

it("keeps the planned Preflight row at a final review with every phase closed, and with no phase plan (Kiln Follow Your Run UI AC-PLAN-01)", async () => {
  const folder = "count-boxes";
  const dir = "docs/prds/" + folder;
  const phase = "phase-1-return-intake.md";
  const report = (milestones: string[]) => ({ result: "```kiln-report\n" + JSON.stringify({ kilnReport: 1, ran: [{ skill: "phase-split", title: "Phase plan" }], finished: true, next: { kind: "build", skill: "build", title: "build", reaches: [] },
    milestones: milestones.map(name => ({ name, by: "this_session" })), prdDirectory: dir }) + "\n```" });
  h = await createHarness({ sourceBrief: "# Count boxes\n", folder, preflight: true, auditCycles: true, sessions: [
    { actions: [{ write: { path: `${dir}/${folder}-prd.md`, content: PRD } }, { write: { path: `${dir}/technical-design.md`, content: DESIGN } }, { write: { path: `${dir}/${phase}`, content: PHASES[phase]! } }, { write: { path: `${dir}/${folder}-stakeholder-review.html`, content: "<h1>Final</h1>" } }, { commit: "requirements" },
      report(["prd_refined", "design_ready", "requirements_finished", "review_made"]), { exit: 0 }] },
  ] });
  const hosted = createGithubOrigin(h.sandbox, "acme", "acme-shop");
  git(h.sandbox, h.origin, "push", "-q", "--mirror", hosted.bare);
  git(h.sandbox, h.repository, "remote", "set-url", "origin", hosted.url);
  h.env.GIT_SSH_COMMAND = h.sandbox.env.GIT_SSH_COMMAND;
  await h.engine.refreshAgents();
  expect(await h.engine.start()).toMatchObject({ ok: true });
  await h.engine.settled();
  expect(h.engine.reviewStop).toBe("final");
  const above = async () => {
    expect(await h.engine.checkStartAgain()).toMatchObject({ ok: true });
    const view = buildSnapshot(h.engine);
    return [view.preflight?.planned?.before, view.plan!.sections[1]!.rows.filter(row => row.kind === "preflight").map(row => row.pill)];
  };
  expect(await above()).toEqual(["1", ["Planned"]]);
  const file = join(h.engine.worktreePath, dir, phase);
  writeFileSync(file, readFileSync(file, "utf8").replace("\n", "\n\n**Closed:** 2026-12-01\n"));
  git(h.sandbox, h.engine.worktreePath, "commit", "-qam", "close phase 1 by hand");
  expect(await above()).toEqual(["planned-delivery-audit", ["Planned"]]);
  git(h.sandbox, h.engine.worktreePath, "rm", "-q", file);
  git(h.sandbox, h.engine.worktreePath, "commit", "-qm", "drop the phase plan");
  expect(await above()).toEqual(["build", ["Planned"]]);
});
