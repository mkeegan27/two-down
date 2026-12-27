import { isDaysPuzzle } from '@two-down/game';
import { BackButton } from '@two-down/ui';
import { GameResult, TurnByTurn } from '../components/GameResult';
import { listDate } from '../lib/daily';
import { closePastGame, pastGame, teamNames, today } from '../store';

/** One game from the list of them: its results, without what comes next. */
export function PastGameScreen() {
  const played = pastGame.value;
  if (!played) return null;
  const { date, view } = played;
  const daysGame = played.extra === undefined;
  const kind = daysGame && isDaysPuzzle(date, view.lengths[1]) ? 'Daily' : 'Extra game';
  const day = date === today.value ? 'Today' : listDate(date, today.value);
  return (
    <main class="screen results">
      <BackButton onClick={closePastGame} />
      <GameResult
        view={view}
        names={teamNames.value}
        live
        date={date}
        tag={played.invite ? day : `${day} · ${kind}`}
        shared={daysGame || !!played.invite}
      />
      <TurnByTurn turns={view.turns} names={teamNames.value} />
    </main>
  );
}
