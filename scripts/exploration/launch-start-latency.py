#!/usr/bin/env python3
"""Exploration: how long does a Kiln launch hold the command journal before its session start is seen?

Question (kiln-parallel-phases technical design, Open Question 7): a launch settles its journal
instruction when its session's start is seen (Claude Code: the run's `system/init` event; Codex:
the run's turn id; Cursor: `cursor.inputAttemptedAt`), or, when none is seen, when its process ends.
This script reads every saved session record under Kiln's state root, read-only, and prints:
  - the distribution of start latency (run start -> start seen), per agent;
  - every run whose start was never seen, with how long its process lasted.

Usage: python3 -I scripts/exploration/launch-start-latency.py [state-root]
Default state root: $XDG_STATE_HOME/kiln or ~/.local/state/kiln. Writes nothing.
"""
import json
import os
import sys
from datetime import datetime
from pathlib import Path


def ts(value):
    return datetime.fromisoformat(value.replace("Z", "+00:00")) if value else None


def events(path):
    out = []
    try:
        with open(path) as handle:
            for line in handle:
                try:
                    out.append(json.loads(line))
                except ValueError:
                    pass
    except OSError:
        pass
    return out


def pct(values, p):
    values = sorted(values)
    return values[min(len(values) - 1, int(round(p / 100 * (len(values) - 1))))]


root = Path(sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.environ.get("XDG_STATE_HOME") or os.path.expanduser("~/.local/state"), "kiln"))
latency = {}
never = []
total = 0
for record_path in root.rglob("session.json"):
    try:
        record = json.loads(record_path.read_text())
    except (OSError, ValueError):
        continue
    agent = record.get("agentId") or "claude_code"
    runs = record.get("runs") or []
    saved = events(record_path.parent / "events.jsonl") if agent != "cursor" else []
    for index, run in enumerate(runs):
        start = run.get("startedAt")
        if not start:
            continue
        total += 1
        until = runs[index + 1].get("startedAt") if index + 1 < len(runs) else None
        mine = [e for e in saved if e.get("at", "") >= start and (until is None or e.get("at", "") < until)]
        seen = None
        if agent == "claude_code":
            seen = next((e["at"] for e in mine if isinstance(e.get("event"), dict) and e["event"].get("type") == "system" and e["event"].get("subtype") == "init"), None)
        elif agent == "codex":
            if (run.get("codex") or {}).get("turnId"):
                seen = next((e["at"] for e in mine if isinstance(e.get("event"), dict) and e["event"].get("method") == "turn/started"), None) or (mine[0]["at"] if mine else None)
        elif agent == "cursor":
            seen = (run.get("cursor") or {}).get("inputAttemptedAt")
        if seen:
            latency.setdefault(agent, []).append((ts(seen) - ts(start)).total_seconds())
        else:
            end = run.get("endedAt")
            lasted = (ts(end) - ts(start)).total_seconds() if end else None
            never.append((agent, lasted, start, run.get("cause"), bool(run.get("spawnError")), str(record_path.relative_to(root))))

print(f"runs read: {total}")
for agent, values in sorted(latency.items()):
    print(f"{agent}: start seen in {len(values)} runs; seconds p50={pct(values, 50):.1f} p90={pct(values, 90):.1f} p99={pct(values, 99):.1f} max={max(values):.1f}")
print(f"\nruns whose start was never seen: {len(never)}")
lasted = [n[1] for n in never if n[1] is not None]
if lasted:
    print(f"  process lasted seconds: p50={pct(lasted, 50):.1f} p90={pct(lasted, 90):.1f} max={max(lasted):.1f}; still open (no end): {sum(1 for n in never if n[1] is None)}")
for agent, secs, start, cause, spawn_error, where in sorted(never, key=lambda n: -(n[1] or 1e12))[:25]:
    print(f"  {agent:12} lasted={'open' if secs is None else f'{secs:.1f}s':>10} start={start} cause={cause} spawnError={spawn_error} {where}")
