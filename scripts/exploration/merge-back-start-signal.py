#!/usr/bin/env python3
"""Exploration: is the first rebase late enough to matter as the start of the Merge back step?

Question (kiln-parallel-phases technical design, Open Question "Reading git fetch as the start
of Merge back"): the Merge back progress step starts at the first `git rebase`, `git merge`,
`git pull` or `git push` the session runs once its Commit step has started, not at `git fetch`,
because sessions fetch for other reasons. This script reads Kiln's saved Claude Code phase
sessions under its state root, read-only, and for each run that pushed prints:
  - every top-level git fetch/pull/rebase/merge/push/commit and test command from the Commit
    step's start (or the last commit before the first push) to the run's end;
  - the gap from the last `git fetch` before the landing signal to that signal;
  - fetches seen earlier in the run, to show sessions fetch for other reasons.
Parallel landing (rebase onto the PRD's feature branch) has not run in real builds yet; the
session's final fetch/rebase/push is the closest analogue.

Usage: python3 -I scripts/exploration/merge-back-start-signal.py [state-root] [--detail]
Default state root: $XDG_STATE_HOME/kiln or ~/.local/state/kiln. Writes nothing.
"""
import json
import os
import re
import shlex
import sys
from datetime import datetime
from pathlib import Path

LANDING = {"rebase", "merge", "pull", "push"}
OPTS_WITH_VALUE = {"-C", "-c", "--git-dir", "--work-tree", "--namespace", "--exec-path", "--config-env"}
TEST = re.compile(r"\b(npm (run )?test|npx vitest|vitest|pytest|npm run (test|check|lint|typecheck|build)|go test|cargo test|make test)\b")


def ts(value):
    return datetime.fromisoformat(value.replace("Z", "+00:00"))


def git_subcommands(command):
    found = []
    for piece in re.split(r"&&|\|\||;|\||\n|\$\(|`", command):
        try:
            words = shlex.split(piece, posix=True)
        except ValueError:
            words = piece.split()
        i = 0
        while i < len(words) and (words[i] in {"do", "then", "else", "{", "("} or re.match(r"^[A-Za-z_][A-Za-z0-9_]*=", words[i])):
            i += 1
        if i < len(words) and words[i] == "git":
            i += 1
            while i < len(words) and words[i].startswith("-"):
                if words[i] in OPTS_WITH_VALUE:
                    i += 1
                i += 1
            if i < len(words):
                found.append(words[i])
    return found


def bash_calls(path):
    calls = []
    with open(path) as handle:
        for line in handle:
            try:
                row = json.loads(line)
            except ValueError:
                continue
            event = row.get("event") or {}
            if event.get("type") != "assistant" or event.get("parent_tool_use_id"):
                continue
            for block in (event.get("message") or {}).get("content") or []:
                if isinstance(block, dict) and block.get("type") == "tool_use" and block.get("name") == "Bash":
                    calls.append((row["at"], str((block.get("input") or {}).get("command", ""))))
    return calls


root = Path(next((a for a in sys.argv[1:] if not a.startswith("--")), os.path.join(os.environ.get("XDG_STATE_HOME") or os.path.expanduser("~/.local/state"), "kiln")))
detail = "--detail" in sys.argv
gaps, rows, no_fetch, sessions = [], [], 0, 0
between_kinds = {}
for record_path in sorted(root.rglob("session.json")):
    try:
        record = json.loads(record_path.read_text())
    except (OSError, ValueError):
        continue
    if record.get("kind") != "phase" or (record.get("agentId") or "claude_code") != "claude_code":
        continue
    events_path = record_path.parent / "events.jsonl"
    if not events_path.exists():
        continue
    calls = [(at, cmd, git_subcommands(cmd)) for at, cmd in bash_calls(events_path)]
    pushes = [i for i, (_, _, subs) in enumerate(calls) if "push" in subs]
    if not pushes:
        continue
    sessions += 1
    steps = {s.get("name"): s.get("startedAt") for s in record.get("steps") or []}
    commit_at = steps.get("Commit")
    first_push = pushes[0]
    if not commit_at:
        commits = [at for at, _, subs in calls[:first_push + 1] if "commit" in subs]
        commit_at = commits[-1] if commits else calls[first_push][0]
    signal = next(i for i, (at, _, subs) in enumerate(calls) if at >= commit_at and LANDING & set(subs))
    fetches_before = [i for i in range(signal + 1) if "fetch" in calls[i][2] and calls[i][0] >= commit_at]
    earlier_fetches = sum(1 for at, _, subs in calls if "fetch" in subs and at < commit_at)
    sig_at, _, sig_subs = calls[signal]
    landing_subs = [s for s in sig_subs if s in LANDING]
    name = str(record_path.parent.relative_to(root))
    if fetches_before:
        f = fetches_before[-1]
        gap = (ts(sig_at) - ts(calls[f][0])).total_seconds()
        if f == signal:
            gap = 0.0
        gaps.append(gap)
        between = [c for c in calls[f + 1:signal]]
        kinds = sorted({("test" if TEST.search(c[1]) else ("git " + (c[2][0] if c[2] else "?")) if c[2] else "other") for c in between})
        for k in kinds:
            between_kinds[k] = between_kinds.get(k, 0) + 1
        rows.append((gap, name, landing_subs, len(between), kinds, earlier_fetches))
    else:
        no_fetch += 1
        rows.append((None, name, landing_subs, 0, [], earlier_fetches))
    if detail:
        print(f"\n== {name}  Commit step {commit_at}")
        for at, cmd, subs in calls:
            if at >= commit_at and (set(subs) & (LANDING | {"fetch", "commit"}) or TEST.search(cmd)):
                print(f"  {at}  {cmd.splitlines()[0][:150]}")

print(f"\nClaude Code phase sessions that pushed: {sessions}")
print(f"  fetched after Commit step started, before the landing signal: {len(gaps)}; did not: {no_fetch}")
if gaps:
    s = sorted(gaps)
    pick = lambda p: s[min(len(s) - 1, int(round(p / 100 * (len(s) - 1))))]
    print(f"  gap last fetch -> landing signal (s): p50={pick(50):.0f} p90={pick(90):.0f} max={max(s):.0f}; same command={sum(1 for g in s if g == 0)}")
print("  what ran between that fetch and the signal (sessions):", between_kinds)
print("  first landing signal subcommand(s):", {k: sum(1 for r in rows if r[2] == list(k)) for k in {tuple(r[2]) for r in rows}})
print(f"  sessions that fetched before their Commit step (other reasons): {sum(1 for r in rows if r[5])}")
print("\n gap_s  between  signal         session")
for gap, name, subs, n, kinds, _ in sorted(rows, key=lambda r: -(r[0] or -1))[:25]:
    print(f" {'-' if gap is None else f'{gap:5.0f}'}  {n:3d} {','.join(kinds)[:40]:40s} {'+'.join(subs):12s} {name[-70:]}")
