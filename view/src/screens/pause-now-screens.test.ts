// Pause now's screens rendered to HTML (Kiln Pause Now AC-PAUSE-01 to 06; mockup
// docs/changes/kiln-pause-now/mockups/kiln-pause-now.html, frames 1, 2, 2b and 3): the pause
// panel's two choices and its pausing rows, Cancel, the Pausing and Paused headers, the phase
// plan row, the session page, and the paused page's card, columns and precedence.
process.env.TZ = "America/New_York";

import { describe, expect, it } from "vitest";
import type { PhaseView, Snapshot } from "../../../src/engine/snapshot.js";
import { ALREADY_PAUSED, BACKGROUND_NOTE, LID_SENTENCE } from "../../../src/live/pause-now.js";
import { pausedHoldSnapshot, pausingSnapshot, RUNNING_NOW } from "../../../src/test-support/sample-snapshots.js";
import type { PhaseRecoveryPage } from "../lib/phase-recovery-page.js";
import { cardsOf, headerOf } from "../test-support/page-parts.js";
import { renderPage, renderSession } from "../test-support/render-page.js";

const strip = (markup: string) => markup.replace(/<!--[\s\S]*?-->/g, "");
const text = (markup: string) => markup.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
const page = (extra: Partial<PhaseRecoveryPage> = {}): PhaseRecoveryPage => ({ key: "2b", draft: "", choice: false, unsent: false, ...extra });
const running = (snapshot: Snapshot, connected = true) => strip(renderPage({ snapshot, connected, now: RUNNING_NOW, lastSeenAt: RUNNING_NOW }).body);
const detail = (snapshot: Snapshot, connected = true) => strip(renderSession({ snapshot, phaseId: "2b", connected, now: RUNNING_NOW, lastSeenAt: RUNNING_NOW }).body);
const held = (snapshot: Snapshot, recovery = page()) => strip(renderPage({ snapshot, now: RUNNING_NOW, page: recovery }).body);
/** The button whose words are exactly `label`, with its attributes. */
const button = (html: string, label: string) => html.match(new RegExp(`<button[^>]*>(?:(?!</button>)[\\s\\S])*?${label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*</button>`))?.[0];
const order = (words: string, ...parts: string[]) => {
  const at = parts.map(part => words.indexOf(part));
  expect(at.every(index => index >= 0), `${parts.join(" < ")} in ${words}`).toBe(true);
  expect([...at].sort((a, b) => a - b)).toEqual(at);
};
const UNMESSAGED = "It can’t be messaged while it is paused.";
const NO_CHECKS = ["Check phase 2b again", "Check Phase 2b again", "Mark Phase 2b complete", "Why Kiln stopped", "Completion checks", "Is Phase 2b already done?"];

/** Running with the live control idle: Pause now offered. */
function idle(change: (snapshot: Snapshot) => void = () => {}): Snapshot {
  const snapshot = pausingSnapshot();
  delete snapshot.liveControl!.pauseNow;
  delete snapshot.liveControl!.takeover;
  Object.assign(snapshot.liveControl!, { available: true, reason: "" });
  change(snapshot);
  return snapshot;
}

