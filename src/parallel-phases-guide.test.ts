// Kiln Parallel Phases AC-GUIDE-01: the README (installation and usage) and the command line guide
// each describe running phases in parallel, between them covering everything the criterion lists.

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string): string => readFileSync(new URL(path, import.meta.url), "utf8");

/** The text under `heading` (any level) up to the next heading of the same or a higher level. */
function section(text: string, heading: string): string {
  const match = new RegExp(`^(#+) ${heading}\\n`, "m").exec(text);
  expect(match, heading).not.toBeNull();
  const level = match![1]!.length;
  const rest = text.slice(match!.index + match![0].length);
  const end = rest.search(new RegExp(`^#{1,${level}} `, "m"));
  return (end < 0 ? rest : rest.slice(0, end)).replace(/\s+/g, " ");
}

const readme = section(read("../README.md"), "Phases in parallel");
const guide = section(read("../docs/kiln-command-line-and-bot-control.md"), "Phases in parallel");

describe.each([{ name: "README", text: readme }, { name: "command line guide", text: guide }])("the $name on phases in parallel", ({ text }) => {
  it("names the choice and the number", () => {
    expect(text).toMatch(/One at a time/);
    expect(text).toContain("**How many phases to build at once**");
    expect(text).toMatch(/Up to 2 at once/);
    expect(text).toMatch(/Up to 3 at once/);
    expect(text).toMatch(/Up to 3 at once|2\|3/);
  });

  it("says what the estimate shows, and that parallel uses more tokens", () => {
    expect(text).toMatch(/estimate/i);
    expect(text).toMatch(/more tokens/i);
  });

  it("says which work runs alone and the worktrees each parallel phase gets, and when they are removed", () => {
    expect(text).toMatch(/runs? alone/i);
    expect(text).toMatch(/worktrees?/i);
    expect(text).toMatch(/removes? that worktree|when they are removed/);
  });

  it("says how an account's threshold comes down", () => {
    expect(text).toMatch(/threshold comes down 5 points for each other phase/);
  });

  it("says what the other phases do when one stops or is paused", () => {
    expect(text).toMatch(/what the other phases do when one stops or is paused|only the phases that wait for it are held/);
  });

  it("says a plan split before the method's dependency rules of 15 December 2026 may leave a dependency unlisted, and phase-split re-checks it", () => {
    expect(text).toMatch(/split before (the Enso Method's dependency rules of )?15 December 2026|split before then/);
    expect(text).toMatch(/may leave a dependency unlisted/);
    expect(text).toMatch(/phase-split .*re-check its lists before choosing more than one at once/);
  });
});

describe("the README says each thing the guide points to it for", () => {
  it("what the estimate shows, how much more tokens cost, when worktrees go, and what the other phases do when one stops or is paused", () => {
    expect(readme).toMatch(/how much time it saves and how many more tokens it uses on this plan, and a diagram shows which phases would run together/);
    expect(readme).toMatch(/up to about 2% more for each phase that merges back after another/);
    expect(readme).toMatch(/removes that worktree and branch once its work is in the feature branch on origin/);
    expect(readme).toMatch(/the other phases carry on and merge back, and only the phases that wait for it are held/);
    expect(readme).toMatch(/\*\*Pause now\*\* pauses every running phase/);
    expect(readme).toMatch(/\*\*Resume them all\*\* goes on with every phase the pause stopped/);
  });
});

describe("how a command names a phase and sets the choice", () => {
  it("the guide documents --phase, phase_required and each phase's own token", () => {
    expect(guide).toContain("`--phase <id>`");
    expect(guide).toContain("`phase_required`");
    expect(guide).toMatch(/that phase's own `status_token`/);
    for (const command of ["message", "reply", "resume", "carry-on", "start-again", "verify-and-advance", "waive-and-advance", "check-again", "take-over", "locate-repository"]) expect(guide).toContain(`\`${command}\``);
    expect(guide).toMatch(/`kiln logs --phase <id>` and `kiln handoff --phase <id>`/);
  });

  it("the guide documents the settings flags and that they work at a requirements run's final review, before kiln start-build", () => {
    expect(guide).toContain("`--phases-run in-parallel`");
    expect(guide).toContain("`--at-most 2|3`");
    expect(guide).toMatch(/final review included, so a build started from a terminal with `kiln start-build` runs as chosen/);
  });

  it("the README points to --phase and to setting the choice at the final review", () => {
    const terminal = section(read("../README.md"), "Driving Kiln from the terminal or a bot");
    expect(terminal).toContain("`--phase <id>`");
    expect(terminal).toMatch(/`kiln settings --phases-run in-parallel --at-most 3` sets how many phases to build at once, at a requirements run's final review too, before `kiln start-build`/);
  });
});
