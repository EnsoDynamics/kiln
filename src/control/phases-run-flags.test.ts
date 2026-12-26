// The command line for phases side by side (Kiln Parallel Phases AC-CLI-01, "Command line"):
// `--phase` on every command that acts on one phase and on no other, the two settings flags and
// their refusals before anything is sent, and the settings line.

import { describe, expect, it } from "vitest";
import { parallelStatusText, phasesRunLine, phasesRunSettingInputs, statusStopLines } from "./client.js";
import { progressText, type ProgressRow } from "./waiver-facts.js";
import { parseCommand } from "./help.js";
import type { SavedWork } from "./private-state.js";

const ONE_PHASE = ["message", "reply", "resume", "carry-on", "start-again", "verify-and-advance", "waive-and-advance", "check-again", "take-over", "locate-repository", "logs", "handoff"];
const RUN_WIDE = ["request-pause", "cancel-pause", "continue", "exit", "cancel-exit", "stop-waiting", "merge", "reset", "start-build", "feedback", "check-for-new-phases", "continue-with-phases", "account", "command-status"];

describe("--phase", () => {
  it.each(ONE_PHASE)("%s takes --phase", (name) => {
    const extra = name === "locate-repository" ? ["acme/shop", "/tmp/shop"] : name === "message" || name === "reply" ? ["--message-from-stdin"] : [];
    const safety = ["logs", "handoff"].includes(name) ? [] : ["--command-id", "c1", "--only-if-status-matches", "t"];
    expect(parseCommand([name, "/prd", ...extra, "--phase", "3", ...safety]).flags.phase).toBe("3");
  });

  it.each(RUN_WIDE)("%s acts on the run and takes no --phase", (name) => {
    expect(() => parseCommand([name, "/prd", "--phase", "3"])).toThrow(/Unknown or duplicate flag --phase/);
  });
});

describe("kiln settings --phases-run and --at-most", () => {
  it("are changing flags the contract offers", () => {
    const { flags } = parseCommand(["settings", "/prd", "--phases-run", "in-parallel", "--at-most", "3", "--command-id", "c1", "--only-if-status-matches", "t"]);
    expect(phasesRunSettingInputs(flags)).toEqual({ phases_run: "in_parallel", at_most: 3 });
  });

  it("send the choice alone, the number alone, or One at a time", () => {
    expect(phasesRunSettingInputs({ "phases-run": "in-parallel" })).toEqual({ phases_run: "in_parallel" });
    expect(phasesRunSettingInputs({ "at-most": "2" })).toEqual({ at_most: 2 });
    expect(phasesRunSettingInputs({ "phases-run": "one-at-a-time" })).toEqual({ phases_run: "one_at_a_time" });
    expect(phasesRunSettingInputs({})).toEqual({});
  });

  it("refuse One at a time with --at-most, and any other value, before anything is sent", () => {
    expect(() => phasesRunSettingInputs({ "phases-run": "one-at-a-time", "at-most": "2" })).toThrow(/--at-most goes with --phases-run in-parallel/);
    expect(() => phasesRunSettingInputs({ "phases-run": "parallel" })).toThrow(/one-at-a-time or in-parallel/);
    expect(() => phasesRunSettingInputs({ "at-most": "1" })).toThrow(/2 or 3/);
    expect(() => phasesRunSettingInputs({ "at-most": "4" })).toThrow(/2 or 3/);
  });

  it("show the choice as the page's Settings line does", () => {
    const record = (phasesRun?: { max: 2 | 3 }) => ({ settings: phasesRun ? { phasesRun } : {} }) as unknown as SavedWork["record"];
    expect(phasesRunLine(record())).toBe("One at a time");
    expect(phasesRunLine(record({ max: 2 }))).toBe("Up to 2 at once");
    expect(phasesRunLine(record({ max: 3 }))).toBe("Up to 3 at once");
  });
});

describe("text-mode kiln status while phases run side by side (AC-CLI-01)", () => {
  it("leads with the run's state as the header says it, each phase in progress with the --phase that names it, and what each unstarted phase waits for", () => {
    const at = new Date("2026-10-17T15:50:00Z");
    expect(parallelStatusText({
      header: { label: "Needs you", subject: "Billing needs a decision", stopped_at: "2026-10-17T15:50:00Z", additions: ["up to 2 at once", "nothing new starts until it is resolved"] },
      phases_in_progress: [{ phase_id: "1", header_state: "needs_you", title: "Part 1" }, { phase_id: "2", header_state: "running", title: "Part 2" }],
      phases_waiting: [{ phase_id: "3", line: "After phase 1, which needs you" }],
    }, at)).toBe([
      `Run: Needs you · Billing needs a decision · stopped ${at.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })} · up to 2 at once · nothing new starts until it is resolved`,
      "  Phase 1 · Part 1 · needs you · --phase 1",
      "  Phase 2 · Part 2 · running · --phase 2",
      "  Phase 3 waits: After phase 1, which needs you",
    ].join("\n"));
    expect(parallelStatusText({ header: null })).toBeUndefined();
  });

  it("says a phase's launch waits on the run's billing approval, naming the phase it is pending on, in place of running", () => {
    const header = { label: "Needs you", subject: "Billing needs a decision", stopped_at: null, additions: [] };
    const held = (pending_on: string | null) => ({ reason: "billing", pending_on });
    expect(parallelStatusText({ header, phases_in_progress: [
      { phase_id: "1", header_state: "running", title: "Part 1", launch_held_by: held("2") },
      { phase_id: "2", header_state: "needs_you", title: "Part 2", launch_held_by: held("2") },
      { phase_id: "3", header_state: "running", title: "Part 3", launch_held_by: held(null) },
      { phase_id: "4", header_state: "running", title: "Part 4", launch_held_by: null },
      { phase_id: "5", header_state: "running", title: "Part 5", launch_held_by: { ...held("2"), account_unread: true } },
      { phase_id: "audit-7c1", header_state: "interrupted", title: "the delivery audit", launch_held_by: null },
    ] })!.split("\n").slice(1)).toEqual([
      "  Phase 1 · Part 1 · launch waits for the billing approval pending on phase 2 · --phase 1",
      "  Phase 2 · Part 2 · needs you · launch waits for the billing approval on this phase · --phase 2",
      "  Phase 3 · Part 3 · launch waits for the billing approval · --phase 3",
      "  Phase 4 · Part 4 · running · --phase 4",
      "  Phase 5 · Part 5 · launch waits until Kiln can check the Claude Code account · --phase 5",
      "  The delivery audit · interrupted",
    ]);
  });

  it("prints each stopped phase's own repository question under its own row", () => {
    const question = (repository: string) => ({ kind: "where", address_path: repository, label: repository, phase_file: null, searched_from: "/work", searched_to: null, checkouts: [], available: true, reason: null });
    const row = (key: string): ProgressRow => ({ key, kind: "implementation", label: `Phase ${key}`, title: `Part ${key}`, state: "needs_you", status_label: null, waived_checks: 0, waiver_id: null, counts: null, checks: null, waivers: [], warnings: [] }) as unknown as ProgressRow;
    const text = progressText("Returns", [row("1"), row("2")], undefined, statusStopLines({
      stop: { locate: [question("acme/one")] },
      phases_in_progress: [{ key: "1", stop: { locate: [question("acme/one")] } }, { key: "2", stop: { locate: [question("acme/two")] } }],
    }));
    const [, one, two] = text.split(/^Phase \d.*$/m);
    expect(one).toContain("acme/one");
    expect(one).not.toContain("acme/two");
    expect(two).toContain("acme/two");
    expect(two).not.toContain("acme/one");
  });
});
