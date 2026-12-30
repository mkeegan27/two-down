import type { PlayerView, Seat, TileColor } from '@two-down/game';
import type { ComponentChildren, RefObject } from 'preact';
import { useLayoutEffect, useRef } from 'preact/hooks';
import {
  allStill,
  boardChanging,
  comeAcross,
  holdKeys,
  land,
  liftUp,
  playedHere,
  reducedMotion,
  settleBoard,
  slam,
  solveAcross,
  waitToBeSeen,
} from '../lib/motion';
import { describeKnowledge, describeRow, upper } from '../lib/describe';
import type { Clue, Knowledge } from '../lib/knowledge';
import { STATE_OF } from '../lib/tile-state';
import { Tile } from '@two-down/ui';

export interface PanelInput {
  /** The letters typed so far. */
  word: string;
  /**
   * Their colors, where the player may see them: all of a hint being spelled,
   * and only the letters of a guess that sit where the hints have pinned them.
   */
  colors?: readonly (TileColor | undefined)[] | undefined;
  /** How many slots to draw; for an open-ended row, the most letters it takes. */
  slots: number;
  /** A hint can be any length, so its row draws no fixed slots. */
  open?: boolean;
  /** The button's accessible name. */
  label: string;
  active: boolean;
  /** Whether it's this player's turn, so the row should be in view while it's active. */
  ready?: boolean;
  onActivate: () => void;
}

/**
 * When a move changes the board, moves everything to its new place instead of
 * jumping there. This player's own tiles go from the row they typed them in
 * to the row they were played to.
 */
export function useBoardMotion(v: PlayerView | null): void {
  useLayoutEffect(() => {
    if (!boardChanging()) return;
    const last = v?.turns.at(-1);
    let row = null;
    if (playedHere() && last && last.seat === v?.seat && last.kind !== 'pass') {
      if (last.kind === 'hint') row = lastRow('theirs', '.word-row--clue:not(.word-row--miss)');
      else row = lastRow('mine', last.correct ? '.word-row' : '.word-row--miss');
    }
    // The last guess of the game goes straight on to the celebration.
    const solved = playedHere() && last?.kind === 'guess' && last.correct;
    settleBoard(row, solved && v?.status !== 'won');
    waitToBeSeen();
  });
}

/** The tiles of the last row like `rows` in a panel. */
function lastRow(panel: 'mine' | 'theirs', rows: string): HTMLElement | null {
  const all = document.querySelectorAll<HTMLElement>(
    `[aria-labelledby="${panel}-title"] ${rows} .word-cells`,
  );
  return all[all.length - 1] ?? null;
}

/**
 * One word on the turn screen: what's known about it, the hints played for
 * it, and a row of tile slots to type into. Every row shares the same columns,
 * so a hint's 2nd letter sits right under the word's 2nd letter.
 *
 * The tiles are decorative; each row carries a sentence for screen readers.
 */
