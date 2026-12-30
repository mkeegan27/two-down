import type { ComponentChildren, RefObject } from 'preact';
import { useEffect } from 'preact/hooks';
import { sheet as sheetUp } from '../lib/history';

const CLOSING = 'sheet--closing';

/**
 * Opens a sheet with focus on the sheet itself. Left to the browser, focus goes
 * to the first control, and an iPhone rings it as though someone had tabbed there.
 */
export function openSheet(sheet: HTMLDialogElement | null): void {
  if (!sheet) return;
  sheetUp.value = {
    shut: (now) => {
      closeSheet(sheet, now);
    },
  };
  sheet.showModal();
  sheet.focus();
  // Opening it focuses its first control for a moment, which scrolls a long sheet down to it.
  sheet.scrollTop = 0;
}

/**
 * Slides a sheet back down, then closes it. It stays a modal dialog until it's
 * out of sight, because Safari undims the page the moment a dialog closes.
 * `now` is for a swipe back, which has already shown it gone.
 */
export function closeSheet(sheet: HTMLDialogElement | null, now = false): void {
  if (!sheet?.open || sheet.classList.contains(CLOSING)) return;
  sheetUp.value = null;
  if (now) {
    sheet.close();
    return;
  }
  sheet.classList.add(CLOSING);
  const done = () => {
    sheet.classList.remove(CLOSING);
    sheet.close();
  };
  // Nothing moves with Reduce Motion on, so there's nothing to wait for.
  const moving = sheet.getAnimations();
  if (moving.length === 0) done();
  else void Promise.allSettled(moving.map((a) => a.finished)).then(done);
}

/**
 * A sheet that slides up from the bottom edge, over a dimmed page. A native
 * modal dialog: open it with `openSheet`. It keeps focus inside, Escape
 * closes it, and focus goes back to the button that opened it.
 */
export function Sheet({
  dialogRef,
  labelledBy,
  onClose,
  children,
}: {
  dialogRef: RefObject<HTMLDialogElement | null>;
  /** The id of the sheet's heading. */
  labelledBy: string;
  /** Once it's shut and out of sight. */
  onClose?: () => void;
  children: ComponentChildren;
}) {
  // The screen under it can change while it's up, which takes the sheet with it.
  useEffect(
    () => () => {
      sheetUp.value = null;
    },
    [],
  );
  return (
    <dialog
      ref={dialogRef}
      class="sheet"
      tabIndex={-1}
      aria-labelledby={labelledBy}
      onClose={() => {
        sheetUp.value = null;
        onClose?.();
      }}
      onCancel={(event) => {
        event.preventDefault();
        closeSheet(event.currentTarget);
      }}
    >
      <div class="sheet-body">{children}</div>
    </dialog>
  );
}
