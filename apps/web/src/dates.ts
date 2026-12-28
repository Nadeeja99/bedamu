/** Today where the user is, such as 2027-02-15. */
export function today(now = new Date()): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${String(now.getFullYear())}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** Such as "15 Feb". */
export function shortDate(date: string): string {
  return new Date(`${date}T00:00`).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
  });
}

/** Such as "15 February 2027". The name of a group when nobody types one. */
export function longDate(now = new Date()): string {
  return now.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}
