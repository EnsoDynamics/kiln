// A PRD started by hand (Kiln Requirements Stages AC-BEGIN-04, AC-BEGIN-08): `kiln run` on a PRD
// directory with no phase documents shows where it stands, preselects the unmerged branch that
// holds it, continues there from where it stands, and refuses while a method run is part-way through.

import { EventEmitter } from "node:events";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, renameSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { delimiter, dirname, join } from "node:path";
import { afterEach, beforeEach, expect, it, onTestFinished } from "vitest";
import { agentsHoldStart } from "../../view/src/lib/documents-found.js";
import { launchChrome } from "../test-support/headless-chrome.js";
import { tabRows } from "../test-support/tab-rows.js";
import { openTab } from "../test-support/prd-page.js";
import { runKilnCommand } from "../kiln-command.js";
import { buildSnapshot, type Snapshot } from "../engine/snapshot.js";
import { startCard } from "../engine/start-card.js";
import { PLAN_READ_KEY } from "../engine/activity-models.js";
import { createHarness, landingSession, waitFor, type Harness } from "../test-support/engine-harness.js";
import { DESIGN, PHASES, PRD } from "../test-support/fixture-documents.js";
import { commitFiles, createGithubOrigin, createRepository, createSandbox, git, type Sandbox } from "../test-support/git-repositories.js";
import { reservePortRange } from "../test-support/os-ports.js";
import { asRecordedBeforeQuestions } from "../test-support/recorded-prompts.js";
import { branchesHolding, documentsStand, partWayProblems } from "./branches.js";
import { prdStateDirectory, stateRoot } from "../state/state-files.js";
import { readPlanForHome } from "../home/home-plan.js";
import { writeModelDefaults, writeSettings } from "../test-support/model-choices.js";
import { codexWorkFixture } from "../test-support/codex-work-fixture.js";
import { readPlanFile } from "./plan.js";

let h: Harness | undefined;
let sandbox: Sandbox | undefined;
let ports = "";
beforeEach(async () => { ports = await reservePortRange(); });
afterEach(async () => { await h?.cleanup(); h = undefined; await sandbox?.cleanup(); sandbox = undefined; });

const dir = "docs/prds/customer-returns";
const prdFile = `${dir}/customer-returns-prd.md`;
const report = (ran: string, next: string, milestones: string[], messages: string[] = []) => ({ result: "```kiln-report\n" + JSON.stringify({
  kilnReport: 1, ran: ran ? [{ skill: ran, title: ran }] : [], finished: true,
  next: { kind: "requirements", skill: next, title: next, reaches: [] }, milestones: milestones.map(name => ({ name, by: "earlier" })), prdDirectory: dir,
  ...(messages.length ? { messages: messages.map(id => ({ id, outcome: "worked_in" })) } : {}),
}) + "\n```" });

function kilnEnv(harness: Harness): NodeJS.ProcessEnv {
  const env = Object.fromEntries(Object.entries(harness.env).filter(([key]) => key.toUpperCase() !== "PATH"));
  return { ...env, PATH: [join(harness.sandbox.root, "bin"), harness.env.PATH ?? ""].join(delimiter), KILN_NO_BROWSER: "1", KILN_PORT_RANGE: ports };
}

/** An origin on GitHub, as the start checks require, holding everything the harness pushed. */
function hostOnGithub(harness: Harness): string {
  const hosted = createGithubOrigin(harness.sandbox, "acme", "acme-shop");
  git(harness.sandbox, harness.origin, "push", "-q", "--mirror", hosted.bare);
  git(harness.sandbox, harness.repository, "remote", "set-url", "origin", hosted.url);
  harness.env.GIT_SSH_COMMAND = harness.sandbox.env.GIT_SSH_COMMAND;
  return hosted.bare;
}

function installMethod(harness: Harness): void {
  const skill = join(harness.sandbox.root, "claude-config", "skills", "using-the-enso-method");
  mkdirSync(skill, { recursive: true });
  writeFileSync(join(skill, "SKILL.md"), "---\nname: using-the-enso-method\n---\n# Test method\n");
}

interface RunPage {
  address: string;
  snapshot(): Promise<Snapshot>;
  post(path: string, body?: unknown): Promise<{ status: number; body: Record<string, unknown> }>;
}

/** Submit the preview once the requirements screen would enable Start. */
async function startRequirements(page: RunPage) {
  let previewId: string | undefined;
  await waitFor(async () => {
    const snapshot = await page.snapshot();
    const { requirements, settings } = snapshot;
    previewId = requirements?.start?.previewId;
    return !!previewId && settings.baseCheck === "ok" && !agentsHoldStart(snapshot) &&
      !settings.startBlockedBy && !Object.values(settings.fieldErrors).some(Boolean);
  });
  const result = await page.post("/api/start", { previewId });
  expect(result.status, JSON.stringify(result.body)).toBe(200);
}

/** `kiln run <args>` until `until` holds for its output, then `whileRunning` against its page, then Ctrl+C. */
async function kilnRun(harness: Harness, args: string[], whileRunning?: (page: RunPage) => Promise<void>) {
  let out = "";
  let address = "";
  const opened: string[] = [];
  const signals = new EventEmitter();
  const done = runKilnCommand(["run", ...args], {
    cwd: harness.repository, env: kilnEnv(harness), signals,
    stdout: { write: (text: string) => (out += text) }, stderr: { write: (text: string) => (out += text) },
    openBrowser: async (url) => {
      opened.push(url);
      address ||= url;
      return { kind: "opened" as const };
    },
  });
  let code: number | undefined;
  void done.then(c => (code = c));
  try {
    await waitFor(() => !!address || code !== undefined, 40_000);
    if (address && whileRunning) {
      const origin = new URL(address).origin;
      const token = JSON.parse(await (await import("node:fs/promises")).readFile(join(prdStateDirectory(stateRoot(harness.env), harness.repository, "acme-shop", args[0]!), "prd.json"), "utf8")).token as string;
      // An open page: its event stream runs the field checks and reads Start from, as the browser's does.
      const stream = new AbortController();
      const events = await fetch(`${origin}/api/events?token=${token}`, { signal: stream.signal });
      expect(events.status).toBe(200);
      expect((await events.body!.getReader().read()).done).toBe(false);
      try { await whileRunning({
        address,
        snapshot: async () => (await (await fetch(`${origin}/api/snapshot`, { headers: { "X-Kiln-Token": token } })).json()) as Snapshot,
        post: async (path, body = {}) => {
          const response = await fetch(`${origin}${path}`, { method: "POST", headers: { "X-Kiln-Token": token, Origin: origin, "Content-Type": "application/json" }, body: JSON.stringify(body) });
          return { status: response.status, body: (await response.json()) as Record<string, unknown> };
        },
      }); } finally { stream.abort(); }
    }
  } finally {
    if (code === undefined) signals.emit("SIGINT");
    code = await done;
  }
  return { code, out, address, opened };
}

async function checkSelectedBranch(address: string, branch: string) {
  const chrome = await launchChrome();
  try {
    const screen = await chrome.open(address);
    await openTab(screen, "settings");
    expect(await screen.evaluate<string>(`document.querySelector('[data-setting=branch] [aria-label="Work on"] [aria-pressed=true]')?.textContent.trim()`)).toBe("A branch that exists");
    expect(await screen.evaluate<string>("document.querySelector('[data-setting=branch] select[id$=-branch]')?.value")).toBe(branch);
  } finally { await chrome.close(); }
}

