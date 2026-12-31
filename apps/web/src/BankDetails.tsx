import type { Member } from "@bedamu/shared";
import { useState, type SubmitEvent } from "react";
import { getBankDetails, saveBankDetails } from "./storage.ts";

/** Optional, for someone who gets money back. It stays in this browser and in the messages the owner sends. */
export function BankDetails({
  code,
  person,
}: {
  code: string;
  person: Member;
}) {
  const [saved, setSaved] = useState(() => getBankDetails(code)[person.id]);
  /** Null while the field is closed. */
  const [typed, setTyped] = useState<string | null>(null);
  const [status, setStatus] = useState("");

  function save(details: string) {
    saveBankDetails(code, person.id, details);
    setSaved(details || undefined);
    setTyped(null);
    setStatus(details ? "Saved in this browser." : "Removed.");
  }

  function onSubmit(event: SubmitEvent) {
    event.preventDefault();
    if (typed?.trim()) save(typed.trim());
  }

  return (
    <div className="bank-details">
      {typed !== null ? (
        <form onSubmit={onSubmit}>
          <label htmlFor="bank-details">Bank details for {person.name}</label>
          <input
            id="bank-details"
            value={typed}
            onChange={(event) => {
              setTyped(event.target.value);
            }}
            aria-describedby="bank-details-hint"
            autoComplete="off"
            enterKeyHint="done"
            placeholder="Bank, account number, name"
            maxLength={120}
            autoFocus
          />
          <p id="bank-details-hint">
            Kept only in this browser. The messages you send can include them.
          </p>
          <div className="row">
            <button
              className="secondary"
              type="submit"
              disabled={!typed.trim()}
            >
              Save bank details
            </button>
            <button
              className="quiet"
              type="button"
              onClick={() => {
                setTyped(null);
              }}
            >
              Cancel
            </button>
          </div>
        </form>
      ) : saved ? (
        <section aria-labelledby="bank-details-title">
          <h2 id="bank-details-title">Bank details</h2>
          <p>{saved}</p>
          <div className="row">
            <button
              className="quiet"
              aria-label="Change bank details"
              onClick={() => {
                setTyped(saved);
                setStatus("");
              }}
            >
              Change
            </button>
            <button
              className="quiet"
              aria-label="Remove bank details"
              onClick={() => {
                save("");
              }}
            >
              Remove
            </button>
          </div>
        </section>
      ) : (
        <button
          className="quiet"
          onClick={() => {
            setTyped("");
            setStatus("");
          }}
        >
          + Add bank details
        </button>
      )}
      <p role="status">{status}</p>
    </div>
  );
}

/** Only for someone who saved bank details. Not every message needs them. */
export function IncludeBankDetails({
  checked,
  onChange,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="switch">
      <input
        type="checkbox"
        role="switch"
        checked={checked}
        onChange={(event) => {
          onChange(event.target.checked);
        }}
      />
      Include bank details
    </label>
  );
}