// Both choices stand open on the session page; the menu that holds them on the run page is pressed in
// work-in-progress-cards-browser.integration.test.ts, and what each state's words are is in work-cards.test.ts.
describe("the two choices of a pause (Kiln Follow Your Run UI AC-PAUSE-01)", () => {
  it("say what each does, Now first", () => {
    const words = text(detail(idle()));
    order(words, "Pause now Stops after the command it is running, usually within seconds. The phase stays open.",
      "Pause after this phase Lets the phase finish. Kiln commits, pushes and checks it, then waits.");
    for (const gone of ["When should Kiln pause?", "Take over this session", "Pause & take over", "Wait before opening Claude"]) expect(words).not.toContain(gone);
  });

  it("speak of the audit while an audit runs", () => {
    const snapshot = idle(one => {
      const audit: PhaseView = { id: "audit-da2", activityId: "da2", kind: "delivery_audit", title: "Delivery audit", file: "Loop 2 · max 4", round: 2, continuationIndex: 1, loops: [{ kind: "delivery", number: 2, limit: 4 }], state: "implementing", finishedByPerson: false };
      one.activities = [...one.phases.map(row => row.id === "2b" ? { ...row, state: "done" as const } : row), audit];
      one.current = { ...one.current!, phaseId: "audit-da2" };
      one.feature.currentPhaseId = "audit-da2";
      one.liveControl!.target = { ...one.liveControl!.target, activityKey: "audit-da2" };
      one.liveControl!.label = "Delivery audit loop 2";
    });
    const words = text(strip(renderSession({ snapshot, phaseId: "audit-da2", now: RUNNING_NOW }).body));
    order(words, "delivery audit loop 2", "The audit stays open.", "Pause after this audit Lets the audit finish.");
  });

  it("name the leaf a split phase is working on, not the launched phase, once a later pause is set", () => {
    const pending = text(running(idle(snapshot => { snapshot.liveControl!.target = { ...snapshot.liveControl!.target, activityKey: "2" }; snapshot.liveControl!.label = "Phase 2"; snapshot.pause = { pending: true, active: false }; })));
    expect(pending).toContain("Kiln pauses when phase 2b is done. Pause now Keep going instead");
  });

  it("keep today's unavailable reason and the message-submission guard", () => {
    const html = detail(idle(snapshot => Object.assign(snapshot.liveControl!, { available: false, reason: "Pause now is unavailable for Codex sessions." })));
    expect(button(html, "Pause now")).toMatch(/disabled/);
    expect(text(html)).toContain("Pause now is unavailable for Codex sessions.");
    const submitting = detail(idle(snapshot => { snapshot.liveControl!.messages = [{ delivery: "submitting" } as NonNullable<NonNullable<Snapshot["liveControl"]>["messages"]>[number]]; }));
    expect(button(submitting, "Pause now")).toMatch(/disabled/);
    expect(text(submitting)).toContain("Wait for this message submission’s outcome before pausing.");
    // A message waiting in Kiln behind an earlier one isn't being written: Pause now stays open (Kiln Antigravity CLI AC-CTRL-02).
    const waiting = detail(idle(snapshot => { snapshot.liveControl!.messages = [{ delivery: "submitting", waiting: true } as NonNullable<NonNullable<Snapshot["liveControl"]>["messages"]>[number]]; }));
    expect(button(waiting, "Pause now")).not.toMatch(/disabled/);
    expect(text(waiting)).not.toContain("Wait for this message submission’s outcome before pausing.");
  });
});

