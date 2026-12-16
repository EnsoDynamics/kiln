#!/usr/bin/env bash
# Exploration (Kiln Parallel Phases, design refinement Q34): does an unforced `git branch -d`, run from the
# PRD's worktree on the feature branch, accept a parallel phase's branch (no upstream) whose tip is still its
# recorded starting commit, after the feature branch has moved on? And what does it do once the feature branch
# was rewritten so the starting commit is no longer in it? Read-only toward real repositories: works only in a
# fresh temporary folder it creates and removes.
set -euo pipefail
root=$(mktemp -d)
trap 'rm -rf "$root"' EXIT
git init -q --bare "$root/origin.git"
git clone -q "$root/origin.git" "$root/main" 2>/dev/null
cd "$root/main"
git -c user.name=t -c user.email=t@t commit -q --allow-empty -m base
git push -q origin HEAD:main
git worktree add -q -b feature "$root/prd" main
cd "$root/prd"
git -c user.name=t -c user.email=t@t commit -q --allow-empty -m "unpushed phase docs"   # local tip ahead of origin
git push -q -u origin feature
git -c user.name=t -c user.email=t@t commit -q --allow-empty -m "local only"
start=$(git rev-parse HEAD)
git worktree add -q -b wt/prd-phase-4 "$root/prd-phase-4" "$start"           # prepared workspace, cut from the feature tip
git -c user.name=t -c user.email=t@t commit -q --allow-empty -m "feature moves on"
echo "case 1: feature moved forward; tip == starting commit"
git worktree remove "$root/prd-phase-4"
git branch -d wt/prd-phase-4 && echo "  accepted"
echo "case 2: feature rewritten so the starting commit is no longer in it"
git worktree add -q -b wt/prd-phase-5 "$root/prd-phase-5" HEAD
git reset -q --hard HEAD~1
git -c user.name=t -c user.email=t@t commit -q --allow-empty -m "rewritten"
git worktree remove "$root/prd-phase-5"
git branch -d wt/prd-phase-5 || echo "  refused (exit $?)"
echo "case 3: branch still checked out in its worktree"
git worktree add -q -b wt/prd-phase-6 "$root/prd-phase-6" HEAD
git branch -d wt/prd-phase-6 || echo "  refused while checked out"
echo "case 4: worktree holding an untracked file"
touch "$root/prd-phase-6/stray.txt"
git worktree remove "$root/prd-phase-6" || echo "  unforced remove refused"
