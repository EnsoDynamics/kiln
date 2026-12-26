// The requirements plan, as the screens show it (Kiln Requirements Stages AC-PLAN-01, AC-PLAN-03
// to 05, AC-PLAN-07, AC-STAGE-03, AC-MODEL-01, AC-MODEL-03, AC-MODEL-04): where the plan came from
// and when the method was last updated, what holds while it is read or when it can't be, the
// notice after a method update, and each stage with its skill, stop, model, Change and the
// remembered and unmatched choices. The engine side is proved in src/requirements/plan.integration.test.ts.
process.env.TZ = "America/New_York";

import { expect, it } from "vitest";
import type { RequirementsRow, RequirementsView, Snapshot } from "../../../src/engine/snapshot.js";
import { needsYouMessageSnapshot, runningSnapshot, RUNNING_NOW } from "../../../src/test-support/sample-snapshots.js";
import { headerOf } from "../test-support/page-parts.js";
import { renderPage, renderSession } from "../test-support/render-page.js";

const text = (markup: string) => markup.replace(/<!--[\s\S]*?-->/g, "").replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&#39;|&apos;/g, "'").replace(/\s+/g, " ").replace(/ ([.,])/g, "$1").trim();
const choice = (model: string, effort = "high") => ({ agentId: "claude_code" as const, agent: "Claude Code", model, modelName: model.charAt(0).toUpperCase() + model.slice(1), effort });
const row = (key: string, title: string, change: Partial<RequirementsRow> = {}): RequirementsRow => ({ key, title, skill: key.split("#")[0]!, state: "planned", model: { state: "will_run_on", choice: choice("fable"), from: "model_defaults", change: { available: true } }, ...change });
const view = (change: Partial<RequirementsView> = {}): RequirementsView => ({
  origin: { kind: "brief", path: "source-material/count-boxes", title: "Count boxes", files: ["source-material/count-boxes/count-boxes-brief.md"], commit: "a".repeat(40), committedAt: "2026-11-27T13:00:00Z" },
  plan: { status: "read", agent: "Claude Code", methodUpdatedAt: "2026-11-19T15:00:00Z", readAt: "2026-11-27T13:01:00Z", canReadAgain: true },
  rows: [
    row("prd-writing-standards#1", "Write the PRD", { state: "next" }),
    row("autonomous-prd-refinement#1", "Refine the PRD", { stop: "early" }),
    row("kiln:early", "Early stakeholder review", { skill: "stakeholder-review-package", addedByKiln: "early" }),
    row("review-technical-design#1", "Design review", { model: { state: "will_run_on", choice: choice("sonnet", "medium"), from: "saved", change: { available: true } } }),
    row("phase-split#1", "Phase plan", { stop: "final" }),
    { key: "build", title: "Build", state: "planned" },
  ],
  feedback: [],
  ...change,
});
const AT = Date.parse("2026-11-27T13:00:40Z");
const markup = (requirements: RequirementsView, state: Snapshot["feature"]["state"], now: number) => {
  const base = runningSnapshot();
  return renderPage({ snapshot: { ...base, feature: { ...base.feature, state }, requirements }, connected: true, now }).body;
};
const page = (requirements: RequirementsView, state: Snapshot["feature"]["state"] = "not_started", now = AT) => text(markup(requirements, state, now));
/** The Plan tab's Requirements section alone, where the source files and the plan's reading stand (Kiln Follow Your Run UI AC-KEEP-01). */
const section = (requirements: RequirementsView, state: Snapshot["feature"]["state"] = "not_started", now = AT) =>
  text(/<section[^>]*id="plan-requirements"[\s\S]*?<\/section>/.exec(markup(requirements, state, now))![0]);

it("shows every stage from the installed method with its skill, model and Change, the stops marked, then the build", () => {
  // As a snapshot lists them: Kiln's final review row follows the stage that finishes the requirements.
  const rows = view().rows;
  const shown = page(view({ rows: [...rows.slice(0, 5), row("kiln:final", "Final stakeholder review", { skill: "stakeholder-review-package", addedByKiln: "final" }), rows[5]!] }));
  expect(shown).toContain("0 of 6 stages");
  expect(shown).toContain("Read from the Enso Method installed on this computer, last updated Nov 19. Kiln keeps no list of its own");
  expect(shown).toContain("Read again");
  expect(shown).toContain("R1 Write the PRD Will run prd-writing-standards Fable · high Claude Code Change Next");
  // Each stop is marked on its review row, never on the stage before it.
  expect(shown).toContain("R2 Refine the PRD Will run autonomous-prd-refinement Fable · high Claude Code Change Planned R3 Early stakeholder review Waits for you Will run stakeholder-review-package Added by Kiln: the method makes a review here only when asked Fable · high Claude Code Change");
  expect(shown).toContain("R4 Design review Will run review-technical-design Sonnet · medium Claude Code Saved for every PRD Change");
  expect(shown).toMatch(/R5 Phase plan Will run phase-split .* Planned R6 Final stakeholder review Waits for you Will run stakeholder-review-package .*Added by Kiln: refreshed first only if the phase plan changed what the review is made from/);
  expect(shown).not.toContain("What Kiln already knows");
  // The source files and when the method was last updated stand in the plan's own Requirements section (Kiln Follow Your Run UI AC-KEEP-01).
  const requirements = section(view());
  expect(requirements).toContain("Brief source-material/count-boxes/count-boxes-brief.md Committed aaaaaaaa on");
  expect(requirements).toContain("last updated Nov 19");
  expect(requirements).toContain("Read again");
});

