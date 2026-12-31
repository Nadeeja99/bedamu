import { HomeLink } from "./HomeLink.tsx";

/** The top of a page that is open on top of the group. Not for forms, where a tap on the logo loses what was typed. */
export function PanelBar({
  title,
  onClose,
}: {
  title: string;
  onClose: () => void;
}) {
  return (
    <header className="bar">
      <HomeLink />
      <h1>{title}</h1>
      <button className="quiet" onClick={onClose}>
        Back
      </button>
    </header>
  );
}
