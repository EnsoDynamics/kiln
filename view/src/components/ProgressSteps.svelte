<script lang="ts">
  // The steps of a phase on its session's page (Kiln Follow Your Run UI AC-SESSION-01): each with the
  // time it started, and a press away what Kiln saw, or for an unreached step what starts it. The
  // current step keeps its spinner only while the session runs. A step the phase skips says it was turned off in the PRD's settings, when the
  // phase started or, before it has, now, in place of what would start it; a step that ran though
  // the phase was asked to skip it says so and names what Kiln saw, the reviewer subagent for the
  // two reviews or the skill for the refactor pass (Kiln Optional Implementation Steps AC-SHOW-01,
  // AC-SHOW-02, mockup 6 A and B).
  import { clockTime } from "../lib/time.js";
  import Icon from "./Icon.svelte";

  type Step = { name: string; state: "finished" | "current" | "unreached" | "observed" | "unobserved" | "skipped"; startedAt?: string; askedToSkip?: true };
  // `halted`: the session has stopped, so the step it was on is amber.
  let { steps, live, halted = false, reviewerWorking = false, followUp = false, phaseStarted = true, now }: { steps: Step[]; live: boolean; halted?: boolean; reviewerWorking?: boolean; followUp?: boolean; phaseStarted?: boolean; now: number } = $props();

  const uid = $props.id();

  const STARTED: Record<string, { line: string; seen: string }> = {
    Build: { line: "implement-from-requirements skill started", seen: "skill call" },
    "Deliverable review": { line: "deliverable-review skill started", seen: "skill call" },
    "Test hardening": { line: "test-hardening skill started", seen: "skill call" },
    "Test & commit": { line: "git commit after test hardening seen", seen: "Bash call" },
    "Refactor pass": { line: "refactor-pass skill started", seen: "skill call" },
    Push: { line: "git push seen", seen: "Bash call" },
  };
  const WAITING: Record<string, string> = {
    Build: "Starts when the session calls the implement-from-requirements skill",
    "Deliverable review": "Starts when the session calls the deliverable-review skill",
    "Test hardening": "Starts when the session calls the test-hardening skill",
    "Test & commit": "Starts at the session’s first git commit after test hardening. The full test suite runs first, so it can take a while.",
    "Refactor pass": "Starts when the session calls the refactor-pass skill. It commits its own change, if it makes one; most often it makes none.",
    Push: "Kiln sees the session’s git push, which sends the feature commit and any refactor commit",
  };

  // What Kiln saw of a step run though the phase was asked to skip it (technical design, "Seeing a Step Run Anyway").
  const RAN_ANYWAY: Record<string, { line: string; seen: string }> = {
    "Deliverable review": { line: "deliverable-review’s reviewer subagent started", seen: "reviewer subagent" },
    "Test hardening": { line: "test-hardening’s reviewer subagent started", seen: "reviewer subagent" },
    "Refactor pass": { line: "refactor-pass skill started", seen: "skill call" },
  };
  const ASKED = "This phase was asked to skip it.";
  const seenOf = (step: Step) => (step.askedToSkip ? RAN_ANYWAY[step.name]?.seen : undefined) ?? STARTED[step.name]?.seen;

  function lineOf(step: Step): string {
    if (step.state === "skipped") return phaseStarted ? "Turned off in this PRD’s settings when the phase started" : "Turned off in this PRD’s settings, so this phase will skip it";
    if (step.askedToSkip && RAN_ANYWAY[step.name]) {
      const working = step.name === "Deliverable review" && step.state === "current" && reviewerWorking && live ? "; it is working" : "";
      return `${RAN_ANYWAY[step.name]!.line}${working}. ${ASKED}`;
    }
    if (step.state === "unobserved") return "Unobserved — no reliable activity evidence";
    if (step.state === "observed") return "Activity observed; completion unobserved";
    // With test hardening skipped, the full test suite still runs before the commit.
    if (step.state === "unreached" && step.name === "Test & commit" && steps.some(one => one.name === "Test hardening" && one.state === "skipped")) return "Starts at the session’s first git commit after the full test suite runs, so it can take a while.";
    if (step.state === "unreached") return WAITING[step.name] ?? "";
    const line = STARTED[step.name]?.line ?? "";
    return step.name === "Deliverable review" && step.state === "current" && reviewerWorking && live ? `${line}; its reviewer subagent is working` : line;
  }
</script>

<section class="card progress" aria-labelledby="{uid}-h">
  <h2 id="{uid}-h" class="eyebrow">Steps of this phase</h2>
  <ol class:halted>
    {#each steps as step (step.name)}
      <li class={step.state}>
        <!-- What needs saying about a step is open; the rest is a press away. -->
        <details open={step.state === "skipped" || step.askedToSkip}>
          <summary><span class="dot">{#if step.state === "finished"}<Icon name="check" size={12} strokeWidth={2} />{:else if step.state === "current" && live}<Icon name="spinner" size={12} spin />{/if}</span>
            <span class="name">{#if step.state === "skipped"}<s>{step.name}</s><span class="mark">skipped</span>{:else}{step.name}{#if step.askedToSkip}<span class="mark">asked to skip</span>{/if}{#if step.state === "observed" || step.state === "unobserved"}<span class="mark plain">{step.state}</span>{/if}{/if}</span>
            {#if step.startedAt}<span class="when mono">{clockTime(step.startedAt, new Date(now))}</span>{/if}</summary>
          {#if lineOf(step)}<p>{lineOf(step)}{#if step.startedAt && seenOf(step)}{" "}({seenOf(step)}){/if}</p>{/if}
        </details>
      </li>
    {/each}
    {#if followUp}<li class="current"><span class="row"><span class="dot">{#if live}<Icon name="spinner" size={12} spin />{/if}</span><span class="name">Follow-up</span></span><p>Continuing the same session after your reply or resume.</p></li>{/if}
  </ol>
  <details class="how"><summary>How Kiln knows</summary><p>{steps.some(step => step.state === "observed" || step.state === "unobserved") ? "Recorded activity does not prove a step finished. Unobserved steps stay unobserved when later work appears. Completion still depends on Kiln’s checks." : "Kiln reads the session’s tool calls and Git. It can see a skill start but not when it ends, so a step counts as finished once the next one starts. No skill writes status for Kiln."}</p></details>
</section>

<style>
  .progress { gap: 6px; padding: 20px 22px; }
  ol { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; }
  summary { list-style: none; cursor: pointer; }
  summary::-webkit-details-marker { display: none; }
  li summary, .row { display: grid; grid-template-columns: 14px minmax(0, 1fr) auto; gap: 0 6px; align-items: center; min-height: 34px; }
  .row { display: grid; }
  .dot { display: inline-flex; justify-content: center; color: var(--muted); }
  .name { font-size: 14.5px; color: var(--muted); }
  li summary:hover .name { color: var(--text); }
  .current .name, .current .dot { color: var(--red); }
  .halted .current .name { color: var(--amber); }
  .current .name { font-weight: 600; }
  .unreached .name, .skipped .name { color: var(--dim); }
  .mark { margin-left: 8px; font-size: 12px; font-weight: 400; color: var(--amber); }
  .mark.plain { color: var(--dim); }
  .when { font-size: 12px; color: var(--dim); white-space: nowrap; }
  p { margin: 0; padding: 0 0 8px 20px; font-size: 13px; line-height: 1.5; color: var(--dim); overflow-wrap: anywhere; }
  .how summary { font-size: 13px; color: var(--dim); text-decoration: underline; text-underline-offset: 3px; min-height: 32px; display: flex; align-items: center; }
  .how p { padding-left: 0; }
</style>
