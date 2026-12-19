import { describe, expect, it } from "vitest";
import { creditWords, wholePercent } from "./usage-figures.js";

describe("usage figures (Kiln Accounts and Usage AC-ACCT-03)", () => {
  it.each([[8.654742547425474, 8], [94.9, 94], [95, 95], [99.99, 99], [100, 100], [0.4, 0]])("reads %d%% as %d%%, never reaching a limit early", (read, shown) => {
    expect(wholePercent(read)).toBe(shown);
  });
  it.each([["58905.6489265000", "58,906"], ["50.00", "50"], ["0", "0"], ["0.4", "under 1"], ["0.9", "under 1"], ["1234567", "1,234,567"]])("shows a balance of %s as %s", (balance, shown) => {
    expect(creditWords(balance)).toBe(shown);
  });
});
