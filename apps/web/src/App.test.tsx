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
  vi.restoreAllMocks();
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

  expect(answer().textContent).toContain("Bimal pays AmalLKR 300.00");
  expect(answer().textContent).toContain("Chathu pays AmalLKR 300.00");
  expect(screen.getByText("Shared by everyone (3)")).toBeDefined();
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
  expect(screen.getByRole("status").textContent).toBe(
    "LKR 300.00 left to assign",
  );
  expect(button("Save").disabled).toBe(true);

  type("Bimal", "300");
  expect(button("Save").disabled).toBe(false);
  tap("Save");
  await waitFor(() => {
    expect(answer().textContent).toContain("Bimal pays AmalLKR 300.00");
  });
});

const goOnline = () => {
  database.offline = false;
  act(() => {
    window.dispatchEvent(new Event("online"));
  });
};

/** Closes the page and opens the same address again. */
const reload = () => {
  cleanup();
  render(<App />);
};

async function addWithoutSignal(amount: string) {
  type(/^Amount/, amount);
  database.offline = true;
  tap("Save");
  await screen.findByText(/^Waiting to send/);
}

it("adds a service charge only when asked, and keeps it for the next item", async () => {
  const label = "Service charge or tax";
  await startGroup();
  expect(screen.queryByLabelText(label)).toBeNull();
  type(/^Amount/, "5000");
  tap(/Add service charge or tax/);
  type(label, "10");
  expect(screen.getByText("LKR 5,500.00")).toBeDefined();
  tap("Save + add another");

  expect((field(label) as HTMLInputElement).value).toBe("10");
  expect(document.activeElement).toBe(field(/^Amount/));
  tap("Remove service charge or tax");
  expect(screen.queryByLabelText(label)).toBeNull();
  await addExpense("900", "Taxi");
  expect(database.getGroup()?.expenses.map(({ amount }) => amount)).toEqual([
    90_000, 550_000,
  ]);

  tap(/Add expense/);
  await screen.findByRole("heading", { name: "Add expense" });
  expect(screen.queryByLabelText(label)).toBeNull();
});

it("sends an expense once when the signal returns", async () => {
  await startGroup();
  await addWithoutSignal("900");
  goOnline();

  await screen.findByText("Shared by everyone (3)");
  expect(screen.queryByText(/^Waiting to send/)).toBeNull();
  goOnline();
  expect(saves()).toHaveLength(1);
});

it("sends an expense after the page was closed and opened again", async () => {
  await startGroup();
  await addWithoutSignal("900");
  cleanup();
  database.offline = false;
  render(<App />);

  await screen.findByText("Shared by everyone (3)");
  expect(database.getGroup()?.expenses).toHaveLength(1);
  reload();
  await screen.findByText("Shared by everyone (3)");
  expect(saves()).toHaveLength(1);
});

it("keeps the order of several unsent expenses", async () => {
  await startGroup();
  database.offline = true;
  for (const title of ["First", "Second", "Third"]) {
    type(/^Amount/, "900");
    type(/^For/, title);
    tap("Save + add another");
  }
  // Let the first attempt fail.
  await act(() => Promise.resolve());
  goOnline();

  await waitFor(() => {
    expect(saves().map(({ body }) => body.title)).toEqual([
      "First",
      "Second",
      "Third",
    ]);
  });
});

it("saves one expense for a double tap, and stays in the group", async () => {
  await startGroup();
  type(/^Amount/, "900");
  const save = button("Save");
  fireEvent.click(save);
  fireEvent.click(save);

  await screen.findByText("Shared by everyone (3)");
  expect(saves()).toHaveLength(1);
  expect(location.pathname).toBe("/g");
});

it("does not add an expense twice when only the reply was lost", async () => {
  await startGroup();
  type(/^Amount/, "900");
  database.loseNextReply = true;
  tap("Save");
  await screen.findByText(/^Waiting to send/);
  goOnline();

  await screen.findByText("Shared by everyone (3)");
  expect(database.getGroup()?.expenses).toHaveLength(1);
});

it("does not bring back an expense that a friend deleted or changed since", async () => {
  await startGroup();
  type(/^Amount/, "900");
  database.loseNextReply = true;
  tap("Save");
  await screen.findByText(/^Waiting to send/);
  database.change((group) => ({
    ...group,
    expenses: group.expenses.map((expense) => ({
      ...expense,
      title: "Dinner",
      version: 2,
    })),
  }));
  goOnline();

  await screen.findByRole("button", { name: /^Dinner/ });
  expect(screen.queryByText(/^Not saved/)).toBeNull();
  expect(screen.queryByText(/^Waiting to send/)).toBeNull();
  expect(Object.keys(localStorage).join()).not.toContain("unsent");
});

it("says why an expense was refused, and does not send it again by itself", async () => {
  await startGroup();
  await addWithoutSignal("900");
  let tries = 0;
  vi.stubGlobal("fetch", (url: string, options: RequestInit) => {
    if (!url.endsWith("save_expense")) return database.fetch(url, options);
    tries += 1;
    return Promise.resolve(
      Response.json({ code: "currency_changed" }, { status: 409 }),
    );
  });
  goOnline();
  await screen.findByText(/^Not saved. The group now uses another currency/);
  goOnline();
  expect(tries).toBe(1);

  tap("Remove expense");
  expect(screen.queryByText(/^Not saved/)).toBeNull();
});

