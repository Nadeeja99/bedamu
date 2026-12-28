import { APP_NAME } from "@bedamu/shared";
import { ContactLink, TextPage } from "./TextPage.tsx";

export function TermsPage() {
  return (
    <TextPage title="Terms" lastChanged="28 December 2026">
      <p>
        These are the rules for using {APP_NAME}. By using it, you agree to
        them. If you do not agree, please do not use it.
      </p>

      <section>
        <h2>What {APP_NAME} does</h2>
        <ul>
          <li>
            It works out who pays whom, from the expenses that people type in.
          </li>
          <li>
            It does not hold or send money. You pay each other yourselves, in
            any way you like.
          </li>
          <li>
            “Paid” is only a note that someone in the group made. It does not
            prove that money has arrived.
          </li>
          <li>It is free to use.</li>
        </ul>
      </section>

      <section>
        <h2>Your group and its links</h2>
        <ul>
          <li>
            Anyone who has the group link can see the group. Share it only with
            people you trust.
          </li>
          <li>
            The person who started the group decides if others can change it.
          </li>
          <li>
            Anyone who has the owner link can change and delete the group. Keep
            it private. We do not store your links, so we cannot send you a lost
            one.
          </li>
          <li>
            You are responsible for what you type. Add other people only if they
            are fine with it. First names or nicknames are enough.
          </li>
        </ul>
      </section>

      <section>
        <h2>What is not allowed</h2>
        <ul>
          <li>Breaking the law, or insulting or threatening someone.</li>
          <li>Trying to open groups that nobody shared with you.</li>
          <li>
            Flooding the app with scripts, or getting around its limits or
            protection.
          </li>
        </ul>
        <p>We may delete a group that is used for any of this.</p>
      </section>

      <section>
        <h2>Limits</h2>
        <ul>
          <li>
            A group can have up to 50 people, 2,000 expenses and 2,000 payments.
            Deleted expenses and payments count until they are erased after 30
            days.
          </li>
          <li>
            There is a limit for new groups and changes from one internet
            connection. It is far above normal use. If you reach it, wait a
            while and try again. You can still open your groups.
          </li>
          <li>
            A group that nobody opens for 12 months is erased. To keep a record,
            save it as a PDF from the Share page.
          </li>
        </ul>
      </section>

      <section>
        <h2>No guarantee</h2>
        <p>
          We work hard to get the numbers right, but {APP_NAME} can have
          mistakes, be unavailable or lose data. Check the amounts before you
          pay. We may change {APP_NAME} or stop offering it.
        </p>
        <p>
          As far as the law allows, we are not responsible for losses from using{" "}
          {APP_NAME}, such as a wrong amount, a lost link or a payment between
          people in a group. These terms do not take away any rights that the
          law gives you.
        </p>
      </section>

      <section>
        <h2>Changes and questions</h2>
        <p>
          We may change these terms. The date below shows when we last did. The{" "}
          <a href="/privacy">privacy notice</a> explains what we keep and for
          how long. Questions? Write to <ContactLink />.
        </p>
      </section>
    </TextPage>
  );
}
