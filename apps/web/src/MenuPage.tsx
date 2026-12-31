import type { Group } from "@bedamu/shared";
import { useRef, useState, type SubmitEvent } from "react";
import {
  deleteGroup,
  getGroup,
  resetLink,
  setFriendsCanEdit,
  toProblem,
  updateGroup,
  type NewGroup,
} from "./api.ts";
import { newCode } from "./codes.ts";
import { ConfirmButton } from "./ConfirmButton.tsx";
import { CurrencyField } from "./CurrencyField.tsx";
import { longDate } from "./dates.ts";
import { MyGroups } from "./MyGroups.tsx";
import { PanelBar } from "./PanelBar.tsx";
import {
  closeForm,
  getOwnerLink,
  goToStart,
  replaceWithGroup,
} from "./route.ts";
import { isApplePhone } from "./saveFile.ts";
import { newGroup, startGroup } from "./startGroup.ts";
import {
  forgetGroup,
  forgetUnsent,
  getBankDetails,
  getSavedGroup,
  rememberGroup,
  replaceCode,
  saveBankDetails,
} from "./storage.ts";

export function MenuPage({
  code,
  group,
  creatorCode,
  hasUnsent,
  onChanged,
  onClose,
}: {
  code: string;
  group: Group;
  /** Undefined for friends. */
  creatorCode: string | undefined;
  hasUnsent: boolean;
  onChanged: (group: Group) => void;
  onClose: () => void;
}) {
  async function reset(creator: string) {
    // Remembered first. If the reply gets lost, this browser can still find the group.
    const next = getSavedGroup(code)?.nextCode ?? newCode();
    rememberGroup({ code, name: group.name, nextCode: next });
    await resetLink(code, creator, next);
    replaceCode(code, next);
    closeForm(() => {
      replaceWithGroup(next, "share");
    });
  }

  async function remove(creator: string) {
    try {
      await deleteGroup(code, creator);
    } catch (error) {
      // Already deleted, and only the reply got lost.
      if (toProblem(error).code !== "not_found") throw error;
    }
    forgetGroup(code);
    forgetUnsent(group.id);
    closeForm(goToStart);
  }

  return (
    <div className="panel">
      <PanelBar title="Menu" onClose={onClose} />

      {(creatorCode ?? group.friends_can_edit) && (
        <GroupDetails
          code={code}
          group={group}
          canChangeCurrency={
            group.expenses.length === 0 &&
            group.payments.length === 0 &&
            !hasUnsent
          }
          onSaved={(next) => {
            onChanged(next);
            onClose();
          }}
        />
      )}
      {creatorCode && (
        <WhoCanEdit
          code={code}
          creatorCode={creatorCode}
          group={group}
          onChanged={onChanged}
        />
      )}

      <MyGroups openCode={code} />
      <SamePeople code={code} group={group} />
      <a className="secondary" href="/">
        Start a new group
      </a>

      {creatorCode && (
        <section className="creator" aria-labelledby="creator">
          <h2 id="creator">You started this group</h2>
          <p>Friends cannot do the following.</p>
          <ConfirmButton
            label="Reset the link"
            explanation="The old link stops working for everyone, including friends who have it open. People and expenses stay. Send the new link afterwards, and copy your owner link again."
            confirmLabel="Yes, reset the link"
            onConfirm={() => reset(creatorCode)}
          />
          <ConfirmButton
            label="Delete the group"
            explanation="This deletes the group with all its expenses for everyone. You cannot undo it."
            confirmLabel="Yes, delete it for everyone"
            onConfirm={() => remove(creatorCode)}
          />
        </section>
      )}
      <nav className="row about" aria-label="About">
        <a className="quiet" href="/terms">
          Terms
        </a>
        <a className="quiet" href="/privacy">
          Privacy
        </a>
      </nav>
    </div>
  );
}

/** For the next night out with the same friends. Whoever taps this owns the new group. */
function SamePeople({ code, group }: { code: string; group: Group }) {
  const [bankDetails] = useState(() => getBankDetails(code));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const lastRequest = useRef<NewGroup>(null);

  async function start() {
    lastRequest.current ??= newGroup(
      group.members.map((member) => member.name),
      longDate(),
      group.currency,
    );
    const request = lastRequest.current;
    setBusy(true);
    setMessage("");
    try {
      await startGroup(request);
      for (const { id, name } of request.members) {
        // By name, because the people can change before a second try. A name is only once in a group.
        const before = group.members.find((member) => member.name === name);
        const details = before && bankDetails[before.id];
        if (details) saveBankDetails(request.code, id, details);
      }
      // Takes the place of the menu, so Back returns to the group that was open.
      replaceWithGroup(request.code, "new");
    } catch (error) {
      setMessage(toProblem(error).message);
      setBusy(false);
    }
  }

  return (
    <section className="same-people" aria-labelledby="same-people">
      <h2 id="same-people">Same people again?</h2>
      <p>
        {Object.keys(bankDetails).length > 0
          ? "This copies the names, the currency and your saved bank details, but no expenses."
          : "This copies the names and the currency, but no expenses."}{" "}
        The new group has its own link.
      </p>
      <button
        className="secondary"
        disabled={busy}
        onClick={() => void start()}
      >
        {busy ? "Starting..." : "New group with the same people"}
      </button>
      <p className="problem" role="alert">
        {message}
      </p>
    </section>
  );
}

