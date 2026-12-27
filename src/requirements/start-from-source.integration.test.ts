// A start from source material (Kiln Follow Your Run UI AC-START-03, AC-START-07; technical design
// "The Start Page"): every row of the Models and Settings tabs is set before anything runs and is
// what the requirements, the build, the audits and the merge then use, and the run can start from
// another base or an existing branch that holds the same material. Real Git, a local bare origin,
// scripted sessions, the gh stand-in and Kiln's own local server. No paid model calls.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, expect, it } from "vitest";
import { withRunView } from "../engine/run-view.js";
import { buildSnapshot } from "../engine/snapshot.js";
import type { LocalServer } from "../server/local-server.js";
import { startFixtureController } from "../test-support/controller-server.js";
import { createHarness, pullRequestSession, waitFor, type Harness, type ScenarioSession } from "../test-support/engine-harness.js";
import { commitFiles, createGithubOrigin, git } from "../test-support/git-repositories.js";
import { tabRows } from "../test-support/tab-rows.js";
import { recordedPullRequest } from "../test-support/recorded-pull-requests.js";

let h: Harness;
let server: LocalServer | undefined;
let release: (() => void) | undefined;
afterEach(async () => { await server?.close(); server = undefined; release?.(); release = undefined; await h?.cleanup(); });

const FOLDER = "count-boxes";
const SOURCE = `source-material/${FOLDER}`;
const DIR = `docs/prds/${FOLDER}`;
const card = () => withRunView(buildSnapshot(h.engine)).start!;

/** Presses the page makes, through Kiln's local server. */
async function pressing() {
  ({ server, release } = await startFixtureController({ engine: h.engine, folderName: FOLDER, featureName: FOLDER, token: h.engine.record.token }));
  const origin = new URL(server.address).origin;
  let sent = 0;
  return async (path: string, body: object = {}) => {
    const answer = await fetch(origin + path, { method: "POST", headers: { "Content-Type": "application/json", "X-Kiln-Token": h.engine.record.token, "X-Kiln-Status": h.engine.controlView().token, "X-Kiln-Command-Id": `press-${++sent}`, Origin: origin }, body: JSON.stringify(body) });
    return { status: answer.status, body: await answer.json() as Record<string, unknown> & { reason?: string } };
  };
}

const report = (skill: string, next: string, milestones: string[]) => ({ result: "```kiln-report\n" + JSON.stringify({
  kilnReport: 1, ran: [{ skill, title: skill }], finished: true, next: { kind: next === "build" ? "build" : "requirements", skill: next, title: next, reaches: ["design_ready"] },
  milestones: milestones.map(name => ({ name, by: "this_session" })), prdDirectory: DIR }) + "\n```" });
const write = (name: string, content: string) => ({ write: { path: `${DIR}/${name}`, content } });
const stage = (files: Record<string, string>, done: { result: string }): ScenarioSession => ({ actions: [...Object.entries(files).map(([name, content]) => write(name, content)), { commit: "docs: requirements" }, done, { exit: 0 }] });
const phaseDoc = (id: number, tier: string) => `# Phase ${id}: Part ${id}\n\n**Model tier:** ${tier} - for this run.\n\n## Acceptance criteria covered\nAC-BOX-01\n\n## Phase dependencies\n${id === 1 ? "None" : id - 1}\n`;

