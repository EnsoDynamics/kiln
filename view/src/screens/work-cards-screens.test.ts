// The cards of the work in progress rendered to HTML (Kiln Follow Your Run UI AC-NOW-01, AC-NOW-02,
// AC-MESSAGE-01, AC-PAUSE-01, AC-PAUSE-02), in the states a run passes through as phases end beside
// each other. Pressing them is in work-in-progress-cards-browser.integration.test.ts.
process.env.TZ = "America/New_York";

import { expect, it } from "vitest";
import type { Snapshot } from "../../../src/engine/snapshot.js";
import { withRunView, type RunFacts } from "../../../src/engine/run-view.js";
import { requirements, stages } from "../../../src/test-support/run-states.js";
import { needsYouCrashedSnapshot, needsYouMessageSnapshot, runningSnapshot, RUNNING_NOW } from "../../../src/test-support/sample-snapshots.js";
import { atWork, SAID, targetOf } from "../../../src/test-support/work-in-progress.js";
import { button, cardsOf, text, workCard } from "../test-support/page-parts.js";
import { renderPage, renderSession } from "../test-support/render-page.js";

const page = (snapshot: Snapshot, facts?: RunFacts) => renderPage({ snapshot, ...(facts ? { facts } : {}), now: RUNNING_NOW }).body;
const pauses = (body: string) => [...cardsOf(body).matchAll(/<button[^>]*data-pause[ =>][\s\S]*?<\/button>/g)].map(match => text(match[0]));
/** One phase left of a run that builds two at once: the run's Pause now is still what a press sends. */
function lastOfTwo() {
  const work = atWork(["3"]);
  work.snapshot.pause = { pending: false, active: false, runOffer: { available: true, targets: [targetOf("3")] } };
  return work;
}

it("offers Pause once: over the cards while phases run side by side, and on the card of the last one left (AC-NOW-02)", () => {
  const two = atWork(["3", "4"]), one = lastOfTwo();
  const both = page(two.snapshot, two.facts), last = page(one.snapshot, one.facts);
  expect(pauses(both)).toEqual(["Pause the run"]);
  expect(cardsOf(both).indexOf("Pause the run")).toBeLessThan(cardsOf(both).indexOf('<section class="nowcard'));
  expect(pauses(last)).toEqual(["Pause"]);
  expect(workCard(last)).toMatch(/<button[^>]*data-pause[ =>]/);
});

it("draws a finished run that works again as a run in progress, on the page and its settings (AC-NOW-02)", () => {
  const { snapshot, facts } = atWork(["3"]);
  const again: Snapshot = { ...snapshot, feature: { ...snapshot.feature, completedAt: "2026-10-17T15:00:00Z", workingAgain: true } };
  expect(text(page(again, facts))).toBe(text(page(snapshot, facts)));
});

