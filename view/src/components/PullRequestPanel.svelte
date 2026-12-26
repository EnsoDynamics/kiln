<script lang="ts">
  // One pull request, under the merge's card (Kiln Follow Your Run UI AC-MERGE-01; PRD AC-PR-04): its
  // branches, title, commits and lines changed, and when it was opened. A run with several repositories
  // names each one's (multi-repo AC-PRS-03).
  import type { Snapshot } from "../../../src/engine/snapshot.js";
  import { addedLabel, repositoryLabel } from "../lib/progress.js";
  import { atTime } from "../lib/time.js";

  let { snapshot, pull, openedAt, now }: { snapshot: Snapshot; pull: NonNullable<Snapshot["pullRequests"]>[number]; openedAt?: string | undefined; now: number } = $props();
  const number = (value: number) => value.toLocaleString("en-US");
  const commits = $derived(`${pull.commits >= 100 ? "100+" : number(pull.commits)} ${pull.commits === 1 ? "commit" : "commits"}`);
  const tag = $derived.by(() => {
    if (!snapshot.feature.multiRepository) return undefined;
    if (pull.repository === snapshot.feature.repositoryName) return "PRD’s repository";
    const added = snapshot.repositories.find(row => row.name === pull.repository)?.addedInPhase;
    return added === undefined ? undefined : addedLabel(added);
  });
</script>

<section class="pull" data-pull-request={pull.number} aria-label="Pull request #{pull.number}">
  {#if snapshot.feature.multiRepository}<p class="repo"><span class="mono">{pull.label ?? repositoryLabel(snapshot, pull.repository)}</span>{#if tag}<span class="tag">{tag}</span>{/if}</p>{/if}
  <p class="which mono">Pull request #{pull.number} · {pull.head} → {pull.base}</p>
  <h2>{pull.title}</h2>
  <p class="size">{commits} · +{number(pull.additions)} −{number(pull.deletions)}{#if openedAt}{" "}· opened {atTime(openedAt, new Date(now))}{/if}</p>
</section>

<style>
  .pull { background: var(--panel); border: 1px solid var(--line); border-radius: 18px; padding: 20px clamp(16px, 4vw, 24px); display: flex; flex-direction: column; gap: 6px; min-width: 0; }
  p, h2 { margin: 0; overflow-wrap: anywhere; }
  .repo { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 10px; font-size: 13px; color: var(--text); }
  .which { font-size: 12.5px; line-height: 1.6; color: var(--green); }
  h2 { font-size: 18px; line-height: 1.4; font-weight: 600; color: var(--text); }
  .size { font-size: 14px; color: var(--muted); }
</style>