it("opens the early review for a PRD already refined by hand before any more work (AC-PLAN-08)", async () => {
  h = await createHarness({ files: { "customer-returns-prd.md": PRD + "\nRefined by hand.\n" }, sessions: [
    { actions: [report("", "technical-design-writing-standards", ["prd_refined"]), { exit: 0 }] },
    { actions: [
      { write: { path: `${dir}/customer-returns-stakeholder-review.html`, content: "<h1>Early review</h1>" } },
      { commit: "stakeholder review" },
      { result: '```kiln-report\n{"kilnReport":1,"ran":[{"skill":"stakeholder-review-package","title":"Stakeholder review"}],"finished":true}\n```' },
      { exit: 0 },
    ] },
  ] });
  installMethod(h);
  hostOnGithub(h);
  const run = await kilnRun(h, [dir], async page => {
    await startRequirements(page);
    await waitFor(async () => (await page.snapshot()).feature.state === "early_review");
    expect(h!.claudeCalls()).toHaveLength(2);
    const [first, second] = h!.claudeCalls();
    expect(first!.prompt).toContain("Use the installed using-the-enso-method skill at ");
    expect(first!.prompt).toContain("Determine where this work stands and run exactly its next requirements stage.");
    expect(first!.prompt).toContain("run nothing and report where it stands");
    expect(first!.prompt).toContain(dir);
    expect(second!.prompt).toContain("Make or refresh the stakeholder review");
    expect(git(h!.sandbox, first!.cwd, "log", "--format=%s", "develop..HEAD").trim()).toBe("stakeholder review");
    expect(readFileSync(join(first!.cwd, prdFile), "utf8")).toBe(PRD + "\nRefined by hand.\n");
  });
  expect(run.opened).toEqual([run.address, new URL("/customer-returns/stakeholder-review", run.address).href]);
});

it("replays a recorded first-stage request and refinement from a hand-drafted PRD (AC-BEGIN-04)", async () => {
  const proof = JSON.parse(readFileSync(new URL("../../test/fixtures/requirements-started-by-hand.json", import.meta.url), "utf8")) as {
    prompt: string; draft: string; refinedPrd: string; invokedSkills: string[]; report: { prdDirectory: string };
  };
  const directory = "docs/prds/count-cards";
  const document = directory + "/count-cards-prd.md";
  const branch = "prd/count-cards";
  h = await createHarness({ files: { "customer-returns-prd.md": PRD }, sessions: [] });
  installMethod(h);
  const origin = hostOnGithub(h);
  git(h.sandbox, h.repository, "switch", "-qc", branch);
  commitFiles(h.sandbox, h.repository, directory, { "count-cards-prd.md": proof.draft });
  git(h.sandbox, h.repository, "push", "-qu", "origin", branch);
  git(h.sandbox, h.repository, "switch", "-q", "develop");
  const matched = join(h.sandbox.root, "matched-recorded-request");
  writeFileSync(h.scenarioPath, JSON.stringify({ sessions: [
    { actions: [{ waitForFile: matched }, ...proof.invokedSkills.map(skill => ({ skill })),
      { write: { path: document, content: proof.refinedPrd } }, { commit: "refine the hand draft" },
      { result: "```kiln-report\n" + JSON.stringify(proof.report) + "\n```" }, { exit: 0 }] },
    { actions: [{ write: { path: directory + "/count-cards-stakeholder-review.html", content: "<h1>Review</h1>" } }, { commit: "review" },
      { result: '```kiln-report\n{"kilnReport":1,"ran":[{"skill":"stakeholder-review-package","title":"Review"}],"finished":true}\n```' }, { exit: 0 }] },
  ] }));
  await kilnRun(h, [directory], async page => {
    await startRequirements(page);
    await waitFor(() => h!.claudeCalls().length === 1);
    const [first] = h!.claudeCalls();
    // Only replay the provider's response for the actual prompt, documents and branch it saw.
    const entry = realpathSync(join(h!.sandbox.root, "claude-config", "skills", "using-the-enso-method", "SKILL.md"));
    try {
      expect(asRecordedBeforeQuestions(first!.prompt).trim()).toBe(proof.prompt.replace("{entrySkill}", entry).replace("{worktree}", first!.cwd).trim());
      expect(git(h!.sandbox, first!.cwd, "branch", "--show-current").trim()).toBe(branch);
      expect(git(h!.sandbox, first!.cwd, "show", "HEAD:" + document)).toBe(proof.draft);
      expect(proof.invokedSkills[0]).toBe("enso-method:autonomous-prd-refinement");
      expect(proof.invokedSkills).not.toContain("enso-method:prd-writing-standards");
    } finally { writeFileSync(matched, ""); }
    await waitFor(async () => (await page.snapshot()).feature.state === "early_review");
    expect(h!.claudeCalls()).toHaveLength(2);
    expect(h!.claudeCalls()[1]!.prompt).toContain("Make or refresh the stakeholder review");
    expect(git(h!.sandbox, origin, "show", branch + ":" + document)).toBe(proof.refinedPrd);
  });
});

it("goes directly to the next stage when design work already began (AC-PLAN-08)", async () => {
  h = await createHarness({ files: { "customer-returns-prd.md": PRD, "technical-design.md": DESIGN }, sessions: [
    { actions: [report("autonomous-design-refinement", "phase-split", ["prd_refined", "design_ready"]), { exit: 0 }] },
    { actions: [{ result: "Not finished." }, { exit: 0 }] },
  ] });
  installMethod(h);
  hostOnGithub(h);
  const run = await kilnRun(h, [dir], async page => {
    await startRequirements(page);
    await waitFor(() => h!.claudeCalls().length === 2);
    expect(h!.claudeCalls()[1]!.prompt).toContain("run exactly its next requirements stage");
    const snapshot = await page.snapshot();
    expect(snapshot.requirements?.review).toBeUndefined();
    // The model list may resolve the alias while this test observes the running stage.
    expect(snapshot.requirements?.rows.find(row => row.key === "phase-split#1")?.model?.choice)
      .toMatchObject({ model: expect.stringMatching(/^(fable|claude-fable-5-1)$/) });
  });
  expect(run.opened).toEqual([run.address]);
});

it("reopens the same running requirements stage after Ctrl+C (AC-STAGE-04)", async () => {
  h = await createHarness({ files: { "customer-returns-prd.md": PRD }, sessions: [] });
  installMethod(h);
  hostOnGithub(h);
  const running = join(h.sandbox.root, "stage-running");
  writeFileSync(h.scenarioPath, JSON.stringify({ sessions: [
    { actions: [{ text: "Refining." }, { touch: running }, { waitForFile: join(h.sandbox.root, "stage-never-finishes") }] },
    { actions: [{ result: "Resumed the refinement." }, { exit: 0 }] },
  ] }));
  await kilnRun(h, [dir], async page => {
    await startRequirements(page);
    await waitFor(() => existsSync(running));
  });
  const first = h.claudeCalls()[0]!;
  const firstId = first.args[first.args.indexOf("--session-id") + 1];
  expect(first.args).toContain("--session-id");
  const resumed = await kilnRun(h, [dir, "--resume"], async page => {
    await waitFor(() => h!.claudeCalls().length === 2);
    await waitFor(async () => (await page.snapshot()).feature.state === "needs_you");
    const [row] = (await page.snapshot()).requirements!.rows;
    expect(row).toMatchObject({ state: "needs_you", key: "kiln:next" });
  });
  expect(resumed.address).toMatch(/\/customer-returns\/?$/);
  const args = h.claudeCalls()[1]!.args;
  expect(args).toContain("--resume");
  expect(args[args.indexOf("--resume") + 1]).toBe(firstId);
});

