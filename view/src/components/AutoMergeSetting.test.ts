// Auto merge when done as the run's settings, Start the build and the finished page draw it (Kiln After Delivery
// AC-MERGE-10, AC-MERGE-11; the Kiln Auto Merge When Done prototype). The confirmation and the saves are exercised
// in a real browser in auto-merge-browser.integration.test.ts; what the engine does in auto-merge-when-done.integration.test.ts.
import { render } from "svelte/server";
import { describe, expect, it } from "vitest";
import type { AfterDeliveryView, Snapshot } from "../../../src/engine/snapshot.js";
import type { ChoiceView } from "../../../src/engine/activity-models.js";
import { completeSnapshot, RUNNING_NOW, runningRepositoriesSnapshot, runningSnapshot } from "../../../src/test-support/sample-snapshots.js";
import Requirements from "../screens/Requirements.svelte";
import Running from "../screens/Running.svelte";
import Complete from "../screens/Complete.svelte";

const text = (markup: string) => markup.replace(/<!--[\s\S]*?-->/g, "").replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
const OPUS: ChoiceView = { agentId: "claude_code", agent: "Claude Code", model: "opus", modelName: "Opus 5.5", effort: "high" };
const SOL: ChoiceView = { agentId: "codex", agent: "Codex", model: "gpt-6.2-sol", modelName: "GPT-6.2-Sol", effort: "high" };
const MODEL_LINE = "Merge model: Claude Code · Opus 5.5 · high, falling back to Codex · GPT-6.2-Sol · high";
function auto(snapshot: Snapshot, on: boolean, canChange = true): Snapshot {
  snapshot.settings.autoMerge = canChange ? { on, canChange, mergeModel: { state: "will_run_on", choice: OPUS, choices: [{ slot: 0, choice: OPUS, standing: "used" }, { slot: 1, choice: SOL, standing: "alternative" }] } } : { on, canChange, reason: "The pull request is open, so this is fixed." };
  return snapshot;
}
const running = (snapshot: Snapshot) => render(Running, { props: { snapshot, connected: true, now: RUNNING_NOW, lastSeenAt: RUNNING_NOW } }).body;
const part = (page: string) => { const start = page.lastIndexOf("<div", page.indexOf("data-auto-merge")); return page.slice(start, page.indexOf("<details", start)); };

describe("Auto merge when done in the run's settings", () => {
  it("is a switch under Allow early merges, off with the review help, and on with the merge model and the statement's merge line", () => {
    const off = running(auto(runningSnapshot(), false));
    expect(off.indexOf("data-auto-merge")).toBeGreaterThan(off.indexOf("data-early-merges"));
    expect(off.indexOf("data-auto-merge")).toBeLessThan(off.indexOf("What Kiln does in this repository"));
    expect(part(off)).toMatch(/<input type="checkbox"[^>]*aria-label="Auto merge when done"/);
    expect(part(off)).not.toMatch(/<input type="checkbox" checked/);
    expect(text(part(off))).toBe("Auto merge when done Kiln stops at PR ready for your review. Off");
    expect(text(off)).toContain("Merges that pull request only when you press Merge with Claude Code on the finished page");

    const on = running(auto(runningSnapshot(), true));
    expect(text(part(on))).toBe(`Auto merge when done Kiln merges the pull request into develop once every phase is done. ${MODEL_LINE} On`);
    expect(text(on)).toContain("Merges that pull request as soon as it opens, with the merge model; a critical finding holds it");
    // With several repositories, each pull request goes into its own base branch.
    const several = running(auto(runningRepositoriesSnapshot(), true));
    expect(text(part(several))).toContain("Kiln merges each pull request into its base branch once every phase is done.");
    expect(text(several)).toContain("Merges those pull requests as soon as they open, with the merge model; a critical finding holds them");
  });

  it("is fixed, with why, once the pull request is open (MERGE-004)", () => {
    const fixed = part(running(auto(runningSnapshot(), true, false)));
    expect(fixed).toMatch(/<input type="checkbox" checked[^>]* disabled/);
    expect(text(fixed)).toContain("The pull request is open, so this is fixed.");
  });

  it("is drawn nowhere when the snapshot has no Auto merge when done", () => {
    expect(running(runningSnapshot())).not.toContain("data-auto-merge");
  });
});

