<script lang="ts">
  // Phase detail's Progress panel (PRD AC-WATCH-04): the six steps down the page, each started
  // step with the time it started and what Kiln saw (assumptions UI-010 item 11), each unreached
  // step with what starts it. The current step keeps its spinner only while the session runs
  // (UI-010 item 2). A step the phase skips says it was turned off in the PRD's settings, when the
  // phase started or, before it has, now, in place of what would start it; a step that ran though
  // the phase was asked to skip it says so and names what Kiln saw, the reviewer subagent for the
  // two reviews or the skill for the refactor pass (Kiln Optional Implementation Steps AC-SHOW-01,
  // AC-SHOW-02, mockup 6 A and B).
  import { stepTime } from "../lib/time.js";
  import Icon from "./Icon.svelte";

  type Step = { name: string; state: "finished" | "current" | "unreached" | "observed" | "unobserved" | "skipped"; startedAt?: string; askedToSkip?: true };
  let { steps, live, reviewerWorking = false, followUp = false, phaseStarted = true, now }: { steps: Step[]; live: boolean; reviewerWorking?: boolean; followUp?: boolean; phaseStarted?: boolean; now: number } = $props();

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

<section class="card progress">
  <div class="head"><span class="eyebrow">Progress</span><span class="source">Read from the session’s tool calls and Git</span></div>
  {#if followUp}<div class="current follow-up">{#if live}<Icon name="spinner" size={14} spin />{/if}Follow-up <span>Continuing the same session after your reply or resume.</span></div>{/if}
  <ol>
    {#each steps as step, index (step.name)}
      <li class={step.state}>
        <span class="rail">
          <span class="dot">{#if step.state === "finished"}<Icon name="check" strokeWidth={2.1} />{:else if step.state === "current" && live}<Icon name="spinner" size={14} spin />{/if}</span>
          {#if index < steps.length - 1}<span class="rule"></span>{/if}
        </span>
        <span class="words"><span class="name">{#if step.state === "skipped"}<s>{step.name}</s><span class="mark">skipped</span>{:else}{step.name}{#if step.askedToSkip}<span class="mark">asked to skip</span>{/if}{/if}</span><span class="line">{lineOf(step)}</span></span>
        <span class="when mono">{#if step.startedAt}{stepTime(step.startedAt, new Date(now))}<span>{seenOf(step)}</span>{/if}</span>
      </li>
    {/each}
  </ol>
  <p class="note">{steps.some(step => step.state === "observed" || step.state === "unobserved") ? "Recorded activity does not prove a step finished. Unobserved steps stay unobserved when later work appears. Completion still depends on Kiln’s checks." : "Kiln can see a skill start but not when it ends, so a step counts as finished once the next one starts. No skill writes status for Kiln."}</p>
</section>

<style>
  .follow-up { display: flex; align-items: center; gap: 8px; color: var(--red); }
  .follow-up span { color: var(--muted); font-size: 13px; }
  .progress { gap: 18px; }
  .head { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: baseline; gap: 8px 16px; }
  .source { font-size: 13px; color: var(--dim); white-space: nowrap; }
  ol { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; }
  li { display: grid; grid-template-columns: 28px minmax(0, 1fr) auto; gap: 0 14px; align-items: stretch; }
  .rail { display: flex; flex-direction: column; align-items: center; }
  .dot { width: 28px; height: 28px; border-radius: 999px; display: inline-flex; align-items: center; justify-content: center; box-sizing: border-box; }
  .finished .dot { background: var(--deep); border: 1px solid var(--line-stronger); color: var(--muted); }
  .current .dot { background: var(--red); color: var(--bg); }
  .unreached .dot { border: 1px dashed var(--line-stronger); }
  .rule { flex: 1 1 auto; width: 1px; background: var(--line-stronger); margin-top: 4px; }
  .words { display: flex; flex-direction: column; gap: 3px; padding: 3px 0 22px; }
  .name { font-size: 15px; font-weight: 500; color: var(--text); }
  .current .name { font-weight: 600; color: var(--red); }
  .unreached .name, .skipped .name { color: var(--dim); }
  .skipped .dot { border: 1px dashed var(--line-stronger); }
  .skipped .line { color: var(--dim); }
  .mark { margin-left: 8px; font-size: 12px; font-weight: 400; color: var(--amber); }
  .line { font-size: 13.5px; color: var(--muted); overflow-wrap: anywhere; }
  .unreached .line { color: var(--dim); }
  .when { display: flex; flex-direction: column; align-items: flex-end; gap: 2px; padding-top: 4px; font-size: 12px; color: var(--dim); white-space: nowrap; }
  .note { margin: 0; font-size: 12.5px; color: var(--dim); line-height: 1.6; text-wrap: pretty; }
</style>
