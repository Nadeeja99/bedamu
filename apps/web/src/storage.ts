/** What this browser remembers. It may be cleared at any time, and the link still works then. */

export interface SavedGroup {
  code: string;
  name: string;
  /** Only in the browser that created the group. Needed to reset the link or delete the group. */
  creatorCode?: string;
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

/** A random ID for counting. It gives no access to anything. */
export function getBrowserId(): string {
  const saved = read("browser");
  if (typeof saved === "string") return saved;
  const id = crypto.randomUUID();
  write("browser", id);
  return id;
}
