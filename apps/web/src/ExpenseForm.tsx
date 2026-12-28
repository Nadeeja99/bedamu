import { formatMoney, getDecimals, type Group } from "@bedamu/shared";
import { useEffect, useRef, useState, type SubmitEvent } from "react";
import type { ExpenseInput } from "./api.ts";
import { shortDate, today } from "./dates.ts";
import { nextDraft, readDraft, readTotal, type Draft } from "./expenseDraft.ts";

interface ExpenseFormProps {
  group: Group;
  /** Read once. Later changes by friends do not touch what is being typed. */
  initial: Draft;
  /** Why an earlier attempt was not saved. */
  notice: string;
  busy: boolean;
  /** "seconds" is the time from opening the form to saving. */
  onSave: (expense: ExpenseInput, another: boolean, seconds: number) => void;
  /** Only for an expense that exists. Gets the version that is on screen. */
  onDelete?: (version: number) => void;
  onClose: () => void;
}

export function ExpenseForm({
  group,
  initial,
  notice,
  busy,
  onSave,
  onDelete,
  onClose,
}: ExpenseFormProps) {
  const [draft, setDraft] = useState(initial);
  const [openedAt, setOpenedAt] = useState(() => performance.now());
  const [hasDate, setHasDate] = useState(false);
  const amountField = useRef<HTMLInputElement>(null);

  const { version } = draft;
  const isNew = version === null;
  const { expense, hint } = readDraft(draft, group);
  const hasExtra = draft.extra !== null;
  const keypad = getDecimals(group.currency) === 0 ? "numeric" : "decimal";
  const everyoneShares = group.members.every((member) =>
    draft.sharedBy.includes(member.id),
  );

  function change(changes: Partial<Draft>) {
    setDraft((current) => ({ ...current, ...changes }));
  }

  function save(another: boolean) {
    if (!expense || busy) return;
    onSave(expense, another, (performance.now() - openedAt) / 1000);
    if (another) {
      setDraft(nextDraft(group, draft));
      setOpenedAt(performance.now());
      // Phones open the number pad only while they handle a tap, so this cannot wait for the save.
      amountField.current?.focus();
    }
  }

  function onSubmit(event: SubmitEvent) {
    event.preventDefault();
    save(false);
  }

  return (
    <div className="panel">
      <header className="bar">
        <h1>{isNew ? "Add expense" : "Edit expense"}</h1>
        <button className="quiet" onClick={onClose}>
          Cancel
        </button>
      </header>
      {notice && (
        <p className="problem" role="alert">
          {notice}
        </p>
      )}

      <form className="expense-form" onSubmit={onSubmit}>
        <div className="amount">
          <label htmlFor="amount">
            Amount in {group.currency}
            {hasExtra && ", without the extra"}
          </label>
          <input
            id="amount"
            ref={amountField}
            value={draft.amount}
            onChange={(event) => {
              change({ amount: event.target.value });
            }}
            inputMode={keypad}
            autoComplete="off"
            placeholder="0"
            maxLength={20}
            autoFocus
          />
          {/* Rarely needed, so they are only small links until someone taps them. */}
          <div className="more">
            {!hasExtra && (
              <button
                type="button"
                className="quiet"
                onClick={() => {
                  change({ extra: "" });
                }}
              >
                + Add service charge or tax
              </button>
            )}
            {!hasDate && (
              <button
                type="button"
                className="quiet"
                onClick={() => {
                  setHasDate(true);
                }}
              >
                Date:{" "}
                {draft.spentOn === today() ? "today" : shortDate(draft.spentOn)}
              </button>
            )}
          </div>
          {hasExtra && (
            <ExtraFields
              draft={draft}
              currency={group.currency}
              onChange={change}
            />
          )}
          {hasDate && (
            <DateField
              value={draft.spentOn}
              onChange={(spentOn) => {
                change({ spentOn });
              }}
            />
          )}
        </div>

        <div className="half">
          <label htmlFor="title">For (optional)</label>
          <input
            id="title"
            value={draft.title}
            onChange={(event) => {
              change({ title: event.target.value });
            }}
            autoComplete="off"
            autoCapitalize="sentences"
            enterKeyHint="done"
            placeholder="Food, taxi, tickets"
            maxLength={100}
          />
        </div>

        <div className="half">
          <label htmlFor="paid-by">Paid by</label>
          <select
            id="paid-by"
            value={draft.paidBy}
            onChange={(event) => {
              change({ paidBy: event.target.value });
            }}
          >
            {group.members.map((member) => (
              <option key={member.id} value={member.id}>
                {member.name}
              </option>
            ))}
          </select>
        </div>

        <fieldset className="split">
          <legend>Split</legend>
          {(["equal", "exact"] as const).map((split) => (
            <label key={split}>
              <input
                type="radio"
                name="split"
                checked={draft.split === split}
                onChange={() => {
                  change({ split });
                }}
              />
              {split === "equal" ? "Equally" : "Exact amounts"}
            </label>
          ))}
        </fieldset>

        {draft.split === "equal" ? (
          <div role="group" aria-labelledby="shared-by">
            <div className="heading">
              <h2 id="shared-by">Shared by</h2>
              <button
                type="button"
                className="quiet"
                disabled={everyoneShares}
                onClick={() => {
                  change({
                    sharedBy: group.members.map((member) => member.id),
                  });
                }}
              >
                Select all
              </button>
            </div>
            <div className="people">
              {group.members.map(({ id, name }) => {
                const shares = draft.sharedBy.includes(id);
                return (
                  <button
                    key={id}
                    type="button"
                    className="chip"
                    aria-pressed={shares}
                    onClick={() => {
                      change({
                        sharedBy: shares
                          ? draft.sharedBy.filter((other) => other !== id)
                          : [...draft.sharedBy, id],
                      });
                    }}
                  >
                    <span aria-hidden="true">{shares ? "✓" : "+"}</span> {name}
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          <fieldset className="exact">
            <legend>
              Each person's amount in {group.currency}
              {hasExtra && ", without the extra"}
            </legend>
            {group.members.map(({ id, name }) => (
              <div key={id} className="row">
                <label htmlFor={`exact-${id}`}>{name}</label>
                <input
                  id={`exact-${id}`}
                  value={draft.exact[id] ?? ""}
                  onChange={(event) => {
                    change({
                      exact: { ...draft.exact, [id]: event.target.value },
                    });
                  }}
                  inputMode={keypad}
                  autoComplete="off"
                  placeholder="0"
                  maxLength={20}
                />
              </div>
            ))}
          </fieldset>
        )}

        {onDelete && version !== null && (
          <button
            className="quiet delete"
            type="button"
            disabled={busy}
            onClick={() => {
              onDelete(version);
            }}
          >
            Delete this expense
          </button>
        )}
        <div className="actions">
          <p role="status">{hint}</p>
          <button className="button" type="submit" disabled={!expense || busy}>
            {busy ? "Saving..." : "Save"}
          </button>
          {isNew && (
            <button
              className="secondary"
              type="button"
              disabled={!expense}
              onClick={() => {
                save(true);
              }}
            >
              Save + add another
            </button>
          )}
        </div>
      </form>
    </div>
  );
}

function DateField({
  value,
  onChange,
}: {
  value: string;
  onChange: (date: string) => void;
}) {
  const field = useRef<HTMLInputElement>(null);

  useEffect(() => {
    field.current?.focus();
    try {
      // Opens the calendar with the same tap.
      field.current?.showPicker();
    } catch {
      // Older browsers cannot do this. A tap on the field opens it.
    }
  }, []);

  return (
    <div className="date">
      <label htmlFor="date">Date</label>
      <input
        id="date"
        ref={field}
        type="date"
        value={value}
        min="2000-01-01"
        max="2099-12-31"
        onChange={(event) => {
          onChange(event.target.value);
        }}
      />
    </div>
  );
}

/** Most expenses do not need this, so it is only here after a tap. */
function ExtraFields({
  draft,
  currency,
  onChange,
}: {
  draft: Draft;
  currency: string;
  onChange: (changes: Partial<Draft>) => void;
}) {
  const total = readTotal(draft, currency);
  return (
    <div className="extra">
      <label htmlFor="extra">Service charge or tax</label>
      <div className="row">
        <input
          id="extra"
          value={draft.extra ?? ""}
          onChange={(event) => {
            onChange({ extra: event.target.value });
          }}
          inputMode="decimal"
          autoComplete="off"
          placeholder="0"
          maxLength={20}
          autoFocus
        />
        <div className="split" role="radiogroup" aria-label="Percent or money">
          {(["percent", "money"] as const).map((extraIn) => (
            <label key={extraIn}>
              <input
                type="radio"
                name="extra-in"
                checked={draft.extraIn === extraIn}
                onChange={() => {
                  onChange({ extraIn });
                }}
              />
              {extraIn === "percent" ? "%" : currency}
            </label>
          ))}
        </div>
        <button
          type="button"
          className="quiet"
          aria-label="Remove service charge or tax"
          onClick={() => {
            onChange({ extra: null });
          }}
        >
          Remove
        </button>
      </div>
      {total !== null && (
        <p>
          Total with extra: <b>{formatMoney(total, currency)}</b>
        </p>
      )}
    </div>
  );
}
