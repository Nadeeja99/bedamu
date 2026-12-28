import type { Group } from "@bedamu/shared";
import { useState } from "react";
import { getShareMessage, getWhatsAppLink } from "./shareMessage.ts";

export function SharePage({
  code,
  group,
  onClose,
}: {
  code: string;
  group: Group;
  onClose: () => void;
}) {
  const [status, setStatus] = useState("");
  const message = getShareMessage(group, `${location.origin}/g#${code}`);

  async function copy() {
    try {
      await navigator.clipboard.writeText(message);
      setStatus("Copied. Paste it in any chat.");
    } catch {
      setStatus("Could not copy. Select the message above instead.");
    }
  }

  return (
    <main className="page">
      <header className="bar">
        <h1>Share</h1>
        <button className="quiet" onClick={onClose}>
          Back
        </button>
      </header>
      <p className="share-message">{message}</p>
      <p>Anyone with this link can see and change this group.</p>
      <a className="button" href={getWhatsAppLink(message)}>
        Send with WhatsApp
      </a>
      <button className="secondary" onClick={() => void copy()}>
        Copy message
      </button>
      <p role="status">{status}</p>
    </main>
  );
}
