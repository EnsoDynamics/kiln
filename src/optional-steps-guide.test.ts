// AC-GUIDE-01: the README (installation and usage) and the command line guide each describe the
// optional implementation steps and a loop limit of 0, and say what the Enso Method needs for a
// skip request to be honored.

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string): string => readFileSync(new URL(path, import.meta.url), "utf8");
const readme = read("../README.md");
const guide = read("../docs/kiln-command-line-and-bot-control.md");

/** The text under `heading` (any level) up to the next heading of the same or a higher level. */
function section(text: string, heading: string): string {
  const match = new RegExp(`^(#+) ${heading}\\n`, "m").exec(text);
  expect(match, heading).not.toBeNull();
  const level = match![1]!.length;
  const rest = text.slice(match!.index + match![0].length);
  const end = rest.search(new RegExp(`^#{1,${level}} `, "m"));
  return (end < 0 ? rest : rest.slice(0, end)).replace(/\s+/g, " ");
}

const documents = [
  // The README's limit-of-0 sentence is in the steps section itself.
  { name: "README", steps: section(readme, "Steps you can skip"), limits: section(readme, "Steps you can skip") },
  // The guide states the limit of 0 where it documents the audit loop limits.
  { name: "command line guide", steps: section(guide, "Optional implementation steps"), limits: section(guide, "Audit loop limits") },
];

describe.each(documents)("the $name on the optional steps", ({ steps, limits }) => {
  it("names the Each implementation phase runs section and its optional steps", () => {
    expect(steps).toContain("**Each implementation phase runs**");
    for (const step of [/deliverable review/i, /test hardening/i, /refactor pass/i]) expect(steps).toMatch(step);
  });

  it("says every step is on for each PRD until turned off", () => {
    expect(steps).toMatch(/every step is on for each PRD until (you )?turn(ed)? (it )?off/i);
  });

  it("says a change applies from the next phase to start", () => {
    expect(steps).toMatch(/change made during a phase applies from the next phase to start/i);
  });

  it("says a loop limit of 0 skips that audit", () => {
    expect(limits).toMatch(/\b0,? (which )?skips that audit/);
  });

  it("names Steps the User Can Skip, its 5 December 2026 date, the implement skill and each agent's copy", () => {
    expect(steps).toMatch(/A skip request needs the section \*\*Steps the User Can Skip\*\*, added to the Enso Method on 5 December 2026, in the implement skill of each agent's copy of the method\./);
  });

  it("links the Enso Method's own update instructions", () => {
    expect(steps).toMatch(/\[Update the method\]\(https:\/\/github\.com\/EnsoDynamics\/enso-method#get-started\)/);
  });

  it("warns that an older method may run a skipped step or skip test hardening with the full suite run", () => {
    expect(steps).toMatch(/An older method may run a skipped step anyway, or skip test hardening together with the full test suite run before the commit\./);
  });
});