it("shows what the agent said and when, and its last three actions on the large card only", () => {
  const one = atWork(["3"]), two = atWork(["3", "4"]);
  const large = cardsOf(page(one.snapshot, one.facts)), compact = cardsOf(page(two.snapshot, two.facts));
  const actions = (body: string) => [...body.matchAll(/<div class="act[^"]*" data-last-action[\s\S]*?<\/div>/g)].map(match => text(match[0]));
  expect(actions(large)).toEqual(["Edit src/returns/refund.ts 34s ago", "Read src/returns/refund.ts 1 min ago", expect.stringMatching(/^Agent reviewer re-reads the phase .* 2 min ago$/)]);
  expect(actions(compact)).toEqual([]);
  for (const body of [large, compact]) expect(text(body)).toContain(`Claude said · 1 min ago ${SAID["3"]}`);
  one.facts.work!["3"]!.activity!.lastMessage!.at = new Date(RUNNING_NOW - 20_000).toISOString();
  expect(text(cardsOf(page(one.snapshot, one.facts)))).toContain("Claude said · 20s ago");
});

it("leads each card with its message, then its own command and for how long, under a strip of its own (AC-NOW-01, AC-NOW-02)", () => {
  const command: Record<string, string> = { "3": "Now Run npm test -- returns/refund 12s", "4": "Now Run npm test -- returns/labels 12s" };
  const runsOn: Record<string, string> = { "3": "Agent Claude Code Model Fable 5.2 Effort High Running 1h 2m", "4": "Agent Claude Code Model Opus 5.5 Effort Medium Running 1h 2m" };
  for (const ids of [["3"], ["3", "4"]]) {
    const { snapshot, facts } = atWork(ids), body = page(snapshot, facts);
    ids.forEach((id, at) => {
      const card = text(workCard(body, at));
      expect(card).toContain(runsOn[id]);
      expect(card.split(/Now Run/)).toHaveLength(2);
      const order = [runsOn[id]!, `Claude said · 1 min ago ${SAID[id]}`, command[id]!].map(words => card.indexOf(words));
      expect([order.includes(-1), order]).toEqual([false, [...order].sort((one, other) => one - other)]);
    });
  }
});

it("shows no output on a card that runs, or that stopped with a question and no message (AC-NOW-01)", () => {
  const running = runningSnapshot(), line = "canary: 3 tests passed";
  running.current!.latestLine = { ...running.current!.latestLine!, text: line };
  const runningCard = cardsOf(page(running));
  expect(runningCard).toContain('data-work-card="running"');
  expect(runningCard).not.toMatch(new RegExp(`${line}|data-last-output`));
  const asked = needsYouCrashedSnapshot(), question = "Which port should the dev server use?";
  asked.needsYou!.question = question;
  const card = cardsOf(page(asked));
  expect(text(card)).toContain(`The session ended with a question ${question}`);
  expect(card).not.toMatch(/The last lines of the session|data-last-output|EADDRINUSE/);
  // Nor beside what a session said before it ended without a final message.
  const spoke = { work: { "3": { agentId: "claude_code", stage: "checking", activity: { lastMessage: { text: "The labels print. Next, the dev server.", at: new Date(RUNNING_NOW - 60_000).toISOString(), line: 40 }, lastActions: [] } } } } as RunFacts;
  const said = cardsOf(page(needsYouCrashedSnapshot(), spoke));
  expect(text(said)).toContain("The labels print. Next, the dev server.");
  expect(said).not.toMatch(/The last lines of the session|data-last-output|EADDRINUSE/);
});

it("keeps a phase's own pause, and Cancel, once the phase beside it has ended", () => {
  const { snapshot, facts } = lastOfTwo();
  const target = targetOf("3"), requestedAt = new Date(RUNNING_NOW - 4000).toISOString();
  Object.assign(snapshot.liveControl!, { available: false, reason: "Pausing.",
    takeover: { target, instructionId: "own-3", operationId: "o", requestedAt, state: "pending", observedAt: requestedAt, reason: "Pausing." },
    pauseNow: { phase: "pausing", activityKey: "3", label: "phase 3", requestedAt, stopped: false, running: [], cancel: { available: true } } });
  const cards = cardsOf(page(snapshot, facts));
  expect(cards).toContain('data-pause-band="stopping"');
  expect(cards).toMatch(/<button[^>]*>Cancel<\/button>/);
});

it("names the agent the work runs on in its message field, also for a stage's feedback", () => {
  const snapshot = requirements(stages(1, "running"), "implementing");
  const agent = (id: "codex" | "claude_code", name: string) => {
    const row = snapshot.requirements!.rows.find(one => one.state === "running")!;
    row.model = { ...row.model, choice: { agentId: id, agent: name, modelId: "m", modelName: "M" } } as never;
    return /placeholder="(Tell [^"]*)"/.exec(cardsOf(page(snapshot, { work: {} })))?.[1];
  };
  expect([agent("codex", "Codex"), agent("claude_code", "Claude Code")]).toEqual(["Tell Codex something", "Tell Claude something"]);
});

it("says what Ctrl+C in the terminal interrupts while phases run side by side", () => {
  const { snapshot, facts } = atWork(["3", "4"]);
  expect(text(page(snapshot, facts))).toContain("Ctrl+C there interrupts phases 3 and 4, and kiln run picks up where it left off.");
});

/** The section of a session's page with this mark, as a person reads it, or nothing. */
const sectionOf = (body: string, mark: string) => text(new RegExp(`<(section|div)[^>]*${mark}[\\s\\S]*?</\\1>`).exec(body)?.[0] ?? "");