it("shows where a PRD started by hand stands, selects the unmerged branch holding it, and continues there from where it stands (AC-BEGIN-04, AC-BEGIN-08)", async () => {
  h = await createHarness({ files: { "customer-returns-prd.md": PRD }, sessions: [
    // The first session finds the PRD written and runs its refinement; Kiln then holds at the early review.
    { actions: [{ write: { path: prdFile, content: PRD + "\nRefined.\n" } }, { commit: "refine the PRD" }, report("autonomous-prd-refinement", "technical-design-writing-standards", ["prd_refined"]), { exit: 0 }] },
    { actions: [{ write: { path: `${dir}/customer-returns-stakeholder-review.html`, content: "<h1>Review</h1>" } }, { commit: "review" }, { result: "```kiln-report\n" + JSON.stringify({ kilnReport: 1, ran: [{ skill: "stakeholder-review-package", title: "Review" }], finished: true }) + "\n```" }, { exit: 0 }] },
  ] });
  installMethod(h);
  const bare = hostOnGithub(h);
  // The method made prd/customer-returns for the PRD and amended it there, unmerged.
  git(h.sandbox, h.repository, "switch", "-q", "-c", "prd/customer-returns");
  writeFileSync(join(h.repository, prdFile), PRD + "\nAmended by hand.\n");
  git(h.sandbox, h.repository, "commit", "-qam", "amend the PRD");
  git(h.sandbox, h.repository, "push", "-q", "-u", "origin", "prd/customer-returns");
  git(h.sandbox, h.repository, "switch", "-q", "develop");

  const { out } = await kilnRun(h, [dir], async (page) => {
    await waitFor(async () => (await page.snapshot()).requirements?.start !== undefined);
    const before = await page.snapshot();
    expect(before.feature.state).toBe("not_started");
    expect(before.requirements?.standsAt).toBe("PRD written, no technical design yet");
    expect(before.requirements?.origin).toMatchObject({ kind: "prd", path: dir });
    expect(before.requirements?.start).toMatchObject({ from: "existing", holds: "prd/customer-returns" });
    expect(before.settings.featureBranch).toBe("prd/customer-returns");
    // No plan yet: the first session runs as the Next stage row.
    expect(before.requirements?.rows[0]).toMatchObject({ key: "kiln:next", state: "next" });
    await waitFor(async () => (await page.snapshot()).settings.baseCheck === "ok", 20_000);
    const started = await page.post("/api/start", { previewId: (await page.snapshot()).requirements!.start!.previewId });
    expect(started.status, JSON.stringify(started.body)).toBe(200);
    await waitFor(async () => (await page.snapshot()).feature.state === "early_review", 30_000);
    // The tabs' rows are those every other start has, before and after it (Kiln Follow Your Run UI AC-SAME-01).
    const finished = await createHarness({ sessions: [] });
    // Whether the machine is in the cloud decides that one row, and only this run reads the real one.
    const rows = (snapshot: Parameters<typeof tabRows>[0]) => tabRows(snapshot).filter(row => !row.startsWith("settings keep_awake"));
    try { const same = rows(buildSnapshot(finished.engine)); expect([rows(before), rows(await page.snapshot())]).toEqual([same, same]); } finally { await finished.cleanup(); }
  });
  expect(out).toContain("started by hand: PRD written, no technical design yet, on prd/customer-returns");
  const calls = h.claudeCalls();
  expect(calls).toHaveLength(2);
  // The first session was pointed at the PRD directory and finds where it stands; it ran in the branch's worktree.
  expect(calls[0]!.prompt).toContain(dir);
  expect(git(h.sandbox, calls[0]!.cwd, "branch", "--show-current").trim()).toBe("prd/customer-returns");
  // Kiln added its commits to the person's branch and pushed them, never rewriting it.
  const tip = git(h.sandbox, calls[0]!.cwd, "rev-parse", "HEAD").trim();
  expect(git(h.sandbox, bare, "rev-parse", "prd/customer-returns").trim()).toBe(tip);
  expect(git(h.sandbox, calls[0]!.cwd, "log", "--format=%s", "-3").trim().split("\n")).toEqual(["review", "refine the PRD", "amend the PRD"]);
});

it("checks the Next stage row at Start for a PRD started by hand whose plan is known (AC-BEGIN-04)", async () => {
  const plan = "```kiln-plan\n" + JSON.stringify({ kilnPlan: 1, stages: [{ skill: "prd-writing-standards", title: "Write the PRD", reaches: [] }, { skill: "autonomous-prd-refinement", title: "Refine the PRD", reaches: ["prd_refined"] }, { skill: "phase-split", title: "Phase plan", reaches: ["requirements_finished"] }], reviewSkill: { skill: "stakeholder-review-package", title: "Stakeholder review" } }) + "\n```";
  h = await createHarness({ files: { "customer-returns-prd.md": PRD }, planSessions: [{ actions: [{ result: plan }, { exit: 0 }] }], sessions: [] });
  installMethod(h);
  hostOnGithub(h);
  // The plan is already known on this computer, read when the home screen opened.
  expect((await readPlanForHome({ repository: h.repository, tools: { claude: h.tools.claude }, env: h.env, homeState: mkdtempSync(join(h.sandbox.root, "home-")), signal: new AbortController().signal })).outcome).toBe("read");
  // Then the Requirements stages row is set to a family this account's model list doesn't offer, which every row resolves to.
  writeModelDefaults(h.env, { requirements: { first: { agentId: "claude_code", family: "mythos", effort: "high" } } });
  await kilnRun(h, [dir], async (page) => {
    // Start names the row's model only once Kiln has read the account's model list; until then it says it is still reading it.
    await waitFor(async () => { const now = await page.snapshot(); return now.requirements?.start?.previewId !== undefined && now.requirements.plan.readAt !== undefined && now.agents.every(agent => !agent.pending); }, 30_000);
    const before = await page.snapshot();
    expect(before.requirements!.rows[0]).toMatchObject({ key: "kiln:next", title: "Next stage" });
    expect(before.requirements!.rows.map(row => row.skill)).toContain("phase-split");
    // Where the PRD stands isn't known until the first report, so no stage is called done yet (Kiln Follow Your Run UI AC-PLAN-01).
    expect(before.plan!.sections[0]!.rows.filter(row => row.doneBefore)).toEqual([]);
    // The first session runs on the Next stage row, so Start names that row, not the first planned stage after it.
    const refused = await page.post("/api/start", { previewId: before.requirements!.start!.previewId });
    expect(refused.status).not.toBe(200);
    expect(String(refused.body.reason)).toContain("Claude Code doesn't offer Mythos on this account.");
    expect(String(refused.body.reason)).toMatch(/^The next requirements stage runs on /);
  });
});

it("won't start a PRD begun by hand from a base that holds another copy of it, or none (Kiln Follow Your Run UI AC-START-03, AC-START-07)", async () => {
  h = await createHarness({ files: { "customer-returns-prd.md": PRD }, sessions: [] });
  installMethod(h);
  const { repository } = h;
  const branch = (name: string, change: () => void) => { git(h!.sandbox, repository, "switch", "-q", "-c", name, "develop"); change(); git(h!.sandbox, repository, "push", "-q", "origin", name); git(h!.sandbox, repository, "switch", "-q", "develop"); };
  branch("older", () => commitFiles(h!.sandbox, repository, dir, { "customer-returns-prd.md": PRD.replace("Customer", "Old") + "\nAn earlier draft.\n" }));
  branch("bare", () => { git(h!.sandbox, repository, "rm", "-rq", dir); git(h!.sandbox, repository, "commit", "-qm", "chore: drop the PRD"); });
  branch("release", () => commitFiles(h!.sandbox, repository, "notes", { "release.txt": "release\n" }));
  hostOnGithub(h);
  await kilnRun(h, [dir], async (page) => {
    await waitFor(async () => (await page.snapshot()).settings.baseCheck === "ok", 30_000);
    const holdOn = async (baseBranch: string) => {
      expect((await page.post("/api/settings", { start: { from: "new", bringUpToDate: true }, baseBranch })).status).toBe(200);
      await waitFor(async () => { const { settings } = await page.snapshot(); return settings.baseBranch === baseBranch && settings.baseCheck !== undefined && settings.baseCheck !== "checking"; });
      const { settings, requirements } = await page.snapshot();
      // The page goes on naming the branch it read the PRD from.
      expect(requirements!.sourceBranch).toBe("develop");
      return settings.fieldErrors.baseBranch;
    };
    expect(await holdOn("older")).toBe(`${dir} on older isn’t the copy on develop. Bring older up to date with develop.`);
    const refused = await page.post("/api/start", { previewId: (await page.snapshot()).requirements!.start!.previewId });
    expect([refused.status >= 400, JSON.stringify(refused.body).includes("on older isn’t the copy on develop")]).toEqual([true, true]);
    expect(await holdOn("bare")).toBe(`bare doesn’t have ${dir}. Bring it up to date with develop.`);
    expect(await holdOn("release")).toBeUndefined();
  });
});

