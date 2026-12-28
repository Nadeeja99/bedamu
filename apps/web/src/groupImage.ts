import {
  APP_NAME,
  formatMoney,
  getMemberName,
  getPaymentLines,
  getPersonBalances,
  getTotal,
  type Group,
} from "@bedamu/shared";
import { longDate, shortDate } from "./dates.ts";
import { listShares } from "./listShares.ts";
import { getInitial, getPersonColor } from "./personColor.ts";

const WIDTH = 540;
const MARGIN = 24;
/** Sharp enough for a phone. */
const SCALE = 2;
/** In pixels. iPhones cannot draw a much larger picture, so a very long one gets less sharp. */
const MAX_HEIGHT = 12_000;
/** A longer list would be too small to read in a chat. The PDF has everything. */
const MAX_ROWS = 20;
/** As in the list on the screen. */
const MAX_NAMES = 5;
const FONT = "ui-rounded, system-ui, sans-serif";

/**
 * The group as a picture for a chat. It has no link to the group, because a picture gets passed on.
 * It is drawn here in the browser, so nothing is sent anywhere. It has the same parts as the PDF, in
 * the same order, but no tables, because those are too wide to read on a phone.
 */
export async function makeGroupImage(group: Group): Promise<File> {
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");
  if (!context) throw new Error("This browser cannot draw");

  // The first time only shows how high it gets, because a new size clears the picture.
  const height = draw(context, group, 0);
  const scale = Math.min(SCALE, MAX_HEIGHT / height);
  canvas.width = Math.round(WIDTH * scale);
  canvas.height = Math.round(height * scale);
  context.scale(scale, scale);
  draw(context, group, height);

  const blob = await new Promise<Blob | null>((resolve) => {
    canvas.toBlob(resolve, "image/png");
  });
  if (!blob) throw new Error("This browser cannot save a picture");
  // Characters that some systems do not allow in the name of a file.
  const name = group.name.replace(/[\\/:*?"<>|]/g, "-");
  return new File([blob], `${name}.png`, { type: "image/png" });
}

interface Row {
  text: string;
  /** Smaller, below the text. */
  details?: string[];
  amount: string;
  amountColor?: string;
  /** The person's place in the group's list, for a colored circle. */
  person?: number;
}

/** Returns the height that everything needs. */
function draw(
  context: CanvasRenderingContext2D,
  group: Group,
  height: number,
): number {
  const color = (name: string) =>
    getComputedStyle(document.documentElement).getPropertyValue(`--${name}`);
  const nameOf = (id: string) => getMemberName(group, id);
  const right = WIDTH - MARGIN;
  let y = 0;

  function write(
    text: string,
    x: number,
    size: number,
    weight: number,
    fill: string,
    align: CanvasTextAlign = "left",
  ) {
    context.font = `${String(weight)} ${String(size)}px ${FONT}`;
    context.textAlign = align;
    context.textBaseline = "middle";
    context.fillStyle = fill;
    context.fillText(text, x, y);
  }

  function box(top: number, boxHeight: number, fill: string) {
    context.fillStyle = fill;
    context.beginPath();
    context.roundRect(MARGIN, top, WIDTH - 2 * MARGIN, boxHeight, 20);
    context.fill();
  }

  /** A title with rows. The amount is on the right, and a long name takes more lines. */
  function list(title: string, rows: Row[], isAnswer: boolean, note = "") {
    const inside = MARGIN + 20;
    const ink = color(isAnswer ? "white" : "ink");
    const size = isAnswer ? 19 : 17;
    const measured = rows.map((row) => {
      context.font = `700 ${String(size)}px ${FONT}`;
      const left = row.person === undefined ? inside : inside + 48;
      const space =
        right - 20 - left - 16 - context.measureText(row.amount).width;
      const lines = wrap(context, row.text, space);
      context.font = `400 15px ${FONT}`;
      const details = (row.details ?? []).flatMap((detail) =>
        wrap(context, detail, right - 20 - left),
      );
      return { ...row, left, lines, details };
    });
    const heights = measured.map(
      ({ lines, details }) => 16 + lines.length * 24 + details.length * 20,
    );
    const boxHeight =
      64 + heights.reduce((sum, one) => sum + one, 0) + (note ? 36 : 8);
    box(y, boxHeight, color(isAnswer ? "maroon" : "white"));
    const bottom = y + boxHeight;

    y += 34;
    write(title, inside, 20, 700, isAnswer ? color("marigold") : ink);
    y += 22;
    for (const [index, row] of measured.entries()) {
      const top = y;
      const rowHeight = heights[index] ?? 0;
      if (index > 0 && !isAnswer) {
        context.fillStyle = color("line");
        context.fillRect(inside, top, right - 20 - inside, 1);
      }
      if (row.person !== undefined) {
        y = top + rowHeight / 2;
        context.fillStyle = color(
          `person-${String(getPersonColor(row.person))}`,
        );
        context.beginPath();
        context.arc(inside + 17, y, 17, 0, 2 * Math.PI);
        context.fill();
        const white = color("white");
        write(getInitial(row.text), inside + 17, 16, 700, white, "center");
      }
      y = top + 20;
      write(row.amount, right - 20, size, 700, row.amountColor ?? ink, "right");
      for (const line of row.lines) {
        write(line, row.left, size, isAnswer ? 600 : 700, ink);
        y += 24;
      }
      y -= 2;
      for (const detail of row.details) {
        write(detail, row.left, 15, 400, color("soft-ink"));
        y += 20;
      }
      y = top + rowHeight;
    }
    if (note) {
      y += 14;
      write(note, inside, 15, 400, isAnswer ? ink : color("soft-ink"));
    }
    y = bottom + 16;
  }

  context.fillStyle = color("page");
  context.fillRect(0, 0, WIDTH, height);

  y = MARGIN + 18;
  drawLogo(context, MARGIN, MARGIN, 36, color("maroon"), color("marigold"));
  write(APP_NAME, MARGIN + 48, 20, 800, color("maroon"));
  write(longDate(), right, 15, 400, color("soft-ink"), "right");

  y += 50;
  context.font = `700 30px ${FONT}`;
  for (const line of wrap(context, group.name, right - MARGIN)) {
    write(line, MARGIN, 30, 700, color("ink"));
    y += 36;
  }
  write("Total spent", MARGIN, 17, 400, color("soft-ink"));
  write(
    formatMoney(getTotal(group), group.currency),
    right,
    22,
    700,
    color("ink"),
    "right",
  );
  y += 30;

  const lines = getPaymentLines(group);
  list(
    "Who pays whom",
    lines.map(({ from, to, amount }) => ({
      text: `${nameOf(from)} pays ${nameOf(to)}`,
      amount: formatMoney(amount, group.currency),
    })),
    true,
    lines.length === 0 ? "All settled. Nobody has to pay." : "",
  );

  // The newest are the most useful when not everything fits.
  const payments = group.payments.slice(-MAX_ROWS);
  if (payments.length > 0) {
    list(
      "Marked as paid",
      payments.map((payment) => ({
        text: `${nameOf(payment.from_member_id)} paid ${nameOf(payment.to_member_id)}`,
        amount: formatMoney(payment.amount, payment.currency),
      })),
      false,
      earlier(group.payments.length - payments.length, "payment"),
    );
  }

  const money = (amount: number) => formatMoney(amount, group.currency);
  list(
    "Balances",
    getPersonBalances(group).map(
      ({ member, paid, share, pays, getsBack }, person) => ({
        person,
        text: member.name,
        details: [`Paid ${money(paid)} · Share ${money(share)}`],
        ...(getsBack > 0
          ? {
              amount: `Gets back ${money(getsBack)}`,
              amountColor: color("green"),
            }
          : pays > 0
            ? { amount: `Pays ${money(pays)}`, amountColor: color("maroon") }
            : { amount: "Settled", amountColor: color("soft-ink") }),
      }),
    ),
    false,
  );

  const expenses = group.expenses.slice(0, MAX_ROWS).toReversed();
  list(
    "Expenses",
    expenses.map((expense) => ({
      text: expense.title || "Expense",
      details: [
        `${nameOf(expense.paid_by_member_id)} paid · ${shortDate(expense.spent_on)}`,
        `Shared by: ${listShares(group, expense, MAX_NAMES)}`,
      ],
      amount: formatMoney(expense.amount, expense.currency),
    })),
    false,
    earlier(group.expenses.length - expenses.length, "expense"),
  );
  return Math.ceil(y - 16 + MARGIN);
}

function earlier(count: number, what: string): string {
  if (count === 0) return "";
  return `and ${String(count)} earlier ${what}${count === 1 ? "" : "s"}`;
}

/** Splits a text into lines that fit. A word that is too long is cut. Uses the current font. */
function wrap(
  context: CanvasRenderingContext2D,
  text: string,
  width: number,
): string[] {
  const fits = (line: string) => context.measureText(line).width <= width;
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(" ")) {
    const longer = line ? `${line} ${word}` : word;
    if (fits(longer)) {
      line = longer;
      continue;
    }
    if (line) lines.push(line);
    line = "";
    for (const letter of word) {
      if (line && !fits(line + letter)) {
        lines.push(line);
        line = "";
      }
      line += letter;
    }
  }
  return [...lines, line];
}

/** The same as public/icon.svg, which is 64 wide. */
function drawLogo(
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  maroon: string,
  marigold: string,
) {
  context.save();
  context.translate(x, y);
  context.scale(size / 64, size / 64);
  context.fillStyle = maroon;
  context.beginPath();
  context.roundRect(0, 0, 64, 64, 16);
  context.fill();
  context.fillStyle = marigold;
  context.beginPath();
  context.arc(32, 32, 19, 0, 2 * Math.PI);
  context.fill();
  context.strokeStyle = maroon;
  context.lineWidth = 6;
  context.beginPath();
  context.moveTo(38, 10);
  context.lineTo(26, 54);
  context.stroke();
  context.restore();
}
