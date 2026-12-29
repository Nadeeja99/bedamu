import type { ReactNode } from "react";
import { CONTACT_EMAIL } from "./config.ts";
import { TopBar } from "./TopBar.tsx";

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
    <>
      <TopBar>
        <nav className="row" aria-label="Start">
          <a className="quiet" href="/">
            Start page
          </a>
        </nav>
      </TopBar>
      <main className="page text-page">
        <h1>{title}</h1>
        {children}
        <p>Last changed on {lastChanged}.</p>
      </main>
    </>
  );
}

export function ContactLink() {
  return <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>;
}
