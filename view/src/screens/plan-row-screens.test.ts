// What each row of the plan says beyond its name and state (Kiln Follow Your Run UI AC-PLAN-01,
// AC-PLAN-04, AC-KEEP-01): how long it ran and stood still, what it pushed and where, who finished it,
// what a preflight or an audit left for the person, what a waiver let through, and which rows lead
// to a session. Which rows there are, in what order and state, is proved in run-view.test.ts.
process.env.TZ = "America/New_York";

import { expect, it } from "vitest";
import type { PhaseView, RequirementsRow, RequirementsView, Snapshot } from "../../../src/engine/snapshot.js";
import type { RunFacts } from "../../../src/engine/run-view.js";
import { atReview, audits, building, DONE_STAGES, phases, requirements, stages } from "../../../src/test-support/run-states.js";
import { needsYouMessageSnapshot, RUNNING_NOW, WAIVER } from "../../../src/test-support/sample-snapshots.js";
import { planRow, tabOf, text } from "../test-support/page-parts.js";
import { renderPage } from "../test-support/render-page.js";

const page = (snapshot: Snapshot, facts?: RunFacts) => renderPage({ snapshot, connected: true, now: RUNNING_NOW, ...(facts ? { facts } : {}) }).body;
/** The plan with phase 1 done as `change` says. */
const done = (change: Partial<PhaseView>, multiRepository = false) => {
  const rows = phases(1, ["2"]).map(row => row.id === "1" ? { ...row, ...change } : row);
  const snapshot = building(rows, { "2": "running" });
  return text(planRow(page({ ...snapshot, feature: { ...snapshot.feature, multiRepository } }, DONE_STAGES), "1"));
};

it("says how long a phase ran and stood still, what it pushed and who finished it", () => {
  const timing = { runningMs: 58 * 60_000, waitingMs: 14 * 60_000, state: "done" } as unknown as NonNullable<PhaseView["timing"]>;
  expect(done({ pushedSha: "a1c4e09f3b2d", timing })).toMatch(/waited 14m · pushed a1c4e09 58m Done$/);
  expect(done({ pushedSha: "a1c4e09f3b2d", finishedByPerson: true })).toContain("finished by you · pushed a1c4e09");
  expect(done({ pushedRepositoryCount: 2, pushedSha: "a1c4e09f3b2d" }, true)).toMatch(/pushed to 2 repositories/);
  expect(done({ pushedRepositoryCount: 0 }, true)).not.toContain("pushed");
});

it("says where a finished phase's work is kept, and that an old run has no automatic audit history", () => {
  const kept = done({ workspaceKept: { folder: "/work/customer-returns-1", branch: "kiln/customer-returns-1", reason: "It has uncommitted changes." } });
  expect(kept).toContain("/work/customer-returns-1");
  expect(kept).toContain("It has uncommitted changes.");
  expect(text(/<section[^>]*id="plan-audits"[\s\S]*?<\/section>/.exec(page({ ...building(phases(1, ["2"]), { "2": "running" }), auditHistoryUnavailable: true }, DONE_STAGES))![0])).toContain("Automatic audit history is unavailable for this historical completion.");
});

it("marks a phase passed over a waived check Complete, with its count, and never Done", () => {
  const row = done({ waivedChecks: 1, waivers: [WAIVER] } as Partial<PhaseView>);
  expect(row).toMatch(/Complete.*1 check waived/);
  expect(row).not.toContain("Done");
});

it("says on the Merge row what was waived on the final pull request, while the merge runs (AC-PLAN-04)", () => {
  const base = building(phases(3));
  const pull = { id: "pr", kind: "final_delivery", title: "Final pull request", file: "", state: "done", finishedByPerson: false, waivedChecks: 2 } as PhaseView;
  const merging = { ...base, activities: [...(base.activities ?? []).filter(one => one.kind !== "final_delivery"), pull], merge: { state: "running" } } as unknown as Snapshot;
  expect(text(planRow(page(merging, DONE_STAGES), "merge"))).toContain("2 checks waived");
});

it("says a check waived on a review while the run waits at that review (AC-PLAN-04)", () => {
  const at = (waivedChecks?: number) => requirements(stages(9, "done").map(row => row.key === "s9" ? { ...row, ...(waivedChecks ? { waivedChecks } : {}) } : row), "final_review", atReview("final"));
  const row = (snapshot: Snapshot) => text(planRow(page(snapshot), "req-a9"));
  expect(row(at(1))).toContain("1 check waived");
  expect(row(at(1))).toContain("Needs you");
  expect(row(at())).not.toContain("waived");
});

