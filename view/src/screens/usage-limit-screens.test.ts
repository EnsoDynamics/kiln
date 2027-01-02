// The cards of work at a usage limit rendered to HTML (usage-limit recovery; Kiln Follow Your Run UI
// AC-STOP-04): its wait and its stop, with the countdown from the view's clock, the line that says the
// account is still at its limit, a wait the run's pause holds, the Disconnected view of a wait, and the
// setting beside keep-awake. Every sentence the wait can say is in view/src/lib/usage-limit-copy.test.ts.
process.env.TZ = "America/New_York";

import { describe, expect, it } from "vitest";
import type { LimitView, Snapshot } from "../../../src/engine/snapshot.js";
import { documentsFoundSnapshot, needsYouUsageLimitSnapshot, pausedSnapshot, runningSnapshot, USAGE_LIMIT_NOW, waitingSnapshot } from "../../../src/test-support/sample-snapshots.js";
import { sampleSettingsRows } from "../../../src/test-support/sample-tabs.js";
import { button, settingRow, tabOf, workCard } from "../test-support/page-parts.js";
import { renderPage, renderSession } from "../test-support/render-page.js";

const strip = (markup: string) => markup.replace(/<!--[\s\S]*?-->/g, "");
const text = (markup: string) => markup.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/\s+/g, " ").trim();
const MINUTE = 60_000;
const waitingPage = (snapshot: Snapshot, now = USAGE_LIMIT_NOW) => strip(renderPage({ snapshot, now }).body);
const needsYouPage = (snapshot: Snapshot, now = USAGE_LIMIT_NOW) => strip(renderPage({ snapshot, now }).body);

/** The waiting sample with its limit changed; a key set to undefined is dropped. */
function waitingWith(change: Partial<LimitView>, phase: Partial<NonNullable<Snapshot["waiting"]>> = {}): Snapshot {
  const snapshot = waitingSnapshot();
  const limit: LimitView = { ...snapshot.waiting!.limit, ...change };
  for (const key of Object.keys(change) as (keyof LimitView)[]) if (change[key] === undefined) delete limit[key];
  snapshot.waiting = { ...snapshot.waiting!, ...phase, limit };
  return snapshot;
}

/** The usage-limit Needs you sample with its stop changed; a key set to undefined is dropped. */
function limitStop(change: Partial<NonNullable<Snapshot["needsYou"]>>, limit: Partial<NonNullable<NonNullable<Snapshot["needsYou"]>["limit"]>> = {}): Snapshot {
  const snapshot = needsYouUsageLimitSnapshot();
  const stop = { ...snapshot.needsYou!, ...change, limit: { ...snapshot.needsYou!.limit!, ...limit } };
  for (const key of Object.keys(change) as (keyof typeof stop)[]) if (change[key] === undefined) delete stop[key];
  for (const key of Object.keys(limit) as (keyof typeof stop.limit)[]) if (limit[key] === undefined) delete stop.limit[key];
  snapshot.needsYou = stop;
  return snapshot;
}

describe("Claude without a reported five-hour meter (AC-USAGE-03)", () => {
  it.each([documentsFoundSnapshot, runningSnapshot, pausedSnapshot])("shows Not reported alongside the real weekly percentage", (makeSnapshot) => {
    const snapshot = makeSnapshot();
    // The Accounts card says Not reported, with no meter, where the account panel said N/A (Kiln Accounts and Usage AC-READ-02).
    const entry = snapshot.accounts.entries[0]!;
    entry.limits = entry.limits.map(limit => limit.label === "5-hour" ? { label: "5-hour", state: "not_reported", near: false } : limit);
    const words = text(renderPage({ snapshot, now: USAGE_LIMIT_NOW }).body);
    expect(words).toContain("5-hour Not reported Weekly");
    expect(words).toMatch(/Weekly (resets in \d+d )?\d+%/);
    expect(words).not.toMatch(/5-hour( window)? 0%/);
  });

  it("keeps unknown, stale and Codex readings distinct from a missing Claude meter", () => {
    for (const change of [{ limitsError: "Usage unavailable" }, { limitsObservedAt: undefined }, { stale: true }, { limitsStale: true }, { agentId: "codex" as const }]) {
      const snapshot = runningSnapshot();
      snapshot.agents[0]!.account = { ...snapshot.agents[0]!.account!, limits: [], ...change };
      expect(text(renderPage({ snapshot, now: USAGE_LIMIT_NOW, connected: true, lastSeenAt: USAGE_LIMIT_NOW }).body)).not.toContain("5-hour: N/A");
    }
  });
});

