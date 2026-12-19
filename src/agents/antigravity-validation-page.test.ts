// The Antigravity CLI validation page (Kiln Antigravity CLI AC-PROOF-03): for each model, control,
// limit and way of paying AC-BILL-01 allows, it says whether support was observed live, simulated
// or not tested, with the version and platform used.

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ANTIGRAVITY_LIMITS, ANTIGRAVITY_MINIMUM } from "./antigravity-models.js";

const page = readFileSync(new URL("../../docs/release/kiln-antigravity-macos-validation.md", import.meta.url), "utf8");
/** The evidence labels the criterion names; "not observed live" only beside one of them. */
const LABELS = ["observed live", "simulated", "not tested"];

/** The text under a `### ` heading, up to the next heading. */
function section(heading: string): string {
  const start = page.indexOf(`\n### ${heading}\n`);
  expect(start, heading).toBeGreaterThanOrEqual(0);
  const rest = page.slice(start + heading.length + 6);
  return rest.slice(0, rest.search(/\n##+ /) === -1 ? undefined : rest.search(/\n##+ /));
}
/** A table's body rows, as [first cell, the rest]. */
const rows = (text: string): [string, string][] => text.split("\n").filter(line => line.startsWith("| ") && !line.startsWith("| ---"))
  .slice(1).map(line => { const cells = line.slice(2, -2).split(" | "); return [cells[0]!, cells.slice(1).join(" | ")]; });
const labels = (text: string) => [...text.matchAll(/\*\*([^*]+?)\*\*/g)].map(match => match[1]!.toLowerCase().replace(/[:.,]$/, ""));
/** The one row whose first cell matches, and its labels: at least one of the criterion's, and no other. */
function labelled(table: [string, string][], row: RegExp): string[] {
  const found = table.filter(([first]) => row.test(first));
  expect(found.map(([first]) => first), row.source).toHaveLength(1);
  const own = labels(found[0]![1]);
  expect(own.filter(label => LABELS.includes(label)), row.source).not.toEqual([]);
  expect(own.filter(label => !LABELS.includes(label) && label !== "not observed live"), row.source).toEqual([]);
  return own;
}

describe("the Antigravity CLI validation page", () => {
  it("names the version and platform it was tested on: Kiln's minimum Antigravity CLI, on macOS arm64", () => {
    expect(page).toContain(`Tested on **macOS arm64 (Darwin 25.6), Antigravity CLI \`${ANTIGRAVITY_MINIMUM}\`**`);
    // The stand-in's recordings, which the simulated rows rest on, came from the same version.
    expect(section("Running work")).toContain(`recordings of \`agy\` ${ANTIGRAVITY_MINIMUM}`);
    const platforms = section("Platforms");
    expect(platforms).toContain("macOS arm64 only.");
    expect(platforms).toMatch(/\*\*Not tested\*\* on Linux or Windows/);
  });

  it("labels each model the tested account offered", () => {
    const models = rows(section("Models"));
    for (const family of [/Gemini Neon at other efforts/, /Gemini Carbon/, /Hydrogen/, /Helium/]) labelled(models, family);
    // Only Gemini Neon · high was run live; the Claude models were not tested (PROOF-001).
    expect(labelled(models, /^Gemini Neon · high$/)).toEqual(["observed live"]);
    expect(labelled(models, /Claude Opus/)).toEqual(["not tested"]);
    expect(labelled(models, /Sonnet/)).toEqual(["not tested"]);
    // The page also says which pair of limits a non-Gemini model draws on and that the account listed no GPT model.
    expect(models.find(([first]) => /Claude Opus/.test(first))![1]).toMatch(/Claude and GPT pair of limits[\s\S]*listed no GPT model/);
  });

  it("labels each of the four limits, the threshold and a limit used up during work", () => {
    const limits = rows(section("Limits and fallbacks"));
    const four = labelled(limits, /^The four limits on the Accounts card/);
    expect(four).toContain("observed live");
    const named = limits.find(([first]) => /^The four limits/.test(first))![0];
    // Each of the four limits the Accounts card shows: both windows of each pair.
    const pairs = new Set(ANTIGRAVITY_LIMITS.map(limit => limit.label.split(" · ")[1]!));
    expect([...pairs]).toEqual(["Gemini", "Claude and GPT"]);
    for (const pair of pairs) expect(named, pair).toContain(`5-hour and weekly for ${pair}`);
    labelled(limits, /^A limit used up during work/);
    labelled(limits, /own threshold, default 95%/);
    labelled(limits, /first choice is at its threshold starts on Antigravity/);
    labelled(limits, /Antigravity first choice is at its threshold starts on another agent/);
  });

  it("labels each way of paying AC-BILL-01 allows, and the ones it doesn't", () => {
    const paying = rows(section("Ways of paying"));
    // Uses it without asking: a personal Google account, free or on any Google AI plan.
    expect(labelled(paying, /^Personal Google account on a Google AI plan, AI credits off$/)).toContain("observed live");
    // Only the Ultra account was signed in live (ACCT-001): no other way of paying reads observed live.
    for (const row of [/Google AI Pro, or on the free tier/, /^Google AI Plus, or another Google AI plan$/, /AI credits on/, /^Gemini API key$/, /^Google Cloud project$/]) expect(labelled(paying, row), row.source).not.toContain("observed live");
    // Can't use it.
    labelled(paying, /^Workspace account, Gemini Enterprise, an account Kiln can't identify, not signed in$/);
    // Every row is labelled with the criterion's labels.
    for (const [first, rest] of paying) expect(labels(rest).filter(label => !LABELS.includes(label)), first).toEqual([]);
  });

  it("labels each control: a message, Pause now and its cancellation, Pause after the activity and its cancellation, takeover, Resume and Check again", () => {
    const controls = section("Controls on live sessions");
    const [live, ...after] = controls.split("\n**Simulated only, on the stand-in:**");
    // The bullets under the observed-live line are each observed live on the tested model.
    expect(live).toMatch(/^\n?\*\*Observed live\*\* in the packaged runs below, on Gemini Neon · high/);
    const observed = live!.split("\n").filter(line => line.startsWith("- **")).map(line => /^- \*\*([^*]+)\*\*/.exec(line)![1]!);
    expect(observed).toEqual(expect.arrayContaining(["Messages.", "Pause now, cancelled, and Pause after the activity, cancelled.", "Pause now to release.", "Takeover."]));
    expect(live).toMatch(/- \*\*Takeover\.\*\*[^\n]*After it exited, Resume with a note continued the same session and conversation/);
    // Pause after the activity taking effect is the one control not seen live: it says so and says what proves it.
    expect(live).toMatch(/- \*\*Pause after the activity, taking effect\.\*\* \*\*Not observed live\*\*[^\n]*\*\*Simulated\*\*/);
    // Every control is simulated on the stand-in.
    const simulated = after.join("").split("\n")[0]!;
    for (const control of ["a message", "Pause now", "Cancel pause", "takeover", "hand-back", "Check again"]) expect(simulated, control).toContain(control);
  });
});