describe("the pausing state says what it is waiting for (AC-PAUSE-03)", () => {
  it("shows the running command, the lid sentence, the waiting line and Cancel, with no Pause after (frame 2)", () => {
    const html = running(pausingSnapshot({ waitingSeconds: 40 }));
    const words = text(html);
    expect(words).toContain(`Pausing — finishing the command it is running. Bash(npm test -- src/refunds) Kiln starts no more work after it. ${LID_SENTENCE} Waiting 40 seconds since the last observed activity. Cancel`);
    expect(button(html, "Cancel")).not.toMatch(/disabled/);
    for (const gone of ["Pause after this phase", "Stops after the command", "There is no automatic cancellation deadline", "Wait before opening Claude", "claude --resume"]) expect(words).not.toContain(gone);
  });

  it("shows no waiting line before 30 seconds", () => {
    expect(text(running(pausingSnapshot({ waitingSeconds: 20 })))).not.toContain("Waiting 20 seconds");
  });

  it("says Kiln stops Claude before its next command when nothing runs and the stop hasn't happened", () => {
    expect(text(running(pausingSnapshot({ running: [] })))).toContain(`Pausing — Claude isn't running a command; Kiln stops it before its next one. ${LID_SENTENCE}`);
  });

  it("says Claude has stopped, with no Cancel, after the stop (frame 2b, left)", () => {
    const words = text(running(pausingSnapshot({ running: [], stopped: true, cancel: { available: false, reason: ALREADY_PAUSED } })));
    expect(words).toContain(`Pausing — Claude has stopped; Kiln is checking nothing is still running. ${LID_SENTENCE}`);
    expect(words).not.toContain("Cancel");
  });

  it("lists each background process on its own line with no lid sentence (frame 2b, right)", () => {
    const words = text(running(pausingSnapshot({ running: [], stopped: true, background: [{ command: "npm run dev", pid: 48213 }, { pid: 51002 }], cancel: { available: false } })));
    expect(words).toContain(`Pausing — waiting for a process Claude started to end: npm run dev (process 48213) process 51002 ${BACKGROUND_NOTE}`);
    expect(words).not.toContain(LID_SENTENCE);
  });

  it("shows an obstacle's reason in place of the row, with no lid sentence", () => {
    const html = running(pausingSnapshot({ obstacle: { code: "control_unavailable", reason: "Kiln can't confirm the safe stop for this Claude Code version." }, waitingSeconds: 45 }));
    expect(text(html)).toContain("Pausing Kiln can't confirm the safe stop for this Claude Code version. Waiting 45 seconds since the last observed activity.");
    expect(text(html)).not.toContain(LID_SENTENCE);
  });

  it("keeps a pending end-of-phase pause visible below, with its own cancel", () => {
    const snapshot = pausingSnapshot();
    snapshot.pause = { pending: true, active: false };
    const words = text(running(snapshot));
    order(words, "nothing new starts. Cancel", "Kiln pauses when phase 2b is done. Keep going instead");
    expect(words).not.toContain("Pause now");
  });

  it("keeps a pending end-of-audit pause visible below, with its audit cancel (AC-PAUSE-03)", () => {
    const snapshot = pausingSnapshot({ activityKey: "audit-da2", label: "delivery audit loop 2" });
    const audit: PhaseView = { id: "audit-da2", activityId: "da2", kind: "delivery_audit", title: "Delivery audit", file: "Loop 2 · max 4", round: 2, continuationIndex: 1, loops: [{ kind: "delivery", number: 2, limit: 4 }], state: "implementing", finishedByPerson: false };
    snapshot.activities = [...snapshot.phases.map(row => row.id === "2b" ? { ...row, state: "done" as const } : row), audit];
    snapshot.current = { ...snapshot.current!, phaseId: "audit-da2" };
    snapshot.feature.currentPhaseId = "audit-da2";
    snapshot.liveControl!.target = { ...snapshot.liveControl!.target, activityKey: "audit-da2" };
    snapshot.liveControl!.label = "Delivery audit · Round 2";
    snapshot.pause = { pending: true, active: false };
    const words = text(running(snapshot));
    order(words, "nothing new starts. Cancel", "Kiln pauses when this audit is done. Keep going instead");
  });
});

describe("Cancel until the stop (AC-PAUSE-04)", () => {
  it("is disabled with its reason when the engine withholds it before the stop", () => {
    const html = running(pausingSnapshot({ cancel: { available: false, reason: "Wait for the pending live instruction to settle." } }));
    expect(button(html, "Cancel")).toMatch(/disabled/);
    expect(text(html)).toContain("Wait for the pending live instruction to settle. Cancel");
  });

  it("is disabled while disconnected", () => {
    const html = detail(pausingSnapshot(), false);
    expect(button(html, "Cancel")).toMatch(/disabled/);
    expect(text(html)).toContain("Last known: Pausing — finishing the command it is running.");
  });
});

describe("the header and phase plan row (AC-PAUSE-03, AC-PAUSE-05)", () => {
  it("reads Pausing {activity} with the arc only while its session runs, last known while disconnected, and Paused in {activity} once paused", () => {
    expect(headerOf(running(pausingSnapshot({}, { exited: true })))).toMatch(/^Pausing phase 2b /);
    expect(headerOf(held(pausedHoldSnapshot()))).toBe("Paused in phase 2b Waiting for you Resume the run");
    const pausing = running(pausingSnapshot());
    expect(pausing).toMatch(/<span class="pill amber-outline[^"]* large"><svg[^>]*class="[^"]*spin[^"]*"[\s\S]*?<\/svg>Pausing phase 2b<\/span>/);
    expect(headerOf(pausing)).toMatch(/^Pausing phase 2b /);
    // Only a check that nothing is left running is under way by then (Kiln Run It Again AC-LIVE-01).
    const ended = running(pausingSnapshot({}, { exited: true }));
    expect(ended).toMatch(/<span class="pill amber-outline[^"]* large">Pausing phase 2b<\/span>/);
    expect(ended).not.toMatch(/class="[^"]*\bspin\b/);
    expect(running(pausingSnapshot(), false)).toMatch(/<span class="pill amber-outline[^"]* large">Last known: Pausing phase 2b<\/span>/);
  });

  it("names an audit as its running header does", () => {
    const snapshot = pausingSnapshot({ activityKey: "audit-da2" });
    snapshot.activities = [...snapshot.phases, { id: "audit-da2", activityId: "da2", kind: "delivery_audit", title: "Delivery audit", file: "Loop 2 · max 4", round: 2, loops: [{ kind: "delivery", number: 2, limit: 4 }], state: "implementing", finishedByPerson: false }];
    expect(headerOf(running(snapshot))).toMatch(/^Pausing delivery audit /);
  });

  it("reads Pausing while pausing, never Needs you, and marks the row Paused once paused (frame 3)", () => {
    const pausingRow = text(running(pausingSnapshot({}, { exited: true }), true));
    expect(pausingRow).toContain("2b Store credit phase-2b-store-credit.md 49m Pausing");
    expect(running(pausingSnapshot({}, { exited: true }), false)).toMatch(/<span class="pill amber-outline[^"]*">Last known: Pausing<\/span>/);
    expect(pausingRow).not.toContain("Needs you 2b");
    expect(running(pausingSnapshot({}, { exited: true }), true)).not.toMatch(/>Needs you</);
    // The paused page itself, which is what a connected browser shows once paused, carries the plan.
    const html = held(pausedHoldSnapshot());
    expect(html).toMatch(/<li[^>]* data-phase="2b"[^>]*>(?:(?!<\/li>)[\s\S])*?<span class="circle mono next[^"]*">2b<\/span>(?:(?!<\/li>)[\s\S])*?<span class="pill strong-outline[^"]*">(?:<svg[\s\S]*?<\/svg>)?Paused<\/span>/);
    expect(html).not.toMatch(/>Needs you</);
  });
});

