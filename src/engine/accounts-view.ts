// The Accounts card's contract (Kiln Accounts and Usage technical design, "Interfaces", Snapshot
// `accounts`): every signed-in agent account, tagged by its place in the run, with each limit
// against that agent's own threshold and what happens next. The server builds it (accounts.ts);
// the page only draws it. Times are UTC.
import type { AgentId } from "../state/records.js";
import type { BillingCard } from "../billing/cards.js";

/** An entry's place in this run (AC-ACCT-02), in the order the card lists them after the lead entry. */
export type AccountTag = "in_use" | "first_choice" | "fallback" | "used_later" | "not_used";

export interface AccountLimit {
  /** The card's name for the limit (technical design, "Limit names"), not the reading's label: "5-hour", "Weekly · Fable", "Cursor models". */
  label: string;
  /** Unknown when the latest attempt failed or couldn't be tied to the signed-in account; Not reported where the provider reports no figure for this plan. Neither carries a percent or a meter. */
  state: "read" | "unknown" | "not_reported";
  percent?: number;
  resetsAt?: string;
  /** A reset day with no time or zone, shown only; no reader gives one now. */
  resetsOn?: string;
  /** At 80% or above. */
  near: boolean;
  /** At or above the entry's `threshold`. */
  past?: true;
  /** The reading's own fields the counted-limits rule reads, copied unchanged. */
  scope?: { by: string; name: string };
  modelSlug?: string;
  limitName?: string;
}

export interface AccountEntry {
  id: string;
  agentId: AgentId;
  agent: string;
  tag: AccountTag;
  /** With tag `fallback`. */
  slot?: 1 | 2;
  /** The activity the tag is about. */
  subject?: string;
  identity?: string;
  plan?: string;
  /** A needed agent that isn't signed in or can't be used. */
  problem?: string;
  /** separate: billed outside a subscription; none: no account to read, as a needed agent not signed in. */
  usage: "read" | "unknown" | "separate" | "none";
  /** An agent the run doesn't need with no account to read: not installed, or signed out. `remedy` says how to install it or sign in (AC-ACCT-01). */
  noAccount?: { reason: "not_installed" | "signed_out"; remedy: string };
  limits: AccountLimit[];
  /**
   * Why the limits read Unknown when the latest attempt didn't fail: Cursor's usage report has no
   * monthly percent, or a reading is too old to use. A failed
   * attempt has its own line (`failed`), so it carries none. The card draws it quietly under the limits.
   */
  usageProblem?: string;
  /** The highest reading, by the rule the launch decision uses to pick the limit it records: the one line of an entry not used by this run. */
  headline?: { label: string; percent: number; resetsAt?: string; resetsOn?: string };
  /**
   * How the account is billed, from its account reading (technical design, "Details and separate
   * charges"): the plan, then the credits or on-demand setting where it has them, as in "Cursor
   * plan. On-demand spending is off." Not in the technical design's list of fields: the billing
   * card's own line says something else, and Cursor's on-demand setting is only in its account reading.
   */
  billingLine?: string;
  /** When the entry's latest attempt finished; absent before its first read. */
  readAt?: string;
  /** The latest attempt failed: `at` is that attempt, so it equals `readAt`. */
  failed?: { at: string; lastGoodAt?: string };
  /** A read a Refresh started for it is in flight. */
  reading?: true;
  /**
   * Only while the threshold setting is in force. With In parallel chosen it is the figure in
   * force now, for the phases on the account (Kiln Parallel Phases AC-THRESH-01, AC-THRESH-02).
   */
  threshold?: number;
  /**
   * With In parallel chosen and the threshold setting in force: the agent's own threshold, the
   * number chosen and the phases on it now, from which the line beneath its limits states the rule
   * (`fallsBackWords`; Kiln Parallel Phases AC-THRESH-02).
   */
  rule?: { own: number; maximum: number; phases: number };
  /** While more than one phase holds a place, how many are on this account: "In use by 2 phases" (Kiln Parallel Phases AC-CARD-01). */
  phases?: number;
  /**
   * On the lead entry only (AC-NEXT-02). `meets`, with In parallel chosen, is the figure the next
   * activity would meet on this account when it differs from `threshold`, and `metPast` that the
   * limit is at or above it (Kiln Parallel Phases AC-THRESH-02).
   */
  next?: { state: "close" | "past" | "close_to_limit"; limit: string; activity?: string; to?: { agentId: AgentId; agent: string }; stays?: true; meets?: number; metPast?: true };
  /**
   * AC-NEXT-03: `started` false while the heads-up names the subject; the limit and its reset only
   * while that limit reads past its threshold. With In parallel chosen a started session carries
   * `met`, the figure its first choice met, and `limit` then always names the limit.
   */
  handedOver?: HandedOver;
  /** While more than one phase holds a place: each of them that started on a fallback because of this account's limit, with the figure it met (Kiln Parallel Phases AC-THRESH-02). */
  phasesHandedOver?: HandedOver[];
  /** The entry's billing card, as `billingCards[]` carries it. */
  billing?: BillingCard;
  /** The line on how to switch accounts, in the lead entry on Paused. */
  switchAccount?: true;
}

export interface HandedOver { started: boolean; activity: string; to: { agentId: AgentId; agent: string }; limit?: string; resetsAt?: string; resetsOn?: string; met?: number }

export interface AccountsView {
  /** The oldest of the entries' `readAt`; absent when none has one. */
  readAt?: string;
  /** A read a Refresh started, from the page or `kiln account --refresh`, is in flight. */
  reading: boolean;
  entries: AccountEntry[];
}