it("edits, deletes and brings back an expense", async () => {
  await startGroup();
  await addExpense("900", "Food");

  tap(/^Food/);
  type(/^Amount/, "1200");
  tap("Save");
  await waitFor(() => {
    expect(answer().textContent).toContain("LKR 400.00");
  });

  tap(/^Food/);
  tap("Delete this expense");
  await screen.findByText("Food deleted.");
  expect(database.getGroup()?.expenses).toEqual([]);
  tap("Undo");
  await screen.findByRole("button", { name: /^Food/ });
});

it("takes the date of today, unless another one is chosen", async () => {
  await startGroup();
  expect(screen.queryByLabelText("Date")).toBeNull();
  tap("Date: today");
  type("Date", "2026-02-14");
  type(/^Amount/, "500");
  tap("Save + add another");
  // The next item of the same evening.
  expect((field("Date") as HTMLInputElement).value).toBe("2026-02-14");
  await addExpense("900", "Food");
  expect(saves().map(({ body }) => body.spent_on)).toEqual([
    "2026-02-14",
    "2026-02-14",
  ]);

  tap(/^Food/);
  tap("Date: 14 Feb");
  type("Date", "");
  expect(button("Save").disabled).toBe(true);
  type("Date", "2026-02-15");
  tap("Save");
  await screen.findByRole("button", { name: /^Food.*15 Feb/ });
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
  expect((field(/^Amount/) as HTMLInputElement).value).toBe("900.00");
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
  expect(screen.getByText("Shared by Amal, Bimal, Chathu")).toBeDefined();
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

it("marks one payment as paid without changing the others, and undoes it", async () => {
  await startGroup();
  await addExpense("900", "Food");
  tap("Paid: Bimal to Amal");

  const paid = await screen.findByRole("region", { name: "Marked as paid" });
  expect(paid.textContent).toContain("Bimal paid Amal LKR 300.00");
  expect(answer().textContent).not.toContain("Bimal");
  expect(answer().textContent).toContain("Chathu pays AmalLKR 300.00");

  tap("Paid: Chathu to Amal");
  await waitFor(() => {
    expect(answer().textContent).toContain("All settled");
  });

  tap("Undo: Bimal paid Amal");
  await waitFor(() => {
    expect(answer().textContent).toContain("Bimal pays AmalLKR 300.00");
  });
  expect(answer().textContent).not.toContain("Chathu");
});

it("still marks a payment as paid when a friend changed something else", async () => {
  await startGroup();
  await addExpense("900", "Food");
  database.change((group) => ({ ...group, name: "Birthday" }));
  tap("Paid: Bimal to Amal");

  const paid = await screen.findByRole("region", { name: "Marked as paid" });
  expect(paid.textContent).toContain("Bimal paid Amal LKR 300.00");
  expect(database.getGroup()?.payments).toHaveLength(1);
});

it("saves one payment when a friend tapped Paid first", async () => {
  await startGroup();
  await addExpense("900", "Food");
  database.change((group) => ({
    ...group,
    payments: [
      {
        id: "friend",
        from_member_id: group.members[1]?.id ?? "",
        to_member_id: group.members[0]?.id ?? "",
        amount: 30000,
        currency: "LKR",
        expense_version: group.expense_version,
      },
    ],
  }));
  tap("Paid: Bimal to Amal");

  await screen.findByText(/The list is up to date again/);
  expect(database.getGroup()?.payments).toHaveLength(1);
  expect(answer().textContent).not.toContain("Bimal");
});

it("does not mark a payment as paid when its amount changed", async () => {
  await startGroup();
  await addExpense("900", "Food");
  database.change((group) => ({
    ...group,
    expense_version: group.expense_version + 1,
    expenses: group.expenses.map((expense) => ({
      ...expense,
      amount: 180000,
      shares: expense.shares.map((share) => ({ ...share, amount: 60000 })),
    })),
  }));
  tap("Paid: Bimal to Amal");

  await screen.findByText(/The list is up to date again/);
  expect(database.getGroup()?.payments).toEqual([]);
  expect(answer().textContent).toContain("Bimal pays AmalLKR 600.00");
});

it("shows the total, everyone's balance, and who shared an expense", async () => {
  await startGroup();
  expect(screen.queryByRole("region", { name: "Balances" })).toBeNull();
  type(/^Amount/, "1000");
  tap(/Chathu/);
  type(/^For/, "Taxi");
  tap("Save");

  await screen.findByText("Shared by Amal, Bimal");
  const region = (name: string) => screen.getByRole("region", { name });
  expect(region("Summary").textContent).toContain("LKR 1,000.00");
  expect(region("Summary").textContent).toContain("1 expense · 3 people");
  const rows = within(region("Balances")).getAllByRole("listitem");
  expect(rows.map((row) => row.textContent)).toEqual([
    "AAmalPaid LKR 1,000.00Share LKR 500.00Gets back LKR 500.00",
    "BBimalPaid LKR 0.00Share LKR 500.00Pays LKR 500.00",
    "CChathuPaid LKR 0.00Share LKR 0.00Settled ",
  ]);
});

it("opens a person's page from the balances, also for a friend", async () => {
  await startGroup();
  await addExpense("900", "Food");
  tap("Details for Bimal");
  await screen.findByRole("heading", { name: "Pays LKR 300.00" });
  tap("Back");
  await screen.findByRole("button", { name: "Share" });

  openAsFriend();
  await screen.findByText(VIEW_ONLY);
  tap("Details for Amal");
  await screen.findByRole("heading", { name: "Gets back LKR 600.00" });
});

/** Collects what is written in a picture. The test browser cannot draw. */
function stubDrawing() {
  const written: string[] = [];
  const context = new Proxy<Record<string, unknown>>(
    {
      fillText: (text: string) => written.push(text),
      measureText: (text: string) => ({ width: text.length * 10 }),
    },
    { get: (target, name: string) => target[name] ?? (() => undefined) },
  );
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(
    context as unknown as CanvasRenderingContext2D &
      ImageBitmapRenderingContext,
  );
  vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation((done) => {
    done(new Blob(["picture"], { type: "image/png" }));
  });
  return written;
}

it("saves the group as an image without its link", async () => {
  const written = stubDrawing();
  let savedAs = "";
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    savedAs = this.download;
  });
  await startGroup();
  await addExpense("900", "Food");
  tap("Paid: Bimal to Amal");
  await screen.findByRole("region", { name: "Marked as paid" });
  tap("Share");
  tap("Save as image");
  await screen.findByText(/^Saved/);

  expect(savedAs).toBe(`${database.getGroup()?.name ?? ""}.png`);
  for (const text of [
    "LKR 900.00",
    "Chathu pays Amal",
    "Bimal paid Amal",
    "Paid LKR 900.00 · Share LKR 300.00",
    "Gets back LKR 300.00",
    "Settled",
    "Pays LKR 300.00",
    "Food",
    "Shared by: Everyone",
  ]) {
    expect(written).toContain(text);
  }
  expect(written.join()).not.toContain(location.hash.slice(1));
  expect(written.join()).not.toContain("http");
});

