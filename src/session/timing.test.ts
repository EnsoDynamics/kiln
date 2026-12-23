import { describe, expect, it } from "vitest";
import { runTiming, usageWaitMs } from "./timing.js";

const at = (hours: number) => new Date(Date.UTC(2026, 9, 24) + hours * 3_600_000).toISOString();
const hour = 3_600_000;

describe("running and waiting time", () => {
  it("excludes an overnight stop from running time after resume", () => {
    const timing = runTiming([{ startedAt: at(0), endedAt: at(2) }, { startedAt: at(11) }], at(0), at(11.5), "running");
    expect(timing.runningMs).toBe(2.5 * hour);
    expect(timing.waitingMs).toBe(9 * hour);
    expect(timing.advancing).toBe("running");
  });

  it("counts waiting while stopped and fixes both totals once complete", () => {
    const runs = [{ startedAt: at(0), endedAt: at(2) }];
    expect(runTiming(runs, at(0), at(3), "waiting")).toEqual({ runningMs: 2 * hour, waitingMs: hour, asOf: at(3), advancing: "waiting" });
    expect(runTiming(runs, at(0), at(3))).toEqual({ runningMs: 2 * hour, waitingMs: hour, asOf: at(3) });
  });

  it("caps a sleeping run at interruption, ignores zero-length failed starts and unions overlapping intervals", () => {
    const timing = runTiming([
      { startedAt: at(0), endedAt: at(10), interruptedAt: at(2) },
      { startedAt: at(11), endedAt: at(11) },
      { startedAt: at(12), endedAt: at(14) },
      { startedAt: at(13), endedAt: at(15) },
    ], at(0), at(16));
    expect(timing.runningMs).toBe(5 * hour);
    expect(timing.waitingMs).toBe(11 * hour);
  });
});

describe("time waited for usage (Kiln Follow Your Run UI AC-SESSION-01)", () => {
  const refused = { at: at(2), text: "limit" } as never;
  it("is only what follows a run a usage limit refused, never a wait for the person", () => {
    const first = { startedAt: at(0), endedAt: at(2), limitRefusal: refused };
    const later = [{ startedAt: at(5), endedAt: at(6) }, { startedAt: at(9), endedAt: at(10) }];
    expect(usageWaitMs([{ ...first, waited: {} }, ...later], at(12), false)).toBe(3 * hour);
    expect(usageWaitMs(later, at(12), false)).toBe(0);
    // Refused, and stopped for the person instead of waiting: none of it, resumed or not.
    expect(usageWaitMs([first, { ...later[0]!, cause: "person_resume" }], at(12), false)).toBe(0);
    // Waited an hour, then became a stop for the person.
    expect(usageWaitMs([{ ...first, waited: { until: at(3) } }, later[0]!], at(12), false)).toBe(hour);
    expect(usageWaitMs([{ ...first, waited: { until: at(3) } }], at(12), false)).toBe(hour);
    // Saved by an earlier Kiln, which resumed it by itself.
    expect(usageWaitMs([first, { ...later[0]!, cause: "limit_resume" }], at(12), false)).toBe(3 * hour);
  });
  it("grows while the work still waits for the limit, and not once it stopped for the person", () => {
    const runs = [{ startedAt: at(0), endedAt: at(2), limitRefusal: refused }];
    expect([usageWaitMs(runs, at(6), true), usageWaitMs(runs, at(6), false)]).toEqual([4 * hour, 0]);
  });
});
