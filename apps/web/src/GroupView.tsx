import {
  formatMoney,
  getPaymentLines,
  type Expense,
  type Group,
} from "@bedamu/shared";
import { AddPerson } from "./AddPerson.tsx";
import type { ExpenseInput } from "./api.ts";
import { shortDate, today } from "./dates.ts";

/** A new expense that is on its way, or could not be saved. */
export interface Unsaved {
  expense: ExpenseInput;
  problem: string | null;
}

export interface Notice {
  text: string;
  undo?: () => void;
}

interface GroupViewProps {
  code: string;
  group: Group;
  offline: boolean;
  unsaved: Unsaved[];
  notice: Notice | null;
  onOpen: (form: string) => void;
  onChanged: (group: Group) => void;
  onRetry: (expense: ExpenseInput) => void;
  onDiscard: (id: string) => void;
  onDismiss: () => void;
}

export function GroupView({
  code,
  group,
  offline,
  unsaved,
  notice,
  onOpen,
  onChanged,
  onRetry,
  onDiscard,
  onDismiss,
}: GroupViewProps) {
  const { currency, expenses, members } = group;
  const nameOf = (id: string) =>
    members.find((member) => member.id === id)?.name ?? "";
  const total = expenses.reduce((sum, expense) => sum + expense.amount, 0);

  return (
    <main className="page group">
      <header>
        <h1>{group.name}</h1>
        <AddPerson code={code} members={members} onChanged={onChanged} />
      </header>
      {offline && (
        <p className="offline" role="status">
          No connection. This may not be the latest version.
        </p>
      )}

      <section className="answer" aria-labelledby="answer-title">
        <h2 id="answer-title">Who pays whom</h2>
        <PaymentList group={group} nameOf={nameOf} />
      </section>

      <section aria-labelledby="expenses-title">
        <div className="heading">
          <h2 id="expenses-title">Expenses</h2>
          {total > 0 && <p>{formatMoney(total, currency)}</p>}
        </div>

        <ul className="expenses">
          {unsaved.map(({ expense, problem }) => (
            <li key={expense.id} className="unsaved">
              <div className="expense">
                <span className="title">{expense.title || "Expense"}</span>
                <span className="money">
                  {formatMoney(expense.amount, expense.currency)}
                </span>
                <span className="detail" role="status">
                  {problem ? `Not saved. ${problem}` : "Saving..."}
                </span>
              </div>
              {problem && (
                <div className="row">
                  <button
                    className="secondary"
                    onClick={() => {
                      onRetry(expense);
                    }}
                  >
                    Try again
                  </button>
                  <button
                    className="quiet"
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
}: {
  group: Group;
  nameOf: (id: string) => string;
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
          <span className="money">
            {formatMoney(line.amount, group.currency)}
          </span>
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
