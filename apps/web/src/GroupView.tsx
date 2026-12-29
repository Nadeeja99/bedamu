import {
  formatMoney,
  getMemberName,
  getPaymentLines,
  type Expense,
  type Group,
  type PaymentLine,
} from "@bedamu/shared";
import type { ReactNode } from "react";
import { shortDate } from "./dates.ts";
import { Balances, Summary } from "./Overview.tsx";
import { People } from "./People.tsx";
import type { Unsent } from "./useUnsent.ts";

export interface Notice {
  text: string;
  undo?: () => void;
}

interface GroupViewProps {
  code: string;
  group: Group;
  isOwner: boolean;
  /** Friends may only be allowed to look. */
  canEdit: boolean;
  offline: boolean;
  /** A payment is being saved. */
  busy: boolean;
  /** New expenses that are not in the group yet, oldest first. */
  unsent: Unsent[];
  /** The last attempt to send one failed. */
  noSignal: boolean;
  notice: Notice | null;
  /**
   * What is open on top of the group, or null. It takes the whole screen on a phone. On a wide screen
   * it takes the place of the expenses, and who pays whom stays beside it.
   */
  panel: ReactNode;
  /** An expense is being typed. Leaving the page would lose it, so our logo is not a link then. */
  isTyping: boolean;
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
  isOwner,
  canEdit,
  offline,
  busy,
  unsent,
  noSignal,
  notice,
  panel,
  isTyping,
  onOpen,
  onChanged,
  onPaid,
  onUndoPaid,
  onRetry,
  onDiscard,
  onDismiss,
}: GroupViewProps) {
  const { expenses, members, payments } = group;
  const nameOf = (id: string) => getMemberName(group, id);
  const hasExpenses = expenses.length > 0;

  return (
    <main className={panel ? "group has-panel" : "group"}>
      {panel ? (
        // Only on a wide screen. On a phone the panel takes the whole screen.
        <header className="group-name">
          {isTyping ? (
            <span className="home">
              <img src="/icon.svg" alt="" />
            </span>
          ) : (
            <HomeLink />
          )}
          <p>{group.name}</p>
        </header>
      ) : (
        <header className="group-header">
          <div className="bar">
            <HomeLink />
            {/* The button covers the name too, so a tap anywhere here opens the menu. */}
            <div className="group-title">
              <h1>{group.name}</h1>
              <button
                aria-label="Menu"
                onClick={() => {
                  onOpen("menu");
                }}
              >
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="m6 9.5 6 6 6-6" />
                </svg>
              </button>
            </div>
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
            canEdit={canEdit}
            onOpen={onOpen}
            onChanged={onChanged}
          />
          {!canEdit && (
            <p className="view-only">
              Only the person who started this group can change it.
            </p>
          )}
        </header>
      )}
      {offline && (
        <p className="offline" role="status">
          No connection. This may not be the latest version.
        </p>
      )}

      {/* With more people this can be taller than the screen, so it must scroll with the page. */}
      <div className={members.length > 6 ? "result" : "result stays"}>
        {panel && notice && <NoticeBox notice={notice} onDismiss={onDismiss} />}
        {hasExpenses && <Summary group={group} />}
        <section className="answer" aria-labelledby="answer-title">
          <h2 id="answer-title">Who pays whom</h2>
          <PaymentList
            group={group}
            nameOf={nameOf}
            canEdit={canEdit}
            busy={busy}
            onPaid={onPaid}
          />
        </section>

        {/* Always here, so that screen readers announce a new payment. */}
        <div className="paid" aria-live="polite">
          {payments.length > 0 && (
            <section className="card" aria-labelledby="paid-title">
              <h2 id="paid-title">Marked as paid</h2>
              <ul>
                {payments.map((payment) => {
                  const people = `${nameOf(payment.from_member_id)} paid ${nameOf(payment.to_member_id)}`;
                  return (
                    <li key={payment.id}>
                      <span>
                        <span aria-hidden="true">✓</span> {people}{" "}
                        <span className="amount-paid">
                          {formatMoney(payment.amount, payment.currency)}
                        </span>
                      </span>
                      {canEdit && (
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
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
        </div>
        {/* Not beside an open form, because leaving the page would lose what was typed. */}
        {!isOwner && hasExpenses && !panel && (
          <a className="quiet split-own" href="/">
            Split your own bill
          </a>
        )}
      </div>

      {panel ?? (
        <>
          {(canEdit || notice) && (
            <div className="add-expense">
              {notice && <NoticeBox notice={notice} onDismiss={onDismiss} />}
              {canEdit && (
                <button
                  className="button"
                  onClick={() => {
                    onOpen("new");
                  }}
                >
                  <span aria-hidden="true">+</span> Add expense
                </button>
              )}
            </div>
          )}
          <section
            className="card expense-list"
            aria-labelledby="expenses-title"
          >
            <h2 id="expenses-title">Expenses</h2>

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
                  {canEdit ? (
                    <button
                      className="expense"
                      onClick={() => {
                        onOpen(expense.id);
                      }}
                    >
                      <ExpenseText group={group} expense={expense} cut />
                      <EditIcon />
                    </button>
                  ) : (
                    <div className="expense">
                      <ExpenseText group={group} expense={expense} />
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </section>
          {hasExpenses && <Balances group={group} />}
        </>
      )}
    </main>
  );
}

/** Our logo. It opens the start page, where the other groups are. */
function HomeLink() {
  return (
    <a className="home" href="/" aria-label="Home">
      <img src="/icon.svg" alt="" />
      <span aria-hidden="true">Home</span>
    </a>
  );
}

function NoticeBox({
  notice,
  onDismiss,
}: {
  notice: Notice;
  onDismiss: () => void;
}) {
  return (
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
  );
}

function PaymentList({
  group,
  nameOf,
  canEdit,
  busy,
  onPaid,
}: {
  group: Group;
  nameOf: (id: string) => string;
  canEdit: boolean;
  busy: boolean;
  onPaid: (line: PaymentLine) => void;
}) {
  if (group.expenses.length === 0) {
    return (
      <p>
        {canEdit
          ? "Add an expense to see who pays whom."
          : "There are no expenses yet."}
      </p>
    );
  }
  const lines = getPaymentLines(group);
  if (lines.length === 0) return <p>All settled. Nobody has to pay.</p>;
  return (
    <ul className="payments">
      {lines.map((line) => (
        <li key={`${line.from} ${line.to}`}>
          <span>
            <b>{nameOf(line.from)}</b> pays <b>{nameOf(line.to)}</b>
          </span>
          <div className="row">
            <span className="money">
              {formatMoney(line.amount, group.currency)}
            </span>
            {canEdit && (
              <button
                aria-label={`Paid: ${nameOf(line.from)} to ${nameOf(line.to)}`}
                disabled={busy}
                onClick={() => {
                  onPaid(line);
                }}
              >
                Paid
              </button>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}

function ExpenseText({
  group,
  expense,
  cut = false,
}: {
  group: Group;
  expense: Expense;
  /** Shortens long lists of names. Only for rows that open, because that shows all of them. */
  cut?: boolean;
}) {
  return (
    <>
      <span className="title">{expense.title || "Expense"}</span>
      <span className="money">
        {formatMoney(expense.amount, expense.currency)}
      </span>
      <span className="detail">
        {getMemberName(group, expense.paid_by_member_id)} paid ·{" "}
        {shortDate(expense.spent_on)}
      </span>
      <span className="detail">{describeShares(group, expense, cut)}</span>
    </>
  );
}

/** Such as "Shared by Amal, Bimal, Dilini". */
function describeShares(group: Group, expense: Expense, cut: boolean): string {
  const names = expense.shares.map((share) =>
    getMemberName(group, share.member_id),
  );
  if (names.length === 1) return `Only for ${names.join()}`;
  if (names.length === group.members.length) {
    return `Shared by everyone (${String(names.length)})`;
  }
  const shown = cut && names.length > 5 ? names.slice(0, 4) : names;
  const more = names.length - shown.length;
  return `Shared by ${shown.join(", ")}${more > 0 ? ` and ${String(more)} more` : ""}`;
}

/** Shows that the row opens. The whole row is the button. */
function EditIcon() {
  return (
    <svg className="edit" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M4 20h4L19 9l-4-4L4 16v4M13 7l4 4" />
    </svg>
  );
}
