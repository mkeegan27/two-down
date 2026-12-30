import { colorWord } from '@two-down/game';
import { type PartyRoundView, type PartyView } from '@two-down/game/party';
import { useLayoutEffect } from 'preact/hooks';
import { GuessKeys, Keyboard, ShuffleButton } from '../../components/Keys';
import { TileRow } from '../../components/TileRow';
import { WordPanel } from '../../components/WordPanel';
import { draftWord } from '../../lib/compose';
import { describeRow, upper } from '../../lib/describe';
import { useFocusOnMount } from '../../lib/focus';
import { knowledge } from '../../lib/knowledge';
import { straighten } from '../../lib/motion';
import { useTyping } from '../../lib/typing';
import { announce, busy, draft, guessDraft, notice, view as table } from '../../store';
import { clearTyping, useTable } from '../table';
import { Back } from './Back';
import { refuse, send } from './connection';
import { Scores } from './Scores';
import { capital, describeEnd, describeRefusal, list, nameIn } from './words';

interface Props {
  view: PartyView;
  round: PartyRoundView;
}

/** A to Z is out of sight while spelling a hint, so its keys need no colors. */
const NO_LETTERS = new Map<string, never>();

/** The round that's going, as this player sees it. Each part opens as a screen of its own. */
export function Round({ view, round }: Props) {
  const key = `${view.number} ${view.phase}`;
  const guessing = round.guesser === view.you;
  if (view.phase === 'shown') return <Shown key={key} view={view} round={round} />;
  if (view.phase === 'guess') {
    return guessing ? (
      <Guess key={key} view={view} round={round} />
    ) : (
      <Watch key={key} view={view} round={round} />
    );
  }
  const { word, hand } = round;
  const mayHint = round.hinters.includes(view.you) && round.yours === null;
  return mayHint && word !== null && hand !== null ? (
    <GiveHint key={key} view={view} word={word} hand={hand} round={round} />
  ) : (
    <Waiting key={`${key} waiting`} view={view} round={round} />
  );
}

/** The way out, and which round this is. */
function RoundBar({ view }: { view: PartyView }) {
  return (
    <div class="top-bar party-bar">
      <Back />
      <p class="muted small">
        Round {view.number} of {view.total}
      </p>
    </div>
  );
}

function Notice() {
  return notice.value ? (
    <p class="notice" role="alert">
      {notice.value}
    </p>
  ) : null;
}

/** Spelling a hint, in secret. */
function GiveHint({ view, round, word, hand }: Props & { word: string; hand: string[] }) {
  const headingRef = useFocusOnMount<HTMLHeadingElement>();
  useTable({ word, decoys: spare(hand, word) }, 'hint');
  const name = nameIn(view.players, view.you);
  const hint = draftWord(draft.value);
  const colors = colorWord(hint, word);

  async function play() {
    if (busy.value) return;
    if (hint.length < 3) {
      refuse(describeRefusal('too-short'));
      return;
    }
    await straighten();
    send({ type: 'hint', word: hint });
  }
  useTyping(() => void play());

  return (
    <main class="screen turn">
      <RoundBar view={view} />
      <h1 ref={headingRef} tabIndex={-1} class="turn-title">
        Give {name(round.guesser)} a hint
      </h1>
      <p class="muted small">Shorter hints show first. If yours matches someone’s, both cancel.</p>
      <WordPanel
        id="party"
        title={`${name(round.guesser)}’s word`}
        owner={1}
        giver={2}
        size="big"
        length={word.length}
        facts={knowledge(word.length, [])}
        intro={`The word is ${upper(word)}.`}
        ghost={word}
        clues={[]}
        cluesLabel="Hints"
        input={{
          word: hint,
          colors,
          slots: hand.length,
          open: true,
          active: true,
          label: hint ? `Your hint: ${describeRow(hint, colors)}` : 'Your hint',
          onActivate: () => undefined,
        }}
      />
      <div class="controls">
        <Notice />
        <Keyboard hinting hand={table.value?.hand ?? []} letters={NO_LETTERS} />
        <div class="controls-actions">
          <ShuffleButton />
          <button
            type="button"
            class="button button--primary controls-go"
            disabled={busy.value}
            onClick={() => void play()}
          >
            {hint ? `Send ${upper(hint)}` : 'Spell a hint'}
          </button>
        </div>
      </div>
    </main>
  );
}

