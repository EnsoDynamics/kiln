// The completion waivers displays rendered to HTML: Check again and going on without a fix on a stop's
// card (Kiln Follow Your Run UI AC-STOP-01, AC-WAIVE-01, AC-WAIVE-02), and Waived in place of Passed
// wherever a completed activity shows (AC-WAIVE-10, AC-WAIVE-12).
process.env.TZ = "America/New_York";

import { describe, expect, it } from "vitest";
import type { Snapshot } from "../../../src/engine/snapshot.js";
import type { ItemChange } from "../../../src/engine/waivers.js";
import type { DeliveryCheckpoint } from "../../../src/state/development-delivery.js";
import {
  bookkeepingNeedsYouSnapshot,
  completeWaivedSnapshot,
  finalDeliveryNeedsYouSnapshot,
  handBackSnapshot,
  markCompleteOfferSample,
  noReportAuditSnapshot,
  RUNNING_NOW,
  waivedPhaseSnapshot,
} from "../../../src/test-support/sample-snapshots.js";
import type { PhaseRecoveryPage } from "../lib/phase-recovery-page.js";
import { button, workCard } from "../test-support/page-parts.js";
import { renderPage, renderSession } from "../test-support/render-page.js";

const strip = (markup: string) => markup.replace(/<!--[\s\S]*?-->/g, "");
const text = (markup: string) => markup.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
const page = (extra: Partial<PhaseRecoveryPage> = {}): PhaseRecoveryPage => ({ key: "2b", draft: "", choice: false, unsent: false, ...extra });
const handBack = (snapshot: Snapshot, recovery = page()) => strip(renderPage({ snapshot, now: RUNNING_NOW, page: recovery }).body);
const needsYou = (snapshot: Snapshot) => strip(renderPage({ snapshot, now: RUNNING_NOW }).body);
const detail = (snapshot: Snapshot, phaseId: string) => strip(renderSession({ snapshot, phaseId, connected: true, now: RUNNING_NOW, lastSeenAt: undefined }).body);
const running = (snapshot: Snapshot) => strip(renderPage({ snapshot, connected: true, now: RUNNING_NOW, lastSeenAt: undefined }).body);
const card = (html: string) => text(workCard(html));
const order = (words: string, ...parts: string[]) => {
  const at = parts.map(part => words.indexOf(part));
  expect(at.every(index => index >= 0), `${parts.join(" < ")} in ${words}`).toBe(true);
  expect([...at].sort((a, b) => a - b)).toEqual(at);
};

describe("Check again on a stop's card (Kiln Follow Your Run UI AC-STOP-01)", () => {
  it("lists replies that were not sent on the stop's card, with going on without them (Kiln Follow Your Run UI AC-KEEP-01)", () => {
    const snapshot = handBackSnapshot();
    snapshot.unsentReplies = [{ id: "r1", text: "Keep the old column names." }];
    expect(card(handBack(snapshot))).toMatch(/Replies that were not sent .* Keep the old column names\. Go on without sending them/);
  });
  it("lists only what failed, says Check again runs every completion check, and offers no going on before a recheck (AC-STOPCHECK-02, AC-WAIVE-01)", () => {
    const words = card(handBack(handBackSnapshot()));
    order(words, "It ended before the phase was done", "Required development delivery verified Not yet api-checkpoint / verify: /deployed_sha does not match", "Claude said last", "Resume", "Or finish it in a terminal, then check again", "Check again", "Last checked 11:52 AM", "Check again runs all of Phase 2b’s completion checks.");
    for (const absent of ["Phase document closed", "Pushed", "Checked just now", "done anyway"]) expect(words).not.toContain(absent);
  });

  it("says when the person's own check ran and whether anything changed (AC-STOPCHECK-03)", () => {
    const snapshot = handBackSnapshot({ rechecked: true });
    const at = (minutes: number) => card(strip(renderPage({ snapshot, now: Date.parse("2026-10-17T15:56:05Z") + minutes * 60_000 }).body));
    expect(at(0)).toContain("Checked just now. What’s missing has changed.");
    snapshot.needsYou!.checkRun!.unchanged = true;
    expect(at(0)).toContain("Checked just now. Nothing has changed.");
    expect(at(5)).toContain("Checked 11:56 AM. Nothing has changed.");
    expect(at(0)).not.toContain("Check again runs all of");
  });

  it("says why a check couldn't finish, above what an earlier one read, and offers going on (AC-WAIVE-01)", () => {
    const snapshot = handBackSnapshot({ rechecked: true });
    snapshot.needsYou!.checkRun = { id: "run-2b-unfinished", at: "2026-10-17T15:58:00Z", origin: "recheck", finished: false, askedBy: "person", unfinishedReason: "origin is unreachable." };
    const words = card(handBack(snapshot));
    order(words, "Kiln couldn’t finish checking: origin is unreachable. What’s below was read 11:56 AM.", "Required development delivery verified Not yet", "Check again", "Tried just now.", "Mark phase 2b done anyway");
    expect(words).not.toContain("Checked just now");
  });
});

