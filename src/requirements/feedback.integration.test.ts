// Feedback at any time (Kiln Requirements Stages, Phase 2): the draft note, feedback sent while a
// stage runs and applied by a fresh session before the stop, Send feedback at both reviews with
// Stop here again and What changed, the wait turned off, and the routes that refuse. Real engine,
// HTTP and disposable Git; the scripted stand-in plays each session.
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { processStartTime } from "../platform/process-start-time.js";
import { writeJsonAtomically } from "../state/state-files.js";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, it, onTestFinished, vi } from "vitest";
import { asRecordedBeforeQuestions } from "../test-support/recorded-prompts.js";
import { createHarness, expectScriptedCheckpoints, waitFor, type Harness } from "../test-support/engine-harness.js";
import { ASSUMPTIONS, DESIGN, PHASES, PRD } from "../test-support/fixture-documents.js";
import { launchChrome } from "../test-support/headless-chrome.js";
import { openTab } from "../test-support/prd-page.js";
import { withRunView } from "../engine/run-view.js";
import { buildSnapshot, requirementsView } from "../engine/snapshot.js";
import { startLocalServer, type LocalServer } from "../server/local-server.js";
import { boundPort } from "../test-support/os-ports.js";
import { commitFiles, createGithubOrigin, git } from "../test-support/git-repositories.js";
import { codexWorkFixture } from "../test-support/codex-work-fixture.js";

let h: Harness;
let server: LocalServer | undefined;
afterEach(async () => { await server?.close(); server = undefined; await h?.cleanup(); });

const folder = "count-boxes";
const dir = `docs/prds/${folder}`;
const prd = `${dir}/${folder}-prd.md`;
const review = `${dir}/${folder}-stakeholder-review.html`;
const assumptions = `${dir}/${folder}-assumptions.md`;
const design = `${dir}/technical-design.md`;
const overview = `${dir}/${folder}-technical-design-overview.html`;
const phase = "phase-1-return-intake.md";

/** Feedback long enough that a cut would show (Kiln Follow Your Run UI AC-SAME-03). */
const LONG_FEEDBACK = `Also count crates${", and the crates inside those crates".repeat(8)}, to the last one.`;
type Report = { ran?: string[]; next: string; reaches?: string[]; milestones: string[]; earlier?: string[]; messages?: [string, "worked_in" | "not_worked_in"][]; changes?: string[]; draft?: { statements: string[]; leftOut: string[] } };
const report = (r: Report) => ({ result: "```kiln-report\n" + JSON.stringify({
  kilnReport: 1, ran: (r.ran ?? []).map(skill => ({ skill, title: skill })), finished: true,
  next: { kind: r.next === "build" ? "build" : "requirements", skill: r.next, title: r.next, reaches: r.reaches ?? [] },
  milestones: r.milestones.map(name => ({ name, by: r.earlier?.includes(name) ? "earlier" : "this_session" })), prdDirectory: dir,
  ...(r.messages ? { messages: r.messages.map(([id, outcome]) => ({ id, outcome })) } : {}),
  ...(r.changes ? { changes: r.changes } : {}), ...(r.draft ? { draft: r.draft } : {}),
}) + "\n```" });
const reviewSession = (content: string) => ({ actions: [{ write: { path: review, content } }, { commit: "review" }, { result: "```kiln-report\n" + JSON.stringify({ kilnReport: 1, ran: [{ skill: "stakeholder-review-package", title: "Stakeholder review" }], finished: true }) + "\n```" }, { exit: 0 }] });

function hostOnGithub() {
  const hosted = createGithubOrigin(h.sandbox, "acme", "acme-shop");
  git(h.sandbox, h.origin, "push", "-q", "--mirror", hosted.bare);
  git(h.sandbox, h.repository, "remote", "set-url", "origin", hosted.url);
  h.env.GIT_SSH_COMMAND = h.sandbox.env.GIT_SSH_COMMAND;
  return hosted;
}

async function serve() {
  server = await startLocalServer({ engine: h.engine, port: 0, folderName: folder, featureName: folder, token: h.engine.record.token });
  const origin = `http://127.0.0.1:${boundPort(server.address)}`;
  return async (path: string, body: unknown, extraHeaders: Record<string, string> = {}) => {
    const response = await fetch(`${origin}/api/${path}`, { method: "POST", headers: { Origin: origin, "X-Kiln-Token": h.engine.record.token, "Content-Type": "application/json", ...extraHeaders }, body: JSON.stringify(body) });
    return { status: response.status, body: await response.json() as Record<string, unknown> };
  };
}
const rows = () => buildSnapshot(h.engine).requirements!.rows;
const feedback = () => h.engine.record.requirements!.feedback;
const startCard = () => withRunView(buildSnapshot(h.engine)).start;
/** Moves the feature branch on origin on from a second clone, as another computer would. */
function moveOnFromAnotherClone(hosted: { bare: string }, file: string): void {
  const clone = mkdtempSync(join(h.sandbox.root, "clone-"));
  git(h.sandbox, h.sandbox.root, "clone", "-q", "-b", h.engine.record.settings.featureBranch, hosted.bare, clone);
  commitFiles(h.sandbox, clone, "notes", { [file]: "From another computer.\n" });
  git(h.sandbox, clone, "push", "-q", "origin", "HEAD");
}
/** What the start card's button and the line under it say while a session works on a review, in the order they are published (Kiln Follow Your Run UI AC-REVIEW-02). */
function buttonsWhileWorking(): string[] {
  const said: string[] = [];
  h.engine.onChange(() => { const waits = startCard()?.waits; const words = waits && [waits.for, waits.button, waits.under].filter(Boolean).join(" | "); if (words && said.at(-1) !== words) said.push(words); });
  return said;
}
/** Early stakeholder review on the Settings tab (Kiln Follow Your Run UI AC-SETTINGS-01). */
const earlyReview = () => h.engine.settingsTab.rows().find(row => row.key === "early_review");