export function WordPanel({
  id,
  title,
  owner,
  giver,
  length,
  facts,
  intro,
  ghost,
  solved,
  clues,
  cluesLabel,
  cluesBelow = false,
  misses = [],
  coming = 0,
  guesser,
  note,
  input,
  size,
  fresh = 0,
  before,
  onHome = false,
  ending = false,
}: {
  id: string;
  title: ComponentChildren;
  /** Whose word it is, for the seat dot by the title. */
  owner: Seat;
  /** Who plays the hints for it, for the dot by each hint. */
  giver: Seat;
  length: number;
  facts: Knowledge;
  /** Said before the known letters, e.g. "Maya's word is HARVEST. Maya knows:". */
  intro?: string;
  /** The word itself, shown faintly in the unknown slots, for the one cluing it. */
  ghost?: string | undefined;
  /** The word, once solved. */
  solved?: string | undefined;
  clues: readonly Clue[];
  /** The hint list's name, e.g. "Hints from Maya". */
  cluesLabel: string;
  /** Whether the page lists the hints itself, somewhere under the panel. */
  cluesBelow?: boolean;
  misses?: readonly string[];
  /**
   * How many blocks the partner has down for this word right now (two phones):
   * a hint under the hints on this player's own word, a guess under the misses on theirs.
   */
  coming?: number;
  /** Who made those misses, when it isn't this player. */
  guesser?: string | undefined;
  /** A short line under the missed guesses. */
  note?: string | undefined;
  input?: PanelInput | null | undefined;
  size: 'big' | 'small';
  /** How many of the last hints are new to this player, to set down. */
  fresh?: number;
  /** What was known before those, so letters they placed can lift into place. */
  before?: Knowledge | undefined;
  /** Whether the start screen shows this word too, so its letters travel between the two. */
  onHome?: boolean;
  /** Whether both words are solved, so the celebration is next. */
  ending?: boolean;
}) {
  const firstFresh = clues.length - fresh;
  // New hints are set down block by block, a row at a time; then each letter
  // they pin lifts out of its hint and slides up into the word.
  const ROW_MS = 450;
  // How long one screen takes to become the next (`::view-transition-group` in game.css).
  const OPENING_MS = 360;
  // From 3 letters placed, a hint lands as one, the harder the more there are.
  const placed =
    fresh === 1 && before && !cluesBelow
      ? facts.known.filter((l, i) => l && !before.known[i]).length
      : 0;
  const heavy = placed >= 3;
  const dropDelay = (row: number, col: number) => `${(row - firstFresh) * ROW_MS + col * 60}ms`;
  const pinnedBy = (col: number) =>
    clues.findIndex((c, k) => k >= firstFresh && c.colors[col] === 'green');
  // A letter newly in the word, spot unknown: the first new hint tile that showed it.
  const foundAt = (letter: string, color: 'yellow' | 'grey'): [number, number] | undefined => {
    for (let k = firstFresh; k < clues.length; k++) {
      const clue = clues[k];
      const col = clue
        ? Array.from(clue.word).findIndex((l, n) => l === letter && clue.colors[n] === color)
        : -1;
      if (col >= 0) return [k, col];
    }
    return undefined;
  };
  const panelRef = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    if (fresh === 0 || !panelRef.current) return;
    if (cluesBelow) {
      // Its row goes there from the rack, and then the letters rise.
      liftUp(panelRef.current, 360, { hints: panelRef.current.closest('main') ?? undefined });
      return;
    }
    const row = panelRef.current.querySelectorAll('[data-row] .word-cells')[clues.length - 1];
    // Played while you watch (two phones): it comes over from your partner instead.
    const watching = boardChanging();
    let down = fresh * ROW_MS;
    // On a screen that's just opening, it waits for the last one to be gone.
    if (heavy) down = slam(row, placed, watching ? 0 : OPENING_MS);
    else if (watching) down = comeAcross(row);
    if (watching || heavy) holdKeys(down);
    liftUp(panelRef.current, down, { thrown: heavy });
  }, [clues.length, fresh, cluesBelow, placed, heavy]);
  // A wrong guess made while you watch comes over too.
  const missesRef = useRef(misses.length);
  useLayoutEffect(() => {
    const was = missesRef.current;
    missesRef.current = misses.length;
    // This player's own goes there from the row it was typed in (`useBoardMotion`).
    if (misses.length <= was || !panelRef.current || playedHere()) return;
    const rows = panelRef.current.querySelectorAll('.word-row--miss .word-cells');
    comeAcross(rows[misses.length - 1], { wrong: true });
  }, [misses.length]);
  // Solved while you watch (two phones): the guess comes over and fills the word in. The
  // game's last one is quicker, as the celebration is about to start.
  const wordRef = useRef<HTMLSpanElement>(null);
  const solvedRef = useRef(solved);
  useLayoutEffect(() => {
    const was = solvedRef.current;
    solvedRef.current = solved;
    if (!solved || was || playedHere()) return;
    solveAcross(wordRef.current, (i) => (facts.known[i] ? 'pinned' : 'slot'), ending);
  }, [solved, ending, facts.known]);
  /** The hints this panel lists itself. */
  const rows = cluesBelow ? [] : clues;
  const cols = Math.max(
    length,
    coming,
    ...rows.map((c) => c.word.length),
    input ? inputCells(input) : 0,
  );
  // Where the row will be once it's played, so the blocks turn into it on the spot.
  const comingRow = coming > 0 && (
    <li key="coming" class="word-row word-row--clue word-row--coming" aria-hidden="true">
      {id === 'mine' && <span class={`gutter-dot gutter-dot--${giver}`} />}
      <span class="word-cells" data-jumps data-coming>
        {Array.from({ length: coming }, (_, i) => (
          <Tile key={i} letter="" variant="input" />
        ))}
      </span>
    </li>
  );
  return (
    <section
      ref={panelRef}
      class={`word-panel word-panel--${size}`}
      data-table
      data-glides
      aria-labelledby={`${id}-title`}
      style={{ '--cols': cols }}
    >
      <div class="word-panel-head">
        <h2 id={`${id}-title`} class={`word-panel-title seat-mark seat-mark--${owner}`}>
          {title}
        </h2>
        {!solved && (
          <Chips
            facts={facts}
            found={(l, kind) => {
              if (fresh === 0 || !before) return undefined;
              const old = kind === 'present' ? before.elsewhere : before.absent;
              return old.includes(l)
                ? undefined
                : foundAt(l, kind === 'present' ? 'yellow' : 'grey');
            }}
          />
        )}
      </div>

      <div class="word-row">
        <span class="visually-hidden">
          {solved
            ? `Solved: ${upper(solved)}.`
            : `${intro ? `${intro} ` : ''}${describeKnowledge(facts)}`}
        </span>
        <span class="word-cells" aria-hidden="true" data-jumps ref={wordRef}>
          {Array.from({ length }, (_, i) => {
            const spot = fresh === 0 && onHome ? `mine-${i}` : undefined;
            if (solved) {
              return (
                <Tile
                  key={i}
                  letter={solved[i] ?? ''}
                  state="right"
                  data-leaves={spot}
                  data-arrives={spot}
                />
              );
            }
            const letter = facts.known[i];
            if (letter) {
              const risen = fresh > 0 && before && !before.known[i];
              return risen ? (
                <Tile key={i} letter={letter} state="right" data-from={pinnedBy(i)} />
              ) : (
                <Tile
                  key={i}
                  letter={letter}
                  state="right"
                  data-leaves={spot}
                  data-arrives={spot}
                />
              );
            }
            const faint = ghost?.[i];
            return faint ? (
              <Tile key={i} letter={faint} variant="ghost" />
            ) : (
              <Tile key={i} letter="" variant="empty" />
            );
          })}
        </span>
      </div>

      {!solved && (rows.length > 0 || misses.length > 0 || coming > 0) && (
        <ol
          class="clue-rows"
          aria-label={cluesLabel}
          // Blocks with no letters say nothing to a screen reader.
          aria-hidden={clues.length + misses.length === 0}
        >
          {rows.map((clue, i) => (
            <li key={i} class="word-row word-row--clue" data-row={i}>
              <span class={`gutter-dot gutter-dot--${giver}`} aria-hidden="true" />
              <span class="word-cells" aria-hidden="true" data-jumps>
                {Array.from(clue.word).map((letter, n) =>
                  i >= firstFresh ? (
                    <Tile
                      key={n}
                      letter={letter}
                      state={STATE_OF[clue.colors[n] ?? 'grey']}
                      delay={heavy ? undefined : dropDelay(i, n)}
                    />
                  ) : (
                    <Tile
                      key={n}
                      letter={letter}
                      state={STATE_OF[clue.colors[n] ?? 'grey']}
                      // A first hint comes here from the screen it was sent on.
                      data-arrives={
                        id === 'theirs' && i === clues.length - 1 ? `played-${n}` : undefined
                      }
                    />
                  ),
                )}
              </span>
              <span class="visually-hidden">{describeRow(clue.word, clue.colors)}</span>
            </li>
          ))}
          {id === 'mine' && comingRow}
          {misses.map((word, i) => (
            <li key={`miss-${i}`} class="word-row word-row--clue word-row--miss">
              <span class="word-cells" aria-hidden="true" data-jumps>
                {Array.from(word).map((letter, n) => (
                  <Tile key={n} letter={letter} variant="empty" />
                ))}
              </span>
              <span class="visually-hidden">
                {guesser ? `${guesser} guessed` : 'Guessed'} {upper(word)}. Not it.
              </span>
            </li>
          ))}
          {id === 'theirs' && comingRow}
        </ol>
      )}

      {!solved && note && <p class="word-note">{note}</p>}

      {!solved && input && <InputRow input={input} />}
    </section>
  );
}

