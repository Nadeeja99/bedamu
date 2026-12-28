import type { Group } from "@bedamu/shared";
import { useEffect } from "react";
import { Message } from "./Message.tsx";
import { OpenGroup } from "./OpenGroup.tsx";
import { replaceWithGroup } from "./route.ts";
import {
  forgetGroup,
  getSavedGroup,
  rememberGroup,
  replaceCode,
} from "./storage.ts";
import { useGroup } from "./useGroup.ts";

interface GroupPageProps {
  code: string;
  form: string | null;
  initial: Group | null;
}

export function GroupPage({ code, form, initial }: GroupPageProps) {
  const { group, problem, show, refresh } = useGroup(code, initial);
  const isGone = problem?.code === "not_found";
  const name = group?.name;

  useEffect(() => {
    if (name) rememberGroup({ code, name });
  }, [code, name]);

  useEffect(() => {
    if (!isGone) return;
    // This browser may have reset the link without hearing that it worked.
    const nextCode = getSavedGroup(code)?.nextCode;
    if (nextCode) {
      replaceCode(code, nextCode);
      replaceWithGroup(nextCode);
    } else {
      forgetGroup(code);
    }
  }, [code, isGone]);

  if (isGone) {
    return (
      <Message title="This link does not open a group">
        The link may have been reset, or the group deleted. Ask a friend for the
        new link.
      </Message>
    );
  }
  if (!group) {
    return (
      <main className="page message">
        <p role="status">
          {problem ? problem.message : "Opening the group..."}
        </p>
        {problem && (
          <button className="button" onClick={() => void refresh()}>
            Try again
          </button>
        )}
      </main>
    );
  }
  return (
    <OpenGroup
      code={code}
      group={group}
      form={form}
      offline={problem !== null}
      show={show}
      refresh={refresh}
    />
  );
}