describe("the card of work waiting for usage (AC-LIMIT-01, AC-LIMIT-04; Kiln Follow Your Run UI AC-STOP-04)", () => {
  it("says which limit is used up, when it carries on by itself, and how to go on now with another account", () => {
    const page = waitingPage(waitingSnapshot());
    expect(text(page)).toContain("Customer returns Waiting for usage Next stop for you The final pull request, after the audits");
    expect(text(workCard(page))).toMatch(/^2b Waiting for usage · phase 2b of 5 Store credit Summary Agent Claude Code Model Opus 5\.5 Effort High .*Push Claude Code’s 5-hour usage limit is used up\. It carries on by itself at 3:40 PM, in 1h 12m, when the limit resets\. Resume now Read the session This account’s 5-hour usage limit is at 100% until 3:40 PM\. Or use another Claude Code account: sign in to it in a terminal, then press Resume now claude auth login To fill in the other account’s email, add it: claude auth login --email <address> It can’t be messaged while it waits for usage\.$/);
    for (const absent of ["Check again", "claude --resume", "Pause"]) expect(text(workCard(page))).not.toContain(absent);
  });

  it("recomputes the countdown from the reset time as the clock moves", () => {
    expect(text(waitingPage(waitingSnapshot(), USAGE_LIMIT_NOW + 30 * MINUTE))).toContain("at 3:40 PM, in 42m, when the limit resets.");
    expect(text(waitingPage(waitingWith({ label: "Weekly", resetsAt: "2026-10-19T22:40:00Z", automaticResume: undefined })))).toContain("Claude Code’s weekly usage limit is used up. It carries on by itself Mon 6:40 PM, in 2d 4h, when the limit resets.");
  });

  it("treats a reset the view's clock has reached as passed, before Kiln says so", () => {
    expect(text(waitingPage(waitingSnapshot(), Date.parse("2026-10-17T19:42:00Z")))).toContain("Checking usage availability… It carries on by itself once usage is available and its checks pass.");
  });

  it("signs in to the agent that waits, Grok Build's included (Kiln Grok Build and Ordered Fallbacks AC-RUN-03)", () => {
    const words = text(workCard(waitingPage(waitingWith({ agentId: "cursor", label: "usage limit" }, { agentId: "cursor", agent: "Grok Build" }))));
    expect(words).toContain("Or use another Grok Build account: sign in to it in a terminal, then press Resume now agent login");
    expect(words).not.toMatch(/every 5 minutes|Claude/);
  });

  it("names the pull request as what waits", () => {
    const snapshot = waitingWith({}, { phaseId: "pr" });
    snapshot.phases.push({ id: "pr", title: "Final pull request", file: "pull request session", state: "waiting", finishedByPerson: false });
    expect(text(workCard(waitingPage(snapshot)))).toMatch(/^PR Waiting for usage · the pull request .*It carries on by itself at 3:40 PM/);
  });

  it("never holds Resume now, or Resume at a stop, for the amber line, which goes when the reset passes (AC-LIMIT-03)", () => {
    const line = "This account’s 5-hour usage limit is at 100% until 3:40 PM.";
    for (const [make, label] of [[waitingSnapshot, "Resume now"], [needsYouUsageLimitSnapshot, "Resume"]] as const) {
      const page = waitingPage(make(), Date.parse("2026-10-17T19:39:00Z"));
      expect(text(workCard(page))).toContain(line);
      expect(button(workCard(page), label)).toMatch(/^<button/);
      expect(button(workCard(page), label)).not.toContain("disabled");
      expect(text(waitingPage(make(), Date.parse("2026-10-17T19:40:00Z")))).not.toContain("is at 100% until");
    }
    expect(text(waitingPage(waitingWith({ account: undefined })))).not.toContain("is at 100% until");
  });

  it("holds Resume now while a resume or check is under way (AC-RESUME-02)", () => {
    const snapshot = waitingSnapshot();
    snapshot.waiting!.checking = true;
    expect(button(workCard(waitingPage(snapshot)), "Resume now")).toContain("disabled");
  });

  it("has no Resume now while the run is paused, and says what starts its wait again (AC-STOP-04)", () => {
    const snapshot = waitingSnapshot();
    snapshot.pause = { ...snapshot.pause, active: true };
    const words = text(workCard(waitingPage(snapshot)));
    expect(words).toContain("Claude Code’s 5-hour usage limit is used up. It resets at 3:40 PM. Resuming the run starts its wait again.");
    expect(words).toContain("sign in to it in a terminal, then press Resume claude auth login");
    expect(words).not.toContain("Resume now");
  });
});