describe("the session page while pausing and once paused", () => {
  it("shows Pausing with nothing spinning, the amber circle and the pausing panel after Claude has exited", () => {
    const html = detail(pausingSnapshot({ running: [], stopped: true, cancel: { available: false } }, { exited: true }));
    expect(text(html)).toContain("Pausing · phase 2b of 5 Store credit");
    expect(html).toMatch(/<span class="circle mono amber[^"]*">2b<\/span>/);
    expect(html).not.toMatch(/class="[^"]*\bspin\b/);
    // Said once, whichever pause it is.
    expect(text(html).split("Pausing — Claude has stopped; Kiln is checking nothing is still running.")).toHaveLength(2);
    expect(text(html)).toContain("The command shows here once the session has stopped, so two sessions never work on it at once.");
    expect(text(html)).not.toContain("claude --resume");
    expect(html).not.toMatch(/>Needs you</);
    expect(text(detail(pausingSnapshot(), false))).toContain("Last known: pausing · phase 2b of 5");
  });

  it("shows the Pausing {activity} header above the session, last known while disconnected", () => {
    const html = detail(pausingSnapshot());
    expect(html).toMatch(/<span class="pill amber-outline[^"]*"><svg[^>]*class="[^"]*spin[^"]*"[\s\S]*?<\/svg>Pausing phase 2b<\/span>/);
    order(text(html), "Customer returns Pausing phase 2b", "2b Pausing · phase 2b of 5 Store credit");
    const offline = detail(pausingSnapshot(), false);
    expect(offline).toMatch(/<span class="pill amber-outline[^"]*">Last known: Pausing phase 2b<\/span>/);
    expect(headerOf(offline)).toMatch(/^Last known: Pausing phase 2b /);
  });

  it("shows the non-spinning Pausing pill and panel on the leaf's page after a split once Claude has exited, with the leaf in the header", () => {
    const snapshot = pausingSnapshot({ running: [], stopped: true, cancel: { available: false } }, { exited: true });
    snapshot.liveControl!.target = { ...snapshot.liveControl!.target, activityKey: "2" };
    const html = detail(snapshot);
    expect(headerOf(html)).toMatch(/^Pausing phase 2b /);
    expect(text(html)).toContain("Pausing — Claude has stopped; Kiln is checking nothing is still running.");
  });

  it("shows it Paused with a neutral circle, Resume, and no pause to press once paused (AC-SESSION-02)", () => {
    const html = detail(pausedHoldSnapshot());
    expect(html).toMatch(/<span class="circle mono next[^"]*">2b<\/span>/);
    expect(text(html)).toMatch(/^Repository .*? Customer returns Paused in phase 2b .*? 2b Paused · phase 2b of 5 Store credit /);
    expect(text(html)).toContain("Phase 2b is paused. Nothing is running on it. Resume phase 2b");
    expect(text(html)).not.toMatch(/Cancel|Pause now/);
    expect(html).not.toMatch(/>Needs you</);
  });
});