it("says the plan is being read and for how long, and what holds whatever it turns out to be", () => {
  const shown = section(view({ plan: { status: "reading", agent: "Claude Code", readingSince: "2026-11-27T13:00:00Z", canReadAgain: false }, rows: [{ key: "build", title: "Build", state: "planned" }] }));
  expect(shown).toContain("Reading the plan from the Enso Method installed here · 40 seconds so far");
  expect(shown).toContain("The start doesn't wait for it");
  expect(shown).toContain("It waits for you at the early stakeholder review, once the PRD is refined, unless you turn that off.");
  expect(shown).toContain("It always stops at the final stakeholder review");
  expect(shown).toContain("It never starts the build by itself.");
  expect(shown).not.toContain("Read again");
});

it("says why the plan couldn't be read, that Start still works, and offers Read again", () => {
  const shown = section(view({ plan: { status: "failed", agent: "Claude Code", failure: { reason: "The session reading the plan ended without returning a plan.", at: "2026-11-27T13:21:00Z" }, canReadAgain: true }, rows: [{ key: "build", title: "Build", state: "planned" }] }));
  expect(shown).toContain("Kiln couldn't read the plan The session reading the plan ended without returning a plan. You can still start. Each stage's session finds the next stage itself, and the plan fills in here as stages run. Read again");
  expect(shown).not.toContain("Start still works.");
  expect(shown).toContain("It never starts the build by itself.");
});

it("shows what a method update changed, done stages with their time and commit, the running stage, and a saved choice that no longer applies", () => {
  const shown = section(view({
    notice: { at: "2026-11-27T19:10:00Z", methodUpdatedAt: "2026-11-27T19:08:00Z", changes: ["No longer in the plan: Design review, Refine the design.", "New in the plan: Review and refine the design.", "The plan has 5 stages where it had 6."] },
    rows: [
      row("prd-writing-standards#1", "Write the PRD", { state: "done", startedAt: "2026-11-27T18:00:00Z", finishedAt: "2026-11-27T18:12:00Z", pushedSha: "7c2e4f1aaaaaaaa", model: { state: "ran_on", choice: choice("fable") } }),
      row("technical-design-writing-standards#1", "Technical design", { state: "running", startedAt: "2026-11-27T19:10:00Z", model: { state: "running_on", choice: choice("fable") } }),
      row("design-review-and-refinement#1", "Review and refine the design", { savedChoiceUnmatched: { skill: "review-technical-design" }, model: { state: "will_run_on", choice: choice("opus"), from: "model_defaults", change: { available: true } } }),
      { key: "build", title: "Build", state: "planned" },
    ],
  }), "implementing", Date.parse("2026-11-27T19:28:00Z"));
  expect(shown).toContain("The plan changed at 2:10 PM The Enso Method was updated on this computer Nov 27, 2:08 PM. No longer in the plan: Design review, Refine the design. New in the plan: Review and refine the design. The plan has 5 stages where it had 6. Nothing already done is affected");
  expect(shown).toContain("1 of 3 stages done");
  expect(shown).toContain("R1 Write the PRD Ran prd-writing-standards pushed 7c2e4f1 Fable · high Claude Code 12m Done");
  expect(shown).toContain("R2 Technical design Running technical-design-writing-standards Fable · high Claude Code 18m Running");
  expect(shown).toContain("A choice saved for review-technical-design no longer applies, since the plan no longer runs it. This stage runs on its default.");
});

it("shows the Fallback tag on the requirements stage that used it (AC-MODEL-06)", () => {
  const shown = page(view({ rows: [
    row("prd-writing-standards#1", "Write the PRD", { state: "done", model: {
      state: "ran_on", choice: choice("fable"), fallback: { used: true, limit: { agent: "Codex", label: "Weekly", percent: 97 }, threshold: 95 },
    } }),
  ] }), "implementing");
  expect(shown).toContain("Fable · high Claude Code Fallback");
});

