// What a run's pages and the home screen show of Kiln Home Status and Navigation's Phase 2, rendered
// to HTML: the header's counts (AC-NAV-03), the top line's fetch words (AC-FETCH-02, AC-FETCH-04),
// a Needs you page headed by Kiln's own failed push (AC-WHY-01), and the failing rows before the
// session's last message (AC-WHY-02). All work, the same tab and the fetch itself are proved in a
// real browser and on real repositories in src/home/home.integration.test.ts and
// src/home/home-fetch.integration.test.ts.
process.env.TZ = "America/New_York";

import { render } from "svelte/server";
import { expect, it } from "vitest";
import type { Snapshot } from "../../../src/engine/snapshot.js";
import { needsYouMessageSnapshot, RUNNING_NOW } from "../../../src/test-support/sample-snapshots.js";
import TopBar from "../components/TopBar.svelte";
import { countsText, fetchWords, unreachableWords } from "../lib/home.js";
import { workCard } from "../test-support/page-parts.js";
import { renderPage } from "../test-support/render-page.js";

const strip = (markup: string) => markup.replace(/<!--[\s\S]*?-->/g, "");
const text = (markup: string) => strip(markup).replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&#39;|&apos;/g, "'").replace(/\s+/g, " ").trim();
const needsYou = (snapshot: Snapshot) => strip(renderPage({ snapshot, now: RUNNING_NOW }).body);
const GIT_SAID = "! [remote rejected] prd/count-boxes (pre-receive hook declined)";

/** A requirements stage whose session finished and committed everything, stopped only because Kiln's push was refused. */
function refusedPush(ownStep = true): Snapshot {
  const snapshot = needsYouMessageSnapshot();
  snapshot.needsYou = {
    ...snapshot.needsYou!,
    phaseId: "req-refinement",
    finalMessage: "The PRD is refined and committed.",
    checks: [
      { name: "Everything committed", passed: true, facts: ["Nothing left to commit"] },
      { name: "Pushed", passed: false, facts: [GIT_SAID] },
    ],
    ...(ownStep ? { ownStep: { step: "push" as const, detail: GIT_SAID } } : {}),
  };
  return snapshot;
}

it("counts what needs the person and what is working, and says so when both are zero (AC-NAV-03)", () => {
  expect(countsText({ needsYou: 2, working: 2 })).toBe("2 need you · 2 working");
  expect(countsText({ needsYou: 1, working: 0 })).toBe("1 needs you");
  expect(countsText({ needsYou: 0, working: 3 })).toBe("3 working");
  expect(countsText({ needsYou: 0, working: 0 })).toBe("Nothing needs you or is working");
  const bar = (props: Record<string, unknown>) => strip(render(TopBar, { props: { connected: true, lastEventAt: 10_000, now: 12_000, build: { kind: "release" }, ...props } }).body);
  expect(bar({ counts: { needsYou: 2, working: 1 }, countsHref: "http://127.0.0.1:4790/home" })).toMatch(/<a class="counts[^"]*" href="http:\/\/127\.0\.0\.1:4790\/home" data-testid="counts">2 need you · 1 working<\/a>/);
  // A run no home screen lists shows no counts.
  expect(bar({})).not.toContain('data-testid="counts"');
});

it("says origin is being fetched, how long ago it was fetched, and each repository it couldn't reach (AC-FETCH-02, AC-FETCH-04)", () => {
  const now = new Date("2026-12-03T15:00:00Z");
  expect(fetchWords({ state: "fetching", lastFetchedAt: "2026-12-03T14:00:00Z", unreachable: [] }, now)).toBe("Fetching origin");
  expect(fetchWords({ state: "idle", lastFetchedAt: "2026-12-03T14:58:00Z", unreachable: [] }, now)).toBe("Origin fetched 2 min ago");
  expect(fetchWords({ state: "idle", unreachable: [] }, now)).toBeUndefined();
  expect(unreachableWords({ state: "idle", lastFetchedAt: "2026-12-03T14:58:00Z", unreachable: ["acme-mobile", "acme-infra"] })).toBe("Couldn't reach origin for acme-mobile, acme-infra");
  // While a fetch runs, the last one's unreachable repositories aren't named as if still current.
  expect(unreachableWords({ state: "fetching", unreachable: ["acme-mobile"] })).toBeUndefined();
});

it("heads a stage stopped only by Kiln's refused push with that step and what Git said, never the session ending early (AC-WHY-01)", () => {
  const words = text(needsYou(refusedPush()));
  expect(words).toContain(`Kiln couldn’t push the feature branch. Git said: ${GIT_SAID}`);
  expect(words).not.toContain("ended before it was done");
  expect(words).not.toContain("doesn’t try to interpret why");
  // The session's last message still shows, after the reason.
  expect(words.indexOf("Kiln couldn’t push")).toBeLessThan(words.indexOf("The PRD is refined and committed."));
  // Without the own step (a stage finished by hand), the heading is today's.
  expect(text(needsYou(refusedPush(false)))).not.toContain("Kiln couldn’t push the feature branch.");
});

it("shows what is missing before the session's last message, and no check that passed (AC-WHY-02, Kiln Follow Your Run UI AC-STOP-01)", () => {
  for (const [snapshot, lastMessage] of [[needsYouMessageSnapshot(), "the reviewer found that develop"], [refusedPush(false), "The PRD is refined and committed."]] as const) {
    const card = text(workCard(needsYou(snapshot)));
    const message = card.indexOf(lastMessage);
    expect(message).toBeGreaterThan(0);
    for (const check of snapshot.needsYou!.checks) {
      if (check.passed) expect(card).not.toContain(check.name);
      else for (const fact of check.facts) {
        expect(card).toContain(fact);
        expect(card.indexOf(fact)).toBeLessThan(message);
      }
    }
    expect(card).not.toContain("Why Kiln stopped");
  }
});
