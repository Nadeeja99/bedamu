import { getInitial, getPersonColor } from "./personColor.ts";

/**
 * A colored circle with the first letter of a name. The name is always written beside it, so screen
 * readers skip it. "index" is the place in the group's list, so a person keeps the same color.
 */
export function Avatar({ name, index }: { name: string; index: number }) {
  return (
    <span
      className={`avatar color-${String(getPersonColor(index))}`}
      aria-hidden="true"
    >
      {getInitial(name)}
    </span>
  );
}
