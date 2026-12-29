import { APP_NAME } from "@bedamu/shared";
import type { MouseEvent, ReactNode } from "react";

/** Our logo and name, which open the start page, with links beside them. For pages without a group. */
export function TopBar({
  onHome,
  children,
}: {
  onHome?: (event: MouseEvent) => void;
  children: ReactNode;
}) {
  return (
    <header className="top-bar">
      <a className="brand" href="/" onClick={onHome}>
        <img src="/icon.svg" alt="" />
        {APP_NAME}
      </a>
      {children}
    </header>
  );
}