it("runs the requirements, the build, the audit and the merge on what was chosen before it started", { timeout: 240_000 }, async () => {
  h = await createHarness({ sourceBrief: "# Count boxes\n", folder: FOLDER, preflight: true, auditCycles: true, sessions: [] });
  commitFiles(h.sandbox, h.repository, ".", { ".gitignore": ".proof/\n" });
  const hosted = createGithubOrigin(h.sandbox, "acme", "acme-shop");
  git(h.sandbox, h.origin, "push", "-q", "--mirror", hosted.bare);
  git(h.sandbox, h.repository, "remote", "set-url", "origin", hosted.url);
  h.env.GIT_SSH_COMMAND = h.sandbox.env.GIT_SSH_COMMAND;
  const branch = "feature/boxes-chosen";
  const KEY = "acme/acme-shop#218";
  const view = join(h.sandbox.root, "open-view.json");
  writeFileSync(view, JSON.stringify(recordedPullRequest("open", { number: 218, base: "develop", url: "https://github.com/acme/acme-shop/pull/218", head: "HEAD_SHA" })));
  const show = `const fs=require("fs"),p=process.env.KILN_STANDIN_GH_STATE,s=JSON.parse(fs.readFileSync(p,"utf8"));s.bareOrigin=process.argv[3];s.views={...s.views,${JSON.stringify(KEY)}:JSON.parse(fs.readFileSync(process.argv[1],"utf8").replace("HEAD_SHA",process.argv[2]))};fs.writeFileSync(p,JSON.stringify(s))`;
  const [readyBody, ...opened] = pullRequestSession(218).actions;
  const markMerged = fileURLToPath(new URL("../../test/stand-ins/gh-mark-merged.mjs", import.meta.url));
  // A phase in a workspace of its own lands its commits in the feature branch.
  const phase = (id: number, file: string) => [{ actions: [
    { bash: `f=$(ls ${DIR}/phase-${id}-*.md) && sed -i.bak '1a\\\n\\\n**Closed:** 2026-12-23' "$f" && rm "$f.bak"` }, { write: { path: file, content: "work\n" } }, { commit: "feat: the phase" },
    { bash: `git fetch -q origin && git rebase -q origin/${branch} && git push -q origin HEAD:${branch}` }, { result: "Done." }, { exit: 0 }] }];
  writeFileSync(h.scenarioPath, JSON.stringify({
    sessions: [
      stage({ [`${FOLDER}-prd.md`]: "# PRD: Count boxes\n\n## Acceptance Criteria\n- [ ] **AC-BOX-01 — Count.** Boxes are counted.\n" }, report("prd-writing-standards", "technical-design-writing-standards", ["prd_refined"])),
      stage({ [`${FOLDER}-stakeholder-review.html`]: "<h1>Early</h1>" }, report("stakeholder-review-package", "autonomous-design-refinement", [])),
      stage({ "technical-design.md": "# Design\nCount them.\n", "phase-1-a.md": phaseDoc(1, "demanding"), "phase-2-b.md": phaseDoc(2, "standard"), "phase-3-c.md": phaseDoc(3, "mechanical") }, report("autonomous-design-refinement", "stakeholder-review-package", ["design_ready", "requirements_finished"])),
      { actions: [readyBody!, { bash: `node -e '${show}' "${view}" "$(git rev-parse HEAD)" "${hosted.bare}"` }, ...opened] },
      { actions: [{ bash: `git push -q origin HEAD:develop && node "${markMerged}" ${KEY} "$(git rev-parse HEAD)"` }, { result: "Merged #218." }, { exit: 0 }] },
    ],
    phaseSessions: { "1": phase(1, "a.txt"), "2": phase(2, "b.txt"), "3": phase(3, "c.txt") },
    preflightSessions: [{ actions: [{ result: "ready" }, { exit: 0 }] }],
    auditSessions: [{ actions: [{ auditReport: {} }, { result: "Audit ended." }, { exit: 0 }] }],
  }));
  const press = await pressing();
  const chosen = { requirements: ["sonnet", "low"], refining_design: ["fable", "medium"], demanding: ["fable", "xhigh"], standard: ["sonnet", "high"], mechanical: ["haiku", "low"], preflight: ["sonnet", "medium"], audits: ["opus", "low"], pull_request: ["opus", "medium"] };
  const saved = await press("/api/model-defaults", { save: { target: "this_prd", changes: { rows: Object.fromEntries(Object.entries(chosen).map(([row, [family, effort]]) => [row, { first: { agentId: "claude_code", family, effort } }])) } } });
  expect([saved.status, saved.body.reason]).toEqual([200, undefined]);
  const workspace = join(dirname(h.engine.worktreePath), "chosen", "acme-shop");
  for (const change of [
    { waitAtEarlyReview: false }, { auditLoops: { deliveryLimit: 1 } }, { auditLoops: { testLimit: 0 } }, { phasesRun: { choice: "in_parallel", atMost: 2 } }, { steps: { refactorPass: false } },
    { autoMerge: true, autoMergeTargets: h.engine.mergeBranches().map(one => one.target!) }, { resumeAfterUsageLimit: false }, { keepAwake: false }, { featureBranch: branch }, { worktreePath: workspace },
    { earlyMerges: true, earlyMergeTargets: h.engine.mergeBranches().map(one => one.target!) },
  ]) expect([change, (await press("/api/settings", change)).status]).toEqual([change, 200]);
  // The card sums up what was chosen: every kind of work here differs from Kiln's own defaults (AC-START-04).
  expect(card().models).toBe("Your defaults, with 8 changes for this PRD");
  expect(card().settings).toEqual(["Up to 2 phases at once", "Max 1 delivery audit loop, no test audit", "No refactor pass", "Waits for you at the final stakeholder review", "May merge into develop during the build"]);
  // The two tabs' rows, as every page that is open is told of them, at each state the PRD goes through (AC-SAME-01).
  const [seen, states] = [new Set<string>(), new Set<string>()];
  const note = () => { const snapshot = buildSnapshot(h.engine); seen.add(tabRows(snapshot).join("\n")); states.add(snapshot.feature.state); };
  note();
  const off = h.engine.onChange(note);
  const started = await press("/api/start");
  expect([started.status, started.body.reason]).toEqual([200, undefined]);
  await h.engine.settled();
  // The early review was made and not waited at; the final review, on the same page as nothing in it changed, always is.
  expect(h.engine.reviewStop, JSON.stringify(buildSnapshot(h.engine).needsYou)).toBe("final");
  expect(h.engine.worktreePath).toBe(workspace);
  expect(h.engine.record.developmentAuthorization).toMatchObject({ enabled: true, grants: [{ target: { repository: "github.com/acme/acme-shop", baseBranch: "develop" } }] });
  // Taken back before the build, whose phases would each need a delivery assessment otherwise.
  expect((await press("/api/settings", { earlyMerges: false })).status).toBe(200);
  const build = await press("/api/build/start", {});
  expect([build.status, build.body.reason]).toEqual([200, undefined]);
  await h.engine.settled();
  expect(buildSnapshot(h.engine).needsYou?.checks).toBeUndefined();
  await waitFor(() => h.engine.record.afterDelivery?.autoMerge !== undefined);
  expect(h.engine.record.afterDelivery?.autoMerge).toMatchObject({ outcome: "started" });
  await waitFor(() => !!h.engine.record.afterDelivery?.merge?.closedAt, 20_000);
  await h.engine.settled();
  note(); off();
  expect([...states]).toEqual(expect.arrayContaining(["not_started", "final_review", "implementing", "complete"]));
  expect(seen.size, [...seen].join("\n\n")).toBe(1);
  // Finished documents offer the same rows before their own start.
  const other = await createHarness({ sessions: [] });
  try { expect(tabRows(buildSnapshot(other.engine)).join("\n")).toBe([...seen][0]); } finally { await other.cleanup(); }
  const ran = h.claudeCalls().map(call => [call.args[call.args.indexOf("--model") + 1], call.args.includes("--effort") ? call.args[call.args.indexOf("--effort") + 1] : undefined]);
  const { requirements, refining_design, preflight, demanding, standard, mechanical, audits, pull_request } = chosen;
  expect(ran).toEqual([requirements, requirements, refining_design, preflight, demanding, standard, mechanical, audits, pull_request, pull_request]);
  const prompts = h.claudeCalls().map(call => call.prompt);
  expect(prompts.filter(prompt => prompt.includes("asked to skip the refactor pass"))).toHaveLength(3);
  expect(h.claudeCalls().slice(4, 7).every(call => call.cwd !== workspace)).toBe(true);
  expect(h.engine.record.settings).toMatchObject({ waitAtEarlyReview: false, autoMerge: true, phasesRun: { max: 2 }, resumeAfterUsageLimit: false, keepAwake: false, featureBranch: branch, auditLoops: { deliveryLimit: 1, testLimit: 0 } });
  expect(h.engine.record.afterDelivery?.merge).toMatchObject({ via: "auto" });
});

