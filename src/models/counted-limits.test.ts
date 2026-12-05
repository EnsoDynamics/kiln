// The page-safe counted-limits module (Kiln Accounts and Usage, Design Decisions "Which limits are
// marked, and the headline"): Cursor's model-to-pool mapping, the pool rule of `countedFor`, the
// recorded-limit rule, and that the module carries no value import a page's bundle can't load.

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { countedFor, cursorPoolOf, recordedLimit } from "./counted-limits.js";
import { cursorPoolLabel } from "../billing/cards.js";

describe("Cursor's pools", () => {
  it("maps each model Kiln knows to its pool, ignoring a parameter suffix, and any other to none", () => {
    for (const model of ["composer-2.5", "composer-2.5-fast", "composer-2.5[fast=true]"]) expect(cursorPoolOf(model), model).toBe("cursor_models");
    for (const model of ["claude-opus-4-8", "claude-opus-4.8", "claude-opus-4.8-thinking", "claude-opus-4-8-thinking[effort=high]"]) expect(cursorPoolOf(model), model).toBe("other_models");
    for (const model of ["gpt-6", "composer-2", "claude-opus-4-7", ""]) expect(cursorPoolOf(model), model).toBeUndefined();
    // The billing card's label reads the same mapping.
    expect(cursorPoolLabel("composer-2.5[fast=true]")).toBe("Cursor Models");
    expect(cursorPoolLabel("claude-opus-4.8-thinking")).toBe("Other Models");
    expect(cursorPoolLabel("gpt-6")).toBeUndefined();
  });

  it("counts a pool's limit only for a model drawing on that pool; a model in no pool draws on neither", () => {
    const cursorModels = { scope: { by: "pool" as const, name: "cursor_models" } };
    const otherModels = { scope: { by: "pool" as const, name: "other_models" } };
    expect(countedFor(cursorModels, "composer-2.5-fast")).toBe(true);
    expect(countedFor(otherModels, "composer-2.5-fast")).toBe(false);
    expect(countedFor(otherModels, "claude-opus-4.8-thinking[effort=high]")).toBe(true);
    expect(countedFor(cursorModels, "claude-opus-4-8")).toBe(false);
    expect(countedFor(cursorModels, "gpt-6")).toBe(false);
    expect(countedFor(otherModels, "gpt-6")).toBe(false);
  });
});

describe("the recorded limit", () => {
  it("is the highest percent; on a tie the one resetting latest, unknown latest; then reading order", () => {
    const soon = { label: "5-hour", percent: 97, resetsAt: "2026-12-05T15:00:00Z" };
    const later = { label: "Weekly", percent: 97, resetsAt: "2026-12-09T00:00:00Z" };
    const unknown = { label: "Monthly", percent: 97 };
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
