import { describe, expect, it } from "vitest";
import { documentsFoundRepositoriesSnapshot, documentsFoundSnapshot } from "../../../src/test-support/sample-snapshots.js";
import { planRows } from "./documents-found.js";

describe("what Documents found says it found (AC-START-04)", () => {
  it("lists every phase in plan order, a split phase's children nested under it", () => {
    const rows = planRows(documentsFoundSnapshot().documents!.plan!.phases);
    expect(rows.map((row) => [row.id, row.title, row.splitNote, row.children.map((child) => child.id)])).toEqual([
      ["1", "Return intake", undefined, []],
      ["2", "Refund routing", "split into 2a and 2b", ["2a", "2b"]],
      ["3", "Returns dashboard", undefined, []],
      ["4", "Restock check-in", undefined, []],
    ]);
  });
});

describe("Documents found across repositories (multi-repo AC-REPO-03)", () => {
  it("keeps each phase's repositories with its row", () => {
    const rows = planRows(documentsFoundRepositoriesSnapshot().documents!.plan!.phases);
    expect(rows.map((row) => [row.id, row.repositories, row.children.map((child) => child.repositories)])).toEqual([
      ["1", ["returns-api"], []],
      ["2", ["returns-api"], [["returns-api"], ["returns-api", "storefront"]]],
      ["3", ["storefront"], []],
      ["4", ["returns-api"], []],
    ]);
  });
});
