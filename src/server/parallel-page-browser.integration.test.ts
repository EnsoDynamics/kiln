// The run's page while phases run side by side (Kiln Parallel Phases AC-PAGE-01 to AC-PAGE-04), in
// the built Svelte view in real Chrome: a card per phase in progress, the whole run's stop above
// them with a Check again that names no phase, the bringing-in line, the header's words and the
// plan's lines, and a phase's own page acting on that phase with its own token. The engine side of
// the snapshot is in src/engine/several-phases-at-once.integration.test.ts.
import { afterAll, beforeAll, expect, it } from "vitest";
import { writeFileSync } from "node:fs";
import type { IncomingHttpHeaders } from "node:http";
import { join } from "node:path";
import type { Snapshot } from "../engine/snapshot.js";
import { runStopFound } from "../engine/stop-words.js";
import { sampleTerminal } from "../test-support/sample-work-facts.js";
import { accountsSample, handBackSnapshot, needsYouMessageSnapshot, needsYouUsageLimitSnapshot, offerSample, pausedHoldSnapshot, USAGE_LIMIT_NOW, pausingSnapshot, runningSnapshot, waitingSnapshot } from "../test-support/sample-snapshots.js";

const running = runningSnapshot;
import { serveViewFixture } from "../test-support/view-fixture-server.js";
import { launchChrome, type HeadlessChrome } from "../test-support/headless-chrome.js";

// The page draws times in the reader's zone; the reset times below are read in this one.
const TIME_ZONE = "America/New_York";

let chrome: HeadlessChrome;
beforeAll(async () => { chrome = await launchChrome(); });
afterAll(async () => { await chrome?.close(); });
const button = (label: string) => `Array.from(document.querySelectorAll('button')).find(e=>e.textContent.trim()===${JSON.stringify(label)})`;
type RunStop = NonNullable<Snapshot["runStops"]>[number];
/** A stop of the whole run with what its own checks found and its terminal command, as the engine gives one. */
const runStop = (stop: Omit<RunStop, "found" | "terminal">): RunStop => ({ ...stop, found: runStopFound(stop), terminal: sampleTerminal("run", {}, "settle") });
/** A button on one phase's card, by its label. */
const cardButton = (phase: string, label: string) => `Array.from(document.querySelectorAll('[data-phase-card="${phase}"] button')).find(e=>e.textContent.trim()===${JSON.stringify(label)})`;
const cardText = (phase: string) => `document.querySelector('[data-phase-card="${phase}"]').innerText`;

it("keeps billing on the run's card, with the check verdicts and changed items there (AC-PAGE-01, AC-STOP-01)", async () => {
  const snapshot = sideBySide();
  const first = snapshot.inProgress![0]!;
  const second = snapshot.inProgress![1]!;
  const [plan, billing] = structuredClone(snapshot.runStops!);
  const item = { kind: "known_problem" as const, subject: "new-dependency", text: "Phase 4 names an unknown dependency", against: "feature-tip" };
  const other = { ...item, subject: "changed-dependency", text: "Phase 5 has a different unknown dependency" };
  plan!.checks = [
    { name: "Feature branch current", passed: true, waived: true, facts: ["Earlier check"], items: [{ ...item, text: "Earlier check", waiver: { waiverId: "waiver", activityKey: "run", via: "browser", account: "tester", at: plan!.stoppedAt } }] },
    { name: "Phase plan reads", passed: false, facts: [item.text, other.text], items: [item, other] },
  ];
  plan!.markComplete = offerSample({ kind: "plan", name: "the run", checks: [{ name: "Phase plan reads", found: [item.text] }], plan: [{ id: "7", from: "phase-7-refund-receipts.md", leftOut: ["phase-7-returns-dashboard.md"] }], resume: false }, { label: "Carry on without fixing it", activity: "The run", checkRunId: "check-2", continueInOrder: true, items: [], nextActivity: null });
  snapshot.accounts = accountsSample("separate_charges");
  billing!.phaseId = first.phaseId;
  billing!.kind = "billing";
  billing!.billingAgentId = "claude_code";
  billing!.checks = [{ name: "Billing approval", passed: false, facts: ["Review metered use before continuing"] }];
  snapshot.runStops = [runStop(plan!), runStop(billing!)];
  const ownCheck = "The phase did not close its own document";
  first.needsYou = { ...second.needsYou!, phaseId: first.phaseId, kind: "done_check", checks: [{ name: "Phase doc closed", passed: false, facts: [ownCheck] }] };
  snapshot.needsYou = { ...first.needsYou, kind: "billing", checks: billing!.checks };
  snapshot.phases = snapshot.phases.map(row => row.id === first.phaseId ? { ...row, state: "needs_you" } : row.id === second.phaseId ? { ...row, state: "planned" } : row);
  for (const phase of [first, second]) {
    phase.launchHeldByBilling = true;
    phase.steps = snapshot.current!.steps;
    delete phase.current;
  }
  first.state = "needs_you"; first.headerState = "needs_you";
  second.state = "interrupted"; second.headerState = "interrupted"; delete second.needsYou;
  const server = await serveViewFixture({ port: 0, folder: "customer-returns", snapshot, respond: async command => command === "POST /api/mark-complete"
    ? { status: 200, body: { ok: true, outcome: "check_results_changed", changes: [
        { check: "Phase plan reads", subject: item.subject, change: "newly_failing" },
        { check: "Phase plan reads", subject: other.subject, change: "text_changed" },
      ] } }
    : { status: 200, body: { ok: true } } });
  const page = await chrome.open(server.address, { width: 1200, height: 1100 });
  try {
    await page.waitFor(`document.querySelectorAll('[data-card-state="billing_held"]').length === 1`);
    for (const phase of [first, second]) {
      const card = await page.evaluate<string>(cardText(phase.phaseId));
      expect(card).toContain("This phase’s launch waits for the run’s billing approval.");
      expect(card).not.toMatch(/Interrupted|Review metered use/);
    }
    expect(await page.evaluate<string>(cardText(first.phaseId))).toContain(ownCheck);
    expect(await page.evaluate<string>(cardText(second.phaseId))).not.toMatch(/Needs you/i);
    const checks = await page.evaluate<string>("document.querySelector('[data-run-stop]').innerText");
    // Each stop lists what it lacks, and nothing that is settled (Kiln Follow Your Run UI AC-STOP-03).
    expect(checks).not.toMatch(/Feature branch current|Waived/);
    expect(checks).toMatch(/The phase plan needs fixing[\s\S]*Phase 4 names an unknown dependency\s+Phase 5 has a different unknown dependency/);
    expect(checks).toMatch(/Billing needs a decision\s+Review metered use/);
    // Going on without a fix asks before it sends anything (AC-WAIVE-01).
    await page.evaluate(`${button("Carry on without fixing it")}.click()`);
    await page.waitFor(`!!document.querySelector('[data-run-stop] [data-going-on]')`);
    expect(await page.evaluate<string>("document.querySelector('[data-going-on]').innerText")).toMatch(/Phase 7/i);
    expect(server.commands).toEqual([]);
    await page.evaluate(`document.querySelector('[data-going-on-yes]').click()`);
    await page.waitFor(`document.querySelector('[data-going-on] [role="status"]')?.innerText.includes('marked Changed')`); // Asked again, from what the check found.
    const changed = await page.evaluate<string>("document.querySelector('[data-run-stop] [data-leading]').innerText");
    expect(changed).toContain(`New ${item.text}`);
    expect(changed).toContain(`Changed ${other.text}`);
    const approval = '[data-run-stop] [data-separate-charges] input';
    expect(await page.evaluate<number>("document.querySelectorAll('[data-separate-charges]').length")).toBe(1);
    await page.evaluate(`document.querySelector(${JSON.stringify(approval)}).click()`);
    await page.waitFor(`!document.querySelector(${JSON.stringify(approval)}).disabled`);
    const billingCommand = server.commands.find(command => command.startsWith("POST /api/billing/approval "));
    expect(billingCommand).toContain('"readingId":"reading-1"');
    if (process.env.KILN_SCREENSHOTS) writeFileSync(join(process.env.KILN_SCREENSHOTS, "parallel-billing-hold.png"), await page.screenshot());

    await page.evaluate(`document.querySelector('[data-phase-card="${first.phaseId}"] a').click()`);
    await page.waitFor(`location.pathname.endsWith('/phase/${first.phaseId}') && document.body.innerText.includes(${JSON.stringify(ownCheck)})`);
    expect(await page.evaluate<string>("document.body.innerText")).not.toMatch(/Billing needs a decision|Review metered use/);
    await page.navigate(`location.href = ${JSON.stringify(`${server.address}/phase/${second.phaseId}`)}`);
    await page.waitFor(`location.pathname.endsWith('/phase/${second.phaseId}') && document.querySelector('main[data-page=session]')`);
    const detail = await page.evaluate<string>("document.body.innerText");
    expect(detail).toContain("This phase’s launch waits for the run’s billing approval.");
    expect(detail).toMatch(/Waiting to launch/i);
    expect(detail).not.toMatch(/Billing needs a decision|Review metered use|Interrupted/);
  } finally { await page.close(); await server.close(); }
});

