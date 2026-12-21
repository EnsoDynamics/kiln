import { mkdirSync, mkdtempSync, realpathSync, rmdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it, vi } from "vitest";
import { realPathOfNearestAncestor } from "./worktree-setup.js";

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