/** The decoys: what's left of the tiles once the word is taken out. */
function spare(hand: readonly string[], word: string): string {
  const left = [...hand];
  for (const letter of word) left.splice(left.indexOf(letter), 1);
  return left.join('');
}

/** While hints are still coming in: for the guesser, and anyone who has sent theirs. */
function Waiting({ view, round }: Props) {
  const headingRef = useFocusOnMount<HTMLHeadingElement>();
  const name = nameIn(view.players, view.you);
  const guessing = round.guesser === view.you;
  const waitingOn = round.hinters.filter((id) => !round.sent.includes(id));
  return (
    <main class="screen">
      <RoundBar view={view} />
      <h1 ref={headingRef} tabIndex={-1} class="screen-title">
        {guessing ? 'You’re guessing' : round.yours ? 'Your hint is in' : 'You’re in next round'}
      </h1>
      {round.yours && round.word && (
        <TileRow word={round.yours} colors={colorWord(round.yours, round.word)} label="Your hint" />
      )}
      <p class="lede">
        {guessing
          ? `Everyone else is spelling hints for your ${round.length}-letter word.`
          : `When they’re all in, ${name(round.guesser)} starts guessing.`}
      </p>
      <ul class="party-players" aria-label="Hints">
        {round.hinters.map((id) => (
          <li key={id} class="party-player">
            <span class="party-player-name">{capital(name(id))}</span>
            <span class={round.sent.includes(id) ? 'party-sent' : 'muted'}>
              {round.sent.includes(id) ? 'Sent' : 'Thinking…'}
            </span>
          </li>
        ))}
      </ul>
      <div class="party-go">
        <Notice />
        {round.yours && waitingOn.length > 0 && (
          <Hurry>Go without {list(waitingOn.map(name))}</Hurry>
        )}
        <GuesserAway view={view} round={round} />
      </div>
    </main>
  );
}

function Hurry({ children }: { children: preact.ComponentChildren }) {
  return (
    <button
      type="button"
      class="button"
      disabled={busy.value}
      onClick={() => {
        send({ type: 'hurry' });
      }}
    >
      {children}
    </button>
  );
}

/** A way on when the guesser's phone has gone. */
function GuesserAway({ view, round }: Props) {
  const guesser = view.players.find((p) => p.id === round.guesser);
  return guesser && !guesser.here && guesser.id !== view.you ? (
    <Hurry>{guesser.name} is away. Skip this round</Hurry>
  ) : null;
}

/** "Hint 2 of 4. 2 matched and cancelled out." */
function hintCount({ hints, toCome, cancelled }: PartyRoundView): string {
  const count = `Hint ${hints.length} of ${hints.length + toCome}.`;
  return cancelled > 0 ? `${count} ${cancelled} matched and cancelled out.` : count;
}

function Guess({ view, round }: Props) {
  const headingRef = useFocusOnMount<HTMLHeadingElement>();
  const { length, hints, misses, toCome } = round;
  // The keys only need a word of the right length. The real one never reaches this phone.
  useTable({ word: '?'.repeat(length), decoys: '' }, 'guess');
  const missed = misses.at(-1);
  // A miss clears the row for the next hint.
  useLayoutEffect(() => {
    clearTyping();
    if (missed) announce(`${upper(missed)} isn’t it.`);
  }, [missed]);
  const facts = knowledge(length, hints);
  const typed = guessDraft.value;

  async function play() {
    if (busy.value) return;
    if (typed.length !== length) {
      refuse(`The word has ${length} letters.`);
      return;
    }
    await straighten();
    send({ type: 'guess', word: typed });
  }
  useTyping(() => void play());

  return (
    <main class="screen turn">
      <RoundBar view={view} />
      <h1 ref={headingRef} tabIndex={-1} class="turn-title">
        What’s the word?
      </h1>
      <p class="muted small">
        {hintCount(round)} {toCome > 0 ? 'You get one guess at each.' : 'This is your last guess.'}
      </p>
      <WordPanel
        id="party"
        title="Your word"
        owner={1}
        giver={2}
        size="big"
        length={length}
        facts={facts}
        clues={hints}
        cluesLabel="Hints"
        misses={misses}
        fresh={1}
        input={{
          word: typed,
          colors: Array.from(typed, (letter, i) =>
            facts.known[i] === letter ? ('green' as const) : undefined,
          ),
          slots: length,
          active: true,
          label: typed
            ? `Guess your word: ${upper(typed)}, ${typed.length} of ${length} letters`
            : `Guess your word, ${length} letters`,
          onActivate: () => undefined,
        }}
      />
      <div class="controls">
        <Notice />
        <GuessKeys letters={facts.letters} />
        <div class="controls-actions">
          <button
            type="button"
            class="button"
            disabled={busy.value}
            onClick={() => {
              send({ type: 'pass' });
            }}
          >
            {toCome > 0 ? 'Next hint' : 'Give up'}
          </button>
          <button
            type="button"
            class="button button--primary controls-go"
            disabled={busy.value}
            onClick={() => void play()}
          >
            Guess
          </button>
        </div>
      </div>
    </main>
  );
}

