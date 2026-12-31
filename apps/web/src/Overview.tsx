import {
  formatMoney,
  getPersonBalances,
  getTotal,
  type Group,
} from "@bedamu/shared";
import { Avatar } from "./Avatar.tsx";

/** The size of the group at a glance. */
export function Summary({ group }: { group: Group }) {
  const { expenses, members } = group;
  return (
    <section className="summary card" aria-label="Summary">
      <p className="detail">
        <span>Total spent</span>{" "}
        <span>
          {count(expenses.length, "expense", "expenses")}
          <span aria-hidden="true"> · </span>
          {count(members.length, "person", "people")}
        </span>
      </p>
      <p className="total money">
        {formatMoney(getTotal(group), group.currency)}
      </p>
    </section>
  );
}

function count(number: number, one: string, many: string): string {
  return `${String(number)} ${number === 1 ? one : many}`;
}

/** What each person paid, their share, and the result. */
export function Balances({
  group,
  onOpen,
}: {
  group: Group;
  onOpen: (memberId: string) => void;
}) {
  const money = (amount: number) => formatMoney(amount, group.currency);
  return (
    <section className="card balances-card" aria-labelledby="balances-title">
      <h2 id="balances-title">Balances</h2>
      <ul className="balances">
        {getPersonBalances(group).map(
          ({ member, paid, share, pays, getsBack }, index) => (
            <li key={member.id}>
              <Avatar name={member.name} index={index} />
              {/* A tap anywhere in the row opens the page of this person. */}
              <button
                className="name"
                aria-label={`Details for ${member.name}`}
                onClick={() => {
                  onOpen(member.id);
                }}
              >
                {member.name}
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="m9.5 6 6 6-6 6" />
                </svg>
              </button>
              <dl>
                <div>
                  <dt>Paid</dt> <dd>{money(paid)}</dd>
                </div>
                <div>
                  <dt>Share</dt> <dd>{money(share)}</dd>
                </div>
              </dl>
              {getsBack > 0 ? (
                <Result label="Gets back" kind="gets-back">
                  {money(getsBack)}
                </Result>
              ) : pays > 0 ? (
                <Result label="Pays" kind="pays">
                  {money(pays)}
                </Result>
              ) : (
                <Result label="Settled" kind="settled" />
              )}
            </li>
          ),
        )}
      </ul>
    </section>
  );
}

function Result({
  label,
  kind,
  children,
}: {
  label: string;
  kind: "gets-back" | "pays" | "settled";
  children?: string;
}) {
  return (
    <p className={`result-of-person ${kind}`}>
      <span className="label">{label}</span>{" "}
      {children && <span className="money">{children}</span>}
    </p>
  );
}
