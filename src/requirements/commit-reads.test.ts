// The cache of what each commit holds keeps every answer in use, however many a scan asks for (Kiln Home Find Your Work
// AC-FINISHED-01, AC-READING-02): a scan that loses what the last one read never settles.

import { afterEach, expect, it, vi } from "vitest";
import { cached, isCached, KEPT_UNUSED_MS, SWEEP_FROM } from "./commit-reads.js";

afterEach(() => { vi.useRealTimers(); });

it("keeps every answer in use past the sweep size, and drops those unused for an hour", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  const keys = (name: string) => Array.from({ length: SWEEP_FROM * 2 }, (_, i) => `${name}\0${i}`);
  let reads = 0;
  const scan = async (name: string) => { for (const key of keys(name)) await cached(key, async () => { reads++; return undefined; }); };
  await scan("large");
  await scan("large");
  expect(reads).toBe(SWEEP_FROM * 2);
  // Asked for again within the hour, the first scan's answers outlive those of a scan nothing repeats.
  await scan("old");
  vi.advanceTimersByTime(KEPT_UNUSED_MS - 1);
  await scan("large");
  vi.advanceTimersByTime(2);
  await scan("next");
  expect(keys("large").every(isCached)).toBe(true);
  expect(keys("old").some(isCached)).toBe(false);
});
