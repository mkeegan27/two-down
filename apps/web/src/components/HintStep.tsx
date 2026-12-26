import { colorWord, partnerOf, type Turn } from '@two-down/game';
import { BackButton } from '@two-down/ui';
import type { ComponentChildren } from 'preact';
import { draftWord } from '../lib/compose';
import { describeRow, upper } from '../lib/describe';
import { useFocusOnMount, useKeepFocus } from '../lib/focus';
import { knowledge } from '../lib/knowledge';
import { useTyping } from '../lib/typing';
import {
  draft,
  myTurn,
  names,
  notice,
  practicing,
  reconnecting,
  revealAsk,
  setMode,
  submitMode,
  view,
} from '../store';
import { GiveUp } from './GiveUp';
import { GoButton, ReconnectingButton } from './GoButton';
import { Keyboard, ShuffleButton } from './Keys';
import { NotifyBell } from './Notify';
import { WaitingButton } from './WaitingButton';
import { WordPanel } from './WordPanel';

const NO_LETTERS = new Map<string, never>();

/**
 * A guided turn with one thing to do: give the partner a hint. Their word is
 * up, with any hints they've had, and there's nothing to guess. `children` go
 * above the heading.
 */
export function HintStep({
  title,
  line,
  onBack,
  children,
}: {
  title: string;
  line: string;
  onBack: () => void;
  children?: ComponentChildren;
}) {
  const headingRef = useFocusOnMount<HTMLHeadingElement>();
  useKeepFocus(headingRef);
  useTyping();
  const v = view.value;
  if (!v) return null;
  const them = partnerOf(v.seat);
  const partner = names.value[them];
  const theirs = v.words[them] ?? '';
  const waiting = !myTurn.value;
  const hint = draftWord(draft.value);
  const colors = colorWord(hint, theirs);
  const given = v.turns.filter(
    (t): t is Extract<Turn, { kind: 'hint' }> => t.kind === 'hint' && t.seat === v.seat,
  );
  const misses = v.turns.flatMap((t) =>
    t.kind === 'guess' && t.seat === them && !t.correct ? [t.guess] : [],
  );

  return (
    <main class="screen turn solo">
      <BackButton onClick={onBack} />
      {children}
      <h1 ref={headingRef} tabIndex={-1} class="screen-title">
        {title}
      </h1>
      <p class="muted">{line}</p>
      <WordPanel
        id="theirs"
        title={`${partner}’s word`}
        owner={them}
        giver={v.seat}
        size="small"
        length={theirs.length}
        facts={knowledge(theirs.length, given)}
        intro={`${partner}’s word is ${upper(theirs)}. ${partner} knows:`}
        ghost={theirs}
        clues={given}
        cluesLabel={`Hints you gave ${partner}`}
        misses={misses}
        guesser={partner}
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
        {notice.value && (
          <p class="notice" role="alert">
            {notice.value}
          </p>
        )}
        <Keyboard hinting hand={v.hand} letters={NO_LETTERS} />
        <div class="controls-actions">
          <ShuffleButton />
          {waiting && !practicing.value && <NotifyBell partner={partner} />}
          {reconnecting.value ? (
            <ReconnectingButton />
          ) : waiting ? (
            <WaitingButton partner={partner} />
          ) : (
            <GoButton
              class="button button--primary controls-go"
              doing="Checking"
              only
              onClick={submitMode}
            >
              {hint ? `Play ${upper(hint)}` : 'Play hint'}
            </GoButton>
          )}
        </div>
      </div>
    </main>
  );
}
