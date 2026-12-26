import { useState } from 'preact/hooks';
import { HowToPlay } from './HowToPlay';
import { ShelfButton } from './ShelfButton';

/** "How to play", and the sheet it opens. */
export function HowToButton({
  shelf = false,
}: {
  /** As a block on the start screen's shelf, not a link. */
  shelf?: boolean;
}) {
  const [shown, setShown] = useState(false);
  const open = () => {
    setShown(true);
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
      {shown && (
        <HowToPlay
          onClose={() => {
            setShown(false);
          }}
        />
      )}
    </>
  );
}
