import { render } from "svelte/server";
import { describe, expect, it } from "vitest";
import type { CompletedPlanCheck as Check } from "../../../src/engine/completed-plan-discovery.js";
import { branchOffer } from "../../../src/test-support/branch-offer-fixture.js";
import CompletedPlanCheck from "./CompletedPlanCheck.svelte";

const check = { status: "unchanged", attemptedAt: "2026-11-20T15:00:00Z", lastSuccessfulAt: "2026-11-20T15:00:00Z", errors: [] } as unknown as Check;
const words = (loading: boolean) => render(CompletedPlanCheck, { props: { check, connected: true, config: { token: "t", base: "/customer-returns" }, prdDirectory: "docs/prds/customer-returns", loading } }).body.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

describe("the check the page makes as it opens (AC-FIND-01, AC-FIND-04)", () => {
  it("reads as checking, with the earlier answer marked as earlier, until that check answers", () => {
    const during = words(true);
    expect(during).toContain("Checking for new phases");
    expect(during).toContain("Showing earlier results. The current phase count is unknown.");
    expect(during).not.toContain("No new phases found");
    const after = words(false);
    expect(after).toContain("No new phases found");
    expect(after).not.toContain("Showing earlier results.");
  });
});

describe("the offer on the branch holding later work (Kiln Pick Up Work Built by Hand AC-PICKUP-01, AC-PICKUP-06, AC-HAND-02)", () => {
  const body = (offer: Check, more: Record<string, unknown> = {}) => render(CompletedPlanCheck, { props: { check: offer, connected: true, config: { token: "t", base: "/customer-returns" }, prdDirectory: "docs/changes/customer-returns", ...more } }).body.replace(/<!--.*?-->/g, "");
  const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
  const continueButton = (html: string) => /<button[^>]*>(?=Continue with)([^<]*)/.exec(html)!;

  it("lists what is closed there, says where Kiln works and how the work ends, and names the step Continue goes on to", () => {
    const html = body(branchOffer()); const page = text(html);
    expect(page).toContain("1 phase was added to this PRD after Kiln finished it");
    expect(page).toContain("Phase 5 · Return labels · closed on feature/return-labels");
    expect(page).toContain("Delivery audit · run by hand · Dec 11 · “docs(customer-returns): delivery audit complete (whole PRD)” · Done");
    expect(html).toMatch(/<option[^>]* selected[^>]*>feature\/return-labels · 3 commits not on origin yet/);
    expect(page).toContain("feature/refund-emails · unavailable: Refund emails is running on it.");
    expect(page).toContain("A new branch from develop");
    expect(page).toContain("Kiln works on feature/return-labels as it is on this machine and pushes it to feature/return-labels on origin, including the 3 commits not on origin yet. The work ends with that branch’s pull request into develop. Nothing is merged or pushed to develop.");
    // What starting lets Kiln do is the README's (Kiln Follow Your Run UI AC-START-05).
    expect(page).not.toContain("Open its pull request into develop once the audits are done");
    expect(page).not.toMatch(/lets Kiln|Never deploy|Commit and push to/);
    expect(page).toContain("Kiln adds to feature/return-labels and never rewrites it.");
    expect(continueButton(html)[1]).toBe("Continue with the test audit");
    expect(continueButton(html)[0]).not.toContain("disabled");
    expect(page).not.toMatch(/on a new branch from|new pull request|Readiness/);
  });
  it("says the plan changed, not that nothing was found, when the branch added no phase", () => {
    const page = text(body(branchOffer({ addedSinceRun: [], countedByHand: [], changedPhases: [{ id: "4", title: "Return status emails", change: "cancelled" }], continueLabel: { kind: "step", step: "delivery_audit" } })));
    expect(page).toContain("This PRD’s phase plan changed after Kiln finished it");
    expect(page).toContain("Phase 4 · Return status emails · cancelled on feature/return-labels");
    expect(page).toContain("Continue with the delivery audit");
    expect(page).not.toContain("No new phases found");
  });
  it("keeps Continue unavailable over the PRD's uncommitted files, and shows why a press paused above it", () => {
    const problem = "docs/changes/customer-returns/phase-6-return-emails.md isn’t committed. Commit or discard it in ~/code/return-labels.";
    const blocked = body(branchOffer({ problems: [problem] }, { readiness: "blocked", problems: [problem] }));
    expect(text(blocked)).toContain(problem);
    expect(continueButton(blocked)[0]).toContain("disabled");
    const paused = body(branchOffer(), { paused: { headline: "Someone may be working on this branch", detail: "feature/return-labels moved.", caution: "Press Continue again to go on.", changed: ["branch"] } });
    expect(text(paused).indexOf("Someone may be working on this branch")).toBeLessThan(text(paused).indexOf("Continue with the test audit"));
    expect(paused).toMatch(/<select[^>]*class="[^"]*changed/);
    expect(continueButton(paused)[0]).not.toContain("disabled");
  });
  it("names an open pull request, several repositories, and early merges where the offer needs them", () => {
    const open = text(body(branchOffer({}, { branchView: { closedCount: 5, repositories: [{ name: "acme-shop", hasBranch: true, ref: "origin", pullRequest: 41 }] } })));
    expect(open).toContain("Kiln works on feature/return-labels as it is on origin, and pushes to it there.");
    expect(open).not.toContain("Open its pull request");
    const two = ["acme-shop", "acme-mail"].map(name => ({ name, identity: `acme/${name}`, path: `/work/${name}`, baseBranch: "develop", baseRevision: "1a2b3c4" }));
    const several = text(body(branchOffer({}, { repositories: two })));
    expect(several).not.toContain("In each repository, commit and push to feature/return-labels");
    expect(several).toContain("pull request in each repository it changed, into develop.");
    const targets = [{ target: { repository: "github.com/acme/acme-shop", baseBranch: "develop" }, granted: false }];
    const early = text(body(branchOffer({}, { authorization: { revision: 0, superseded: false, targets }, grantEligible: true })));
    expect(early).not.toContain("Nothing is merged or pushed to develop.");
  });
});

