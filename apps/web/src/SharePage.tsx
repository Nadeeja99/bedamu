import type { Group } from "@bedamu/shared";
import { useState } from "react";
import { Printout } from "./Printout.tsx";
import { getGroupLink } from "./route.ts";
import { getShareMessage, getWhatsAppLink } from "./shareMessage.ts";

export function SharePage({
  code,
  group,
  isOwner,
  onClose,
}: {
  code: string;
  group: Group;
  isOwner: boolean;
  onClose: () => void;
}) {
  const [status, setStatus] = useState("");
  const message = getShareMessage(group, getGroupLink(code));

  async function copy() {
    try {
      await navigator.clipboard.writeText(message);
      setStatus("Copied. Paste it in any chat.");
    } catch {
      setStatus("Could not copy. Select the message above instead.");
    }
  }

  function savePdf() {
    // Browsers without printing, such as the one inside some chat apps, do nothing at all.
    let opened = false;
    const onOpen = () => {
      opened = true;
    };
    window.addEventListener("beforeprint", onOpen, { once: true });

    // Browsers suggest the title as the name of the file.
    const title = document.title;
    document.title = group.name;
    window.addEventListener(
      "afterprint",
      () => {
        document.title = title;
      },
      { once: true },
    );

    setStatus("");
    window.print();
    setTimeout(() => {
      window.removeEventListener("beforeprint", onOpen);
      if (opened) return;
      document.title = title;
      setStatus("Could not open it here. Open this page in Chrome or Safari.");
    }, 1000);
  }

  return (
    <div className="panel">
      <header className="bar">
        <h1>Share</h1>
        <button className="quiet" onClick={onClose}>
          Back
        </button>
      </header>
      <p className="share-message">{message}</p>
      <p>
        {group.friends_can_edit
          ? "Anyone with this link can see and change this group."
          : isOwner
            ? "Anyone with this link can see this group. Only you can change it. To let friends add expenses, open the menu."
            : "Anyone with this link can see this group. Only the person who started it can change it."}
      </p>
      <a className="button" href={getWhatsAppLink(message)}>
        Send with WhatsApp
      </a>
      <button className="secondary" onClick={() => void copy()}>
        Copy message
      </button>
      {group.expenses.length > 0 && (
        <>
          <button className="secondary" onClick={savePdf}>
            Save as PDF
          </button>
          <Printout group={group} />
        </>
      )}
      <p role="status">{status}</p>
    </div>
  );
}