describe("going on without a fix (Kiln Follow Your Run UI AC-WAIVE-01, AC-WAIVE-02)", () => {
  it("is a quiet choice after Check again once the person's own check still found something missing", () => {
    const html = handBack(handBackSnapshot({ rechecked: true }));
    order(card(html), "Check again", "Checked just now.", "Mark phase 2b done anyway");
    expect(button(workCard(html), "Mark phase 2b done anyway")).toMatch(/class="link[^>]*data-go-on/);
    // Nothing is said of what it would do before it is pressed.
    expect(card(html)).not.toContain("Kiln passes over");
  });

  it("asks once with what it passes over, what it leads to and how to finish it instead, the check behind Yes running", () => {
    const html = handBack(handBackSnapshot({ rechecked: true, checking: true, mixed: true }), page({ pending: "mark", markOffer: markCompleteOfferSample(true) }));
    order(card(html), "Mark phase 2b done with 3 checks waived?", "Kiln passes over three checks: Phase document closed, Pushed and Required development delivery verified.", "Phase 3 starts from phase 2b’s work as it is now.", "That work stays on the feature branch, in the PRD’s folder. The final pull request will be missing commits that aren’t pushed. Its document stays without a Closed line.", "To finish it instead, resume phase 2b.", "Cancel", "Checking once more, then going on.");
    expect(workCard(html)).toMatch(/role="alertdialog"/);
    for (const label of ["Resume", "Cancel"]) expect(button(workCard(html), label)).toContain("disabled");
  });

  it("asks again, saying so, when the check behind Yes couldn't finish or items for the person changed, which no row marks (Kiln Follow Your Run UI AC-WAIVE-01)", () => {
    const words = (change: ItemChange) => card(handBack(handBackSnapshot({ rechecked: true }), page({ markChanges: [change] })));
    order(words({ check: "Kiln’s check", subject: "", change: "newly_failing", after: "origin didn’t answer." }), "Nothing was passed over. This time Kiln couldn’t finish checking. Read why, then choose again.", "Yes, mark it done");
    order(words({ check: "Nothing holds the run", subject: "item-2", change: "newly_failing", after: "Publish the page" }), "Nothing was passed over. The items waiting for you have changed. Review them, then choose again.", "Yes, mark it done");
  });

  it("asks again when the check behind Yes found something else, naming what is new (AC-WAIVE-04)", () => {
    const snapshot = handBackSnapshot({ rechecked: true });
    const delivery = snapshot.needsYou!.checks.at(-1)!;
    const added = "api-checkpoint / deploy: Deployment has no independently observed historical successful status.";
    delivery.facts.push(added);
    delivery.items!.push({ kind: "development_requirement", subject: "api-checkpoint/deploy", text: added, against: "api-checkpoint@abcdef123456" });
    const changes: ItemChange[] = [{ check: delivery.name, subject: "api-checkpoint/deploy", change: "newly_failing", after: added }];
    const words = card(handBack(snapshot, page({ markChanges: changes })));
    expect(words).toContain(`New ${added}`);
    expect(words).not.toContain("New api-checkpoint / verify");
    order(words, "Mark phase 2b done with 1 check waived?", "Nothing was passed over. A new item, marked New above, is failing under Required development delivery verified. Review it, then choose again.", "Yes, mark it done");
    // Nothing named as new or changed still says the result isn't the one asked about.
    expect(card(handBack(snapshot, page({ markChanges: [] })))).toContain("The result has changed since you were asked. Nothing was passed over.");
  });

  it("says why it couldn't go on, and can't be pressed while disconnected", () => {
    order(card(handBack(handBackSnapshot({ rechecked: true }), page({ markError: "The checks could not finish: origin is unreachable." }))), "Mark phase 2b done anyway", "The checks could not finish: origin is unreachable.");
    const lost = strip(renderPage({ snapshot: handBackSnapshot({ rechecked: true }), connected: false, now: RUNNING_NOW, lastSeenAt: RUNNING_NOW, page: page() }).body);
    expect(button(workCard(lost), "Mark phase 2b done anyway")).toContain("disabled");
  });

  it("keeps a carried waiver's tag on its item within a check that still fails (AC-WAIVE-10)", () => {
    order(card(needsYou(finalDeliveryNeedsYouSnapshot())), "Development delivery and remaining review Not yet", "Waived api-checkpoint / verify · waived at Phase 2b, 10/17/2026, 11:58 AM · browser · alex", "acme-shop: unresolved — no complete source-work delivery provenance.", "Check again", "Mark the final pull request done anyway");
  });

  it("stands first where only Kiln's own record is out of date, with no reply and no command (AC-STOP-01)", () => {
    const words = card(needsYou(bookkeepingNeedsYouSnapshot()));
    order(words, "Phase 2a is done. Only Kiln’s record of it is out of date.", "Phase 2’s session built and closed it, and Kiln accepted it then.", "mark it done to carry on.", "Mark phase 2a done anyway", "Check again");
    expect(words.split("Mark phase 2a done anyway")).toHaveLength(2);
    for (const absent of ["No Kiln session ran this phase", "terminal", "Reply to", "needs a current development-delivery assessment"]) expect(words).not.toContain(absent);
  });
});

describe("a waived check reads Waived, never Passed (AC-WAIVE-10)", () => {
  it("marks the completed phase Complete · 1 check waived in the progress row", () => {
    const words = text(running(waivedPhaseSnapshot()));
    expect(words).toContain("Store credit Summary phase-2b-store-credit.md");
    expect(words).toMatch(/phase-2b-store-credit\.md [^]*?Complete · 1 check waived/);
  });

  it("shows the waived completion's checks, counts and waiver record in the phase detail", () => {
    const words = text(detail(waivedPhaseSnapshot(), "2b"));
    expect(words).toContain("Complete · 1 check waived");
    expect(words).toContain("3 passed · 1 waived. The waived check was not verified by Kiln.");
    order(words, "Phase doc closed Passed", "Pushed Passed", "Required development delivery verified", "Waived api-checkpoint / verify · waived at Phase 2b", "Waived Source Browser · alex",
      "When 10/17/2026, 11:58:22 AM", "Waived api-checkpoint / verify — /deployed_sha does not match its declared target/artifact.", "Checked against api-checkpoint · merge abcdef12 · check at", "Covers only this item as checked.");
    // Mockup state 6: the subject once, never the raw fingerprint.
    expect(words).not.toContain("— api-checkpoint / verify:");
    expect(words).not.toContain("api-checkpoint@");
    expect(words).not.toContain("Required development delivery verified Passed");
  });

  /** The waived phase with one delivery checkpoint whose merge result is `resultSha`. */
  const withCheckpoint = (resultSha: string) => {
    const snapshot = waivedPhaseSnapshot();
    const checkpoint = { id: "api-checkpoint", target: { repository: "github.com/acme/returns-api", baseBranch: "develop", environment: "returns-api-dev" }, headSha: "1".repeat(40), merge: { number: 212, url: "https://github.com/acme/returns-api/pull/212", resultSha }, operations: [], evidence: [{ requirementId: "verify", revision: "2".repeat(40), environment: "returns-api-dev", observedAt: "2026-10-17T15:40:00Z", status: "unresolved", rawDigest: "b".repeat(64) }], requirements: [{ id: "verify", purpose: "verification" }] } as unknown as DeliveryCheckpoint;
    snapshot.developmentDelivery = { executionId: "display-execution", phaseId: "3", revision: 3, authorization: { revision: 1, enabled: true, grants: [] }, assessments: [], checkpoints: [checkpoint], splits: [], repositoryResults: [] } as unknown as NonNullable<Snapshot["developmentDelivery"]>;
    return snapshot;
  };

  it("names the checkpoint's repository, environment and merge under Checked against, as mockup state 6 does", () => {
    const words = text(detail(withCheckpoint("abcdef123456"), "2b"));
    expect(words).toContain("Checked against returns-api · returns-api-dev · merge abcdef12 · check at");
  });

  it("lists the delivery panel's waived verification with its time", () => {
    const words = text(running(withCheckpoint("abcdef123456")));
    expect(words).toContain("verification ( verify ): waived · 10/17/2026, 11:58 AM");
    expect(words).not.toContain("verification: unresolved");
  });

  it("drops the waived mark once a new merge ends the waiver, showing the live failing evidence again (AC-WAIVE-09)", () => {
    const words = text(running(withCheckpoint("fedcba654321")));
    expect(words).not.toContain("waived · 10/17/2026");
    expect(words).toContain("verification: unresolved · returns-api-dev");
  });

  it("marks final delivery and the waived phase on the Complete screen", () => {
    const words = text(strip(renderPage({ snapshot: completeWaivedSnapshot(), connected: true, now: RUNNING_NOW, lastSeenAt: undefined }).body));
    expect(words).toMatch(/Store credit Summary phase-2b-store-credit\.md [^]*?Complete · 1 check waived/);
    expect(words).toMatch(/PR Final pull request [^]*?1 check waived/);
  });

  it("puts the no-report warning beside a waived audit's label and explains it in its detail (AC-WAIVE-12)", () => {
    const snapshot = noReportAuditSnapshot();
    expect(text(running(snapshot))).toMatch(/Delivery audit Loop 1 · max 4 [^]*?Complete · 1 check waived ! no audit report/);
    const words = text(detail(snapshot, "audit-da1"));
    expect(words).toContain("Complete · 1 check waived ! no audit report");
    expect(words).toContain("! No audit report Kiln couldn’t tell what this audit found. It counted the audit as passed and moved on to the test audit.");
    expect(words).toContain("0 passed · 1 waived. The waived check was not verified by Kiln.");
    expect(words).toContain("Audit result recorded Waived");
    expect(words).not.toContain("Checked against");
  });
});
