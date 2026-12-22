import { useRef } from 'preact/hooks';
import { HowToPlay } from './HowToPlay';

/** "How to play", and the sheet it opens. */
export function HowToButton({ length }: { length: number }) {
  const sheet = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button
        type="button"
        class="home-howto"
        onClick={() => {
          sheet.current?.showModal();
        }}
      >
        <span class="home-howto-mark" aria-hidden="true">
          ?
        </span>
        How to play
      </button>
      <HowToPlay dialogRef={sheet} length={length} />
    </>
  );
}
