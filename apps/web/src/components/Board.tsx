import {
  GRID_SIZE,
  cellOf,
  colorPlay,
  partnerOf,
  secretFor,
  tileAt,
  type Cell,
  type GameState,
  type Seat,
  type TileColor,
} from '@two-down/game';
import { useEffect, useRef } from 'preact/hooks';
import * as compose from '../lib/compose';
import { describeSquare, type Names } from '../lib/describe';
import {
  draft,
  eraseLetter,
  moveCursor,
  placeLetter,
  playHint,
  preview,
  tapSquare,
  toggleDirection,
} from '../store';
import { STATE_OF, Tile } from '../Tile';

const INDEXES = Array.from({ length: GRID_SIZE }, (_, i) => i);
const key = ({ row, col }: Cell) => `${row},${col}`;

/** Colors the pending tiles would get, for the player who knows the word they're cluing. */
function previewColors(game: GameState, viewer: Seat): Map<string, TileColor> {
  const colors = new Map<string, TileColor>();
  const p = preview.value;
  const main = p?.ok ? p.words[0] : undefined;
  if (!main) return colors;
  const secret = secretFor(game.puzzle, partnerOf(viewer)).word;
  colorPlay(main.word, main.placed, secret).forEach((color, n) => {
    colors.set(key(cellOf(main, main.placed[n] ?? 0)), color);
  });
  return colors;
}

function onKeyDown(event: KeyboardEvent) {
  if (event.metaKey || event.ctrlKey || event.altKey) return;
  const { key } = event;
  if (/^[a-z]$/i.test(key)) placeLetter(key, { say: 'letter' });
  else if (key === 'Backspace' || key === 'Delete') eraseLetter();
  else if (key === ' ') toggleDirection();
  else if (key === 'ArrowRight') moveCursor('across', 1);
  else if (key === 'ArrowLeft') moveCursor('across', -1);
  else if (key === 'ArrowDown') moveCursor('down', 1);
  else if (key === 'ArrowUp') moveCursor('down', -1);
  else if (key === 'Enter') void playHint();
  else return;
  event.preventDefault();
}

/**
 * The 11 by 11 board as an ARIA grid: one tab stop, arrow keys inside it, and
 * typing places tiles from the hand, like the NYT Crossword.
 */
export function Board({ game, viewer, names }: { game: GameState; viewer: Seat; names: Names }) {
  const gridRef = useRef<HTMLDivElement>(null);
  const { pending, cursor, direction } = draft.value;
  const colors = previewColors(game, viewer);

  // Focus follows the cursor, but only while focus is already on the board.
  useEffect(() => {
    const grid = gridRef.current;
    if (!grid?.contains(document.activeElement)) return;
    grid.querySelector<HTMLElement>('[tabindex="0"]')?.focus();
  }, [cursor.row, cursor.col]);

  const by = (seat: Seat) => (seat === viewer ? 'you' : names[seat]);

  return (
    <div
      ref={gridRef}
      role="grid"
      aria-label="Board"
      aria-describedby="board-help"
      class={`board board--${direction}`}
    >
      {INDEXES.map((row) => (
        <div role="row" class="board-row" key={row}>
          {INDEXES.map((col) => {
            const cell = { row, col };
            const played = tileAt(game.board, row, col);
            const draftTile = compose.pendingAt(pending, cell);
            const isCursor = compose.sameCell(cursor, cell);
            const onLine = direction === 'across' ? row === cursor.row : col === cursor.col;
            const classes = ['board-cell'];
            if (onLine) classes.push('board-cell--line');
            if (isCursor) classes.push('board-cell--cursor');
            const previewColor = colors.get(key(cell));
            return (
              <div
                key={col}
                role="gridcell"
                tabIndex={isCursor ? 0 : -1}
                aria-selected={isCursor}
                aria-label={describeSquare({
                  cell,
                  played: played
                    ? { letter: played.letter, color: played.color, by: by(played.seat) }
                    : undefined,
                  pending: draftTile?.letter,
                })}
                class={classes.join(' ')}
                onClick={() => {
                  tapSquare(cell);
                }}
                onKeyDown={onKeyDown}
              >
                {played && (
                  <Tile letter={played.letter} state={STATE_OF[played.color]} seat={played.seat} />
                )}
                {draftTile && (
                  <Tile
                    letter={draftTile.letter}
                    state={previewColor ? STATE_OF[previewColor] : undefined}
                    seat={viewer}
                    pending
                  />
                )}
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}

/** The finished board, as a picture. The turn list beside it says the same in words. */
export function FinalBoard({ game }: { game: GameState }) {
  return (
    <div class="board board--final" aria-hidden="true">
      {INDEXES.map((row) => (
        <div class="board-row" key={row}>
          {INDEXES.map((col) => {
            const played = tileAt(game.board, row, col);
            return (
              <div key={col} class="board-cell">
                {played && (
                  <Tile letter={played.letter} state={STATE_OF[played.color]} seat={played.seat} />
                )}
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}
