// Allow early merges as the run's settings and the requirements' Start the build draw it (Kiln Development
// Deployments AC-PERMIT-01, AC-PERMIT-04, AUTH-003; the Kiln Run Settings and Early Merges prototype). The
// confirmation and the saves are exercised in a real browser in early-merges-browser.integration.test.ts.
import { render } from "svelte/server";
import { describe, expect, it } from "vitest";
import type { Snapshot } from "../../../src/engine/snapshot.js";
import { RUNNING_NOW, runningRepositoriesSnapshot, runningSnapshot } from "../../../src/test-support/sample-snapshots.js";
import Requirements from "../screens/Requirements.svelte";
import Running from "../screens/Running.svelte";

const text = (markup: string) => markup.replace(/<!--[\s\S]*?-->/g, "").replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
const running = (snapshot: Snapshot) => render(Running, { props: { snapshot, connected: true, now: RUNNING_NOW, lastSeenAt: RUNNING_NOW } }).body;
const early = (snapshot: Snapshot, change: Partial<NonNullable<Snapshot["settings"]["earlyMerges"]>>) => { snapshot.settings.earlyMerges = { ...snapshot.settings.earlyMerges!, ...change }; return snapshot; };
const section = (page: string) => { const start = page.indexOf("data-early-merges"); return page.slice(start, page.indexOf("</details>", start)); };

describe("Allow early merges in the run's settings", () => {
  it("is an unticked switch, off, with the statement collapsed under it and no confirmation until it is switched on", () => {
    const page = running(runningRepositoriesSnapshot());
    const part = section(page);
    expect(part).toMatch(/<input type="checkbox"[^>]*aria-label="Allow early merges"/);
    expect(part).not.toMatch(/<input type="checkbox" checked/);
    expect(part).not.toContain("alertdialog");
    expect(part).toMatch(/<details class="does[^"]*">/);
    expect(part).not.toMatch(/<details[^>]* open/);
    expect(text(part)).toContain("What Kiln does in each repository");
    // With one repository, the list names no PRD's repository and no added repositories.
    expect(text(section(running(runningSnapshot())))).toContain("What Kiln does in this repository Commits and pushes to the feature branch after every phase Opens one pull request into the base branch once every phase closes Merges that pull request only when you press Merge with Claude Code on the finished page Pushes this PRD’s documents to its base only when you press Continue there Never deploys or touches other branches");
  });

  it("says when a change waits for the next session, either way", () => {
    expect(text(section(running(early(runningSnapshot(), { on: true, pending: true }))))).toContain("Starts with the next session.");
    const off = runningSnapshot();
    early(off, { on: false, pending: true, covered: off.settings.earlyMerges!.targets });
    expect(text(section(running(off)))).toContain("Off from the next session. Merges already made stay merged.");
  });

  it("names a repository added after it was switched on as not covered (AUTH-003)", () => {
    const snapshot = runningRepositoriesSnapshot();
    const targets = snapshot.settings.earlyMerges!.targets;
    early(snapshot, { on: true, covered: targets.filter(one => one.label !== "notifications") });
    const words = text(section(running(snapshot)));
    expect(words).toContain("notifications into main isn’t covered. Switch off and on again to cover it.");
    expect(words.match(/isn’t covered/g)).toHaveLength(1);
    early(snapshot, { covered: targets });
    expect(text(section(running(snapshot)))).not.toContain("isn’t covered");
  });

  it("isn't drawn before Start, where Documents found asks instead", () => {
    const snapshot = runningSnapshot(); delete snapshot.settings.earlyMerges;
    expect(running(snapshot)).not.toContain("data-early-merges");
  });
});

describe("Allow early merges beside the requirements' Start the build (AC-PERMIT-01)", () => {
  const finalReview = (on: boolean): Snapshot => {
    const base = runningSnapshot();
    return early({ ...base, feature: { ...base.feature, state: "final_review" }, requirements: {
      origin: { kind: "prd", path: "docs/changes/return-labels", title: "Return labels", files: ["docs/changes/return-labels/return-labels-prd.md"], commit: "b".repeat(40), committedAt: "2026-11-27T14:05:00Z" },
      plan: { status: "none", agent: "Claude Code", canReadAgain: true }, rows: [{ key: "build", title: "Build", state: "planned" }], feedback: [],
      review: { kind: "final", file: "docs/changes/return-labels/return-labels-stakeholder-review.html", readySince: "2026-11-27T15:00:00Z", openAssumptions: 0, freshSessionCommand: "claude" }, build: { refinementConfirmation: "not_needed" },
    } }, { on });
  };
  const page = (snapshot: Snapshot) => render(Requirements, { props: { snapshot, config: { token: "t", base: "" }, connected: true, now: RUNNING_NOW } }).body;

  it("is a plain checkbox just above the button, and, on, names each repository's base and that CI/CD may deploy", () => {
    const off = page(finalReview(false));
    const choice = off.indexOf("data-early-merges");
    expect(choice).toBeGreaterThan(off.indexOf("How Kiln will deliver it"));
    expect(choice).toBeLessThan(off.indexOf("Start the build</button>"));
    expect(text(off.slice(off.lastIndexOf("<div", choice), off.indexOf("Start the build</button>") + 15))).toBe("Allow early merges Kiln keeps all work on the feature branch for review. Off Start the build");
    expect(text(off)).toContain("The build carries on from it and opens one PR into develop .");
    const on = text(page(finalReview(true)));
    expect(on).toContain("Allow early merges Kiln may merge into each base branch when a phase needs a deployment to check its work. On Covers each repository’s base branch: acme-shop into develop Their CI/CD may deploy as soon as a merge lands.");
    expect(on).toContain("The build carries on from it and merges early where a phase needs a deployment, then opens a PR for the rest into develop .");
    expect(on).not.toContain("What Kiln does in");
  });
});