it("applies feedback across every document at any moment without stopping the run, at both reviews and between them", async () => {
  const signals = mkdtempSync(join(tmpdir(), "kiln-feedback-"));
  const mockup = `${dir}/mockups/count.html`;
  const draftNote = { statements: ["A volunteer records each box's count.", "The total shows on the page."], leftOut: ["Accounts", "Export"] };
  const released = () => join(signals, "release");
  const refining = () => join(signals, "refining");
  h = await createHarness({ sourceBrief: "# Count boxes\n", folder, sessions: [
    // 1. The draft, with its key statements.
    { actions: [{ write: { path: prd, content: PRD } }, { commit: "draft" }, report({ ran: ["prd-writing-standards"], next: "autonomous-prd-refinement", milestones: [],
      draft: draftNote }), { exit: 0 }] },
    // 2. The refinement, which runs until released: feedback is sent meanwhile.
    { actions: [{ touch: refining() }, { waitForFile: released() }, { write: { path: prd, content: PRD + "\nRefined.\n" } }, { commit: "refine" }, report({ ran: ["autonomous-prd-refinement"], next: "technical-design-writing-standards", milestones: ["prd_refined"], draft: { statements: ["A later session proposed a different note."], leftOut: [] } }), { exit: 0 }] },
    // 3. The feedback session that applies it before the early review is made.
    { actions: [{ write: { path: prd, content: PRD + "\nRefined.\nStaff can look up a count too.\n" } }, { commit: "feedback" }, report({ next: "technical-design-writing-standards", milestones: ["prd_refined"], messages: [["m-1", "worked_in"]], changes: ["Staff can look up a count."] }), { exit: 0 }] },
    // 4. The early review.
    reviewSession("<h1>Early review</h1>"),
    // 5. Feedback at the early review, Stop here again ticked: the PRD, its assumptions and the review in one round.
    { actions: [{ write: { path: prd, content: PRD + "\nRefined.\nStaff can look up a count too.\nCounts are whole boxes.\n" } }, { write: { path: assumptions, content: "# Assumptions\nPartial boxes are excluded from the count.\n" } }, { write: { path: mockup, content: "<label>Whole boxes <input type=number step=1></label>" } }, { write: { path: review, content: "<h1>Early review, refreshed</h1>" } }, { commit: "early feedback" },
      report({ next: "technical-design-writing-standards", milestones: ["prd_refined", "review_made"], messages: [["m-2", "worked_in"]], changes: ["Counts are whole boxes.", "Added an assumption on partial boxes."] }), { exit: 0 }] },
    // 6. Feedback at the early review again, not stopping: Kiln carries on to the design without waiting.
    { actions: [{ write: { path: prd, content: PRD + "\nRefined.\nStaff can look up a count too.\nCounts are whole boxes.\nShow the date.\n" } }, { write: { path: review, content: "<h1>Early review, again</h1>" } }, { commit: "second early feedback" },
      report({ next: "technical-design-writing-standards", milestones: ["prd_refined", "review_made"], messages: [["m-3", "worked_in"]], changes: ["Shows the date."] }), { exit: 0 }] },
    // 7. The design and phase plan, held while the screen is read.
    { actions: [{ touch: join(signals, "designing") }, { waitForFile: join(signals, "design-go") }, { write: { path: design, content: DESIGN } }, { write: { path: overview, content: "<h1>Overview</h1>" } }, { write: { path: `${dir}/${phase}`, content: PHASES[phase]! } }, { commit: "design" }, report({ ran: ["technical-design-writing-standards"], next: "build", milestones: ["prd_refined", "design_ready", "requirements_finished"] }), { exit: 0 }] },
    // The design only adds files, so the early review is still current and the final review needs no session.
    // 8. The final feedback changes review inputs. The review still predates the edit, so Kiln schedules its refresh.
    { actions: [{ write: { path: prd, content: PRD + "\nStaff look up the count on the same page.\n" } }, { write: { path: design, content: DESIGN + "\nStaff lookup uses the same page.\n" } }, { write: { path: `${dir}/${phase}`, content: PHASES[phase]!.replace("# Phase 1: Return intake", "# Phase 1: Return intake and staff lookup") + "\nCovers the staff lookup.\n" } }, { commit: "final feedback" },
      report({ next: "build", milestones: ["prd_refined", "design_ready", "requirements_finished"], messages: [["m-4", "worked_in"]], changes: ["The design covers the staff lookup."] }), { exit: 0 }] },
    // 9. The design changed, so the review session refreshes the overview as well as the review.
    { actions: [{ write: { path: overview, content: "<h1>Overview, refreshed</h1>" } }, ...reviewSession("<h1>Final review, refreshed</h1><p>Staff lookup uses the same page.</p>").actions] },
    // When the feedback session itself updates the review, no separate refresh is needed.
    { actions: [{ write: { path: review, content: "<h1>Final review with staff lookup example</h1>" } }, { commit: "clarify final review" },
      report({ next: "build", milestones: ["prd_refined", "design_ready", "requirements_finished", "review_made"], messages: [["m-5", "worked_in"]], changes: ["Added a staff lookup example."] }), { exit: 0 }] },
    // 11. Resume after the design was changed by hand: a review session that refreshes the review but leaves the overview stale.
    reviewSession("<h1>Final review, nightly print</h1>"),
  ] });
  // The stand-in Claude Code takes live messages; a live-messages notice recorded for its version turns them off, so feedback waits for a fresh session.
  h.engine.record.compatibility = [{ feature: "live_messages", agentId: "claude_code", agentVersion: "2.1.332", detail: "user_message_uuids was not a list of message IDs", observedAt: new Date().toISOString() }];
  const hosted = hostOnGithub();
  const post = await serve();
  // Before Start: no feedback is taken, and the wait is on by default and can be changed.
  expect((await post("feedback", { text: "Too early." })).status).toBe(409);
  expect(buildSnapshot(h.engine).settings.waitAtEarlyReview).toEqual({ value: true, canChange: true });

  expect(await h.engine.start()).toMatchObject({ ok: true });
  await waitFor(() => existsSync(refining()));
  // AC-NOTE-01: the draft's key statements show while the refinement runs, marked as waiting for nothing.
  expect(buildSnapshot(h.engine).requirements?.draftNote).toEqual(draftNote);
  const chrome = await launchChrome();
  onTestFinished(() => chrome.close());
  const page = await chrome.open(server!.address);
  await page.waitFor('document.querySelector("#run-cards")');
  expect(await page.evaluate<string>('document.querySelector("#run-cards").textContent')).toContain("Nothing is waiting on this");
  expect(await page.evaluate<string[]>('Array.from(document.querySelectorAll("[aria-labelledby=draft-h] ol.statements li"), li => li.textContent)')).toEqual(draftNote.statements);
  expect(await page.evaluate<string>('document.querySelector("[aria-labelledby=draft-h] [data-left-out]").textContent')).toBe("Accounts Export");
  // AC-TALK-01, AC-TALK-03: feedback sent while a stage runs is accepted at once and holds nothing back.
  const sendFromScreen = async (where: "stage" | "early" | "final", message: string, showAgain = where === "final") => {
    const running = where === "stage";
    // While a stage runs its card's message field takes it (Kiln Follow Your Run UI AC-MESSAGE-01); a review has the box of its own.
    const there = running ? `document.querySelector("#run-cards [data-message-field=feedback]")` : `document.querySelector('[data-review="${where}"]') && document.querySelector("[data-resume]")`;
    await page.waitFor(`${there} && document.querySelector('textarea[aria-label="Your feedback"]')?.disabled === false`);
    const count = feedback().length;
    await page.evaluate(`(() => {
      const input = document.querySelector('textarea[aria-label="Your feedback"]');
      input.value = ${JSON.stringify(message)};
      input.dispatchEvent(new Event("input", { bubbles: true }));
    })()`);
    const button = running ? "[data-message-field=feedback] button" : "[data-action=send-feedback]";
    // The choice of what comes next names the button (Kiln Follow Your Run UI AC-REVIEW-02).
    if (!running && (where === "early") === showAgain) await page.click(`[data-after-feedback] [data-value=${showAgain ? "again" : "on"}]`);
    expect(await page.evaluate<string>(`document.querySelector('${button}').textContent.trim()`)).toBe(running ? "Send" : showAgain ? "Send feedback" : "Send, then go on");
    await page.click(button);
    await waitFor(() => feedback().length === count + 1);
    expect(feedback()[count]!.text).toBe(message);
  };
  await sendFromScreen("stage", "Staff need to look up a count too.");
  expect(feedback()[0]).toMatchObject({ id: "m-1", state: "waiting" });
  expect(h.engine.record.pause.requestedAt).toBeUndefined();
  expect(h.engine.record.liveControl).toBeUndefined();
  expect((await post("feedback", { text: "x", stopAgain: true })).status).toBe(409);
  writeFileSync(released(), "go");
  await h.engine.settled();

  // AC-TALK-02: applied by a fresh session before the stop, then the review was made; the early review waits.
  expect(h.engine.reviewStop).toBe("early");
  expect(h.engine.record.requirements!.draftNote).toEqual(draftNote);
  const calls = h.claudeCalls();
  expect(calls).toHaveLength(4);
  expect(calls[2]!.prompt).toContain("Message m-1:\nStaff need to look up a count too.");
  expect(calls[2]!.prompt).toContain("every requirements document");
  // The feedback session may push its branch, as a build phase's session does (AC-STAGE-02).
  const branch = h.engine.record.settings.featureBranch;
  expect(calls[2]!.prompt).toContain("Kiln created this worktree and branch for this PRD; it is not a shared checkout and not a parallel-session worktree.");
  expect(calls[2]!.prompt).toContain(`and push it to origin (\`git push -u origin ${branch}\`)`);
  expect(calls[2]!.prompt).not.toContain("Do not push");
  for (const field of [
    "fenced kiln-report block containing JSON", "kilnReport (1)", "skill and title of each method skill",
    "finished (true when every message is dealt with and committed)", "next (kind, skill, title, reaches",
    "milestones (an array of objects with name and by)", "prdDirectory (the repository-relative PRD path)",
    "id and outcome worked_in, or not_worked_in", "changes (short statements of what your changes did to the requirements)",
  ]) expect(calls[2]!.prompt).toContain(field);
  const refineSha = h.engine.record.requirements!.stages[1]!.pushedSha!;
  // A finished stage's session page has its commits (Kiln Follow Your Run UI AC-SESSION-01).
  expect((await h.engine.workRecord(`req-${h.engine.record.requirements!.stages[1]!.activityId}`))!.repositories.flatMap(one => one.commits).map(commit => commit.sha)).toContain(refineSha);
  expectScriptedCheckpoints(h, `req-${h.engine.record.requirements!.stages[1]!.activityId}`, ["Write", "Bash"]);
  expect(feedback()[0]).toMatchObject({ state: "applied", readAt: expect.any(String), appliedCommit: h.engine.record.requirements!.stages[2]!.pushedSha });
  // The overview is served only at the final review, even when one is on disk sooner.
  writeFileSync(join(h.engine.worktreePath, overview), "<h1>Too early</h1>");
  expect(buildSnapshot(h.engine).requirements!.review!.overviewFile).toBeUndefined();
  expect((await fetch(new URL(`/${folder}/technical-design-overview`, server!.address))).status).toBe(404);
  rmSync(join(h.engine.worktreePath, overview));
  // AC-TALK-04: the plan shows the commit that applied it, on the row it followed.
  const refined = rows().find(row => row.title === "autonomous-prd-refinement")!;
  expect(refined.pushedSha).toBe(refineSha);
  expect(refined.feedback).toEqual([{ sentAt: feedback()[0]!.at, appliedAt: feedback()[0]!.appliedAt, commit: feedback()[0]!.appliedCommit, session: expect.stringMatching(/^req-/) }]);
  // That session has no row of its own, so its words lead to it once it is over (Kiln Follow Your Run UI AC-SESSION-01).
  expect(buildSnapshot(h.engine).endedStages?.map(row => [`req-${row.activityId}`, row.title, row.state])).toContainEqual([refined.feedback![0]!.session, "Applying your feedback", "done"]);
  expect(rows().some(row => row.title === "Applying your feedback")).toBe(false);
  // Applied on the way to the stop, so the review comes with what it changed.
  expect(buildSnapshot(h.engine).requirements!.review?.whatChanged).toEqual({ items: ["Staff can look up a count."], commit: feedback()[0]!.appliedCommit });
  // AC-NOTE-02: the early review replaces the draft note.
  expect(buildSnapshot(h.engine).requirements?.draftNote).toBeUndefined();
  // AC-EARLY-05: the refinement has finished, so the wait is fixed.
  expect(buildSnapshot(h.engine).settings.waitAtEarlyReview).toEqual({ value: true, canChange: false });
  expect((await post("settings", { waitAtEarlyReview: false })).status).toBe(409);
  expect(earlyReview()).toMatchObject({ value: true, canChange: false, reason: "Waiting for you now" });

  // AC-EARLY-03, AC-EARLY-04: Send feedback with Stop here again: one round, then this stop again with what changed.
  // Requirements sessions run one at a time. Their observed process intervals account for
  // every running millisecond. Time since Start outside those intervals is waiting.
  const checkReviewTime = () => {
    const stages = h.engine.record.requirements!.stages;
    const runs = stages.flatMap(stage => h.engine.latestSession(`req-${stage.activityId}`)?.runs ?? []);
    expect(runs.length).toBe(h.claudeCalls().length);
    const runningMs = runs.reduce((sum, run) => sum + Date.parse(run.endedAt!) - Date.parse(run.startedAt), 0);
    const timing = buildSnapshot(h.engine).feature.timing!;
    expect(timing).toMatchObject({ runningMs, advancing: "waiting" });
    expect(timing.waitingMs).toBe(Date.parse(timing.asOf) - Date.parse(h.engine.record.startedAt!) - runningMs);
  };
  checkReviewTime();
  const earlyAt = h.engine.record.requirements!.review!.readySince;
  const pasted = "Stakeholder review reply\nCounting rule: Counts are whole boxes.";
  const buttons = buttonsWhileWorking();
  await sendFromScreen("early", pasted, true);
  await h.engine.settled();
  expect(h.engine.reviewStop).toBe("early");
  expect(h.claudeCalls()).toHaveLength(5);
  expect(buttons.splice(0)).toEqual(["feedback | Continue to the technical design | You see this review again once your feedback is in."]);
  const again = buildSnapshot(h.engine).requirements!.review!;
  expect(again).toMatchObject({ kind: "early", readySince: earlyAt, refreshedAt: expect.any(String),
    whatChanged: { items: ["Counts are whole boxes.", "Added an assumption on partial boxes."], commit: h.engine.record.requirements!.stages.at(-1)!.pushedSha } });
  expect(h.engine.record.requirements!.stopAgain).toBeUndefined();
  // The session that wrote the review says what the Review tab does, though the feedback session after it hands the review back (Kiln Follow Your Run UI AC-SESSION-03).
  const [wrote, applied] = h.engine.record.requirements!.stages.slice(-2);
  expect([wrote!.task, applied!.task]).toEqual(["review", "feedback"]);
  const pages = buildSnapshot(h.engine).sessionTerminals!;
  expect(pages[`req-${wrote!.activityId}`]).toMatchObject({ kind: "reopens" });
  expect(pages[`req-${applied!.activityId}`]).toEqual(pages[`req-${wrote!.activityId}`]);
  // The stop keeps one review row, and the round's commit is listed on it.
  const earlyRows = rows().filter(row => row.title === "Stakeholder review" || row.addedByKiln === "early");
  expect(earlyRows).toHaveLength(1);
  expect(earlyRows[0]!.feedback?.map(applied => applied.commit)).toEqual([feedback()[1]!.appliedCommit]);
  const earlyCommit = feedback()[1]!.appliedCommit!;
  const earlyCall = h.claudeCalls()[4]!;
  expect(earlyCall.prompt).toContain("Message m-2:\n" + pasted);
  expect(earlyCall.prompt).toContain("every requirements document");
  expect(earlyCall.args).not.toContain("--resume");
  expect(git(h.sandbox, hosted.bare, "show", earlyCommit + ":" + prd)).toContain("Counts are whole boxes.");
  expect(git(h.sandbox, hosted.bare, "show", earlyCommit + ":" + assumptions)).toContain("Partial boxes are excluded");
  expect(git(h.sandbox, hosted.bare, "show", earlyCommit + ":" + mockup)).toContain("Whole boxes <input type=number step=1>");
  expect(git(h.sandbox, hosted.bare, "show", earlyCommit + ":" + review)).toContain("Early review, refreshed");

  // Without Stop here again, Kiln carries on to the design, then stops at the final review.
  await sendFromScreen("early", "Show the date.");
  // AC-EARLY-04: while Kiln carries on, the screen shows what that round changed.
  await waitFor(() => existsSync(join(signals, "designing")), 20_000);
  expect(h.claudeCalls()[5]!.prompt).toContain("Message m-3:\nShow the date.");
  expect(buttons.splice(0)).toEqual(["feedback | Continues when your feedback is in | You can change the settings until then."]);
  expect(h.engine.reviewStop).toBeUndefined();
  h.engine.record.settings.autoMerge = true;
  expect(h.engine.accountsContext(h.engine.current!.phaseKey, false).next?.name).not.toBe("the merge");
  delete h.engine.record.settings.autoMerge;
  expect(buildSnapshot(h.engine).requirements!.whatChanged).toEqual({ kind: "early", items: ["Shows the date."], commit: feedback()[2]!.appliedCommit });
  writeFileSync(join(signals, "design-go"), "");
  await h.engine.settled();
  expect(h.engine.reviewStop).toBe("final");
  expect(buildSnapshot(h.engine).requirements!.whatChanged).toBeUndefined();
  expect(h.claudeCalls()).toHaveLength(7);
  expect(buildSnapshot(h.engine).requirements!.review?.whatChanged).toBeUndefined();
  expect(buildSnapshot(h.engine).phases.some(row => row.title === "Return intake")).toBe(true);
  // The build is what Kiln launches next from here, so its first phase says so when it would start on a fallback (Kiln Follow Your Run UI AC-PLAN-02).
  const forecast = vi.spyOn(h.engine as unknown as { forecastDecision(key: string): unknown }, "forecastDecision").mockImplementation(() => ({ choice: { agentId: "codex", model: "gpt-6.1-sol", modelName: "GPT-6.1 Sol" }, fallback: { used: true, limit: { agentId: "claude_code", label: "Weekly", percent: 97 }, threshold: 95 } }));
  const marks = vi.spyOn(h.engine, "fallbackThresholds", "get").mockReturnValue({ claude_code: 95, codex: 95, cursor: 95, antigravity: 95 });
  expect(buildSnapshot(h.engine).phases.find(row => row.title === "Return intake")!.model?.forecast).toMatchObject({ choice: { agent: "Codex" }, threshold: 95 });
  // Merge automatically makes the merge follow the build, never the requirements work still going on (AC-ACCOUNTS-02).
  const next = (key?: string) => h.engine.accountsContext(key, false).next?.name;
  h.engine.record.settings.autoMerge = true;
  expect(next()).toBe("phase 1");
  delete h.engine.record.settings.autoMerge;
  forecast.mockRestore(); marks.mockRestore();
  // AC-FINAL-02: the final review links the technical design overview beside the review, served under the review's sandbox,
  // and the feedback box takes feedback on either page (AC-FINAL-03).
  expect(buildSnapshot(h.engine).requirements!.review!.overviewFile).toBe(overview);
  await page.waitFor('document.querySelector("main.prd [data-open-overview]")');
  expect(new URL(await page.evaluate<string>('document.querySelector("main.prd [data-open-overview]").href')).pathname).toBe(`/${folder}/technical-design-overview`);
  expect(await page.evaluate<string>('document.querySelector("main.prd [data-open-review]").textContent')).toBe("Open the review");
  const overviewPage = await fetch(new URL(`/${folder}/technical-design-overview`, server!.address));
  expect(overviewPage.status).toBe(200);
  expect(await overviewPage.text()).toBe("<h1>Overview</h1>");
  const reviewPage = await fetch(new URL(`/${folder}/stakeholder-review`, server!.address));
  expect(overviewPage.headers.get("Content-Security-Policy")).toContain("sandbox allow-scripts");
  expect(overviewPage.headers.get("Content-Security-Policy")).not.toContain("allow-same-origin");
  expect(overviewPage.headers.get("Content-Security-Policy")).toBe(reviewPage.headers.get("Content-Security-Policy"));

  // AC-FINAL-02, AC-FINAL-03: feedback at the final review reaches the design and phase plan, and comes back here.
  checkReviewTime();
  const finalReady = buildSnapshot(h.engine).requirements!.review!.readySince;
  // While the feedback is worked in, the plan lists the finished review and the one that will be made again: Change is for the second (Kiln Follow Your Run UI AC-PLAN-02).
  let changed: unknown;
  const watched = h.engine.onChange(() => {
    const reviews = requirementsView(h!.engine).rows.filter(row => row.key === "kiln:final").map(row => row.state);
    if (!changed && reviews.join() === "done,next") changed = h!.engine.checkStageModelChange("kiln:final", { agentId: "claude_code", model: "sonnet", effort: "high" }, false);
  });
  await sendFromScreen("final", "The design must cover the staff lookup.");
  await h.engine.settled();
  watched();
  expect(changed).toMatchObject({ ok: true, choice: { model: "sonnet", effort: "high" } });
  expect(h.engine.reviewStop).toBe("final");
  const finalCalls = h.claudeCalls().slice(7);
  expect(finalCalls).toHaveLength(2);
  expect(finalCalls[0]!.args).not.toContain("--resume");
  expect(finalCalls[0]!.prompt).toContain("Message m-4:\nThe design must cover the staff lookup.");
  expect(finalCalls[0]!.prompt).toContain("a change reaches the technical design and the phase plan too when they are written");
  expect(finalCalls[0]!.prompt).toContain("The feedback may be about the stakeholder review or the technical design overview.");
  expect(finalCalls[0]!.prompt).toContain("Then refresh the technical design overview and the stakeholder review, each if one exists, committing the overview with or after the technical design");
  expect(finalCalls[1]!.prompt).toContain("Make or refresh the stakeholder review");
  expect(finalCalls[1]!.prompt).toContain("refresh the overview first and commit it with or after the technical design");
  expect(git(h.sandbox, hosted.bare, "show", h.engine.record.settings.featureBranch + ":" + overview)).toContain("Overview, refreshed");
  const finalCommit = feedback()[3]!.appliedCommit!;
  expect(git(h.sandbox, hosted.bare, "show", finalCommit + ":" + prd)).toContain("Staff look up the count on the same page.");
  expect(git(h.sandbox, hosted.bare, "show", finalCommit + ":" + design)).toContain("Staff lookup uses the same page.");
  expect(git(h.sandbox, hosted.bare, "show", finalCommit + ":" + dir + "/" + phase)).toContain("Covers the staff lookup.");
  expect(git(h.sandbox, hosted.bare, "show", h.engine.record.settings.featureBranch + ":" + review)).toContain("Final review, refreshed");
  const final = buildSnapshot(h.engine);
  expect(final.requirements!.review).toMatchObject({ kind: "final", readySince: finalReady, refreshedAt: expect.any(String), whatChanged: { items: ["The design covers the staff lookup."], commit: finalCommit } });
  expect(git(h.sandbox, h.engine.worktreePath, "show", `HEAD:${dir}/${phase}`)).toContain("Covers the staff lookup.");
  expect(final.phases.some(row => row.title === "Return intake and staff lookup")).toBe(true);
  expect(feedback().map(message => message.state)).toEqual(["applied", "applied", "applied", "applied"]);
  await openTab(page, "plan");
  await page.waitFor('document.querySelector("#plan-phases")?.innerText.includes("Return intake and staff lookup")');
  expect(await page.evaluate<string>('document.querySelector("#rev-h").textContent')).toBe("Your final review, with your feedback in");

  expect((await post("feedback", { text: "Add a staff lookup example to the review." })).status).toBe(202);
  await h.engine.settled();
  expect(h.engine.reviewStop).toBe("final");
  expect(h.claudeCalls()).toHaveLength(10);
  expect(h.engine.record.requirements!.review!.commit).toBe(feedback()[4]!.appliedCommit);
  expect(git(h.sandbox, hosted.bare, "show", feedback()[4]!.appliedCommit + ":" + review)).toContain("Final review with staff lookup example");
  // Every push landed on origin.
  expect(git(h.sandbox, hosted.bare, "rev-parse", h.engine.record.settings.featureBranch)).toBe(git(h.sandbox, h.engine.worktreePath, "rev-parse", "HEAD"));

  // Once the build starts, feedback is refused.
  // A design changed by hand after the overview holds the build until the overview is refreshed too, though the review was.
  const handEdit = (files: Record<string, string>, message: string) => {
    for (const [path, content] of Object.entries(files)) writeFileSync(join(h.engine.worktreePath, path), content);
    git(h.sandbox, h.engine.worktreePath, "add", ...Object.keys(files));
    git(h.sandbox, h.engine.worktreePath, "commit", "-qm", message);
  };
  handEdit({ [design]: DESIGN + "\nStaff lookup uses the same page.\nCounts print nightly.\n", [review]: "<h1>Final review with nightly print</h1>" }, "design by hand");
  expect(await h.engine.startRequirementsBuild(true)).toMatchObject({ ok: false, reason: "The technical design overview needs refreshing. Press Recheck the documents." });
  expect(startCard()!.holds).toEqual([{ key: "review", text: "The technical design overview needs refreshing. Press Recheck the documents.", settle: { tab: "review" } }]);
  const byHand = git(h.sandbox, h.engine.worktreePath, "rev-parse", "HEAD").trim();
  // Resume has the overview refreshed; a review session that leaves it stale stops at Needs you, naming it.
  expect(await h.engine.resume()).toMatchObject({ ok: true });
  await h.engine.settled();
  expect(h.claudeCalls()).toHaveLength(11);
  expect(h.claudeCalls()[10]!.prompt).toContain("refresh the overview first and commit it with or after the technical design");
  const stopped = h.engine.stoppedPhaseKey()!;
  expect(h.engine.record.phases[stopped]?.stop?.checks.find(check => check.name === "Review current")?.facts).toEqual([`${overview} needs refreshing after ${byHand}.`]);
  // Both pages refreshed by hand, in one commit, settle it: Check again returns to the final review and the build starts.
  handEdit({ [overview]: "<h1>Overview with nightly print</h1>", [review]: "<h1>Final review with nightly print, last</h1>" }, "both pages by hand");
  expect(await h.engine.checkAgain()).toMatchObject({ ok: true });
  await h.engine.settled();
  expect(h.engine.reviewStop).toBe("final");
  const built = await h.engine.startRequirementsBuild(true);
  expect(built, JSON.stringify(built)).toMatchObject({ ok: true });
  expect((await post("feedback", { text: "Late." })).status).toBe(409);
});