/** For the owner only. */
function WhoCanEdit({
  code,
  creatorCode,
  group,
  onChanged,
}: {
  code: string;
  creatorCode: string;
  group: Group;
  onChanged: (group: Group) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [status, setStatus] = useState("");
  const [showLink, setShowLink] = useState(false);
  const link = getOwnerLink(code, creatorCode);

  async function change(friendsCanEdit: boolean) {
    setBusy(true);
    setMessage("");
    try {
      onChanged(await setFriendsCanEdit(code, creatorCode, friendsCanEdit));
    } catch (error) {
      setMessage(toProblem(error).message);
    }
    setBusy(false);
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      setStatus("Copied. Keep it private.");
    } catch {
      setShowLink(true);
      setStatus("Could not copy. Select the link above instead.");
    }
  }

  return (
    <section className="who-can-edit" aria-labelledby="who-can-edit">
      <h2 id="who-can-edit">Who can edit</h2>
      <label className="switch">
        <input
          type="checkbox"
          role="switch"
          checked={group.friends_can_edit}
          disabled={busy}
          aria-describedby="friends-can-edit"
          onChange={(event) => void change(event.target.checked)}
        />
        Friends can edit
      </label>
      <p id="friends-can-edit">
        {group.friends_can_edit
          ? "Anyone with the group link can add and change expenses, people and payments."
          : "Only you can change this group. Friends with the link can see everything."}
      </p>
      <p className="problem" role="alert">
        {message}
      </p>

      <h3>Your owner link</h3>
      <p>
        Save it somewhere private, such as your own notes. You need it to edit
        on another phone, or if this browser forgets the group. An iPhone can
        forget it after a week without a visit. Anyone who has this link can
        change and delete the group.
      </p>
      {/* That app has its own storage, so it does not know who owns the group. */}
      {isApplePhone() && (
        <p>
          Adding Bedamu to your home screen? Turn off "Open as Web App" there.
          Otherwise you cannot edit this group from the icon.
        </p>
      )}
      {showLink && <p className="share-message">{link}</p>}
      <button className="secondary" onClick={() => void copy()}>
        Copy my owner link
      </button>
      <p role="status">{status}</p>
    </section>
  );
}

function GroupDetails({
  code,
  group,
  canChangeCurrency,
  onSaved,
}: {
  code: string;
  group: Group;
  canChangeCurrency: boolean;
  onSaved: (group: Group) => void;
}) {
  const [before] = useState(group);
  const [name, setName] = useState(group.name);
  const [currency, setCurrency] = useState(group.currency);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function save() {
    const change = (to: Group) =>
      updateGroup(code, {
        ...to,
        name: name.trim(),
        currency: canChangeCurrency ? currency : to.currency,
      });
    try {
      return await change(group);
    } catch (error) {
      if (toProblem(error).code !== "stale") throw error;
      // A friend changed something. That only matters here if it was the name or the currency.
      const newest = await getGroup(code, null);
      if (newest?.name !== before.name || newest.currency !== before.currency) {
        throw error;
      }
      return change(newest);
    }
  }

  async function onSubmit(event: SubmitEvent) {
    event.preventDefault();
    if (!name.trim() || busy) return;
    setBusy(true);
    setMessage("");
    try {
      onSaved(await save());
    } catch (error) {
      setMessage(toProblem(error).message);
    }
    setBusy(false);
  }

  const isChanged = name.trim() !== group.name || currency !== group.currency;
  return (
    <form className="options" onSubmit={(event) => void onSubmit(event)}>
      <div>
        <label htmlFor="group-name">Group name</label>
        <input
          id="group-name"
          value={name}
          onChange={(event) => {
            setName(event.target.value);
          }}
          autoComplete="off"
          enterKeyHint="done"
          maxLength={80}
        />
      </div>
      {canChangeCurrency && (
        <CurrencyField value={currency} onChange={setCurrency} />
      )}
      <p className="problem" role="alert">
        {message}
      </p>
      <button
        className="button"
        type="submit"
        disabled={!isChanged || !name.trim() || busy}
      >
        {busy ? "Saving..." : "Save"}
      </button>
    </form>
  );
}
