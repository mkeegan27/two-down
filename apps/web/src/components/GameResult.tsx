import {
  bestHint,
  MAX_TURNS,
  partnerOf,
  sharePlayers,
  turnsTaken,
  type IsoDate,
  type PlayerView,
  type Seat,
  type Turn,
} from '@two-down/game';
import { Tile } from '@two-down/ui';
import { BOT_NAMES } from '../lib/bot';
import { Robot } from './Robot';
import { upper, type Names } from '../lib/describe';
import { useFocusOnMount } from '../lib/focus';
import { BestHintNod } from './BestHintNod';
import { ShareCard } from './ShareCard';
import { TurnList } from './TurnList';

/** How a finished game went: the score, both words, the best hint and the share card. */
export function GameResult({
  view: v,
  names: n,
  live,
  date,
  tag,
  shared,
  bot = false,
}: {
  view: PlayerView;
  names: Names;
  /** Played on two phones, so one of the players is "you". */
  live: boolean;
  date: IsoDate;
  /** Which game it was, if that needs saying. */
  tag: string | null;
  /** Whether it has a share card. Practice and extra games don't. */
  shared: boolean;
  /** A game with the bot, which is drawn where its name would stand alone. */
  bot?: boolean;
}) {
  const headingRef = useFocusOnMount<HTMLHeadingElement>();
  const won = v.status === 'won';
  const turns = turnsTaken(v.turns);
  // In the order the win leaves them, so neither passes over the other: yours is the lower one.
  const order: Seat[] = live ? [partnerOf(v.seat), v.seat] : [1, 2];
  const best = bestHint(v.turns);

  let score: string;
  if (!won) score = `Ended after ${turns} ${turns === 1 ? 'turn' : 'turns'}.`;
  else if (turns <= MAX_TURNS) score = `${turns} of ${MAX_TURNS} turns.`;
  else score = `${turns} turns, ${turns - MAX_TURNS} past the ${MAX_TURNS}-turn cap.`;

  return (
    <>
      <WhoIsWho live={live} me={v.seat} names={n} bot={bot} />
      {tag && <p class="results-tag">{tag}</p>}
      <h1 ref={headingRef} tabIndex={-1} class="results-title">
        {won ? 'Solved together' : 'The words were…'}
      </h1>
      <p class="results-score">{score}</p>

      <ul class="results-words">
        {order.map((s, row) => (
          <li key={s} style={{ '--row': row }}>
            <p class={`results-word-label seat-mark seat-mark--${s}`}>
              {/* With the bot there's no name to go by. */}
              {n[s] === BOT_NAMES[1] ? 'Your' : <>{bot ? <Robot /> : n[s]}’s</>} word
              <span class="visually-hidden">: {upper(v.words[s] ?? '')}</span>
              {v.solved[s] ? (
                <span class="visually-hidden">, solved</span>
              ) : v.gaveUp ? (
                ', not solved'
              ) : (
                ''
              )}
            </p>
            <span class="results-word" aria-hidden="true">
              {Array.from(v.words[s] ?? '', (letter, i) => (
                <Tile
                  key={i}
                  letter={letter}
                  state={v.solved[s] ? 'right' : undefined}
                  variant={v.solved[s] ? undefined : 'plain'}
                  delay={`calc(300ms + var(--row) * 200ms + ${i * 45}ms)`}
                  data-arrives={`won-${s === 1 ? i : i + (v.words[1]?.length ?? 0)}`}
                />
              ))}
            </span>
          </li>
        ))}
      </ul>

      {best && (
        <BestHintNod
          best={best}
          whose={live && best.hint.seat === v.seat ? 'Your' : `${n[best.hint.seat]}’s`}
        />
      )}

      {shared && (
        <ShareCard
          date={date}
          length={v.lengths[1]}
          turns={v.turns}
          won={won}
          maxTurns={MAX_TURNS}
          players={sharePlayers(n, live ? v.seat : null)}
        />
      )}
    </>
  );
}

/** Every move of a finished game, if there were any. */
export function TurnByTurn({ turns, names }: { turns: readonly Turn[]; names: Names }) {
  if (turnsTaken(turns) === 0) return null;
  return (
    <section aria-labelledby="turns-title" class="results-turns">
      <h2 id="turns-title" class="section-label">
        Turn by turn
      </h2>
      <TurnList turns={turns} names={names} />
    </section>
  );
}

const MARK_NAMES: Record<Seat, string> = { 1: 'purple dot', 2: 'blue diamond' };

/**
 * Which mark is whose, for reading the share card: "● You  ◆ Sam" on two
 * phones, both names on one. Seat colors stay the same all game, so this is
 * the key to the marks in the card and in the pasted 🟣🔷 text.
 */
function WhoIsWho({
  live,
  me,
  names: n,
  bot,
}: {
  live: boolean;
  me: Seat;
  names: Names;
  bot: boolean;
}) {
  const them = partnerOf(me);
  // On one phone, seat 1 first; on two, you first.
  const order: Seat[] = live ? [me, them] : [1, 2];
  const label = (s: Seat) => {
    if (live && s === me) return 'You';
    return bot ? <Robot /> : n[s];
  };
  const spoken = live
    ? `You’re the ${MARK_NAMES[me]}, ${n[them]} is the ${MARK_NAMES[them]}.`
    : `${n[1]} is the ${MARK_NAMES[1]}, ${n[2]} is the ${MARK_NAMES[2]}.`;
  return (
    <p class="who-is-who">
      {order.map((s) => (
        <span key={s} aria-hidden="true" class={`who-chip seat-mark seat-mark--${s}`}>
          {label(s)}
        </span>
      ))}
      <span class="visually-hidden">{spoken}</span>
    </p>
  );
}
