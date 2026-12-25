import { BackButton } from '@two-down/ui';
import { GameResult, TurnByTurn } from '../components/GameResult';
import { listDate } from '../lib/daily';
import { closePastGame, pastGame, teamNames, today } from '../store';

/** One game from the list of them: its results, without what comes next. */
export function PastGameScreen() {
  const played = pastGame.value;
  if (!played) return null;
  const { date, view } = played;
  const isExtra = played.extra !== undefined && !played.invite;
  const day = date === today.value ? 'Today' : listDate(date, today.value);
  return (
    <main class="screen results">
      <BackButton onClick={closePastGame} />
      <GameResult
        view={view}
        names={teamNames.value}
        live
        date={date}
        tag={isExtra ? `${day} · Extra game` : played.invite ? day : `${day} · Daily`}
        shared={!isExtra}
      />
      <TurnByTurn turns={view.turns} names={teamNames.value} />
    </main>
  );
}
