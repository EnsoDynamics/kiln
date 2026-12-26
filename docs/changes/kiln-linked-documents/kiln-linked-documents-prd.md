# PRD: Kiln Linked Documents

**Closed:** 2026-11-10 · [landed in bf23f4b6](https://github.com/EnsoDynamics/kiln/commit/bf23f4b6)

**Source:** Doug's review on 2026-11-10 of a run that would not start because a background link in its technical design pointed at a file in another repository, and his report on 2026-12-04 of a run that would not start because its PRD's links led through more documents than Kiln allows.

**Follow-on to:** [Kiln Continue Added Phases](../kiln-continue-added-phases/kiln-continue-added-phases-prd.md)

**Changes:** [Kiln Continue Added Phases](../kiln-continue-added-phases/kiln-continue-added-phases-prd.md), whose technical design made every unmarked linked document required; none of its criteria change.

**Mockup:** [Documents found with a link Kiln did not follow](mockups/kiln-linked-documents.html).

## Summary

Kiln reads a PRD's own documents (the PRD, the technical design, the assumptions and the phase documents) and follows the Markdown links in them to other documents in the repository. Today, a link that points at a file Kiln cannot find stops the run before a phase starts. After this change, a broken link never stops Kiln. Kiln starts the work, tells the agent which links it could not follow, and lists them quietly on the Documents found screen. The documents Kiln itself runs on still stop it when they are missing or broken. Kiln also reads only the documents the PRD's own documents link to, and no longer follows the links inside a linked document, so a PRD whose links lead on across a large repository still starts.

## Business Context

A linked document is almost always there, just not where the link says. Links get copied between documents at different depths, or written for a folder layout where several repositories sit side by side. In the run that prompted this change, the technical design linked a background document by a path that only made sense from a parent folder. Kiln refused to start phase 1, and its screen talked about phase numbers and `## Split into` tables, so the plan looked broken when it was not. Fixing the link by hand let the run go on.

Run by hand, one session at a time, nobody would stop for that link. The session would start, the agent would look for the document if the phase needed it, and say so if it could not find it. Kiln should behave the same way. The stop protected nothing a person could act on better than the agent: Kiln records a fingerprint of the documents it reads, and a document that appears later still changes that fingerprint. The completion audits already stopped following links.

How far the links reach stopped a run too. Kiln used to follow the links inside each document it reached, and the links inside those, adding up every file it read against a limit of 8 MB. On 2026-12-04 `kiln run` refused to start a PRD with `plan_too_large: maximum 8388608 document bytes`. That PRD's folder held about 2 MB. Its links led on to other PRDs' technical designs, a 1 MB build specification and a copy of that specification kept as source material: 259 files and 8.4 MB in all, measured that day. The PRD's own 8 documents and the 24 they link to came to 1.8 MB. A higher limit would only have put the stop off until the repository grew again. Run by hand, a session reads the PRD's documents and opens a linked one when it needs it; nobody reads every document a repository can reach.

## Acceptance Criteria

### Keep going when a link is broken

A broken link in the requirements is the agent's to deal with, during the phase, like any other detail in the documents.

- [ ] **AC-LINK-01 — A broken link never stops Kiln.** When a local Markdown link in one of the PRD's own documents cannot be followed, Kiln carries on as if the link were not there: at setup, when it starts the first phase, after a handback, on restart and on Check again. A link cannot be followed when its target is not in the repository, is outside the repository, is reached through a symbolic link, or is not a file, or when the link itself can't be read as a path. A `Superseded by:` or `Replaces:` pointer whose line names the repository its document is in counts as such a link when the document isn't in the PRD's own repository (AC-LINK-02). A run already stopped on such a link continues on its next Check again. Kiln no longer stops for linked documents; required documents stay as AC-LINK-02 says.
- [ ] **AC-LINK-02 — The documents Kiln runs on still stop it.** Kiln stops, as it does today, for each case in the table. Nothing else about following links stops it.

  | Case | Why it still stops |
  |---|---|
  | The PRD, the technical design or the phase documents are missing, there are two PRDs, or the technical design or assumptions are there under both names | Kiln reads these to know what to build |
  | The phase plan does not read: a phase number Kiln can't read, a `## Split into` row with no file, a phase file no parent lists | Kiln can't choose the next phase |
  | A `Superseded by:` or `Replaces:` pointer in one of the PRD's own documents names a file that is not there, and its line names no repository for it | The pointer says which requirement is in force, and the path is most likely mistyped |
  | One of the PRD's own documents is a symbolic link | Kiln reads only real files in the repository |
  | A document exists but can't be read, such as for its permissions | The computer has a problem the agent would also hit |
  | A document changes while Kiln reads it | Kiln reads again, as today |

  The stop for a pointer names the missing file and the document whose line points at it, and says how to name another repository.

  A PRD can change behavior that another repository's PRD defined. Its pointer line then names that repository in backticks, in any of these forms, and Kiln starts whether or not it can find the document:

  - ``Replaces: AC-RETENTION-02 in the `billing-service` repository's `docs/event-history.md` ``
  - ``Replaces: AC-RETENTION-02 in `docs/event-history.md` in the `billing-service` repository``
  - ``Replaces: `billing-service` repository, `docs/event-history.md`, §Retention``

  The PRD's own documents are the PRD, technical design, assumptions and phase documents in its directory. A link or pointer inside a document Kiln reached by a link is not followed (AC-LINK-06), so it can't stop Kiln.

### Read only what the PRD links to

A PRD in a repository with many others links to their documents, and those link on to more. What Kiln reads has to grow with the PRD, not with the repository around it.

- [ ] **AC-LINK-06 — Kiln follows links one step from the PRD's own documents.** Kiln reads the PRD's own documents and each document they link to or name in a `Superseded by:` or `Replaces:` pointer. It does not follow a link or pointer inside a document it reached that way, and does not list or report one. A PRD whose links lead on through more documents than Kiln's size limit allows starts like any other, as long as its own documents and the ones they link to fit. A run already in progress when Kiln starts reading fewer documents keeps every finished phase finished.

### Tell the agent and show it once

The agent needs to know about a broken link, because it may need that document. The person needs to see it once, before starting, and never as a warning to clear.

- [ ] **AC-LINK-03 — Each phase session is told which links Kiln could not follow.** While a link in one of the PRD's own documents cannot be followed, the prompt for each phase session names it: the document that has it, the link as written, and why Kiln could not follow it. The prompt says Kiln did not read that document, and asks the agent to find it if the phase needs it and to say in its final message when the phase needs a document it can't find. A phase session whose documents have no such link gets no such text.
- [ ] **AC-LINK-04 — Documents found lists the links Kiln did not follow.** When the plan has a link Kiln cannot follow, the Documents found screen lists it under **What Kiln found** as **Linked documents**, with a neutral mark rather than a passed or failed one, after the phase plan: the line "N not followed. Kiln starts anyway and tells the agent.", then each link's target as Kiln resolved it and the document that links to it. It is not one of the passed checks, and Start stays available. With no such link, the item does not appear.
  - Superseded in part by: AC-KEEP-01 in `docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-prd.md` (the links stand in the Settings tab's Branch section; the rest remains)
- [ ] **AC-LINK-05 — Nothing else changes on screen.** No stop, waiver, warning marker, phase-row label or count of waived checks appears for a link Kiln could not follow, during the run or after it.

## Mockup

[The mockup](mockups/kiln-linked-documents.html) draws the **What Kiln found** panel of Documents found with one link not followed (AC-LINK-04), and the text a phase session's prompt gains (AC-LINK-03).

## Out of Scope

- The `kiln:reference` link title keeps working: a link with it is still not followed. Nobody needs it to avoid a stop any more, and Kiln does not list such links.
- The completion audits are unchanged. They already read only the PRD's own documents and do not read link targets.
- Waivers are unchanged. A broken link no longer produces a failing check, so there is nothing to waive.
- Missing credentials, vendor setup and other prerequisites a phase finds while it works are a separate matter, handled as they are today.
