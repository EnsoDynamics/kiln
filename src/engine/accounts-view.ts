// The Accounts card's contract (Kiln Accounts and Usage technical design, "Interfaces", Snapshot
// `accounts`): every signed-in agent account, tagged by its place in the run, with each limit
// against that agent's own threshold and what happens next. The server builds it (accounts.ts);
// the page only draws it. Times are UTC.
import type { AgentId } from "../state/records.js";
import type { BillingCard } from "../billing/cards.js";

/** An entry's place in this run (AC-ACCT-02), in the order the card lists them after the lead entry. */
export type AccountTag = "in_use" | "first_choice" | "fallback" | "used_later" | "not_used";

/** A Cursor pool, as a limit's scope names it. */
export type CursorPoolScope = { by: "pool"; name: "cursor_models" | "other_models" };

export interface AccountLimit {
  /** The card's name for the limit (technical design, "Limit names"), not the reading's label: "5-hour", "Weekly · Fable", "Other models". */
  label: string;
  /** Unknown when the latest attempt failed or couldn't be tied to the signed-in account; Not reported where the provider reports no figure for this plan. Neither carries a percent or a meter. */
  state: "read" | "unknown" | "not_reported";
  percent?: number;
  resetsAt?: string;
  /** Cursor's reset day, a day with no time or zone, shown as the panel gives it. */
  resetsOn?: string;
  /** At 80% or above. */
  near: boolean;
  /** At or above the entry's `threshold`. */
  past?: true;
  /** The reading's own fields the counted-limits rule reads, copied unchanged. */
  scope?: CursorPoolScope | { by: string; name: string };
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
   * Why the limits read Unknown when the latest attempt didn't fail: Cursor's usage panel doesn't
   * name its pools, there is no `tmux`, a reading too old to use, or no figure for a pool. A failed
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
  /** Only while the threshold setting is in force. */
  threshold?: number;
  /** On the lead entry only (AC-NEXT-02). */
  next?: { state: "close" | "past" | "close_to_limit"; limit: string; activity?: string; to?: { agentId: AgentId; agent: string }; stays?: true };
  /** AC-NEXT-03: `started` false while the heads-up names the subject; the limit and its reset only while that limit reads past its threshold. */
  handedOver?: { started: boolean; activity: string; to: { agentId: AgentId; agent: string }; limit?: string; resetsAt?: string; resetsOn?: string };
  /** The entry's billing card, as `billingCards[]` carries it. */
  billing?: BillingCard;
  /** The line on how to switch accounts, in the lead entry on Paused. */
  switchAccount?: true;
}

export interface AccountsView {
  /** The oldest of the entries' `readAt`; absent when none has one. */
  readAt?: string;
  /** A read a Refresh started, from the page or `kiln account --refresh`, is in flight. */
  reading: boolean;
  entries: AccountEntry[];
}