it("says why preparing the new phases stopped, with Retry preparation in a command's place (Kiln Follow Your Run UI AC-STOP-02)", () => {
  const acceptance = { id: "acceptance-1", completedExecutionId: "execution-1", state: "blocked", reason: "acme-shop’s worktree couldn’t be made: No space left on device.", repositories: [{ label: "acme-shop", ready: false, worktreePath: "~/w/acme-shop" }] };
  const html = render(CompletedPlanCheck, { props: { check, connected: true, config: { token: "t", base: "/customer-returns" }, prdDirectory: "docs/prds/customer-returns", acceptance } as never }).body.replace(/<!--.*?-->/g, "");
  expect(html).toContain("Preparation needs attention");
  expect(html).toContain("acme-shop’s worktree couldn’t be made: No space left on device.");
  expect(/<button[^>]*>(?=Retry preparation)/.exec(html)![0]).not.toContain("disabled");
  expect(html).not.toContain("data-command");
});

it("says what the push Continue makes first would run on, and that it is the fallback (Kiln Cursor CLI and Ordered Fallbacks AC-ROUTE-04)", () => {
  const unpushed = branchOffer({ added: [{ id: "9", title: "Lending", file: "phase-9-lending.md" }], startFrom: undefined, addedSinceRun: undefined, countedByHand: undefined, continueLabel: undefined, origin: { kind: "unpushed", revision: "a41c0d2aa", committedAt: "2026-12-12T14:10:00Z", subject: "Plan" } } as never);
  const pushModel = { state: "will_run_on" as const, choice: { agentId: "claude_code" as const, agent: "Claude Code", model: "opus", modelName: "Opus 5.5", effort: "high" }, fallback: { used: true, slot: 1, forEverything: true as const } };
  const shown = render(CompletedPlanCheck, { props: { check: unpushed, connected: true, config: { token: "t", base: "/customer-returns" }, prdDirectory: "docs/prds/customer-returns", pushModel } }).body.replace(/<!--.*?-->/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
  expect(shown).toContain("The push session Will run on Claude Code · Opus 5.5 · high Fallback 1");
});