/** Phase 2b at Merge back bringing in phase 2a's work, phase 3 stopped beside it, phase 4 waiting for a place, and the plan and a billing hold stopping the whole run. */
function sideBySide(): Snapshot {
  const running = runningSnapshot();
  const stopped = needsYouMessageSnapshot().needsYou!;
  const steps = running.current!.steps.map((step, index) => index === 5 ? { ...step, name: "Merge back", state: "current" as const } : { ...step, state: "finished" as const });
  return {
    ...running,
    feature: { ...running.feature, phasesTotal: 5 },
    phases: running.phases.map(row => row.id === "3" ? { ...row, state: "needs_you" } : row.id === "4" ? { ...row, state: "next", waits: { reason: "no_place" }, runsAlone: { reason: "merge_in", phases: ["2a"] } } : row),
    current: { ...running.current!, steps },
    inProgress: [
      { phaseId: "2b", key: "2b", state: "working", headerState: "running", shown: true, current: { ...running.current!, steps }, bringingIn: ["2a"], workspace: { folder: "~/devel/acme-shop-kiln/customer-returns-phase-2b", branch: "wt/customer-returns-phase-2b" }, controlToken: "token-2b" },
      { phaseId: "3", key: "3", state: "needs_you", headerState: "needs_you", needsYou: { ...stopped, phaseId: "3" }, workspace: { folder: "~/devel/acme-shop-kiln/customer-returns-phase-3", branch: "wt/customer-returns-phase-3" }, controlToken: "token-3" },
    ],
    runStops: [
      runStop({ phaseId: "run", kind: "done_check", title: "The phase plan needs fixing", stoppedAt: "2026-10-17T15:50:00Z", checks: [{ name: "Phase plan reads", passed: false, facts: ["phase-4-labels.md: the dependency list names phase 9"] }], checkedAt: "2026-10-17T15:50:00Z" }),
      runStop({ phaseId: "4", kind: "done_check", title: "Billing needs a decision", stoppedAt: "2026-10-17T15:52:00Z", checks: [] }),
    ],
    parallelHeader: { state: { kind: "needs_you", phases: [], inProgress: 2, runStop: { title: "The phase plan needs fixing", stoppedAt: "2026-10-17T15:50:00Z" } }, maximum: 2, addition: { kind: "run_stopped" } },
  } as Snapshot;
}

