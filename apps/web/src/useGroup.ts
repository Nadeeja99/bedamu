import type { Group } from "@bedamu/shared";
import { useCallback, useEffect, useRef, useState } from "react";
import { getGroup, toProblem, type Problem } from "./api.ts";

const REFRESH_MS = 15_000;

/** Loads a group and keeps it up to date while the page is visible. */
export function useGroup(code: string, initial: Group | null) {
  const [group, setGroup] = useState(initial);
  const [problem, setProblem] = useState<Problem | null>(null);
  const version = useRef(initial?.version ?? null);

  /** Shows a newer version. Replies can arrive in the wrong order, so older ones are ignored. */
  const show = useCallback((next: Group) => {
    setProblem(null);
    if (version.current !== null && next.version <= version.current) return;
    version.current = next.version;
    setGroup(next);
  }, []);

  const refresh = useCallback(async (): Promise<boolean> => {
    try {
      const next = await getGroup(code, version.current);
      if (next) show(next);
      else setProblem(null);
      return true;
    } catch (error) {
      setProblem(toProblem(error));
      return false;
    }
  }, [code, show]);

  useEffect(() => {
    const refreshIfVisible = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    refreshIfVisible();
    const timer = setInterval(refreshIfVisible, REFRESH_MS);
    document.addEventListener("visibilitychange", refreshIfVisible);
    window.addEventListener("focus", refreshIfVisible);
    window.addEventListener("online", refreshIfVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refreshIfVisible);
      window.removeEventListener("focus", refreshIfVisible);
      window.removeEventListener("online", refreshIfVisible);
    };
  }, [refresh]);

  return { group, problem, show, refresh };
}