it("lists the stages finished by hand as done before Kiln, from finished documents and from a PRD whose design had begun (Kiln Follow Your Run UI AC-START-02, AC-PLAN-01)", async () => {
  const stages = [["prd-writing-standards", "Write the PRD"], ["autonomous-prd-refinement", "Refine the PRD", "prd_refined"], ["technical-design-overview", "Design overview"], ["autonomous-design-refinement", "Refine the design", "design_ready"], ["technical-design-overview", "Design overview, refined"], ["phase-split", "Phase plan", "requirements_finished"]];
  const plan = "```kiln-plan\n" + JSON.stringify({ kilnPlan: 1, stages: stages.map(([skill, title, reaches]) => ({ skill, title, reaches: reaches ? [reaches] : [] })), reviewSkill: { skill: "stakeholder-review-package", title: "Stakeholder review" } }) + "\n```";
  h = await createHarness({ planSessions: [{ actions: [{ result: plan }, { exit: 0 }] }], sessions: [{ actions: [{ result: "Not finished." }, { exit: 0 }] }, { actions: [report("technical-design-overview", "phase-split", ["prd_refined", "design_ready"]), { exit: 0 }] }, { actions: [{ result: "Not finished." }, { exit: 0 }] },
    { actions: [report("", "autonomous-design-refinement", ["prd_refined"], ["m-1"]), { exit: 0 }] }, { actions: [{ result: "Not finished." }, { exit: 0 }] }] });
  installMethod(h);
  hostOnGithub(h);
  // No plan is saved on this computer yet: finished documents show the one row, and no session is started to read a plan.
  await h.engine.readFinishedRequirementsPlan();
  expect(buildSnapshot(h.engine).plan!.sections[0]!.rows.map(row => [row.title, row.pill, row.doneBefore])).toEqual([["Requirements", "Done before Kiln", true]]);
  expect(h.planReadCalls()).toEqual([]);
  expect((await readPlanForHome({ repository: h.repository, tools: { claude: h.tools.claude }, env: h.env, homeState: mkdtempSync(join(h.sandbox.root, "home-")), signal: new AbortController().signal })).outcome).toBe("read");

  const finished = await h.engineFor("count-crates");
  await finished.readFinishedRequirementsPlan();
  const listed = () => buildSnapshot(finished).plan!.sections[0]!.rows.map(row => [row.title, row.doneBefore]);
  const all = [["Write the PRD", true], ["Refine the PRD", true], ["Early stakeholder review", true], ["Design overview", true], ["Refine the design", true], ["Design overview, refined", true], ["Phase plan", true], ["Final stakeholder review", true]];
  expect(listed()).toEqual(all);
  // The page that was open before that plan was read lists them too, without being opened again.
  await waitFor(() => buildSnapshot(h!.engine).plan!.sections[0]!.rows.length > 1);
  expect(buildSnapshot(h.engine).plan!.sections[0]!.rows.map(row => [row.title, row.doneBefore])).toEqual(all);
  expect(buildSnapshot(finished).journey).toMatchObject({ fill: 0.25 });
  expect(finished.record.requirementsBefore).toBeUndefined();
  // Start saves the list with the run, so it reads the same however the method changes later.
  const again = h.reopen();
  await again.readFinishedRequirementsPlan();
  await waitFor(() => again.installedAgents().every(id => !again.readers[id].state.pending));
  const started = await again.start({ refinementConfirmed: true });
  expect(started.ok, JSON.stringify(started)).toBe(true);
  expect(again.record.requirementsBefore?.map(row => row.title)).toEqual(all.map(([title]) => title));
  expect(buildSnapshot(again).plan!.sections[0]!.rows.map(row => [row.title, row.doneBefore])).toEqual(all);
  await again.settled();
  const before = h.claudeCalls().length;

  // The PRD whose design had begun: the first report says where it stood, so what came before it was done by hand.
  commitFiles(h.sandbox, h.repository, "docs/prds/count-cards", { "count-cards-prd.md": PRD, "technical-design.md": DESIGN });
  git(h.sandbox, h.repository, "push", "-q", "origin", "develop");
  // The plan lists the design overview twice: Kiln ran the second one, which phase planning follows.
  const cards = async (page: RunPage) => (await page.snapshot()).plan!.sections[0]!.rows.slice(0, 6).map(row => [row.title, row.pill, row.doneBefore ?? false]);
  const split = [["Write the PRD", "Done before Kiln", true], ["Refine the PRD", "Done before Kiln", true], ["Early stakeholder review", "Done before Kiln", true],
    ["Design overview", "Done before Kiln", true], ["Refine the design", "Done before Kiln", true], ["technical-design-overview", "Done", false]];
  await kilnRun(h, ["docs/prds/count-cards"], async page => {
    await startRequirements(page);
    await waitFor(() => h!.claudeCalls().length === before + 2);
    expect(await cards(page)).toEqual(split);
  });
  // The same when the plan is read only after that report: the stage that ran is the second overview then too.
  const cardsSaved = join(prdStateDirectory(stateRoot(h.env), h.repository, "acme-shop", "docs/prds/count-cards"), "prd.json");
  const unread = JSON.parse(readFileSync(cardsSaved, "utf8"));
  const overview = unread.requirements.stages.find((stage: { ran: { skill: string }[] }) => stage.ran[0]?.skill === "technical-design-overview");
  expect(overview.key).toBe("technical-design-overview#2");
  overview.key = "technical-design-overview#1";
  delete unread.requirements.planFingerprint;
  delete unread.requirementsBefore;
  writeFileSync(cardsSaved, JSON.stringify(unread));
  await kilnRun(h, ["docs/prds/count-cards"], async page => {
    await waitFor(async () => (await page.snapshot()).plan!.sections[0]!.rows.length > 3);
    expect(await cards(page)).toEqual(split);
  });

  // The same when the first session worked in feedback, sent before a stage's session began, and ran no stage.
  const sofar = h.claudeCalls().length;
  commitFiles(h.sandbox, h.repository, "docs/prds/count-labels", { "count-labels-prd.md": PRD });
  git(h.sandbox, h.repository, "push", "-q", "origin", "develop");
  // The design isn't pushed yet. The start goes from the local commit, so that is where the page says the PRD stands (AC-START-04).
  commitFiles(h.sandbox, h.repository, "docs/prds/count-labels", { "technical-design.md": DESIGN });
  await kilnRun(h, ["docs/prds/count-labels"], async page => {
    await waitFor(async () => (await page.snapshot()).requirements?.start !== undefined);
    // A technical design written by hand is past the early review, so the start card and the plan promise only the final one (AC-START-04, AC-PLAN-04).
    const before = await page.snapshot();
    expect(before.requirements!.designWritten).toBe(true);
    expect(before.settingsRows.rows.find(row => row.key === "early_review")).toMatchObject({ canChange: false, reason: "Done before Kiln" });
    expect(JSON.stringify(startCard(before))).toContain("Waits for you at the final stakeholder review and the final pull request");
  });
  const saved = join(prdStateDirectory(stateRoot(h.env), h.repository, "acme-shop", "docs/prds/count-labels"), "prd.json");
  const written = JSON.parse(readFileSync(saved, "utf8"));
  written.requirements.feedback = [{ id: "m-1", text: "Labels are in English.", at: new Date().toISOString(), state: "waiting" }];
  writeFileSync(saved, JSON.stringify(written));
  await kilnRun(h, ["docs/prds/count-labels"], async page => {
    await startRequirements(page);
    await waitFor(() => h!.claudeCalls().length === sofar + 2);
    const { plan: running } = await page.snapshot();
    expect(running!.sections[0]!.rows.slice(0, 5).map(row => [row.title, row.doneBefore ?? false])).toEqual([["Write the PRD", true], ["Refine the PRD", true], ["Early stakeholder review", true], ["Design overview", true], ["Refine the design", false]]);
  });
  // The same when that feedback finished before any plan was read: the plan, once read, marks what came before the stage that comes next.
  const late = JSON.parse(readFileSync(saved, "utf8"));
  const stageRuns = late.requirements.stages.filter((stage: { task: string }) => stage.task === "stage");
  late.requirements.stages = late.requirements.stages.filter((stage: { task: string }) => stage.task === "feedback");
  for (const stage of stageRuns) delete late.phases[`req-${stage.activityId}`];
  delete late.requirements.planFingerprint;
  delete late.requirementsBefore;
  writeFileSync(saved, JSON.stringify(late));
  await kilnRun(h, ["docs/prds/count-labels"], async page => {
    await waitFor(async () => (await page.snapshot()).plan!.sections[0]!.rows.length > 1);
    const { plan: read } = await page.snapshot();
    expect(read!.sections[0]!.rows.slice(0, 5).map(row => [row.title, row.doneBefore ?? false])).toEqual([["Write the PRD", true], ["Refine the PRD", true], ["Early stakeholder review", true], ["Design overview", true], ["Refine the design", false]]);
  });
});

