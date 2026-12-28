import type { Group } from "@bedamu/shared";
import { useState, type SubmitEvent } from "react";
import {
  deleteGroup,
  getGroup,
  resetLink,
  toProblem,
  updateGroup,
} from "./api.ts";
import { newCode } from "./codes.ts";
import { ConfirmButton } from "./ConfirmButton.tsx";
import { CurrencyField } from "./CurrencyField.tsx";
import { MyGroups } from "./MyGroups.tsx";
import { closeForm, goToStart, replaceWithGroup } from "./route.ts";
import {
  forgetGroup,
  forgetUnsent,
  getSavedGroup,
  rememberGroup,
  replaceCode,
} from "./storage.ts";

export function MenuPage({
  code,
  group,
  hasUnsent,
  onChanged,
  onClose,
}: {
  code: string;
  group: Group;
  hasUnsent: boolean;
  onChanged: (group: Group) => void;
  onClose: () => void;
}) {
  const [creatorCode] = useState(() => getSavedGroup(code)?.creatorCode);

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
    <main className="page">
      <header className="bar">
        <h1>Menu</h1>
        <button className="quiet" onClick={onClose}>
          Back
        </button>
      </header>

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

      <MyGroups openCode={code} />
      <a className="secondary" href="/">
        Start a new group
      </a>

      {creatorCode && (
        <section className="creator" aria-labelledby="creator">
          <h2 id="creator">You started this group</h2>
          <p>Only this browser can do the following.</p>
          <ConfirmButton
            label="Reset the link"
            explanation="The old link stops working for everyone, including friends who have it open. People and expenses stay. Send the new link afterwards."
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
      <a className="quiet privacy-link" href="/privacy">
        Privacy
      </a>
    </main>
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