it.each([1200, 390])("shows a card per phase, the run's stop above them, the header's words and the plan's lines, and acts on each phase with its own token at width %i", async width => {
  const sent: { command: string; body: string; headers: IncomingHttpHeaders }[] = [];
  const server = await serveViewFixture({ port: 0, folder: "customer-returns", snapshot: sideBySide(), respond: async (command, body, headers) => { sent.push({ command, body, headers }); return { status: 200, body: { ok: true } }; } });
  const page = await chrome.open(server.address, { width, height: 1100 });
  try {
    await page.waitFor(`document.querySelectorAll('[data-phase-card]').length===2`);
    const text = await page.evaluate<string>("document.body.innerText");
    // AC-PAGE-01: one card for the whole run's stops, each under its own heading, above one card per phase in plan order.
    expect(text).toMatch(/NEEDS YOU · THE WHOLE RUN|Needs you · the whole run/i);
    expect(await page.evaluate<number>("document.querySelectorAll('[data-run-stop]').length")).toBe(1);
    expect(await page.evaluate<string[]>("Array.from(document.querySelectorAll('[data-run-stop-part] h2')).map(e=>e.textContent.trim())")).toEqual(["The phase plan needs fixing", "Billing needs a decision"]);
    // It says once that nothing new starts and which phase carries on; each stop has its terminal command, and one Check again looks at both (Kiln Follow Your Run UI AC-STOP-03).
    expect(await page.evaluate<string[]>("Array.from(document.querySelectorAll('[data-run-stop-line]')).map(e=>e.textContent.trim())")).toEqual(["Nothing new starts until both are settled. Phase 2b carries on and merges back when it finishes."]);
    expect(await page.evaluate<number>("document.querySelectorAll('[data-run-stop] [data-terminal=starts_new]').length")).toBe(2);
    expect(await page.evaluate<number>("document.querySelectorAll('[data-run-stop] [data-check-again]').length")).toBe(1);
    expect(await page.evaluate<string[]>("Array.from(document.querySelectorAll('[data-phase-card]')).map(e=>e.dataset.phaseCard)")).toEqual(["2b", "3"]);
    expect(await page.evaluate<boolean>("document.querySelector('[data-run-stop]').compareDocumentPosition(document.querySelector('[data-phase-card]')) & Node.DOCUMENT_POSITION_FOLLOWING")).toBeTruthy();
    // The stopped card holds what one stop's card holds: its steps, what it lacks with today's facts, what its agent said last,
    // the reply and Resume, the terminal command and Check again (AC-PAGE-01; Kiln Follow Your Run UI AC-STOP-01).
    const stoppedCard = await page.evaluate<string>(cardText("3"));
    expect(stoppedCard).toMatch(/said last[\s\S]*Critical finding, stopping to surface/i);
    expect(stoppedCard).toContain("claude --resume");
    expect(stoppedCard).toMatch(/Phase document closed\s+Not yet[\s\S]*No Closed line in phase-2b-store-credit\.md/);
    expect(await page.evaluate<number>("document.querySelectorAll('[data-phase-card=\"3\"] .steps').length")).toBe(1);
    expect(await page.evaluate<boolean>(`!!${cardButton("3", "Check again")} && !!${cardButton("3", "Resume")} && document.querySelectorAll('[data-phase-card="3"] textarea').length === 1`)).toBe(true);
    // Not the page around it: no second header or Accounts card inside the card.
    expect(await page.evaluate<number>("document.querySelectorAll('[data-phase-card] .header, [data-phase-card] main').length")).toBe(0);
    // Side by side where the page is wide, one above another where it isn't.
    const tops = await page.evaluate<number[]>("Array.from(document.querySelectorAll('[data-phase-card]')).map(e=>Math.round(e.getBoundingClientRect().top))");
    if (width >= 1200) expect(tops[0]).toBe(tops[1]); else expect(tops[1]).toBeGreaterThan(tops[0]!);
    // AC-PAGE-02: the card at Merge back names whose work it brings in.
    expect(await page.evaluate<string>("document.querySelector('[data-bringing-in]').innerText")).toMatch(/Bringing in phase 2a[\s\S]*re-running the tests before it merges back/);
    // The header says what the whole run's stop needs (Kiln Follow Your Run UI AC-JOURNEY-04); what comes next stands over the cards (AC-PAGE-03).
    const header = await page.evaluate<string>("document.querySelector('.header .state').innerText");
    expect(header.replace(/\s+/g, " ")).toBe("Needs you Waiting for you Fix the phase plan");
    expect(await page.evaluate<string>("document.querySelector('[data-work-heading]').innerText")).toMatch(/Two phases in progress\s+Nothing new starts until both are settled/);
    expect(header).not.toContain("phases done");
    // A working card keeps its own way to its session (Kiln Follow Your Run UI AC-NOW-02).
    expect(await page.evaluate<string>("document.querySelector('[data-phase-card=\"2b\"]').innerText")).toContain("Watch the session");
    // AC-PAGE-04: the unstarted phase's line and its Runs alone tag.
    expect(await page.evaluate<string>("document.querySelector('li[data-phase=\"4\"]').innerText")).toMatch(/Runs alone[\s\S]*Merges in phase 2a[\s\S]*Starts when a phase in progress finishes/);
    expect(await page.evaluate("document.documentElement.scrollWidth <= innerWidth")).toBe(true);

    // The run's Check again names no phase, nor a conversation of one.
    await page.evaluate(`document.querySelector('[data-run-stop] [data-check-again]').click()`);
    await page.waitFor(`!document.querySelector('[data-run-stop] [data-check-again]').disabled`);
    const run = sent.find(one => one.command === "POST /api/check-again")!;
    expect(run.headers["x-kiln-phase"]).toBeUndefined();
    expect(run.body).toBe("");

    // The stopped card's reply and resume go to phase 3, with phase 3's token.
    sent.length = 0;
    await page.evaluate(`(() => { const box = document.querySelector('[data-phase-card="3"] textarea'); box.value = "Use the store's default"; box.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    await page.waitFor(`!!${cardButton("3", "Send and resume")}`);
    await page.evaluate(`${cardButton("3", "Send and resume")}.click()`);
    for (let tries = 0; tries < 100 && !sent.some(one => one.command === "POST /api/resume"); tries++) await new Promise(resolve => setTimeout(resolve, 25));
    expect(sent.find(one => one.command === "POST /api/resume")?.headers).toMatchObject({ "x-kiln-phase": "3", "x-kiln-status": "token-3" });
    // So does its Check again.
    sent.length = 0;
    await page.waitFor(`!${cardButton("3", "Check again")}.disabled`);
    await page.evaluate(`${cardButton("3", "Check again")}.click()`);
    for (let tries = 0; tries < 100 && !sent.some(one => one.command === "POST /api/check-again"); tries++) await new Promise(resolve => setTimeout(resolve, 25));
    expect(sent.find(one => one.command === "POST /api/check-again")?.headers).toMatchObject({ "x-kiln-phase": "3", "x-kiln-status": "token-3" });

    // Phase 3's own page acts on phase 3, with phase 3's token.
    await page.evaluate(`Array.from(document.querySelectorAll('[data-phase-card="3"] a')).find(e=>e.textContent.includes('Read the session')).click()`);
    await page.waitFor(`location.pathname.endsWith('/phase/3') && !!${button("Check again")}`);
    sent.length = 0;
    await page.evaluate(`${button("Check again")}.click()`);
    await page.waitFor(`!${button("Check again")}.disabled`);
    const own = sent.find(one => one.command === "POST /api/check-again")!;
    expect(own.headers).toMatchObject({ "x-kiln-phase": "3", "x-kiln-status": "token-3" });
  } finally { await page.close(); await server.close(); }
});

/** After a restart: phase 2b interrupted, phase 3 waiting for usage with the restart review holding its resume, and the review over both. */
function afterRestart(): Snapshot {
  const running = runningSnapshot();
  const waiting = { ...waitingSnapshot().waiting!, phaseId: "3" };
  return {
    ...running,
    feature: { ...running.feature, state: "paused", phasesTotal: 5 },
    phases: running.phases.map(row => row.id === "2b" ? { ...row, state: "interrupted" } : row.id === "3" ? { ...row, state: "waiting" } : row),
    current: undefined,
    inProgress: [
      { phaseId: "2b", key: "2b", state: "interrupted", headerState: "interrupted", steps: running.current!.steps, workspace: { folder: "~/devel/acme-shop-kiln/customer-returns-phase-2b", branch: "wt/customer-returns-phase-2b" }, controlToken: "token-2b" },
      { phaseId: "3", key: "3", state: "waiting", headerState: "waiting", waiting, resumeHeldBy: { reason: "restart" }, workspace: { folder: "~/devel/acme-shop-kiln/customer-returns-phase-3", branch: "wt/customer-returns-phase-3" }, controlToken: "token-3" },
    ],
    restartReview: { phases: [{ activityKey: "2b", action: "resume" }, { activityKey: "3", action: "wait" }] },
    parallelHeader: { state: { kind: "interrupted", phases: ["2b"], inProgress: 2, title: "Store credit" }, maximum: 2 },
  } as unknown as Snapshot;
}

it("keeps the Runs alone tag on a phase that has already started (AC-PAGE-04)", async () => {
  const snapshot = afterRestart();
  snapshot.phases = snapshot.phases.map(row => row.id === "2b" ? { ...row, runsAlone: { reason: "merge_in", phases: ["2a"] } } : row.id === "3" ? { ...row, state: "planned" } : row);
  snapshot.inProgress = snapshot.inProgress!.slice(0, 1);
  snapshot.restartReview = { activityKey: "2b", action: "resume", phases: [{ activityKey: "2b", action: "resume" }] };
  snapshot.parallelHeader = { state: { kind: "interrupted", phases: ["2b"], inProgress: 1, title: "Store credit" }, maximum: 2 };
  const server = await serveViewFixture({ port: 0, folder: "customer-returns", snapshot, respond: async () => ({ status: 200, body: { ok: true } }) });
  const page = await chrome.open(server.address, { width: 1200, height: 1100 });
  try {
    await page.waitFor(`!!document.querySelector('li[data-phase="2b"]')`);
    expect(await page.evaluate(`document.querySelector('li[data-phase="2b"] .row-tag')?.textContent`)).toBe("Runs alone");
    expect(await page.evaluate(`document.querySelector('li[data-phase="2b"] [data-runs-alone]')?.textContent`)).toBe("Merges in phase 2a");
  } finally { await page.close(); await server.close(); }
});

it("after a restart shows how each phase goes on above the cards with Resume Kiln, an interrupted card, and a waiting card whose wait it starts again (AC-PAGE-01; Kiln Follow Your Run UI AC-STOP-03)", async () => {
  const sent: string[] = [];
  const server = await serveViewFixture({ port: 0, folder: "customer-returns", snapshot: afterRestart(), respond: async command => { sent.push(command); return { status: 200, body: { ok: true } }; } });
  const page = await chrome.open(server.address, { width: 1200, height: 1100 });
  try {
    await page.waitFor(`document.querySelectorAll('[data-phase-card]').length===2 && !!document.querySelector('[data-restart-review]')`);
    // The run's card sits above the phases' cards.
    expect(await page.evaluate<boolean>("!!(document.querySelector('[data-restart-review]').compareDocumentPosition(document.querySelector('[data-phase-card]')) & Node.DOCUMENT_POSITION_FOLLOWING)")).toBe(true);
    expect(await page.evaluate<string>("document.querySelector('[data-restart-review]').innerText")).toMatch(/Kiln was stopped while two phases were in progress\s+2b\s+Carries its conversation on\s+3\s+Waits (for|until) Claude Code[\s\S]*Resume Kiln/);
    expect(await page.evaluate<string>("document.querySelector('[data-phase-card=\"2b\"]').innerText")).toMatch(/INTERRUPTED|Interrupted/);
    // Its steps as they stood (mockup 17).
    expect(await page.evaluate<number>("document.querySelectorAll('[data-phase-card=\"2b\"] .steps li:not(.rule)').length")).toBe(running().current!.steps.length);
    const waitingCard = await page.evaluate<string>("document.querySelector('[data-phase-card=\"3\"]').innerText");
    expect(waitingCard).toMatch(/Waiting for usage/i);
    expect(waitingCard).toContain("Resume Kiln starts its wait again.");
    expect(waitingCard).not.toContain("carries on by itself");
    // A phase the review lists has no Resume now of its own; Resume Kiln acts on it.
    expect(await page.evaluate<boolean>(`!${cardButton("3", "Resume now")}`)).toBe(true);
    await page.evaluate(`${button("Resume Kiln")}.click()`);
    for (let tries = 0; tries < 100 && !sent.length; tries++) await new Promise(resolve => setTimeout(resolve, 25));
    expect(sent).toContain("POST /api/start");
  } finally { await page.close(); await server.close(); }
});

/**
 * Phase 2b pausing under a Pause now of its own, phase 3 paused, phase 4 waiting for usage under the
 * run's pause, phase 5 waiting with nothing holding it.
 */
function restingCards(): Snapshot {
  const base = runningSnapshot();
  const pausing = pausingSnapshot();
  const paused = pausedHoldSnapshot();
  const carry = pausedHoldSnapshot({}, { history: { state: "unavailable", reason: "missing" } });
  delete carry.needsYou!.resumeCommand;
  Object.assign(carry.needsYou!, { reopen: { state: "unavailable", reason: "missing" }, carryOn: { available: true, endsHold: "takeover" } });
  const waiting = waitingSnapshot().waiting!;
  const place = (id: string) => ({ folder: `~/devel/acme-shop-kiln/customer-returns-phase-${id}`, branch: `wt/customer-returns-phase-${id}` });
  return {
    ...base,
    feature: { ...base.feature, phasesTotal: 6 },
    phases: base.phases.map(row => row.id === "3" || row.id === "5" ? { ...row, state: "needs_you" } : row),
    inProgress: [
      { phaseId: "2b", key: "2b", state: "needs_you", headerState: "pausing", current: base.current, liveControl: pausing.liveControl, workspace: place("2b"), controlToken: "token-2b" },
      { phaseId: "3", key: "3", state: "needs_you", headerState: "paused", needsYou: { ...paused.needsYou!, phaseId: "3" }, liveControl: { ...paused.liveControl!, label: "Phase 3", pauseNow: { ...paused.liveControl!.pauseNow!, activityKey: "3", label: "phase 3" } }, workspace: place("3"), controlToken: "token-3" },
      { phaseId: "5", key: "5", state: "needs_you", headerState: "paused", needsYou: { ...carry.needsYou!, phaseId: "5" }, liveControl: { ...carry.liveControl!, label: "Phase 5", pauseNow: { ...carry.liveControl!.pauseNow!, activityKey: "5", label: "phase 5" } }, workspace: place("5"), controlToken: "token-5" },
      { phaseId: "4", key: "4", state: "waiting", headerState: "waiting", waiting: { ...waiting, phaseId: "4" }, resumeHeldBy: { reason: "pause" }, workspace: place("4"), controlToken: "token-4" },
      { phaseId: "1", key: "1", state: "waiting", headerState: "waiting", waiting: { ...waiting, phaseId: "1" }, workspace: place("1"), controlToken: "token-1" },
    ],
    parallelHeader: { state: { kind: "pausing", phases: ["2b"], inProgress: 5 }, maximum: 3 },
  } as unknown as Snapshot;
}

it("gives a pausing, a paused and a waiting phase the card today's page gives one phase in that state, each acting on its own phase (AC-PAGE-01)", async () => {
  const sent: { command: string; headers: IncomingHttpHeaders }[] = [];
  const server = await serveViewFixture({ port: 0, folder: "customer-returns", snapshot: restingCards(), respond: async (command, _body, headers) => { sent.push({ command, headers }); return { status: 200, body: { ok: true } }; } });
  const page = await chrome.open(server.address, { width: 1200, height: 1400, clock: USAGE_LIMIT_NOW + 10 * 60_000, timeZone: TIME_ZONE });
  try {
    await page.waitFor(`document.querySelectorAll('[data-phase-card]').length===5`);
    // Pausing: the card, its steps and the way to its session, with what the pause waits for and its Cancel.
    const pausingCard = await page.evaluate<string>(cardText("2b"));
    expect(pausingCard).toMatch(/^Pausing/im);
    expect(pausingCard).toContain("Watch the session");
    expect(await page.evaluate<string[]>("Array.from(document.querySelectorAll('[data-phase-card=\"2b\"] .steps li:not(.rule)')).map(e=>e.innerText.trim())")).toEqual(runningSnapshot().current!.steps.map(step => expect.stringContaining(step.name)));
    expect(pausingCard).toContain("npm test -- src/refunds");
    expect(await page.evaluate<boolean>(`!!Array.from(document.querySelectorAll('[data-phase-card="2b"] button')).find(e=>/^Cancel/.test(e.textContent.trim()))`)).toBe(true);
    // Paused: Resume with its note, and the conversation's terminal command beside it.
    const pausedCard = await page.evaluate<string>(cardText("3"));
    expect(pausedCard).toMatch(/Resume phase 3[\s\S]*Or carry it on in a terminal, then resume/);
    expect(pausedCard).toContain("claude --resume");
    expect(await page.evaluate<boolean>(`!!${cardButton("3", "Resume phase 3")}`)).toBe(true);
    // Paused where the conversation can't be reopened: a reply that starts a new session, and the terminal command that starts one, on its own card.
    const carryCard = await page.evaluate<string>(cardText("5"));
    expect(carryCard).toMatch(/Reply here and let Kiln carry on[\s\S]*Starts a new session/);
    expect(carryCard).not.toContain("claude --resume");
    // Waiting with nothing holding it: which limit is used up, when it carries on by itself, and the command that signs in to another account (Kiln Follow Your Run UI AC-STOP-04).
    const freeCard = await page.evaluate<string>(cardText("1"));
    expect(freeCard).toMatch(/Claude Code’s 5-hour usage limit is used up\. It carries on by itself at 3:40 PM, in 1h 2m, when the limit resets\./);
    expect(freeCard).toMatch(/claude auth login[\s\S]*--email/i);
    expect(freeCard).toContain("This account’s 5-hour usage limit is at 100% until 3:40 PM.");
    // Resume now is its one action: no Check again and no terminal hand-back.
    expect(await page.evaluate<string[]>(`Array.from(document.querySelectorAll('[data-phase-card="1"] button')).map(e=>e.textContent.trim()).filter(Boolean)`)).toEqual(["Summary", "Resume now"]);
    // Each resting card shows its own progress steps.
    const stepsOf = (phase: string) => page.evaluate<string[]>(`Array.from(document.querySelectorAll('[data-phase-card="${phase}"] .steps li:not(.rule)')).map(e=>e.innerText.trim())`);
    expect([waitingSnapshot().waiting!.steps!.length, pausedHoldSnapshot().needsYou!.steps!.length]).toEqual([6, 6]);
    expect(await stepsOf("1")).toEqual(waitingSnapshot().waiting!.steps!.map(step => expect.stringContaining(step.name)));
    expect(await stepsOf("3")).toEqual(pausedHoldSnapshot().needsYou!.steps!.map(step => expect.stringContaining(step.name)));
    // Waiting under the run's pause: resuming the run starts its wait again, so it has no Resume now of its own (Kiln Follow Your Run UI AC-STOP-04).
    const heldCard = await page.evaluate<string>(cardText("4"));
    expect(heldCard).toContain("It resets at 3:40 PM. Resuming the run starts its wait again.");
    expect(heldCard).not.toContain("carries on by itself");
    expect(freeCard).toContain("carries on by itself");
    expect(await page.evaluate<boolean>(`!${cardButton("4", "Resume now")}`)).toBe(true);
    await page.evaluate(`${cardButton("1", "Resume now")}.click()`);
    for (let tries = 0; tries < 100 && !sent.some(one => one.command === "POST /api/resume"); tries++) await new Promise(resolve => setTimeout(resolve, 25));
    expect(sent.find(one => one.command === "POST /api/resume")?.headers).toMatchObject({ "x-kiln-phase": "1", "x-kiln-status": "token-1" });
    expect(await page.evaluate("document.documentElement.scrollWidth <= innerWidth")).toBe(true);
    if (process.env.KILN_SCREENSHOTS) writeFileSync(join(process.env.KILN_SCREENSHOTS, "parallel-resting-cards.png"), await page.screenshot());
    const atGate = restingCards();
    atGate.inProgress![0]!.liveControl!.pauseNow!.stopped = true;
    atGate.inProgress![0]!.liveControl!.pauseNow!.running = [];
    atGate.inProgress![0]!.liveControl!.pauseNow!.cancel = { available: false, reason: "Claude has stopped." };
    server.send("snapshot", atGate);
    await page.waitFor(`${cardText("2b")}.includes('checking nothing is still running')`);
    expect(await page.evaluate<string>(cardText("2b"))).toMatch(/Build[\s\S]*Watch the session/);
    // The pausing card's Watch the session opens the phase's session page, which says the same of the pause.
    await page.evaluate(`Array.from(document.querySelectorAll('[data-phase-card="2b"] a')).find(e=>e.textContent.includes('Watch the session')).click()`);
    await page.waitFor(`location.pathname.endsWith('/phase/2b') && !!document.querySelector('a.back') && document.querySelector('a.back').textContent.includes('Back to the run')`);
    await page.waitFor(`document.querySelector('main[data-page=session] [role="status"]')?.innerText.includes('checking nothing is still running')`);
  } finally { await page.close(); await server.close(); }
});

it("puts the cards in plan order whatever order they arrive in, and a waiting card whose resume a billing decision holds says so (AC-PAGE-01; Kiln Follow Your Run UI AC-STOP-04)", async () => {
  const snapshot = restingCards();
  snapshot.inProgress!.reverse();
  snapshot.inProgress!.find(entry => entry.phaseId === "4")!.resumeHeldBy = { reason: "billing", activityKey: "2b" };
  const server = await serveViewFixture({ port: 0, folder: "customer-returns", snapshot, respond: async () => ({ status: 200, body: { ok: true } }) });
  const page = await chrome.open(server.address, { width: 1200, height: 1400, clock: USAGE_LIMIT_NOW + 10 * 60_000, timeZone: TIME_ZONE });
  try {
    await page.waitFor(`document.querySelectorAll('[data-phase-card]').length===5`);
    expect(await page.evaluate<string[]>("Array.from(document.querySelectorAll('[data-phase-card]')).map(e=>e.dataset.phaseCard)")).toEqual(["1", "2b", "3", "4", "5"]);
    const heldCard = await page.evaluate<string>(cardText("4"));
    expect(heldCard).toContain("It goes on once you have decided about billing.");
    expect(heldCard).toContain("sign in to it in a terminal, then press Check again");
    expect(heldCard).not.toMatch(/carries on by itself|Resume now/);
    expect(await page.evaluate<string>(cardText("1"))).toContain("It carries on by itself");
  } finally { await page.close(); await server.close(); }
});

it("shows the whole run's stop on a card above the one phase that holds a place, and alone once none does (AC-PAGE-01; Kiln Follow Your Run UI AC-STOP-03)", async () => {
  const one = sideBySide();
  one.inProgress = one.inProgress!.slice(0, 1);
  one.runStops = one.runStops!.slice(0, 1);
  one.parallelHeader = { ...one.parallelHeader!, state: { ...one.parallelHeader!.state!, inProgress: 1 } };
  const server = await serveViewFixture({ port: 0, folder: "customer-returns", snapshot: one, respond: async () => ({ status: 200, body: { ok: true } }) });
  const page = await chrome.open(server.address, { width: 1200, height: 1100 });
  try {
    await page.waitFor(`document.querySelectorAll('[data-phase-card]').length===1 && !!document.querySelector('[data-run-stop]')`);
    expect(await page.evaluate<number>("document.querySelectorAll('[data-run-stop]').length")).toBe(1);
    expect(await page.evaluate<string[]>("Array.from(document.querySelectorAll('[data-phase-card]')).map(e=>e.dataset.phaseCard)")).toEqual(["2b"]);
    expect(await page.evaluate<boolean>("!!(document.querySelector('[data-run-stop]').compareDocumentPosition(document.querySelector('[data-phase-card]')) & Node.DOCUMENT_POSITION_FOLLOWING)")).toBe(true);
    const stop = await page.evaluate<string>("document.querySelector('[data-run-stop]').innerText");
    expect(stop).toMatch(/The phase plan needs fixing[\s\S]*phase-4-labels\.md: the dependency list names phase 9/);
    expect(await page.evaluate<boolean>(`!!Array.from(document.querySelectorAll('[data-run-stop] button')).find(e=>e.textContent.trim()==="Check again")`)).toBe(true);

    // No phase holds a place: the stop keeps its card, with its Check again, and no work's card stands under it.
    const none = sideBySide();
    const [planStop] = none.runStops!;
    Object.assign(none, { inProgress: [], runStops: [planStop], current: undefined, feature: { ...none.feature, state: "needs_you" },
      needsYou: { ...needsYouMessageSnapshot().needsYou!, phaseId: "run", kind: "done_check", title: planStop!.title, checks: planStop!.checks } });
    server.send("snapshot", none);
    await page.waitFor(`document.querySelectorAll('[data-phase-card]').length===0 && document.body.innerText.includes('phase-4-labels.md: the dependency list names phase 9')`);
    expect(await page.evaluate<number>("document.querySelectorAll('[data-run-stop]').length")).toBe(1);
    expect(await page.evaluate<number>("document.querySelectorAll('[data-work-card=needs_you]').length")).toBe(0);
    expect(await page.evaluate<string>("document.querySelector('[data-run-stop-line]').innerText")).toBe("Nothing new starts until it’s fixed.");
    // Its actions are the run's one stop's, which name no phase.
    server.commands.length = 0;
    await page.evaluate(`document.querySelector('[data-run-stop] [data-check-again]').click()`);
    await page.waitFor(`!document.querySelector('[data-run-stop] [data-check-again]').disabled`);
    expect(server.commands).toEqual(["POST /api/check-again"]);
  } finally { await page.close(); await server.close(); }
});

// Catches a running card showing the run's current phase's steps or link in place of its own (AC-PAGE-01).
it("gives each running card its own progress steps and its own way to its session", async () => {
  const base = runningSnapshot();
  const steps = base.current!.steps.map((step, index) => ({ ...step, state: index < 3 ? "finished" as const : index === 3 ? "current" as const : "unreached" as const }));
  const sixth = { ...base.current!, phaseId: "6", sessionId: "session-6", steps };
  const snapshot = {
    ...base,
    feature: { ...base.feature, phasesTotal: 6 },
    phases: [...base.phases, { ...base.phases.at(-1)!, id: "6", title: "Gift cards", state: "implementing" }],
    inProgress: [
      { phaseId: "2b", key: "2b", state: "working", headerState: "running", shown: true, current: base.current, workspace: { folder: "~/devel/acme-shop-kiln/customer-returns-phase-2b", branch: "wt/customer-returns-phase-2b" }, controlToken: "token-2b" },
      { phaseId: "6", key: "6", state: "working", headerState: "running", current: sixth, workspace: { folder: "~/devel/acme-shop-kiln/customer-returns-phase-6", branch: "wt/customer-returns-phase-6" }, controlToken: "token-6" },
    ],
    parallelHeader: { state: { kind: "running", phases: ["2b", "6"], inProgress: 2 }, maximum: 2, addition: { kind: "nothing_else" } },
  } as unknown as Snapshot;
  const server = await serveViewFixture({ port: 0, folder: "customer-returns", snapshot, respond: async () => ({ status: 200, body: { ok: true } }) });
  const page = await chrome.open(server.address, { width: 1200, height: 1100 });
  try {
    await page.waitFor(`document.querySelectorAll('[data-phase-card]').length===2`);
    const stepsOf = (phase: string) => page.evaluate<string[]>(`Array.from(document.querySelectorAll('[data-phase-card="${phase}"] .steps li:not(.rule)')).map(e=>e.className.split(' ')[0]+':'+e.textContent.trim())`);
    expect(await stepsOf("6")).toEqual(steps.map(step => `${step.state}:${step.name}`));
    expect(await stepsOf("2b")).toEqual(base.current!.steps.map(step => `${step.state}:${step.name}`));
    const link = (phase: string) => page.evaluate<string>(`Array.from(document.querySelectorAll('[data-phase-card="${phase}"] a')).find(e=>e.textContent.includes('Watch the session')).getAttribute('href')`);
    expect(await link("6")).toMatch(/\/phase\/6$/);
    expect(await link("2b")).toMatch(/\/phase\/2b$/);
    await page.evaluate(`Array.from(document.querySelectorAll('[data-phase-card="6"] a')).find(e=>e.textContent.includes('Watch the session')).click()`);
    await page.waitFor(`location.pathname.endsWith('/phase/6')`);
  } finally { await page.close(); await server.close(); }
});

/** Phases 2b, 3 and 4 each stopped with an action today's Needs you page offers for that stop, beside each other. */
function stoppedCards(): Snapshot {
  const base = runningSnapshot();
  const recovery = (phaseKey: string, stop: NonNullable<Snapshot["needsYou"]>) => ({ ...stop, phaseId: phaseKey, phaseRecovery: { target: { executionId: "display-execution", phaseKey, sessionId: stop.sessionId!, stoppedAt: stop.stoppedAt }, completion: "incomplete" as const } });
  const message = needsYouMessageSnapshot().needsYou!;
  const work = { repositories: [{ name: "acme-shop", commits: [], uncommittedFiles: 0 }], builtNothing: true };
  const marked = recovery("2b", handBackSnapshot({ rechecked: true }).needsYou!);
  const startAgain = recovery("3", { ...message, case: "could_not_start", launchFailure: { ran: "claude", folder: "/w", sentence: "Kiln ran `claude` in the worktree, and the computer couldn't start it.", error: "spawn claude EAGAIN", at: message.stoppedAt, launches: 1 }, startAgain: { available: true }, nothingToCheck: true, resumeOffered: false, work, checks: [] } as NonNullable<Snapshot["needsYou"]>);
  delete startAgain.finalMessage; delete startAgain.resumeCommand;
  const carry = recovery("4", { ...message, case: "built_nothing", conversationRanMs: 120_000, nothingToCheck: true, resumeOffered: false, reopen: { state: "unavailable", reason: "missing" }, carryOn: { available: true }, work, checks: [] } as NonNullable<Snapshot["needsYou"]>);
  delete carry.resumeCommand;
  const place = (id: string) => ({ folder: `~/devel/acme-shop-kiln/customer-returns-phase-${id}`, branch: `wt/customer-returns-phase-${id}` });
  const card = (stop: NonNullable<Snapshot["needsYou"]>) => ({ phaseId: stop.phaseId, key: stop.phaseId, state: "needs_you", headerState: "needs_you", needsYou: stop, workspace: place(stop.phaseId), controlToken: `token-${stop.phaseId}` });
  return {
    ...base,
    phases: base.phases.map(row => ["2b", "3", "4"].includes(row.id) ? { ...row, state: "needs_you" } : row),
    inProgress: [card(marked), card(startAgain), card(carry)],
    parallelHeader: { state: { kind: "needs_you", phases: ["2b", "3", "4"], inProgress: 3 }, maximum: 3 },
  } as unknown as Snapshot;
}

// Catches a Needs you card dropping an action today's page offers for its stop, or sending it for another phase (AC-PAGE-01).
it("gives each Needs you card the actions today's page offers for its stop, each sent for its own phase (AC-PAGE-01)", async () => {
  const sent: { command: string; headers: IncomingHttpHeaders }[] = [];
  const server = await serveViewFixture({ port: 0, folder: "customer-returns", snapshot: stoppedCards(), respond: async (command, _body, headers) => { sent.push({ command, headers }); return { status: 200, body: { ok: true } }; } });
  const page = await chrome.open(server.address, { width: 1200, height: 1600 });
  try {
    await page.waitFor(`document.querySelectorAll('[data-phase-card]').length===3`);
    const buttons = (phase: string) => page.evaluate<string[]>(`Array.from(document.querySelectorAll('[data-phase-card="${phase}"] button')).filter(e=>!e.matches('[data-phase-summary]')).map(e=>e.textContent.trim())`);
    // Going on without a fix on the rechecked stop, Start again where the session never began, and a reply to a new session where the conversation can't be reopened.
    expect((await buttons("2b")).filter(Boolean)).toEqual(["Resume", "Check again", "Mark phase 2b done anyway"]);
    expect((await buttons("3")).filter(Boolean)).toEqual(["Check again", "Start Phase 3 again"]);
    expect((await buttons("4")).filter(Boolean)).toEqual(["Check again", "Send reply & continue Phase 4", "Check again"]);
    expect(await page.evaluate<string>(cardText("4"))).toContain("Reply here and let Kiln carry on");
    const press = async (phase: string, label: string) => {
      sent.length = 0;
      await page.waitFor(`!!${cardButton(phase, label)} && !${cardButton(phase, label)}.disabled`);
      await page.evaluate(`${cardButton(phase, label)}.click()`);
      for (let tries = 0; tries < 100 && !sent.length; tries++) await new Promise(resolve => setTimeout(resolve, 25));
      return sent.map(one => [one.command, one.headers["x-kiln-phase"], one.headers["x-kiln-status"]]);
    };
    // It asks first, and sends nothing until the person says yes (Kiln Follow Your Run UI AC-WAIVE-01).
    await page.evaluate(`${cardButton("2b", "Mark phase 2b done anyway")}.click()`);
    await page.waitFor(`!!${cardButton("2b", "Yes, mark it done")}`);
    expect(sent).toEqual([]);
    expect(await press("2b", "Yes, mark it done")).toEqual([["POST /api/mark-complete", "2b", "token-2b"]]);
    expect(await press("3", "Start Phase 3 again")).toEqual([["POST /api/start-again", "3", "token-3"]]);
    expect(await press("4", "Send reply & continue Phase 4")).toEqual([["POST /api/carry-on", "4", "token-4"]]);
  } finally { await page.close(); await server.close(); }
});

// Catches a card dropping the missing-repository question or a usage-limit stop's facts and choices (AC-PAGE-01).
it("gives a card stopped for a repository Kiln couldn't find its question, and one stopped at a usage limit its facts and choices (AC-PAGE-01)", async () => {
  const base = runningSnapshot();
  const located: NonNullable<Snapshot["needsYou"]> = {
    phaseId: "3", kind: "plan", stoppedAt: "2026-10-17T18:05:00Z", checkedAt: "2026-10-17T18:05:00Z", resumeOffered: false,
    checks: [{ name: "Phase plan reads", passed: false, facts: ["phase-3-returns-dashboard.md names acme-labs/inventory, and Kiln couldn’t find a checkout of it"] }],
    freshSessionPrompt: "", freshSessionCommand: "",
    locate: [{ kind: "where", repository: "acme-labs/inventory", label: "inventory", searchedFrom: "~/code/acme", checkouts: [], found: 0, phaseFile: "phase-3-returns-dashboard.md" }],
  } as NonNullable<Snapshot["needsYou"]>;
  const limited = { ...needsYouUsageLimitSnapshot().needsYou!, phaseId: "4" };
  const card = (stop: NonNullable<Snapshot["needsYou"]>) => ({ phaseId: stop.phaseId, key: stop.phaseId, state: "needs_you", headerState: "needs_you", needsYou: stop, workspace: { folder: `~/devel/acme-shop-kiln/customer-returns-phase-${stop.phaseId}`, branch: `wt/customer-returns-phase-${stop.phaseId}` }, controlToken: `token-${stop.phaseId}` });
  const snapshot = { ...base, agents: needsYouUsageLimitSnapshot().agents, phases: base.phases.map(row => ["3", "4"].includes(row.id) ? { ...row, state: "needs_you" } : row), inProgress: [card(located), card(limited)], parallelHeader: { state: { kind: "needs_you", phases: ["3", "4"], inProgress: 2 }, maximum: 2 } } as unknown as Snapshot;
  const server = await serveViewFixture({ port: 0, folder: "customer-returns", snapshot, respond: async () => ({ status: 200, body: { ok: true } }) });
  const page = await chrome.open(server.address, { width: 1200, height: 1600, clock: USAGE_LIMIT_NOW + 60_000, timeZone: TIME_ZONE });
  try {
    await page.waitFor(`document.querySelectorAll('[data-phase-card]').length===2`);
    // The repository question, with its folder field and Use this folder, as one stop's card asks it.
    const locateCard = await page.evaluate<string>(cardText("3"));
    expect(locateCard).toContain("Kiln couldn’t find a checkout of acme-labs/inventory. It searched outward from ~/code/acme/, never above your home folder.");
    expect(locateCard).toMatch(/Where is it on this computer\?[\s\S]*Use this folder/);
    expect(await page.evaluate<boolean>(`!!document.querySelector('[data-phase-card="3"] [id="where-acme-labs/inventory"]')`)).toBe(true);
    // The usage-limit stop: the limit and its reset above what the phase lacks, the 100% line beside Resume, and the command that signs in to another account (Kiln Follow Your Run UI AC-STOP-04).
    const limitCard = await page.evaluate<string>(cardText("4"));
    expect(limitCard).toMatch(/Claude Code reported that this account’s 5-hour usage limit is used up\. Resets at 3:40 PM, in 1h 11m\.[\s\S]*Phase document closed\s+Not yet/);
    expect(limitCard).toMatch(/Resume\s+This account’s 5-hour usage limit is at 100% until 3:40 PM\./);
    expect(limitCard).toMatch(/claude --resume[\s\S]*Or use another Claude Code account: sign in to it in a terminal, then press Resume[\s\S]*claude auth login/);
    expect(await page.evaluate<boolean>(`!!${cardButton("4", "Resume")}`)).toBe(true);
  } finally { await page.close(); await server.close(); }
});

it("leaves nothing but copying and reading usable on the phases' cards while an instruction is held, and its card beside the failed check once the run couldn't be read (Kiln Run It Again AC-HOLD-03)", async () => {
  const run = sideBySide();
  const heldInstruction: NonNullable<Snapshot["heldInstruction"]> = { receiptId: "receipt-1", command: "model", label: "Change the Audits model", whether: "the Audits model changed", origin: "browser", at: "2026-10-17T16:04:00.000Z", stopWaiting: { available: true } };
  const server = await serveViewFixture({ port: 0, folder: "customer-returns", snapshot: { ...run, heldInstruction, feature: { ...run.feature, state: "needs_you", underlyingState: "implementing" } } });
  const page = await chrome.open(server.address, { width: 1200, height: 1100 });
  const usable = () => page.evaluate<string[]>("Array.from(document.querySelectorAll('.cards button, .cards input, .cards textarea')).filter(e=>!e.disabled&&e.offsetParent!==null).map(e=>e.getAttribute('aria-label')||e.textContent.trim()||e.name||e.type)");
  try {
    await page.waitFor("document.querySelector('[data-held-instruction]') && document.querySelectorAll('[data-phase-card]').length===2");
    expect((await usable()).filter(label => !/^(Your reply to Claude|One phase at a time|Summary of phase \S+)$|Copy /.test(label))).toEqual([]);
    // The whole run's stops went with the read that found them; only the phase that works on keeps its place.
    const { runStops: _stops, ...unread } = run; void _stops;
    server.send("snapshot", { ...unread, inProgress: [run.inProgress![0]!], restartReviewCheckFailed: { error: "The plan could not be listed.", releasedReceiptId: "receipt-1" } });
    await page.waitFor("document.body.innerText.includes('The plan could not be listed.')");
    expect(await page.evaluate<number>("document.querySelectorAll('[data-phase-card]').length")).toBe(1);
    expect(await page.evaluate("[...document.querySelectorAll('[data-check-failed] button')].map(e=>[e.textContent.trim(),e.disabled])")).toEqual([["Check again", false]]);
  } finally { await page.close(); await server.close(); }
});
