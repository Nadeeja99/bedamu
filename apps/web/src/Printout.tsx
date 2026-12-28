import {
  APP_NAME,
  formatMoney,
  getMemberName,
  getPaymentLines,
  getPersonBalances,
  getTotal,
  type Expense,
  type Group,
} from "@bedamu/shared";
import { Avatar } from "./Avatar.tsx";
import { longDate, shortDate } from "./dates.ts";

/**
 * The group on paper. Only shows when the page is printed or saved as a PDF. It has no link to the
 * group, because a PDF gets passed on, and anyone with the link can change the group.
 */
export function Printout({ group }: { group: Group }) {
  const { expenses, members, payments, currency } = group;
  const money = (amount: number) => formatMoney(amount, currency);
  const nameOf = (id: string) => getMemberName(group, id);
  const lines = getPaymentLines(group);

  return (
    <article className="printout">
      <header className="letterhead">
        <img src="/icon.svg" alt="" />
        <b className="app-name">{APP_NAME}</b>
        <span className="soft">{longDate()}</span>
      </header>

      <h1>{group.name}</h1>
      <dl className="facts">
        <div>
          <dt>Total spent</dt>
          <dd>{money(getTotal(group))}</dd>
        </div>
        <div>
          <dt>Expenses</dt>
          <dd>{expenses.length}</dd>
        </div>
        <div>
          <dt>People</dt>
          <dd>{members.length}</dd>
        </div>
      </dl>

      <section className="payments-box">
        <h2>Who pays whom</h2>
        {lines.length === 0 && <p>All settled. Nobody has to pay.</p>}
        <table>
          <tbody>
            {lines.map(({ from, to, amount }) => (
              <tr key={`${from} ${to}`}>
                <td>
                  <b>{nameOf(from)}</b> pays <b>{nameOf(to)}</b>
                </td>
                <td className="money">
                  <b>{money(amount)}</b>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {payments.length > 0 && (
        <section>
          <h2>Marked as paid</h2>
          <table>
            <tbody>
              {payments.map((payment) => (
                <tr key={payment.id}>
                  <td>
                    {nameOf(payment.from_member_id)} paid{" "}
                    {nameOf(payment.to_member_id)}
                  </td>
                  <td className="money">
                    {formatMoney(payment.amount, payment.currency)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      <section>
        <h2>Balances</h2>
        <table>
          <thead>
            <tr>
              <th>Person</th>
              <th className="money">Paid</th>
              <th className="money">Share</th>
              <th className="money">Result</th>
            </tr>
          </thead>
          <tbody>
            {getPersonBalances(group).map(
              ({ member, paid, share, pays, getsBack }, index) => (
                <tr key={member.id}>
                  <td>
                    <span className="with-avatar">
                      <Avatar name={member.name} index={index} />
                      <b>{member.name}</b>
                    </span>
                  </td>
                  <td className="money">{money(paid)}</td>
                  <td className="money">{money(share)}</td>
                  <td className="money">
                    {getsBack > 0 ? (
                      <b className="gets-back">Gets back {money(getsBack)}</b>
                    ) : pays > 0 ? (
                      <b className="pays">Pays {money(pays)}</b>
                    ) : (
                      <span className="settled">Settled</span>
                    )}
                  </td>
                </tr>
              ),
            )}
          </tbody>
        </table>
      </section>

      <section>
        <h2>Expenses</h2>
        <table>
          <thead>
            <tr>
              <th>Date</th>
              <th className="for">For</th>
              <th className="paid-by">Paid by</th>
              <th>Shared by</th>
              <th className="money">Amount</th>
            </tr>
          </thead>
          <tbody>
            {expenses.toReversed().map((expense) => (
              <tr key={expense.id}>
                <td className="date">{shortDate(expense.spent_on)}</td>
                <td>
                  <b>{expense.title || "Expense"}</b>
                </td>
                <td>{nameOf(expense.paid_by_member_id)}</td>
                <td>{listShares(expense, members.length, nameOf)}</td>
                <td className="money">
                  <b>{formatMoney(expense.amount, expense.currency)}</b>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <footer className="soft">
        <span>
          Made with <b>{APP_NAME}</b>
        </span>
        <span>Split any bill. No sign-up.</span>
      </footer>
    </article>
  );
}

/** Everyone by name, and with their amount when it was not split equally. */
function listShares(
  { shares, split_type, currency }: Expense,
  memberCount: number,
  nameOf: (id: string) => string,
): string {
  if (split_type === "exact") {
    return shares
      .map(
        ({ member_id, amount }) =>
          `${nameOf(member_id)} ${formatMoney(amount, currency)}`,
      )
      .join(", ");
  }
  if (shares.length === memberCount) return "Everyone";
  return shares.map(({ member_id }) => nameOf(member_id)).join(", ");
}