describe("the paused page (AC-PAUSE-05, AC-PAUSE-06)", () => {
  it("shows the card, the quoted last words, then Resume and the terminal, with no checks (Kiln Follow Your Run UI AC-PAUSE-03)", () => {
    const html = held(pausedHoldSnapshot());
    const words = text(html);
    order(words,
      "Paused in phase 2b Waiting for you Resume the run",
      "Paused by you. Nothing is running, and the conversation is kept.",
      "2b Paused · phase 2b of 5 Store credit",
      "Kiln stopped after npm test -- src/refunds finished. Nothing is running. Last thing Claude said: “Running the refund tests, then I’ll wire store credit into the receipt email.”",
      "Resume phase 2b Read the session",
      "Or carry it on in a terminal, then resume",
      "claude --resume 7c1e9f2a-4b6d-4e1a-9c3f-2d8b5a6e1f04",
      "Exit Claude, then press Resume . If you finished phase 2b there, Kiln sees that and offers to move on instead.",
      "Changed the plan? Ask Claude to record those decisions in the requirements before you exit. No special handoff phrase is needed.");
    expect(html).toContain('aria-label="Note for Claude (optional)" placeholder="Add a note for when it resumes, if you want to"');
    expect(html).toMatch(/<span class="pill strong-outline[^"]* large"><svg[\s\S]*?<\/svg>Paused in phase 2b<\/span>/);
    for (const gone of [...NO_CHECKS, "Reply here and let Kiln finish", "Send reply & resume", "Have Kiln resume"]) expect(words).not.toContain(gone);
  });

  it("says Kiln stopped before Claude's next command with no last command, and the gateless sentence", () => {
    expect(text(held(pausedHoldSnapshot({ lastCommand: undefined, lastSaid: undefined })))).toContain("Kiln stopped before Claude's next command. Nothing is running. Resume phase 2b");
    expect(text(held(pausedHoldSnapshot({ gateless: true })))).toContain("The session ended on its own. Nothing is running.");
  });

  it("keeps the whole of a long last message on the page, to open (Kiln Follow Your Run UI AC-SAME-03)", () => {
    const long = `${"Wiring the store credit ledger into the receipt email and the refund summary page ".repeat(4)}now.`;
    const words = text(held(pausedHoldSnapshot({ lastSaid: long })));
    expect(words).toContain(`“${long}”`);
  });

  it("names the leaf a split phase is working on in the header, plan row, eyebrow, Resume and hint", () => {
    const snapshot = pausedHoldSnapshot();
    snapshot.liveControl!.target = { ...snapshot.liveControl!.target, activityKey: "2" };
    snapshot.liveControl!.takeover!.target = snapshot.liveControl!.target;
    const html = held(snapshot);
    const words = text(html);
    order(words, "Paused in phase 2b", "Paused · phase 2b of 5", "Resume phase 2b", "If you finished phase 2b there");
    expect(html).toMatch(/<li[^>]* data-phase="2b"[^>]*>(?:(?!<\/li>)[\s\S])*?<span class="pill strong-outline[^"]*">(?:<svg[\s\S]*?<\/svg>)?Paused<\/span>/);
    expect(words).not.toMatch(/phase 2 of|Resume phase 2 |finished phase 2 /);
  });

  it("names an audit's loop in the eyebrow, never its round", () => {
    const snapshot = pausedHoldSnapshot({ activityKey: "audit-da2" });
    snapshot.activities = [...snapshot.phases, { id: "audit-da2", activityId: "da2", kind: "delivery_audit", title: "Delivery audit", file: "Loop 2 · max 4", round: 2, loops: [{ kind: "delivery", number: 2, limit: 4 }], state: "needs_you", finishedByPerson: false }];
    snapshot.needsYou!.phaseId = "audit-da2";
    const words = text(held(snapshot));
    expect(words).toContain("DA Paused · delivery audit loop 2 Delivery audit");
    expect(words).toContain("Resume delivery audit");
  });

  it("shows terminal_in_use as a neutral line in the terminal column, and other obstacles as a warning, Resume still offered", () => {
    const inUse = held(pausedHoldSnapshot({ obstacle: { code: "terminal_in_use", reason: "Claude Code is open on this conversation." } }));
    order(text(inUse), "Or carry it on in a terminal, then resume", "claude --resume", "Claude is open on this conversation; exit it, then press Resume.");
    expect(inUse).not.toContain("Claude Code is open on this conversation.");
    expect(inUse).not.toMatch(/class="warning[^"]*"[^>]*>Claude is open/);
    const other = held(pausedHoldSnapshot({ obstacle: { code: "state_unavailable", reason: "Kiln couldn't read the session's state." } }));
    expect(other).toMatch(/<p class="warning[^"]*" role="status">Kiln couldn't read the session's state\.<\/p>/);
    expect(text(other)).toContain("Paused in phase 2b");
    expect(text(other)).toContain("Resume phase 2b");
  });

  it("names what an Antigravity pause stopped and says how to hand its terminal back (Kiln Antigravity CLI AC-CTRL-01, AC-CTRL-03)", () => {
    const stopped = { agent: "Antigravity" as const, lastCommand: undefined, stoppedCommands: [{ tool: "Bash", input: "npm run dev" }] };
    const words = text(held(pausedHoldSnapshot(stopped)));
    order(words,
      "Kiln stopped before Antigravity's next command. It also stopped npm run dev, which was running in the background. Nothing is running. Last thing Antigravity said: “Running the refund tests",
      "Or carry it on in a terminal, then resume",
      "When you’re done there Exit Antigravity CLI, then press Resume . If you finished phase 2b there, Kiln sees that and offers to move on instead.",
      "Changed the plan? Ask Antigravity to record those decisions in the requirements before you exit.");
    expect(words).not.toMatch(/exit Claude|Exit Cursor/);
    const inUse = held(pausedHoldSnapshot({ ...stopped, obstacle: { code: "terminal_in_use", reason: "Exit Antigravity CLI, then press Resume." } }));
    order(text(inUse), "Or carry it on in a terminal, then resume", "Antigravity CLI is open on this conversation; exit it, then press Resume.");
    expect(inUse).not.toMatch(/class="warning[^"]*"[^>]*>Exit Antigravity CLI/);
  });

  it("shows Resume's refusal beside the button and keeps an unsent note", () => {
    const words = text(held(pausedHoldSnapshot(), page({ draft: "Use the new ledger.", unsent: true, feedback: "Exit Claude Code on this conversation first." })));
    expect(words).toContain("Your note has not been sent. Resume phase 2b Read the session Exit Claude Code on this conversation first.");
  });

  it("shows only the pausing panel while pausing: no command, no resume controls", () => {
    const words = text(held(pausingSnapshot({ running: [], stopped: true, cancel: { available: false } }, { exited: true })));
    expect(words).toContain("Pausing — Claude has stopped; Kiln is checking nothing is still running.");
    for (const gone of [...NO_CHECKS, "claude --resume", "Resume phase 2b", "Or carry it on in a terminal", "Wait before opening Claude"]) expect(words).not.toContain(gone);
  });

  it("puts uncertain messages to acknowledge first, in place of Resume, and keeps the terminal command (Kiln Follow Your Run UI AC-STOP-02)", () => {
    const snapshot = pausedHoldSnapshot();
    snapshot.liveControl!.reviewRequired = ["receipt-1"];
    const words = text(held(snapshot));
    order(words, "Review each uncertain message in the conversation before resuming phase 2b.", "Or carry it on in a terminal", "claude --resume");
    // With no note either, the card says it can't be messaged (Kiln Follow Your Run UI AC-MESSAGE-01).
    expect(words).toContain(UNMESSAGED);
  });

  it("shows the reply to a new session, then a terminal's new session, when the conversation can't be reopened (AC-PAUSE-06, Kiln Follow Your Run UI AC-STOP-02)", () => {
    const snapshot = pausedHoldSnapshot({}, { history: { state: "unavailable", reason: "missing" } });
    Object.assign(snapshot.needsYou!, { reopen: { state: "unavailable", reason: "missing" }, carryOn: { available: true, endsHold: "takeover" } });
    delete snapshot.needsYou!.resumeCommand;
    const words = text(held(snapshot));
    order(words, "Paused in phase 2b", "Reply here and let Kiln carry on", "Starting it ends the pause.", "Or carry it on in a terminal, then resume", "claude ", "Starts a new session that is told where the work stands, because its conversation can’t be reopened.");
    for (const gone of ["claude --resume", "When you’re done there", "Copy a prompt", "Needs you", "takeover"]) expect(text(cardsOf(held(snapshot)))).not.toContain(gone);
  });

  it("keeps the planned-for-you card first once paused", () => {
    const snapshot = pausedHoldSnapshot();
    snapshot.needsYou!.attended = "Doug signs the store-credit terms.";
    order(text(held(snapshot)), "This phase was planned as needing you Doug signs the store-credit terms.", "Kiln stopped after");
  });

  it("keeps a later pause that was set too, with its own way back (AC-PAUSE-02)", () => {
    const snapshot = pausedHoldSnapshot();
    snapshot.pause = { pending: true, active: false };
    order(text(held(snapshot)), "Paused by you. Nothing is running, and the conversation is kept.", "Kiln pauses when phase 2b is done. Keep going instead", "Kiln stopped after");
  });

  it("names the agent Resume launches on in the note and status when the session never got a response (Kiln Phase Model Tiers AC-AGENTS-04)", () => {
    const snapshot = pausedHoldSnapshot();
    snapshot.needsYou!.agent = "Claude Code";
    snapshot.needsYou!.newSession = true;
    snapshot.phases = snapshot.phases.map(row => row.id === "2b" ? { ...row, model: { state: "will_run_on", choice: { agentId: "codex", agent: "Codex", model: "gpt-6-astra", modelName: "GPT-6-Astra", effort: "high" } } } : row);
    const html = held(snapshot, page({ pending: "resume" }));
    const words = text(html);
    expect(html).toContain('aria-label="Note for Codex (optional)"');
    order(words, "Agent Claude Code Model Opus 5.5", "Resume starts a new Codex session on this activity’s model, since it never got a response.", "Resume phase 2b", "Checking the work, then starting a new Codex session.");
    expect(html).not.toContain("Note for Claude");
    expect(words).not.toContain("reopening the");
    // A session that did get a response reopens the same Claude conversation, so its labels stay Claude's.
    delete snapshot.needsYou!.newSession;
    const reopened = held(snapshot, page({ pending: "resume" }));
    expect(reopened).toContain('aria-label="Note for Claude (optional)"');
    order(text(reopened), "Resume phase 2b", "Checking the work, then reopening the Claude Code conversation.");
  });

  it("keeps the pause's own words where Resume finds the phase already complete", () => {
    const words = text(strip(renderPage({ snapshot: pausedHoldSnapshot(), now: RUNNING_NOW, page: page({ choice: true }) }).body));
    expect(words).toContain("Paused · phase 2b of 5 Store credit");
    expect(words).toContain("Phase 2b is already complete.");
    expect(words).not.toContain("terminal takeover");
    // With that to settle first there is no note, and the card says so (Kiln Follow Your Run UI AC-MESSAGE-01).
    expect(words).toContain(UNMESSAGED);
    expect(text(held(pausedHoldSnapshot()))).not.toContain(UNMESSAGED);
  });
});