it.each([false, true])("offers Start again for the named requirements stage that got no first response (Resume offered: %s; AC-MODEL-06)", resumeOffered => {
  const snapshot = needsYouMessageSnapshot();
  snapshot.requirements = view({ rows: [row("prd-writing-standards#1", "Write the PRD", { activityId: "draft", state: "needs_you" })] });
  Object.assign(snapshot.needsYou!, { phaseId: "req-draft", case: "could_not_start", startAgain: { available: true }, resumeOffered });
  const markup = renderPage({ snapshot, now: RUNNING_NOW }).body;
  expect(text(markup)).toContain("Write the PRD Agent Claude Code Model Opus 5.5 Effort High Skill prd-writing-standards It stopped before its first response");
  expect(text(markup)).toContain("Kiln starts a fresh session on the stage's current model choice.");
  expect(markup).toContain("Start the requirements stage again</button>");
  expect(text(markup)).not.toContain("Reading…");
  expect(markup.includes('placeholder="Reply to Claude')).toBe(resumeOffered);
});

it("names the requirements stage running and where Kiln stops next in the header", () => {
  const base = runningSnapshot();
  const running = view({ rows: [row("prd-writing-standards#1", "Write the PRD", { state: "done" }), row("autonomous-prd-refinement#1", "Refine the PRD", { state: "running", stop: "early" }), row("kiln:early", "Early stakeholder review", { addedByKiln: "early" }), { key: "build", title: "Build", state: "planned" }] });
  const page = renderPage({ snapshot: { ...base, feature: { ...base.feature, state: "implementing" }, requirements: running }, connected: true, now: Date.parse("2026-11-27T19:28:00Z") }).body;
  expect(headerOf(page)).toBe("Running stage 2 Next stop for you The early stakeholder review, at stage 3");
});

it("says the plan was read on a fallback, which one and why (AC-MODEL-06)", () => {
  const shown = page(view({ plan: { status: "read", agent: "Cursor CLI", ranOnAgent: "Cursor CLI", methodUpdatedAt: "2026-11-19T15:00:00Z", readAt: "2026-11-27T13:01:00Z", canReadAgain: true, fallback: { used: true, slot: 1, threshold: 95, limit: { agent: "Claude Code", label: "Weekly", percent: 97 }, first: { agentId: "claude_code", agent: "Claude Code", model: "fable", modelName: "Fable", effort: "high" } } } as RequirementsView["plan"] }));
  expect(shown).toContain("This plan read started on the fallback (Fallback 1). Claude Code's weekly limit was at 97% when the plan read began, at or above your 95% threshold. The first choice was Claude Code · Fable · high. The plan read finishes on Cursor CLI.");
});

it.each(["done", "next"] as const)("links a stage that is %s to the session that lists its earlier launches", state => {
  const snapshot = runningSnapshot();
  const at = new Date(RUNNING_NOW - 1_000).toISOString();
  snapshot.requirements = view({ rows: [row("draft", "Write the PRD", { activityId: "draft", state, ...(state === "done" ? { pushedSha: "abcdef012345" } : {}), details: {
    sessionId: "session-draft", model: "Fable", worktree: "/work", branch: "feature/draft", from: at, to: at, earlierLaunches: [{ at, found: "The server disconnected." }],
  } })] });
  const props = { snapshot, connected: true, now: RUNNING_NOW };
  expect(renderPage(props).body).toMatch(/href="[^"]*req-draft"/);
  const detail = text(renderSession({ ...props, phaseId: "req-draft", lastSeenAt: RUNNING_NOW }).body);
  expect(detail).toContain("Earlier launch");
  expect(detail).toContain("The server disconnected.");
});

it("tells a stopped requirements stage's fallback story in its details: the position, the limit, the first choice and what finishes it (Kiln Cursor CLI and Ordered Fallbacks AC-ROUTE-04)", () => {
  const snapshot = needsYouMessageSnapshot();
  const fable = { agentId: "claude_code" as const, agent: "Claude Code", model: "fable", modelName: "Fable", effort: "high" };
  snapshot.requirements = view({ rows: [row("prd-writing-standards#1", "Write the PRD", { activityId: "draft", state: "needs_you", model: {
    state: "running_on", choice: { agentId: "cursor", agent: "Cursor CLI", model: "composer-2.5", modelName: "Composer 2.5" }, from: "model_defaults",
    fallback: { used: true, slot: 1, threshold: 95, limit: { agent: "Claude Code", label: "Weekly", percent: 97 }, first: fable, from: "model_defaults" },
  } as RequirementsRow["model"] })] });
  Object.assign(snapshot.needsYou!, { phaseId: "req-draft" });
  const shown = text(renderSession({ snapshot, phaseId: "req-draft", connected: true, now: RUNNING_NOW, lastSeenAt: RUNNING_NOW }).body);
  expect(shown).toContain("This stage started on the fallback (Fallback 1)");
  expect(shown).toContain("Claude Code's weekly limit was at 97% when the stage began, at or above your 95% threshold. The first choice was Claude Code · Fable · high. The stage finishes on Cursor CLI.");
});

