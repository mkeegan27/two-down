import { canPass, colorWord, isDaysPuzzle, partnerOf, type Turn } from '@two-down/game';
import { GoButton, ReconnectingButton } from '../components/GoButton';
import { GameMenu } from '../components/GameMenu';
import { GiveUp } from '../components/GiveUp';
import { Keyboard, leaveNoFocus, ShuffleButton } from '../components/Keys';
import { NotifyBell } from '../components/Notify';
import { Robot } from '../components/Robot';
import { TopBar } from '../components/TopBar';
import { WaitingButton } from '../components/WaitingButton';
import { useBoardMotion, WordPanel } from '../components/WordPanel';
import { draftWord } from '../lib/compose';
import { describeRow, upper } from '../lib/describe';
import { useFocusOnMount, useKeepFocus } from '../lib/focus';
import { knowledge } from '../lib/knowledge';
import { useKnocking } from '../lib/knocking';
import { useTyping } from '../lib/typing';
import { FirstTurn } from './FirstTurn';
import { SecondTurn } from './SecondTurn';
import {
  busy,
  canGuess,
  canHint,
  draft,
  extraNumber,
  finishingYesterday,
  guessDraft,
  guiding,
  inviteGame,
  leaveGame,
  mode,
  myTurn,
  names,
  newToTurns,
  notice,
  partnerSpelling,
  practicing,
  pass,
  playMode,
  revealAsk,
  keptPlaying,
  setMode,
  reconnecting,
  submitMode,
  turnStep,
  view,
  viewDate,
  withBot,
} from '../store';

type Hint = Extract<Turn, { kind: 'hint' }>;
type Guess = Extract<Turn, { kind: 'guess' }>;

/**
 * A turn. An invited friend's very first is just a hint to give, and a new player's first choice
 * between a hint and a guess is taken a step at a time. After that, it's both words at once.
 */
export function TurnScreen() {
  if (guiding.value) return <FirstTurn />;
  return turnStep.value ? <SecondTurn /> : <BothWords />;
}

/**
 * One player's turn, split in two. On top, bigger, is their own word: what
 * the hints so far say about it, the hints themselves, and slots to type a
 * guess. Below is their partner's word, with slots to spell a hint. Tapping
 * either row of slots points the keyboard at it.
 *
 * It draws only the player's view, so on two phones it works unchanged. There
 * it stays up while the partner moves: you can spell your next hint while you
 * wait, and their move arrives on its own.
 */
