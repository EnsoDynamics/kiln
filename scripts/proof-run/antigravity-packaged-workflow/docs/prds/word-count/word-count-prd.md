# PRD: Word count

## Summary

Two small functions that count the words in a piece of text and describe the count. They exist to prove that an installed copy of Kiln carries a real Antigravity CLI build on a Gemini model through two phases, both whole-PRD audits and a GitHub pull request. Node.js 22 or later, no dependencies.

## Acceptance Criteria

- [ ] **AC-COUNT-01 — Count the words.** `countWords(text)`, exported from `count-words.js`, returns how many runs of non-whitespace characters `text` contains. Spaces, tabs and line breaks all separate words, and an empty or whitespace-only string has 0 words: `countWords("  one\ttwo\nthree ")` is 3.
- [ ] **AC-COUNT-02 — Describe the count.** `describeCount(text)`, exported from `describe-count.js`, returns `"1 word"` when `text` has one word and `"<n> words"` otherwise, including `"0 words"`. It counts with `countWords`.

## Out of Scope

A command-line interface, files, other languages' word boundaries, external dependencies, deployment and package publication.
