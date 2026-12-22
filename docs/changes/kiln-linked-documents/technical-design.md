# Technical Design: Kiln Linked Documents

**PRD:** [Kiln Linked Documents](kiln-linked-documents-prd.md) · **Screens:** [Documents found mockup](mockups/kiln-linked-documents.html)

## Overview

Kiln follows the local Markdown links in a PRD's documents in two readers: `observePlan` (`src/engine/plan-reconciliation.ts`), which reads the active worktree, and `observeGitPlan` (`src/engine/completed-plan-sources.ts`), which reads a Git revision. `observePlan` throws `Linked document is missing`, which the engine turns into a **Phase plan reads** stop (`engine.ts`, the reconciliation in `readPlan`). `observeGitPlan` skips a missing optional target only under `HISTORICAL_PLAN_READ`; four callers use its default `"fail"` mode and stop on one today: `continuation-readiness.ts` (the readiness read of a binding's source revision), the two preparation-verification reads in `engine.ts`, and the delivery-base read in `completed-plan-discovery.ts`. Both readers also throw on a link with a backslash or malformed percent-encoding.

Both readers move to one rule: a link Kiln cannot follow is recorded, not thrown. The record goes to the phase prompt and the Documents found screen. Required documents keep every check they have today.

## Existing Code

**Posture: Preserve.** Kiln is released. Everything outside link following keeps its behavior.

- **Changed:** `observePlan` and `safeFile` in `plan-reconciliation.ts`; the traversal loop in `observeGitPlan`, with `GitPlanReadOptions` and `HISTORICAL_PLAN_READ` removed and their callers updated; `phaseSessionPrompt` and `PhasePromptValues` in `src/session/prompts.ts`; the two launch sites in `engine.ts`; `runStartChecks` and `StartCheckReport` in `src/start-checks.ts`; `documentsFound` and its caller in `src/kiln-command.ts`; the snapshot's documents in `src/engine/snapshot.ts`; the **What Kiln found** list in `view/src/screens/DocumentsFound.svelte`.
- **Reused:** the readers' seed set (PRD, technical design, assumptions, `phase-plan` and phase documents), the `kiln:reference` title test, and the replacement-pointer patterns.
- **Unchanged:** `planSourceFromDocuments`, `PlanSource`, how the scope and requirements digests are computed, the retained baseline format, waivers, the audit snapshot (it reads no link targets since AC-NEUTRAL-02; `requirementsDocumentFilter` still treats a file a criterion links to as material, which this change does not touch).

## Following Links (AC-LINK-01, AC-LINK-02)

Kiln reads the seeds, then each document a seed links to or names in a pointer, and stops there (AC-LINK-06). It never parses a document it reached by a link, so a link or pointer inside one is neither followed nor recorded. The set Kiln reads is bounded by what the PRD's authors linked, not by what the repository can reach from there.

A document Kiln reads is **required** when it is a seed, or the target of a `Superseded by:` / `Replaces:` pointer written in a seed whose line names no repository for it. Every other target of a link in a seed is **optional**. A target that is both is required.

A pointer names a repository when a backticked name followed by `repository` or `repo` sits directly before the path (`` `ledger` repository's `docs/a.md` ``, `` `ledger` repository, `docs/a.md` ``) or directly after it (`` `docs/a.md` in the `ledger` repository ``), on the same line. The possessive may have a few words before the path (`` `ledger` repository's design, `docs/a.md` ``). The path may be a link's text or a link's target; either way it is one pointer, read by where the link leads, so a link to a full `https://` address is not local and is skipped. A repository named anywhere else on the line, such as in the note that says which part changed, says nothing about where the document is. Kiln doesn't look for the document in the other repository: the pointer only has to reach the agent, which works across the PRD's repositories and can read it there, and Kiln would first need that repository's checkout and revision. It does read a file at that path in the PRD's own repository, as it did before, since the line may name that one: the readers don't know their own repository's name. Two costs follow, both small because the agent reads the line itself: a mistyped path on a line that names the PRD's own repository doesn't stop Kiln, and a file that happens to sit at the same path in both repositories is read here and not listed. Otherwise the reason recorded is `in the <name> repository`, whichever row of the table below the path falls in.