it("starts from another base, or an existing branch, that holds the same source material, and says on the card and at Start why another can't be used", async () => {
  h = await createHarness({ sourceBrief: "# Count boxes\n", folder: FOLDER, sessions: [stage({ [`${FOLDER}-prd.md`]: "# PRD: Count boxes\n" }, { result: report("prd-writing-standards", "technical-design-writing-standards", []).result.replace(DIR, "docs/prds/other") })] });
  const tip = (name: string) => git(h.sandbox, h.repository, "rev-parse", name).trim();
  /** A branch off develop with one commit of its own, then the checkout back on develop. */
  const branch = (name: string, commit: () => void, push = true) => {
    git(h.sandbox, h.repository, "switch", "-q", "-c", name, "develop");
    commit();
    if (push) git(h.sandbox, h.repository, "push", "-q", "origin", name);
    git(h.sandbox, h.repository, "switch", "-q", "develop");
  };
  branch("release", () => commitFiles(h.sandbox, h.repository, "notes", { "release.txt": "release\n" }));
  branch("older", () => commitFiles(h.sandbox, h.repository, SOURCE, { [`${FOLDER}-brief.md`]: "# Count crates\n" }));
  branch("feature/tidy", () => {
    commitFiles(h.sandbox, h.repository, "notes", { "tidy.txt": "tidy\n" });
    mkdirSync(join(h.repository, "docs/prds/other"), { recursive: true });
    commitFiles(h.sandbox, h.repository, "docs/prds/other", { "other-prd.md": "# PRD: Other\n" });
  });
  branch("feature/bare", () => { git(h.sandbox, h.repository, "rm", "-rq", SOURCE); git(h.sandbox, h.repository, "commit", "-qm", "chore: drop the brief"); });
  const { engine } = h;
  const press = await pressing();
  /** The one reason the card gives, which is also what a press is refused with. */
  const refusedAs = async () => {
    await press("/api/start/check");
    const holds = card().holds;
    const answer = await press("/api/start");
    expect(answer.status).toBeGreaterThanOrEqual(400);
    expect(engine.record.startedAt).toBeUndefined();
    const said = JSON.stringify(answer.body);
    expect(holds.map(hold => hold.text.replace(/^(Base|Feature) branch: /, "")).filter(text => said.includes(JSON.stringify(text).slice(1, -1))), `${said} against ${JSON.stringify(holds)}`).not.toEqual([]);
    return holds.map(hold => hold.text).join("\n");
  };

  expect((await press("/api/settings", { baseBranch: "older" })).status).toBe(200);
  expect(await refusedAs()).toContain(`${SOURCE} on older isn’t the copy on develop. Bring older up to date with develop.`);
  // The base a new branch is cut from can be ahead of develop, as long as it holds the same material.
  expect((await press("/api/settings", { baseBranch: "release" })).status).toBe(200);
  await press("/api/start/check");
  expect(card().holds).toEqual([]);
  expect((await press("/api/settings", { baseBranch: "develop" })).status).toBe(200);

  const existing = async (name: string) => {
    expect((await press("/api/settings", { start: { from: "existing", bringUpToDate: false }, featureBranch: name })).status).toBe(200);
    await press("/api/start/check");
  };
  await existing("feature/bare");
  expect(await refusedAs()).toContain(`feature/bare doesn’t have ${SOURCE}. Bring it up to date with develop.`);
  await existing("feature/tidy");
  expect(card().holds).toEqual([]);
  const tidy = tip("feature/tidy");
  expect((await press("/api/start")).body.reason).toBeUndefined();
  await engine.settled();
  // It carries on from the branch's own tip, and the run's source material is the copy that commit holds.
  expect(engine.record.repositories[0]).toMatchObject({ runStartCommit: tidy });
  expect(engine.record.origin).toMatchObject({ commit: tidy });
  // A PRD the branch already held where the run started is never taken for the one its session wrote, even when the session names it.
  expect(engine.record.prdDirectory).toBeUndefined();
  expect(buildSnapshot(engine).needsYou?.checks?.flatMap(check => check.facts)).toContain("Kiln can't tell which PRD this session wrote.");
  expect(existsSync(join(engine.worktreePath, "notes", "tidy.txt"))).toBe(true);
  expect(h.claudeCalls()).toHaveLength(1);
});

