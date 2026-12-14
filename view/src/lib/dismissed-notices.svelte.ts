// Notices the person dismissed, remembered in this browser so a reload doesn't bring them back.
// Kiln's record is untouched: another browser still shows them until they are old news.
//   dismissNotice("/customer-returns|2026-10-27T15:00:00Z"); isDismissed("/customer-returns|2026-10-27T15:00:00Z") // true
const STORAGE_KEY = "kiln.dismissed-notices";
const LIMIT = 50;

// A stored value that isn't a list of keys (edited by hand, an older format) starts the list afresh.
const stored: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "[]");
const dismissed = $state<string[]>(Array.isArray(stored) ? stored.filter((key): key is string => typeof key === "string") : []);

export const isDismissed = (key: string): boolean => dismissed.includes(key);

export function dismissNotice(key: string): void {
  if (dismissed.includes(key)) return;
  dismissed.push(key);
  // Only the newest are kept; an old key's notice is long gone from every record.
  if (dismissed.length > LIMIT) dismissed.splice(0, dismissed.length - LIMIT);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(dismissed));
}
