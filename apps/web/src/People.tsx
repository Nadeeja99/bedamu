import type { Group, Member } from "@bedamu/shared";
import { useState, type SubmitEvent } from "react";
import { addMember, toProblem } from "./api.ts";
import { Avatar } from "./Avatar.tsx";

/** The people in the group. Tap one to see their items, or add one more. */
export function People({
  code,
  members,
  canEdit,
  onOpen,
  onChanged,
}: {
  code: string;
  members: Member[];
  canEdit: boolean;
  onOpen: (memberId: string) => void;
  onChanged: (group: Group) => void;
}) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [id, setId] = useState(() => crypto.randomUUID());
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: SubmitEvent) {
    event.preventDefault();
    if (!name.trim() || busy) return;
    setBusy(true);
    try {
      // The ID stays the same until this works, so trying again cannot add someone twice.
      onChanged(await addMember(code, id, name));
      setId(crypto.randomUUID());
      setName("");
      setMessage("");
      setOpen(false);
    } catch (error) {
      setMessage(toProblem(error).message);
    }
    setBusy(false);
  }

  return (
    <>
      <ul className="people" aria-label="People">
        {members.map((member, index) => (
          <li key={member.id}>
            <button
              className="chip person"
              onClick={() => {
                onOpen(member.id);
              }}
            >
              <Avatar name={member.name} index={index} />
              {member.name}
            </button>
          </li>
        ))}
        {canEdit && !open && (
          <li>
            <button
              className="chip add"
              aria-label="Add a person"
              onClick={() => {
                setOpen(true);
              }}
            >
              +
            </button>
          </li>
        )}
      </ul>
      {canEdit && open && (
        <form className="add-name" onSubmit={(event) => void onSubmit(event)}>
          <label htmlFor="new-person">Name</label>
          <div className="row">
            <input
              id="new-person"
              value={name}
              onChange={(event) => {
                setName(event.target.value);
              }}
              autoComplete="off"
              autoCapitalize="words"
              enterKeyHint="done"
              maxLength={40}
              autoFocus
            />
            <button className="secondary" type="submit" disabled={busy}>
              Add
            </button>
            <button
              className="quiet"
              type="button"
              onClick={() => {
                setOpen(false);
                setMessage("");
              }}
            >
              Cancel
            </button>
          </div>
          <p className="problem" role="alert">
            {message}
          </p>
        </form>
      )}
    </>
  );
}
