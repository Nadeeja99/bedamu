import {
  devices,
  expect,
  test,
  type BrowserContext,
  type Page,
} from "@playwright/test";
import { DATABASE_URL } from "../apps/web/src/config.ts";

/** Never the online database. See .github/workflows/check.yml. */
const TEST_DATABASE = "http://127.0.0.1:54321";

/** The night out from the product spec: amount, title, payer, and who did not share it. */
const ITEMS = [
  ["5500", "Gin bottle", "Amal", ["Chathu"]],
  ["1120", "Beer", "Amal", ["Amal", "Bimal", "Dilini"]],
  ["5957", "Food", "Amal", []],
  ["900", "Tonic", "Amal", ["Chathu"]],
  ["1000", "Cigarettes", "Chathu", ["Dilini"]],
] as const;

/** In cents. Leftover cents go to different people each time, so one amount can differ a little. */
const EXPECTED = { Bimal: 395591, Chathu: 194258, Dilini: 362258 };

/** Answers everything meant for the online database from the temporary one. */
async function useTestDatabase(context: BrowserContext, sent: string[]) {
  await context.route(`${DATABASE_URL}/**`, async (route) => {
    const body = route.request().postData() ?? "";
    const name = route.request().url().split("/rpc/")[1] ?? "";
    if (name === "record_event") sent.push(body);
    const response = await fetch(`${TEST_DATABASE}/rpc/${name}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body,
    });
    await route.fulfill({
      status: response.status,
      headers: { "Access-Control-Allow-Origin": "*" },
      contentType: "application/json",
      body: await response.text(),
    });
  });
}

function collectProblems(page: Page, problems: string[]) {
  page.on("pageerror", (error) => problems.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") problems.push(message.text());
  });
}

const answer = (page: Page) =>
  page.getByRole("region", { name: "Who pays whom" }).getByRole("listitem");

/** Such as "Bimal pays Amal LKR 3,955.91" to ["Bimal", 395591]. */
async function readAnswer(page: Page): Promise<[string, number][]> {
  await expect(answer(page)).toHaveCount(3);
  const lines = await answer(page).allInnerTexts();
  return lines.map((line) => {
    const match = /^(\w+) pays Amal\s+LKR\s([\d,]+)\.(\d\d)/.exec(line);
    if (!match) throw new Error(`Not a payment to Amal: ${line}`);
    const [, name = "", rupees = "", cents = ""] = match;
    return [name, Number(rupees.replaceAll(",", "") + cents)];
  });
}

test("a night out: five items, seen on a second phone, paid and settled", async ({
  browser,
}) => {
  const events: string[] = [];
  const problems: string[] = [];
  const addresses: string[] = [];
  const openPhone = async (device: string) => {
    // Both are tested in Chrome, with the size and touch of each phone.
    const context = await browser.newContext(devices[device]);
    await useTestDatabase(context, events);
    const page = await context.newPage();
    collectProblems(page, problems);
    page.on("request", (request) => addresses.push(request.url()));
    return page;
  };
  const owner = await openPhone("Pixel 7");
  const friend = await openPhone("iPhone SE");

  await owner.goto("/");
  await owner.getByLabel(/^Who was there/).fill("Amal, Bimal, Chathu, Dilini");
  await owner.getByLabel("Group name").fill("Night out");
  await owner.getByLabel("Currency").selectOption("LKR");
  await owner.getByRole("button", { name: "Add the first expense" }).click();

  for (const [index, [amount, title, payer, without]] of ITEMS.entries()) {
    await expect(owner.getByLabel(/^Amount/)).toBeFocused();
    await owner.getByLabel(/^Amount/).fill(amount);
    await owner.getByLabel(/^For/).fill(title);
    await owner.getByLabel("Paid by").selectOption({ label: payer });
    for (const name of without) {
      await owner.getByRole("button", { name, pressed: true }).click();
    }
    const isLast = index === ITEMS.length - 1;
    await owner
      .getByRole("button", {
        name: isLast ? "Save" : "Save + add another",
        exact: true,
      })
      .click();
  }
  const expenses = owner.getByRole("region", { name: "Expenses" });
  await expect(expenses.getByRole("button")).toHaveCount(ITEMS.length);
  await expect(owner.getByText("LKR 14,477.00")).toBeVisible();

  const payments = await readAnswer(owner);
  expect(payments.map(([name]) => name).sort()).toEqual(Object.keys(EXPECTED));
  for (const [name, cents] of payments) {
    const expected = EXPECTED[name as keyof typeof EXPECTED];
    expect(Math.abs(cents - expected), name).toBeLessThanOrEqual(2);
  }

  // Another day. The newest day is on top, so the first item moves to the end.
  const dates = expenses.getByRole("button");
  await dates.filter({ hasText: "Cigarettes" }).click();
  await owner.getByRole("button", { name: "Date: today" }).click();
  await owner.getByLabel("Date", { exact: true }).fill("2026-02-14");
  await owner.getByRole("button", { name: "Save", exact: true }).click();
  await expect(dates.last()).toContainText(/Cigarettes.*14 Feb/s);
  expect(await readAnswer(owner)).toEqual(payments);

  // Someone added by mistake, with a wrong name.
  await owner.getByRole("button", { name: "Add a person" }).click();
  await owner.getByLabel("Name", { exact: true }).fill("Nimla");
  await owner.getByRole("button", { name: "Add", exact: true }).click();
  await owner.getByRole("button", { name: "Details for Nimla" }).click();
  await owner.getByLabel("Name", { exact: true }).fill("Nimal");
  await owner.getByRole("button", { name: "Save", exact: true }).click();
  await expect(owner.getByRole("heading", { name: "Nimal" })).toBeVisible();
  await owner.getByRole("button", { name: "Remove Nimal" }).click();
  await owner.getByRole("button", { name: "Yes, remove Nimal" }).click();
  await expect(owner.getByText("Nimal removed.")).toBeVisible();
  await expect(owner.getByRole("button", { name: "Nimal" })).toHaveCount(0);
  expect(await readAnswer(owner)).toEqual(payments);

  await owner.getByRole("button", { name: "Share", exact: true }).click();
  const message = await owner
    .getByText(/^Night out: LKR 14,477.00/)
    .innerText();
  const link = /http\S+$/.exec(message)?.[0] ?? "";
  await owner.getByRole("button", { name: "Back" }).click();

  await friend.goto(link);
  expect(await readAnswer(friend)).toEqual(payments);
  await expect(friend.getByText(/^Only the person who started/)).toBeVisible();
  await expect(friend.getByRole("button", { name: /^Paid/ })).toHaveCount(0);

  await friend.getByRole("button", { name: "Menu" }).click();
  await expect(friend.getByRole("heading", { name: "Menu" })).toBeVisible();
  await expect(friend.getByRole("textbox")).toHaveCount(0);
  await expect(friend.getByRole("switch")).toHaveCount(0);
  await expect(
    friend.getByRole("button", { name: /Save|Reset|Delete|owner/ }),
  ).toHaveCount(0);
  await friend.getByRole("button", { name: "Back" }).click();

  for (const [name] of payments) {
    await owner.getByRole("button", { name: `Paid: ${name} to Amal` }).click();
    await expect(
      owner.getByRole("button", { name: `Undo: ${name} paid Amal` }),
    ).toBeVisible();
  }
  await expect(owner.getByText(/^All settled/)).toBeVisible();
  // The friend's phone looks for changes every 15 seconds.
  await expect(friend.getByText(/^All settled/)).toBeVisible({
    timeout: 20_000,
  });

  await friend.getByRole("button", { name: "Menu" }).click();
  await friend
    .getByRole("button", { name: "New group with the same people" })
    .click();
  await expect(friend.getByLabel(/^Amount/)).toBeVisible();
  expect(friend.url()).not.toContain(new URL(link).hash);
  await friend.getByRole("button", { name: "Cancel" }).click();
  await expect(friend.getByText(/^Add an expense to see/)).toBeVisible();
  for (const name of ["Amal", "Bimal", "Chathu", "Dilini"]) {
    await expect(friend.getByRole("button", { name })).toBeVisible();
  }
  await friend.goBack();
  await expect(friend.getByText(/^All settled/)).toBeVisible();

  const invite = { name: "Split your own bill" };
  await expect(owner.getByRole("link", invite)).toHaveCount(0);
  await friend.getByRole("link", invite).click();
  await expect(friend.getByLabel(/^Who was there/)).toBeVisible();

  // Home, and back to the group from the list there.
  await owner.getByRole("link", { name: "Home" }).click();
  await owner.getByRole("link", { name: "Night out" }).click();
  await expect(owner.getByText(/^All settled/)).toBeVisible();

  // The friend is on the start page, and clears the list.
  await friend
    .getByRole("button", { name: "Remove Night out from this list" })
    .click();
  await friend.getByRole("button", { name: /^Yes, remove it/ }).click();
  await expect(friend.getByRole("link", { name: "Night out" })).toHaveCount(0);

  const code = new URL(link).hash.slice(1);
  expect(code).toMatch(/^[a-z2-7]{26}$/);
  // The part after "#" stays in the browser.
  const sentAddresses = addresses.map((address) => address.split("#")[0]);
  expect(sentAddresses.filter((address) => address?.includes(code))).toEqual(
    [],
  );

  const counts = events.map((body) => {
    const { name, properties } = JSON.parse(body) as {
      name: string;
      properties: object;
    };
    return `${name}: ${Object.keys(properties).join()}`;
  });
  expect(counts.sort()).toEqual([
    ...ITEMS.map(() => "expense_added: seconds,another"),
    // The night out on both phones, and the friend's new group.
    "group_opened: owner",
    "group_opened: owner",
    "group_opened: owner",
    "group_settled: ",
  ]);
  expect(problems).toEqual([]);
});
