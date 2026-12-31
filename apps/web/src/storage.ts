import type { ExpenseInput } from "./api.ts";

/** What this browser remembers. It may be cleared at any time, and the link still works then. */

export interface SavedGroup {
  code: string;
  name: string;
  /** Only in the browsers of the owner. It proves that the group is theirs. */
  creatorCode?: string;
  /** The new link code of a reset that was started. Kept in case the reply gets lost. */
  nextCode?: string;
  /** Opening the group is counted once in each browser. */
  counted?: true;
  /** By person. Never sent to the database. */
  bankDetails?: BankDetailsByPerson;
}

export type BankDetailsByPerson = Readonly<Partial<Record<string, string>>>;

/** Used when storage is full or turned off. The owner can then still edit until the page closes. */
const memory = new Map<string, string>();

function read(key: string): unknown {
  try {
    return JSON.parse(memory.get(key) ?? localStorage.getItem(key) ?? "null");
  } catch {
    return null;
  }
}

function write(key: string, value: unknown): void {
  const text = JSON.stringify(value);
  try {
    localStorage.setItem(key, text);
    memory.delete(key);
  } catch {
    memory.set(key, text);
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

/** From an owner link. A code that is already here stays, so a wrong link cannot replace it. */
export function rememberOwner(code: string, creatorCode: string): void {
  const saved = getSavedGroup(code);
  rememberGroup({
    code,
    // The real name follows when the group has loaded.
    name: saved?.name ?? "My group",
    creatorCode: saved?.creatorCode ?? creatorCode,
  });
}

export function markCounted(code: string): void {
  // The group may have been forgotten in the meantime.
  const saved = getSavedGroup(code);
  if (saved) rememberGroup({ ...saved, counted: true });
}

export function getBankDetails(code: string): BankDetailsByPerson {
  return getSavedGroup(code)?.bankDetails ?? {};
}

/** Empty details remove what was saved. */
export function saveBankDetails(
  code: string,
  memberId: string,
  details: string,
): void {
  const saved = getSavedGroup(code);
  if (!saved) return;
  const bankDetails = { ...saved.bankDetails, [memberId]: details };
  rememberGroup({
    ...saved,
    bankDetails: Object.fromEntries(
      Object.entries(bankDetails).filter(([, text]) => text),
    ),
  });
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
  memory.delete(unsentKey(groupId));
  try {
    localStorage.removeItem(unsentKey(groupId));
  } catch {
    // Nothing is stored when storage is turned off.
  }
}

/** Removes everything this app stored in this browser. */
export function forgetEverything(): void {
  memory.clear();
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
