import {
  canPass,
  colorPlay,
  partnerOf,
  secretFor,
  turnNumber,
  type GameState,
  type Seat,
} from '@two-down/game';
import { useState } from 'preact/hooks';
import { Board } from '../components/Board';
import { Hand } from '../components/Hand';
import { TurnList } from '../components/TurnList';
import { playDirection } from '../lib/compose';
import { describeError, describeTurn, tally, turnLabel, upper, type Names } from '../lib/describe';
import { useFocusOnMount } from '../lib/focus';
import {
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
  preview,
  seat,
  toggleDirection,
} from '../store';

/** One player's turn: the board, their tiles, and the three things they can do. */
export function TurnScreen() {
  const headingRef = useFocusOnMount<HTMLHeadingElement>();
  const g = game.value;
  if (!g) return null;
  const me = seat.value;
  const them = partnerOf(me);
  const n = names.value;
  const last = lastTurn.value;
  const canHint = !g.solved[them];

  return (
    <main class="screen turn">
      <header class="turn-header">
        <h1 ref={headingRef} tabIndex={-1} class={`turn-title seat-mark seat-mark--${me}`}>
          {n[me]}’s turn
        </h1>
        <p class="turn-count">{turnLabel(turnNumber(g))}</p>
      </header>

      <p class="recap">
        {last ? describeTurn(last, n) : 'The board is empty. Any word can start it.'}
      </p>

      <Board game={g} viewer={me} names={n} />
      <p id="board-help" class="visually-hidden">
        Arrow keys move. Type a letter from your tiles to put it down. Space switches between across
        and down. Backspace takes a tile back. Enter plays the word.
      </p>
      <BoardKey me={me} them={them} names={n} />

      <Status game={g} me={me} names={n} canHint={canHint} />
      {canHint ? (
        <>
          <Hand
            hand={g.hands[me]}
            cluing={`Clues for ${n[them]}’s word, ${upper(secretFor(g.puzzle, them).word)}`}
          />
          <HintActions />
        </>
      ) : (
        <p class="note">
          {n[them]} has solved, so hints won’t help now.{' '}
          {g.solved[me] ? 'Pass to finish.' : 'Guess your word or pass.'}
        </p>
      )}

      {g.solved[me] ? (
        <p class="note">You solved {upper(secretFor(g.puzzle, me).word)}.</p>
      ) : (
        <GuessForm length={secretFor(g.puzzle, me).word.length} />
      )}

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
          <summary>Moves so far</summary>
          <TurnList turns={g.turns} names={n} />
        </details>
      )}
    </main>
  );
}

/** Who played which tiles. The underline is solid for one seat and dashed for the other. */
function BoardKey({ me, them, names }: { me: Seat; them: Seat; names: Names }) {
  return (
    <ul class="board-key" aria-label="Whose tiles">
      <li>
        <span class={`key-swatch key-swatch--${them}`} aria-hidden="true" />
        From {names[them]}: clues to your word
      </li>
      <li>
        <span class={`key-swatch key-swatch--${me}`} aria-hidden="true" />
        From you: clues to {names[them]}’s
      </li>
    </ul>
  );
}

/** What the pending tiles would do, or why they can't be played. */
function Status({
  game: g,
  me,
  names: n,
  canHint,
}: {
  game: GameState;
  me: Seat;
  names: Names;
  canHint: boolean;
}) {
  const error = noticeAbout.value === 'hint' ? notice.value : null;
  const text = error ?? (canHint ? previewText(g, me, n) : null);
  if (text === null) return null;
  return (
    <p id="hint-status" class={error ? 'status status--error' : 'status'}>
      {text}
    </p>
  );
}

function previewText(g: GameState, me: Seat, n: Names): string {
  const p = preview.value;
  if (!p) return 'Tap a square, then tap your tiles to spell a word.';
  if (!p.ok) {
    return describeError(p.error, undefined, {
      partner: n[partnerOf(me)],
      length: 0,
    });
  }
  const [main, ...cross] = p.words;
  if (!main) return '';
  const secret = secretFor(g.puzzle, partnerOf(me)).word;
  const colors = colorPlay(main.word, main.placed, secret);
  const also = cross.length > 0 ? ` Also makes ${cross.map((w) => upper(w.word)).join(', ')}.` : '';
  return `${upper(main.word)}, ${playDirection(draft.value)}: ${tally(colors)}.${also}`;
}

function HintActions() {
  const { direction, pending } = draft.value;
  return (
    <div class="actions">
      <button
        type="button"
        class="button button--quiet direction"
        aria-describedby="direction-help"
        onClick={toggleDirection}
      >
        <span aria-hidden="true">{direction === 'across' ? '→' : '↓'}</span>{' '}
        {direction === 'across' ? 'Across' : 'Down'}
      </button>
      <span id="direction-help" class="visually-hidden">
        Switches typing between across and down
      </span>
      <button
        type="button"
        class="button button--quiet"
        disabled={pending.length === 0}
        onClick={clearDraft}
      >
        Clear
      </button>
      <button
        type="button"
        class="button button--primary"
        aria-describedby="hint-status"
        disabled={busy.value}
        onClick={() => void playHint()}
      >
        Play word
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
