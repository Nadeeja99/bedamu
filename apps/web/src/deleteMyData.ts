import { deleteGroup, toProblem } from "./api.ts";
import {
  forgetEverything,
  forgetGroup,
  getSavedGroups,
  type SavedGroup,
} from "./storage.ts";

/**
 * Deletes the groups this browser started, for everyone, and then clears the browser. If one of
 * them fails, the rest of the list stays, because only this browser can delete those groups.
 */
export async function deleteMyData(): Promise<void> {
  for (const group of getSavedGroups()) {
    if (!group.creatorCode) continue;
    await deleteOwnGroup(group, group.creatorCode);
    forgetGroup(group.code);
  }
  forgetEverything();
}

async function deleteOwnGroup(
  { code, nextCode }: SavedGroup,
  creatorCode: string,
): Promise<void> {
  // After a link reset whose reply got lost, the group may already have its new code.
  for (const linkCode of nextCode ? [code, nextCode] : [code]) {
    try {
      await deleteGroup(linkCode, creatorCode);
      return;
    } catch (error) {
      if (toProblem(error).code !== "not_found") throw error;
    }
  }
}