it("opens the share sheet on an iPhone, and says when an image cannot be saved", async () => {
  stubDrawing();
  const share = vi.fn((data: ShareData) => {
    expect(data.files?.[0]?.type).toBe("image/png");
    return Promise.reject(new DOMException("closed", "AbortError"));
  });
  vi.stubGlobal("navigator", {
    userAgent: "iPhone",
    maxTouchPoints: 5,
    canShare: () => true,
    share,
  });
  await startGroup();
  await addExpense("900", "Food");
  tap("Share");
  tap("Save as image");
  await waitFor(() => {
    expect(share).toHaveBeenCalledOnce();
  });
  expect(screen.queryByText(/^Could not/)).toBeNull();

  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  tap("Save as image");
  await screen.findByText(/^Could not save it here/);
});

it("prints the group without its link, and says when printing is not possible", async () => {
  const print = vi.fn(() => {
    expect(document.title).toBe(database.getGroup()?.name);
    window.dispatchEvent(new Event("beforeprint"));
    window.dispatchEvent(new Event("afterprint"));
  });
  vi.stubGlobal("print", print);
  document.title = "Bedamu";
  await startGroup();
  await addExpense("900", "Food");
  tap("Share");
  tap("Save as PDF");

  expect(print).toHaveBeenCalledOnce();
  expect(document.title).toBe("Bedamu");
  const paper = document.querySelector(".printout")?.textContent ?? "";
  expect(paper).toContain("Bimal pays AmalLKR 300.00");
  expect(paper).toContain("FoodAmalEveryoneLKR 900.00");
  expect(paper).toContain("Made with Bedamu");
  expect(paper).not.toContain(location.hash.slice(1));

  print.mockImplementation(() => undefined);
  tap("Save as PDF");
  await screen.findByText(/Open this page in Chrome or Safari/, undefined, {
    timeout: 2000,
  });
  expect(document.title).toBe("Bedamu");
});

it("shows an example that adds up, and does not save it", () => {
  render(<App />);
  const example = screen.getByRole("region", { name: /^Example/ });
  expect(example.textContent).toContain("Chathu pays AmalLKR 2,500.00");
  expect(example.textContent).toContain("Bimal pays AmalLKR 1,000.00");
  expect(database.calls).toEqual([]);
});

it("keeps who pays whom beside an open form, where Paid leaves the form alone", async () => {
  await startGroup();
  await addExpense("900", "Food");
  tap("Add expense");
  type(/^Amount/, "50");
  // Nothing else in the group can be opened from here, so nothing typed gets lost.
  expect(screen.queryByRole("button", { name: "Share" })).toBeNull();

  tap("Paid: Bimal to Amal");
  await screen.findByRole("button", { name: "Undo: Bimal paid Amal" });
  expect((field(/^Amount/) as HTMLInputElement).value).toBe("50");
});

it("counts each browser once, and when everything is paid", async () => {
  const counts = () =>
    database.calls
      .filter(({ name }) => name === "record_event")
      .map(({ body }) => [body.name, body.properties]);
  await startGroup();
  await addExpense("900", "Food");
  reload();
  await screen.findByRole("button", { name: "Paid: Bimal to Amal" });
  tap("Paid: Bimal to Amal");
  await screen.findByRole("button", { name: "Undo: Bimal paid Amal" });
  tap("Paid: Chathu to Amal");
  await screen.findByText("All settled. Nobody has to pay.");
  const added = { seconds: expect.any(Number) as number, another: false };
  const byOwner = [
    ["group_opened", { owner: true }],
    ["expense_added", added],
    ["group_settled", {}],
  ];
  await waitFor(() => {
    expect(counts()).toEqual(byOwner);
  });

  openAsFriend();
  await screen.findByText(VIEW_ONLY);
  await waitFor(() => {
    expect(counts()).toEqual([...byOwner, ["group_opened", { owner: false }]]);
  });
});

