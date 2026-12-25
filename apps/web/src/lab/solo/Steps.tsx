import { Tile } from '@two-down/ui';
import { describeRow } from '../../lib/describe';
import { STATE_OF } from '../../lib/tile-state';
import { number } from './Count';
import { possibleWords, type Step } from './rules';

/** The hints given so far, each with how far it brought the count down. */
export function Steps({ steps }: { steps: readonly Step[] }) {
  return (
    <ol class="hint-steps" aria-label="Your hints">
      {steps.map(({ hint, colors, left }, i) => {
        const before = (steps[i - 1]?.left ?? possibleWords(left[0]?.length ?? 0)).length;
        return (
          <li key={hint} class="hint-step" data-row={i}>
            <span class="step-tiles" aria-hidden="true">
              {Array.from(hint, (letter, n) => (
                <Tile
                  key={n}
                  letter={letter}
                  state={STATE_OF[colors[n] ?? 'grey']}
                  small
                  data-leaves={`step-${i}-${n}`}
                  data-arrives={`step-${i}-${n}`}
                />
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
