import {
  formatMoney,
  formatNumber,
  leftToAssign,
  parseAmount,
  splitEqually,
  type Expense,
  type Group,
  type Share,
} from "@bedamu/shared";
import type { ExpenseInput } from "./api.ts";
import { today } from "./dates.ts";

/** What is typed in the expense form. */
export interface Draft {
  /** Created with the form. It decides who pays a leftover rupee, so the preview is exact. */
  id: string;
  version: number | null;
  amount: string;
  title: string;
  spentOn: string;
  paidBy: string;
  split: "equal" | "exact";
  /** The IDs of the people who share it equally. */
  sharedBy: readonly string[];
  /** Typed amounts by person, for an exact split. */
  exact: Readonly<Record<string, string>>;
}

export function newDraft(group: Group, paidBy: string): Draft {
  return {
    id: crypto.randomUUID(),
    version: null,
    amount: "",
    title: "",
    spentOn: today(),
    paidBy,
    split: "equal",
    sharedBy: group.members.map((member) => member.id),
    exact: {},
  };
}

export function draftOf(expense: Expense): Draft {
  return {
    id: expense.id,
    version: expense.version,
    amount: formatNumber(expense.amount, expense.currency),
    title: expense.title,
    spentOn: expense.spent_on,
    paidBy: expense.paid_by_member_id,
    split: expense.split_type,
    sharedBy: expense.shares.map((share) => share.member_id),
    exact: Object.fromEntries(
      expense.split_type === "exact"
        ? expense.shares.map((share) => [
            share.member_id,
            formatNumber(share.amount, expense.currency),
          ])
        : [],
    ),
  };
}

/** Either an expense that can be saved, or what is still missing. */
export interface DraftResult {
  expense: ExpenseInput | null;
  hint: string;
}

export function readDraft(draft: Draft, group: Group): DraftResult {
  const { currency } = group;
  const missing = (hint: string) => ({ expense: null, hint });

  if (!draft.amount.trim()) return missing("Enter the amount.");
  const amount = parseAmount(draft.amount, currency);
  if (amount === null) {
    return missing(`Write the amount like ${exampleAmount(currency)}.`);
  }
  if (amount === 0) return missing("The amount must be more than zero.");

  const split =
    draft.split === "equal"
      ? readEqualSplit(draft, group, amount)
      : readExactSplit(draft, group, amount);
  if (!split.shares) return missing(split.hint);

  return {
    hint: split.hint,
    expense: {
      id: draft.id,
      title: draft.title.trim(),
      spent_on: draft.spentOn,
      amount,
      currency,
      paid_by_member_id: draft.paidBy,
      split_type: draft.split,
      shares: split.shares.map((share) => ({
        member_id: share.memberId,
        amount: share.amount,
      })),
      version: draft.version,
    },
  };
}

interface Split {
  shares: Share[] | null;
  hint: string;
}

function readEqualSplit(draft: Draft, group: Group, amount: number): Split {
  const { currency } = group;
  const memberIds = group.members
    .map((member) => member.id)
    .filter((id) => draft.sharedBy.includes(id));
  if (memberIds.length === 0) {
    return { shares: null, hint: "Choose at least one person." };
  }

  const shares = splitEqually({
    expenseId: draft.id,
    amount,
    currency,
    memberIds,
  });
  const amounts = shares.map((share) => share.amount);
  const lowest = Math.min(...amounts);
  const each = formatMoney(lowest, currency);
  if (shares.length === 1) return { shares, hint: `1 person, ${each}` };
  const about = lowest === Math.max(...amounts) ? "" : "about ";
  return {
    shares,
    hint: `${String(shares.length)} people, ${about}${each} each`,
  };
}

function readExactSplit(draft: Draft, group: Group, amount: number): Split {
  const { currency } = group;
  const shares: Share[] = [];
  for (const member of group.members) {
    const text = draft.exact[member.id]?.trim() ?? "";
    const share = text ? parseAmount(text, currency) : 0;
    if (share === null) {
      return {
        shares: null,
        hint: `Write ${member.name}'s amount like ${exampleAmount(currency)}.`,
      };
    }
    if (share > 0) shares.push({ memberId: member.id, amount: share });
  }

  const left = leftToAssign(amount, shares);
  if (left > 0) {
    return {
      shares: null,
      hint: `${formatMoney(left, currency)} left to assign`,
    };
  }
  if (left < 0) {
    return { shares: null, hint: `${formatMoney(-left, currency)} too much` };
  }
  return { shares, hint: "Everything is assigned." };
}

/** 1,250.50, 1,250 or 1,250.500, depending on the currency. */
function exampleAmount(currency: string): string {
  const example = ["1,250.500", "1,250.50", "1,250"].find(
    (text) => parseAmount(text, currency) !== null,
  );
  return example ?? "";
}