/** Letters known to be in the word but not where, then the ones ruled out. */
function Chips({
  facts,
  found,
}: {
  facts: Knowledge;
  /** For a letter a new hint just showed: the hint row and column it lifts out of. */
  found: (letter: string, kind: 'present' | 'absent') => [number, number] | undefined;
}) {
  if (facts.elsewhere.length === 0 && facts.absent.length === 0) return null;
  return (
    <span class="chips" aria-hidden="true" data-jumps="hit">
      {facts.elsewhere.map((l) => {
        const from = found(l, 'present');
        return (
          <Tile
            key={l}
            letter={l}
            state="present"
            small
            data-from={from?.[0]}
            data-col={from?.[1]}
          />
        );
      })}
      {facts.absent.length > 0 && <span class="chips-gap" />}
      {facts.absent.map((l) => {
        const from = found(l, 'absent');
        return (
          <Tile
            key={l}
            letter={l}
            state="absent"
            small
            data-from={from?.[0]}
            data-col={from?.[1]}
          />
        );
      })}
    </span>
  );
}

/**
 * Scrolls the page just far enough that `row` is in view, above the keys stuck to the bottom.
 * On a page too short for that, the keys are beside the words instead (sideways.css).
 * With `glide`, it moves there smoothly.
 */
function showAboveKeys(row: HTMLElement, glide = false) {
  const keys = document.querySelector('.controls');
  if (!keys) return;
  const { top, bottom, right } = row.getBoundingClientRect();
  const over = keys.getBoundingClientRect();
  // Beside them, the row's ledge needs room above the screen's edge too.
  const hidden = over.left >= right ? bottom + 16 - window.innerHeight : bottom + 8 - over.top;
  const by = hidden > 0 ? hidden : Math.min(0, top - 8);
  if (by === 0) return;
  window.scrollBy({ top: by, behavior: glide && !reducedMotion() ? 'smooth' : 'instant' });
}