describe("Auto merge when done on Start the build", () => {
  const finalReview = (on: boolean): Snapshot => {
    const base = runningSnapshot();
    return auto({ ...base, feature: { ...base.feature, state: "final_review" }, requirements: {
      origin: { kind: "prd", path: "docs/changes/return-labels", title: "Return labels", files: ["docs/changes/return-labels/return-labels-prd.md"], commit: "b".repeat(40), committedAt: "2026-11-27T14:05:00Z" },
      plan: { status: "none", agent: "Claude Code", canReadAgain: true }, rows: [{ key: "build", title: "Build", state: "planned" }], feedback: [],
      review: { kind: "final", file: "docs/changes/return-labels/return-labels-stakeholder-review.html", readySince: "2026-11-27T15:00:00Z", openAssumptions: 0, freshSessionCommand: "claude" }, build: { refinementConfirmation: "not_needed" },
    } }, on);
  };
  const page = (snapshot: Snapshot) => render(Requirements, { props: { snapshot, config: { token: "t", base: "" }, connected: true, now: RUNNING_NOW } }).body;

  it("is a plain checkbox under Allow early merges, above the button, and says where the build ends", () => {
    const off = page(finalReview(false));
    const box = off.indexOf("data-auto-merge");
    expect(box).toBeGreaterThan(off.indexOf("data-early-merges"));
    expect(box).toBeLessThan(off.indexOf("Start the build</button>"));
    expect(text(off.slice(off.lastIndexOf("<div", box), off.indexOf("Start the build</button>") + 15))).toBe("Auto merge when done Kiln stops at PR ready for your review. Off Start the build");
    expect(text(off)).toContain("The build carries on from it and opens one PR into develop .");
    const on = text(page(finalReview(true)));
    expect(on).toContain(`Auto merge when done Kiln merges the pull request into develop once every phase is done. ${MODEL_LINE} On Start the build`);
    expect(on).toContain("The build carries on from it and opens one PR into develop , merged by Kiln once every phase is done.");
  });
});

describe("Auto merge when done on the finished page (AC-MERGE-11)", () => {
  const NOTE = "Merge with Claude Code starts one more session in this PRD’s worktree.";
  function finished(after: Partial<AfterDeliveryView>, merged = false): Snapshot {
    const snapshot = completeSnapshot();
    snapshot.afterDelivery = { pullRequests: [merged ? { repository: "acme-shop", number: 218, state: "merged", mergedAt: "2026-10-17T19:19:00Z", mergeCommit: "8e41c0d9aa", readAt: "2026-10-17T19:20:00Z" } : { repository: "acme-shop", number: 218, state: "open", readAt: "2026-10-17T19:00:00Z" }], waiting: !merged, offer: merged ? { kind: "all_merged", available: false } : { kind: "offered", available: true, note: NOTE }, ...after };
    return snapshot;
  }
  const page = (snapshot: Snapshot) => text(render(Complete, { props: { snapshot, connected: true, now: RUNNING_NOW, lastSeenAt: undefined, config: { token: "t", base: "/customer-returns" } } }).body);

  it("says Kiln started the merge session itself, and when", () => {
    const words = page(finished({ autoMerge: { at: "2026-10-17T19:02:00Z", outcome: "started" }, merge: { state: "running", via: "auto", startedAt: "2026-10-17T19:02:00Z", pullRequests: [{ repository: "acme-shop", number: 218 }], folder: "~/w" } }));
    expect(words).toMatch(/Auto merge when done is on, so Kiln started the merge session at \d{1,2}:02 [AP]M\. Merge session Claude Code/);
    // A pressed merge says nothing of the kind.
    expect(page(finished({ merge: { state: "running", via: "browser", startedAt: "2026-10-17T19:02:00Z", pullRequests: [{ repository: "acme-shop", number: 218 }], folder: "~/w" } }))).not.toContain("Auto merge when done");
  });

  it("says Kiln merged it because the setting was on, with the model it ran on", () => {
    const snapshot = finished({ autoMerge: { at: "2026-10-17T19:02:00Z", outcome: "started" }, merge: { state: "done", via: "auto", summary: "Merged #218.", pullRequests: [{ repository: "acme-shop", number: 218 }], folder: "~/w" } }, true);
    snapshot.phases.push({ id: "merge", kind: "merge", title: "Merge", state: "done", model: { state: "ran_on", choice: OPUS } } as Snapshot["phases"][number]);
    expect(page(snapshot)).toContain("Kiln merged it when the build finished, because Auto merge when done was on. It ran on Claude Code · Opus 5.5 · high.");
  });

  it("holds for a critical finding, and keeps a refusal's reason, above Merge with {agent}", () => {
    const held = page(finished({ autoMerge: { at: "2026-10-17T19:02:00Z", outcome: "held" } }));
    expect(held).toContain("Not merged automatically. Auto merge when done is on, but Kiln holds the merge when the final audits report a critical finding. Read it in For you ; merge when you’re satisfied. Merge with Claude Code");
    const refused = page(finished({ autoMerge: { at: "2026-10-17T19:02:00Z", outcome: "refused", reason: "GitHub couldn't be read." } }));
    expect(refused).toContain("Not merged automatically. Kiln couldn’t start the merge session: GitHub couldn't be read. Merge with Claude Code");
    expect(page(finished({}))).not.toContain("Not merged automatically");
  });
});
