import type { ReactNode } from "react";
import { CONTACT_EMAIL } from "./config.ts";

/** A page to read, such as the terms. */
export function TextPage({
  title,
  lastChanged,
  children,
}: {
  title: string;
  lastChanged: string;
  children: ReactNode;
}) {
  return (
    <main className="page text-page">
      <header className="bar">
        <h1>{title}</h1>
        <a className="quiet" href="/">
          Start page
        </a>
      </header>
      {children}
      <p>Last changed on {lastChanged}.</p>
    </main>
  );
}

export function ContactLink() {
  return <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>;
}
