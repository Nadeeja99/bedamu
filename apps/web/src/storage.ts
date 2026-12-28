import type { ExpenseInput } from "./api.ts";

/** What this browser remembers. It may be cleared at any time, and the link still works then. */

export interface SavedGroup {
  code: string;
  name: string;
  /** Only in the browser that created the group. Needed to reset the link or delete the group. */
  creatorCode?: string;
  /** The new link code of a reset that was started. Kept in case the reply gets lost. */
  nextCode?: string;
}

function read(key: string): unknown {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "null");
  } catch {
    return null;
  }
}

function write(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage can be full or turned off. The app still works from the link.
  }
}

/** Most recently opened first. */
export function getSavedGroups(): SavedGroup[] {
  const saved = read("groups");
  return Array.isArray(saved) ? (saved as SavedGroup[]) : [];
}

export function rememberGroup(group: SavedGroup): void {
  const saved = getSavedGroups();
  const before = saved.find(({ code }) => code === group.code);
  write("groups", [
    { ...before, ...group },
    ...saved.filter(({ code }) => code !== group.code),
  ]);
}

export function getSavedGroup(code: string): SavedGroup | undefined {
  return getSavedGroups().find((group) => group.code === code);
}

export function forgetGroup(code: string): void {
  write(
    "groups",
    getSavedGroups().filter((group) => group.code !== code),
  );
}

/** After a reset, the same group opens with its new code. */
export function replaceCode(code: string, newCode: string): void {
  const groups = getSavedGroups().map(({ nextCode, ...group }) =>
    group.code === code
      ? { ...group, code: newCode }
      : { ...group, ...(nextCode && { nextCode }) },
  );
  write("groups", groups);
}

/** A new expense that has not reached the database yet. */
export interface UnsentExpense {
  expense: ExpenseInput;
  /** For counting how long an entry takes. */
  seconds: number;
  another: boolean;
}

/** Stored by group ID, because the link code can be reset before everything is sent. */
const unsentKey = (groupId: string) => `unsent ${groupId}`;

/** Oldest first. */
export function getUnsent(groupId: string): UnsentExpense[] {
  const saved = read(unsentKey(groupId));
  return Array.isArray(saved) ? (saved as UnsentExpense[]) : [];
}

export function addUnsent(groupId: string, item: UnsentExpense): void {
  write(unsentKey(groupId), [...getUnsent(groupId), item]);
}

export function removeUnsent(groupId: string, expenseId: string): void {
  const left = getUnsent(groupId).filter(
    ({ expense }) => expense.id !== expenseId,
  );
  if (left.length > 0) write(unsentKey(groupId), left);
  else forgetUnsent(groupId);
}

export function forgetUnsent(groupId: string): void {
  try {
    localStorage.removeItem(unsentKey(groupId));
  } catch {
    // Nothing is stored when storage is turned off.
  }
}

/** Removes everything this app stored in this browser. */
export function forgetEverything(): void {
  try {
    localStorage.clear();
  } catch {
    // Nothing is stored when storage is turned off.
  }
}

/** A random ID for counting. It gives no access to anything. */
export function getBrowserId(): string {
  const saved = read("browser");
  if (typeof saved === "string") return saved;
  const id = crypto.randomUUID();
  write("browser", id);
  return id;
}
