import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { App } from "./App.tsx";
import { createFakeDatabase } from "./fakeDatabase.ts";

let database: ReturnType<typeof createFakeDatabase>;

beforeEach(() => {
  database = createFakeDatabase();
  vi.stubGlobal("fetch", database.fetch);
  localStorage.clear();
  history.replaceState(null, "", "/");
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const field = (name: string | RegExp) => screen.getByLabelText(name);
const button = (name: string | RegExp) =>
  screen.getByRole<HTMLButtonElement>("button", { name });
const type = (name: string | RegExp, value: string) =>
  fireEvent.change(field(name), { target: { value } });
const tap = (name: string | RegExp) => fireEvent.click(button(name));
const answer = () => screen.getByRole("region", { name: "Who pays whom" });
const saves = () =>
  database.calls.filter(({ name }) => name === "save_expense");

function addName(name: string) {
  type(/^Who was there/, name);
  const { form } = field(/^Who was there/) as HTMLInputElement;
  if (form) fireEvent.submit(form);
}

/** A group of Amal, Bimal and Chathu, with the expense form open. */
async function startGroup() {
  render(<App />);
  type("Currency", "LKR");
  addName("Amal, Bimal");
  type(/^Who was there/, "Chathu");
  tap("Add the first expense");
  await screen.findByRole("heading", { name: "Add expense" });
}

async function addExpense(amount: string, title: string) {
  type(/^Amount/, amount);
  type(/^For/, title);
  tap("Save");
  await screen.findByRole("button", { name: new RegExp(`^${title}`) });
}

it("starts a group from typed names, including one that was not added yet", async () => {
  await startGroup();

  const people = database.getGroup()?.members.map((member) => member.name);
  expect(people).toEqual(["Amal", "Bimal", "Chathu"]);
  expect(location.pathname).toBe("/g");
  expect(location.hash).toMatch(/^#[a-z2-7]{26}$/);
});

it("asks for two people, and refuses the same name twice", () => {
  render(<App />);
  addName("Amal");
  addName("amal");
  expect(screen.getByRole("alert").textContent).toContain("already");

  type(/^Who was there/, "");
  tap("Add the first expense");
  expect(screen.getByRole("alert").textContent).toContain("two people");
  expect(database.calls).toEqual([]);
});

it("does not make a second group when starting is tried again", async () => {
  render(<App />);
  addName("Amal, Bimal");
  const sent: unknown[] = [];
  vi.stubGlobal("fetch", (url: string, options: RequestInit) => {
    sent.push(options.body);
    return sent.length === 1
      ? Promise.reject(new TypeError("offline"))
      : database.fetch(url, options);
  });
  tap("Add the first expense");
  await screen.findByText(/No connection/);
  tap("Add the first expense");
  await screen.findByRole("heading", { name: "Add expense" });

  expect(sent[1]).toBe(sent[0]);
});

it("shows who pays whom after an amount and Save", async () => {
  await startGroup();
  expect(button("Save").disabled).toBe(true);
  await addExpense("900", "Food");

  expect(answer().textContent).toContain("Bimal pays AmalLKR 300");
  expect(answer().textContent).toContain("Chathu pays AmalLKR 300");
  expect(screen.getByText("Amal paid, shared by all")).toBeDefined();
});

it("keeps the payer and is ready for the next amount after Save + add another", async () => {
  await startGroup();
  type("Paid by", database.getGroup()?.members[1]?.id ?? "");
  type(/^Amount/, "500");
  tap(/Chathu/);
  tap("Save + add another");

  const amount = field(/^Amount/) as HTMLInputElement;
  expect(amount.value).toBe("");
  expect(document.activeElement).toBe(amount);
  expect(
    screen.getByRole("option", { name: "Bimal", selected: true }),
  ).toBeDefined();
  expect(button(/Chathu/).getAttribute("aria-pressed")).toBe("true");
  await waitFor(() => {
    expect(database.calls.at(-1)).toMatchObject({
      name: "record_event",
      body: {
        name: "expense_added",
        properties: { seconds: expect.any(Number) as number, another: true },
      },
    });
  });
});

it("keeps Save off until exact amounts add up", async () => {
  await startGroup();
  type(/^Amount/, "1000");
  fireEvent.click(field("Exact amounts"));
  type("Amal", "700");
  expect(screen.getByRole("status").textContent).toBe("LKR 300 left to assign");
  expect(button("Save").disabled).toBe(true);

  type("Bimal", "300");
  expect(button("Save").disabled).toBe(false);
  tap("Save");
  await waitFor(() => {
    expect(answer().textContent).toContain("Bimal pays AmalLKR 300");
  });
});

it("keeps an expense that could not be sent, and sends the same one again", async () => {
  await startGroup();
  type(/^Amount/, "900");
  database.offline = true;
  tap("Save");
  await screen.findByText(/^Not saved/);

  database.offline = false;
  tap("Try again");
  await screen.findByText("Amal paid, shared by all");
  expect(saves()).toHaveLength(1);
  expect(database.getGroup()?.expenses).toHaveLength(1);
});

it("edits, deletes and brings back an expense", async () => {
  await startGroup();
  await addExpense("900", "Food");

  tap(/^Food/);
  type(/^Amount/, "1200");
  tap("Save");
  await waitFor(() => {
    expect(answer().textContent).toContain("LKR 400");
  });

  tap(/^Food/);
  tap("Delete this expense");
  await screen.findByText("Food deleted.");
  expect(database.getGroup()?.expenses).toEqual([]);
  tap("Undo");
  await screen.findByRole("button", { name: /^Food/ });
});

it("does not overwrite a friend's change", async () => {
  await startGroup();
  await addExpense("900", "Food");
  tap(/^Food/);
  type(/^Amount/, "1200");
  database.change((group) => ({
    ...group,
    expenses: group.expenses.map((expense) => ({
      ...expense,
      title: "Dinner",
      version: expense.version + 1,
    })),
  }));
  tap("Save");

  await screen.findByText(/Someone else changed this first/);
  expect((field(/^For/) as HTMLInputElement).value).toBe("Dinner");
  expect((field(/^Amount/) as HTMLInputElement).value).toBe("900");
  expect(database.getGroup()?.expenses[0]?.amount).toBe(90000);
});

it("shows a friend's change when the phone is opened again", async () => {
  await startGroup();
  await addExpense("900", "Food");
  database.change((group) => ({ ...group, name: "Birthday" }));
  act(() => {
    window.dispatchEvent(new Event("focus"));
  });

  await screen.findByRole("heading", { name: "Birthday" });
});

it("adds a person later, who does not join earlier expenses", async () => {
  await startGroup();
  await addExpense("900", "Food");
  tap("Add a person");
  type("Name", "Dilini");
  tap("Add");

  await waitFor(() => {
    expect(
      within(screen.getByRole("list", { name: "People" })).getByText("Dilini"),
    ).toBeDefined();
  });
  expect(answer().textContent).not.toContain("Dilini");
  expect(screen.getByText("Amal paid, shared by 3")).toBeDefined();
});

it("explains a link that is incomplete or does not open a group", async () => {
  history.replaceState(null, "", "/g#abc");
  render(<App />);
  expect(screen.getByText("This link is not complete")).toBeDefined();
  cleanup();

  history.replaceState(null, "", `/g#${"a".repeat(26)}`);
  render(<App />);
  await screen.findByText("This link does not open a group");
});
