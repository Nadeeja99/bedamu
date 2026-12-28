import {
  formatMoney,
  getMemberName,
  getPaymentLines,
  getTotal,
  type Expense,
  type Group,
  type PaymentLine,
} from "@bedamu/shared";
import { shortDate, today } from "./dates.ts";
import { People } from "./People.tsx";
import type { Unsent } from "./useUnsent.ts";

export interface Notice {
  text: string;
  undo?: () => void;
}

interface GroupViewProps {
  code: string;
  group: Group;
  offline: boolean;
  /** A payment is being saved. */
  busy: boolean;
  /** New expenses that are not in the group yet, oldest first. */
  unsent: Unsent[];
  /** The last attempt to send one failed. */
  noSignal: boolean;
  notice: Notice | null;
  onOpen: (form: string) => void;
  onChanged: (group: Group) => void;
  onPaid: (line: PaymentLine) => void;
  onUndoPaid: (paymentId: string) => void;
  onRetry: (expenseId: string) => void;
  onDiscard: (expenseId: string) => void;
  onDismiss: () => void;
}

export function GroupView({
  code,
  group,
  offline,
  busy,
  unsent,
  noSignal,
  notice,
  onOpen,
  onChanged,
  onPaid,
  onUndoPaid,
  onRetry,
  onDiscard,
  onDismiss,
}: GroupViewProps) {
  const { currency, expenses, members, payments } = group;
  const nameOf = (id: string) => getMemberName(group, id);
  const total = getTotal(group);

  return (
    <main className="page group">
      <header>
        <div className="bar">
          <button
            className="menu-button"
            aria-label="Menu"
            onClick={() => {
              onOpen("menu");
            }}
          >
            <span aria-hidden="true">☰</span>
          </button>
          <h1>{group.name}</h1>
          <button
            className="secondary"
            onClick={() => {
              onOpen("share");
            }}
          >
            Share
          </button>
        </div>
        <People
          code={code}
          members={members}
          onOpen={onOpen}
          onChanged={onChanged}
        />
      </header>
      {offline && (
        <p className="offline" role="status">
          No connection. This may not be the latest version.
        </p>
      )}

      <section className="answer" aria-labelledby="answer-title">
        <h2 id="answer-title">Who pays whom</h2>
        <PaymentList
          group={group}
          nameOf={nameOf}
          busy={busy}
          onPaid={onPaid}
        />
      </section>

      {/* Always here, so that screen readers announce a new payment. */}
      <div className="paid" aria-live="polite">
        {payments.length > 0 && (
          <section aria-labelledby="paid-title">
            <h2 id="paid-title">Marked as paid</h2>
            <ul>
              {payments.map((payment) => {
                const people = `${nameOf(payment.from_member_id)} paid ${nameOf(payment.to_member_id)}`;
                return (
                  <li key={payment.id}>
                    <span>
                      <span aria-hidden="true">✓</span> {people}{" "}
                      {formatMoney(payment.amount, payment.currency)}
                    </span>
                    <button
                      className="quiet"
                      aria-label={`Undo: ${people}`}
                      disabled={busy}
                      onClick={() => {
                        onUndoPaid(payment.id);
                      }}
                    >
                      Undo
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        )}
      </div>

      <section aria-labelledby="expenses-title">
        <div className="heading">
          <h2 id="expenses-title">Expenses</h2>
          {total > 0 && <p>{formatMoney(total, currency)}</p>}
        </div>

        <ul className="expenses">
          {unsent.toReversed().map(({ expense, refusal }) => (
            <li key={expense.id} className="unsent">
              <div className="expense">
                <span className="title">{expense.title || "Expense"}</span>
                <span className="money">
                  {formatMoney(expense.amount, expense.currency)}
                </span>
                <span className="detail" role="status">
                  {refusal
                    ? `Not saved. ${refusal}`
                    : noSignal
                      ? "Waiting to send. Not counted yet."
                      : "Saving..."}
                </span>
              </div>
              {(refusal ?? noSignal) && (
                <div className="row">
                  {refusal && (
                    <button
                      className="secondary"
                      onClick={() => {
                        onRetry(expense.id);
                      }}
                    >
                      Try again
                    </button>
                  )}
                  <button
                    className="quiet"
                    aria-label={`Remove ${expense.title || "expense"}`}
                    onClick={() => {
                      onDiscard(expense.id);
                    }}
                  >
                    Remove
                  </button>
                </div>
              )}
            </li>
          ))}
          {expenses.map((expense) => (
            <li key={expense.id}>
              <button
                className="expense"
                onClick={() => {
                  onOpen(expense.id);
                }}
              >
                <span className="title">{expense.title || "Expense"}</span>
                <span className="money">
                  {formatMoney(expense.amount, expense.currency)}
                </span>
                <span className="detail">
                  {describe(expense, members.length, nameOf)}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </section>

      <footer>
        {notice && (
          <div className="notice" role="status">
            <span>{notice.text}</span>
            {notice.undo && (
              <button className="quiet" onClick={notice.undo}>
                Undo
              </button>
            )}
            <button
              className="quiet"
              aria-label="Close this message"
              onClick={onDismiss}
            >
              ×
            </button>
          </div>
        )}
        <button
          className="button"
          onClick={() => {
            onOpen("new");
          }}
        >
          Add expense
        </button>
      </footer>
    </main>
  );
}

function PaymentList({
  group,
  nameOf,
  busy,
  onPaid,
}: {
  group: Group;
  nameOf: (id: string) => string;
  busy: boolean;
  onPaid: (line: PaymentLine) => void;
}) {
  if (group.expenses.length === 0) {
    return <p>Add an expense to see who pays whom.</p>;
  }
  const lines = getPaymentLines(group);
  if (lines.length === 0) return <p>All settled. Nobody has to pay.</p>;
  return (
    <ul>
      {lines.map((line) => (
        <li key={`${line.from} ${line.to}`}>
          <span>
            <b>{nameOf(line.from)}</b> pays <b>{nameOf(line.to)}</b>
          </span>
          <div className="row">
            <span className="money">
              {formatMoney(line.amount, group.currency)}
            </span>
            <button
              aria-label={`Paid: ${nameOf(line.from)} to ${nameOf(line.to)}`}
              disabled={busy}
              onClick={() => {
                onPaid(line);
              }}
            >
              Paid
            </button>
          </div>
        </li>
      ))}
    </ul>
  );
}

/** Such as "Amal paid, shared by 3". */
function describe(
  expense: Expense,
  memberCount: number,
  nameOf: (id: string) => string,
): string {
  const [first, ...rest] = expense.shares;
  const shared =
    expense.shares.length === memberCount
      ? "shared by all"
      : first && rest.length === 0
        ? `for ${nameOf(first.member_id)}`
        : `shared by ${String(expense.shares.length)}`;
  const day =
    expense.spent_on === today() ? "" : `, ${shortDate(expense.spent_on)}`;
  return `${nameOf(expense.paid_by_member_id)} paid, ${shared}${day}`;
}
