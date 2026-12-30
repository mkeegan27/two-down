import {
  partnerOf,
  type SlotMessage,
  type SlotRefusal,
  type SlotView,
  type RoomMessage,
} from '@two-down/pair';
import { BackButton } from '@two-down/ui';
import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import { WaitingPage } from '../../components/Waiting';
import { fetchTeams, forTeam } from '../../lib/api';
import { useFocusOnMount } from '../../lib/focus';
import { sendLink } from '../../lib/nudge';
import { openLine, type Line, type LineHandlers, type SocketStatus } from '../../lib/socket';
import { announce } from '../../store';
import { go } from '../path';
import { openFrameLine, type Side } from './both';
import type { LabGame } from './game';

/** Where a phone plays: with a team, through the server, or as one side of the "both sides" page. */
type At = { team: string } | { side: Side };

type Reply = SlotView | SlotRefusal | RoomMessage;

/** Says why a move wasn't played, or null where the next view says it all. */
function why({ reason, text }: { reason: SlotRefusal['reason']; text?: string }): string | null {
  switch (reason) {
    case 'rules':
      return text ?? 'You can’t play that.';
    case 'not-your-move':
      return 'It’s not your move.';
    case 'too-fast':
      return 'That was a lot of moves. Wait a minute, then try again.';
    case 'waiting-for-partner':
      return 'Your partner left the team.';
    case 'bad-message':
      return 'You can’t play that.';
    case 'old-game':
      return null;
  }
}

/** A game with a partner: a bar with who's here, and the game's own screen under it. */
export function Table({ game, at }: { game: LabGame; at: At }) {
  const lineRef = useRef<Line<SlotMessage> | null>(null);
  const [now, setNow] = useState<SlotView | null>(null);
  const [status, setStatus] = useState<SocketStatus>('connecting');
  const [notice, setNotice] = useState<string | null>(null);
  const [gone, setGone] = useState(false);
  const { slug } = game;
  const team = 'team' in at ? at.team : null;

  const say = useCallback((text: string | null) => {
    setNotice(text);
    if (text) announce(text);
  }, []);

  useEffect(() => {
    let closed = false;
    const leave = () => {
      lineRef.current?.close();
      setGone(true);
    };
    const handlers: LineHandlers<Reply> = {
      onMessage: (message) => {
        if (message.type === 'view') {
          setNow(message);
          setNotice(null);
        } else if (message.type === 'refused') say(why(message));
        else leave();
      },
      onStatus: setStatus,
      onTurnedAway: () => {
        // It keeps trying, which is right unless this phone has no such team.
        void fetchTeams().then(
          (teams) => {
            const mine = teams.find((t) => t.id === team);
            if (!closed && !mine?.names[partnerOf(mine.seat)]) leave();
          },
          () => undefined,
        );
      },
    };
    lineRef.current =
      team === null
        ? openFrameLine(handlers)
        : openLine({ ...handlers, address: () => `/api/lab/${slug}/room${forTeam(team)}` });
    return () => {
      closed = true;
      lineRef.current?.close();
    };
  }, [slug, team, say]);

  if (gone) return <Gone game={game} />;
  if (!now) return <WaitingPage>Opening the game…</WaitingPage>;
  if (now.version !== game.rules.version) return <Changed game={game} />;

  const send = (message: SlotMessage) => {
    if (!lineRef.current?.send(message)) say('You’re offline. Your move wasn’t played.');
  };
  return <Playing game={game} team={team} now={now} status={status} notice={notice} send={send} />;
}

function Playing({
  game,
  team,
  now,
  status,
  notice,
  send,
}: {
  game: LabGame;
  team: string | null;
  now: SlotView;
  status: SocketStatus;
  notice: string | null;
  send: (message: SlotMessage) => void;
}) {
  const headingRef = useFocusOnMount<HTMLHeadingElement>();
  const { Screen } = game;
  const { n, next, seat, view } = now;
  const them = partnerOf(seat);
  const partner = now.team.names[them] ?? 'Your partner';
  const here = now.team.online[them];
  return (
    <main class="screen turn slot">
      <BackButton
        onClick={() => {
          go(`/lab/${game.slug}`);
        }}
      />
      <h1 ref={headingRef} tabIndex={-1} class="screen-title">
        {game.name}
      </h1>
      <p class="muted small slot-status">
        {status === 'open' ? `${partner} ${here ? 'is here' : 'isn’t looking'}` : 'Reconnecting…'}
      </p>
      <Screen
        key={n}
        view={view}
        seat={seat}
        partner={partner}
        next={next}
        canMove={next === 'either' || next === seat}
        play={(move) => {
          send({ type: 'move', n, move });
        }}
      />
      {/* Always there, so a line that comes or goes moves nothing. */}
      <p class="notice slot-notice">{notice}</p>
      <div class="slot-actions">
        <button
          type="button"
          class={next === 'over' ? 'button button--primary' : 'button'}
          onClick={() => {
            send({ type: 'again', n });
          }}
        >
          New game
        </button>
        {team !== null && <SendLink game={game} partner={partner} />}
      </div>
    </main>
  );
}

function SendLink({ game, partner }: { game: LabGame; partner: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      class="button"
      onClick={() => {
        void sendLink(location.href, `Try ${game.name} with me.`).then((how) => {
          setCopied(how === 'copied');
          if (how === 'copied') announce('Link copied.');
        });
      }}
    >
      {copied ? 'Link copied' : `Send ${partner} the link`}
    </button>
  );
}

function Gone({ game }: { game: LabGame }) {
  return (
    <Stopped
      title="This game isn’t on this phone"
      what="It’s for a team that this phone isn’t on, or whose other player has left."
      action="Pick who to play with"
      onAction={() => {
        go(`/lab/${game.slug}`);
      }}
    />
  );
}

/** The server has other rules than this page, which was opened before they changed. */
function Changed({ game }: { game: LabGame }) {
  return (
    <Stopped
      title={`${game.name} has changed`}
      what="Load the page again to get the new version."
      action="Load it again"
      onAction={() => {
        location.reload();
      }}
    />
  );
}

function Stopped({
  title,
  what,
  action,
  onAction,
}: {
  title: string;
  what: string;
  action: string;
  onAction: () => void;
}) {
  const headingRef = useFocusOnMount<HTMLHeadingElement>();
  return (
    <main class="screen">
      <BackButton
        onClick={() => {
          go('/lab');
        }}
      />
      <h1 ref={headingRef} tabIndex={-1} class="screen-title">
        {title}
      </h1>
      <p class="muted">{what}</p>
      <button type="button" class="button button--primary button--wide" onClick={onAction}>
        {action}
      </button>
    </main>
  );
}