it("explains one person's amount", async () => {
  await startGroup();
  await addExpense("900", "Food");
  tap("Bimal");

  await screen.findByRole("heading", { name: "Pays LKR 300.00" });
  const share = screen.getByRole("region", { name: "Share of the expenses" });
  expect(share.textContent).toContain("FoodLKR 300.00Part of LKR 900.00");
});

it("sends one person only their own amount, while they still have to pay", async () => {
  const send = () =>
    screen.queryByRole("link", { name: "Send this with WhatsApp" });
  await startGroup();
  await addExpense("900", "Food");
  tap("Bimal");
  await screen.findByRole("heading", { name: "Pays LKR 300.00" });
  const message = [
    database.getGroup()?.name,
    "",
    "*Bimal pays Amal LKR 300.00*",
    "",
    `_Details: ${location.origin}/g${location.hash}_`,
  ].join("\n");
  expect(send()?.getAttribute("href")).toBe(
    `whatsapp://send?text=${encodeURIComponent(message)}`,
  );
  tap("Back");

  await screen.findByRole("button", { name: "Share" });
  tap("Amal");
  await screen.findByRole("heading", { name: "Gets back LKR 600.00" });
  expect(send()).toBeNull();
  tap("Back");

  await screen.findByRole("button", { name: "Share" });
  tap("Paid: Bimal to Amal");
  await screen.findByRole("button", { name: "Undo: Bimal paid Amal" });
  tap("Bimal");
  await screen.findByRole("heading", { name: "Nothing to pay" });
  expect(send()).toBeNull();
});

const BANK = "Commercial Bank, 1234567890, A. Perera";

/** Food for 900 that Amal paid, with Amal's bank details. Ends on the group. */
async function saveBank() {
  await startGroup();
  await addExpense("900", "Food");
  tap("Amal");
  await screen.findByRole("heading", { name: "Gets back LKR 600.00" });
  tap("+ Add bank details");
  expect(button("Save bank details").disabled).toBe(true);
  type("Bank details for Amal", ` ${BANK} `);
  tap("Save bank details");
  expect(screen.getByText(BANK)).toBeDefined();
  tap("Back");
  await screen.findByRole("button", { name: "Share" });
}
const linkText = (name: string) =>
  decodeURIComponent(
    screen.getByRole("link", { name }).getAttribute("href") ?? "",
  );

it("puts bank details in messages only, and only when wanted", async () => {
  await saveBank();
  expect(document.body.textContent).not.toContain("1234567890");

  for (const [page, link] of [
    ["Bimal", "Send this with WhatsApp"],
    ["Share", "Send with WhatsApp"],
  ] as const) {
    tap(page);
    await screen.findByRole("heading", { name: page });
    const include = screen.getByRole("switch", {
      name: "Include bank details",
    });
    expect(linkText(link)).toContain(`\nBank details for Amal: ${BANK}\n`);
    fireEvent.click(include);
    expect(linkText(link)).not.toContain("1234567890");
    tap("Back");
    await screen.findByRole("button", { name: "Share" });
  }
  expect(JSON.stringify(database.calls)).not.toContain("1234567890");

  tap("Amal");
  await screen.findByText(BANK);
  tap("Remove bank details");
  expect(button("+ Add bank details")).toBeDefined();
  expect(JSON.stringify(localStorage)).not.toContain("1234567890");
  tap("Back");
  await screen.findByRole("button", { name: "Share" });
  tap("Share");
  await screen.findByRole("heading", { name: "Share" });
  expect(screen.queryByRole("switch")).toBeNull();
});

it("asks only the owner for bank details, and only for people who get money back", async () => {
  await saveBank();
  const add = () => screen.queryByRole("button", { name: /bank details/ });
  tap("Bimal");
  await screen.findByRole("heading", { name: "Pays LKR 300.00" });
  expect(add()).toBeNull();
  tap("Back");
  await screen.findByRole("button", { name: "Share" });

  openAsFriend();
  await screen.findByText(VIEW_ONLY);
  tap("Amal");
  await screen.findByRole("heading", { name: "Gets back LKR 600.00" });
  expect(add()).toBeNull();
  expect(document.body.textContent).not.toContain("1234567890");
});

it("keeps bank details for a new group with the same people", async () => {
  await saveBank();
  tap("Menu");
  tap("New group with the same people");
  await screen.findByRole("heading", { name: "Add expense" });
  await addExpense("300", "Taxi");
  tap("Amal");
  await screen.findByRole("heading", { name: "Gets back LKR 200.00" });
  expect(screen.getByText(BANK)).toBeDefined();
  expect(JSON.stringify(database.calls)).not.toContain("1234567890");
});