it("names a split phase's parts, which stand in its place", () => {
  const rows: PhaseView[] = [...phases(1), { id: "9", title: "Bundles", file: "", state: "split", splitInto: ["9a", "9b"], finishedByPerson: false }];
  const row = text(planRow(page(building(rows), DONE_STAGES), "9"));
  expect(row).toContain("Split into 9a, 9b");
  expect(row).toMatch(/Split$/);
  // Its file and its repositories, as any phase's (AC-KEEP-01).
  const named = building([...phases(1), { ...rows.at(-1)!, file: "phase-9-bundles.md", repositories: ["web", "api"] }]);
  expect(text(planRow(page({ ...named, feature: { ...named.feature, multiRepository: true } }, DONE_STAGES), "9"))).toMatch(/phase-9-bundles\.md.*In web, api/);
});

it("says what a preflight found and what an audit left for the person", () => {
  const rows = phases(1, ["2"]);
  const preflight = (more: Partial<PhaseView>): PhaseView => ({ id: "preflight-1", kind: "preflight", title: "Preflight", file: "", state: "done", finishedByPerson: false, sessionStartedAt: "2026-10-17T13:00:00Z", doneAt: "2026-10-17T13:02:00Z", ...more });
  const audit: PhaseView = { id: "audit-d1", kind: "delivery_audit", title: "Delivery audit", file: "", state: "done", finishedByPerson: false, sessionStartedAt: "2026-10-17T13:00:00Z", doneAt: "2026-10-17T13:30:00Z", audit: { personItems: { count: 2, waiting: true } } as unknown as NonNullable<PhaseView["audit"]> };
  const base = building(rows, { "2": "running" });
  const shown = (one: PhaseView, key: string) => text(planRow(page({ ...base, activities: [...rows, one, ...audits()] }, DONE_STAGES), key));
  expect(shown(preflight({ preflight: { found: "The payments sandbox key expires in March." } as NonNullable<PhaseView["preflight"]> }), "preflight-1")).toContain("Found The payments sandbox key expires in March.");
  expect(shown(audit, "audit-d1")).toContain("2 items for your review");
});

it("leads to the session of every row that has one, a stage of an earlier run's included, and of no other", () => {
  const rows: RequirementsRow[] = stages(9).map((row, i) => i === 0 ? { ...row, execution: "exec-1", feedback: [{ sentAt: "2026-10-17T13:00:00Z", appliedAt: "2026-10-17T13:20:00Z", commit: "a".repeat(40), session: "req-fb-1" }] } : row);
  const body = page(building(phases(1, ["2"]), { "2": "running" }), { ...DONE_STAGES, requirementRows: rows });
  expect(planRow(body, "req-a1")).toContain('/phase/req-a1?executionId=exec-1"');
  expect(planRow(body, "req-a1")).toContain('/phase/req-fb-1?executionId=exec-1"');
  expect(planRow(body, "req-a2")).toContain('/phase/req-a2"');
  expect(planRow(body, "2")).toContain('/phase/2"');
  expect(planRow(body, "3")).not.toContain("<a ");
  // A stage only behind the PRD before Kiln has no session to read.
  const before = page(requirements(stages(2, "running").map((row, i) => i < 2 ? { ...row, doneBefore: true as const } : row), "implementing"));
  expect(planRow(before, "req-a1")).not.toContain("<a ");
  expect(text(planRow(before, "req-a1"))).toContain("Done before Kiln");
});

it("names a phase's repositories while the run is under way and once it is done, in a PRD with several", () => {
  expect(done({ repositories: ["shop", "api"] }, true)).toContain("In shop, api");
  expect(done({ repositories: ["shop"] })).not.toContain("In shop");
});

it("keeps the review's page, with the stopped session's card on its Review tab, when working feedback in stops", () => {
  const rows = [...stages(8, "needs_you"), { key: "fb", title: "Feedback", state: "needs_you" as const, activityId: "f1", task: "feedback" as const }];
  const feedback = [{ id: "m1", text: "Use the short name.", sentAt: "2026-10-17T13:00:00Z", state: "working" }];
  const base = requirements(rows, "needs_you", { atReview: "final", returnsToReview: true, feedback } as unknown as Partial<RequirementsView>);
  const body = page({ ...base, needsYou: { ...needsYouMessageSnapshot().needsYou!, phaseId: "req-f1" } });
  expect(body).toContain('data-page="start"');
  expect(body).toMatch(/id="tab-review"[^>]*aria-selected="true"|aria-selected="true"[^>]*id="tab-review"/);
  expect(body).toContain('id="work-req-f1"');
  expect(text(tabOf(body, "review"))).toMatch(/Your feedback You · .*Use the short name\./);
  expect(text(tabOf(body, "review"))).not.toContain("Your feedback is in");
});