A required pointer's stop ends with the document that holds it, such as `Linked document is missing: docs/a.md (named on a "Replaces:" or "Superseded by:" line in docs/prds/x/technical-design.md)`, and a missing one then says how to name another repository on the line. It gives no line number, because a waiver of a plan problem matches by the problem's text and an edit above the line would end it. A waiver saved with the earlier, shorter text no longer matches, so that run stops on the problem once more.

Following links recursively is what this replaced. On 2026-12-04 it stopped `kiln run` with `plan_too_large: maximum 8388608 document bytes` (`PLAN_LIMIT`) on a PRD whose folder held about 2 MB: the links reached 259 files and 8.4 MB, among them other PRDs' technical designs, a 1 MB build specification and a copy of it under `source-material/`. Read one step from the seeds, the same PRD is 8 seeds and 24 linked documents, 1.8 MB. `PLAN_LIMIT` is unchanged and still bounds the seeds plus the documents they link to.

Each optional target is classified before it is read:

| Link or target | Reason recorded | When required |
|---|---|---|
| The href has a backslash or NUL, or can't be decoded (Markdown re-encodes a malformed escape first, so such a link usually reads as a missing file) | `not a usable path` | Stops, as today |
| Normalizes outside the root (`../…`) or is absolute | `outside the repository` | Stops, as today |
| Not present (`ENOENT`, `ENOTDIR`, or absent from the Git tree) | `not in this repository` | Stops, as today |
| A path part is a symbolic link (worktree), or mode `120000` (Git) | `a symbolic link` | Stops, as today |
| Present but not a regular file (directory, submodule) | `not a file` | Stops, as today |
| A regular file that cannot be read (`EACCES`, I/O error) | not classified; the error propagates | Stops, as today |

An unfollowed target is not added to `documents`, so the scope and requirements digests are computed exactly as before over the documents read. A file that later appears at that path is read and changes the digest, so plan reconciliation still notices it. A changed or new broken link changes the bytes of the document that holds it, which the digest already covers.

The traversal is one exported function per reader, returning `{ documents, unfollowed }`. `readLinkedDocuments(root, prdDirectory)` serves `observePlan` and the start checks; `readGitPlan` reads the same set from Git objects with the same classification. Both take the targets from one function, `seedLinks`, which parses the seeds and returns the targets in the order the seeds name them, so the two readers insert documents in the same order and produce the same digest for the same tree. `observePlan` returns `{ source, unfollowed }` to its callers that need the list (below) and its `PlanSource` alone to the rest. Each unfollowed link is recorded once per `(from, href, reason)`, so one path in two other repositories is two documents, as:

```ts
/** A local Markdown link Kiln did not follow (AC-LINK-01). */
export interface UnfollowedLink { from: string; href: string; target: string; reason: "not a usable path" | "outside the repository" | "not in this repository" | "a symbolic link" | "not a file" | `in the ${string} repository` }
```

`from` is the repository path of the document holding the link, `href` the link as written, `target` the normalized path (the href itself for `not a usable path`). `observePlan`'s double read compares the lists too, so a list that changes between reads is `source_changed` like any other difference.

The list is not stored in `PlanSource` or any saved record, so baselines, their ids and `comparisonBaseline`'s reparse are untouched.

### Runs in progress when the set narrows

A run started before Kiln read one step holds a retained baseline whose `active.documents` include everything the recursive read reached. Its next plan read returns fewer documents. Nothing that decides whether a finished phase changed reads that difference:

- `completedScopeProblems` compares each finished leaf's `scopes[id]`, its parents' `splitInto` order and its repository scope. `scopes[id]` is `phaseScopeDigest` over that phase document's own bytes and the phase-file map; no linked document enters it.
- `PlanSource.digest` and `PlanSource.requirements` do cover every document read, and both change. `requirements` is saved and never compared. `digest` is compared between two reads the same Kiln makes in one check (the double read, the recheck that ends reconciliation, the folder-setup read against the page's plan), and against the `candidateDigest` a continuation offer saved. That last one is the only comparison across Kiln versions, and it concerns an offer to continue a finished run, never a finished phase.
- The baseline's id changes with its documents, as it does on every accepted handback. The earlier baseline stays readable: `readBaseline` and `BASELINE_LIMIT` are unchanged, and `comparisonBaseline` reparses a baseline from its own saved documents.

So `PLAN_NORMALIZER_VERSION` stays at 4 and no saved record is migrated. A continuation offer or grant made before the change reads as changed on its next check and is offered again, as any offer is when its inputs move.

## The Phase Prompt (AC-LINK-03)

The engine keeps the list from its most recent active-plan read in memory (`this.unfollowedLinks`), set by the reconciliation in `readPlan` that runs before each launch. `PhasePromptValues` gains `unfollowedLinks`; `phasePromptValues` reads the in-memory list, so the snapshot's fresh-session prompt and the projection show the same text the next launch would send, without a read of their own. When the list is non-empty, `phaseSessionPrompt` appends `prompts/unfollowed-links.txt`, filled with one line per link (`- \`<from>\` links to \`<href>\`: <reason>.`), after the template body and before the delivery-authority text. The preparation prompts that wrap `phaseSessionPrompt` inherit it. Resume prompts continue the same conversation and add nothing. Audit and pull-request prompts are unchanged.

## Documents Found (AC-LINK-04, AC-LINK-05)

`runStartChecks` calls `readLinkedDocuments` on the shared checkout once every other start check has passed, and adds the list to `StartCheckReport.found` as `unfollowedLinks`; it never adds a problem for an optional link. A required case it throws on (a symbolic-link seed, a missing pointer target in a seed) becomes a start-check problem with the reader's message, as the engine would stop on it at its first read. `kiln-command.ts` already passes `report.found` to `documentsFound`, which adds `unfollowedLinks` (target, from, reason) to the snapshot's documents. `DocumentsFound.svelte` renders the **Linked documents** item after **Phase plan** with a neutral mark when the list is non-empty, as the mockup draws. Terminal output, the passed checks, the phase rows, waivers and stop copy are untouched.

## Changes to Earlier Designs

In the commit that builds this, `docs/changes/kiln-continue-added-phases/kiln-continue-added-phases-technical-design.md`, §Active execution handback, gets `Superseded in part by:` this design, §Following Links (unmarked local links are optional; seeds and the replacement pointers they hold stay required). The README's paragraph on `kiln:reference` under "Writing requirements for Kiln" is rewritten to say Kiln never stops on a link it cannot follow, so the title is optional.

## Tests

Real-Git integration tests through the engine harness, as the waiver tests use:

- A fresh run whose technical design has a link of each reason starts phase 1 with no stop, and the phase prompt the stand-in receives names each link (AC-LINK-01, 03).
- A run stopped on a missing link by today's code continues on Check again (AC-LINK-01).
- Preparation verification and Check for new phases on a revision with a broken link proceed instead of failing (AC-LINK-01).
- Each row of AC-LINK-02's table still stops: a missing technical design, a `## Split into` row with no file, a missing `Replaces:` target in the technical design, a symlinked phase document, an unreadable linked file; and a missing `Replaces:` target inside a linked document does not.
- A pointer whose line names another repository, in each form, is recorded in both readers and passes the start checks; one that names none, or names it elsewhere on the line, still stops and names its document (AC-LINK-01, 02).
- A file added at the missing target is read on the next handback and drops from the prompt.
- `readGitPlan` and `readLinkedDocuments` record the same links for the same tree.
- A PRD whose technical design links to the first of a chain of documents larger than `PLAN_LIMIT` reads in both readers with only that first document added, and a link broken inside it is not recorded; the same PRD linking to documents that together exceed the limit still stops with `plan_too_large` (AC-LINK-06).
- A run with a finished phase and a retained baseline holding the whole chain, as the recursive read saved it, accepts its next handback with that phase still finished and goes on to the next phase (AC-LINK-06).
- A view test renders the Linked documents item and its absence (AC-LINK-04), and the waiver and stop tests that expected `Linked document is missing` are rewritten to the new behavior (AC-LINK-05).

## Criteria Coverage

| Criterion | Section |
|---|---|
| AC-LINK-01 | Following Links |
| AC-LINK-02 | Following Links, Documents Found |
| AC-LINK-03 | The Phase Prompt |
| AC-LINK-04 | Documents Found |
| AC-LINK-05 | Documents Found |
| AC-LINK-06 | Following Links |
