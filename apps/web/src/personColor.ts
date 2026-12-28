const COLORS = 6;

/** The number of a color in styles.css. "index" is the place in the group's list, so it stays the same. */
export function getPersonColor(index: number): number {
  return index % COLORS;
}

export function getInitial(name: string): string {
  return Array.from(name)[0]?.toUpperCase() ?? "";
}
