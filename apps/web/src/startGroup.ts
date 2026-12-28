import type { Group } from "@bedamu/shared";
import { createGroup, type NewGroup } from "./api.ts";
import { newCode } from "./codes.ts";
import { rememberGroup } from "./storage.ts";

/** Everything new: IDs, link and owner code. Only the owner can edit it at first. */
export function newGroup(
  names: readonly string[],
  name: string,
  currency: string,
): NewGroup {
  return {
    id: crypto.randomUUID(),
    name,
    currency,
    code: newCode(),
    creator_code: newCode(),
    members: names.map((person) => ({ id: crypto.randomUUID(), name: person })),
    friends_can_edit: false,
  };
}

/**
 * Creates the group and remembers that it belongs to this browser. To try again after a lost reply,
 * pass the same request, or there would be two groups.
 */
export async function startGroup(request: NewGroup): Promise<Group> {
  const group = await createGroup(request);
  rememberGroup({
    code: request.code,
    name: group.name,
    creatorCode: request.creator_code,
  });
  return group;
}