it("stops a feedback session that leaves a message unworked, and with the wait off makes the early review and carries on", async () => {
  const signals = mkdtempSync(join(tmpdir(), "kiln-feedback-"));
  const released = () => join(signals, "release");
  const drafting = () => join(signals, "drafting");
  h = await createHarness({ sourceBrief: "# Count boxes\n", folder, sessions: [
    { actions: [{ touch: drafting() }, { waitForFile: released() }, { write: { path: prd, content: PRD } }, { commit: "draft" }, report({ ran: ["prd-writing-standards"], next: "autonomous-prd-refinement", milestones: [] }), { exit: 0 }] },
    { actions: [{ write: { path: prd, content: PRD + "\nPartly.\n" } }, { commit: "feedback" }, report({ next: "autonomous-prd-refinement", milestones: [], messages: [["m-1", "not_worked_in"]] }), { exit: 0 }] },
    { actions: [{ touch: join(signals, "refining") }, { waitForFile: join(signals, "finish-refinement") }, { write: { path: prd, content: PRD + "\nRefined.\n" } }, { commit: "refine" }, report({ ran: ["autonomous-prd-refinement"], next: "technical-design-writing-standards", milestones: ["prd_refined"] }), { exit: 0 }] },
    reviewSession("<h1>Early review</h1>"),
    { actions: [{ write: { path: design, content: DESIGN } }, { commit: "design" }, report({ ran: ["technical-design-writing-standards"], next: "build", milestones: ["prd_refined", "design_ready", "requirements_finished"] }), { exit: 0 }] },
  ] });
  // The stand-in Claude Code takes live messages; a live-messages notice recorded for its version turns them off, so feedback waits for a fresh session.
  h.engine.record.compatibility = [{ feature: "live_messages", agentId: "claude_code", agentVersion: "2.1.332", detail: "user_message_uuids was not a list of message IDs", observedAt: new Date().toISOString() }];
  const post = await serve();
  expect((await post("settings", { waitAtEarlyReview: false })).status).toBe(200);
  expect(h.engine.record.settings.waitAtEarlyReview).toBe(false);
  expect((await post("settings", { waitAtEarlyReview: true })).status).toBe(200);
  expect(await h.engine.start()).toMatchObject({ ok: true });
  // Feedback to a session that takes no live messages waits, and is applied before the next stage.
  await waitFor(() => existsSync(drafting()));
  expect((await post("feedback", { text: LONG_FEEDBACK })).status).toBe(202);
  expect(buildSnapshot(h.engine).requirements?.feedbackTo).toBe("next_session");
  writeFileSync(released(), "go");
  await h.engine.settled();
  // The feedback session left m-1 unworked: Needs you names it, and no second feedback session is run.
  const stopped = h.engine.stoppedPhaseKey()!;
  expect(h.engine.record.phases[stopped]?.stop?.checks.find(check => check.name === "Feedback worked in")?.facts).toEqual([`m-1 was not worked in: ${LONG_FEEDBACK}`]);
  expect(feedback()[0]).toMatchObject({ state: "read" });
  expect(h.claudeCalls()).toHaveLength(2);
  // Check again with everything committed settles it as applied; a reply given at Resume when the checks pass becomes feedback.
  expect(await h.engine.checkAgain()).toMatchObject({ ok: true });
  try {
    await waitFor(() => existsSync(join(signals, "refining")));
    expect(buildSnapshot(h.engine).settings.waitAtEarlyReview).toEqual({ value: true, canChange: true });
    expect((await post("settings", { waitAtEarlyReview: false })).status).toBe(200);
  } finally { writeFileSync(join(signals, "finish-refinement"), "go"); }
  await h.engine.settled();
  expect(buildSnapshot(h.engine).settings.waitAtEarlyReview).toEqual({ value: false, canChange: false });
  expect((await post("settings", { waitAtEarlyReview: true })).status).toBe(409);
  // Going back to the defaults puts back only what can still change; the finished review keeps what it ran with (Kiln Follow Your Run UI AC-DEFAULTS-02).
  expect(h.engine.settingsTab.view()).toMatchObject({ standing: "own", canGoBack: true });
  expect((await post("settings-defaults", { action: "go_back", revision: h.engine.settingsTab.view().revision })).status).toBe(200);
  expect(h.engine.settingsTab.view().standing).toBe("defaults");
  expect(h.engine.record).not.toHaveProperty("settingsChangedHere");
  expect(earlyReview()).toMatchObject({ value: false, canChange: false, reason: "Carried on without you" });
  expect(feedback()[0]).toMatchObject({ state: "applied" });
  // AC-EARLY-05: with the wait off, the early review is made and Kiln goes on to the design without stopping, then stops at the final review.
  expect(h.claudeCalls()).toHaveLength(5);
  expect(h.claudeCalls()[3]!.prompt).toContain("Make or refresh the stakeholder review");
  expect(h.engine.record.requirements!.earlyReviewHeld).toBe(true);
  expect(buildSnapshot(h.engine).requirements).toMatchObject({ earlyReviewPassed: true });
  expect(h.engine.record.requirements!.stages.find(stage => stage.key === "kiln:early")?.pushedSha).toBeTruthy();
  // The design stage ran straight after the early review session: nothing waited at the early review.
  expect(h.claudeCalls()[4]!.prompt).not.toContain("Make or refresh the stakeholder review");
  expect(h.engine.reviewStop).toBe("final");
  // AC-NOTE-01: the draft report gave no key statements, so none are shown.
  expect(h.engine.record.requirements!.draftNote).toBeUndefined();
});

it("turns a reply given at a requirements Needs you whose checks pass into feedback", async () => {
  h = await createHarness({ sourceBrief: "# Count boxes\n", folder, sessions: [
    { actions: [{ write: { path: prd, content: PRD } }, { result: "Drafted, but I left it uncommitted." }, { exit: 0 }] },
    { actions: [{ write: { path: prd, content: PRD + "\nWith crates.\n" } }, { commit: "feedback" }, report({ next: "autonomous-prd-refinement", milestones: [], messages: [["m-1", "worked_in"]], changes: ["Counts crates."], draft: { statements: ["Feedback did not draft the PRD."], leftOut: [] } }), { exit: 0 }] },
    { actions: [{ result: "Stopping here." }, { exit: 0 }] },
  ] });
  expect(await h.engine.start()).toMatchObject({ ok: true });
  await h.engine.settled();
  expect(h.engine.stoppedPhaseKey()).toBeTruthy();
  git(h.sandbox, h.engine.worktreePath, "add", prd);
  git(h.sandbox, h.engine.worktreePath, "commit", "-qm", "draft by hand");
  expect(await h.engine.resume({ note: "Also count crates." })).toMatchObject({ ok: true });
  await h.engine.settled();
  expect(feedback()[0]).toMatchObject({ id: "m-1", text: "Also count crates.", state: "applied" });
  expect(h.claudeCalls()[1]!.prompt).toContain("Message m-1:\nAlso count crates.");
  expect(buildSnapshot(h.engine).requirements?.draftNote).toBeUndefined();
});

it.each([true, false])("uses the next stage's draft note only if it creates the PRD (hand draft already committed: %s)", async handDraft => {
  const draft = { statements: ["Volunteers count crates."], leftOut: ["Accounts"] };
  h = await createHarness({ sourceBrief: "# Count boxes\n", folder, sessions: [
    { actions: [{ result: "I need a decision." }, { exit: 0 }] },
    { actions: [{ write: { path: prd, content: PRD + "\nCount crates.\n" } }, { commit: "requirements stage" },
      report({ ran: [handDraft ? "refine" : "draft"], next: "design", milestones: [], draft }), { exit: 0 }] },
    { actions: [{ result: "Stop here." }, { exit: 0 }] },
  ] });
  expect(await h.engine.start()).toMatchObject({ ok: true });
  await h.engine.settled();
  if (handDraft) commitFiles(h.sandbox, h.engine.worktreePath, dir, { [folder + "-prd.md"]: PRD });
  expect(await h.engine.checkAgain()).toMatchObject({ ok: true });
  await h.engine.settled();
  expect(h.engine.record.prdDirectory).toBe(dir);
  expect(buildSnapshot(h.engine).requirements?.draftNote).toEqual(handDraft ? undefined : draft);
});

it("lists feedback applied before any stage ran on the first row of the plan (AC-TALK-04)", async () => {
  h = await createHarness({ sourceBrief: "# Count boxes\n", folder, sessions: [{ actions: [{ result: "Not finished." }, { exit: 0 }] }] });
  expect(await h.engine.start()).toMatchObject({ ok: true });
  await h.engine.settled();
  // The record as a run leaves it when feedback waiting at the first launch was applied by the first session, before any stage ran.
  const state = h.engine.record.requirements!;
  const at = new Date().toISOString();
  const commit = git(h.sandbox, h.engine.worktreePath, "rev-parse", "HEAD");
  state.stages = [{ activityId: "applied-first", key: "kiln:feedback#1", task: "feedback", ran: [], reaches: [], startedAt: at, pushedSha: commit, messageIds: ["m-1"] },
    { activityId: "draft", key: "prd-writing-standards#1", task: "stage", ran: [{ skill: "prd-writing-standards", title: "Write the PRD" }], reaches: [], startedAt: at, pushedSha: commit }];
  state.feedback = [{ id: "m-1", text: "Counts are whole boxes.", at, state: "applied", appliedAt: at, appliedCommit: commit, appliedBy: "applied-first" }];
  const first = rows()[0]!;
  expect(first).toMatchObject({ key: "prd-writing-standards#1", feedback: [{ sentAt: at, appliedAt: at, commit }] });
  // With no stage after it yet, the first row of the plan carries it.
  state.stages = state.stages.slice(0, 1);
  expect(rows()[0]).toMatchObject({ key: "kiln:next", feedback: [{ sentAt: at, appliedAt: at, commit }] });
  // AC-EARLY-04: What changed shows only the round sent at the review, not feedback applied after the next stage started.
  const t = (n: number) => new Date(Date.parse(at) + n * 1000).toISOString();
  state.review = { kind: "early", file: "docs/prds/count-boxes/count-boxes-stakeholder-review.html", commit, readySince: at, feedbackSentAt: t(1) };
  state.stages = [
    { activityId: "round", key: "kiln:feedback#1", task: "feedback", ran: [], reaches: [], startedAt: t(2), pushedSha: "a".repeat(40), report: { ran: [], finished: true, changes: ["Shows the date."] } },
    { activityId: "design", key: "technical-design-writing-standards#1", task: "stage", ran: [{ skill: "technical-design-writing-standards", title: "Technical design" }], reaches: [], startedAt: t(3), pushedSha: commit },
    { activityId: "later", key: "kiln:feedback#2", task: "feedback", ran: [], reaches: [], startedAt: t(4), pushedSha: "b".repeat(40), report: { ran: [], finished: true, changes: ["Later change."] } },
  ];
  expect(buildSnapshot(h.engine).requirements!.whatChanged).toEqual({ kind: "early", items: ["Shows the date."], commit: "a".repeat(40) });
});

it("refuses feedback over 32 KiB and malformed feedback, and takes a pasted reply up to the limit", async () => {
  h = await createHarness({ sourceBrief: "# Count boxes\n", folder, sessions: [
    { actions: [{ result: "Not finished." }, { exit: 0 }] },
  ] });
  const post = await serve();
  expect(await h.engine.start()).toMatchObject({ ok: true });
  await h.engine.settled();
  expect((await post("feedback", { text: "x".repeat(32 * 1024 + 1) })).status).toBe(413);
  expect((await post("feedback", { text: "a\0b" })).status).toBe(400);
  expect((await post("feedback", { text: "   " })).status).toBe(400);
  expect((await post("feedback", { text: "x", extra: true })).status).toBe(400);
  const pasted = "Reply\n" + "y".repeat(32 * 1024 - 6);
  const answer = await post("feedback", { text: pasted });
  expect(answer.status, JSON.stringify(answer.body)).toBe(202);
  expect(feedback()[0]).toMatchObject({ text: pasted, state: "waiting" });
});

it.skipIf(process.platform !== "darwin")("delivers a short message live to the running stage with its id line, and leaves a long one for a fresh session, with no hold", async () => {
  h = await createHarness({ sourceBrief: "# Count boxes\n", folder, sessions: [
    { actions: [{ text: "Drafting." }, { liveMessages: 1 }, { write: { path: prd, content: PRD } }, { commit: "draft" },
      report({ ran: ["prd-writing-standards"], next: "autonomous-prd-refinement", milestones: [], messages: [["m-2", "worked_in"]] }), { exit: 0 }] },
    { actions: [{ write: { path: prd, content: PRD + "\nThe long reply, worked in.\n" } }, { commit: "feedback" }, report({ next: "autonomous-prd-refinement", milestones: [], messages: [["m-1", "worked_in"]], changes: ["Worked in the review reply."] }), { exit: 0 }] },
    { actions: [{ result: "Not finished." }, { exit: 0 }] },
  ] });
  h.env.KILN_STANDIN_VERSION = "2.1.311";
  mkdirSync(join(h.env.CLAUDE_CONFIG_DIR!, "sessions"), { recursive: true });
  const post = await serve();
  expect(await h.engine.start()).toMatchObject({ ok: true });
  // The stage takes live feedback once Kiln has finished applying the instruction that launched it; on a slow machine that
  // finishes after the stage goes live, and feedback sent before then is refused as busy.
  await waitFor(() => h.engine.feedbackGoesLive() && !h.engine.commands.busy);
  expect(buildSnapshot(h.engine).requirements?.feedbackTo).toBe("running_session");
  // Over 4,000 characters: never delivered live; it waits.
  const long = "Reply: " + "z".repeat(4100);
  expect((await post("feedback", { text: long })).status).toBe(202);
  expect(feedback()[0]).toMatchObject({ id: "m-1", state: "waiting" });
  // Message Claude aimed at the requirements session joins the same list and is delivered at once.
  const target = h.engine.liveTarget()!;
  // The browser's Message Claude takes it (AC-STAGE-04).
  expect(h.engine.liveView()!.input).toMatchObject({ available: true, reason: "Kiln sends this as feedback: this stage's session reads it at its next opportunity.", feedback: true });
  const live = await post("live/message", { instructionId: "live-1", target, text: "Boxes can be empty." });
  expect(live.status, JSON.stringify(live.body)).toBe(202);
  expect(live.body.outcome).toBe("feedback_delivered");
  await h.engine.settled();
  const stagePrompt = h.claudeCalls()[0]!.prompt;
  expect(stagePrompt).toContain(`opening with a line "Kiln feedback <id>:", is the person's feedback: work it into this stage as the installed method directs for feedback`);
  expect(stagePrompt).toContain("one object per feedback message you read, with its id and outcome worked_in, or not_worked_in");
  const inputs = readFileSync(`${h.scenarioPath}.live-inputs.jsonl`, "utf8").trim().split("\n").map(line => JSON.parse(line) as { message: { content: string } });
  expect(inputs.map(input => input.message.content)).toEqual(["Kiln feedback m-2:\nBoxes can be empty."]);
  expect(h.engine.record.liveControl).toBeUndefined();
  const [first, second] = feedback();
  expect(second).toMatchObject({ id: "m-2", state: "applied", readAt: expect.any(String), appliedCommit: h.engine.record.requirements!.stages[0]!.pushedSha });
  // The long message was applied by a fresh session before the next stage.
  expect(first).toMatchObject({ state: "applied", appliedCommit: h.engine.record.requirements!.stages[1]!.pushedSha });
  expect(h.claudeCalls()[1]!.prompt).toContain("Message m-1:\n" + long);
  expect(h.claudeCalls()).toHaveLength(3);
});

