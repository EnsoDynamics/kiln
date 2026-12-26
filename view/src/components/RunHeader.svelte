<script lang="ts">
  // The header line of every page of a PRD (Kiln Follow Your Run UI AC-JOURNEY-04): where the PRD
  // is, its name, and what the run is doing in a few words, with what the person does next or what
  // Kiln does beside it. The words come with the snapshot; while the connection is lost, a state
  // that can move on by itself is only the last known one.
  import type { Snapshot } from "../../../src/engine/snapshot.js";
  import type { RunStateName } from "../../../src/engine/run-state.js";
  import { clockTime } from "../lib/time.js";
  import type { IconName } from "./Icon.svelte";
  import Pill, { type PillTone } from "./Pill.svelte";

  let { snapshot, connected, now }: { snapshot: Snapshot; connected: boolean; now: number } = $props();
  const header = $derived(snapshot.header!);
  const location = $derived(snapshot.feature.location);
  const branch = $derived(snapshot.feature.branch ?? snapshot.settings.featureBranch);
  const LOOKS: Record<RunStateName, { tone: PillTone; icon?: IconName }> = {
    not_started: { tone: "outline" },
    setting_up: { tone: "red", icon: "spinner" },
    running: { tone: "red", icon: "spinner" },
    pausing: { tone: "amber-outline", icon: "spinner" },
    needs_you: { tone: "amber", icon: "warning" },
    unconfirmed: { tone: "amber-outline" },
    interrupted: { tone: "amber-outline" },
    paused: { tone: "strong-outline", icon: "pause" },
    waiting: { tone: "strong-outline", icon: "clock" },
    nothing_in_progress: { tone: "strong-outline" },
    merged: { tone: "green", icon: "check" },
    folder_missing: { tone: "amber", icon: "warning" },
  };
  // A pause whose sessions have all ended is only checking, so nothing spins (Kiln Run It Again AC-LIVE-01).
  const ended = $derived(header.state === "pausing" && !!snapshot.work?.some(card => card.ended) && !snapshot.work.some(card => card.state === "running" || card.state === "pausing" && !card.ended));
  const look = $derived<{ tone: PillTone; icon?: IconName }>(ended ? { tone: LOOKS.pausing.tone } : LOOKS[header.state]);
  const stale = $derived(!connected && header.moves);
</script>

<header class="header">
  <p class="where">
    <span>Repository <span class="mono value">{snapshot.feature.repositoryLabel}</span></span>
    {#if location?.kind === "source_material"}<span>Source material <span class="mono value">{location.folder}</span>{#if location.on}{" on "}<span class="mono value">{location.on}</span>{/if}</span>
    {:else if location?.kind === "planned_prd"}<span>Initiative <span class="mono value">{location.initiative}</span></span><span>Planned PRD <span class="mono value">{location.prd}</span>{#if location.on}{" on "}<span class="mono value">{location.on}</span>{/if}</span>
    {:else}<span>PRD folder <span class="mono value">{snapshot.feature.prdFolder}</span></span>{/if}
    {#if branch}<span>Branch <span class="mono value">{branch}</span></span>{/if}
  </p>
  <h1>{snapshot.feature.name}</h1>
  <div class="state" data-run-state={header.state}>
    <Pill tone={stale ? "amber-outline" : look.tone} icon={stale ? undefined : look.icon} spin={!stale && look.icon === "spinner"} large>{stale ? `Last known: ${header.words}` : header.words}</Pill>
    {#if header.beside}<span class="beside" data-beside>{#if header.beside.label}<span class="label">{header.beside.label}</span>{" "}{/if}<span class="next">{header.beside.value}{header.beside.at ? ` at ${clockTime(header.beside.at, new Date(now), { afterWord: true })}` : ""}</span></span>{/if}
  </div>
</header>

<style>
  .header { display: flex; flex-direction: column; gap: 10px; min-width: 0; }
  .where { margin: 0; display: flex; flex-wrap: wrap; align-items: baseline; gap: 2px 18px; font-size: 13px; color: var(--dim); }
  .where > span { min-width: 0; overflow-wrap: anywhere; }
  .value { color: var(--muted); }
  h1 { margin: 0; font-family: var(--serif); font-weight: 400; font-size: clamp(34px, 4.6vw, 46px); line-height: 1.08; letter-spacing: -0.01em; color: var(--text); overflow-wrap: anywhere; }
  .state { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 14px; }
  .state > :global(.pill) { white-space: normal; }
  .beside { font-size: 14.5px; color: var(--text); min-width: 0; overflow-wrap: anywhere; }
  .label { color: var(--dim); }
  .next { font-weight: 600; }
</style>