describe("what a paused card still says of the work (Kiln Follow Your Run UI AC-KEEP-01)", () => {
  it("where its model choice came from, what was refused, where the work is and which messages weren't sent", () => {
    const snapshot = pausedHoldSnapshot();
    Object.assign(snapshot.needsYou!, { choiceSource: "Model defaults. Change it in Model defaults, or on its row in the plan.", refusedActions: [{ tool: "run_command", action: "git push --force", at: "2026-10-17T15:40:00Z" }], work: { folder: "/work/customer-returns-2b", branch: "kiln/customer-returns-2b", unknown: "Kiln couldn’t read what the work holds." }, workspace: { folder: "/work/customer-returns-2b", branch: "wt/customer-returns-phase-2b" } });
    snapshot.unsentReplies = [{ id: "r1", text: "Keep the old column names." }];
    const words = text(held(snapshot));
    expect(words).toContain("Model defaults");
    expect(words).toContain("git push --force");
    expect(words).toContain("Kiln couldn’t read what the work holds.");
    expect(words).toContain("Phase 2b works in its own worktree, /work/customer-returns-2b, on the branch wt/customer-returns-phase-2b.");
    order(words, "Replies that were not sent", "Keep the old column names.");
    // And a card with none of it shows no empty part.
    const bare = held(pausedHoldSnapshot());
    for (const absent of ["data-choice-source", "Replies that were not sent", "data-own-place"]) expect(bare).not.toContain(absent);
  });
});
