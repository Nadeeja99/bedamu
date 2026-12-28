import { useSyncExternalStore } from "react";
import { isCode } from "./codes.ts";

/** What is open on top of the group: "new", "share", or the ID of an expense or a person. */
type Form = string | null;

export type Route =
  | { page: "start" }
  | { page: "broken-link" }
  | { page: "group"; code: string; form: Form };

/**
 * The link code is after "#", because browsers do not send that part to the web host. The open form
 * is in the history, so that the phone's Back button closes it.
 */
export function useRoute(): Route {
  const [path, hash, form] = useSyncExternalStore(subscribe, getSnapshot).split(
    "\n",
  ) as [string, string, string];

  if (path !== "/g") return { page: "start" };
  const code = hash.slice(1);
  if (!isCode(code)) return { page: "broken-link" };
  return { page: "group", code, form: form || null };
}

function subscribe(onChange: () => void): () => void {
  window.addEventListener("popstate", onChange);
  window.addEventListener("hashchange", onChange);
  return () => {
    window.removeEventListener("popstate", onChange);
    window.removeEventListener("hashchange", onChange);
  };
}

function getSnapshot(): string {
  const state = history.state as { form?: Form } | null;
  return [location.pathname, location.hash, state?.form ?? ""].join("\n");
}

/** Browsers announce Back and Forward, but not changes made by the page itself. */
function announce(): void {
  window.dispatchEvent(new PopStateEvent("popstate"));
}

/** Replaces the start page, so that Back does not return to a form that was already used. */
export function goToNewGroup(code: string): void {
  history.replaceState(null, "", `/g#${code}`);
  history.pushState({ form: "new" }, "");
  announce();
}

export function openForm(form: string): void {
  history.pushState({ form }, "");
  announce();
}

export function closeForm(): void {
  history.back();
}
