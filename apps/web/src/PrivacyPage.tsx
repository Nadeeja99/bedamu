import { APP_NAME } from "@bedamu/shared";
import { ConfirmButton } from "./ConfirmButton.tsx";
import { CONTACT_EMAIL } from "./config.ts";
import { deleteMyData } from "./deleteMyData.ts";
import { goToStart } from "./route.ts";

export function PrivacyPage() {
  return (
    <main className="page privacy">
      <header className="bar">
        <h1>Privacy</h1>
        <a className="quiet" href="/">
          Start page
        </a>
      </header>
      <p>
        {APP_NAME} needs no account, email address or phone number. It shows no
        ads and uses no tracking by other companies. We do not sell your data.
      </p>

      <section>
        <h2>What we keep</h2>
        <ul>
          <li>
            <b>Your group:</b> its name, the names you type, the expenses, and
            which payments are marked as paid. First names or nicknames are
            enough.
          </li>
          <li>
            <b>Counts:</b> a random number for this browser, together with when
            it opens a group for the first time, when it adds an expense and how
            long that takes, and when everything in a group is marked as paid.
            This shows us what to improve. It contains no names or amounts.
          </li>
          <li>
            <b>Your internet address:</b> kept for about a day, to stop scripts
            from flooding the app. It is not connected to your group.
          </li>
          <li>
            <b>In this browser:</b> the links to your groups, which of them you
            started, and expenses that are still waiting to be sent.
          </li>
        </ul>
      </section>

      <section>
        <h2>Who can see it</h2>
        <p>
          Anyone who has the link of a group can see everything in it. The
          person who started the group decides if others can change it too.
          Share the link only with people you trust. We look at a group only if
          we need to, for example to fix a problem you tell us about.
        </p>
        <p>
          The data is stored in Mumbai, India, by our provider Supabase.
          Encrypted copies are kept at GitHub, in case something goes wrong.
          Cloudflare delivers the app. Supabase and Cloudflare also see your
          internet address when you use it.
        </p>
      </section>

      <section>
        <h2>How long we keep it</h2>
        <ul>
          <li>Deleted groups, people and expenses are erased after 30 days.</li>
          <li>
            A group that nobody opens for 12 months is erased, and cannot be
            brought back.
          </li>
          <li>Counts are erased after 12 months.</li>
          <li>
            Erased data can stay in our encrypted copies for up to 30 more days.
          </li>
        </ul>
      </section>

      <section>
        <h2>Delete my data</h2>
        <p>
          This deletes the groups that you started in this browser, or opened
          here with your owner link, and everything this browser remembers. In a
          group that a friend started, ask that friend to delete it.
        </p>
        <ConfirmButton
          label="Delete my data"
          explanation="The groups you started, or opened here with your owner link, will be deleted for everyone in them. You cannot undo this. You also lose the links to your other groups here, and expenses that are still waiting to be sent."
          confirmLabel="Yes, delete my data"
          onConfirm={async () => {
            await deleteMyData();
            goToStart();
          }}
        />
      </section>

      {CONTACT_EMAIL && (
        <section>
          <h2>Questions</h2>
          <p>
            Write to <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a> to
            ask about your data, or to have it corrected or deleted.
          </p>
        </section>
      )}
      <p>Last changed on 28 December 2026.</p>
    </main>
  );
}