/**
 * Brings the row the keys type into up from behind them: at once when the player
 * switches to it, and when their turn starts, after any new hint has been set down.
 */
function useRowInView(
  rowRef: RefObject<HTMLElement | null>,
  { active, ready = false }: PanelInput,
): void {
  const wasActiveRef = useRef(active);
  useLayoutEffect(() => {
    const switched = active && !wasActiveRef.current && !boardChanging();
    wasActiveRef.current = active;
    if (!active || !rowRef.current) return;
    if (switched) {
      showAboveKeys(rowRef.current, true);
      return;
    }
    if (!ready) return;
    let current = true;
    const show = async () => {
      // A screen that has just opened puts the page where it starts first.
      await Promise.resolve();
      const y = window.scrollY;
      await allStill();
      // A player who has scrolled meanwhile is looking at something else.
      const moved = !reducedMotion() && window.scrollY !== y;
      if (current && !moved && rowRef.current) showAboveKeys(rowRef.current, true);
    };
    void show();
    return () => {
      current = false;
    };
  }, [rowRef, active, ready]);

  // Turning or unfolding the phone lays the page out again, which can leave the row out of sight.
  // Only a new width counts: the browser's bars change the height while the player scrolls.
  useLayoutEffect(() => {
    if (!active) return;
    let width = window.innerWidth;
    const onResize = () => {
      if (window.innerWidth === width) return;
      width = window.innerWidth;
      if (rowRef.current) showAboveKeys(rowRef.current);
    };
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
    };
  }, [rowRef, active]);
}

/**
 * How many cells an input row draws. An open-ended row shows only its letters,
 * plus the next slot while the keys are typing into it.
 */
function inputCells({ word, slots, active, open }: PanelInput) {
  return open ? Math.min(slots, word.length + (active ? 1 : 0)) : Math.max(slots, word.length);
}

/**
 * Tile slots to type into, or for a hint, which can be any length, a rack
 * the letters stand on. Tapping or tabbing to it points the keyboard at
 * this word; the letters come from the keys below, or a hardware keyboard.
 */
function InputRow({ input }: { input: PanelInput }) {
  const { word, colors, active } = input;
  const open = input.open === true;
  const total = inputCells(input);
  const cellsRef = useRef<HTMLSpanElement>(null);
  const lengthRef = useRef(word.length);
  useRowInView(cellsRef, input);
  // A letter just placed flies in from its key.
  useLayoutEffect(() => {
    const grew = word.length > lengthRef.current;
    lengthRef.current = word.length;
    const cells = cellsRef.current;
    // Played or cleared: let go of the straightened look before new letters come.
    if (word.length === 0)
      for (const a of cells?.getAnimations({ subtree: true }) ?? []) a.cancel();
    const tile = cells?.children[word.length - 1];
    // A long screen can leave the row under the keys: bring it up to be seen.
    if (grew && cells) showAboveKeys(cells);
    if (grew && tile instanceof HTMLElement) land(tile);
  }, [word]);
  return (
    <button
      type="button"
      class={`word-row word-input${open ? ' word-input--open' : ''}`}
      data-line
      data-glides
      aria-label={input.label}
      aria-pressed={active}
      onClick={input.onActivate}
      onFocus={input.onActivate}
    >
      <span
        class="word-cells"
        aria-hidden="true"
        data-jumps
        data-typing={active || undefined}
        ref={cellsRef}
      >
        {Array.from({ length: total }, (_, i) => {
          const letter = word[i];
          if (letter) {
            const color = colors?.[i];
            return color ? (
              <Tile
                key={i}
                letter={letter}
                state={STATE_OF[color]}
                pending
                data-leaves={`played-${i}`}
              />
            ) : (
              <Tile key={i} letter={letter} variant="input" data-leaves={`played-${i}`} />
            );
          }
          return (
            <Tile
              key={i}
              letter=""
              variant={active ? (i === word.length ? 'cursor' : 'open') : 'empty'}
            />
          );
        })}
      </span>
    </button>
  );
}