it.skipIf(process.platform !== "darwin")("leaves feedback waiting when the running stage's billing turned into a separate route, and delivers it when only an account reading failed (Kiln Cursor CLI and Ordered Fallbacks AC-SPEND-04)", async () => {
  const signals = mkdtempSync(join(tmpdir(), "kiln-feedback-billing-"));
  onTestFinished(() => rmSync(signals, { recursive: true, force: true }));
  h = await createHarness({ sourceBrief: "# Count boxes\n", folder, sessions: [
    { actions: [{ text: "Drafting." }, { liveMessages: 1 }, { waitForFile: join(signals, "account-read") }, { write: { path: prd, content: PRD } }, { commit: "draft" },
      report({ ran: ["prd-writing-standards"], next: "autonomous-prd-refinement", milestones: [], messages: [["m-2", "worked_in"]] }), { exit: 0 }] },
    { actions: [{ result: "Not finished." }, { exit: 0 }] },
  ] });
  h.env.KILN_STANDIN_VERSION = "2.1.311";
  mkdirSync(join(h.env.CLAUDE_CONFIG_DIR!, "sessions"), { recursive: true });
  expect(await h.engine.start()).toMatchObject({ ok: true });
  await waitFor(() => h.engine.feedbackGoesLive());
  h.env.ANTHROPIC_API_KEY = "feedback-canary";
  expect(await h.engine.addFeedback("Count crates too.")).toEqual({ ok: true, outcome: "feedback_sent" });
  expect(feedback()[0]).toMatchObject({ id: "m-1", state: "waiting" });
  expect(h.engine.feedbackGoesLive()).toBe(true);
  delete h.env.ANTHROPIC_API_KEY;
  h.env.KILN_STANDIN_ACCOUNT = join(h.sandbox.root, "unreadable-account.json");
  writeFileSync(h.env.KILN_STANDIN_ACCOUNT, "unreadable");
  expect(await h.engine.addFeedback("Boxes can be empty.")).toEqual({ ok: true, outcome: "feedback_delivered" });
  delete h.env.KILN_STANDIN_ACCOUNT;
  await h.engine.refreshAgents();
  writeFileSync(join(signals, "account-read"), "");
  await h.engine.settled();
  const inputs = readFileSync(`${h.scenarioPath}.live-inputs.jsonl`, "utf8").trim().split("\n").map(line => JSON.parse(line) as { message: { content: string } });
  expect(inputs.map(input => input.message.content)).toEqual(["Kiln feedback m-2:\nBoxes can be empty."]);
  // The message that waited went to a fresh session after the stage.
  expect(h.claudeCalls()[1]!.prompt).toContain("Message m-1:\nCount crates too.");
});

it.skipIf(process.platform !== "darwin")("replays a recorded live message and the resulting criterion in the drafting stage's pushed PRD (AC-TALK-01)", async () => {
  const proof = JSON.parse(readFileSync(new URL("../../test/fixtures/requirements-live-feedback.json", import.meta.url), "utf8")) as {
    brief: string; prompt: string; liveInput: string; prd: string; report: object;
  };
  const briefFile = "source-material/count-cards/count-cards-brief.md";
  const document = "docs/prds/count-cards/count-cards-prd.md";
  h = await createHarness({ sourceBrief: proof.brief, folder: "count-cards", sessions: [] });
  const origin = hostOnGithub();
  const matched = join(h.sandbox.root, "matched-live-feedback");
  writeFileSync(h.scenarioPath, JSON.stringify({ sessions: [
    { actions: [{ text: "Drafting." }, { liveMessages: 1 }, { waitForFile: matched },
      { write: { path: document, content: proof.prd } }, { commit: "draft from recorded live feedback" },
      { result: "```kiln-report\n" + JSON.stringify(proof.report) + "\n```" }, { exit: 0 }] },
    { actions: [{ result: "Stop here." }, { exit: 0 }] },
  ] }));
  h.env.KILN_STANDIN_VERSION = "2.1.311";
  mkdirSync(join(h.env.CLAUDE_CONFIG_DIR!, "sessions"), { recursive: true });
  const post = await serve();
  expect(await h.engine.start()).toMatchObject({ ok: true });
  try {
    // The controller can open the input pipe before the child records its launch.
    await waitFor(() => h.engine.feedbackGoesLive() && h.claudeCalls().length > 0);
    const call = h.claudeCalls()[0]!;
    const entry = join(h.env.CLAUDE_CONFIG_DIR!, "skills", "using-the-enso-method", "SKILL.md");
    const work = "Count cards\n" + briefFile + " at " + h.engine.record.origin!.commit;
    expect(asRecordedBeforeQuestions(call.prompt).trim()).toBe(proof.prompt.replace("{entrySkill}", entry).replace("{work}", work).replace("{worktree}", call.cwd).trim());
    expect(git(h.sandbox, call.cwd, "show", "HEAD:" + briefFile)).toBe(proof.brief);
    expect(git(h.sandbox, call.cwd, "branch", "--show-current").trim()).toBe("feature/count-cards");
    const sent = await post("feedback", { text: "The page should also show how many boxes have been counted, beside the total." });
    expect(sent.body.outcome).toBe("feedback_delivered");
    const input = JSON.parse(readFileSync(h.scenarioPath + ".live-inputs.jsonl", "utf8").trim());
    expect(input.message.content).toBe(proof.liveInput);
  } finally { writeFileSync(matched, ""); }
  await h.engine.settled();
  const draft = h.engine.record.requirements!.stages[0]!;
  expect(feedback()).toMatchObject([{ id: "m-1", state: "applied", appliedCommit: draft.pushedSha }]);
  const committed = git(h.sandbox, origin.bare, "show", draft.pushedSha + ":" + document);
  expect(committed).toContain("**AC-TALLY-03 — The number of boxes counted is shown beside the total.**");
});

it("takes feedback and the early review setting from the terminal, and shows the feedback in kiln status", async () => {
  h = await createHarness({ sourceBrief: "# Count boxes\n", folder, sessions: [{ actions: [{ result: "Not finished." }, { exit: 0 }] }] });
  expect(await h.engine.start()).toMatchObject({ ok: true });
  await h.engine.settled();
  const post = await serve();
  writeJsonAtomically(join(h.stateDirectory, "instance.lock"), { pid: process.pid, processStartTime: await processStartTime(process.pid), port: boundPort(server!.address) });
  const path = join(h.repository, "source-material", folder);
  const cli = async (args: string[]) => {
    const child = spawn(process.execPath, [fileURLToPath(new URL("../../dist/cli.js", import.meta.url)), ...args], { cwd: h.sandbox.root, env: h.env, stdio: ["ignore", "pipe", "pipe"] });
    let stdout = ""; let stderr = ""; child.stdout.on("data", data => stdout += String(data)); child.stderr.on("data", data => stderr += String(data));
    const code = await new Promise<number | null>((resolve, reject) => { child.once("error", reject); child.once("close", resolve); });
    return { code, stdout, stderr, json: () => JSON.parse(stdout) as Record<string, unknown> };
  };
  const token = async () => (await cli(["status", path, "--json"])).json().status_token as string;
  const file = join(h.sandbox.root, "reply.txt");
  writeFileSync(file, "From the review reply: count crates as well.\n");
  const sent = await cli(["feedback", path, "--file", file, "--only-if-status-matches", await token(), "--command-id", "fb-1", "--json"]);
  expect(sent.code, sent.stdout + sent.stderr).toBe(0);
  expect(sent.json().ok).toBe(true);
  await h.engine.commands.settled();
  expect(h.engine.commands.lookup("fb-1").operation).toMatchObject({ state: "completed", outcome: "feedback_sent" });
  // The status token binds the run only, so a token from before the feedback still sends more.
  const old = await token();
  expect((await cli(["feedback", path, "--text", "And pallets.", "--only-if-status-matches", old, "--command-id", "fb-2", "--json"])).code).toBe(0);
  await h.engine.commands.settled();
  // --stop-again away from the early review is refused when the instruction is applied, and adds nothing.
  expect((await cli(["feedback", path, "--text", "x", "--stop-again", "--only-if-status-matches", old, "--command-id", "fb-3", "--json"])).code).toBe(0);
  await h.engine.commands.settled();
  expect(h.engine.commands.lookup("fb-3").operation).toMatchObject({ state: "failed", reason: "Stop here again is offered only at the early review." });
  // `kiln message` aimed at a requirements session joins the same list.
  const said = join(h.sandbox.root, "said.txt");
  writeFileSync(said, "Count bins too.");
  const message = await cli(["message", path, "--message-file", said, "--only-if-status-matches", await token(), "--command-id", "msg-1", "--json"]);
  expect(message.code, message.stdout + message.stderr).toBe(0);
  await h.engine.commands.settled();
  // Over Message Claude's 4,000 characters, as a pasted review reply often is: feedback for a fresh session, not refused, from the terminal and the browser (AC-TALK-01).
  const pasted = "Reply: " + "r".repeat(4100);
  writeFileSync(said, pasted);
  const long = await cli(["message", path, "--message-file", said, "--only-if-status-matches", await token(), "--command-id", "msg-2", "--json"]);
  expect(long.code, long.stdout + long.stderr).toBe(0);
  await h.engine.commands.settled();
  expect(h.engine.commands.lookup("msg-2").operation).toMatchObject({ state: "completed", outcome: "feedback_sent" });
  const target = { executionId: h.engine.record.executionId!, activityId: "a", activityKey: "a", sessionId: "s", providerSessionId: "p", attemptId: "t" };
  const browser = await post("live/message", { instructionId: "live-long", target, text: pasted + " Pallets." });
  expect(browser.status, JSON.stringify(browser.body)).toBe(202);
  expect(browser.body.outcome).toBe("feedback_sent");
  // Over feedback's own 32 KiB, it is refused.
  expect(await post("live/message", { instructionId: "live-huge", target, text: "x".repeat(32 * 1024 + 1) })).toMatchObject({ status: 413, body: { code: "input_too_large" } });
  const status = await cli(["status", path, "--json"]);
  expect((status.json().requirements as { feedback: { text: string; state: string }[] }).feedback).toMatchObject([{ text: "From the review reply: count crates as well.\n", state: "waiting" }, { text: "And pallets.", state: "waiting" }, { text: "Count bins too.", state: "waiting" }, { text: pasted, state: "waiting" }, { text: pasted + " Pallets.", state: "waiting" }]);
  expect((await cli(["status", path])).stdout).toContain("Feedback m-2 · waiting · And pallets.");
  const off = await cli(["settings", path, "--wait-at-early-review", "off", "--only-if-status-matches", await token(), "--command-id", "wait-off", "--json"]);
  expect(off.code, off.stdout + off.stderr).toBe(0);
  await h.engine.commands.settled();
  expect(h.engine.record.settings.waitAtEarlyReview).toBe(false);
  expect((await cli(["settings", path, "--json"])).json().data).toMatchObject({ wait_at_early_review: false });
  const on = await cli(["settings", path, "--wait-at-early-review", "on", "--only-if-status-matches", await token(), "--command-id", "wait-on", "--json"]);
  expect(on.code, on.stdout + on.stderr).toBe(0);
  await h.engine.commands.settled();
  expect(buildSnapshot(h.engine).settings.waitAtEarlyReview).toMatchObject({ value: true });
});

