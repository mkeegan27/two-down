import { colorWord, partnerOf } from '@two-down/game';
import { BackButton } from '@two-down/ui';
import { GiveUp } from '../components/GiveUp';
import { Keyboard, ShuffleButton } from '../components/Keys';
import { NotifyBell } from '../components/Notify';
import { TileRow } from '../components/TileRow';
import { WaitingButton } from '../components/WaitingButton';
import { WordPanel } from '../components/WordPanel';
import { draftWord } from '../lib/compose';
import { describeRow, upper } from '../lib/describe';
import { useFocusOnMount } from '../lib/focus';
import { knowledge } from '../lib/knowledge';
import { useTyping } from '../lib/typing';
import {
  backToInvite,
  busy,
  connection,
  draft,
  leaveGame,
  myTurn,
  names,
  notice,
  playMode,
  practicing,
  revealAsk,
  setMode,
  submitMode,
  view,
} from '../store';

const NO_LETTERS = new Map<string, never>();

/**
 * An invited friend's first turn, with one thing to do, like the solo round:
 * give their partner a hint. The hint they were given stays on top, but there's
 * no guessing yet, since one hint is rarely enough. With an invite, they play it
 * before joining, and give their name when they send it. Once it's played, the
 * turn screen takes over with both words.
 */
export function FirstTurn() {
  const headingRef = useFocusOnMount<HTMLHeadingElement>();
  useTyping();
  const v = view.value;
  if (!v) return null;
  const joining = playMode.value === 'opening';
  const them = partnerOf(v.seat);
  const partner = names.value[them];
  const theirs = v.words[them] ?? '';
  const waiting = !myTurn.value;
  const given = v.turns.findLast((t) => t.kind === 'hint');
  const hint = draftWord(draft.value);
  const colors = colorWord(hint, theirs);

  return (
    <main class="screen turn solo">
      <BackButton onClick={joining ? backToInvite : leaveGame} />
      {given && (
        <div class="given-hint">
          <p class={`word-panel-title seat-mark seat-mark--${them}`} aria-hidden="true">
            {partner}’s hint for you
          </p>
          <TileRow
            word={given.word}
            colors={given.colors}
            label={`${partner}’s hint for you`}
            travels="given"
          />
        </div>
      )}
      <h1 ref={headingRef} tabIndex={-1} class="screen-title">
        {given
          ? `Now give ${partner} a hint`
          : waiting
            ? `${partner} goes first`
            : `You go first. Give ${partner} a hint`}
      </h1>
      <p class="muted">
        You can see {partner}’s word, and {partner} can’t.{' '}
        {waiting ? 'Spell a hint while you wait.' : 'Spell something that helps.'}
      </p>
      <WordPanel
        id="theirs"
        title={`${partner}’s word`}
        owner={them}
        giver={v.seat}
        size="small"
        length={theirs.length}
        facts={knowledge(theirs.length, [])}
        intro={`${partner}’s word is ${upper(theirs)}. ${partner} knows:`}
        ghost={theirs}
        clues={[]}
        cluesLabel={`Hints you gave ${partner}`}
        input={{
          word: hint,
          colors,
          slots: v.hand.length,
          open: true,
          active: true,
          label: hint ? `Hint for ${partner}: ${describeRow(hint, colors)}` : `Hint for ${partner}`,
          onActivate: () => {
            setMode('hint');
          },
        }}
      />

      <div class="controls">
        {revealAsk.value === them && <GiveUp />}
        {notice.value ? (
          <p class="notice" role="alert">
            {notice.value}
          </p>
        ) : (
          !joining &&
          connection.value !== 'open' && (
            <p class="notice notice--quiet late" role="status">
              Connecting…
            </p>
          )
        )}
        <Keyboard hinting hand={v.hand} letters={NO_LETTERS} />
        <div class="controls-actions">
          <ShuffleButton />
          {waiting && !practicing.value && <NotifyBell partner={partner} />}
          {waiting ? (
            <WaitingButton partner={partner} />
          ) : (
            <button
              type="button"
              class="button button--primary controls-go"
              disabled={busy.value}
              onClick={submitMode}
            >
              {hint ? `Play ${upper(hint)}` : 'Play hint'}
            </button>
          )}
        </div>
      </div>
    </main>
  );
}
