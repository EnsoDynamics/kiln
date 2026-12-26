// What the card of work at a usage limit says (usage-limit recovery AC-LIMIT-01 to 03, AC-AUTO-05;
// Kiln Follow Your Run UI AC-STOP-04): its wait, with a countdown from the view's own clock, and its
// stop, when Kiln isn't waiting the limit out.
process.env.TZ = "America/New_York";

import { describe, expect, it } from "vitest";
import type { LimitView } from "../../../src/engine/snapshot.js";
import type { UsageWaitView } from "../../../src/engine/work-cards.js";
import { limitStopCopy, waitWords } from "./usage-limit.js";

const at = (iso: string) => new Date(iso);
const now = at("2026-10-26T18:06:00Z");
const scheduled: LimitView = { label: "5-hour window", resetPassed: false, resetsAt: "2026-10-26T19:00:00Z", automaticResume: { label: "5-hour window", at: "2026-10-26T19:01:00Z" } };
const wait = (limit: LimitView, options: Partial<{ agent: string; moved: true; heldBy: NonNullable<UsageWaitView["heldBy"]>; now: Date; automatic: boolean; checking: boolean }> = {}) =>
  waitWords({ agent: options.agent ?? "Claude Code", limit, ...(options.moved ? { moved: options.moved } : {}), since: "2026-10-26T18:00:00Z", resumeNow: !options.heldBy, ...(options.heldBy ? { heldBy: options.heldBy } : {}) }, { now: options.now ?? now, automatic: options.automatic ?? true, checking: options.checking ?? false });

describe("work waiting for usage", () => {
  it("names the limit, and counts down to when it carries on by itself", () => {
    expect(wait(scheduled)).toEqual({ limit: "Claude Code’s 5-hour usage limit is used up.", then: "It carries on by itself at 3:00 PM, in 54m, when the limit resets." });
    expect(wait(scheduled, { now: at("2026-10-26T18:59:00Z") }).then).toBe("It carries on by itself at 3:00 PM, in 1m, when the limit resets.");
  });

  it("waits for the weekly limit that still holds the account after the one that stopped it", () => {
    expect(wait({ ...scheduled, automaticResume: { label: "Weekly", at: "2026-10-28T20:01:00Z" } }).then).toBe("It carries on by itself Wed 4:01 PM, in 2d 1h, when the weekly usage limit resets.");
  });

  it("says it is checking once the reset has passed, and what still holds the account", () => {
    expect(wait(scheduled, { now: at("2026-10-26T19:01:00Z") }).then).toBe("Checking usage availability… It carries on by itself once usage is available and its checks pass.");
    expect(wait({ ...scheduled, blockingLimit: { label: "Weekly", resetsAt: "2026-10-28T20:00:00Z" } }, { now: at("2026-10-26T19:01:00Z") }).then).toContain("The weekly usage limit is at 100% until Wed 4:00 PM.");
    expect(wait(scheduled, { checking: true }).then).toBe("Kiln is checking the saved work before it carries on.");
  });

  it("never invents a countdown for a reset nobody knows", () => {
    const unknown: LimitView = { label: "A usage limit", resetPassed: false };
    expect(wait({ ...unknown, agentId: "codex" }, { agent: "Codex" })).toEqual({ limit: "A Codex usage limit is used up.", then: "It carries on by itself once Codex has usage left. When it resets isn’t known." });
    expect(wait(unknown, { agent: "Antigravity" })).toEqual({ limit: "An Antigravity usage limit is used up.", then: "It carries on by itself once Antigravity has usage left. When it resets isn’t known, so Kiln keeps checking." });
    // Work moved to another agent since waits for that one, whose own reset a reading gives, once there is one.
    expect(wait({ ...scheduled, agentId: "codex" }, { agent: "Codex", moved: true })).toEqual({ limit: "This now runs on Codex. Codex’s 5-hour usage limit is used up.", then: "It carries on by itself at 3:00 PM, in 54m, when the limit resets." });
    expect(wait({ ...unknown, agentId: "codex" }, { agent: "Codex", moved: true })).toEqual({ limit: "This now runs on Codex, which has no usage left.", then: "It carries on by itself once Codex has usage left. When it resets isn’t known." });
  });

  it("asks for Resume now where carrying on by itself is turned off", () => {
    expect(wait(scheduled, { automatic: false }).then).toBe("Resets at 3:00 PM, in 54m. Carrying on by itself is turned off, so press Resume now when you are ready.");
  });

  it("says what holds its automatic resume, whatever holds it", () => {
    expect(wait(scheduled, { heldBy: "pause" }).then).toBe("It resets at 3:00 PM. Resuming the run starts its wait again.");
    expect(wait(scheduled, { heldBy: "restart" }).then).toBe("It resets at 3:00 PM. Resume Kiln starts its wait again.");
    expect(wait({ label: "A usage limit", resetPassed: false }, { heldBy: "billing" }).then).toBe("It goes on once you have decided about billing.");
    expect(wait(scheduled, { heldBy: "account" }).then).toBe("It resets at 3:00 PM. It goes on once Kiln can check your Claude Code account.");
    expect(wait(scheduled, { heldBy: "preflight" }).then).toBe("It resets at 3:00 PM. It goes on once the preflight is done.");
    expect(wait(scheduled, { heldBy: "exit" }).then).toBe("It resets at 3:00 PM. Kiln exits after the current step, so it goes on once you keep Kiln open or open it again.");
  });
});

describe("work stopped at a usage limit", () => {
  it("gives what the agent reported, the reset with its countdown, and an automatic resume the limit refused again", () => {
    expect(limitStopCopy({ ...scheduled, refusedAgainAt: "2026-10-26T18:01:00Z" }, now, "Claude Code")).toEqual({
      reported: "Claude Code reported that this account’s 5-hour usage limit is used up.",
      reset: "Resets at 3:00 PM, in 54m.",
      refusedAgain: "Kiln resumed by itself at 2:01 PM and the limit refused it again.",
    });
    expect(limitStopCopy({ ...scheduled, resetPassed: true }, now, "Claude Code").reset).toBe("Reset at 3:00 PM.");
  });

  it("has no reset line when nobody said when, and gives Codex’s own reason for not waiting", () => {
    expect(limitStopCopy({ label: "A usage limit", resetPassed: false }, now, "Cursor CLI")).toEqual({ reported: "Cursor CLI reported that a usage limit on this account is used up." });
    const codex: LimitView = { ...scheduled, agentId: "codex", recovery: { state: "blocked", reason: "Codex says this account can’t start another turn yet." } };
    expect(limitStopCopy(codex, now, "Codex").reported).toBe("Codex reported that this account’s 5-hour usage limit is used up. Codex says this account can’t start another turn yet.");
  });
});
