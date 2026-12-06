// The Accounts card's entries for a run's pages (Kiln Accounts and Usage technical design, "The
// Accounts Card"): the snapshot's `accounts`.
import type { AccountsView } from "./accounts-view.js";
import type { Engine } from "./engine.js";

/** The run's `accounts`. Until the entries are built from the engine's account readings, the card has none. */
// eslint-disable-next-line @typescript-eslint/no-unused-vars -- the builder that replaces this body reads the engine.
export function accountsView(engine: Engine): AccountsView {
  return { reading: false, entries: [] };
}
