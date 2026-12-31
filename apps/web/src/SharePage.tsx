import { getPaymentLines, type Group } from "@bedamu/shared";
import { Fragment, useState } from "react";
import { IncludeBankDetails } from "./BankDetails.tsx";
import { makeGroupImage } from "./groupImage.ts";
import { PanelBar } from "./PanelBar.tsx";
import { Printout } from "./Printout.tsx";
import { getGroupLink } from "./route.ts";
import { savePicture } from "./saveFile.ts";
import {
  getShareMessage,
  getWhatsAppLink,
  toPlainText,
  toWhatsAppText,
} from "./shareMessage.ts";
import { getBankDetails } from "./storage.ts";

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
  const [bankDetails] = useState(() => getBankDetails(code));
  const [withBank, setWithBank] = useState(true);
  const message = getShareMessage(
    group,
    getGroupLink(code),
    withBank ? bankDetails : {},
  );

  async function copy() {
    try {
      await navigator.clipboard.writeText(toPlainText(message));
      setStatus("Copied. Paste it in any chat.");
    } catch {
      setStatus("Could not copy. Select the message above instead.");
    }
  }

  async function saveImage() {
    setStatus("");
    try {
      setStatus(await savePicture(await makeGroupImage(group)));
    } catch {
      setStatus("Could not save it here. Open this page in Chrome or Safari.");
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
      <PanelBar title="Share" onClose={onClose} />
      <p className="share-message">
        {message.map(({ text, style }, index) => (
          <Fragment key={index}>
            {index > 0 && "\n"}
            {style === "bold" ? (
              <b>{text}</b>
            ) : style === "italic" ? (
              <i>{text}</i>
            ) : (
              text
            )}
          </Fragment>
        ))}
      </p>
      {getPaymentLines(group).some(({ to }) => bankDetails[to]) && (
        <IncludeBankDetails
          checked={withBank}
          onChange={(checked) => {
            setWithBank(checked);
            setStatus("");
          }}
        />
      )}
      <p>
        {group.friends_can_edit
          ? "Anyone with this link can see and change this group."
          : isOwner
            ? "Anyone with this link can see this group. Only you can change it. To let friends add expenses, open the menu."
            : "Anyone with this link can see this group. Only the person who started it can change it."}
      </p>
      <a className="button" href={getWhatsAppLink(toWhatsAppText(message))}>
        Send with WhatsApp
      </a>
      <button className="secondary" onClick={() => void copy()}>
        Copy message
      </button>
      {group.expenses.length > 0 && (
        <>
          <button className="secondary" onClick={() => void saveImage()}>
            Save as image
          </button>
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