it("applies feedback sent while the stop's review is being made, and refreshes the review, before the stop", async () => {
  const signals = mkdtempSync(join(tmpdir(), "kiln-feedback-"));
  h = await createHarness({ sourceBrief: "# Count boxes\n", folder, sessions: [
    { actions: [{ write: { path: prd, content: PRD } }, { commit: "draft" }, report({ ran: ["prd-writing-standards"], next: "autonomous-prd-refinement", milestones: [] }), { exit: 0 }] },
    { actions: [{ write: { path: prd, content: PRD + "\nRefined.\n" } }, { commit: "refine" }, report({ ran: ["autonomous-prd-refinement"], next: "technical-design-writing-standards", milestones: ["prd_refined"] }), { exit: 0 }] },
    { actions: [{ touch: join(signals, "reviewing") }, { waitForFile: join(signals, "release") }, { write: { path: review, content: "<h1>Early review</h1>" } }, { commit: "review" }, { result: "```kiln-report\n" + JSON.stringify({ kilnReport: 1, ran: [{ skill: "stakeholder-review-package", title: "Stakeholder review" }], finished: true }) + "\n```" }, { exit: 0 }] },
    { actions: [{ write: { path: prd, content: PRD + "\nRefined.\nWith crates.\n" } }, { write: { path: review, content: "<h1>Early review, with crates</h1>" } }, { commit: "feedback" }, report({ next: "technical-design-writing-standards", milestones: ["prd_refined", "review_made"], messages: [["m-1", "worked_in"]], changes: ["Counts crates."] }), { exit: 0 }] },
    { actions: [{ touch: join(signals, "refreshing") }, { waitForFile: join(signals, "refreshed") }, ...reviewSession("<h1>Early review, refreshed</h1>").actions] },
    { actions: [{ touch: join(signals, "working") }, { waitForFile: join(signals, "worked") }, { write: { path: prd, content: PRD + "\nWith pallets.\n" } }, { commit: "pallets" }, report({ next: "technical-design-writing-standards", milestones: ["prd_refined"], messages: [["m-2", "worked_in"]], changes: ["Counts pallets."] }), { exit: 0 }] },
    reviewSession("<h1>Early review, with pallets</h1>"),
  ] });
  const post = await serve();
  expect(await h.engine.start()).toMatchObject({ ok: true });
  await waitFor(() => existsSync(join(signals, "reviewing")));
  // A review session takes no live messages: it waits.
  expect(buildSnapshot(h.engine).requirements?.feedbackTo).toBe("next_session");
  expect((await post("feedback", { text: "Count crates too." })).status).toBe(202);
  expect(feedback()[0]).toMatchObject({ state: "waiting" });
  writeFileSync(join(signals, "release"), "go");
  await h.engine.settled();
  expect(h.engine.reviewStop).toBe("early");
  expect(h.claudeCalls()).toHaveLength(4);
  expect(h.claudeCalls()[3]!.prompt).toContain("Message m-1:\nCount crates too.");
  expect(feedback()[0]).toMatchObject({ state: "applied" });
  expect(buildSnapshot(h.engine).requirements!.review).toMatchObject({ kind: "early", whatChanged: { items: ["Counts crates."] } });
  expect(git(h.sandbox, h.engine.worktreePath, "show", "HEAD:" + review)).toContain("with crates");

  // Feedback sent while the early review is refreshed takes the choice to stop there again (Kiln Follow Your Run UI AC-REVIEW-02).
  writeFileSync(join(h.engine.worktreePath, prd), PRD + "\nEdited by hand.\n");
  git(h.sandbox, h.engine.worktreePath, "commit", "-qam", "edit by hand");
  expect(await h.engine.resume()).toMatchObject({ ok: true });
  await waitFor(() => existsSync(join(signals, "refreshing")));
  // Sent from the card of the session that refreshes it, with the choice under the field there.
  const chrome = await launchChrome();
  onTestFinished(() => chrome.close());
  const page = await chrome.open(server!.address);
  const field = "[data-message-field=feedback]";
  await page.waitFor(`document.querySelector("${field} [data-after-feedback] [data-value=again]") && document.querySelector("${field} textarea")?.disabled === false`);
  await page.evaluate(`(() => { const input = document.querySelector("${field} textarea"); input.value = "Count pallets."; input.dispatchEvent(new Event("input", { bubbles: true })); })()`);
  await page.click(`${field} [data-after-feedback] [data-value=again]`);
  await page.click(`${field} .row button`);
  await waitFor(() => feedback().length === 2);
  expect(buildSnapshot(h.engine).requirements).toMatchObject({ atReview: "early", refreshing: "feedback" });
  expect(startCard()!.waits).toMatchObject({ for: "feedback", button: "Continue to the technical design", under: "You see this review again once your feedback is in." });
  writeFileSync(join(signals, "refreshed"), "go");
  await waitFor(() => existsSync(join(signals, "working")));
  // Paused before it is made again, the review is what comes next, once, also with no plan read (AC-JOURNEY-03).
  expect(h.engine.pause()).toEqual({ ok: true });
  writeFileSync(join(signals, "worked"), "go");
  await h.engine.settled();
  const paused = withRunView(buildSnapshot(h.engine));
  expect(paused).toMatchObject({ feature: { state: "paused" }, journey: { marker: { words: "Paused · before early stakeholder review" } } });
  expect(paused.requirements!.rows.filter(row => row.key === "kiln:early" && row.state === "next")).toHaveLength(1);
  expect(await h.engine.start()).toMatchObject({ ok: true });
  await h.engine.settled();
  expect([h.engine.reviewStop, h.claudeCalls().length]).toEqual(["early", 7]);
  // Once made, it isn't what comes next either, in the moment before Kiln waits at it (Kiln Follow Your Run UI AC-PLAN-02).
  const passed = vi.spyOn(h.engine, "reviewStop", "get").mockReturnValue(undefined);
  h.engine.record.requirements!.earlyReviewHeld = false;
  expect(h.engine.noPlanReview()).toMatchObject({ key: "kiln:early" });
  expect(h.engine.unfinishedActivityKeys()).toEqual([]);
  passed.mockRestore();
});

it.skipIf(process.platform !== "darwin")("sends a delivered message the session never confirmed back to waiting for a fresh session, with no hold", async () => {
  h = await createHarness({ sourceBrief: "# Count boxes\n", folder, sessions: [
    // The session ends with the message written but never confirmed read.
    { actions: [{ text: "Drafting." }, { liveMessages: 1, uncorrelated: true, exitAfter: true }] },
    { actions: [{ write: { path: prd, content: PRD + "\nWorked in.\n" } }, { commit: "feedback" }, report({ next: "prd-writing-standards", milestones: [], messages: [["m-1", "worked_in"]] }), { exit: 0 }] },
    { actions: [{ result: "Not finished." }, { exit: 0 }] },
  ] });
  h.env.KILN_STANDIN_VERSION = "2.1.311";
  mkdirSync(join(h.env.CLAUDE_CONFIG_DIR!, "sessions"), { recursive: true });
  const post = await serve();
  expect(await h.engine.start()).toMatchObject({ ok: true });
  // As above: feedback sent while Kiln still applies the launch's instruction is refused as busy.
  await waitFor(() => h.engine.feedbackGoesLive() && !h.engine.commands.busy);
  expect((await post("feedback", { text: "Boxes can be empty." })).body.outcome).toBe("feedback_delivered");
  await h.engine.settled();
  // AC-TALK-02: never shown as read, waiting again with no delivery hold, while the stage waits at Needs you.
  expect(h.engine.stoppedPhaseKey()).toBeTruthy();
  expect(h.engine.record.liveControl).toBeUndefined();
  expect(feedback()[0]).toMatchObject({ state: "waiting" });
  expect(feedback()[0]!.readAt).toBeUndefined();
  expect(h.claudeCalls()).toHaveLength(1);
  // Once the stopped stage ends, a fresh session applies it before the next stage.
  expect(await h.engine.checkAgain()).toMatchObject({ ok: true });
  await h.engine.settled();
  expect(h.claudeCalls()[1]!.prompt).toContain("Message m-1:\nBoxes can be empty.");
  expect(feedback()[0]).toMatchObject({ state: "applied", appliedCommit: h.engine.record.requirements!.stages[1]!.pushedSha });
});

it.skipIf(process.platform !== "darwin")("shows feedback as sent until receipt, then applies it in a fresh session if left unworked (AC-TALK-02)", async () => {
  h = await createHarness({ sourceBrief: "# Count boxes\n", folder, sessions: [] });
  const receipt = join(h.sandbox.root, "confirm-feedback");
  const finish = join(h.sandbox.root, "finish-stage");
  writeFileSync(h.scenarioPath, JSON.stringify({ sessions: [
    { actions: [{ text: "Drafting." }, { waitForFile: receipt }, { liveMessages: 1 }, { waitForFile: finish }, { write: { path: prd, content: PRD } }, { commit: "draft" },
      report({ ran: ["prd-writing-standards"], next: "autonomous-prd-refinement", milestones: [], messages: [["m-1", "not_worked_in"]] }), { exit: 0 }] },
    { actions: [{ write: { path: prd, content: PRD + "\nWorked in.\n" } }, { commit: "feedback" }, report({ next: "autonomous-prd-refinement", milestones: [], messages: [["m-1", "worked_in"]] }), { exit: 0 }] },
    { actions: [{ result: "Not finished." }, { exit: 0 }] },
  ] }));
  h.env.KILN_STANDIN_VERSION = "2.1.311";
  mkdirSync(join(h.env.CLAUDE_CONFIG_DIR!, "sessions"), { recursive: true });
  try {
    expect(await h.engine.start()).toMatchObject({ ok: true });
    await waitFor(() => h.engine.feedbackGoesLive());
    const delivery = h.engine.addFeedback("Count crates.");
    await waitFor(() => feedback()[0]?.sentAt !== undefined);
    expect(buildSnapshot(h.engine).requirements?.feedback[0]).toMatchObject({ id: "m-1", state: "sent" });
    expect(buildSnapshot(h.engine).requirements?.feedback[0]?.readAt).toBeUndefined();
    writeFileSync(receipt, "");
    await waitFor(() => feedback()[0]?.readAt !== undefined);
    expect(buildSnapshot(h.engine).requirements?.feedback[0]).toMatchObject({ state: "read", readAt: expect.any(String) });
    writeFileSync(finish, "");
    expect(await delivery).toMatchObject({ ok: true, outcome: "feedback_delivered" });
  } finally {
    writeFileSync(receipt, "");
    writeFileSync(finish, "");
  }
  await h.engine.settled();
  expect(h.claudeCalls()[1]!.prompt).toContain("Message m-1:\nCount crates.");
  expect(feedback()[0]).toMatchObject({ state: "applied", readAt: expect.any(String), appliedCommit: h.engine.record.requirements!.stages[1]!.pushedSha });
}, 40_000);

it("queues feedback during Codex and applies it before the next stage (AC-TALK-02)", async () => {
  const codex = codexWorkFixture();
  const release = join(codex.sandbox.root, "finish-codex");
  const writing = join(codex.sandbox.root, "writing-draft");
  try {
    h = await createHarness({ sourceBrief: "# Count boxes\n", folder, sessions: [
      { actions: [{ write: { path: prd, content: PRD + "\nCount crates too.\n" } }, { commit: "feedback" },
        report({ next: "autonomous-prd-refinement", milestones: [], messages: [["m-1", "worked_in"]] }), { exit: 0 }] },
      { actions: [{ result: "Not finished." }, { exit: 0 }] },
    ] });
    await waitFor(() => h.engine.planView().status === "failed");
    Object.assign(h.tools, { codex: codex.options.executable });
    codex.configureEnvironment(h.env);
    const script = join(h.sandbox.root, "write-draft.mjs");
    writeFileSync(script, `
      import { existsSync, mkdirSync, writeFileSync } from "node:fs";
      import { execFileSync } from "node:child_process";
      writeFileSync(${JSON.stringify(writing)}, "");
      const deadline = Date.now() + 15_000;
      while (!existsSync(${JSON.stringify(release)})) {
        if (Date.now() > deadline) throw new Error("Test did not release the Codex stage.");
        await new Promise(resolve => setTimeout(resolve, 25));
      }
      mkdirSync(${JSON.stringify(dir)}, { recursive: true });
      writeFileSync(${JSON.stringify(prd)}, ${JSON.stringify(PRD)});
      execFileSync("git", ["add", ${JSON.stringify(prd)}]);
      execFileSync("git", ["commit", "-qm", "draft"]);
    `);
    const quote = (value: string) => "'" + value.replaceAll("'", "'\\''") + "'";
    const method = join(codex.home, "skills", "using-the-enso-method");
    mkdirSync(method, { recursive: true });
    const codexSkill = join(method, "SKILL.md");
    writeFileSync(codexSkill, "# Codex requirements method\n");
    codex.set({ dynamicRecord: true, stateDirectory: h.stateDirectory, itemFirst: true, ordinaryUsageAllowed: true,
      additionalSkills: ["using-the-enso-method"], skill: codexSkill,
      command: `${quote(process.execPath)} ${quote(script)}`,
      finalText: report({ ran: ["prd-writing-standards"], next: "autonomous-prd-refinement", milestones: [] }).result });
    const engine = h.reopen();
    await engine.refreshAgents();
    expect(await engine.changeStageModel("kiln:next", { agentId: "codex", model: "gpt-6.1-sol", effort: "high" }, false)).toMatchObject({ ok: true });
    const post = await serve();
    expect(await engine.start()).toMatchObject({ ok: true });
    const turnStarted = () => codex.calls().some(call => call.method === "turn/start");
    await waitFor(() => turnStarted() || engine.stoppedPhaseKey() !== undefined);
    expect(turnStarted(), JSON.stringify(buildSnapshot(engine).needsYou)).toBe(true);
    const calls = codex.calls();
    expect(calls.find(call => call.method === "thread/start")?.params).toMatchObject({ cwd: engine.worktreePath });
    expect(calls.some(call => call.method === "thread/resume")).toBe(false);
    expect(calls.find(call => call.method === "turn/start")?.params?.input).toEqual([
      expect.objectContaining({ type: "text", text: expect.stringContaining("Use the installed using-the-enso-method skill at " + codexSkill) }),
    ]);
    // The peer logs turn/start before it acknowledges the turn. Send exactly once
    // while the draft is in progress and Kiln offers feedback.
    await waitFor(() => existsSync(writing) && engine.controlView().controls.some(control => control.name === "feedback" && control.available));
    expect(buildSnapshot(engine).requirements?.feedbackTo).toBe("next_session");
    // Codex has the turn before Kiln has its answer, and the start owns the journal until then.
    await waitFor(() => !engine.commands.busy);
    const response = await post("feedback", { text: "Count crates too." });
    expect(response.status, JSON.stringify(response.body)).toBe(202);
    expect(buildSnapshot(engine).requirements?.feedback[0]).toMatchObject({ id: "m-1", state: "waiting" });
    expect(h.claudeCalls()).toHaveLength(0);
    writeFileSync(release, "");
    await engine.settled();
    expect(h.claudeCalls()[0]?.prompt).toContain("Message m-1:\nCount crates too.");
    expect(feedback()[0]).toMatchObject({ state: "applied", appliedCommit: engine.record.requirements?.stages[1]?.pushedSha });
    expect(engine.record.requirements?.stages.map(stage => stage.task)).toEqual(["stage", "feedback", "stage"]);
    expectScriptedCheckpoints(h, `req-${engine.record.requirements!.stages[1]!.activityId}`, ["Write", "Bash"]);
  } finally {
    writeFileSync(release, "");
    await server?.close();
    server = undefined;
    await h?.engine.stop("sigint");
    await codex.sandbox.cleanup();
  }
}, 40_000);

