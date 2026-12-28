import type { Group } from "@bedamu/shared";
import { useCallback, useEffect, useRef, useState } from "react";
import { recordEvent, saveExpense, toProblem } from "./api.ts";
import {
  addUnsent,
  getBrowserId,
  getUnsent,
  removeUnsent,
  type UnsentExpense,
} from "./storage.ts";

const RETRY_MS = 10_000;

export interface Unsent extends UnsentExpense {
  /** Why the database refused it. Null while it can still be sent. */
  refusal: string | null;
}

interface UnsentOptions {
  code: string;
  groupId: string;
  show: (group: Group) => void;
  /** Loads the group again. False if that did not work. */
  refresh: () => Promise<boolean>;
}

/**
 * Sends new expenses in the background, one after another. They stay on the phone until the
 * database has them, so a bad signal or a closed page loses nothing. The database recognizes the ID
 * of an expense it already has, so sending one again never makes a second one.
 */
export function useUnsent({ code, groupId, show, refresh }: UnsentOptions) {
  const [items, setItems] = useState<Unsent[]>(() =>
    getUnsent(groupId).map((item) => ({ ...item, refusal: null })),
  );
  const [noSignal, setNoSignal] = useState(false);
  const queue = useRef(items);
  const sending = useRef(false);

  const change = useCallback((next: Unsent[]) => {
    queue.current = next;
    setItems(next);
  }, []);

  const remove = useCallback(
    (id: string) => {
      removeUnsent(groupId, id);
      change(queue.current.filter(({ expense }) => expense.id !== id));
    },
    [change, groupId],
  );

  const setRefusal = useCallback(
    (id: string, refusal: string | null) => {
      change(
        queue.current.map((item) =>
          item.expense.id === id ? { ...item, refusal } : item,
        ),
      );
    },
    [change],
  );

  const send = useCallback(async () => {
    if (sending.current) return;
    sending.current = true;
    for (;;) {
      const next = queue.current.find(({ refusal }) => refusal === null);
      if (!next) break;
      const { expense, seconds, another } = next;
      try {
        show(await saveExpense(code, expense));
        remove(expense.id);
        setNoSignal(false);
        recordEvent(code, getBrowserId(), "expense_added", {
          seconds: Math.round(seconds * 10) / 10,
          another,
        });
      } catch (error) {
        const problem = toProblem(error);
        if (problem.canRetry) {
          setNoSignal(true);
          break;
        }
        if (problem.code === "stale" || problem.code === "not_found") {
          // It was saved before and only the reply got lost. A friend changed or deleted it since.
          // If the group itself does not open, keep the expense for the new link.
          if (!(await refresh())) break;
          remove(expense.id);
        } else {
          setRefusal(expense.id, problem.message);
        }
      }
    }
    sending.current = false;
  }, [code, refresh, remove, setRefusal, show]);

  useEffect(() => {
    const sendIfVisible = () => {
      if (document.visibilityState === "visible") void send();
    };
    sendIfVisible();
    const timer = setInterval(sendIfVisible, RETRY_MS);
    document.addEventListener("visibilitychange", sendIfVisible);
    window.addEventListener("online", sendIfVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", sendIfVisible);
      window.removeEventListener("online", sendIfVisible);
    };
  }, [send]);

  function add(item: UnsentExpense) {
    // A double tap on Save arrives twice with the same ID.
    if (queue.current.some(({ expense }) => expense.id === item.expense.id)) {
      return;
    }
    addUnsent(groupId, item);
    change([...queue.current, { ...item, refusal: null }]);
    void send();
  }

  function retry(id: string) {
    setRefusal(id, null);
    void send();
  }

  return { items, noSignal, add, remove, retry };
}
