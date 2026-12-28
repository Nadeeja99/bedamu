import { useState } from "react";
import { toProblem } from "./api.ts";

/** A button that first explains what will happen, and acts only after a second tap. */
export function ConfirmButton({
  label,
  explanation,
  confirmLabel,
  small = false,
  onConfirm,
}: {
  label: string;
  explanation: string;
  confirmLabel: string;
  /** Shows only a cross, for a row in a list. Screen readers still get the label. */
  small?: boolean;
  onConfirm: () => Promise<void> | void;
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
        className={small ? "quiet cross" : "secondary"}
        aria-label={small ? label : undefined}
        onClick={() => {
          setAsking(true);
        }}
      >
        {small ? "×" : label}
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
