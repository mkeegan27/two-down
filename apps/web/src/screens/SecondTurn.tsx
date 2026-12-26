import { partnerOf, type PlayerView, type Turn } from '@two-down/game';
import { BackButton } from '@two-down/ui';
import { GiveUp } from '../components/GiveUp';
import { GoButton, ReconnectingButton } from '../components/GoButton';
import { HintStep } from '../components/HintStep';
import { Keyboard } from '../components/Keys';
import { WordPanel } from '../components/WordPanel';
import { upper } from '../lib/describe';
import { useFocusOnMount, useKeepFocus } from '../lib/focus';
import { knowledge } from '../lib/knowledge';
import { useTyping } from '../lib/typing';
import {
  askedAgain,
  backToChoice,
  chooseMove,
  guessDraft,
  leaveGame,
  names,
  notice,
  reconnecting,
  revealAsk,
  setMode,
  submitMode,
  turnStep,
  view,
} from '../store';

type Hint = Extract<Turn, { kind: 'hint' }>;

/**
 * A new player's first turn with a hint to go on and a choice to make. It asks
 * whether they know their word, then gives them the one thing that follows:
 * spell a hint, or guess. Once that's played, the turn screen has both words up
 * from then on.
 */
export function SecondTurn() {
  const step = turnStep.value;
  const v = view.value;
  if (!v) return null;
  if (step === 'guess') return <GuessStep v={v} />;
  if (step !== 'hint') return <Ask v={v} />;
  const partner = names.value[partnerOf(v.seat)];
  const again = gaveHint(v);
  return (
    <HintStep
      title={`Give ${partner} ${again ? 'another' : 'a'} hint`}
      line={
        again
          ? `Try letters ${partner} hasn’t seen yet.`
          : `You can see ${partner}’s word, and ${partner} can’t. Spell something that helps.`
      }
      onBack={backToChoice}
    />
  );
}

const gaveHint = (v: PlayerView) => v.turns.some((t) => t.kind === 'hint' && t.seat === v.seat);

/** What the player knows about their own word. */
function ownWord(v: PlayerView) {
  const them = partnerOf(v.seat);
  const length = v.lengths[v.seat];
  const clues = v.turns.filter((t): t is Hint => t.kind === 'hint' && t.seat === them);
  const facts = knowledge(length, clues);
  return {
    clues,
    facts,
    panel: {
      id: 'mine',
      title: 'Your word',
      owner: v.seat,
      giver: them,
      size: 'big',
      length,
      facts,
      clues,
      cluesLabel: `Hints from ${names.value[them]}`,
    } as const,
  };
}

function Ask({ v }: { v: PlayerView }) {
  const headingRef = useFocusOnMount<HTMLHeadingElement>();
  const them = partnerOf(v.seat);
  const { clues, panel } = ownWord(v);
  // Hints since their last move are set down as the turn opens, not again on the way back.
  const lastMine = v.turns.findLastIndex((t) => t.seat === v.seat);
  const fresh = askedAgain.value
    ? 0
    : v.turns.filter((t, i) => i > lastMine && t.kind === 'hint' && t.seat === them).length;

  return (
    <main class="screen turn solo second-turn">
      <BackButton onClick={leaveGame} />
      <WordPanel
        {...panel}
        fresh={fresh}
        before={knowledge(panel.length, clues.slice(0, clues.length - fresh))}
      />
      <div class="second-turn-ask">
        <h1 ref={headingRef} tabIndex={-1} class="screen-title">
          Do you know your word?
        </h1>
        <p class="muted">If you’re not sure, trade more hints. A wrong guess uses up your turn.</p>
      </div>
      <div class="first-actions">
        {revealAsk.value === them && <GiveUp />}
        <button
          type="button"
          class="button button--big"
          onClick={() => {
            chooseMove('hint');
          }}
        >
          Give {names.value[them]} {gaveHint(v) ? 'another' : 'a'} hint
        </button>
        <button
          type="button"
          class="button button--big"
          onClick={() => {
            chooseMove('guess');
          }}
        >
          Guess my word
        </button>
      </div>
    </main>
  );
}

function GuessStep({ v }: { v: PlayerView }) {
  const headingRef = useFocusOnMount<HTMLHeadingElement>();
  useKeepFocus(headingRef);
  useTyping();
  const { facts, panel } = ownWord(v);
  const guess = guessDraft.value;

  return (
    <main class="screen turn solo second-turn">
      <BackButton onClick={backToChoice} />
      <h1 ref={headingRef} tabIndex={-1} class="screen-title">
        What’s your word?
      </h1>
      <WordPanel
        {...panel}
        input={{
          word: guess,
          colors: Array.from(guess, (letter, i) =>
            facts.known[i] === letter ? ('green' as const) : undefined,
          ),
          slots: panel.length,
          active: true,
          label: guess
            ? `Guess your word: ${upper(guess)}, ${guess.length} of ${panel.length} letters`
            : `Guess your word, ${panel.length} letters`,
          onActivate: () => {
            setMode('guess');
          },
        }}
      />
      <div class="controls">
        {revealAsk.value === partnerOf(v.seat) && <GiveUp />}
        {notice.value && (
          <p class="notice" role="alert">
            {notice.value}
          </p>
        )}
        <Keyboard hinting={false} hand={v.hand} letters={facts.letters} />
        <div class="controls-actions">
          {reconnecting.value ? (
            <ReconnectingButton />
          ) : (
            <GoButton
              class="button button--primary controls-go"
              doing="Checking"
              only
              onClick={submitMode}
            >
              Guess
            </GoButton>
          )}
        </div>
      </div>
    </main>
  );
}
