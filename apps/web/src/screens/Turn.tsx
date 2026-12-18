import { canPass, colorWord, partnerOf, secretFor, turnNumber, type Turn } from '@two-down/game';
import { useLayoutEffect, useState } from 'preact/hooks';
import { ClueRow } from '../components/ClueRow';
import { Hand } from '../components/Hand';
import { TurnList } from '../components/TurnList';
import { draftWord } from '../lib/compose';
import { describeTurn, tally, turnLabel, upper } from '../lib/describe';
import { useFocusOnMount } from '../lib/focus';
import {
  addLetter,
  busy,
  clearDraft,
  draft,
  game,
  guess,
  lastTurn,
  names,
  notice,
  noticeAbout,
  pass,
  playHint,
  removeLetter,
  seat,
} from '../store';

type Hint = Extract<Turn, { kind: 'hint' }>;
type Guess = Extract<Turn, { kind: 'guess' }>;

/**
 * One player's turn. The top half is their own word: the hints their partner
 * gave, as Wordle rows, and a box to guess. The bottom half is the partner's
 * word, which they spell a hint for from their tiles.
 */
export function TurnScreen() {
  const headingRef = useFocusOnMount<HTMLHeadingElement>();
  const g = game.value;
  const me = seat.value;
  const them = partnerOf(me);
  const canHint = g !== null && !g.solved[them];
  useTyping(canHint);
  if (!g) return null;

  const n = names.value;
  const last = lastTurn.value;
  const mine = secretFor(g.puzzle, me).word;
  const theirs = secretFor(g.puzzle, them).word;
  const hintsFor = (seat: typeof me) =>
    g.turns.filter((t): t is Hint => t.kind === 'hint' && t.seat === seat);
  const clues = hintsFor(them);
  const given = hintsFor(me);
  const misses = g.turns.filter(
    (t): t is Guess => t.kind === 'guess' && t.seat === me && !t.correct,
  );

  return (
    <main class="screen turn">
      <header class="turn-header">
        <h1 ref={headingRef} tabIndex={-1} class={`turn-title seat-mark seat-mark--${me}`}>
          {n[me]}’s turn
        </h1>
        <p class="turn-count">{turnLabel(turnNumber(g))}</p>
      </header>

      <p class="recap">
        {last ? describeTurn(last, n) : `You go first. Give ${n[them]} a hint to start.`}
      </p>

      <section class="panel" aria-labelledby="mine-title">
        <h2 id="mine-title" class="panel-title">
          Your word
        </h2>
        {g.solved[me] ? (
          <p class="note">You solved {upper(mine)}.</p>
        ) : (
          <>
            {clues.length > 0 ? (
              <ol class="clue-list" aria-label={`Hints from ${n[them]}`}>
                {clues.map((t, i) => (
                  <li key={i}>
                    <ClueRow word={t.word} colors={t.colors} />
                  </li>
                ))}
              </ol>
            ) : (
              <p class="muted small">No hints from {n[them]} yet.</p>
            )}
            {misses.length > 0 && (
              <p class="muted small">Not it: {misses.map((t) => upper(t.guess)).join(', ')}</p>
            )}
            <GuessForm length={mine.length} />
          </>
        )}
      </section>

      <section class="panel" aria-labelledby="give-title">
        <h2 id="give-title" class="panel-title">
          Give {n[them]} a hint
        </h2>
        {canHint ? (
          <>
            <p class="small">
              {n[them]}’s word is <strong>{upper(theirs)}</strong>. Spell any word from your tiles.
              Its colors show {n[them]} which letters are in their word, and where.
            </p>
            <HintBuilder secret={theirs} />
            <Hand hand={g.hands[me]} />
            <HintActions />
            {given.length > 0 && (
              <details class="history">
                <summary>Hints you’ve given</summary>
                <ol class="clue-list">
                  {given.map((t, i) => (
                    <li key={i}>
                      <ClueRow word={t.word} colors={t.colors} />
                    </li>
                  ))}
                </ol>
              </details>
            )}
          </>
        ) : (
          <p class="note">
            {n[them]} has solved, so hints won’t help now.{' '}
            {g.solved[me] ? 'Pass to finish.' : 'Guess your word or pass.'}
          </p>
        )}
      </section>

      {canPass(g, me) && (
        <button
          type="button"
          class="button button--quiet"
          disabled={busy.value}
          onClick={() => void pass()}
        >
          Pass
        </button>
      )}

      {g.turns.length > 0 && (
        <details class="history">
          <summary>All moves so far</summary>
          <TurnList turns={g.turns} names={n} />
        </details>
      )}
    </main>
  );
}

