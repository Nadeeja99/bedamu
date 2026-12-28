import { useState } from "react";
import { ConfirmButton } from "./ConfirmButton.tsx";
import { forgetGroup, getSavedGroups } from "./storage.ts";

/** The groups this browser opened before, without the one that is open now. */
export function MyGroups({ openCode }: { openCode?: string }) {
  const [groups, setGroups] = useState(() =>
    getSavedGroups().filter(({ code }) => code !== openCode),
  );
  const [status, setStatus] = useState("");
  if (groups.length === 0 && !status) return null;
  return (
    <section aria-labelledby="my-groups">
      <h2 id="my-groups">{openCode ? "My other groups" : "My groups"}</h2>
      <ul className="links">
        {groups.map(({ code, name, creatorCode }) => (
          <li key={code}>
            <a href={`/g#${code}`}>{name}</a>
            <ConfirmButton
              small
              label={`Remove ${name} from this list`}
              explanation={
                creatorCode
                  ? "You started this group. Without your owner link, you can never change or delete it again. To keep that right, open the group and copy your owner link in the menu first. The group itself stays."
                  : "This only changes the list in this browser. The group stays, and its link opens it again."
              }
              confirmLabel="Yes, remove it from the list"
              onConfirm={() => {
                forgetGroup(code);
                setGroups(groups.filter((group) => group.code !== code));
                setStatus(`${name} is no longer in the list.`);
              }}
            />
          </li>
        ))}
      </ul>
      <p role="status">{status}</p>
    </section>
  );
}
