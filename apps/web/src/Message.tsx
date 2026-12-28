import type { ReactNode } from "react";

/** A whole page with one message, for when there is no group to show. */
export function Message({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <main className="page message">
      <h1>{title}</h1>
      <p>{children}</p>
      <a className="button" href="/">
        Start a new group
      </a>
    </main>
  );
}