/** Opens the page of Chathu, who does not share the only expense. */
async function openChathu() {
  await startGroup();
  tap(/Chathu/);
  await addExpense("900", "Food");
  tap("Chathu");
  await screen.findByRole("heading", { name: "Nothing to pay" });
}
const names = () => database.getGroup()?.members.map(({ name }) => name);

it("corrects a name everywhere, also when a friend changed something else", async () => {
  await startGroup();
  await addExpense("900", "Food");
  tap("Bimal");
  await screen.findByRole("heading", { name: "Pays LKR 300.00" });
  expect(button("Save").disabled).toBe(true);
  database.change((group) => ({ ...group, name: "Birthday" }));
  type("Name", " Bimali ");
  tap("Save");

  await screen.findByRole("heading", { name: "Bimali" });
  expect(screen.getByText("Saved.")).toBeDefined();
  expect(names()).toEqual(["Amal", "Bimali", "Chathu"]);
  expect(database.getGroup()?.name).toBe("Birthday");
  expect(answer().textContent).toContain("Bimali pays AmalLKR 300.00");
});

it("does not overwrite a name that someone else corrected, or use one twice", async () => {
  await openChathu();
  type("Name", "Amal");
  tap("Save");
  await screen.findByText("Someone in this group already has that name.");

  database.change((group) => ({
    ...group,
    members: group.members.map((member) =>
      member.name === "Chathu" ? { ...member, name: "Chathura" } : member,
    ),
  }));
  type("Name", "Chatu");
  tap("Save");
  await screen.findByText("Someone else changed this first.");
  expect(names()).toEqual(["Amal", "Bimal", "Chathura"]);
});

it("removes a person only after asking", async () => {
  await openChathu();
  tap("Remove Chathu");
  expect(names()).toHaveLength(3);
  tap("Yes, remove Chathu");

  await screen.findByText("Chathu removed.");
  await screen.findByRole("button", { name: "Share" });
  expect(names()).toEqual(["Amal", "Bimal"]);
  expect(screen.queryByRole("button", { name: "Chathu" })).toBeNull();

  // Two people is the smallest group, and both are in an expense.
  tap("Bimal");
  await screen.findByText(/^Bimal is in an expense or a payment/);
  expect(screen.queryByRole("button", { name: /^Remove/ })).toBeNull();
});

it("does not remove a person whom a friend just added to an expense", async () => {
  await openChathu();
  const chathu = database.getGroup()?.members[2]?.id ?? "";
  database.change((group) => ({
    ...group,
    expenses: group.expenses.map((expense) => ({
      ...expense,
      paid_by_member_id: chathu,
    })),
  }));
  tap("Remove Chathu");
  tap("Yes, remove Chathu");
  await screen.findByText(/^This person is in an expense or a payment/);
  expect(names()).toHaveLength(3);
});

it("does not remove a person who is in an expense that waits to be sent", async () => {
  await startGroup();
  await addWithoutSignal("900");
  tap("Chathu");
  await screen.findByText(/^Chathu is in an expense or a payment/);
  expect(screen.queryByRole("button", { name: /^Remove Chathu/ })).toBeNull();
});

it("does not let a friend correct or remove a person", async () => {
  await startGroup();
  await addExpense("900", "Food");
  openAsFriend();
  await screen.findByText(VIEW_ONLY);
  tap("Bimal");
  await screen.findByRole("heading", { name: "Pays LKR 300.00" });
  expect(screen.queryByRole("textbox")).toBeNull();
  expect(screen.queryByRole("button", { name: /^(Save|Remove)/ })).toBeNull();
});

it("shares the same amounts as the screen, with the link", async () => {
  await startGroup();
  await addExpense("900", "Food");
  const copied = vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue();
  tap("Share");
  const whatsApp = await screen.findByRole("link", {
    name: "Send with WhatsApp",
  });
  tap("Copy message");
  await screen.findByText(/^Copied/);

  const write = (star: string, line: string) =>
    [
      `${database.getGroup()?.name ?? ""}: LKR 900.00`,
      "",
      `${star}Bimal pays Amal LKR 300.00${star}`,
      `${star}Chathu pays Amal LKR 300.00${star}`,
      "",
      `${line}Details: ${location.origin}/g${location.hash}${line}`,
    ].join("\n");
  expect(copied).toHaveBeenCalledWith(write("", ""));
  expect(document.querySelector(".share-message")?.textContent).toBe(
    write("", ""),
  );
  expect(whatsApp.getAttribute("href")).toBe(
    `whatsapp://send?text=${encodeURIComponent(write("*", "_"))}`,
  );
  expect(screen.getByText(/Anyone with this link/)).toBeDefined();
});

/** Opens the menu of a group that has no expenses. */
async function openMenu() {
  await startGroup();
  tap("Cancel");
  await screen.findByText("Add an expense to see who pays whom.");
  tap("Menu");
  await screen.findByRole("heading", { name: "Menu" });
}

const newGroups = () =>
  database.calls.filter(({ name }) => name === "create_group");