it("takes a stop's reply, with Resume, under its session's output when its card isn't on the page (AC-MESSAGE-01, AC-STOP-01)", () => {
  const snapshot = needsYouMessageSnapshot();
  const session = (one: Snapshot, more: Partial<Parameters<typeof renderSession>[0]> = {}) => renderSession({ snapshot: one, phaseId: "2b", now: RUNNING_NOW, ...more }).body;
  const body = session(snapshot);
  expect(body).toMatch(/<textarea[^>]*aria-label="Your reply to Claude"/);
  expect(text(button(body, "Resume"))).toBe("Resume");
  expect(text(body)).not.toContain("It has stopped, so it can’t be messaged.");
  // What was typed on the card is sent from here too.
  expect(button(session(snapshot, { page: { key: "k", draft: "Renumber ours", choice: false, unsent: false } }), "Send and resume")).toContain("data-resume");
  // A Resume that found the work complete is settled on the card, which then stands here.
  expect(session(snapshot, { page: { key: "k", draft: "", choice: true, unsent: false } })).toContain('data-work-card="needs_you"');
  // A stop nothing can resume takes no reply, and says so.
  const noResume = structuredClone(snapshot);
  noResume.needsYou!.resumeOffered = false;
  expect(text(session(noResume))).toContain("It has stopped, so it can’t be messaged. The ways to go on are on its card on the run page");
  expect(session(noResume)).not.toContain("data-stop-reply");
});

it("says Kiln goes on with interrupted work by itself once Resume Kiln is pressed and its preflight comes first (AC-STOP-03)", () => {
  const { snapshot, facts } = atWork(["3", "4"], entry => { entry.headerState = "interrupted"; delete entry.current; delete entry.liveControl; });
  snapshot.preflightBeside = { ...snapshot.inProgress![0]!, phaseId: "preflight-1", key: "preflight-1", headerState: "running" };
  const cards = text(cardsOf(renderPage({ snapshot, facts, now: RUNNING_NOW }).body));
  expect(cards).toContain("Interrupted when Kiln stopped. Kiln goes on with it once the preflight is done.");
  expect(cards).not.toContain("Resume Kiln");
});

it("says what interrupted work waits for when Resume Kiln alone doesn’t carry it on (AC-STOP-03)", () => {
  const lines = { pause: "Resuming the run carries its conversation on.", billing: "Kiln goes on with it once you have decided about billing.", account: "Kiln goes on with it once it can check your Claude Code account.", preflight: "Kiln goes on with it once the preflight is done.", exit: "Kiln exits after the current step, so it goes on once you keep Kiln open or open it again." } as const;
  for (const [heldBy, line] of Object.entries(lines) as [keyof typeof lines, string][]) {
    const { snapshot, facts } = atWork(["3", "4"], entry => { entry.headerState = "interrupted"; delete entry.current; delete entry.liveControl; });
    const held: RunFacts = { ...facts, work: { ...facts.work, "3": { ...facts.work!["3"]!, heldBy } } };
    const cards = text(cardsOf(page(snapshot, held)));
    expect(cards).toContain(`Interrupted when Kiln stopped. ${line}`);
    expect(cards).toContain("It can be messaged once Kiln has resumed it.");
  }
});

it("says why there is no command on the page of an earlier run's work, and of a phase a billing decision holds (AC-SESSION-03)", () => {
  const rows = stages(9).map((row, i) => i === 0 ? { ...row, execution: "exec-1", details: { sessionId: "earlier-1", agentId: "claude_code" as const, agent: "Claude Code", from: "2026-10-16T09:00:00Z", to: "2026-10-16T10:00:00Z", worktree: "~/w", branch: "feature/x" } } : row);
  const { snapshot, facts } = atWork(["3", "4"], entry => { if (entry.phaseId === "3") { entry.launchHeldByBilling = true; delete entry.current; delete entry.liveControl; } });
  const earlier = renderSession({ snapshot, facts: { ...facts, requirementRows: rows as never }, phaseId: "req-a1", execution: "exec-1", now: RUNNING_NOW }).body;
  expect(sectionOf(earlier, "data-take-over")).toBe("Take it over in a terminal An earlier run of this PRD did this work. Kiln gives a terminal command only for work of the run it is on now.");
  // It says how long it ran, as does a stage this run finished before the build (AC-SESSION-01).
  const timing = (minutes: number) => ({ runningMs: minutes * 60_000, waitingMs: 0, asOf: "2026-10-16T10:00:00Z" });
  const timed = rows.map((row, i) => i < 2 ? { ...row, timing: timing(i ? 25 : 48) } : row);
  const ranFor = (phaseId: string, execution?: string) => renderSession({ snapshot, facts: { ...facts, requirementRows: timed as never }, phaseId, ...(execution ? { execution } : {}), now: RUNNING_NOW }).body.replace(/<!--.*?-->|<[^>]+>/g, " ").replace(/\s+/g, " ");
  expect(ranFor("req-a1", "exec-1")).toContain("Ran for 48m");
  expect(ranFor("req-a2")).toContain("Ran for 25m");
  const waits: RunFacts = { ...facts, work: { ...facts.work, "3": { ...facts.work!["3"]!, terminal: { kind: "later", line: "This waits for your billing decision." } } } };
  const held = renderSession({ snapshot, facts: waits, phaseId: "3", progress: snapshot.inProgress![0], now: RUNNING_NOW }).body;
  expect(held).toContain("data-launch-held");
  expect(sectionOf(held, "data-take-over")).toBe("Take it over in a terminal This waits for your billing decision.");
  expect(text(cardsOf(page(snapshot, facts)))).toContain("This phase’s launch waits for the run’s billing approval.");
  for (const one of snapshot.inProgress!) one.workspace = { branch: `kiln/${one.phaseId}` } as never;
  snapshot.runStops = [{ accountCheckFailed: true, kind: "billing", title: "", checks: [], found: {} }] as never;
  expect(text(cardsOf(page(snapshot, facts)))).toContain("This phase’s launch waits until Kiln can check your Claude Code account.");
});