it("resumes the person's committed edits at both reviews and opens the current review from the same screen", async () => {
  const questions = "<p>Who owns the count?</p><p>Who approves it?</p>";
  const openQuestion = "<p>Who approves it?</p>";
  const opened: string[] = [];
  h = await createHarness({ sourceBrief: "# Count boxes\n", folder, engineOptions: {
    openStakeholderReview: async () => { opened.push(h.engine.reviewStop!); },
  }, sessions: [
    { actions: [{ write: { path: prd, content: PRD } }, { commit: "refine the PRD" },
      report({ ran: ["autonomous-prd-refinement"], next: "design", milestones: ["prd_refined"] }), { exit: 0 }] },
    reviewSession(questions),
    reviewSession("<h1>Updated early review</h1>" + questions),
    { actions: [{ write: { path: design, content: DESIGN } }, { write: { path: assumptions, content: ASSUMPTIONS } },
      { write: { path: dir + "/" + phase, content: PHASES[phase]! } }, { commit: "design and plan" },
      report({ ran: ["autonomous-design-refinement"], next: "build", milestones: ["prd_refined", "design_ready"] }), { exit: 0 }] },
    reviewSession("<h1>Final review</h1>" + openQuestion),
  ] });
  hostOnGithub();
  await serve();
  const started = Date.now();
  expect(await h.engine.start()).toMatchObject({ ok: true });
  await h.engine.settled();
  const early = buildSnapshot(h.engine).requirements!.review!;
  expect(early.kind).toBe("early");
  const ready = Date.parse(early.readySince);
  expect(ready).toBeGreaterThanOrEqual(started);
  expect(ready).toBeLessThanOrEqual(Date.now());
  const chrome = await launchChrome();
  try {
    const page = await chrome.open(server!.address);
    const body = () => page.evaluate<string>("document.body.innerText");
    const link = () => page.evaluate<string>('document.querySelector("main.prd a[target=_blank]").href');
    await page.waitFor(`document.querySelector('[data-review="early"]')`);
    const earlyText = await body();
    const readyText = await page.evaluate<string>(`new Date(${ready}).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })`);
    expect((await page.evaluate<string>('document.querySelector("[data-review] .top").textContent')).replace(/\s/g, " ")).toBe("Your early review is readyReady since " + readyText.replace(/\s/g, " "));
    expect(earlyText).toContain("It comes before the technical design, and you see it again at the end as the final review.");
    expect(earlyText).toContain("Continue to the technical design");
    expect(earlyText).toContain("Send, then go on");
    expect(new URL(await link()).pathname).toBe("/count-boxes/stakeholder-review");
    expect(await (await fetch(await link())).text()).toContain(questions);

    const editPrd = (decision: string) => writeFileSync(join(h.engine.worktreePath, prd), PRD + "\n" + decision + "\n");
    const commitPrd = () => git(h.sandbox, h.engine.worktreePath, "commit", "-qm", "record review decision", "--", prd);
    const ownSession = "main.prd [data-own-session]";
    const command = await page.evaluate<string>('document.querySelector("main.prd [data-own-session] [data-command]").dataset.command');
    expect(command).toContain(h.engine.worktreePath);
    expect(command).toMatch(/\bclaude\b/);
    editPrd("Counts are whole boxes.");
    await page.click(ownSession + " [data-resume]");
    await page.waitFor('document.querySelector("main.prd [role=alert]")');
    expect(await page.evaluate<string>('document.querySelector("main.prd [role=alert]").textContent')).toContain(prd);
    expect(h.engine.reviewStop).toBe("early");
    expect(h.claudeCalls()).toHaveLength(2);
    commitPrd();
    const buttons = buttonsWhileWorking();
    await page.waitFor('document.querySelector("main.prd [data-resume]").disabled === false');
    await page.click(ownSession + " [data-resume]");
    await waitFor(() => opened.length === 2 || !!h.engine.stoppedPhaseKey(), 20_000);
    expect(h.engine.stoppedPhaseKey(), JSON.stringify(h.engine.record.phases)).toBeUndefined();
    const finalReviewReady = 'document.querySelector(\'[data-review="final"]\') && document.querySelector("main.prd [data-resume]")?.disabled === false';
    await page.waitFor(finalReviewReady);
    expect(opened).toEqual(["early", "final"]);
    expect(buttons.splice(0)).toEqual(["recheck | Continue to the technical design | Kiln goes on to the technical design once the review is refreshed. You can change the settings until then."]);
    expect(h.claudeCalls()[2]!.prompt).toContain("Make or refresh the stakeholder review");
    expect(git(h.sandbox, h.engine.worktreePath, "log", "-2", "--format=%s").trim().split("\n")).toEqual(["design and plan", "review"]);

    editPrd("Counts are whole boxes. The staff lead owns the count.");
    commitPrd();
    await page.click(ownSession + " [data-resume]");
    await waitFor(async () => opened.length === 3 || !!await page.evaluate('document.querySelector("main.prd [role=alert]")?.textContent'), 20_000);
    expect(await page.evaluate('document.querySelector("main.prd [role=alert]")?.textContent')).toBeUndefined();
    await page.waitFor(finalReviewReady);
    expect(opened).toEqual(["early", "final", "final"]);
    expect(buttons).toEqual(["recheck | Start the build | You see this review again once it is refreshed."]);
    expect(h.claudeCalls()).toHaveLength(5);
    expect(h.claudeCalls()[4]!.prompt).toContain("Make or refresh the stakeholder review");
    const finalReview = await body();
    await openTab(page, "plan");
    const finalText = finalReview + await body();
    expect(finalText).toContain("Phases");
    expect(finalText).toContain("Return intake");
    expect(finalText).toContain("Send feedback");
    expect(finalText).not.toContain("Continue to the technical design");
    expect(await page.evaluate<boolean>('document.querySelector(\'[data-action="start-build"]\').disabled')).toBe(false);
    expect(await page.evaluate<string>('document.querySelector(\'[data-action="start-build"]\').textContent')).toContain("Start the build");
    expect(finalText).not.toContain("These documents have been through requirements refinement");
    expect(buildSnapshot(h.engine).requirements!.build!.refinementConfirmation).toBe("not_needed");
    const current = await (await fetch(await link())).text();
    expect(current).toContain(openQuestion);
    expect(current).not.toContain("Who owns the count?");
    // A final review whose design has no overview links none, and nothing waits on one (AC-FINAL-02).
    expect(buildSnapshot(h.engine).requirements!.review!.overviewFile).toBeUndefined();
    expect(await page.evaluate<boolean>('document.querySelector("[data-open-overview]") === null')).toBe(true);
    expect((await fetch(new URL("/count-boxes/technical-design-overview", await link()))).status).toBe(404);
  } finally { await chrome.close(); }
});

it.each(["prd_refined", "design_ready"])("requires confirmation at Start when %s was reached by hand", async earlier => {
  h = await createHarness({ sourceBrief: "# Count boxes\n", folder, sessions: [
    { actions: [{ write: { path: prd, content: PRD } }, { write: { path: design, content: DESIGN } },
      { write: { path: assumptions, content: ASSUMPTIONS } }, { write: { path: dir + "/" + phase, content: PHASES[phase]! } },
      { commit: "finish requirements" }, report({ ran: ["phase-split"], next: "build", milestones: ["prd_refined", "design_ready"], earlier: [earlier] }), { exit: 0 }] },
    reviewSession("<h1>Final review</h1>"),
  ] });
  hostOnGithub();
  const post = await serve();
  expect(await h.engine.start()).toMatchObject({ ok: true });
  await h.engine.settled();
  const build = buildSnapshot(h.engine).requirements?.build;
  expect(build).toMatchObject({ refinementConfirmation: "needed" });
  expect(build?.checksFailed).toBeUndefined();
  expect(await post("build/start", {})).toMatchObject({ status: 400, body: { reason: "Confirm the documents have been through requirements refinement first." } });
  expect(h.engine.reviewStop).toBe("final");
  const chrome = await launchChrome();
  try {
    const page = await chrome.open(server!.address);
    await page.waitFor(`document.querySelector('[data-review="final"]')`);
    expect(await page.evaluate<string>('document.querySelector("main.prd label.refined").textContent')).toBe("These documents have been through requirements refinement");
    const disabled = () => page.evaluate<boolean>('document.querySelector(\'[data-action="start-build"]\').disabled');
    expect(await disabled()).toBe(true);
    await page.click('main.prd label.refined input[type="checkbox"]');
    expect(await disabled()).toBe(false);
    await page.click('main.prd [data-action="start-build"]');
    await waitFor(() => h.engine.record.requirements?.phase === "closed");
  } finally { await chrome.close(); }
});

it("lets the person choose Show me this review again or Start the build at the final review (browser and CLI), switch while feedback runs, stops with why on a failed start check, refuses stale tokens, and builds the updated phase plan (AC-FINAL-03, AC-STAGE-05, AC-STAGE-06)", async () => {
  const signals = mkdtempSync(join(tmpdir(), "kiln-final-after-"));
  onTestFinished(() => rmSync(signals, { recursive: true, force: true }));
  const opened: string[] = [];
  const fb1Working = join(signals, "fb1-working");
  const fb1Go = join(signals, "fb1-go");
  const fb3Working = join(signals, "fb3-working");
  const fb3Go = join(signals, "fb3-go");
  const phase2 = "phase-2-card-refunds.md";
  const phase2Content = "# Phase 2: Card refunds\n\n## Acceptance criteria covered\nAC-RET-02\n\n## Phase dependencies\nPhase 1.\n";
  h = await createHarness({
    sourceBrief: "# Count boxes\n",
    folder,
    engineOptions: { openStakeholderReview: async () => { opened.push(h.engine.reviewStop ?? "none"); } },
    sessions: [
      // 1. Finish requirements with overview + phase plan.
      { actions: [
        { write: { path: prd, content: PRD } },
        { write: { path: design, content: DESIGN } },
        { write: { path: overview, content: "<h1>Overview</h1>" } },
        { write: { path: assumptions, content: ASSUMPTIONS } },
        { write: { path: `${dir}/${phase}`, content: PHASES[phase]! } },
        { commit: "requirements done" },
        report({ ran: ["phase-split"], next: "build", milestones: ["prd_refined", "design_ready", "requirements_finished"] }),
        { exit: 0 },
      ] },
      // 2. Final review page.
      reviewSession("<h1>Final review</h1>"),
      // 3. Feedback #1 (sent in browser with Start the build, switched to Show me this review again mid-run).
      { actions: [
        { touch: fb1Working },
        { waitForFile: fb1Go },
        { write: { path: prd, content: PRD + "\nRound 1.\n" } },
        { write: { path: review, content: "<h1>Final review round 1</h1>" } },
        { commit: "fb1" },
        report({ next: "build", milestones: ["prd_refined", "design_ready", "requirements_finished", "review_made"], messages: [["m-1", "worked_in"]], changes: ["Applied round 1."] }),
        { exit: 0 },
      ] },
      // 4. Feedback #2 (sent via CLI --start-build, leaves no phase documents so start check fails).
      { actions: [
        { bash: `git rm -q ${dir}/${phase}` },
        { write: { path: review, content: "<h1>Final review round 2</h1>" } },
        { commit: "fb2 remove phase" },
        report({ next: "build", milestones: ["prd_refined", "design_ready", "requirements_finished", "review_made"], messages: [["m-2", "worked_in"]], changes: ["Removed phase doc."] }),
        { exit: 0 },
      ] },
      // 5. Feedback #3 (sent in browser with default Show me this review again, switched to Start the build instead mid-run;
      // edits design & phase plan WITHOUT refreshing overview/review, so Kiln runs a review refresh session before auto-starting the build).
      { actions: [
        { touch: fb3Working },
        { waitForFile: fb3Go },
        { write: { path: design, content: DESIGN + "\nUpdated for phase 2.\n" } },
        { write: { path: `${dir}/${phase}`, content: PHASES[phase]!.replace("# Phase 1: Return intake", "# Phase 1: Updated intake") } },
        { write: { path: `${dir}/${phase2}`, content: phase2Content } },
        { commit: "fb3 updated plan" },
        report({ next: "build", milestones: ["prd_refined", "design_ready", "requirements_finished"], messages: [["m-3", "worked_in"]], changes: ["Updated phase plan."] }),
        { exit: 0 },
      ] },
      // 6. Review refresh session triggered because fb3 edited design without updating overview/review.
      { actions: [{ write: { path: overview, content: "<h1>Overview round 3</h1>" } }, ...reviewSession("<h1>Final review round 3</h1>").actions] },
      // 7. Phase 1 launches once Kiln refreshes both pages and starts the build automatically; stop cleanly so the test settles.
      { actions: [{ result: "Phase 1 paused for test." }, { exit: 0 }] },
    ],
  });
  hostOnGithub();
  const post = await serve();
  writeJsonAtomically(join(h.stateDirectory, "instance.lock"), { pid: process.pid, processStartTime: await processStartTime(process.pid), port: boundPort(server!.address) });
  const path = join(h.repository, "source-material", folder);
  const cli = async (args: string[]) => {
    const child = spawn(process.execPath, [fileURLToPath(new URL("../../dist/cli.js", import.meta.url)), ...args], { cwd: h.sandbox.root, env: h.env, stdio: ["ignore", "pipe", "pipe"] });
    let stdout = ""; let stderr = ""; child.stdout.on("data", data => stdout += String(data)); child.stderr.on("data", data => stderr += String(data));
    const code = await new Promise<number | null>((resolve, reject) => { child.once("error", reject); child.once("close", resolve); });
    return { code, stdout, stderr, json: () => JSON.parse(stdout) as Record<string, unknown> };
  };

  // Before Start, startBuild and /api/feedback/after are refused (AC-STAGE-06).
  expect((await post("feedback", { text: "x", startBuild: true })).status).toBe(409);
  expect((await post("feedback", { text: "x", stopAgain: true, startBuild: true })).status).toBe(400);
  expect((await post("feedback", { text: "x", refinementConfirmed: true })).status).toBe(400);
  expect((await post("feedback/after", { after: "build" })).status).toBe(409);
  expect((await post("feedback/after", { after: "invalid" })).status).toBe(400);

  expect(await h.engine.start()).toMatchObject({ ok: true });
  const preFinalToken = h.engine.controlView().token;
  await h.engine.settled();
  expect(h.engine.reviewStop).toBe("final");
  expect(opened).toEqual(["final"]);
  expect((await post("feedback/after", { after: "build" })).status).toBe(409);

  const chrome = await launchChrome();
  onTestFinished(() => chrome.close());
  const page = await chrome.open(server!.address);
  await page.waitFor(`document.querySelector('#panel-review [data-after-feedback]')`);

  // Default is "Show me this review again"; the button names the choice.
  expect(await page.evaluate<string>('document.querySelector("[data-after-feedback] [aria-pressed=true]").textContent.trim()')).toBe("Show me this review again");
  expect(await page.evaluate<string>('document.querySelector("[data-action=send-feedback]").textContent.trim()')).toBe("Send feedback");

  const typeFeedback = async (msg: string) => {
    await page.evaluate(`(() => {
      const input = document.querySelector('textarea[aria-label="Your feedback"]');
      input.value = ${JSON.stringify(msg)};
      input.dispatchEvent(new Event("input", { bubbles: true }));
    })()`);
  };

  // Flow 1: Choose Start the build in browser, send, then switch to Show me the review instead while running.
  await page.click("[data-after-feedback] [data-value=on]");
  expect(await page.evaluate<string>('document.querySelector("[data-action=send-feedback]").textContent.trim()')).toBe("Send, then build");
  await typeFeedback("Adjust round 1.");
  await page.click("[data-action=send-feedback]");

  await waitFor(() => existsSync(fb1Working), 20_000);
  await page.waitFor(`document.querySelector('[data-after-feedback-working="build"]')`);
  // Kiln Follow Your Run UI AC-REVIEW-02: the session's card stands at the top of the Review tab, over what was sent and what comes next.
  const reading = () => page.evaluate<string>('document.querySelector("#panel-review").innerText.replace(/\\s+/g, " ")');
  expect(await page.evaluate<boolean>('!!document.querySelector("#panel-review [data-work-card]")')).toBe(true);
  expect((await reading()).indexOf("Adjust round 1.")).toBeGreaterThan(await page.evaluate<number>('document.querySelector("#panel-review [data-work-card]").innerText.length') / 2);
  expect(await reading()).toMatch(/Your feedback You · .* Adjust round 1\..* Then the build starts\. Show me the review instead/);
  // The start card stays, its button following the choice (AC-START-04; technical design, "The Review Tab").
  const startButton = () => page.evaluate<[string, boolean]>('(button => [button.textContent.trim(), button.disabled])(document.querySelector("[data-start] .go"))');
  expect(await startButton()).toEqual(["Starts when your feedback is in", true]);

  // While running, --start-build via feedback is refused both via HTTP and via CLI journal admission (not at final review).
  expect((await post("feedback", { text: "Not at stop", startBuild: true })).status).toBe(409);
  const runningToken = (await cli(["status", path, "--json"])).json().status_token as string;
  const cliRunningStart = await cli(["feedback", path, "--text", "Not at stop", "--start-build", "--only-if-status-matches", runningToken, "--command-id", "fb-running-start", "--json"]);
  expect(cliRunningStart.code).toBe(3);
  expect((cliRunningStart.json().errors as { code: string }[])[0]!.code).toBe("control_unavailable");

  // Switch while running: updates live to Show me this review again.
  await page.click('[data-action="switch-after-feedback"]');
  await page.waitFor(`document.querySelector('[data-after-feedback-working="review"]')`);
  expect(await reading()).toContain("Then you see this review again.");
  expect(await startButton()).toEqual(["Start when my feedback is in", false]);

  writeFileSync(fb1Go, "go");
  await h.engine.settled();
  expect(h.engine.reviewStop).toBe("final");
  expect(opened).toEqual(["final", "final"]);
  expect((await post("feedback/after", { after: "build" })).status).toBe(409);

  // Flow 2: CLI `kiln feedback --start-build` refuses a stale status token from before the final review (AC-STAGE-06),
  // and with the final review's exact token sends feedback that removes phase docs -> Kiln stops at final review and says why.
  await page.waitFor(`document.querySelector('#panel-review [data-after-feedback]')`);
  expect(await page.evaluate<string>('document.querySelector("[data-after-feedback] [aria-pressed=true]").textContent.trim()')).toBe("Show me this review again");
  const finalToken = (await cli(["status", path, "--json"])).json().status_token as string;
  expect((await cli(["feedback", path, "--text", "x", "--stop-again", "--start-build", "--only-if-status-matches", finalToken, "--command-id", "fb-both", "--json"])).code).toBe(2);
  expect((await cli(["feedback", path, "--text", "x", "--refinement-confirmed", "--only-if-status-matches", finalToken, "--command-id", "fb-ref", "--json"])).code).toBe(2);
  const stale = await cli(["feedback", path, "--text", "Start from old token", "--start-build", "--only-if-status-matches", preFinalToken, "--command-id", "fb-stale", "--json"]);
  expect(stale.code).toBe(3);
  expect((stale.json().errors as { code: string }[])[0]!.code).toBe("stale_status_token");
  expect(await post("feedback", { text: "Stale HTTP", startBuild: true }, { "X-Kiln-Status": preFinalToken })).toMatchObject({ status: 409, body: { code: "stale_status_token" } });
  const cliSend = await cli(["feedback", path, "--text", "Remove phase plan.", "--start-build", "--only-if-status-matches", finalToken, "--command-id", "fb-cli-start", "--json"]);
  expect(cliSend.code, cliSend.stdout + cliSend.stderr).toBe(0);
  await h.engine.commands.settled();

  await waitFor(() => h.engine.reviewStop === "final" && !!h.engine.record.requirements?.finalBuildRefusal, 20_000);
  await h.engine.settled();
  expect(h.engine.record.requirements?.phase).toBe("final_review");
  expect(h.engine.record.requirements?.finalBuildRefusal).toMatch(/No phase documents/);
  await page.waitFor(`document.querySelector("[data-start] [data-hold=phase_plan]")`);
  expect(await page.evaluate<string>('document.querySelector("[data-start]").textContent')).toContain("The requirements finished without a phase plan. Kiln builds only from phase documents.");

  // Flow 3: Send with default (Show me this review again), switch to Start the build instead while running;
  // feedback restores & changes the phase plan, and Kiln starts the build automatically on the updated plan.
  await page.waitFor(`document.querySelector('#panel-review [data-after-feedback]')`);
  expect(await page.evaluate<string>('document.querySelector("[data-after-feedback] [aria-pressed=true]").textContent.trim()')).toBe("Show me this review again");
  await typeFeedback("Add phase 2 and update phase 1.");
  await page.click("[data-action=send-feedback]");

  await waitFor(() => existsSync(fb3Working), 20_000);
  await page.waitFor(`document.querySelector('[data-after-feedback-working="review"]')`);
  await page.click('[data-action="start-after-feedback"]');
  await page.waitFor(`document.querySelector('[data-after-feedback-working="build"]')`);

  const opensBeforeBuild = opened.length;
  writeFileSync(fb3Go, "go");
  await h.engine.settled();
  // Requirements closed and the build started on the updated phase plan after refreshing both pages, without reopening the review.
  expect(h.engine.record.requirements?.phase).toBe("closed");
  expect(opened.length).toBe(opensBeforeBuild);
  expect(h.engine.record.plan?.map(p => p.title)).toEqual(["Updated intake", "Card refunds"]);
  expect(h.engine.record.phases["1"]?.sessionIds).toHaveLength(1);
  expect(h.claudeCalls().at(-2)!.prompt).toContain("Make or refresh the stakeholder review");
  expect(h.claudeCalls().at(-1)!.prompt).toContain(phase);
  // Once the build has started, /api/feedback/after refuses with 409.
  expect(await post("feedback/after", { after: "review" })).toMatchObject({ status: 409, body: { reason: expect.stringMatching(/already started/i) } });
}, 120_000);

