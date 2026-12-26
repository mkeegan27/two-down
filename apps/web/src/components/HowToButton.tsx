import { useRef } from 'preact/hooks';
import { HowToPlay } from './HowToPlay';
import { ShelfButton } from './ShelfButton';

/** "How to play", and the sheet it opens. */
export function HowToButton({
  length,
  shelf = false,
}: {
  length: number;
  /** As a block on the start screen's shelf, not a link. */
  shelf?: boolean;
}) {
  const sheet = useRef<HTMLDialogElement>(null);
  const open = () => {
    sheet.current?.showModal();
  };
  return (
    <>
      {shelf ? (
        <ShelfButton icon="?" onClick={open}>
          How to play
        </ShelfButton>
      ) : (
        <button type="button" class="home-howto" onClick={open}>
          How to play
        </button>
      )}
      <HowToPlay dialogRef={sheet} length={length} />
    </>
  );
}
