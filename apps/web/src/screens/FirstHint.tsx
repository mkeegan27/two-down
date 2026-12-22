import { colorWord } from '@two-down/game';
import { Keyboard, ShuffleButton } from '../components/Keys';
import { WordPanel } from '../components/WordPanel';
import { draftWord } from '../lib/compose';
import { describeRow, upper } from '../lib/describe';
import { useFocusOnMount } from '../lib/focus';
import { knowledge } from '../lib/knowledge';
import { useTyping } from '../lib/typing';
import { busy, draft, goToStart, justSendLink, notice, setMode, submitMode, view } from '../store';

const NO_LETTERS = new Map<string, never>();

/**
 * Starting a game with a friend: your first move, before they're even here.
 * Spell a hint for their word, and it goes out with the invite.
 */
export function FirstHintScreen() {
  const headingRef = useFocusOnMount<HTMLHeadingElement>();
  useTyping();
  const v = view.value;
  if (!v) return null;
  const theirs = v.words[2] ?? '';
  const hint = draftWord(draft.value);
  const colors = colorWord(hint, theirs);

  return (
    <main class="screen turn solo">
      <button type="button" class="button button--text back" onClick={goToStart}>
        Back
      </button>
      <h1 ref={headingRef} tabIndex={-1} class="screen-title">
        Start with a hint
      </h1>
      <p class="muted">
        Spell any word from these tiles. It lights up against your friend’s secret word.
      </p>
      <WordPanel
        id="theirs"
        title="Their word"
        owner={2}
        giver={1}
        size="small"
        length={theirs.length}
        facts={knowledge(theirs.length, [])}
        intro={`Their word is ${upper(theirs)}. They know:`}
        ghost={theirs}
        clues={[]}
        cluesLabel="Your hints"
        input={{
          word: hint,
          colors,
          slots: v.hand.length,
          open: true,
          active: true,
          label: hint ? `Your hint: ${describeRow(hint, colors)}` : 'Your hint',
          onActivate: () => {
            setMode('hint');
          },
        }}
      />
      <div class="controls">
        {notice.value && (
          <p class="notice" role="alert">
            {notice.value}
          </p>
        )}
        <Keyboard hinting hand={v.hand} letters={NO_LETTERS} />
        <div class="controls-actions">
          <ShuffleButton />
          <button
            type="button"
            class="button button--primary controls-go"
            disabled={busy.value}
            onClick={submitMode}
          >
            {hint ? `Play ${upper(hint)}` : 'Play hint'}
          </button>
        </div>
        <button type="button" class="button button--text" onClick={justSendLink}>
          Just send a link
        </button>
      </div>
    </main>
  );
}