it("clears afterFinalFeedback when final-review feedback returns to an earlier stage, and enforces refinement confirmation on auto-build (AC-STAGE-06, AC-FINAL-03)", async () => {
  const signals = mkdtempSync(join(tmpdir(), "kiln-final-edge-"));
  onTestFinished(() => rmSync(signals, { recursive: true, force: true }));
  const fb3Working = join(signals, "fb3-working");
  const fb3Go = join(signals, "fb3-go");
  const fb1Working = join(signals, "fb1-working");
  const fb1Go = join(signals, "fb1-go");
  const plan = "```kiln-plan\n" + JSON.stringify({ kilnPlan: 1, stages: [{ skill: "technical-design-writing-standards", title: "Technical design", reaches: ["design_ready"] }, { skill: "phase-split", title: "Plan the phases", reaches: ["prd_refined", "requirements_finished"] }], reviewSkill: { skill: "stakeholder-review-package", title: "Stakeholder review" } }) + "\n```";
  h = await createHarness({
    sourceBrief: "# Count boxes\n",
    folder,
    planSessions: [{ actions: [{ result: plan }, { exit: 0 }] }],
    sessions: [
      // 1. Reach final review with prd_refined achieved outside Kiln -> refinement confirmation needed.
      { actions: [
        { write: { path: prd, content: PRD } },
        { write: { path: design, content: DESIGN } },
        { write: { path: assumptions, content: ASSUMPTIONS } },
        { write: { path: `${dir}/${phase}`, content: PHASES[phase]! } },
        { write: { path: review, content: "<h1>Final review</h1>" } },
        { commit: "initial requirements" },
        report({ ran: ["phase-split"], next: "build", milestones: ["prd_refined", "design_ready", "requirements_finished", "review_made"], earlier: ["prd_refined"] }),
        { exit: 0 },
      ] },
      // 2. Feedback #1 (sent with startBuild: true) pushes standing back to an earlier stage (no requirements_finished).
      { actions: [
        { touch: fb1Working },
        { waitForFile: fb1Go },
        { write: { path: prd, content: PRD + "\nNeeds new design pass.\n" } },
        { commit: "fb1 back to design" },
        report({ next: "technical-design-writing-standards", milestones: ["prd_refined"], earlier: ["prd_refined"], messages: [["m-1", "worked_in"]], changes: ["Reopened technical design."] }),
        { exit: 0 },
      ] },
      // 3. Subsequent stage finishes requirements again -> Kiln must stop at final_review (afterFinalFeedback was cleared).
      { actions: [
        { write: { path: design, content: DESIGN + "\nRevised design.\n" } },
        { write: { path: review, content: "<h1>Final review after redesign</h1>" } },
        { commit: "revised design" },
        report({ ran: ["technical-design-writing-standards"], next: "build", milestones: ["prd_refined", "design_ready", "requirements_finished", "review_made"], earlier: ["prd_refined"] }),
        { exit: 0 },
      ] },
      // 4. Feedback #2 (sent with startBuild: true, refinementConfirmed: false) -> refused at auto-build, stops at final_review.
      { actions: [
        { write: { path: review, content: "<h1>Final review round 2</h1>" } },
        { commit: "fb2" },
        report({ next: "build", milestones: ["prd_refined", "design_ready", "requirements_finished", "review_made"], earlier: ["prd_refined"], messages: [["m-2", "worked_in"]], changes: ["Minor wording tweak."] }),
        { exit: 0 },
      ] },
      // 5. Feedback #3 (sent with default review, switched mid-run to build with refinementConfirmed: true) -> starts build!
      { actions: [
        { touch: fb3Working },
        { waitForFile: fb3Go },
        { write: { path: review, content: "<h1>Final review round 3</h1>" } },
        { commit: "fb3" },
        report({ next: "build", milestones: ["prd_refined", "design_ready", "requirements_finished", "review_made"], earlier: ["prd_refined"], messages: [["m-3", "worked_in"]], changes: ["Ready for build."] }),
        { exit: 0 },
      ] },
      // 6. Phase 1 launches once auto-build succeeds.
      { actions: [{ result: "Phase 1 started." }, { exit: 0 }] },
    ],
  });
  hostOnGithub();
  const post = await serve();
  await waitFor(() => buildSnapshot(h.engine).requirements!.plan.status === "read", 20_000);

  expect(await h.engine.start()).toMatchObject({ ok: true });
  await h.engine.settled();
  expect(h.engine.reviewStop).toBe("final");
  expect(buildSnapshot(h.engine).requirements?.build?.refinementConfirmation).toBe("needed");

  // Round 1: send with startBuild: true, feedback sends run back to an earlier stage -> next arrival stops at final_review.
  expect((await post("feedback", { text: "Reopen technical design.", startBuild: true, refinementConfirmed: true })).status).toBe(202);
  await waitFor(() => existsSync(fb1Working), 20_000);
  // Paused before that stage starts, Kiln is no longer at the review: nothing promises the build, and the review is planned again, once (Kiln Follow Your Run UI AC-REVIEW-02, AC-PLAN-04, AC-JOURNEY-02).
  expect(h.engine.pause()).toEqual({ ok: true });
  writeFileSync(fb1Go, "go");
  await h.engine.settled();
  const paused = buildSnapshot(h.engine);
  expect(paused).toMatchObject({ page: "run", feature: { state: "paused" } });
  expect([paused.start, paused.requirements!.atReview, paused.requirements!.afterFinalFeedback, h.engine.record.requirements!.afterFinalFeedback]).toEqual([undefined, undefined, undefined, undefined]);
  const finals = paused.plan!.sections[0]!.rows.filter(row => row.kind === "review" && row.title.startsWith("Final"));
  expect(finals).toMatchObject([{ state: "planned", tags: [{ text: "Waits for you" }] }]);
  expect(await h.engine.start()).toMatchObject({ ok: true });
  await h.engine.settled();
  expect(h.engine.reviewStop).toBe("final");
  expect(h.engine.record.requirements?.phase).toBe("final_review");
  expect(h.engine.record.requirements?.afterFinalFeedback).toBeUndefined();
  expect(h.engine.record.requirements?.finalBuildRefusal).toBeUndefined();
  // The review after that stage is the one in the plan, and stays there, done, once the build starts (Kiln Follow Your Run UI AC-PLAN-04).
  const stages = () => { const { rows } = buildSnapshot(h.engine).plan!.sections[0]!; return rows.map(row => [row.kind, row.state]); };
  expect(stages()).toEqual([["stage", "done"], ["stage", "done"], ["review", "needs_you"]]);

  // Round 2: send with startBuild: true WITHOUT refinementConfirmed -> stops at final_review with refusal.
  expect((await post("feedback", { text: "Minor wording tweak.", startBuild: true })).status).toBe(202);
  await h.engine.settled();
  expect(h.engine.reviewStop).toBe("final");
  expect(h.engine.record.requirements?.phase).toBe("final_review");
  expect(h.engine.record.requirements?.finalBuildRefusal).toMatch(/Confirm the documents have been through requirements refinement/);

  // Round 3: send with default review, validate bad /api/feedback/after input, then switch to build WITH confirmation -> starts build.
  expect((await post("feedback", { text: "Ready for build." })).status).toBe(202);
  await waitFor(() => existsSync(fb3Working), 20_000);
  expect(buildSnapshot(h.engine).requirements?.afterFinalFeedbackNeedsConfirmation).toBe(true);
  expect((await post("feedback/after", { after: "review", refinementConfirmed: true })).status).toBe(400);
  // The confirmation is on the start card while the feedback is worked in, and holds its button (Kiln Follow Your Run UI AC-REVIEW-02, AC-KEEP-01).
  const chrome = await launchChrome();
  try {
    const page = await chrome.open(server!.address);
    const button = '#start-card [data-action="start-after-feedback"]';
    const tick = '#start-card label.refined input';
    await page.waitFor(`document.querySelector(${JSON.stringify(button)})?.textContent.trim() === "Start when my feedback is in"`);
    expect(await page.evaluate<boolean>(`document.querySelector(${JSON.stringify(button)}).disabled`)).toBe(true);
    await page.click(tick);
    await page.waitFor(`!document.querySelector(${JSON.stringify(button)}).disabled`);
    await page.click(button);
    await page.waitFor(`document.querySelector("#start-card .go")?.textContent.trim() === "Starts when your feedback is in"`);
    expect(buildSnapshot(h.engine).requirements?.afterFinalFeedbackNeedsConfirmation).toBeUndefined();
    // Chosen elsewhere without it, the build still needs it: a page opened later sends the tick by itself.
    expect((await post("feedback/after", { after: "review" })).status).toBe(200);
    expect((await post("feedback/after", { after: "build" })).status).toBe(200);
    expect(buildSnapshot(h.engine).requirements?.afterFinalFeedbackNeedsConfirmation).toBe(true);
    const later = await chrome.open(server!.address);
    await later.waitFor(`document.querySelector(${JSON.stringify(tick)}) && document.querySelector("#start-card .go").textContent.trim() === "Starts when your feedback is in"`);
    await later.click(tick);
    await waitFor(() => buildSnapshot(h.engine).requirements?.afterFinalFeedbackNeedsConfirmation === undefined);
  } finally { await chrome.close(); }
  writeFileSync(fb3Go, "go");
  await h.engine.settled();
  expect(h.engine.record.requirements?.phase).toBe("closed");
  expect(h.engine.record.phases["1"]?.sessionIds).toHaveLength(1);
  expect(stages()).toEqual([["stage", "done"], ["stage", "done"], ["review", "done"]]);
}, 120_000);

