import type { Group } from "@bedamu/shared";
import { useState } from "react";
import { GroupPage } from "./GroupPage.tsx";
import { Message } from "./Message.tsx";
import { PrivacyPage } from "./PrivacyPage.tsx";
import { replaceWithGroup, useRoute } from "./route.ts";
import { StartPage } from "./StartPage.tsx";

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
  if (route.page === "broken-link") {
    return (
      <Message title="This link is not complete">
        Ask for the link again, and open all of it.
      </Message>
    );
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
