import { useSyncExternalStore } from "react";
import { isCode } from "./codes.ts";

const OWN_CHANGE = "bedamu:route";

/** What is open on top of the group: "new", "share", "menu", or the ID of an expense or a person. */
type Form = string | null;

export type Route =
  | { page: "start" }
  | { page: "privacy" }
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

  if (path === "/privacy") return { page: "privacy" };
  if (path !== "/g") return { page: "start" };
  const code = hash.slice(1);
  if (!isCode(code)) return { page: "broken-link" };
  return { page: "group", code, form: form || null };
}

function subscribe(onChange: () => void): () => void {
  window.addEventListener("popstate", onChange);
  window.addEventListener("hashchange", onChange);
  window.addEventListener(OWN_CHANGE, onChange);
  return () => {
    window.removeEventListener("popstate", onChange);
    window.removeEventListener("hashchange", onChange);
    window.removeEventListener(OWN_CHANGE, onChange);
  };
}

function getSnapshot(): string {
  const state = history.state as { form?: Form } | null;
  return [location.pathname, location.hash, state?.form ?? ""].join("\n");
}

/** Browsers announce Back and Forward, but not changes made by the page itself. */
function announce(): void {
  window.dispatchEvent(new Event(OWN_CHANGE));
}

/** Replaces the current page, so that Back does not return to one that is no longer of use. */
export function replaceWithGroup(code: string, form: Form = null): void {
  history.replaceState(null, "", `/g#${code}`);
  if (form) history.pushState({ form }, "");
  announce();
}

export function goToStart(): void {
  history.pushState(null, "", "/");
  announce();
}

export function openForm(form: string): void {
  history.pushState({ form }, "");
  // Browsers bring the old position back when the form closes.
  window.scrollTo(0, 0);
  announce();
}

let closing = false;

/** Browsers go back a moment later. Until then, a double tap must not go back twice. */
export function closeForm(whenClosed?: () => void): void {
  if (closing) return;
  closing = true;
  window.addEventListener(
    "popstate",
    () => {
      closing = false;
      whenClosed?.();
    },
    { once: true },
  );
  history.back();
}
