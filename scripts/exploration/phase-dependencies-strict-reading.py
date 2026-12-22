#!/usr/bin/env python3
"""
Question (kiln-parallel-phases design refinement, AC-START-02): what should Kiln's strict
reading of a phase document's `## Phase dependencies` section accept, so that a list it
can't read in full means "every earlier phase" while the forms real plans use still read?

Read-only. Walks a directory tree (default: the current directory) for phase-*.md files with a
`## Phase dependencies` heading, de-duplicates identical sections (worktrees copy the same
documents many times), applies the proposed strict grammar to each, and prints how many
read, how many fall back to "every earlier phase", and a sample of the fallbacks by form.

The proposed grammar mirrors the lenient dependencyIds in src/plan/phase-plan.ts:
links to phase-*.md resolve to ids, parenthesised text is dropped, ** and __ are stripped,
items split at blank lines, bullets, ';', ',' and ' and '; an item reads when it is
optional `Phase`/`Phases`, an id, then optionally '.', or ' — ' / ' – ' / ': ' / ' - '
and a description. Strict differs: any item that doesn't read, or an id that isn't
earlier than the phase, makes the whole section "every earlier phase"; None must stand
alone (optionally followed by '.', or a dash and text).

  python3 scripts/exploration/phase-dependencies-strict-reading.py [root] [--show N] [--parens-rule] [--sentence-split]

--parens-rule: also fall back when parenthesised text names a phase.
--sentence-split: also split items at a sentence break followed by an id.
"""
import os, re, sys, collections

ROOT = os.path.expanduser(sys.argv[1] if len(sys.argv) > 1 and not sys.argv[1].startswith("--") else ".")
SHOW = int(sys.argv[sys.argv.index("--show") + 1]) if "--show" in sys.argv else 4

ID = r"\d+(?:[a-z]+\d+)*[a-z]*"
DESC = r"(?:\.|\s+[—–-]\s+.*|:\s+.*)?"

def runs(i):
    return [int(r) if r.isdigit() else r for r in re.findall(r"\d+|[a-z]+", i)]

def section(md):
    m = re.search(r"^## Phase dependencies[^\n]*\n(.*?)(?=^#{1,2} |\Z)", md, re.S | re.M)
    return m.group(1).strip() if m else None

def strip_parens(t):
    prev = None
    while prev != t:
        prev, t = t, re.sub(r"\([^()]*\)", "", t)
    return t

def resolve_links(t):
    def sub(m):
        name = m.group(2).split("#")[0].split("?")[0].split("/")[-1]
        f = re.match(r"^phase-([^-]*?)(?:-.*)?\.md$", name)
        return f.group(1) if f else m.group(1)
    return re.sub(r"\[([^\]]*)\]\(([^)]*)\)", sub, t)

def chunks_of(t):
    chunks, cur = [], None
    for line in t.split("\n"):
        if not line.strip():
            cur = None
        elif re.match(r"^\s*[-*+]\s+", line) or cur is None:
            cur = re.sub(r"^\s*[-*+]\s+", "", line); chunks.append(cur)
        else:
            cur = cur + " " + line.strip(); chunks[-1] = cur
    return chunks

PHASE_REF = re.compile(rf"(?<![\w.\-/])(?:Phases?\s+)?{ID}(?![\w\-/])", re.I)
SEP = r"(?:\s*,\s*(?:and\s+)?|\s+and\s+)"
ITEM = re.compile(rf"^(?:Phases?\s+)?(?P<ids>{ID}(?:{SEP}(?:Phases?\s+)?{ID})*)\s*(?:\.|(?:\s+[\u2014\u2013-]|:)\s+(?P<desc>.+))?$", re.I)

def strict(text, own, parens_rule=False):
    """('none', []) | ('ids', [...]) | ('all', reason)"""
    t = re.sub(r"\*\*|__", "", text).strip()
    if re.fullmatch(r"None\.?", t, re.I):
        return "none", []
    if re.match(r"^None\b", t, re.I):
        return "all", "None with more text"
    t = resolve_links(t)
    if parens_rule:
        for g in re.findall(r"\(([^()]*)\)", t):
            if PHASE_REF.search(g) and re.search(r"(?i)phases?\s|\d[a-z]", g):
                return "all", f"phase named in parens: {g[:60]!r}"
    t = strip_parens(t)
    t = re.sub(r"[ \t]+([.;,])", r"\1", t)
    if not t.strip():
        return "all", "empty"
    ids = []
    for chunk in chunks_of(t):
        splitter = rf";|(?<=\.)\s+(?=(?:Phases?\s+)?{ID}\b)" if "--sentence-split" in sys.argv else ";"
        for raw in re.split(splitter, chunk):
            item = raw.strip()
            if not item:
                continue
            m = ITEM.match(item)
            if not m:
                kind = "range" if re.match(rf"^(?:Phases?\s+)?{ID}\s*(?:[\u2013-]|to|through)\s*{ID}", item, re.I) else \
                       "id then sentence" if re.match(rf"^(?:Phases?\s+)?{ID}(?:{SEP}{ID})*\.\s+\S", item, re.I) else "prose"
                return "all", f"{kind}: {item[:70]!r}"
            if m.group("desc") and PHASE_REF.search(m.group("desc")):
                return "all", f"id in description: {m.group('desc')[:60]!r}"
            ids += re.findall(ID, re.sub(r"(?i)phases?", "", m.group("ids")))
    for i in ids:
        if i == own or not runs(i) < runs(own):
            return "all", f"not earlier: {i} vs {own}"
    return "ids", ids

def form(text):
    f = []
    if re.search(r"\]\(", text): f.append("link")
    if re.search(r"^\s*[-*+]\s", text, re.M): f.append("bullet")
    if "**" in text: f.append("emphasis")
    if re.search(r"\s[—–]\s", text): f.append("dash-desc")
    if re.search(r"\(", text): f.append("parens")
    if re.match(r"^None", text.strip(), re.I): f.append("none")
    return "+".join(f) or "plain"

seen, results = set(), []
for dp, dns, fns in os.walk(ROOT):
    dns[:] = [d for d in dns if d not in ("node_modules", ".git")]
    for fn in fns:
        m = re.match(r"^phase-([^-]*?)(?:-.*)?\.md$", fn)
        if not m or not re.fullmatch(ID, m.group(1)):
            continue
        try:
            md = open(os.path.join(dp, fn), encoding="utf-8").read()
        except Exception:
            continue
        s = section(md)
        if s is None or (fn, s) in seen:
            continue
        seen.add((fn, s))
        results.append((os.path.join(dp, fn), m.group(1), s, form(s), strict(s, m.group(1), "--parens-rule" in sys.argv)))

c = collections.Counter(r[4][0] for r in results)
print(f"distinct sections: {len(results)}  none: {c['none']}  ids: {c['ids']}  every-earlier (fallback): {c['all']}")
print("\nforms (all sections):", collections.Counter(r[3] for r in results).most_common())
reasons = collections.Counter(r[4][1].split(":")[0] if r[4][0] == "all" else None for r in results)
print("\nfallback reasons:", [(k, v) for k, v in reasons.most_common() if k])
print("\nsample fallbacks:")
by = collections.defaultdict(list)
for r in results:
    if r[4][0] == "all":
        by[r[4][1].split(":")[0]].append(r)
for k, rs in by.items():
    for r in rs[:SHOW]:
        print(f"--- [{k}] {r[0].replace(os.path.expanduser('~'), '~')}\n{r[2][:300]}\n  => {r[4][1]}")
