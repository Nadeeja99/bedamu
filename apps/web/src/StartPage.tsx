import type { Group } from "@bedamu/shared";
import { useRef, useState, type SubmitEvent } from "react";
import { toProblem, type NewGroup } from "./api.ts";
import { CurrencyField } from "./CurrencyField.tsx";
import { guessCurrency } from "./currencyGuess.ts";
import { longDate } from "./dates.ts";
import { Example } from "./Example.tsx";
import { MyGroups } from "./MyGroups.tsx";
import { newGroup, startGroup } from "./startGroup.ts";
import { TopBar } from "./TopBar.tsx";

export function StartPage({
  onCreated,
}: {
  onCreated: (code: string, group: Group) => void;
}) {
  const [names, setNames] = useState<string[]>([]);
  const [typed, setTyped] = useState("");
  const [title, setTitle] = useState("");
  const [currency, setCurrency] = useState(guessCurrency);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const nameField = useRef<HTMLInputElement>(null);
  const lastRequest = useRef<NewGroup>(null);

  /** Adds what was typed, and returns the full list. Null if a name cannot be used. */
  function addTyped(): string[] | null {
    const next = [...names];
    for (const part of typed.split(",")) {
      const name = part.trim();
      if (!name) continue;
      if (next.some((other) => other.toLowerCase() === name.toLowerCase())) {
        setMessage(`${name} is already in the list. Add an initial, perhaps?`);
        return null;
      }
      next.push(name);
    }
    if (next.length > 50) {
      setMessage("A group can have up to 50 people.");
      return null;
    }
    setNames(next);
    setTyped("");
    setMessage("");
    return next;
  }

  async function start() {
    const people = addTyped();
    if (!people) return;
    if (people.length < 2) {
      setMessage("Add at least two people, including yourself.");
      nameField.current?.focus();
      return;
    }

    const request = buildRequest(people, title, currency, lastRequest.current);
    lastRequest.current = request;
    setBusy(true);
    try {
      onCreated(request.code, await startGroup(request));
    } catch (error) {
      setMessage(toProblem(error).message);
      setBusy(false);
    }
  }

  function onAddName(event: SubmitEvent) {
    event.preventDefault();
    addTyped();
    nameField.current?.focus();
  }

  return (
    <>
      <TopBar
        onHome={(event) => {
          // This is the start page already. Loading it again would lose the typed names.
          event.preventDefault();
          window.scrollTo(0, 0);
        }}
      >
        <nav className="row" aria-label="About">
          <a className="quiet" href="/terms">
            Terms
          </a>
          <a className="quiet" href="/privacy">
            Privacy
          </a>
        </nav>
      </TopBar>
      <main className="page start">
        <div className="intro">
          <h1>Split any bill</h1>
          <p>Add people, add what was paid, see who pays whom. No sign-up.</p>
        </div>
        <div className="start-form card">
          <form className="add-name" onSubmit={onAddName}>
            <label htmlFor="name">Who was there? Include yourself.</label>
            <div className="row">
              <input
                id="name"
                ref={nameField}
                value={typed}
                onChange={(event) => {
                  setTyped(event.target.value);
                }}
                placeholder={names.length === 0 ? "Type a name" : "Next name"}
                autoComplete="off"
                autoCapitalize="words"
                enterKeyHint="next"
                maxLength={500}
                autoFocus
              />
              <button className="secondary" type="submit">
                Add
              </button>
            </div>
          </form>

          {names.length > 0 && (
            <ul className="people" aria-label="People">
              {names.map((name) => (
                <li key={name}>
                  <button
                    className="chip"
                    aria-label={`Remove ${name}`}
                    onClick={() => {
                      setNames(names.filter((other) => other !== name));
                    }}
                  >
                    {name} <span aria-hidden="true">×</span>
                  </button>
                </li>
              ))}
            </ul>
          )}

          <div className="options">
            <div>
              <label htmlFor="title">Group name (optional)</label>
              <input
                id="title"
                value={title}
                onChange={(event) => {
                  setTitle(event.target.value);
                }}
                placeholder={longDate()}
                autoComplete="off"
                maxLength={80}
              />
            </div>
            <CurrencyField value={currency} onChange={setCurrency} />
          </div>

          <p className="problem" role="alert">
            {message}
          </p>
          <button
            className="button"
            disabled={busy}
            onClick={() => void start()}
          >
            {busy ? "Starting..." : "Add the first expense"}
          </button>
          <MyGroups />
        </div>
        <Example />
      </main>
    </>
  );
}

/**
 * Trying again after a lost reply must send the same IDs and codes, or there would be two groups.
 * If something was changed in between, it is a new group.
 */
function buildRequest(
  names: string[],
  title: string,
  currency: string,
  last: NewGroup | null,
): NewGroup {
  const name = title.trim() || longDate();
  if (
    last?.name === name &&
    last.currency === currency &&
    last.members.map((member) => member.name).join() === names.join()
  ) {
    return last;
  }
  return newGroup(names, name, currency);
}