it("gives the page of the session that wrote a waiting review the review's own command (AC-SESSION-03)", () => {
  const review = requirements(stages(2).map((row, i) => i === 2 ? { ...row, title: "Early stakeholder review", state: "current" as const, sessionStartedAt: "2026-12-05T21:00:00Z" } : row) as never, "early_review");
  const snapshot = { ...review, requirements: { ...review.requirements!, atReview: "early" as const } };
  const key = withRunView(structuredClone(snapshot), {}).work![0]!.key;
  const terminal = { kind: "reopens" as const, lead: "Or talk it through in a terminal", command: "cd ~/w && claude --resume 7f3a" };
  const body = renderSession({ snapshot, facts: { sessionTerminals: { [key]: terminal } }, phaseId: key, now: RUNNING_NOW }).body;
  const taken = sectionOf(body, "data-take-over");
  expect(taken).toContain("Take it over in a terminal Talk it through in a terminal");
  expect(taken).toContain("claude --resume 7f3a");
  expect(taken).not.toContain("Check again");
});

it("draws the cards of phases side by side in plan order, whichever started first (Kiln Parallel Phases AC-PAGE-01)", () => {
  const { snapshot, facts } = atWork(["3", "4"]);
  const row = (id: string) => snapshot.phases.find(one => one.id === id)!;
  snapshot.activities = [...snapshot.phases.filter(one => one.id !== "3" && one.id !== "4"), row("4"), row("3")];
  expect([...page(snapshot, facts).matchAll(/data-phase-card="(\d)"/g)].map(match => match[1])).toEqual(["3", "4"]);
});

it("draws a card for each piece of work behind Resume Kiln, the phase an interrupted preflight comes before too (AC-STOP-03)", () => {
  const { snapshot, facts } = atWork(["3"], entry => { entry.headerState = "interrupted"; delete entry.current; delete entry.liveControl; });
  delete snapshot.inProgress;
  snapshot.restartReview = { activityKey: "preflight-1", action: "resume", phases: [{ activityKey: "preflight-1", action: "resume" }, { activityKey: "3", action: "resume" }] } as never;
  const cards = page(snapshot, facts);
  for (const key of ["preflight-1", "3"]) expect(cards).toContain(`id="work-${key}"`);
});

it("says in the list and on the card what Resume Kiln alone doesn’t get past (AC-STOP-03)", () => {
  const said = {
    gone: ["Is checked, and stops for you if it isn’t done, because its saved conversation can’t be reopened", "Its saved conversation can’t be reopened, so Resume Kiln checks the work and stops for you if it isn’t done."],
    ended: ["Goes by what it has reported, because its saved conversation can’t be reopened", "Its saved conversation can’t be reopened, so Resume Kiln goes by what it has reported."],
    preflight: ["Goes on once the preflight is done", "Kiln goes on with it once the preflight is done."],
    billing: ["Waits until you have decided about billing", "Kiln goes on with it once you have decided about billing."],
    account: ["Waits until Kiln can check your Claude Code account", "Kiln goes on with it once it can check your Claude Code account."],
  } as const;
  for (const [afterResume, [row, line]] of Object.entries(said) as [keyof typeof said, readonly [string, string]][]) {
    const { snapshot, facts } = atWork(["3", "4"], entry => { entry.headerState = "interrupted"; delete entry.current; delete entry.liveControl; });
    snapshot.restartReview = { activityKey: "3", action: "resume", phases: [{ activityKey: "3", action: "resume" }, { activityKey: "4", action: "resume" }] } as never;
    const cards = page(snapshot, { ...facts, work: { ...facts.work, "3": { ...facts.work!["3"]!, afterResume } } });
    // Phase 4 has nothing in its way.
    expect(sectionOf(cards, "data-restart-review")).toContain(`3 ${row} 4 Carries its conversation on`);
    expect(text(cardsOf(cards))).toContain(`Interrupted when Kiln stopped. ${line}`);
    expect(text(cardsOf(cards))).toContain("Interrupted when Kiln stopped. Resume Kiln carries its conversation on.");
  }
});

