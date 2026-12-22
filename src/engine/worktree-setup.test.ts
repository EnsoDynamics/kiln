import { mkdirSync, mkdtempSync, realpathSync, rmdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it, vi } from "vitest";
import { nextFreeName, realPathOfNearestAncestor } from "./worktree-setup.js";

const takenOf = (names: string[]) => async (name: string) => names.includes(name);

// The next free feature branch name (Kiln Requirements Stages AC-BEGIN-06; technical design,
// "Branch and worktree"): a small suffix is counted on from, any other name gets "-2".
it("appends the first free numeric suffix, counting on only from a small one", async () => {
  expect(await nextFreeName("feature/gift-cards", takenOf([]))).toBe("feature/gift-cards-2");
  expect(await nextFreeName("feature/gift-cards", takenOf(["feature/gift-cards-2", "feature/gift-cards-3"]))).toBe("feature/gift-cards-4");
  expect(await nextFreeName("feature/gift-cards-2", takenOf([]))).toBe("feature/gift-cards-3");
  expect(await nextFreeName("feature/gift-cards-99", takenOf([]))).toBe("feature/gift-cards-100");
  // A ticket or year number is part of the name, never a count.
  expect(await nextFreeName("feature/aug-3569", takenOf([]))).toBe("feature/aug-3569-2");
  expect(await nextFreeName("feature/q4-2025", takenOf([]))).toBe("feature/q4-2025-2");
  expect(await nextFreeName("feature/phase-1", takenOf([]))).toBe("feature/phase-1-2");
});

it("resolves a listed worktree even when a finished phase removes it during lookup", () => {
  const root = mkdtempSync(join(tmpdir(), "kiln-worktree-"));
  const phase = join(root, "phase-1");
  const checkout = join(phase, "shop");
  const native = realpathSync.native;
  const expected = join(native(root), "phase-1", "shop");
  mkdirSync(checkout, { recursive: true });
  // Put the other phase's real cleanup exactly at the lookup, after Git listed the checkout.
  const lookup = vi.spyOn(realpathSync, "native").mockImplementationOnce(() => {
    rmdirSync(checkout);
    rmdirSync(phase);
    return native(checkout);
  });
  try {
    expect(realPathOfNearestAncestor(checkout)).toBe(expected);
    expect(lookup).toHaveBeenCalledWith(checkout);
  } finally {
    lookup.mockRestore();
    rmSync(root, { recursive: true });
  }
});
