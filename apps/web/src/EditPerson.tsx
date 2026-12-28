import type { Group, Member } from "@bedamu/shared";
import { useState, type SubmitEvent } from "react";
import { getGroup, removeMember, renameMember, toProblem } from "./api.ts";
import { ConfirmButton } from "./ConfirmButton.tsx";

/** Corrects a name, or removes someone who was added by mistake. */
export function EditPerson({
  code,
  group,
  person,
  isUsed,
  onRenamed,
  onRemoved,
}: {
  code: string;
  group: Group;
  person: Member;
  /** Removing someone who is in an expense or a payment would change the numbers for others. */
  isUsed: boolean;
  onRenamed: (group: Group) => void;
  onRemoved: (group: Group) => void;
}) {
  /** Null until something is typed, so that a friend's new name shows up here too. */
  const [typed, setTyped] = useState<string | null>(null);
  const [problem, setProblem] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const name = (typed ?? person.name).trim();
  const canSave = name !== "" && name !== person.name && !busy;

  async function onSubmit(event: SubmitEvent) {
    event.preventDefault();
    if (!canSave) return;
    setBusy(true);
    setProblem("");
    setStatus("");
    try {
      onRenamed(await rename(code, group, person, name));
      setTyped(null);
      setStatus("Saved.");
    } catch (error) {
      setProblem(toProblem(error).message);
    }
    setBusy(false);
  }

  return (
    <section className="edit-person" aria-labelledby="edit-person">
      <h2 id="edit-person">Change this person</h2>
      <form className="add-name" onSubmit={(event) => void onSubmit(event)}>
        <label htmlFor="person-name">Name</label>
        <div className="row">
          <input
            id="person-name"
            value={typed ?? person.name}
            onChange={(event) => {
              setTyped(event.target.value);
              setStatus("");
            }}
            autoComplete="off"
            autoCapitalize="words"
            enterKeyHint="done"
            maxLength={40}
          />
          <button className="secondary" type="submit" disabled={!canSave}>
            {busy ? "Saving..." : "Save"}
          </button>
        </div>
      </form>
      <p className="problem" role="alert">
        {problem}
      </p>
      <p role="status">{status}</p>
      {isUsed ? (
        <p>
          {person.name} is in an expense or a payment, so they cannot be
          removed. The numbers would change for the others.
        </p>
      ) : group.members.length <= 2 ? (
        <p>A group needs two people, so {person.name} cannot be removed.</p>
      ) : (
        <ConfirmButton
          label={`Remove ${person.name}`}
          explanation={`${person.name} is not in any expense, so no numbers change.`}
          confirmLabel={`Yes, remove ${person.name}`}
          onConfirm={async () => {
            onRemoved(await removeMember(code, person.id));
          }}
        />
      )}
    </section>
  );
}

/** Tried again if the group changed in between, but never over a name that someone else changed. */
async function rename(
  code: string,
  group: Group,
  person: Member,
  name: string,
): Promise<Group> {
  try {
    return await renameMember(code, person.id, name, group.version);
  } catch (error) {
    if (toProblem(error).code !== "stale") throw error;
    const newest = await getGroup(code, null);
    const same = newest?.members.find(({ id }) => id === person.id);
    if (!newest || same?.name !== person.name) throw error;
    return renameMember(code, person.id, name, newest.version);
  }
}
