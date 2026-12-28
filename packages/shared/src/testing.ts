// Helpers for tests only. Not exported from the package.

/** An expense ID whose leftovers start at the given person, for groups larger than the index. */
export function expenseIdStartingAt(index: number): string {
  return `00000000-0000-4000-8000-0000${index.toString(16).padStart(8, "0")}`;
}

/** Repeatable random values, so a failing test fails again. */
export function randomFrom(seed: number) {
  let state = seed;
  const next = () => {
    // mulberry32
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
  const int = (min: number, max: number) =>
    min + Math.floor(next() * (max - min + 1));

  return {
    int,
    chance: (probability: number) => next() < probability,
    pick: <T>(items: readonly T[]): T => {
      const item = items[int(0, items.length - 1)];
      if (item === undefined) throw new Error("Nothing to pick from");
      return item;
    },
    /** One or more of the items, in their original order. */
    some: <T>(items: readonly T[]): T[] => {
      const always = int(0, items.length - 1);
      return items.filter((_, index) => index === always || next() < 0.6);
    },
  };
}