it("says why Resume Kiln waits while billing holds what it would go on with (AC-STOP-03)", () => {
  const { snapshot, facts } = atWork(["3"], entry => { entry.headerState = "interrupted"; delete entry.current; delete entry.liveControl; });
  snapshot.restartReview = { activityKey: "3", action: "resume" };
  snapshot.resumes = [{ activityKey: "3", billingPermits: false }] as never;
  const cards = page(snapshot, facts);
  expect(button(cards, "Resume Kiln")).toContain("disabled");
  expect(sectionOf(cards, "data-restart-review")).toContain("Settle billing on the Accounts card first.");
  // An account Kiln couldn't read leaves the person nothing to settle, and a pause outlasts the press.
  snapshot.runStops = [{ accountCheckFailed: true, kind: "billing", title: "", checks: [], found: {} }] as never;
  const review = sectionOf(page(snapshot, { ...facts, work: { ...facts.work, "3": { ...facts.work!["3"]!, heldBy: "pause" } } }), "data-restart-review");
  expect(review).toContain("Kiln has to check your Claude Code account first, and keeps trying.");
  expect(review).toContain("Stays paused until you resume the run");
});

it("opens a cut last line of output in place, and links to all of the output (Kiln Follow Your Run UI AC-SAME-03)", () => {
  const whole = `npm run dev ${"--flag ".repeat(60)}| tee dev.log`;
  const crashed = (more: number) => {
    const snapshot = needsYouCrashedSnapshot(), lines = snapshot.needsYou!.lastLines!;
    snapshot.needsYou!.lastLines = [...Array.from({ length: more }, (_, at) => ({ ...lines[0]!, line: 2000 + at, text: `Line ${at}` })), { ...lines[1]!, text: whole }, ...lines.slice(2)];
    return cardsOf(page(snapshot));
  };
  expect(crashed(0).match(/class="cut[^"]*"/g)).toHaveLength(1);
  // Nothing cut, nothing to open.
  expect(cardsOf(page(needsYouCrashedSnapshot()))).not.toMatch(/class="cut|data-all-output/);
  const long = crashed(20);
  expect(/<a [^>]*href="([^"]*)"[^>]*data-all-output[^>]*>([^<]*)/.exec(long)?.slice(1)).toEqual([expect.stringMatching(/\/phase\/3\?line=20\d\d$/), "Read all of its output"]);
});

it("opens the earlier session a message was said in, not the latest, which never began (Kiln Follow Your Run UI AC-SAME-03)", () => {
  const snapshot = needsYouMessageSnapshot(), { sessionId, sessionStartedAt } = snapshot.needsYou!;
  snapshot.sessions = { "2b": [{ id: "earlier-session", startedAt: "2026-10-17T14:01:00Z" }, { id: sessionId!, startedAt: sessionStartedAt! }] };
  const pressed = (session?: string) => [...renderSession({ snapshot, phaseId: "2b", now: RUNNING_NOW, ...(session ? { session } : {}) }).body.matchAll(/<li class="other[^>]*><button[^>]*aria-pressed="(true|false)"/g)].map(match => match[1]);
  expect(pressed()).toEqual(["false", "true"]);
  expect(pressed("earlier-session")).toEqual(["true", "false"]);
  // The card's own link names it.
  const crashed = needsYouCrashedSnapshot(), { lastLines, ...stop } = crashed.needsYou!;
  crashed.needsYou = { ...stop, conversationMessage: { lastLines: Array.from({ length: 20 }, (_, at) => ({ ...lastLines![0]!, line: at + 1, text: `Line ${at}` })), endedAt: stop.stoppedAt, sessionId: "earlier-session", line: 20 } } as never;
  expect(cardsOf(page(crashed))).toMatch(/href="[^"]*\/phase\/3\?line=\d+&(amp;)?session=earlier-session"/);
});
