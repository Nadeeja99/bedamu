import {
  formatMoney,
  getMemberName,
  getPaymentLines,
  splitEqually,
  type Expense,
  type Group,
} from "@bedamu/shared";

const people = ["Amal", "Bimal", "Chathu"];

function example(id: string, title: string, amount: number, payer: string) {
  const shares = splitEqually({
    expenseId: id,
    amount,
    memberIds: people,
  });
  return {
    id,
    title,
    spent_on: "2027-01-01",
    amount,
    currency: "LKR",
    paid_by_member_id: payer,
    split_type: "equal",
    version: 1,
    shares: shares.map(({ memberId, amount }) => ({
      member_id: memberId,
      amount,
    })),
  } satisfies Expense;
}

/** Easy to check in your head: everyone's share is LKR 2,500. */
const group: Group = {
  id: "example",
  name: "Night out",
  currency: "LKR",
  version: 1,
  expense_version: 1,
  friends_can_edit: true,
  members: people.map((name) => ({ id: name, name })),
  expenses: [
    example("00000000-0000-4000-8000-000000000001", "Food", 600_000, "Amal"),
    example("00000000-0000-4000-8000-000000000002", "Taxi", 150_000, "Bimal"),
  ],
  payments: [],
};

/** Shows on the start page what the app does, with a small group that is not saved anywhere. */
export function Example() {
  const nameOf = (id: string) => getMemberName(group, id);
  return (
    <section className="example card" aria-labelledby="example">
      <h2 id="example">Example: a night out for 3</h2>
      <ul className="expenses">
        {group.expenses.map((expense) => (
          <li key={expense.id} className="expense">
            <span className="title">{expense.title}</span>
            <span className="money">
              {formatMoney(expense.amount, expense.currency)}
            </span>
            <span className="detail">
              {nameOf(expense.paid_by_member_id)} paid, shared by everyone
            </span>
          </li>
        ))}
      </ul>
      <ul className="example-answer" aria-label="Who pays whom in the example">
        {getPaymentLines(group).map((line) => (
          <li key={line.from}>
            <span>
              <b>{nameOf(line.from)}</b> pays <b>{nameOf(line.to)}</b>
            </span>
            <span className="money">
              {formatMoney(line.amount, group.currency)}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
