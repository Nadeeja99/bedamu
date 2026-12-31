import { getPaymentLines, type Group, type PaymentLine } from "@bedamu/shared";
import { useEffect, useState, type ReactNode } from "react";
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
import { GroupView, type Notice } from "./GroupView.tsx";
import { markAsPaid } from "./markAsPaid.ts";
import { MenuPage } from "./MenuPage.tsx";
import { PersonPage } from "./PersonPage.tsx";
import { closeForm, openForm } from "./route.ts";
import { SharePage } from "./SharePage.tsx";
import { getSavedGroup, markCounted } from "./storage.ts";
import { useUnsent } from "./useUnsent.ts";

interface OpenGroupProps {
  code: string;
  group: Group;
  /** What is open on top of the group. See the route. */
  form: string | null;
  offline: boolean;
  show: (group: Group) => void;
  refresh: () => Promise<boolean>;
}

/** A group that is loaded, and everything that can be done with it. */
export function OpenGroup({
  code,
  group,
  form,
  offline,
  show,
  refresh,
}: OpenGroupProps) {
  const unsent = useUnsent({ code, groupId: group.id, show, refresh });
  const [creatorCode] = useState(() => getSavedGroup(code)?.creatorCode);
  const isOwner = creatorCode !== undefined;
  const canEdit = isOwner || group.friends_can_edit;
  const [lastPayer, setLastPayer] = useState<string>();
  const [notice, setNotice] = useState<Notice | null>(null);
  const [formNotice, setFormNotice] = useState("");
  const [formNumber, setFormNumber] = useState(0);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (getSavedGroup(code)?.counted) return;
    void recordEvent(code, "group_opened", { owner: isOwner }).then(
      (isSaved) => {
        if (isSaved) markCounted(code);
      },
    );
  }, [code, isOwner]);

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
      const next = await markAsPaid(code, id, line, from);
      show(next);
      setNotice(null);
      if (getPaymentLines(next).length === 0) {
        void recordEvent(code, "group_settled", {});
      }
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

  function close() {
    closeForm();
  }

  function open(target: string) {
    setFormNotice("");
    openForm(target);
  }

  const editing = group.expenses.find((expense) => expense.id === form);
  const person = group.members.find((member) => member.id === form);
  let panel: ReactNode = null;
  if (form === "new" && canEdit) {
    const payer = [lastPayer, group.expenses[0]?.paid_by_member_id].find((id) =>
      group.members.some((member) => member.id === id),
    );
    panel = (
      <ExpenseForm
        group={group}
        initial={newDraft(group, payer ?? group.members[0]?.id ?? "")}
        notice=""
        busy={false}
        onSave={(expense, another, seconds) => {
          setNotice(null);
          setLastPayer(expense.paid_by_member_id);
          unsent.add({ expense, another, seconds });
          if (!another) closeForm();
        }}
        onClose={close}
      />
    );
  } else if (form === "share") {
    panel = (
      <SharePage code={code} group={group} isOwner={isOwner} onClose={close} />
    );
  } else if (form === "menu") {
    panel = (
      <MenuPage
        code={code}
        group={group}
        creatorCode={creatorCode}
        hasUnsent={unsent.items.length > 0}
        onChanged={show}
        onClose={close}
      />
    );
  } else if (person) {
    panel = (
      <PersonPage
        key={person.id}
        code={code}
        group={group}
        person={person}
        isOwner={isOwner}
        canEdit={canEdit}
        isWaiting={unsent.items.some(
          ({ expense }) =>
            expense.paid_by_member_id === person.id ||
            expense.shares.some(({ member_id }) => member_id === person.id),
        )}
        onRenamed={show}
        onRemoved={(next) => {
          show(next);
          setNotice({ text: `${person.name} removed.` });
          closeForm();
        }}
        onClose={close}
      />
    );
  } else if (editing && canEdit) {
    panel = (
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
        onClose={close}
      />
    );
  }
  // The open form is in the history, so it can point to something that a friend deleted, or that only
  // the owner can still change.
  const isMissing = form !== null && panel === null;
  const isRefused = form === "new" || editing !== undefined;

  return (
    <GroupView
      code={code}
      group={group}
      isOwner={isOwner}
      canEdit={canEdit}
      offline={offline}
      busy={busy}
      // If only the reply was lost, the expense is already in the group.
      unsent={unsent.items.filter(
        (item) => !group.expenses.some(({ id }) => id === item.expense.id),
      )}
      noSignal={unsent.noSignal}
      notice={
        notice ??
        (isMissing
          ? {
              text: isRefused
                ? "Only the person who started this group can change it."
                : "This is no longer in the group.",
            }
          : null)
      }
      panel={panel}
      isTyping={form === "new" || editing !== undefined}
      onOpen={open}
      onChanged={show}
      onPaid={(line) => void pay(line, group)}
      onUndoPaid={(id) => void undoPaid(id)}
      onRetry={unsent.retry}
      onDiscard={unsent.remove}
      onDismiss={() => {
        setNotice(null);
        if (isMissing) closeForm();
      }}
    />
  );
}
