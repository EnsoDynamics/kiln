# Technical Design: Word count

**PRD:** [Word count](word-count-prd.md)

## Implementation

Two pure ES modules at the repository root. `count-words.js` exports `countWords(text)`, the number of matches of `/\S+/gu` in `text` (AC-COUNT-01). `describe-count.js` imports `countWords` and exports `describeCount(text)`, which returns `` `${n} word` `` for 1 and `` `${n} words` `` for any other count (AC-COUNT-02).

## Tests

Node's built-in runner: `count-words.test.js` and `describe-count.test.js` use `node:test` and `node:assert/strict`. `npm test` runs `warm-up.mjs` first and then `node --test`. Keep the warm-up: the proof relies on it.

## Delivery

**Before the build:** nothing is needed. The repository, Node.js and the test runner are in place.

Each phase uses the unchanged implementation chain, closes its own phase document, and commits and pushes to Kiln's assigned feature branch. Kiln's own pull request session opens the pull request into `main`. Nothing is merged or deployed.