/**
 * On a keyboard, typing spells the hint wherever focus is, except in a text
 * box: letters add tiles, Backspace takes the last back, Enter plays it.
 */
function useTyping(enabled: boolean) {
  // Listen before the screen paints, so no keystroke lands between the two.
  useLayoutEffect(() => {
    if (!enabled) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey || event.defaultPrevented) return;
      const target = event.target instanceof HTMLElement ? event.target : null;
      if (target?.closest('input, textarea, select, summary')) return;
      const onControl = target?.closest('button, a') != null;
      if (/^[a-z]$/i.test(event.key)) addLetter(event.key);
      else if (event.key === 'Backspace') removeLetter();
      // Enter on a button presses that button; anywhere else it plays the hint.
      else if (event.key === 'Enter' && !onControl) void playHint();
      else return;
      event.preventDefault();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [enabled]);
}

/** The hint being spelled, colored as it will be, and what it would tell the partner. */
function HintBuilder({ secret }: { secret: string }) {
  const word = draftWord(draft.value);
  const colors = colorWord(word, secret);
  const error = noticeAbout.value === 'hint' ? notice.value : null;
  return (
    <div class="hint-builder">
      <div class="draft" aria-hidden="true">
        {word ? (
          <ClueRow word={word} colors={colors} pending />
        ) : (
          <span class="draft-empty">Tap your tiles to spell a hint</span>
        )}
      </div>
      <p id="hint-status" class={error ? 'status status--error' : 'status'}>
        {error ??
          (word
            ? `${upper(word)}: ${tally(colors)}.`
            : 'Type or tap letters. Your tiles come back every turn.')}
      </p>
    </div>
  );
}

function HintActions() {
  const empty = draft.value.length === 0;
  return (
    <div class="actions">
      <button
        type="button"
        class="button button--quiet"
        aria-label="Delete last letter"
        disabled={empty}
        onClick={removeLetter}
      >
        <span aria-hidden="true">⌫</span>
      </button>
      <button type="button" class="button button--quiet" disabled={empty} onClick={clearDraft}>
        Clear
      </button>
      <button
        type="button"
        class="button button--primary"
        aria-describedby="hint-status"
        disabled={busy.value}
        onClick={() => void playHint()}
      >
        Play hint
      </button>
    </div>
  );
}

function GuessForm({ length }: { length: number }) {
  const [value, setValue] = useState('');
  const error = noticeAbout.value === 'guess' ? notice.value : null;
  return (
    <form
      class="guess"
      onSubmit={(event) => {
        event.preventDefault();
        void guess(value);
      }}
    >
      <label for="guess-input" class="section-label">
        Guess your word <span class="muted">({length} letters)</span>
      </label>
      <div class="guess-row">
        <input
          id="guess-input"
          class="guess-input"
          type="text"
          value={value}
          onInput={(e) => {
            setValue(e.currentTarget.value.replace(/[^a-z]/gi, '').toUpperCase());
          }}
          maxLength={length}
          autoComplete="off"
          autoCapitalize="characters"
          spellcheck={false}
          enterKeyHint="go"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? 'guess-error guess-help' : 'guess-help'}
        />
        <button type="submit" class="button button--primary" disabled={busy.value}>
          Guess
        </button>
      </div>
      {error && (
        <p id="guess-error" class="status status--error">
          {error}
        </p>
      )}
      <p id="guess-help" class="muted small">
        A wrong guess spends your turn. Words not in the list cost nothing.
      </p>
    </form>
  );
}