it("lists the method's stages for finished documents when the only plan saved was read on a fallback agent (Kiln Follow Your Run UI AC-PLAN-01)", async () => {
  h = await createHarness({ sessions: [] });
  installMethod(h);
  // Codex is installed beside Claude Code with a copy of the method of its own, and is the one fallback.
  const codex = codexWorkFixture();
  onTestFinished(() => codex.sandbox.cleanup());
  codex.configureEnvironment(h.env);
  const skill = join(codex.home, "skills", "using-the-enso-method", "SKILL.md");
  mkdirSync(dirname(skill), { recursive: true });
  writeFileSync(skill, "---\nname: using-the-enso-method\n---\n# Codex's copy\n");
  const plan = "```kiln-plan\n" + JSON.stringify({ kilnPlan: 1, stages: [{ skill: "prd-writing-standards", title: "Write the PRD", reaches: ["prd_refined"] }, { skill: "phase-split", title: "Phase plan", reaches: ["requirements_finished"] }], reviewSkill: { skill: "stakeholder-review-package", title: "Stakeholder review" } }) + "\n```";
  const settings = writeSettings(h.env, { rows: { requirements: { first: { agentId: "claude_code", family: "fable", effort: "high" }, fallbacks: [{ agentId: "codex", family: "sol", effort: "high" }] } }, fallback: { use: "threshold", threshold: 95 } });
  codex.set({ recordsUnder: join(dirname(settings), "requirements-plan"), additionalSkills: ["using-the-enso-method"], skill, finalText: plan });
  const read = await readPlanForHome({ repository: h.repository, tools: { claude: join(h.sandbox.root, "missing-claude"), codex: codex.options.executable }, env: h.env, homeState: mkdtempSync(join(h.sandbox.root, "home-")), signal: new AbortController().signal });
  expect(read).toMatchObject({ outcome: "read", agent: "Codex" });
  expect(Object.keys(readPlanFile(dirname(settings)).plans)).toEqual(["codex"]);

  // Claude Code is still the first choice, and has no plan of its own.
  Object.assign(h.tools, { codex: codex.options.executable });
  const engine = h.reopen();
  await engine.readFinishedRequirementsPlan();
  expect(engine.notStartedChoice(PLAN_READ_KEY).agentId).toBe("claude_code");
  expect(buildSnapshot(engine).plan!.sections[0]!.rows.map(row => [row.title, row.pill, row.doneBefore])).toEqual(["Write the PRD", "Early stakeholder review", "Phase plan", "Final stakeholder review"].map(title => [title, "Done before Kiln", true]));
  expect(h.planReadCalls()).toEqual([]);
});

it("doesn't call done before Kiln the stages a first report puts the PRD back before, when Kiln knew the plan and when it read it later (Kiln Follow Your Run UI AC-PLAN-01)", async () => {
  const stages = [["prd-writing-standards", "Write the PRD"], ["autonomous-prd-refinement", "Refine the PRD", "prd_refined"], ["technical-design-writing-standards", "Technical design"], ["autonomous-design-refinement", "Refine the design", "design_ready"], ["phase-split", "Phase plan", "requirements_finished"]];
  const plan = "```kiln-plan\n" + JSON.stringify({ kilnPlan: 1, stages: stages.map(([skill, title, reaches]) => ({ skill, title, reaches: reaches ? [reaches] : [] })), reviewSkill: { skill: "stakeholder-review-package", title: "Stakeholder review" } }) + "\n```";
  h = await createHarness({ files: { "customer-returns-prd.md": PRD, "technical-design.md": DESIGN }, planSessions: [{ actions: [{ result: plan }, { exit: 0 }] }], sessions: [
    // The session refined the design and found that the PRD has to be refined first.
    { actions: [report("autonomous-design-refinement", "autonomous-prd-refinement", []), { exit: 0 }] },
    { actions: [{ result: "Not finished." }, { exit: 0 }] },
  ] });
  installMethod(h);
  hostOnGithub(h);
  expect((await readPlanForHome({ repository: h.repository, tools: { claude: h.tools.claude }, env: h.env, homeState: mkdtempSync(join(h.sandbox.root, "home-")), signal: new AbortController().signal })).outcome).toBe("read");
  const saved = join(prdStateDirectory(stateRoot(h.env), h.repository, "acme-shop", dir), "prd.json");
  const listed = async (page: RunPage) => (await page.snapshot()).plan!.sections[0]!.rows.map(row => [row.title, row.doneBefore ?? false]);
  // Only what comes before the refinement was done by hand, though the session ran a later stage. The early review is over because the design is written.
  const expected = [["Write the PRD", true], ["Early stakeholder review", true], ["autonomous-design-refinement", false], ["Refine the PRD", false], ["Technical design", false], ["Refine the design", false], ["Phase plan", false], ["Final stakeholder review", false]];
  await kilnRun(h, [dir], async page => {
    await startRequirements(page);
    await waitFor(() => h!.claudeCalls().length === 2);
    expect(await listed(page)).toEqual(expected);
  });
  // The same when the plan is read only after that report.
  const unread = JSON.parse(readFileSync(saved, "utf8"));
  expect(unread.requirementsBefore.map((row: { title: string }) => row.title)).toEqual(["Write the PRD", "Early stakeholder review"]);
  delete unread.requirements.planFingerprint;
  delete unread.requirementsBefore;
  writeFileSync(saved, JSON.stringify(unread));
  await kilnRun(h, [dir], async page => {
    await waitFor(async () => (await page.snapshot()).plan!.sections[0]!.rows.length > 3);
    expect(await listed(page)).toEqual(expected);
  });
});

