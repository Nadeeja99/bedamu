import { useState } from "react";
import { getSavedGroups } from "./storage.ts";

/** The groups this browser opened before, without the one that is open now. */
export function MyGroups({ openCode }: { openCode?: string }) {
  const [groups] = useState(() =>
    getSavedGroups().filter(({ code }) => code !== openCode),
  );
  if (groups.length === 0) return null;
  return (
    <section aria-labelledby="my-groups">
      <h2 id="my-groups">{openCode ? "My other groups" : "My groups"}</h2>
      <ul className="links">
        {groups.map(({ code, name }) => (
          <li key={code}>
            <a href={`/g#${code}`}>{name}</a>
          </li>
        ))}
      </ul>
    </section>
  );
}