describe("the card of work stopped at a usage limit (AC-LIMIT-01 to 03, AC-AUTO-05; Kiln Follow Your Run UI AC-STOP-04)", () => {
  it("gives the limit and its reset above what is missing, and another account under its own command", () => {
    expect(text(workCard(needsYouPage(needsYouUsageLimitSnapshot())))).toMatch(/Claude Code reported that this account’s 5-hour usage limit is used up\. Resets at 3:40 PM, in 1h 12m\. It ended before the phase was done Phase document closed Not yet .*Or finish it in a terminal, then check again cd \S+ && claude --resume .*Or use another Claude Code account: sign in to it in a terminal, then press Resume claude auth login/);
  });

  it("says Kiln resumed by itself and the limit refused it again", () => {
    expect(text(workCard(needsYouPage(limitStop({}, { refusedAgainAt: "2026-10-17T19:41:00Z", resetPassed: true }), Date.parse("2026-10-17T19:45:00Z"))))).toContain("Claude Code reported that this account’s 5-hour usage limit is used up. Reset at 3:40 PM. Kiln resumed by itself at 3:41 PM and the limit refused it again. It ended before the phase was done");
  });

  it("has no reset line with no reset time", () => {
    expect(text(workCard(needsYouPage(limitStop({}, { resetsAt: undefined }))))).toContain("this account’s 5-hour usage limit is used up. It ended before the phase was done");
  });

  it("starts a new session after the reset where the conversation can't be reopened, with no Resume", () => {
    const words = text(workCard(needsYouPage(limitStop({ resumeOffered: false, resumeCommand: undefined }))));
    expect(words).toContain("Starts a new session that is told where the work stands, because its conversation can’t be reopened. Run it after the reset, or after switching accounts.");
    for (const absent of ["Reply to", "Exit Claude there"]) expect(words).not.toContain(absent);
  });
});

describe("a wait on the other screens", () => {
  it("opens the waiting phase's session page, with nothing live and no pause on it (Kiln Follow Your Run UI AC-SESSION-02)", () => {
    const page = strip(renderSession({ snapshot: waitingSnapshot(), phaseId: "2b", connected: true, now: USAGE_LIMIT_NOW, lastSeenAt: USAGE_LIMIT_NOW }).body);
    const words = text(page);
    expect(words).toContain("2b Waiting for usage · phase 2b of 5 Store credit Agent Claude Code Model Opus 5.5 Effort High Started 10:58 AM");
    expect(words).not.toContain("LIVE");
    expect(words).not.toContain("Pause after this phase");
    expect(words).toContain("Commits None yet.");
  });

  it("shows a waiting phase as last known once the view has lost Kiln, as for Implementing (AC-LIMIT-04)", () => {
    const words = text(strip(renderPage({ snapshot: waitingSnapshot(), connected: false, now: USAGE_LIMIT_NOW, lastSeenAt: USAGE_LIMIT_NOW }).body));
    expect(words).toContain("Customer returns Last known: Waiting for usage Next stop for you The final pull request, after the audits Connection to Kiln lost");
    expect(words).toContain("Last-known state, observed at 2:28 PM, in phase 2b. Work may still be running. Reconnecting automatically; reconnect before acting or opening the conversation in your terminal.");
    expect(words).toContain("2b Store credit Summary phase-2b-store-credit.md 3h 30m Last known: Waiting for usage");
    expect(strip(renderPage({ snapshot: waitingSnapshot(), connected: false, now: USAGE_LIMIT_NOW, lastSeenAt: USAGE_LIMIT_NOW }).body)).toMatch(/id="run-cards"[^>]*disabled/);
  });
});

describe("Resume after a usage limit, above keep-awake on the Settings tab (AC-AUTO-04, AC-AUTO-03; Kiln Follow Your Run UI AC-SETTINGS-01)", () => {
  const at = { config: { token: "t", base: "/customer-returns" }, now: USAGE_LIMIT_NOW, lastSeenAt: USAGE_LIMIT_NOW };
  const resume = (snapshot: Snapshot, connected = true) => strip(renderPage({ snapshot, connected, ...at }).body);

  it("sits above keep-awake on Documents found, Running, Paused and the waiting screen", () => {
    for (const snapshot of [documentsFoundSnapshot(), runningSnapshot(), pausedSnapshot(), waitingSnapshot()]) {
      const page = resume(snapshot);
      expect(text(settingRow(page, "resume_after_usage_limit"))).toBe("Resume after a usage limit Carries on by itself when the limit resets");
      expect(settingRow(page, "resume_after_usage_limit")).toMatch(/role="switch" aria-label="Resume after a usage limit" aria-checked="true"/);
      expect(text(tabOf(page, "settings"))).toContain("While it runs Resume after a usage limit Carries on by itself when the limit resets Keep this computer awake Closing the lid can still put it to sleep");
    }
  });

  it("shows it off when it is off, saying what happens then, and disabled in place while disconnected", () => {
    const snapshot = runningSnapshot();
    snapshot.settingsRows = sampleSettingsRows({ runStarted: true }, { resumeAfterUsageLimit: false });
    const page = resume(snapshot, false);
    expect(text(settingRow(page, "resume_after_usage_limit"))).toBe("Resume after a usage limit Stops and shows you how to finish by hand");
    expect(settingRow(page, "resume_after_usage_limit")).toMatch(/role="switch" aria-label="Resume after a usage limit" aria-checked="false"/);
    expect(tabOf(page, "settings")).toMatch(/data-settings-tab=""><fieldset disabled/);
  });
});
