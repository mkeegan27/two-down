import { BackButton } from '@two-down/ui';
import { useFocusOnMount } from '../lib/focus';
import { closePage } from '../store';

const CONTACT = '2down@mikekeegan.com';

/**
 * The privacy page, at /privacy. It has to match what the code does: change it
 * in the same pull request as anything that keeps or sends something new about
 * a player, and move the date.
 */
export function PrivacyScreen() {
  const headingRef = useFocusOnMount<HTMLHeadingElement>();
  return (
    <main class="screen setup privacy">
      <BackButton onClick={closePage} />
      <h1 ref={headingRef} tabIndex={-1} class="screen-title">
        Privacy
      </h1>
      <p class="muted small">In effect from December 28, 2026</p>
      <p>
        2 Down is made by Mike Keegan. It keeps what it needs to run your games, and counts of how
        many people play. It has no ads, nothing that follows you to other sites and no recordings
        of your screen, and we don’t sell your data.
      </p>

      <h2 class="section-title">What we keep</h2>
      <ul>
        <li>
          <strong>On two phones:</strong> the name you type, your time zone, your team’s games and
          results, and whether you’ve learned how turns go. Your partner sees your name and your
          turns, whether you have the game open and whether you were sent a notification. While you
          spell a word, they also see how many letters you have down, but not which ones. If you
          knock, they see where you tapped. We don’t keep either.
        </li>
        <li>
          <strong>On one phone, or with the bot:</strong> your names and game stay on your phone. We
          only count games with the bot.
        </li>
        <li>
          <strong>Which puzzles you’ve had:</strong> a list under a random number, so you never get
          the same words with two people. It says which team or game each one was for, and has no
          names in it.
        </li>
        <li>
          <strong>Your scores in Down to one, the game for one player:</strong> the words you’ve
          cleared and the hints that did it, under the same random number.
        </li>
        <li>
          <strong>Notifications, if you turn them on:</strong> the address your browser gives us to
          reach you. They’re delivered by your browser’s maker, such as Apple or Google.
        </li>
        <li>
          <strong>Your email, if you ask to hear about new content:</strong> we use it only to email
          you about what’s new in 2 Down. The list is kept by{' '}
          <a href="https://kit.com/privacy">Kit</a>, which sends the emails and can tell us whether
          they were opened.
        </li>
        <li>
          <strong>Counts:</strong> how many games teams play and finish, and which of the two
          players have tried an extra game, under a random team number with no names. For Down to
          one, which days you played and how many words you cleared, under your random number. For
          games with the bot, which days you played, how many you started, finished and solved, and
          in how many turns, under the same number.
        </li>
        <li>
          <strong>Group games we’re still trying out:</strong> the name you type, your moves and
          your score, which everyone in the game sees. They’re deleted when everyone leaves, or a
          day after the last move. A cookie remembers which game your phone is in, for up to 400
          days.
        </li>
        <li>
          <strong>How far new players get:</strong> your first visit adds one to a count for the
          day. If you go on to start or join a game, we keep the day you first came, whether that
          was from an invite, and whether a partner joined, you took a few turns, finished a game
          and came back, under your random number.
        </li>
      </ul>

      <h2 class="section-title">Cookies and IP addresses</h2>
      <p>
        Cookies remember which teams your phone is on and which list of puzzles and scores is yours,
        and the day you first came and whether an invite brought you, for up to 400 days. Your phone
        also saves your settings, whether you’ve played before, the day you last opened the game,
        the move you’re working on and your Down to one scores, and what your start screen, stats
        and list of games last showed, so it opens right away. None of it follows you to other
        sites, so Do Not Track settings change nothing here.
      </p>
      <p>
        An iPhone’s Home Screen app has its own cookies. If you get a code to bring your teams
        there, we keep which teams it’s for until you use it, or for up to half an hour.
      </p>
      <p>
        The site runs on <a href="https://www.cloudflare.com/privacypolicy/">Cloudflare</a>, which
        sees your IP address in order to send you the page. We use it to stop abuse, such as
        guessing join codes, and forget it within the hour, except while a game stays open: we hold
        on to it until the game is closed. We don’t keep a log of visits with addresses in it. If
        something breaks, an error report is kept for up to 7 days.
      </p>

      <h2 class="section-title">Deleting your data</h2>
      <ul>
        <li>
          <strong>Your name and notifications:</strong> open the menu, then Your team, then Leave
          this team. Your partner keeps the games, without your name.
        </li>
        <li>
          <strong>Your games:</strong> they’re deleted once you’ve both left, or if nobody opens the
          team for 400 days. Only the nameless counts stay.
        </li>
        <li>
          <strong>Your list of puzzles and your Down to one scores:</strong> they’re deleted once
          you haven’t played for 400 days. The counts under your random number stay.
        </li>
        <li>
          <strong>Your email:</strong> unsubscribe from any email, or write to us to have it
          deleted.
        </li>
      </ul>
      <p>
        You can also ask for a copy of what we have, or for a correction, wherever you live. Write
        to <a href={`mailto:${CONTACT}`}>{CONTACT}</a>.
      </p>

      <h2 class="section-title">Children</h2>
      <p>
        2 Down isn’t aimed at children under 13, and we don’t knowingly keep their data. If a child
        has given us some, write to us and we’ll delete it.
      </p>

      <h2 class="section-title">Changes</h2>
      <p>
        If this page changes, so will the date at the top, and we’ll say so in the game if it’s a
        big change. If 2 Down gets a new owner, your data may go to them, and this page will still
        apply to it.
      </p>
    </main>
  );
}