it("starts a new group with the same people, and nothing else", async () => {
  await startGroup();
  await addExpense("900", "Food");
  const oldLink = location.hash;
  const oldMembers = database.getGroup()?.members ?? [];
  // A friend can do this too, and then owns the new group.
  openAsFriend();
  await screen.findByText(VIEW_ONLY);
  tap("Menu");
  tap("New group with the same people");
  await screen.findByRole("heading", { name: "Add expense" });

  const group = database.getGroup();
  const members = group?.members ?? [];
  expect(members.map(({ name }) => name)).toEqual(["Amal", "Bimal", "Chathu"]);
  for (const { id } of oldMembers) {
    expect(members.map((member) => member.id)).not.toContain(id);
  }
  expect(group).toMatchObject({
    currency: "LKR",
    friends_can_edit: false,
    expenses: [],
    payments: [],
  });
  expect(location.hash).toMatch(/^#[a-z2-7]{26}$/);
  expect(location.hash).not.toBe(oldLink);

  await addExpense("300", "Taxi");
  expect(database.getGroup()?.expenses).toHaveLength(1);
});

it("does not make a second group with the same people when the reply was lost", async () => {
  await openMenu();
  database.loseNextReply = true;
  tap("New group with the same people");
  await screen.findByText(/No connection/);
  tap("New group with the same people");
  await screen.findByRole("heading", { name: "Add expense" });

  const [, first, second] = newGroups();
  expect(first).toBeDefined();
  expect(second?.body).toEqual(first?.body);
});

it("renames the group, also when a friend changed something else", async () => {
  await openMenu();
  database.change((group) => ({
    ...group,
    members: [...group.members, { id: "dilini", name: "Dilini" }],
  }));
  type("Group name", "Night out");
  tap("Save");

  await screen.findByRole("heading", { name: "Night out" });
  expect(database.getGroup()?.members).toHaveLength(4);
});

it("does not overwrite a friend's new name", async () => {
  await openMenu();
  database.change((group) => ({ ...group, name: "Birthday" }));
  type("Group name", "Night out");
  tap("Save");

  await screen.findByText("Someone else changed this first.");
  expect(database.getGroup()?.name).toBe("Birthday");
});

it("changes the currency only before the first expense", async () => {
  await openMenu();
  type("Currency", "USD");
  tap("Save");
  await waitFor(() => {
    expect(database.getGroup()?.currency).toBe("USD");
  });
  tap("Add expense");
  await screen.findByLabelText("Amount in USD");
  await addExpense("9", "Food");
  tap("Menu");
  await screen.findByRole("heading", { name: "Menu" });
  expect(screen.queryByLabelText("Currency")).toBeNull();
});

it("asks before resetting the link, then shows the new one to share", async () => {
  await openMenu();
  const oldCode = location.hash;
  tap("Reset the link");
  expect(screen.getByText(/stops working for everyone/)).toBeDefined();
  tap("Cancel");
  expect(location.hash).toBe(oldCode);

  tap("Reset the link");
  tap("Yes, reset the link");
  await screen.findByRole("heading", { name: "Share" });
  expect(location.hash).toMatch(/^#[a-z2-7]{26}$/);
  expect(location.hash).not.toBe(oldCode);
  expect(screen.getByText(new RegExp(location.hash))).toBeDefined();

  // This browser can still manage the group, and Back leads to the group.
  tap("Back");
  await screen.findByText("Add an expense to see who pays whom.");
  tap("Menu");
  await screen.findByRole("button", { name: "Reset the link" });
});

it("finds the group again when the reply to a reset was lost", async () => {
  await openMenu();
  const oldCode = location.hash;
  tap("Reset the link");
  database.loseNextReply = true;
  tap("Yes, reset the link");
  await screen.findByText(/No connection/);
  reload();

  await waitFor(() => {
    expect(location.hash).not.toBe(oldCode);
  });
  await screen.findByRole("button", { name: "Share" });
});

it("deletes the group only after asking, and forgets it", async () => {
  await openMenu();
  tap("Delete the group");
  expect(database.getGroup()).not.toBeNull();
  tap("Yes, delete it for everyone");

  await screen.findByRole("heading", { name: "Split any bill" });
  expect(database.getGroup()).toBeNull();
  expect(localStorage.getItem("groups")).toBe("[]");
});

/** Opens the same address on a phone that has not seen the group before. */
const openAsFriend = () => {
  cleanup();
  localStorage.clear();
  render(<App />);
};

const VIEW_ONLY = "Only the person who started this group can change it.";

it("lets a friend see everything, but change nothing", async () => {
  await startGroup();
  await addExpense("900", "Food");
  tap("Paid: Bimal to Amal");
  await screen.findByRole("region", { name: "Marked as paid" });
  openAsFriend();
  await screen.findByText(VIEW_ONLY);

  expect(answer().textContent).toContain("Chathu pays AmalLKR 300.00");
  expect(screen.getByText("Shared by everyone (3)")).toBeDefined();
  const names = screen
    .getAllByRole("button")
    .map((one) => one.getAttribute("aria-label") ?? one.textContent);
  const people = ["Amal", "Bimal", "Chathu"];
  expect(names).toEqual([
    ...["Menu", "Share", "AAmal", "BBimal", "CChathu"],
    ...people.map((name) => `Details for ${name}`),
  ]);

  tap("Menu");
  await screen.findByRole("heading", { name: "Menu" });
  for (const role of ["textbox", "switch"]) {
    expect(screen.queryByRole(role)).toBeNull();
  }
  expect(screen.queryByRole("button", { name: /link|Delete/ })).toBeNull();
});

it("invites friends to split their own bill, but not the owner", async () => {
  const invite = () =>
    screen.queryByRole("link", { name: "Split your own bill" });
  await startGroup();
  await addExpense("900", "Food");
  expect(invite()).toBeNull();

  openAsFriend();
  await screen.findByText(VIEW_ONLY);
  expect(invite()?.getAttribute("href")).toBe("/");

  tap("Bimal");
  await screen.findByRole("heading", { name: "Pays LKR 300.00" });
  expect(invite()).toBeNull();
});

it("lets friends edit when the owner allows it, until the owner stops it", async () => {
  await openMenu();
  const friendsCanEdit = () =>
    screen.getByRole<HTMLInputElement>("switch", { name: "Friends can edit" });
  expect(friendsCanEdit().checked).toBe(false);
  fireEvent.click(friendsCanEdit());
  await waitFor(() => {
    expect(friendsCanEdit().checked).toBe(true);
  });

  tap("Back");
  await screen.findByRole("button", { name: "Share" });
  openAsFriend();
  fireEvent.click(await screen.findByRole("button", { name: /Add expense/ }));
  await addExpense("900", "Food");
  expect(database.getGroup()?.expenses).toHaveLength(1);
  expect(saves()[0]?.body.creator_code).toBeUndefined();

  tap(/^Food/);
  database.change((group) => ({ ...group, friends_can_edit: false }));
  tap("Save");
  await screen.findByText(VIEW_ONLY);
  act(() => {
    window.dispatchEvent(new Event("focus"));
  });
  await waitFor(() => {
    expect(screen.queryByLabelText(/^Amount/)).toBeNull();
  });
  tap("Close this message");
  await waitFor(() => {
    expect(screen.getAllByText(VIEW_ONLY)).toHaveLength(1);
  });
});

it("keeps a friend's waiting expense when the owner stopped editing", async () => {
  await startGroup();
  database.change((group) => ({ ...group, friends_can_edit: true }));
  openAsFriend();
  await screen.findByRole("heading", { name: "Add expense" });
  await addWithoutSignal("900");
  database.change((group) => ({ ...group, friends_can_edit: false }));
  goOnline();

  await screen.findByText(`Not saved. ${VIEW_ONLY}`);
  tap("Remove expense");
  expect(screen.queryByText(/^Not saved/)).toBeNull();
  expect(database.getGroup()?.expenses).toEqual([]);
});

it("lets the owner edit on another phone with the owner link", async () => {
  await openMenu();
  const friendLink = location.href;
  const copied = vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue();
  tap("Copy my owner link");
  await screen.findByText(/^Copied. Keep it private/);
  const ownerLink = copied.mock.lastCall?.[0] ?? "";
  expect(ownerLink).toMatch(/\/g#[a-z2-7]{26}-[a-z2-7]{26}$/);

  history.replaceState(null, "", ownerLink);
  openAsFriend();
  await screen.findByRole("button", { name: /Add expense/ });
  // Copying the address bar must not give the group away.
  expect(location.href).toBe(friendLink);
  tap("Menu");
  await screen.findByRole("button", { name: "Reset the link" });

  // A wrong owner link does not take the group from its owner.
  cleanup();
  history.replaceState(null, "", `${friendLink}-${"a".repeat(26)}`);
  render(<App />);
  fireEvent.click(await screen.findByRole("button", { name: /Add expense/ }));
  await addExpense("900", "Food");
});

it("opens a link that a chat app took together with the sign for italics", async () => {
  await startGroup();
  await addExpense("900", "Food");
  const link = `/g${location.hash}`;
  cleanup();
  history.replaceState(null, "", `${link}_`);
  render(<App />);
  await screen.findByText("Food");
  expect(answer().textContent).toContain("Bimal pays AmalLKR 300.00");
});

it("explains an owner link that is incomplete", () => {
  const code = "a".repeat(26);
  for (const end of ["-", "-abc", `-${code}-`, `-${code}-${code}`]) {
    history.replaceState(null, "", `/g#${code}${end}`);
    render(<App />);
    expect(screen.getByText("This link is not complete")).toBeDefined();
    cleanup();
  }
  expect(localStorage.length).toBe(0);
});

it("lets the owner edit when the browser cannot store anything", async () => {
  const blocked = vi
    .spyOn(Storage.prototype, "setItem")
    .mockImplementation(() => {
      throw new Error("Storage is turned off");
    });
  await startGroup();
  await addExpense("900", "Food");
  expect(database.getGroup()?.friends_can_edit).toBe(false);
  expect(database.getGroup()?.expenses).toHaveLength(1);

  blocked.mockRestore();
  history.replaceState(null, "", "/privacy");
  reload();
  tap("Delete my data");
  tap("Yes, delete my data");
  await screen.findByRole("heading", { name: "Split any bill" });
  expect(screen.queryByRole("region", { name: "My groups" })).toBeNull();
});

it("goes from a group to the start page in one tap, but not while an expense is typed", async () => {
  // Without the styles, an open page has two: one for phones, and one for wide screens.
  const home = () => screen.queryAllByRole("link", { name: "Home" });
  await startGroup();
  expect(home()).toEqual([]);
  await addExpense("900", "Food");
  expect(home()[0]?.getAttribute("href")).toBe("/");
  tap(/^Food/);
  await screen.findByRole("heading", { name: "Edit expense" });
  expect(home()).toEqual([]);
  tap("Cancel");
  await screen.findByRole("button", { name: "Share" });
  for (const [name, heading] of [
    ["Menu", "Menu"],
    ["Share", "Share"],
    ["Bimal", "Bimal"],
  ] as const) {
    tap(name);
    const title = await screen.findByRole("heading", { name: heading });
    expect(home()).toHaveLength(2);
    const logo = home().find((link) => link.parentElement?.contains(title));
    expect(logo?.getAttribute("href")).toBe("/");
    tap("Back");
    await screen.findByRole("button", { name: "Share" });
  }

  openAsFriend();
  await screen.findByText(VIEW_ONLY);
  expect(home()[0]?.getAttribute("href")).toBe("/");
});

it("keeps the typed names when our logo is tapped on the start page", () => {
  render(<App />);
  addName("Amal");
  const logo = screen.getByRole("link", { name: "Bedamu" });
  expect(logo.getAttribute("href")).toBe("/");
  // False means that the browser does not load the page again.
  expect(fireEvent.click(logo)).toBe(false);
  expect(button("Remove Amal")).toBeDefined();
});

it("lists the groups that were opened before", async () => {
  await startGroup();
  const link = `/g${location.hash}`;
  cleanup();
  history.replaceState(null, "", "/");
  render(<App />);

  const list = screen.getByRole("region", { name: "My groups" });
  expect(within(list).getByRole("link").getAttribute("href")).toBe(link);
});

it("removes a group from the list only after asking, and leaves the group alone", async () => {
  await startGroup();
  const link = location.href;
  const name = database.getGroup()?.name ?? "";
  const cross = `Remove ${name} from this list`;
  const goHome = () => {
    cleanup();
    history.replaceState(null, "", "/");
    render(<App />);
  };
  goHome();
  tap(cross);
  // This browser holds the only proof of who started it.
  expect(screen.getByText(/^You started this group/)).toBeDefined();
  tap("Cancel");
  expect(screen.getByRole("link", { name })).toBeDefined();

  tap(cross);
  tap("Yes, remove it from the list");
  expect(screen.queryByRole("link", { name })).toBeNull();
  expect(screen.getByText(`${name} is no longer in the list.`)).toBeDefined();
  expect(localStorage.getItem("groups")).toBe("[]");
  expect(database.getGroup()?.name).toBe(name);

  // The link still opens it, as for any friend.
  history.replaceState(null, "", link);
  openAsFriend();
  await screen.findByText(VIEW_ONLY);
  goHome();
  tap(cross);
  expect(screen.getByText(/^This only changes the list/)).toBeDefined();
});

it.each([
  ["Privacy", "/privacy"],
  ["Terms", "/terms"],
])("links to %s from the first screen and the menu", async (name, address) => {
  await startGroup();
  await addExpense("900", "Food");
  tap("Menu");
  const link = () => screen.getByRole("link", { name });
  expect(link().getAttribute("href")).toBe(address);

  cleanup();
  history.replaceState(null, "", "/");
  render(<App />);
  expect(link().getAttribute("href")).toBe(address);

  cleanup();
  history.replaceState(null, "", address);
  render(<App />);
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(name);
  const logo = screen.getByRole("link", { name: "Bedamu" });
  expect(logo.getAttribute("href")).toBe("/");
});

it.each(["/privacy", "/terms"])("says whom to write to on %s", (address) => {
  history.replaceState(null, "", address);
  render(<App />);
  const link = screen.getByRole("link", { name: /@/ });
  expect(link.getAttribute("href")).toBe(`mailto:${link.textContent}`);
});

/** Starts a group, then opens the privacy notice. */
async function openPrivacy() {
  await startGroup();
  await addExpense("900", "Food");
  cleanup();
  history.replaceState(null, "", "/privacy");
  render(<App />);
}

it("deletes my data only after asking", async () => {
  await openPrivacy();
  tap("Delete my data");
  expect(database.getGroup()).not.toBeNull();
  tap("Yes, delete my data");

  await screen.findByRole("heading", { name: "Split any bill" });
  expect(database.getGroup()).toBeNull();
  expect(localStorage.length).toBe(0);
});

it("keeps the list when my data could not be deleted", async () => {
  await openPrivacy();
  tap("Delete my data");
  database.offline = true;
  tap("Yes, delete my data");

  await screen.findByText(/No connection/);
  expect(localStorage.getItem("groups")).toContain("creatorCode");
});

it("deletes only the browser's own copy of a friend's group", async () => {
  await openPrivacy();
  const groups = JSON.parse(localStorage.getItem("groups") ?? "[]") as {
    creatorCode?: string;
  }[];
  for (const group of groups) delete group.creatorCode;
  localStorage.setItem("groups", JSON.stringify(groups));
  tap("Delete my data");
  tap("Yes, delete my data");

  await screen.findByRole("heading", { name: "Split any bill" });
  expect(database.getGroup()).not.toBeNull();
  expect(localStorage.length).toBe(0);
});

it("keeps an expense waiting when there are too many requests", async () => {
  await startGroup();
  type(/^Amount/, "900");
  vi.stubGlobal("fetch", () =>
    Promise.resolve(
      Response.json({ code: "too_many_requests" }, { status: 429 }),
    ),
  );
  tap("Save");

  await screen.findByText(/^Waiting to send/);
});
