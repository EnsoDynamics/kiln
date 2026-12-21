#!/usr/bin/env bash
# Exploration (Kiln Parallel Phases, design refinement Q29/Q45/Q47): which of Kiln's own git writes on a PRD's
# repository collide when another git process holds a lock, and how git reports it. Covers: `merge --ff-only`
# in the PRD's worktree while that worktree's index.lock is held; the same while another worktree's index.lock
# is held; `worktree add -b` and `worktree remove` beside a held index.lock elsewhere; `branch -d` while
# packed-refs.lock is held (git's own core.packedRefsTimeout); a ref lock on the feature branch; and what an
# unforced `worktree remove` does with untracked, ignored and stray files. Read-only toward real repositories:
# works only in a fresh temporary folder it creates and removes.
set -uo pipefail
root=$(mktemp -d)
trap 'rm -rf "$root"' EXIT
c() { git -c user.name=t -c user.email=t@t "$@"; }
git init -q --bare "$root/origin.git"
git clone -q "$root/origin.git" "$root/main" 2>/dev/null
cd "$root/main"
c commit -q --allow-empty -m base && git push -q origin HEAD:main
git worktree add -q -b feature "$root/prd" main
cd "$root/prd" && git push -q -u origin feature
git worktree add -q -b wt/p1 "$root/ws1/repo" feature
cd "$root/ws1/repo" && c commit -q --allow-empty -m p1 && git push -q origin HEAD:feature
prdgit=$(git -C "$root/prd" rev-parse --git-dir)
common=$(git -C "$root/prd" rev-parse --git-common-dir)
target=$(git -C "$root/main" rev-parse origin/feature 2>/dev/null || git -C "$root/ws1/repo" rev-parse HEAD)

echo "1. ff-only in PRD worktree while ITS index.lock is held:"
touch "$prdgit/index.lock"
git -C "$root/prd" merge --ff-only -q "$target"; echo "   exit $?"
rm "$prdgit/index.lock"

echo "2. ff-only in PRD worktree while ws1's index.lock is held:"
touch "$(git -C "$root/ws1/repo" rev-parse --git-dir)/index.lock"
git -C "$root/prd" merge --ff-only -q "$target"; echo "   exit $?"

echo "3. worktree add -b beside that held lock:"
git -C "$root/prd" worktree add -q -b wt/p2 "$root/ws2/repo" feature; echo "   exit $?"
echo "4. worktree remove of ws2 beside that held lock:"
git -C "$root/prd" worktree remove "$root/ws2/repo"; echo "   exit $?"
rm "$(git -C "$root/ws1/repo" rev-parse --git-dir)/index.lock"

echo "5. branch -d while packed-refs.lock is held (timed):"
touch "$common/packed-refs.lock"
s=$(date +%s)
git -C "$root/prd" branch -d wt/p2; echo "   exit $? after $(( $(date +%s) - s ))s"
echo "5b. same, lock released 0.5 s in:"
touch "$common/packed-refs.lock"; (sleep 0.5; rm -f "$common/packed-refs.lock") &
git -C "$root/prd" branch -d wt/p2; echo "   exit $?"; wait

echo "6. ff-only while refs/heads/feature.lock is held:"
c -C "$root/ws1/repo" commit -q --allow-empty -m p1b && git -C "$root/ws1/repo" push -q origin HEAD:feature
touch "$common/refs/heads/feature.lock"
git -C "$root/prd" merge --ff-only -q "$(git -C "$root/ws1/repo" rev-parse HEAD)"; echo "   exit $?"
rm "$common/refs/heads/feature.lock"

echo "7. worktree remove while the removed worktree's own index.lock is held:"
git -C "$root/prd" worktree add -q -b wt/p3 "$root/ws3/repo" feature
touch "$(git -C "$root/ws3/repo" rev-parse --git-dir)/index.lock"
git -C "$root/prd" worktree remove "$root/ws3/repo"; echo "   exit $?"
rm -f "$(git -C "$root/ws3/repo" rev-parse --git-dir)/index.lock"

echo "8. unforced worktree remove: untracked file / ignored file / stray file beside the worktree in the workspace folder:"
git -C "$root/prd" worktree add -q -b wt/p4 "$root/ws4/repo" feature
echo junk > "$root/ws4/repo/untracked.txt"
git -C "$root/prd" worktree remove "$root/ws4/repo"; echo "   untracked: exit $?"
rm "$root/ws4/repo/untracked.txt"
echo "ignored.txt" >> "$common/info/exclude"; echo junk > "$root/ws4/repo/ignored.txt"
echo stray > "$root/ws4/stray.txt"
git -C "$root/prd" worktree remove "$root/ws4/repo"; echo "   ignored only: exit $?; repo folder exists? $([ -e "$root/ws4/repo" ] && echo yes || echo no)"
rmdir "$root/ws4" 2>&1 | sed 's/^/   rmdir workspace folder: /'
ls "$root/ws4" | sed 's/^/   left in workspace folder: /'