/** Everyone else, watching the guesser work. */
function Watch({ view, round }: Props) {
  const headingRef = useFocusOnMount<HTMLHeadingElement>();
  const name = nameIn(view.players, view.you);
  const { word, hints, misses, length } = round;
  return (
    <main class="screen turn party-watch">
      <RoundBar view={view} />
      <h1 ref={headingRef} tabIndex={-1} class="turn-title">
        {name(round.guesser)} is guessing
      </h1>
      <p class="muted small">{hintCount(round)}</p>
      <WordPanel
        id="party"
        title={`${name(round.guesser)}’s word`}
        owner={1}
        giver={2}
        size="big"
        length={length}
        facts={knowledge(length, hints)}
        intro={word ? `The word is ${upper(word)}.` : ''}
        ghost={word ?? undefined}
        clues={hints}
        cluesLabel="Hints"
        misses={misses}
        guesser={name(round.guesser)}
        fresh={1}
      />
      <p class="party-yours" role="status">
        {yourHint(view, round)}
      </p>
      <GuesserAway view={view} round={round} />
    </main>
  );
}

/** What has become of the hint this player sent. */
function yourHint({ you, players }: PartyView, { yours, hints, clashes }: PartyRoundView): string {
  if (!yours) return '';
  const clash = clashes?.find((c) => c.by.includes(you));
  if (clash) {
    const others = clash.by.filter((id) => id !== you).map(nameIn(players, you));
    return `${capital(list(others))} sent ${upper(yours)} too, so both cancelled.`;
  }
  const at = hints.findIndex((h) => h.word === yours);
  if (at < 0) return `Your ${upper(yours)} is still to come.`;
  return at === hints.length - 1
    ? `Your ${upper(yours)} is up. A point if this does it.`
    : `Your ${upper(yours)} didn’t crack it.`;
}

/** The word, how it went, every hint and the scores. */
function Shown({ view, round }: Props) {
  const headingRef = useFocusOnMount<HTMLHeadingElement>();
  const name = nameIn(view.players, view.you);
  const { title, why } = describeEnd(round, name);
  const showing = round.hints.length - round.toCome;
  const more = view.number < view.total;
  return (
    <main class="screen">
      <RoundBar view={view} />
      <h1 ref={headingRef} tabIndex={-1} class="screen-title">
        {title}
      </h1>
      {round.word && <TileRow word={round.word} label="The word" />}
      <p class="lede">{why}</p>
      {round.sent.length > 0 && (
        <ul class="party-hints" aria-label="Every hint">
          {round.hints.map(({ word, colors, by }, i) => (
            <li key={word} class={i < showing ? 'party-hint' : 'party-hint party-hint--unseen'}>
              <TileRow word={word} colors={colors} label="Hint" />
              <span class="small muted">
                {by !== null && capital(name(by))}
                {i >= showing && ', not needed'}
              </span>
            </li>
          ))}
          {round.clashes?.map(({ word, by }) => (
            <li key={word} class="party-hint">
              <s class="party-clash">{upper(word)}</s>
              <span class="small muted">{capital(list(by.map(name)))} matched</span>
            </li>
          ))}
        </ul>
      )}
      <Scores view={view} title="Scores" />
      <div class="party-go party-go--stuck">
        <Notice />
        <button
          type="button"
          class="button button--primary button--big"
          disabled={busy.value}
          onClick={() => {
            send({ type: 'next' });
          }}
        >
          {more ? 'Next round' : 'Final scores'}
        </button>
      </div>
    </main>
  );
}