it("tells the fallback chosen for a requirements stage that stopped before its session started (Kiln Cursor CLI and Ordered Fallbacks AC-ROUTE-04)", () => {
  const snapshot = needsYouMessageSnapshot();
  const fable = { agentId: "claude_code" as const, agent: "Claude Code", model: "fable", modelName: "Fable", effort: "high" };
  snapshot.requirements = view({ rows: [row("prd-writing-standards#1", "Write the PRD", { activityId: "draft", state: "needs_you",
    launchDecision: { fallback: { used: true, slot: 1, threshold: 95, limit: { agent: "Claude Code", label: "Weekly", percent: 97 }, first: fable, from: "model_defaults" }, unlaunched: true } as RequirementsRow["launchDecision"] })] });
  Object.assign(snapshot.needsYou!, { phaseId: "req-draft" });
  const shown = text(renderSession({ snapshot, phaseId: "req-draft", connected: true, now: RUNNING_NOW, lastSeenAt: RUNNING_NOW }).body);
  expect(shown).toContain("The latest launch chose Fallback 1: Claude Code's weekly limit was at 97%, at or above your 95% threshold.");
  // Nothing started there, so nothing finishes there.
  expect(shown).not.toContain("started on the fallback");
  expect(shown).toContain("The first choice was Claude Code · Fable · high.");
  // Codex standing in for a missing Claude Code is told there too.
  snapshot.requirements.rows[0]!.launchDecision = { claudeCodeMissing: true, substituteSlot: 1, savedPrimary: { agentId: "claude_code", family: "sonnet", effort: "high" } };
  expect(text(renderSession({ snapshot, phaseId: "req-draft", connected: true, now: RUNNING_NOW, lastSeenAt: RUNNING_NOW }).body)).toContain("Codex in Fallback 1 stood in for the saved first choice");
  // A finished stage's row says why it ran where it did.
  const done = page(view({ rows: [row("prd-writing-standards#1", "Write the PRD", { activityId: "draft", state: "done", model: { state: "ran_on", choice: { agentId: "codex", agent: "Codex", model: "gpt-6.1-sol", modelName: "GPT-6.1-Sol", effort: "high" } },
    launchDecision: { fallback: { used: true, slot: 1, forEverything: true, first: fable, from: "model_defaults" } } } as Partial<RequirementsRow>)] }));
  expect(done).toContain("Why Fallback 1: the fallback is set to be used for everything. The first choice was Claude Code · Fable · high.");
});

it("says a plan read waits for billing beside the plan it already has, what that plan was read on, and keeps Read again (Kiln Cursor CLI and Ordered Fallbacks AC-SPEND-02, AC-MODEL-06)", () => {
  const shown = page(view({ plan: { status: "read", agent: "Claude Code", ranOnAgent: "Claude Code", ranOn: choice("fable"), waitsForBilling: true, methodUpdatedAt: "2026-11-19T15:00:00Z", readAt: "2026-11-27T13:01:00Z", canReadAgain: true } }));
  expect(shown).toContain("Kiln reads the plan again once billing is approved for this PRD.");
  expect(shown).toContain("Read on Claude Code · Fable · high.");
  expect(shown).toContain("Read again");
});

it("says beside when a session ended how it ended: its exit code, or the signal that ended it (Kiln Follow Your Run UI AC-KEEP-01)", () => {
  const ended = (change: Partial<NonNullable<Snapshot["needsYou"]>>) => {
    const snapshot = needsYouMessageSnapshot(), { exitCode: _exitCode, ...stop } = snapshot.needsYou!;
    void _exitCode;
    snapshot.needsYou = { ...stop, ...change };
    return /Ended [\d:]+ [AP]M(?: · \S+(?: \d+)?)?/.exec(text(renderSession({ snapshot, phaseId: stop.phaseId, connected: true, now: RUNNING_NOW, lastSeenAt: RUNNING_NOW }).body))?.[0];
  };
  expect(ended({ exitCode: 1 })).toMatch(/ · exit 1$/);
  expect(ended({ signal: "SIGKILL" })).toMatch(/ · SIGKILL$/);
});