it("lands the first build phase on the branch that holds the hand-written PRD (AC-BEGIN-08)", async () => {
  const branch = "prd/customer-returns";
  const phase = "phase-1-return-intake.md";
  const harness = await createHarness({ files: { "customer-returns-prd.md": PRD }, sessions: [
    { actions: [{ write: { path: dir + "/" + phase, content: PHASES[phase]! } }, { commit: "plan return intake" },
      report("phase-split", "build", ["requirements_finished"]), { exit: 0 }] },
    { actions: [{ write: { path: dir + "/customer-returns-stakeholder-review.html", content: "<h1>Final review</h1>" } },
      { commit: "final review" }, report("stakeholder-review-package", "build", []), { exit: 0 }] },
    landingSession(),
  ] });
  h = harness;
  installMethod(harness);
  const bare = hostOnGithub(harness);
  const repo = harness.repository, box = harness.sandbox;
  git(box, repo, "switch", "-qc", branch);
  commitFiles(box, repo, dir, { "technical-design.md": DESIGN });
  git(box, repo, "branch", "feature/alternate", "develop");
  git(box, repo, "push", "-q", "origin", "feature/alternate");
  const handCommit = git(box, repo, "rev-parse", "HEAD").trim();
  git(box, repo, "push", "-qu", "origin", branch);
  git(box, repo, "switch", "-q", "develop");
  const run = await kilnRun(harness, [dir], async page => {
    await waitFor(async () => (await page.snapshot()).settings.baseCheck === "ok");
    const before = await page.snapshot();
    await checkSelectedBranch(page.address, branch);
    expect(before.settings.featureBranch).toBe(branch);
    await waitFor(async () => (await page.snapshot()).settings.baseCheck === "ok");
    const start = await page.post("/api/start", { previewId: (await page.snapshot()).requirements!.start!.previewId });
    expect(start.status, JSON.stringify(start.body)).toBe(200);
    await waitFor(async () => (await page.snapshot()).feature.state === "final_review");
    const reviewTip = git(box, bare, "rev-parse", branch).trim();
    expect(git(box, bare, "log", "--format=%s", handCommit + ".." + reviewTip).trim().split("\n")).toEqual(["final review", "plan return intake"]);
    let output = "", token = "";
    const context = { cwd: repo, env: kilnEnv(harness), stdout: { write: (s: string) => output += s }, stderr: { write: (s: string) => output += s } };
    await waitFor(async () => {
      output = "";
      expect(await runKilnCommand(["status", dir, "--json"], context)).toBe(0);
      const status = JSON.parse(output) as { status_token: string; controls: { name: string; available: boolean }[] };
      token = status.status_token;
      return status.controls.some(control => control.name === "start-build" && control.available);
    });
    output = "";
    const code = await runKilnCommand(["start-build", dir, "--only-if-status-matches", token, "--command-id", "build-on-original-branch", "--refinement-confirmed"], context);
    expect(code, output).toBe(0);
    await waitFor(() => git(box, bare, "rev-parse", branch).trim() !== reviewTip);
    expect(git(box, bare, "log", "-1", "--format=%s", branch).trim()).toBe("feat: the phase");
    expect(git(box, bare, "rev-parse", branch + "^").trim()).toBe(reviewTip);
    expect(git(box, bare, "merge-base", branch, handCommit).trim()).toBe(handCommit);
  });
  expect(run.code).toBe(130);
});

it.each([
  ["design-refinement-state", "the design refinement part-way through"],
  ["pending-feedback-changes", "stakeholder feedback part-way through being applied"],
])("names a committed %s checkpoint in where the PRD stands (AC-BEGIN-04)", async (file, standing) => {
  h = await createHarness({ files: { "customer-returns-prd.md": PRD, [`customer-returns-${file}.md`]: "checkpoint 1\n" }, sessions: [] });
  hostOnGithub(h);
  const { out } = await kilnRun(h, [dir], async (page) => {
    await waitFor(async () => (await page.snapshot()).requirements?.start !== undefined);
    expect((await page.snapshot()).requirements?.standsAt).toBe("PRD written, no technical design yet, with " + standing);
  });
  expect(out).toContain("started by hand: PRD written, no technical design yet, with " + standing + ".");
});

it("opens a PRD from origin's copy of its branch when the local copy is stale, with that branch selected (AC-BEGIN-08)", async () => {
  h = await createHarness({ files: { "customer-returns-prd.md": PRD }, sessions: [] });
  hostOnGithub(h);
  // Pushed from another computer: origin's prd/gift-cards holds the PRD, the local prd/gift-cards is still at develop.
  git(h.sandbox, h.repository, "switch", "-q", "-c", "prd/gift-cards");
  commitFiles(h.sandbox, h.repository, "docs/changes/gift-cards", { "gift-cards-prd.md": "# PRD: Gift cards from elsewhere\n" });
  git(h.sandbox, h.repository, "push", "-q", "-u", "origin", "prd/gift-cards");
  git(h.sandbox, h.repository, "switch", "-q", "develop");
  git(h.sandbox, h.repository, "branch", "-q", "-f", "prd/gift-cards", "develop");
  const opened = await kilnRun(h, ["docs/changes/gift-cards"], async (page) => {
    await waitFor(async () => (await page.snapshot()).requirements?.start !== undefined);
    const snapshot = await page.snapshot();
    expect(snapshot.requirements).toMatchObject({ standsAt: "PRD written, no technical design yet", origin: { kind: "prd", title: "Gift cards from elsewhere" }, start: { from: "existing", holds: "prd/gift-cards" } });
    expect(snapshot.settings.featureBranch).toBe("prd/gift-cards");
  });
  expect(opened.address).toMatch(/\/gift-cards$/);
});

it.each([false, true])("names the method run part-way through and opens nothing (checkpoint committed: %s, AC-BEGIN-04)", async committed => {
  h = await createHarness({ files: { "customer-returns-prd.md": PRD }, sessions: [] });
  const checkpoint = "customer-returns-prd-refinement-state.md";
  if (committed) commitFiles(h.sandbox, h.repository, dir, { [checkpoint]: "round 2\n" });
  else writeFileSync(join(h.repository, dir, checkpoint), "round 2\n");
  const { code, out, address } = await kilnRun(h, [dir]);
  expect(code).toBe(1);
  expect(address).toBe("");
  expect(out).toContain(`The PRD refinement is part-way through in ${h.repository} with its work not committed. Resume it there and let it finish, or tell it to stop, which commits what it has. Then start again.`);
  expect(out).not.toContain("uncommitted changes");
});

it("starts a PRD that is only on a branch from that branch, and asks for --branch when several hold it (AC-BEGIN-08)", async () => {
  h = await createHarness({ files: { "customer-returns-prd.md": PRD }, sessions: [] });
  hostOnGithub(h);
  for (const branch of ["prd/gift-cards", "feature/gift-cards-spike"]) {
    git(h.sandbox, h.repository, "switch", "-q", "-c", branch, "develop");
    commitFiles(h.sandbox, h.repository, "docs/changes/gift-cards", { "gift-cards-prd.md": `# PRD: Gift cards\n\n${branch}\n` });
    git(h.sandbox, h.repository, "push", "-q", "-u", "origin", branch);
  }
  git(h.sandbox, h.repository, "switch", "-q", "develop");
  const several = await kilnRun(h, ["docs/changes/gift-cards"]);
  expect(several.code).toBe(1);
  expect(several.out).toContain("docs/changes/gift-cards is on several branches: ");
  expect(several.out).toContain("--branch");
  const picked = await kilnRun(h, ["docs/changes/gift-cards", "--branch", "feature/gift-cards-spike"], async (page) => {
    await waitFor(async () => (await page.snapshot()).requirements?.start !== undefined);
    const snapshot = await page.snapshot();
    expect(snapshot.requirements).toMatchObject({ standsAt: "PRD written, no technical design yet", origin: { kind: "prd", title: "Gift cards" }, start: { from: "existing", holds: "feature/gift-cards-spike" } });
    expect(snapshot.settings.featureBranch).toBe("feature/gift-cards-spike");
  });
  expect(picked.address).toMatch(/\/gift-cards$/);
  // A branch that holds the PRD with its phase plan is a build: today's Documents found, read from that branch, with the branch selected and no requirements side (AC-BEGIN-05, AC-BEGIN-08).
  git(h.sandbox, h.repository, "switch", "-q", "feature/gift-cards-spike");
  commitFiles(h.sandbox, h.repository, "docs/changes/gift-cards", { "gift-cards-prd.md": PRD.replace("Customer returns", "Gift cards"), "technical-design.md": DESIGN, ...PHASES });
  git(h.sandbox, h.repository, "push", "-q", "origin", "feature/gift-cards-spike");
  git(h.sandbox, h.repository, "switch", "-q", "develop");
  const planned = await kilnRun(h, ["docs/changes/gift-cards", "--branch", "feature/gift-cards-spike"], async (page) => {
    await waitFor(async () => (await page.snapshot()).documents?.start !== undefined, 20_000);
    const snapshot = await page.snapshot();
    expect(snapshot.requirements).toBeUndefined();
    expect(snapshot.documents).toMatchObject({ design: { file: "technical-design.md" }, plan: { phaseDocCount: Object.keys(PHASES).length }, start: { from: "existing", planSource: { kind: "branch", branch: "feature/gift-cards-spike" } } });
    expect(snapshot.settings.featureBranch).toBe("feature/gift-cards-spike");
    // A phase's document is read from that branch, whichever branch the build is to use (Kiln Follow Your Run UI AC-PLAN-05).
    const record = () => JSON.parse(readFileSync(join(prdStateDirectory(stateRoot(h!.env), h!.repository, "acme-shop", "docs/changes/gift-cards"), "prd.json"), "utf8")) as { token: string; repositories: { kind: string; worktreePath: string }[] };
    const intake = async () => (await (await fetch(`${new URL(page.address).origin}/api/phases/1/document`, { headers: { "X-Kiln-Token": record().token } })).json() as { markdown: string }).markdown;
    const [name, written] = Object.entries(PHASES).find(([file]) => file.startsWith("phase-1-"))!;
    expect(await intake()).toBe(written);
    expect((await page.post("/api/settings", { start: { from: "new", bringUpToDate: true }, featureBranch: "feature/another" })).status).toBe(200);
    expect(await intake()).toBe(written);
    expect((await page.post("/api/settings", { start: { from: "existing", bringUpToDate: false }, featureBranch: "feature/gift-cards-spike" })).status).toBe(200);
    await waitFor(async () => (await page.snapshot()).documents?.start?.planSource?.branch === "feature/gift-cards-spike", 20_000);
    // Start builds on that branch: its worktree is the branch, though the checkout never held the PRD.
    await waitFor(async () => (await page.snapshot()).settings.baseCheck === "ok", 20_000);
    const started = await page.post("/api/start", { refinementConfirmed: true, previewId: (await page.snapshot()).documents!.start!.previewId });
    expect(started.status, JSON.stringify(started.body)).toBe(200);
    await waitFor(async () => (await page.snapshot()).feature.state !== "not_started", 20_000);
    // With phases one at a time it is the worktree's, as it is being written.
    const file = join(record().repositories.find(entry => entry.kind === "prd")!.worktreePath.replace(/^~/, process.env.HOME ?? ""), "docs/changes/gift-cards", name);
    writeFileSync(file, `${written}\nNot committed yet.\n`);
    expect(await intake()).toBe(`${written}\nNot committed yet.\n`);
    writeFileSync(file, written);
  });
  expect(planned.address, planned.out).toMatch(/\/gift-cards$/);
  const built = JSON.parse(readFileSync(join(prdStateDirectory(stateRoot(h.env), h.repository, "acme-shop", "docs/changes/gift-cards"), "prd.json"), "utf8"));
  expect(built.startedAt).toBeDefined();
  expect(built.requirements).toBeUndefined();
  const worktree = (built.repositories as { kind: string; worktreePath: string }[]).find(entry => entry.kind === "prd")!.worktreePath.replace(/^~/, process.env.HOME ?? "");
  expect(git(h.sandbox, worktree, "branch", "--show-current").trim()).toBe("feature/gift-cards-spike");
  expect(planned.out).not.toContain("which this checkout doesn't hold");
});

