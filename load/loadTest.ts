/**
 * Acts as 100 people who use the app at the same time, for one minute: 25 owners who add expenses,
 * and 75 friends who look. Each phone asks for changes every 15 seconds, like the app.
 *
 * It needs a separate test project, filled with load/seed.sql. It never runs on the real one.
 */
import { setTimeout as wait } from "node:timers/promises";
import { DATABASE_URL } from "../apps/web/src/config.ts";
import { splitEqually } from "../packages/shared/src/index.ts";

const PEOPLE = 100;
const PEOPLE_PER_GROUP = 4;
const GROUPS = 5000;
const REFRESH_MS = 15_000;
const TEST_MS = 60_000;
/** 95% of the requests must be faster. */
const TARGET_MS = 300;

const address = readSetting("LOAD_TEST_URL").replace(/\/+$/, "");
const key = readSetting("LOAD_TEST_KEY");
if (new URL(address).host === new URL(DATABASE_URL).host) {
  stop("This is the real project. Use a separate test project.");
}

interface Answer {
  name: string;
  version: number;
  members: { id: string }[];
}

const times = new Map<string, number[]>();
const failures = new Map<string, number>();

/** Measures from sending until the whole answer is here. Null means "no change" or a failure. */
async function call(name: string, body: object): Promise<Answer | null> {
  const start = performance.now();
  let problem = "";
  let answer: Answer | null = null;
  try {
    const response = await fetch(`${address}/rest/v1/rpc/${name}`, {
      method: "POST",
      headers: { apikey: key, "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15_000),
    });
    const text = await response.text();
    if (!response.ok) problem = `${String(response.status)} ${text}`;
    else if (text) answer = JSON.parse(text) as Answer | null;
  } catch (error) {
    problem = String(error);
  }
  // A failure counts as a slow request too, or a broken database would look fast.
  const time = problem ? Infinity : performance.now() - start;
  times.set(name, [...(times.get(name) ?? []), time]);
  if (problem) {
    const reason = `${name}: ${problem.slice(0, 200)}`;
    failures.set(reason, (failures.get(reason) ?? 0) + 1);
  }
  return answer;
}

/** The same codes as in load/seed.sql. */
function codeOf(group: number, filler: "a" | "b"): string {
  const letters: Record<string, string> = { 0: "w", 1: "x", 8: "y", 9: "z" };
  return String(group)
    .padStart(26, filler)
    .replace(/[0189]/g, (digit) => letters[digit] ?? digit);
}

async function usePhone(person: number, end: number) {
  // Spread over all groups, so that the database cannot answer everything from the same few pages.
  const groupNumber =
    1 +
    Math.floor(person / PEOPLE_PER_GROUP) *
      Math.floor((GROUPS * PEOPLE_PER_GROUP) / PEOPLE);
  const code = codeOf(groupNumber, "a");
  const isOwner = person % PEOPLE_PER_GROUP === 0;

  // People do not all open the app in the same second.
  await wait(Math.random() * REFRESH_MS);
  const opened = await call("get_group", { code, since: null });
  if (!opened) return;
  let { version } = opened;
  await call("record_event", {
    code,
    id: crypto.randomUUID(),
    name: "group_opened",
    browser_id: crypto.randomUUID(),
    properties: { owner: isOwner },
  });

  for (;;) {
    if (isOwner) {
      const saved = await addExpense(code, codeOf(groupNumber, "b"), opened);
      version = saved?.version ?? version;
    }
    if (performance.now() + REFRESH_MS > end) return;
    await wait(REFRESH_MS);
    const next = await call("get_group", { code, since: version });
    version = next?.version ?? version;
  }
}

function addExpense(code: string, creatorCode: string, group: Answer) {
  const id = crypto.randomUUID();
  const amount = 100_000 + Math.floor(Math.random() * 900_000);
  const memberIds = group.members.map((member) => member.id);
  return call("save_expense", {
    code,
    creator_code: creatorCode,
    id,
    title: "Load test",
    spent_on: new Date().toISOString().slice(0, 10),
    amount,
    currency: "LKR",
    paid_by_member_id: memberIds[0],
    split_type: "equal",
    shares: splitEqually({ expenseId: id, amount, memberIds }).map((share) => ({
      member_id: share.memberId,
      amount: share.amount,
    })),
    version: null,
  });
}

/** The time that this part of the requests stayed below. */
function percentile(sorted: readonly number[], part: number): number {
  return sorted[Math.max(0, Math.ceil(sorted.length * part) - 1)] ?? Infinity;
}

function report(name: string, unsorted: readonly number[]) {
  const sorted = unsorted.toSorted((a, b) => a - b);
  const show = (time: number) =>
    Number.isFinite(time) ? `${String(Math.round(time))} ms` : "failed";
  return {
    Request: name,
    Count: sorted.length,
    "Half within": show(percentile(sorted, 0.5)),
    "95% within": show(percentile(sorted, 0.95)),
    Slowest: show(percentile(sorted, 1)),
  };
}

function readSetting(name: string): string {
  const value = process.env[name];
  if (!value) stop(`Set ${name} first. See "Load test" in the README.`);
  return value;
}

function stop(message: string): never {
  console.error(message);
  process.exit(1);
}

// The first and the last group must be the made-up ones, so this is a filled test project.
for (const group of [1, GROUPS]) {
  const found = await call("get_group", {
    code: codeOf(group, "a"),
    since: null,
  });
  if (found?.name !== `Load test ${String(group)}`) {
    const reasons = [...failures.keys()].join("\n");
    stop(`This project is not filled with load/seed.sql.\n${reasons}`);
  }
}
times.clear();

console.log(`${String(PEOPLE)} people use the app for one minute...`);
const end = performance.now() + TEST_MS;
await Promise.all(
  Array.from({ length: PEOPLE }, (_, person) => usePhone(person, end)),
);

const all = [...times.values()].flat();
console.table([
  ...[...times].map(([name, list]) => report(name, list)),
  report("All", all),
]);
for (const [reason, count] of failures) {
  console.log(`Failed ${String(count)} times: ${reason}`);
}
const isFast =
  percentile(
    all.toSorted((a, b) => a - b),
    0.95,
  ) <= TARGET_MS;
const isPassed = isFast && failures.size === 0;
console.log(
  isPassed
    ? `Passed: 95% finished within ${String(TARGET_MS)} ms, and nothing failed.`
    : `Not passed. The goal is 95% within ${String(TARGET_MS)} ms, and no failures.`,
);
process.exitCode = isPassed ? 0 : 1;