it("cuts the new branch from the local tip of the base that was chosen", async () => {
  h = await createHarness({ sourceBrief: "# Count boxes\n", folder: FOLDER, sessions: [{ actions: [{ result: "Waiting." }, { exit: 0 }] }] });
  git(h.sandbox, h.repository, "switch", "-q", "-c", "release");
  git(h.sandbox, h.repository, "push", "-q", "origin", "release");
  // Committed and not pushed: the local tip is where the run starts.
  commitFiles(h.sandbox, h.repository, "notes", { "release.txt": "release\n" });
  git(h.sandbox, h.repository, "switch", "-q", "develop");
  const local = git(h.sandbox, h.repository, "rev-parse", "release").trim();
  const press = await pressing();
  expect((await press("/api/settings", { baseBranch: "release" })).status).toBe(200);
  expect((await press("/api/start")).body.reason).toBeUndefined();
  await h.engine.settled();
  expect(git(h.sandbox, h.engine.worktreePath, "merge-base", "HEAD", "release").trim()).toBe(local);
  expect(h.engine.phasePromptValues("phase-1.md", h.engine.worktreePath, "1").baseBranch).toBe("release");
  expect(h.engine.record.origin).toMatchObject({ commit: local });
});

it("won't write a second PRD on a branch that already holds one written from the material", async () => {
  h = await createHarness({ sourceBrief: "# Count boxes\n", folder: FOLDER, sessions: [] });
  await h.engine.checkStartAgain();
  git(h.sandbox, h.repository, "switch", "-q", "-c", "feature/earlier");
  mkdirSync(join(h.repository, DIR), { recursive: true });
  commitFiles(h.sandbox, h.repository, DIR, { [`${FOLDER}-prd.md`]: "# PRD: Count boxes\n" });
  git(h.sandbox, h.repository, "switch", "-q", "develop");
  const press = await pressing();
  await press("/api/settings", { start: { from: "existing", bringUpToDate: false }, featureBranch: "feature/earlier" });
  await press("/api/start/check");
  const said = card().holds.map(hold => hold.text).join("\n");
  expect(said).toMatch(/written from/);
  expect(buildSnapshot(h.engine).settings.fieldErrors.featureBranch).toBe(`feature/earlier already has ${DIR}, written from this source material. Choose another branch.`);
  const answer = await press("/api/start");
  expect(answer.status).toBeGreaterThanOrEqual(400);
  expect(JSON.stringify(answer.body)).toMatch(/written from/);
  expect(h.engine.record.startedAt).toBeUndefined();
});