it("names the missing design for a phase plan on its branch, as for a checkout (AC-BEGIN-08)", async () => {
  h = await createHarness({ files: { "customer-returns-prd.md": PRD }, sessions: [] });
  hostOnGithub(h);
  git(h.sandbox, h.repository, "switch", "-q", "-c", "feature/gift-cards", "develop");
  commitFiles(h.sandbox, h.repository, "docs/changes/gift-cards", { "gift-cards-prd.md": PRD.replace("Customer returns", "Gift cards"), ...PHASES });
  git(h.sandbox, h.repository, "switch", "-q", "develop");
  const bare = await kilnRun(h, ["docs/changes/gift-cards"]);
  expect(bare.code).toBe(1);
  expect(bare.out).toContain("technical-design.md   the technical design");
  expect(bare.out).not.toContain("doesn't have this PRD's documents");
});

it("selects the unmerged branch that holds a PRD whose phase documents are in the checkout (AC-BEGIN-08)", async () => {
  h = await createHarness({ sessions: [] });
  hostOnGithub(h);
  git(h.sandbox, h.repository, "branch", "feature/alternate", "develop");
  git(h.sandbox, h.repository, "push", "-q", "origin", "feature/alternate");
  git(h.sandbox, h.repository, "switch", "-q", "-c", "prd/customer-returns");
  writeFileSync(join(h.repository, prdFile), PRD + "\nAmended on its branch.\n");
  git(h.sandbox, h.repository, "commit", "-qam", "amend the PRD");
  git(h.sandbox, h.repository, "push", "-q", "-u", "origin", "prd/customer-returns");
  git(h.sandbox, h.repository, "switch", "-q", "develop");
  const run = await kilnRun(h, [dir], async (page) => {
    await waitFor(async () => (await page.snapshot()).documents?.start !== undefined, 20_000);
    const snapshot = await page.snapshot();
    expect(snapshot.requirements).toBeUndefined();
    await checkSelectedBranch(page.address, "prd/customer-returns");
    expect(snapshot.documents?.start).toMatchObject({ from: "existing" });
    expect(snapshot.settings.featureBranch).toBe("prd/customer-returns");
    await waitFor(async () => (await page.snapshot()).settings.baseCheck === "ok", 20_000);
    const started = await page.post("/api/start", { refinementConfirmed: true, previewId: (await page.snapshot()).documents!.start!.previewId });
    expect(started.status, JSON.stringify(started.body)).toBe(200);
    await waitFor(async () => (await page.snapshot()).feature.state !== "not_started", 20_000);
  });
  expect(run.address, run.out).toMatch(/\/customer-returns$/);
  // Start built on the branch that holds the PRD.
  const built = JSON.parse(readFileSync(join(prdStateDirectory(stateRoot(h.env), h.repository, "acme-shop", dir), "prd.json"), "utf8"));
  const worktree = (built.repositories as { kind: string; worktreePath: string }[]).find(entry => entry.kind === "prd")!.worktreePath.replace(/^~/, process.env.HOME ?? "");
  expect(git(h.sandbox, worktree, "branch", "--show-current").trim()).toBe("prd/customer-returns");
});

it("opens today's Documents found for a PRD whose phase plan was written after Kiln first opened it (AC-BEGIN-05)", async () => {
  h = await createHarness({ files: { "customer-returns-prd.md": PRD }, sessions: [] });
  installMethod(h);
  hostOnGithub(h);
  // Opened before its phase plan existed: a never-started record with a requirements side.
  const first = await kilnRun(h, [dir], async (page) => {
    await waitFor(async () => (await page.snapshot()).requirements?.start !== undefined);
  });
  expect(first.out).toContain("started by hand");
  const saved = JSON.parse(readFileSync(join(prdStateDirectory(stateRoot(h.env), h.repository, "acme-shop", dir), "prd.json"), "utf8"));
  expect(saved.requirements).toBeDefined();
  // The plan written by hand, Start never pressed.
  commitFiles(h.sandbox, h.repository, dir, { "technical-design.md": DESIGN, ...PHASES });
  git(h.sandbox, h.repository, "push", "-q", "origin", "develop");
  const second = await kilnRun(h, [dir], async (page) => {
    await waitFor(async () => (await page.snapshot()).documents?.plan !== undefined, 20_000);
    const snapshot = await page.snapshot();
    expect(snapshot.requirements).toBeUndefined();
    expect(snapshot.documents?.plan).toMatchObject({ phaseDocCount: Object.keys(PHASES).length });
  });
  expect(second.out).not.toContain("started by hand");
  const after = JSON.parse(readFileSync(join(prdStateDirectory(stateRoot(h.env), h.repository, "acme-shop", dir), "prd.json"), "utf8"));
  expect(after.requirements).toBeUndefined();
  expect(after.origin).toBeUndefined();
});

