import { useState } from "react";
import { toProblem } from "./api.ts";

/** A button that first explains what will happen, and acts only after a second tap. */
export function ConfirmButton({
  label,
  explanation,
  confirmLabel,
  onConfirm,
}: {
  label: string;
  explanation: string;
  confirmLabel: string;
  onConfirm: () => Promise<void>;
}) {
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function confirm() {
    setBusy(true);
    setMessage("");
    try {
      await onConfirm();
    } catch (error) {
      setMessage(toProblem(error).message);
      setBusy(false);
    }
  }

  if (!asking) {
    return (
      <button
        className="secondary"
        onClick={() => {
          setAsking(true);
        }}
      >
        {label}
      </button>
    );
  }
  return (
    <div className="confirm" role="group" aria-label={label}>
      <p role="alert">{explanation}</p>
      <p className="problem" role="alert">
        {message}
      </p>
      <button className="button" disabled={busy} onClick={() => void confirm()}>
        {confirmLabel}
      </button>
      <button
        className="secondary"
        disabled={busy}
        // The safe choice gets the focus.
        autoFocus
        onClick={() => {
          setAsking(false);
          setMessage("");
        }}
      >
        Cancel
      </button>
    </div>
  );
}