function BothWords() {
  const headingRef = useFocusOnMount<HTMLHeadingElement>();
  useKeepFocus(headingRef);
  useTyping();
  useKnocking();
  const v = view.value;
  useBoardMotion(v);
  if (!v) return null;

  const live = playMode.value === 'live';
  const n = names.value;
  const me = v.seat;
  const them = partnerOf(me);
  const mineLength = v.lengths[me];
  const theirs = v.words[them] ?? '';
  const hintsBy = (s: typeof me) =>
    v.turns.filter((t): t is Hint => t.kind === 'hint' && t.seat === s);
  const forMe = hintsBy(them);
  const forThem = hintsBy(me);
  const missesBy = (s: typeof me) =>
    v.turns
      .filter((t): t is Guess => t.kind === 'guess' && t.seat === s && !t.correct)
      .map((t) => t.guess);

  const hinting = mode.value === 'hint';
  const hint = draftWord(draft.value);
  const hintColors = colorWord(hint, theirs);
  const guessing = guessDraft.value;
  const both = canHint() && canGuess();
  const mineFacts = knowledge(mineLength, forMe);
  // Hints played since your last move are news: they flip in, and any letter
  // they pin rises into your word.
  const lastMine = v.turns.findLastIndex((t) => t.seat === me);
  const fresh = v.turns.filter(
    (t, i) => i > lastMine && t.kind === 'hint' && t.seat === them,
  ).length;
  const before = knowledge(mineLength, forMe.slice(0, forMe.length - fresh));
  const freshKeys = new Set(
    Array.from(mineFacts.letters).flatMap(([l, st]) => (before.letters.get(l) === st ? [] : [l])),
  );
  // The moment between the last guess and the celebration. The buttons fade out as they were.
  const done = v.status === 'won';
  const down = partnerSpelling.value;
  const waiting = done ? v.turns.at(-1)?.seat !== me : !myTurn.value;
  // A pass leaves nothing on the board, so it's said. Whoever passed had solved, or their partner has.
  const passed = live && !waiting && !done && v.turns.at(-1)?.kind === 'pass';
  const title = done
    ? 'Solved!'
    : !live
      ? `${n[me]}’s turn`
      : waiting
        ? `${n[them]}’s turn`
        : 'Your turn';
  // The bot is drawn where its name would stand alone.
  const bot = withBot.value;
  // The day's game is one too, on words of their own, if one of them has had the daily.
  const extra =
    extraNumber.value !== null
      ? !inviteGame.value && !bot
      : (live || playMode.value === 'local') && !isDaysPuzzle(viewDate.value, v.lengths[1]);
  const partnerLabel = bot ? <Robot /> : n[them];
  // A guess only echoes what the hints proved: a letter in a pinned spot shows
  // green. Anything more would give the word away.
  const guessColors = Array.from(guessing, (letter, i) =>
    mineFacts.known[i] === letter ? ('green' as const) : undefined,
  );
  const pinned = Array.from(guessing).filter((letter, i) => mineFacts.known[i] === letter);

  return (
    <main class="screen turn">
      <TopBar
        turns={v.turns}
        solved={done}
        onBack={leaveGame}
        menu={<GameMenu reveal={live} howTo />}
        tag={
          practicing.value
            ? 'Practice'
            : finishingYesterday.value
              ? 'Yesterday'
              : extra
                ? 'Extra game'
                : undefined
        }
      >
        <h1
          ref={headingRef}
          tabIndex={-1}
          class={done ? 'turn-title' : `turn-title seat-mark seat-mark--${waiting ? them : me}`}
        >
          {/* Keyed, so a new turn comes in with a little lift. */}
          <span key={title} class="turn-title-text">
            {bot && waiting && !done ? <>{partnerLabel}’s turn</> : title}
          </span>
        </h1>
      </TopBar>

      <WordPanel
        id="mine"
        title="Your word"
        owner={me}
        giver={them}
        size="big"
        length={mineLength}
        facts={mineFacts}
        solved={v.solved[me] ? (v.words[me] ?? undefined) : undefined}
        clues={forMe}
        fresh={fresh}
        before={before}
        cluesLabel={`Hints from ${n[them]}`}
        misses={missesBy(me)}
        coming={down?.kind === 'hint' ? down.count : 0}
        onHome={live && !practicing.value && !finishingYesterday.value}
        note={missesBy(me).length > 0 ? 'Not quite! Hints light up, guesses don’t.' : undefined}
        input={{
          word: guessing,
          colors: guessColors,
          slots: mineLength,
          active: !hinting,
          ready: !waiting && !done,
          label: guessing
            ? `Guess your word: ${upper(guessing)}, ${guessing.length} of ${mineLength} letters${
                pinned.length > 0
                  ? `. ${pinned.map(upper).join(', ')} where the hints put them`
                  : ''
              }`
            : `Guess your word, ${mineLength} letters`,
          onActivate: () => {
            setMode('guess');
          },
        }}
      />

      <WordPanel
        id="theirs"
        title={<>{partnerLabel}’s word</>}
        owner={them}
        giver={me}
        size="small"
        length={theirs.length}
        facts={knowledge(theirs.length, forThem)}
        intro={`${n[them]}’s word is ${upper(theirs)}. ${n[them]} knows:`}
        ghost={theirs}
        solved={v.solved[them] ? theirs : undefined}
        ending={done}
        clues={forThem}
        cluesLabel={`Hints you gave ${n[them]}`}
        misses={missesBy(them)}
        coming={down?.kind === 'guess' ? down.count : 0}
        guesser={n[them]}
        input={{
          word: hint,
          colors: hintColors,
          slots: v.hand.length,
          open: true,
          active: hinting,
          ready: !waiting && !done,
          label: hint
            ? `Hint for ${n[them]}: ${describeRow(hint, hintColors)}`
            : `Hint for ${n[them]}`,
          onActivate: () => {
            setMode('hint');
          },
        }}
      />

      <div class={done ? 'controls controls--done' : 'controls'} inert={done}>
        {/* Your partner asking to reveal is the one thing from the menu that shows here. */}
        {live && revealAsk.value === them && <GiveUp />}
        {notice.value && notice.value === keptPlaying.value ? (
          // Not an error, and the status line has already said it aloud.
          <p key="kept" class="notice notice--quiet">
            {notice.value}
          </p>
        ) : notice.value ? (
          <p class="notice" role="alert">
            {notice.value}
          </p>
        ) : passed ? (
          <p key="passed" class="notice notice--news">
            {n[them]} passed. {v.solved[me] ? 'Give another hint.' : 'Your turn to guess.'}
          </p>
        ) : (
          both &&
          !waiting &&
          !done &&
          newToTurns.value && (
            <p class="notice notice--quiet">Give {n[them]} a hint, or guess your word.</p>
          )
        )}
        {both && (
          <div class="mode-toggle" role="group" aria-label="Keyboard">
            <span class={`mode-toggle-thumb${hinting ? ' mode-toggle-thumb--end' : ''}`} />
            <button
              type="button"
              aria-pressed={!hinting}
              onMouseDown={leaveNoFocus}
              onClick={() => {
                setMode('guess');
              }}
            >
              Guess yours
            </button>
            <button
              type="button"
              aria-pressed={hinting}
              onMouseDown={leaveNoFocus}
              onClick={() => {
                setMode('hint');
              }}
            >
              Hint for {partnerLabel}
            </button>
          </div>
        )}
        <Keyboard hinting={hinting} hand={v.hand} letters={mineFacts.letters} fresh={freshKeys} />
        <div class="controls-actions">
          {hinting && <ShuffleButton />}
          {waiting && live && !practicing.value && !withBot.value && (
            <NotifyBell partner={n[them]} />
          )}
          {canPass(v, me) && !waiting && (
            <button
              type="button"
              class="button button--quiet"
              aria-disabled={busy.value || undefined}
              disabled={done}
              onClick={() => void pass()}
            >
              Pass
            </button>
          )}
          {reconnecting.value ? (
            <ReconnectingButton />
          ) : waiting ? (
            <WaitingButton partner={n[them]} />
          ) : (
            <GoButton
              class="button button--primary controls-go"
              doing={live ? 'Sending' : 'Checking'}
              only
              disabled={done}
              onClick={submitMode}
            >
              {hinting ? (hint ? `Play ${upper(hint)}` : 'Play hint') : 'Guess'}
            </GoButton>
          )}
        </div>
      </div>
    </main>
  );
}