it("says what is wrong with the source material and nothing false beside it, also when it was never read or can't be", async () => {
  h = await createHarness({ sourceBrief: "# Count boxes\n", folder: FOLDER, sessions: [] });
  git(h.sandbox, h.repository, "push", "-q", "origin", "develop:feature/tidy");
  commitFiles(h.sandbox, h.repository, "notes", { "later.txt": "later\n" });
  git(h.sandbox, h.repository, "push", "-q", "origin", "develop");
  const press = await pressing();
  // Committed to develop here and not pushed: origin's develop, which the branch would be brought up to, holds the older copy.
  commitFiles(h.sandbox, h.repository, SOURCE, { [`${FOLDER}-brief.md`]: "# Count boxes and crates\n" });
  writeFileSync(join(h.repository, SOURCE, `${FOLDER}-brief.md`), "# Edited\n");
  for (const from of ["new", "existing"] as const) {
    await press("/api/settings", { start: { from, bringUpToDate: true }, ...(from === "existing" ? { featureBranch: "feature/tidy" } : {}) });
    await press("/api/start/check");
    expect(card().holds.map(hold => hold.key), JSON.stringify(card().holds)).toEqual(["source"]);
  }
  git(h.sandbox, h.repository, "checkout", "-q", "--", SOURCE);
  await press("/api/start/check");
  expect(card().holds.map(hold => hold.text)).toEqual([`Feature branch: ${SOURCE} on origin’s develop isn’t the copy on your local develop. Push or pull develop so both hold the same copy.`]);
  // A Git read that fails holds the start with its reason, and Kiln goes on running.
  const index = join(h.repository, ".git", "index");
  const kept = readFileSync(index);
  writeFileSync(index, "broken");
  await press("/api/start/check");
  expect(card().holds.map(hold => hold.text).join()).toContain(`Kiln couldn't read ${SOURCE}`);
  writeFileSync(index, kept);
  git(h.sandbox, h.repository, "push", "-q", "origin", "develop");
  await press("/api/start/check");
  expect(card().holds).toEqual([]);
});
