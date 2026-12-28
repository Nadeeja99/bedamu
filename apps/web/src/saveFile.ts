/**
 * Saves a picture. Returns what to tell the user, or nothing if the phone shows it itself.
 *
 * An iPhone puts downloads in its Files app, where nobody looks for a picture. Its share sheet has
 * "Save Image", and WhatsApp. Other phones and computers show downloaded pictures in the right place.
 */
export async function savePicture(file: File): Promise<string> {
  const data = { files: [file] };
  if (isApplePhone() && "canShare" in navigator && navigator.canShare(data)) {
    try {
      await navigator.share(data);
    } catch (error) {
      // Closing the share sheet is not a problem.
      if (!(error instanceof DOMException && error.name === "AbortError")) {
        throw error;
      }
    }
    return "";
  }

  const link = document.createElement("a");
  link.href = URL.createObjectURL(file);
  link.download = file.name;
  link.click();
  // The browser still needs it for a moment.
  setTimeout(() => {
    URL.revokeObjectURL(link.href);
  }, 60_000);
  return "Saved. Look in your downloads or photos.";
}

/** An iPad says that it is a Mac, but no Mac has a touch screen. */
export function isApplePhone(): boolean {
  const { userAgent, maxTouchPoints } = navigator;
  return (
    /iPhone|iPad/.test(userAgent) ||
    (userAgent.includes("Macintosh") && maxTouchPoints > 1)
  );
}
