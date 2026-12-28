import { type Group, type PaymentLine } from "@bedamu/shared";
import { useEffect, useState } from "react";
import {
  deleteExpense,
  recordEvent,
  restoreExpense,
  saveExpense,
  toProblem,
  undoPayment,
  type ExpenseInput,
} from "./api.ts";
import { draftOf, newDraft } from "./expenseDraft.ts";
import { ExpenseForm } from "./ExpenseForm.tsx";
import { GroupView, type Notice, type Unsaved } from "./GroupView.tsx";
import { markAsPaid } from "./markAsPaid.ts";
import { Message } from "./Message.tsx";
import { PersonPage } from "./PersonPage.tsx";
import { closeForm, openForm } from "./route.ts";
import { SharePage } from "./SharePage.tsx";
import { getBrowserId, rememberGroup } from "./storage.ts";
import { useGroup } from "./useGroup.ts";

interface GroupPageProps {
  code: string;
  /** "new", "share", the ID of an expense or a person, or null for the group itself. */
  form: string | null;
  initial: Group | null;
}

export function GroupPage({ code, form, initial }: GroupPageProps) {
  const { group, problem, show, refresh } = useGroup(code, initial);
  const [unsaved, setUnsaved] = useState<Unsaved[]>([]);
  const [lastPayer, setLastPayer] = useState<string>();
  const [notice, setNotice] = useState<Notice | null>(null);
  const [formNotice, setFormNotice] = useState("");
  const [formNumber, setFormNumber] = useState(0);
  const [busy, setBusy] = useState(false);

  const name = group?.name;
  useEffect(() => {
    if (name) rememberGroup({ code, name });
  }, [code, name]);

  if (problem?.code === "not_found") {
    return (
      <Message title="This link does not open a group">
        The link may have been reset, or the group deleted. Ask a friend for the
        new link.
      </Message>
    );
  }
  if (!group) {
    return (
      <main className="page message">
        <p role="status">
          {problem ? problem.message : "Opening the group..."}
        </p>
        {problem && (
          <button className="button" onClick={() => void refresh()}>
            Try again
          </button>
        )}
      </main>
    );
  }

  /** Saves a new expense without making anyone wait. The list shows it until it is saved. */
  async function add(expense: ExpenseInput) {
    const others = (list: Unsaved[]) =>
      list.filter((item) => item.expense.id !== expense.id);
    setUnsaved((list) => [...others(list), { expense, problem: null }]);
    try {
      show(await saveExpense(code, expense));
      setUnsaved(others);
      return true;
    } catch (error) {
      const { message } = toProblem(error);
      setUnsaved((list) => [...others(list), { expense, problem: message }]);
      return false;
    }
  }

  async function addAndCount(
    expense: ExpenseInput,
    another: boolean,
    seconds: number,
  ) {
    setNotice(null);
    setLastPayer(expense.paid_by_member_id);
    if (!another) closeForm();
    if (await add(expense)) {
      recordEvent(code, getBrowserId(), "expense_added", {
        seconds: Math.round(seconds * 10) / 10,
        another,
      });
    }
  }

  async function edit(expense: ExpenseInput) {
    setBusy(true);
    setNotice(null);
    setFormNotice("");
    try {
      show(await saveExpense(code, expense));
      closeForm();
    } catch (error) {
      const { code: reason, message } = toProblem(error);
      if (reason === "stale") {
        await startAgain(
          `${message} This is the newer version. Make your change again if it is still needed.`,
        );
      } else if (reason === "not_found") {
        await refresh();
        setNotice({ text: "Someone else deleted this expense." });
        closeForm();
      } else {
        setFormNotice(message);
      }
    }
    setBusy(false);
  }

  async function remove(id: string, version: number, title: string) {
    setBusy(true);
    setFormNotice("");
    try {
      show(await deleteExpense(code, id, version));
      setNotice({
        text: `${title} deleted.`,
        undo: () => void undoRemove(id),
      });
      closeForm();
    } catch (error) {
      const { code: reason, message } = toProblem(error);
      if (reason === "stale") {
        await startAgain(`${message} Check it before deleting.`);
      } else {
        setFormNotice(message);
      }
    }
    setBusy(false);
  }

  /** Fills the form with the newest version, so nobody saves over a change they did not see. */
  async function startAgain(reason: string) {
    await refresh();
    setFormNumber((number) => number + 1);
    setFormNotice(reason);
  }

  async function undoRemove(id: string) {
    try {
      show(await restoreExpense(code, id));
      setNotice(null);
    } catch (error) {
      setNotice({
        text: toProblem(error).message,
        undo: () => void undoRemove(id),
      });
    }
  }

  async function pay(line: PaymentLine, from: Group) {
    const id = crypto.randomUUID();
    setBusy(true);
    try {
      show(await markAsPaid(code, id, line, from));
      setNotice(null);
    } catch (error) {
      const { code: reason, message } = toProblem(error);
      if (reason === "stale") await refresh();
      setNotice({
        text:
          reason === "stale"
            ? `${message} The list is up to date again.`
            : message,
      });
    }
    setBusy(false);
  }

  async function undoPaid(id: string) {
    setBusy(true);
    try {
      show(await undoPayment(code, id));
      setNotice(null);
    } catch (error) {
      setNotice({
        text: toProblem(error).message,
        undo: () => void undoPaid(id),
      });
    }
    setBusy(false);
  }

  function open(target: string) {
    setFormNotice("");
    openForm(target);
  }

  if (form === "new") {
    const payer = [lastPayer, group.expenses[0]?.paid_by_member_id].find((id) =>
      group.members.some((member) => member.id === id),
    );
    return (
      <ExpenseForm
        group={group}
        initial={newDraft(group, payer ?? group.members[0]?.id ?? "")}
        notice=""
        busy={false}
        onSave={(expense, another, seconds) =>
          void addAndCount(expense, another, seconds)
        }
        onClose={closeForm}
      />
    );
  }

  if (form === "share") {
    return <SharePage code={code} group={group} onClose={closeForm} />;
  }

  const person = group.members.find((member) => member.id === form);
  if (person) {
    return <PersonPage group={group} person={person} onClose={closeForm} />;
  }

  const editing = group.expenses.find((expense) => expense.id === form);
  if (editing) {
    return (
      <ExpenseForm
        key={`${editing.id} ${String(formNumber)}`}
        group={group}
        initial={draftOf(editing)}
        notice={formNotice}
        busy={busy}
        onSave={(expense) => void edit(expense)}
        onDelete={(version) =>
          void remove(editing.id, version, editing.title || "Expense")
        }
        onClose={closeForm}
      />
    );
  }

  return (
    <GroupView
      code={code}
      group={group}
      offline={problem !== null}
      busy={busy}
      // If only the reply was lost, the expense is already in the group.
      unsaved={unsaved.filter(
        (item) => !group.expenses.some(({ id }) => id === item.expense.id),
      )}
      notice={
        notice ?? (form ? { text: "This is no longer in the group." } : null)
      }
      onOpen={open}
      onChanged={show}
      onPaid={(line) => void pay(line, group)}
      onUndoPaid={(id) => void undoPaid(id)}
      onRetry={(expense) => void add(expense)}
      onDiscard={(id) => {
        setUnsaved((list) => list.filter((item) => item.expense.id !== id));
      }}
      onDismiss={() => {
        setNotice(null);
        if (form) closeForm();
      }}
    />
  );
}
