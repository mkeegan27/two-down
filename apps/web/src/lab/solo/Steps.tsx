import { Tile } from '@two-down/ui';
import { describeRow, upper } from '../../lib/describe';
import { STATE_OF } from '../../lib/tile-state';
import { number } from './Count';
import { POSSIBLE, type Step } from './rules';

/** The hints given so far, each with how far it brought the count down. */
export function Steps({ steps, word }: { steps: readonly Step[]; word: string }) {
  return (
    <ol class="steps" aria-label={`Your hints for ${upper(word)}`}>
      {steps.map(({ hint, colors, left }, i) => {
        const before = (steps[i - 1]?.left ?? POSSIBLE).length;
        return (
          <li key={hint} class="step">
            <span class="step-tiles" aria-hidden="true">
              {Array.from(hint, (letter, n) => (
                <Tile key={n} letter={letter} state={STATE_OF[colors[n] ?? 'grey']} small />
              ))}
            </span>
            <span class="visually-hidden">
              {describeRow(hint, colors)} From {number(before)} words to {number(left.length)}.
            </span>
            <span class="step-count" aria-hidden="true">
              <span class="muted small">{number(before)} →</span> {number(left.length)}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