it("tests which branches hold a PRD directory: unmerged, not squash-merged, never another PRD's prd/ branch (technical design, a branch holds a PRD directory)", async () => {
  sandbox = createSandbox();
  const origin = createGithubOrigin(sandbox, "acme", "shop");
  const repo = createRepository(sandbox, "shop", origin.url);
  git(sandbox, repo, "push", "-qu", "origin", "develop");
  const read = () => branchesHolding({ git: "git", env: sandbox!.env }, repo, "docs/prds/returns", "develop").then(list => list.map(one => one.name));
  const branch = (name: string, content: string) => {
    git(sandbox!, repo, "switch", "-q", "-c", name, "develop");
    commitFiles(sandbox!, repo, "docs/prds/returns", { "returns-prd.md": content });
    git(sandbox!, repo, "switch", "-q", "develop");
  };
  branch("prd/returns", "# PRD: Returns\n");
  branch("prd/other", "# PRD: Returns elsewhere\n");
  branch("squashed", "# PRD: Returns, squashed\n");
  expect((await read()).sort()).toEqual(["prd/returns", "squashed"]);
  // A squash merge brings the same content onto develop: that branch no longer holds it, the others still do.
  commitFiles(sandbox, repo, "docs/prds/returns", { "returns-prd.md": "# PRD: Returns, squashed\n" });
  expect(await read()).toEqual(["prd/returns"]);
  // A branch known only as origin's copy is tested as last fetched; the local copy wins when both exist.
  git(sandbox, repo, "push", "-q", "origin", "prd/returns");
  git(sandbox, repo, "branch", "-q", "-D", "prd/returns");
  git(sandbox, repo, "fetch", "-q", "origin");
  expect(await read()).toEqual(["prd/returns"]);
  expect(documentsStand(["returns-prd.md", "technical-design.md"], "returns")).toBe("Technical design written, no phase plan");
  // A cancelled phase document is left out of the plan's size and counted apart (Kiln Home Next Step AC-READ-01).
  const planned = ["returns-prd.md", "technical-design.md", "phase-1-a.md", "phase-2-b.md"];
  expect(documentsStand(planned, "returns")).toBe("Phase plan of 2 written");
  expect(documentsStand(planned, "returns", ["phase-2-b.md"])).toBe("Phase plan of 1 written, 1 cancelled");
  expect(documentsStand(planned, "returns", ["phase-1-a.md", "phase-2-b.md"])).toBe("Phase plan of 0 written, 2 cancelled");
});

it("names a design refinement or feedback round part-way through only while its file is untracked or modified, in any worktree (AC-BEGIN-04)", async () => {
  sandbox = createSandbox();
  const origin = createGithubOrigin(sandbox, "acme", "shop");
  const repo = createRepository(sandbox, "shop", origin.url);
  const directory = "docs/prds/returns";
  commitFiles(sandbox, repo, directory, { "returns-prd.md": "# PRD: Returns\n", "returns-design-refinement-state.md": "checkpoint 1\n" });
  const context = { git: "git", env: sandbox.env };
  // Committed with no change since: the first session resumes it as the method directs, so nothing stops the start.
  expect(await partWayProblems(context, repo, directory)).toEqual([]);
  writeFileSync(join(repo, directory, "returns-design-refinement-state.md"), "checkpoint 2\n");
  expect(await partWayProblems(context, repo, directory)).toEqual([`The design refinement has work since its last checkpoint in ${repo}. Resume it there to its next checkpoint or its end. Then start again.`]);
  git(sandbox, repo, "checkout", "-q", "--", directory);
  // A feedback round in another worktree of the repository.
  const other = join(sandbox.root, "shop-feedback");
  git(sandbox, repo, "worktree", "add", "-q", "-b", "prd/returns", other);
  writeFileSync(join(other, directory, "returns-pending-feedback-changes.md"), "1. Rename the screen\n");
  expect(await partWayProblems(context, repo, directory)).toEqual([`Stakeholder feedback is part-way through being applied in ${other}. Finish that round there and commit it. Then start again.`]);
});

it("says where the chosen branch has the PRD, and keeps its start page whole while Start sets the run up (Kiln Follow Your Run UI AC-START-04, AC-SAME-01)", async () => {
  h = await createHarness({ files: { "customer-returns-prd.md": PRD }, sessions: [{ actions: [{ result: "Not finished." }, { exit: 0 }] }] });
  installMethod(h);
  git(h.sandbox, h.repository, "switch", "-qc", "designed");
  commitFiles(h.sandbox, h.repository, dir, { "technical-design.md": DESIGN });
  git(h.sandbox, h.repository, "push", "-q", "-u", "origin", "designed");
  git(h.sandbox, h.repository, "switch", "-q", "develop");
  hostOnGithub(h);
  await kilnRun(h, [dir], async page => {
    const choose = async (start: object) => {
      expect((await page.post("/api/settings", start)).status).toBe(200);
      await waitFor(async () => (await page.snapshot()).settings.baseCheck === "ok");
      const { requirements } = await page.snapshot();
      return [requirements!.standsAt, requirements!.designWritten ?? false];
    };
    const begun = ["PRD written, no technical design yet", false], designed = ["Technical design written, no phase plan", true];
    expect(await choose({ start: { from: "existing", bringUpToDate: false }, featureBranch: "designed" })).toEqual(designed);
    expect(await choose({ start: { from: "new", bringUpToDate: true }, featureBranch: "feature/returns" })).toEqual(begun);
    expect(await choose({ start: { from: "existing", bringUpToDate: false }, featureBranch: "designed" })).toEqual(designed);

    const before = await page.snapshot();
    const held = join(h!.sandbox.root, "setup-held"), release = join(h!.sandbox.root, "setup-release");
    const hook = join(h!.repository, ".git", "hooks", "post-checkout");
    mkdirSync(join(hook, ".."), { recursive: true });
    writeFileSync(hook, `#!/bin/sh\ntouch "${held}"\nwhile [ ! -f "${release}" ]; do sleep 0.05; done\n`, { mode: 0o755 });
    const started = startRequirements(page);
    try {
      await waitFor(() => existsSync(held), 20_000);
      const during = await page.snapshot();
      // Work on keeps both its choices, and the header says the run is being set up.
      expect(during).toMatchObject({ page: "start", requirements: { starting: true, start: { from: "existing" } }, start: { from: "requirements_begun" } });
      expect(during.header!.words).not.toBe("Not started");
      // Also before the PRD's files are in the worktree, the card says where Kiln will wait as it did (AC-START-04).
      expect(before.start!.settings).toContain("Waits for you at the final stakeholder review and the final pull request");
      const worktree = join(during.settings.worktreePath.replace(/^~/, homedir()), dir);
      renameSync(worktree, `${worktree}-away`);
      try { expect((await page.snapshot()).start!.settings).toEqual(before.start!.settings); } finally { renameSync(`${worktree}-away`, worktree); }
    } finally { writeFileSync(release, ""); }
    await started;
    await waitFor(async () => (await page.snapshot()).page === "run");
  });
});

it("Check again on a page kiln run opened reads the documents afresh once the checkout is brought up to date (Kiln Follow Your Run UI AC-START-07)", async () => {
  h = await createHarness({ sessions: [] });
  installMethod(h);
  // develop on origin has another criterion, which the checkout doesn't have yet.
  const tip = git(h.sandbox, h.repository, "rev-parse", "HEAD").trim();
  commitFiles(h.sandbox, h.repository, dir, { "customer-returns-prd.md": PRD.replace("- [ ] **AC-DASH-01", "- [ ] **AC-RET-06 — Exchange.** Swap an item.\n- [ ] **AC-DASH-01") });
  git(h.sandbox, h.repository, "push", "-q", "origin", "develop");
  git(h.sandbox, h.repository, "reset", "-q", "--hard", tip);
  hostOnGithub(h);
  await kilnRun(h, [dir], async page => {
    const card = async () => { const { start, documents } = await page.snapshot(); return { differs: start!.holds.some(one => one.text.includes("has different PRD documents from this checkout")), criteria: documents!.prd.criteriaCount }; };
    await waitFor(async () => (await page.snapshot()).settings.baseCheck === "error");
    const before = await card();
    expect(before.differs).toBe(true);
    git(h!.sandbox, h!.repository, "pull", "-q", "--ff-only", "origin", "develop");
    expect((await page.post("/api/start/check")).status).toBe(200);
    expect(await card()).toEqual({ differs: false, criteria: before.criteria! + 1 });
  });
});
