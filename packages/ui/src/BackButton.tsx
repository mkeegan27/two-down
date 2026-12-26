import { useEffect, useRef } from 'preact/hooks';

/**
 * The way back, as a small block in the top left corner: the same spot on
 * every screen that has one, level with the ⋯ menu on the others. Its bar
 * says `data-scrolled` once the page has moved, for a game that pins it.
 */
export function BackButton({ onClick }: { onClick: () => void }) {
  const bar = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const mark = () => bar.current?.toggleAttribute('data-scrolled', window.scrollY > 0);
    mark();
    window.addEventListener('scroll', mark, { passive: true });
    return () => {
      window.removeEventListener('scroll', mark);
    };
  }, []);
  return (
    <div ref={bar} class="screen-bar">
      <button type="button" class="back" aria-label="Back" onClick={onClick}>
        <span class="back-block">
          <svg
            aria-hidden="true"
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2.5"
            stroke-linecap="round"
            stroke-linejoin="round"
          >
            <path d="M19 12H5M11 6l-6 6 6 6" />
          </svg>
        </span>
      </button>
    </div>
  );
}
