// The page-safe counted-limits module (Kiln Accounts and Usage, Design Decisions "Which limits are
// marked, and the headline"): Cursor's one limit, scoped to Composer, the recorded-limit rule, and that the module carries no value import a page's bundle can't load.

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CURSOR_LIMIT_LABEL, CURSOR_LIMIT_SCOPE, countedFor, recordedLimit } from "./counted-limits.js";

describe("Cursor's limit for its own models", () => {
  it("counts for Composer models only, so another provider's model run through Cursor has no counted limit", () => {
    // As Cursor's account reading holds it (`cursorAccountOf`).
    const limit = { label: CURSOR_LIMIT_LABEL, scope: CURSOR_LIMIT_SCOPE };
    for (const model of ["composer-2.5", "composer-2.5-fast", "composer-2.5[fast=true]"]) expect(countedFor(limit, model), model).toBe(true);
    for (const model of ["claude-opus-4-8[reasoning_effort=high]", "claude-opus-4-8", "gpt-6.2-sol", "grok-4.7"]) expect(countedFor(limit, model), model).toBe(false);
  });
});

describe("the recorded limit", () => {
  it("is the highest percent; on a tie the one resetting latest, unknown latest; then reading order", () => {
    const soon = { label: "5-hour", percent: 97, resetsAt: "2026-12-05T15:00:00Z" };
    const later = { label: "Weekly", percent: 97, resetsAt: "2026-12-09T00:00:00Z" };
    const unknown = { label: "Cursor models", percent: 97 };
    expect(recordedLimit([soon, later])).toBe(later);
    expect(recordedLimit([later, unknown, soon])).toBe(unknown);
    expect(recordedLimit([{ label: "A", percent: 50 }, { label: "B", percent: 50 }])?.label).toBe("A");
    expect(recordedLimit([{ label: "Unread" }, { label: "Low", percent: 3 }])?.label).toBe("Low");
    expect(recordedLimit([])).toBeUndefined();
  });
});

it("has no value import, so a page's bundle can carry it", () => {
  const source = readFileSync(new URL("./counted-limits.ts", import.meta.url), "utf8");
  const imports = [...source.matchAll(/^import\s+(type\s+)?[^;]*;/gm)];
  expect(imports.length).toBeGreaterThan(0);
  expect(imports.filter(match => !match[1]).map(match => match[0])).toEqual([]);
});
