import { homedir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { cloneCommand, pruneWorktreesCommand, renameBranchCommand } from "./terminal-commands.js";

describe("the command that clones a repository (Kiln Start the Build Repositories AC-HOLD-03)", () => {
  it.runIf(process.platform !== "win32").each([
    [join(homedir(), "devel/acme/loyalty-api"), "git clone git@github.com:acme/loyalty-api.git ~/devel/acme/loyalty-api"],
    [join(homedir(), "acme shop/loyalty-api"), "git clone git@github.com:acme/loyalty-api.git ~/'acme shop/loyalty-api'"],
    ["/Volumes/Ada's work/loyalty-api", "git clone git@github.com:acme/loyalty-api.git '/Volumes/Ada'\\''s work/loyalty-api'"],
  ])("clones into %s", (folder, command) => {
    expect(cloneCommand("git@github.com:acme/loyalty-api.git", folder, "linux")).toBe(command);
  });
  it.runIf(process.platform !== "win32")("quotes a folder with a space, in the command that clears worktrees too", () => {
    expect(pruneWorktreesCommand(join(homedir(), "acme shop/loyalty-api"), "linux")).toBe("git -C ~/'acme shop/loyalty-api' worktree prune");
  });
  it("quotes the address and the folder for PowerShell", () => {
    expect(cloneCommand("https://github.com/acme/loyalty-api.git", "C:\\Users\\Ada\\acme shop\\loyalty-api", "win32")).toBe("git clone 'https://github.com/acme/loyalty-api.git' 'C:\\Users\\Ada\\acme shop\\loyalty-api'");
  });
});

describe("the command that renames a branch (Kiln Start the Build Repositories AC-TAKEN-02)", () => {
  const at = "4c1d9e27ab305f86d1c2e90b7f4a6538d9e01b72";
  const rename = { folder: "/work/notifications", name: "prd/returns", free: "prd/returns-old" };
  const fetch = "git fetch origin prd/returns";
  // Someone may have taken the free name since the check.
  const notHere = "! git ls-remote --exit-code . refs/heads/prd/returns-old 'refs/heads/prd/returns-old/*'";
  // An origin that cannot be reached would otherwise pass for one without the free name.
  const reached = "git ls-remote origin HEAD";
  const notOnOrigin = "! git ls-remote --exit-code origin refs/heads/prd/returns-old";
  const push = `git push --atomic --force-with-lease=prd/returns:${at} --force-with-lease=prd/returns-old: origin ${at}:refs/heads/prd/returns-old :refs/heads/prd/returns`;
  const move = "git branch -m prd/returns prd/returns-old";
  const follow = "git branch -u origin/prd/returns-old prd/returns-old";
  it.each([
    ["in the checkout", { local: true, follows: false }, [reached, notOnOrigin, move]],
    ["on origin", { local: false, originCommit: at, follows: false }, [fetch, notHere, notOnOrigin, push]],
    ["in both", { local: true, originCommit: at, follows: false }, [fetch, notHere, notOnOrigin, push, move]],
    ["in both, one following the other", { local: true, originCommit: at, follows: true }, [fetch, notHere, notOnOrigin, push, move, follow]],
    // Left alone, it would follow the branch Kiln pushes under the old name.
    ["in the checkout, following a branch origin no longer has", { local: true, follows: true }, [reached, notOnOrigin, move, "git branch --unset-upstream prd/returns-old"]],
  ])("%s", (_where, which, steps) => {
    expect(renameBranchCommand({ ...rename, ...which }, "linux")).toBe(["cd /work/notifications", ...steps].join(" && "));
  });
  it("runs each step in PowerShell only once the one before it worked, with every branch name quoted", () => {
    expect(renameBranchCommand({ ...rename, folder: "C:\\work\\acme notes", local: true, originCommit: at, follows: false }, "win32")).toBe(
      `cd 'C:\\work\\acme notes'; if ($?) { git fetch origin 'prd/returns'; if ($LASTEXITCODE -eq 0) { git ls-remote --exit-code . 'refs/heads/prd/returns-old' 'refs/heads/prd/returns-old/*'; if ($LASTEXITCODE -eq 2) { git ls-remote --exit-code origin 'refs/heads/prd/returns-old'; if ($LASTEXITCODE -eq 2) { git push --atomic '--force-with-lease=prd/returns:${at}' '--force-with-lease=prd/returns-old:' origin '${at}:refs/heads/prd/returns-old' ':refs/heads/prd/returns'; if ($LASTEXITCODE -eq 0) { git branch -m 'prd/returns' 'prd/returns-old' } } } } }`);
  });
});