it("keeps the choice of what comes next for feedback sent while the final review is refreshed, and names the review it makes again as what comes next (Kiln Follow Your Run UI AC-REVIEW-02, AC-JOURNEY-03, AC-START-07)", async () => {
  const signals = mkdtempSync(join(tmpdir(), "kiln-refresh-feedback-"));
  onTestFinished(() => rmSync(signals, { recursive: true, force: true }));
  const held = (name: string) => [{ touch: join(signals, name) }, { waitForFile: join(signals, `${name}-go`) }];
  const running = (name: string) => waitFor(() => existsSync(join(signals, name)), 20_000);
  const letGo = (name: string) => writeFileSync(join(signals, `${name}-go`), "");
  const release = async (name: string) => { letGo(name); await h.engine.settled(); };
  const finished = ["prd_refined", "design_ready", "requirements_finished"];
  const worked = (id: string, page?: string) => [{ write: { path: page ? review : design, content: page ?? DESIGN + `\n${id}\n` } }, { commit: `feedback ${id}` }, report({ next: "build", milestones: [...finished, ...(page ? ["review_made"] : [])], messages: [[id, "worked_in"]], changes: [`Applied ${id}.`] }), { exit: 0 }];
  // The method's own plan makes the final review an entry of its own.
  const plan = "```kiln-plan\n" + JSON.stringify({ kilnPlan: 1, stages: [{ skill: "phase-split", title: "Plan the phases", reaches: finished }, { skill: "stakeholder-review-package", title: "Show the stakeholders", reaches: ["review_made"] }], reviewSkill: { skill: "stakeholder-review-package", title: "Stakeholder review" } }) + "\n```";
  h = await createHarness({ sourceBrief: "# Count boxes\n", folder, planSessions: [{ actions: [{ result: plan }, { exit: 0 }] }], sessions: [
    { actions: [...held("split"), { write: { path: prd, content: PRD } }, { write: { path: design, content: DESIGN } }, { write: { path: `${dir}/${phase}`, content: PHASES[phase]!.replace("\n", "\n**Early merge:** develop, for AC-RET-01\n") } }, { commit: "requirements" }, report({ ran: ["phase-split"], next: "build", milestones: finished }), { exit: 0 }] },
    reviewSession("<h1>Final review</h1>"),
    { actions: [...held("first"), ...worked("m-1")] },
    { actions: worked("m-2") },
    reviewSession("<h1>Final review, with both</h1>"),
    // A refresh after Recheck the documents that ends without its page.
    { actions: [{ result: "Not finished." }, { exit: 0 }] },
    { actions: [...held("reply"), ...worked("m-3", "<h1>Final review, with m-3</h1>")] },
    { actions: [...held("refresh"), ...reviewSession("<h1>Final review, refreshed</h1>").actions] },
    { actions: [...held("last"), ...worked("m-4", "<h1>Final review, with m-4</h1>")] },
    { actions: [{ result: "Phase 1 paused for the test." }, { exit: 0 }] },
  ] });
  const hosted = hostOnGithub();
  const post = await serve();
  const view = () => withRunView(buildSnapshot(h.engine));
  const early = () => view().start!.settings.join(" ");
  const holds = () => view().start!.holds.map(one => one.text);
  await waitFor(() => buildSnapshot(h.engine).requirements!.plan.status === "read", 20_000);
  expect(await h.engine.start()).toMatchObject({ ok: true });
  // Paused before Kiln first makes the method's own review, that review is still ahead, on its one row (AC-PLAN-01).
  await running("split");
  expect(h.engine.pause()).toEqual({ ok: true });
  await release("split");
  expect(view().plan!.sections[0]!.rows).toMatchObject([{ title: "phase-split", pill: "Done" }, { kind: "review", state: "planned", tags: [{ text: "Waits for you" }] }]);
  expect(await h.engine.start()).toMatchObject({ ok: true });
  await h.engine.settled();
  expect(h.engine.reviewStop).toBe("final");

  // The card names the phase that will stop for an early merge nobody allowed (AC-START-04).
  expect(early()).toContain("the early merge of phase 1");

  // A worktree on another branch holds the build, on the card and not only once the button is pressed.
  const worktree = h.engine.worktreePath, branch = h.engine.record.settings.featureBranch;
  git(h.sandbox, worktree, "switch", "-qc", "somewhere-else");
  expect((await post("start/check", {})).status).toBe(200);
  expect(holds()).toContainEqual(expect.stringMatching(new RegExp(`must be on ${branch}\\.$`)));
  git(h.sandbox, worktree, "switch", "-q", branch);
  expect((await post("start/check", {})).status).toBe(200);
  expect(holds().filter(one => one.includes("must be on"))).toEqual([]);
  // So does a feature branch that moved on on origin, until its commits are pulled and the check made again (AC-START-07).
  moveOnFromAnotherClone(hosted, "final.md");
  expect((await post("start/check", {})).status).toBe(200);
  const movedOn = holds().filter(one => one.includes(`${branch} on origin has commits that this run’s worktree doesn’t`));
  expect(movedOn).toHaveLength(1);
  expect(view().requirements!.build!.checksFailed).toEqual(movedOn);
  expect(await h.engine.startRequirementsBuild(true)).toMatchObject({ ok: false, reason: movedOn[0] });
  expect(h.engine.reviewStop).toBe("final");
  git(h.sandbox, worktree, ...pullNamed(movedOn[0]!));
  expect((await post("start/check", {})).status).toBe(200);
  expect([holds().filter(one => one.includes("on origin has commits")), view().requirements!.build!.checksFailed]).toEqual([[], undefined]);

  // Repositories the plan named that aren't set up yet stay named while a check finds the plan unreadable (AC-SETTINGS-04).
  const inner = h.engine as unknown as { readNamedNotSetUp(rows: unknown[], unusable: unknown[]): Promise<void> };
  await inner.readNamedNotSetUp([{ shortName: "billing", addressPath: "acme/billing", name: "acme/billing" }], []);
  const branches = () => h.engine.mergeBranches().map(one => one.label);
  const namedBefore = branches();
  expect(namedBefore).toContain("billing");
  const twin = join(worktree, dir, "phase-1-twin.md");
  writeFileSync(twin, "# Phase 1: A second phase 1\n");
  expect((await post("start/check", {})).status).toBe(200);
  expect(holds()).not.toEqual([]);
  expect(branches()).toEqual(namedBefore);
  rmSync(twin);
  await inner.readNamedNotSetUp([], []);
  expect((await post("start/check", {})).status).toBe(200);

  // Paused between the feedback and the refresh, the review is what comes next: the plan's own entry, still one row.
  expect((await post("feedback", { text: "Count crates." })).status).toBe(202);
  await running("first");
  expect(h.engine.pause()).toEqual({ ok: true });
  await release("first");
  expect(view()).toMatchObject({ feature: { state: "paused" }, journey: { marker: { words: "Paused · before stakeholder review" } } });
  expect(view().plan!.sections[0]!.rows.map(row => row.title)).toEqual(["phase-split", "Stakeholder review"]);
  // So it is the next work the accounts speak of (AC-ACCOUNTS-02).
  expect(h.engine.accountsContext(undefined, false).next?.name).toBe("final stakeholder review");
  // Its row carries the fallback the next work starts on, and no later row does (AC-PLAN-02).
  const forecast = vi.spyOn(h.engine as unknown as { forecastDecision(key: string): unknown }, "forecastDecision").mockImplementation(() => ({ choice: { agentId: "codex", model: "gpt-6.1-sol", modelName: "GPT-6.1 Sol" }, fallback: { used: true, limit: { agentId: "claude_code", label: "Weekly", percent: 97 }, threshold: 95 } }));
  const marks = vi.spyOn(h.engine, "fallbackThresholds", "get").mockReturnValue({ claude_code: 95, codex: 95, cursor: 95, antigravity: 95 });
  expect(view().plan!.sections.flatMap(one => one.rows).filter(row => row.model?.forecast).map(row => row.title)).toEqual(["Stakeholder review"]);
  forecast.mockRestore(); marks.mockRestore();
  // It stays so with one more message waiting to be worked in on the way.
  expect((await post("feedback", { text: "Count lids." })).status).toBe(202);
  expect(view()).toMatchObject({ feature: { state: "paused" }, journey: { marker: { words: "Paused · before stakeholder review" } } });
  expect(view().plan!.sections[0]!.rows.map(row => row.title)).toEqual(["phase-split", "Stakeholder review"]);
  expect(await h.engine.start()).toMatchObject({ ok: true });
  await h.engine.settled();
  expect([h.engine.reviewStop, h.engine.record.requirements!.reviewAgain]).toEqual(["final", undefined]);

  const recheck = async (edit: string) => {
    writeFileSync(join(worktree, prd), `${PRD}\n${edit}\n`);
    git(h.sandbox, worktree, "commit", "-qam", edit);
    expect(await h.engine.resume()).toMatchObject({ ok: true });
  };
  // A reply on a stopped refresh whose page the person finished is feedback at that review, with the choice it takes at first.
  await recheck("Edited by hand.");
  await h.engine.settled();
  expect(h.engine.stoppedPhaseKey()).toMatch(/^req-/);
  writeFileSync(join(worktree, review), "<h1>Final review, finished by hand</h1>");
  git(h.sandbox, worktree, "commit", "-qam", "review by hand");
  expect(await h.engine.resume({ note: "Count pallets." })).toMatchObject({ ok: true });
  await running("reply");
  expect(view().requirements).toMatchObject({ atReview: "final", refreshing: "feedback", afterFinalFeedback: "review" });
  expect(view().start!.waits).toMatchObject({ for: "feedback", button: "Start when my feedback is in" });
  await release("reply");
  expect(h.engine.reviewStop).toBe("final");

  // Sent while the review is refreshed, it takes the same choice, which can still be changed while it is worked in.
  await recheck("Edited by hand again.");
  await running("refresh");
  expect(view().start!.waits).toMatchObject({ for: "recheck" });
  expect((await post("feedback", { text: "Count shelves.", startBuild: true })).status).toBe(202);
  expect(view().start!.waits).toMatchObject({ for: "feedback", button: "Starts when your feedback is in" });
  expect((await post("feedback/after", { after: "review" })).status).toBe(200);
  expect(view().start!.waits).toMatchObject({ button: "Start when my feedback is in" });
  expect((await post("feedback/after", { after: "build" })).status).toBe(200);
  letGo("refresh");
  await running("last");
  // With the build to follow, that phase is the next stop (AC-JOURNEY-04).
  expect(buildSnapshot(h.engine).header!.beside).toMatchObject({ value: "Phase 1, which needs your permission to merge early" });
  expect(h.engine.pause()).toEqual({ ok: true });
  await release("last");
  // Paused before the build it leads to, the page still says the feedback is in hand, and takes more.
  expect(view()).toMatchObject({ page: "start", feature: { state: "paused" }, requirements: { atReview: "final", refreshing: "feedback", afterFinalFeedback: "build" } });
  expect(await h.engine.start()).toMatchObject({ ok: true });
  await h.engine.settled();
  expect(h.engine.record.requirements!.phase).toBe("closed");
}, 60_000);

/** The command a hold on a branch that moved on tells the person to run, as Git takes it. */
function pullNamed(text: string): string[] { return text.match(/with git (.+?) in /)![1]!.split(" "); }

it.each([["Kiln's own", false], ["the method's own", true]])("comes to the early review again after its feedback sent the PRD back to an earlier stage, on one row, for %s review, and holds Continue there on a feature branch that moved on on origin (Kiln Follow Your Run UI AC-PLAN-04, AC-JOURNEY-02, AC-START-07)", async (_whose, inPlan) => {
  const signals = mkdtempSync(join(tmpdir(), "kiln-early-again-"));
  onTestFinished(() => rmSync(signals, { recursive: true, force: true }));
  const held = (name: string) => [{ touch: join(signals, name) }, { waitForFile: join(signals, `${name}-go`) }];
  const running = (name: string) => waitFor(() => existsSync(join(signals, name)), 20_000);
  const letGo = (name: string) => writeFileSync(join(signals, `${name}-go`), "");
  const entry = (skill: string, title: string, ...reaches: string[]) => ({ skill, title, reaches });
  const plan = "```kiln-plan\n" + JSON.stringify({ kilnPlan: 1, stages: [entry("autonomous-prd-refinement", "Refine the PRD", "prd_refined"), ...(inPlan ? [entry("stakeholder-review-package", "Show the stakeholders", "review_made")] : []),
    entry("technical-design-writing-standards", "Technical design", "design_ready"), entry("phase-split", "Phase plan", "requirements_finished")], reviewSkill: entry("stakeholder-review-package", "Stakeholder review") }) + "\n```";
  const refine = (text: string) => [{ write: { path: prd, content: `${PRD}\n${text}\n` } }, { commit: text }, report({ ran: ["autonomous-prd-refinement"], next: "technical-design-writing-standards", milestones: ["prd_refined"] }), { exit: 0 }];
  h = await createHarness({ sourceBrief: "# Count boxes\n", folder, planSessions: [{ actions: [{ result: plan }, { exit: 0 }] }], sessions: [
    { actions: refine("Refined.") },
    reviewSession("<h1>Early review</h1>"),
    { actions: [...held("feedback"), { write: { path: prd, content: `${PRD}\nCrates too.\n` } }, { commit: "crates" }, report({ next: "autonomous-prd-refinement", milestones: [], messages: [["m-1", "worked_in"]], changes: ["Counts crates."] }), { exit: 0 }] },
    { actions: [...held("refining"), ...refine("Refined with crates.")] },
    { actions: [...held("remaking"), ...reviewSession("<h1>Early review, with crates</h1>").actions] },
    { actions: [...held("designing"), { result: "Not finished." }, { exit: 0 }] },
  ] });
  const hosted = hostOnGithub();
  const post = await serve();
  await waitFor(() => buildSnapshot(h.engine).requirements!.plan.status === "read", 20_000);
  expect(await h.engine.start()).toMatchObject({ ok: true });
  await h.engine.settled();
  expect(h.engine.reviewStop).toBe("early");
  const early = () => buildSnapshot(h.engine).plan!.sections[0]!.rows.filter(row => row.kind === "review" && !row.title.startsWith("Final"));
  const fill = () => buildSnapshot(h.engine).journey!.fill;
  expect(early()).toMatchObject([{ state: "needs_you" }]);
  const atReview = fill();

  // Kiln is at the review while its feedback is worked in, then goes back to the refinement with the review still ahead.
  expect((await post("feedback", { text: "Count crates.", stopAgain: true })).status).toBe(202);
  await running("feedback");
  expect(buildSnapshot(h.engine).requirements).toMatchObject({ atReview: "early", refreshing: "feedback" });
  letGo("feedback");
  await running("refining");
  const back = buildSnapshot(h.engine);
  expect(back.requirements!.atReview).toBeUndefined();
  expect(back.requirements!.earlyReviewAgain).toBe("stop");
  // Of the review and the refinement it came after, only the refinement counts as done, and the refinement runs again. The review is what comes next.
  expect(early()).toMatchObject([{ state: "next", pill: "Next", tags: [{ text: "Waits for you" }] }]);
  expect(back.plan!.sections[0]!.count).toBe("1 of 6 stages done");
  expect(back.journey!.fill).toBe(atReview);
  expect(back.header!.beside).toMatchObject({ label: "Next stop for you", value: "The early stakeholder review, at stage 3" });
  letGo("refining");
  await running("remaking");
  // Kiln still stops there while the review is made again, also with the wait at the early review off, and only refreshes one that no answer asked to see again.
  const remaking = () => { const { requirements, header } = buildSnapshot(h.engine); return [requirements!.earlyReviewAgain, header!.beside?.value]; };
  expect(remaking()).toEqual(["stop", "The early stakeholder review, at stage 3"]);
  const saved = h.engine.record.requirements!;
  delete saved.stopAgain; saved.refreshAsked = true;
  expect(remaking()).toEqual(["refresh", expect.stringContaining("final stakeholder review")]);
  delete saved.refreshAsked; saved.stopAgain = true;
  letGo("remaking");
  await h.engine.settled();
  expect(h.engine.reviewStop).toBe("early");
  expect(early()).toMatchObject([{ state: "needs_you" }]);
  expect(buildSnapshot(h.engine).requirements!.earlyReviewAgain).toBeUndefined();

  // The feature branch moved on on origin: the card says so, Continue is refused with it, and it clears once pulled and checked again.
  const branch = h.engine.record.settings.featureBranch;
  const problems = () => { const { start, requirements } = buildSnapshot(h.engine); return [start!.holds.map(one => one.text).filter(one => one.includes("on origin")), requirements!.review!.branchProblems]; };
  const checkAgain = async () => expect((await post("start/check", {})).status).toBe(200);
  await checkAgain();
  expect(problems()).toEqual([[], undefined]);
  moveOnFromAnotherClone(hosted, "early.md");
  await checkAgain();
  const movedOn = expect.stringContaining(`${branch} on origin has commits that this run’s worktree doesn’t`) as string;
  expect(problems()).toEqual([[movedOn], [movedOn]]);
  const refused = await post("review/continue", {});
  expect([refused.status, refused.body.reason, h.engine.reviewStop]).toEqual([409, problems()[1]![0], "early"]);
  git(h.sandbox, h.engine.worktreePath, ...pullNamed(refused.body.reason as string));
  await checkAgain();
  expect(problems()).toEqual([[], undefined]);

  // Gone on from, it is one done row with the feedback on it.
  expect((await post("review/continue", {})).status).toBe(200);
  await running("designing");
  expect(early()).toMatchObject([{ state: "done" }]);
  expect(rows().filter(row => row.title === "Stakeholder review" || row.addedByKiln === "early").map(row => row.feedback?.map(one => one.commit))).toEqual([[feedback()[0]!.appliedCommit]]);
  letGo("designing");
  await h.engine.settled();
}, 60_000);
