import type { Group } from "@bedamu/shared";
import { useEffect, useState } from "react";
import { GroupPage } from "./GroupPage.tsx";
import { Message } from "./Message.tsx";
import { PrivacyPage } from "./PrivacyPage.tsx";
import { replaceWithGroup, useRoute } from "./route.ts";
import { StartPage } from "./StartPage.tsx";
import { rememberOwner } from "./storage.ts";
import { TermsPage } from "./TermsPage.tsx";

export function App() {
  const route = useRoute();
  const [created, setCreated] = useState<{ code: string; group: Group }>();

  if (route.page === "start") {
    return (
      <StartPage
        onCreated={(code, group) => {
          setCreated({ code, group });
          replaceWithGroup(code, "new");
        }}
      />
    );
  }
  if (route.page === "privacy") return <PrivacyPage />;
  if (route.page === "terms") return <TermsPage />;
  if (route.page === "broken-link") {
    return (
      <Message title="This link is not complete">
        Ask for the link again, and open all of it.
      </Message>
    );
  }
  if (route.page === "owner-link") {
    return <OwnerLink code={route.code} creatorCode={route.creatorCode} />;
  }
  return (
    <GroupPage
      key={route.code}
      code={route.code}
      form={route.form}
      initial={created?.code === route.code ? created.group : null}
    />
  );
}

/**
 * Remembers that the group belongs to this browser. Then the address becomes the link for friends, so
 * that copying it from the address bar does not give the group away.
 */
function OwnerLink({
  code,
  creatorCode,
}: {
  code: string;
  creatorCode: string;
}) {
  useEffect(() => {
    rememberOwner(code, creatorCode);
    replaceWithGroup(code);
  }, [code, creatorCode]);
  return null;
}
