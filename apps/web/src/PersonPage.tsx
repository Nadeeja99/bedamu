import {
  formatMoney,
  getMemberName,
  getPersonSummary,
  type Group,
  type Member,
} from "@bedamu/shared";
import { useState, type ReactNode } from "react";
import { BankDetails, IncludeBankDetails } from "./BankDetails.tsx";
import { EditPerson } from "./EditPerson.tsx";
import { PanelBar } from "./PanelBar.tsx";
import { getGroupLink } from "./route.ts";
import {
  getPersonMessage,
  getWhatsAppLink,
  toWhatsAppText,
} from "./shareMessage.ts";
import { getBankDetails } from "./storage.ts";

/** Why one person pays or gets back this much. */
export function PersonPage({
  code,
  group,
  person,
  isOwner,
  canEdit,
  isWaiting,
  onRenamed,
  onRemoved,
  onClose,
}: {
  code: string;
  group: Group;
  person: Member;
  isOwner: boolean;
  canEdit: boolean;
  /** They are in an expense that is not in the group yet. */
  isWaiting: boolean;
  onRenamed: (group: Group) => void;
  onRemoved: (group: Group) => void;
  onClose: () => void;
}) {
  const summary = getPersonSummary(group, person.id);
  const { pays, getsBack, items, paidFor, payments } = summary;
  const money = (amount: number) => formatMoney(amount, group.currency);
  const nameOf = (id: string) => getMemberName(group, id);
  const [bankDetails] = useState(() => getBankDetails(code));
  const [withBank, setWithBank] = useState(true);

  return (
    <div className="panel">
      <PanelBar title={person.name} onClose={onClose} />

      <section className="answer" aria-labelledby="result">
        <h2 id="result">
          {summary.openTotal === 0
            ? "Nothing to pay"
            : `${pays.length > 0 ? "Pays" : "Gets back"} ${money(summary.openTotal)}`}
        </h2>
        <ul>
          {pays.map(({ to, amount }) => (
            <Row key={to} title={`to ${nameOf(to)}`} money={money(amount)} />
          ))}
          {getsBack.map(({ from, amount }) => (
            <Row
              key={from}
              title={`from ${nameOf(from)}`}
              money={money(amount)}
            />
          ))}
        </ul>
      </section>
      {isOwner && getsBack.length > 0 && (
        <BankDetails code={code} person={person} />
      )}
      {pays.some(({ to }) => bankDetails[to]) && (
        <IncludeBankDetails checked={withBank} onChange={setWithBank} />
      )}
      {pays.length > 0 && (
        <a
          className="secondary"
          href={getWhatsAppLink(
            toWhatsAppText(
              getPersonMessage(
                group,
                person.id,
                getGroupLink(code),
                withBank ? bankDetails : {},
              ),
            ),
          )}
        >
          Send this with WhatsApp
        </a>
      )}

      <Section title="Share of the expenses" total={money(summary.itemsTotal)}>
        {items.map(({ expense, amount }) => (
          <Row
            key={expense.id}
            title={expense.title || "Expense"}
            detail={
              expense.shares.length === 1
                ? `Only for ${person.name}`
                : `Part of ${money(expense.amount)}`
            }
            money={money(amount)}
          />
        ))}
      </Section>

      {paidFor.length > 0 && (
        <Section title="Paid for the group" total={money(summary.paidForTotal)}>
          {paidFor.map((expense) => (
            <Row
              key={expense.id}
              title={expense.title || "Expense"}
              money={money(expense.amount)}
            />
          ))}
        </Section>
      )}

      {payments.length > 0 && (
        <Section
          title="Marked as paid"
          label={`Marked as paid, for ${person.name}`}
        >
          {payments.map((payment) => (
            <Row
              key={payment.id}
              title={`${nameOf(payment.from_member_id)} paid ${nameOf(payment.to_member_id)}`}
              money={money(payment.amount)}
            />
          ))}
        </Section>
      )}

      {canEdit && (
        <EditPerson
          code={code}
          group={group}
          person={person}
          isUsed={
            isWaiting ||
            items.length > 0 ||
            paidFor.length > 0 ||
            payments.length > 0
          }
          onRenamed={onRenamed}
          onRemoved={onRemoved}
        />
      )}
    </div>
  );
}

function Section({
  title,
  label = title,
  total,
  children,
}: {
  title: string;
  /** For screen readers, when the page has another section with this title. */
  label?: string;
  total?: string;
  children: ReactNode;
}) {
  return (
    <section aria-label={label}>
      <div className="heading">
        <h2>{title}</h2>
        {total && <p className="money">{total}</p>}
      </div>
      <ul className="expenses">{children}</ul>
    </section>
  );
}

function Row({
  title,
  detail,
  money,
}: {
  title: string;
  detail?: string;
  money: string;
}) {
  return (
    <li>
      <div className="expense">
        <span className="title">{title}</span>
        <span className="money">{money}</span>
        {detail && <span className="detail">{detail}</span>}
      </div>
    </li>
  );
}
