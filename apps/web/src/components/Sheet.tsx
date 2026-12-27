import type { ComponentChildren, RefObject } from 'preact';

const CLOSING = 'sheet--closing';

/**
 * Opens a sheet with focus on the sheet itself. Left to the browser, focus goes
 * to the first control, and an iPhone rings it as though someone had tabbed there.
 */
export function openSheet(sheet: HTMLDialogElement | null): void {
  sheet?.showModal();
  sheet?.focus();
}

/**
 * Slides a sheet back down, then closes it. It stays a modal dialog until it's
 * out of sight, because Safari undims the page the moment a dialog closes.
 */
export function closeSheet(sheet: HTMLDialogElement | null): void {
  if (!sheet?.open || sheet.classList.contains(CLOSING)) return;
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
  return (
    <dialog
      ref={dialogRef}
      class="sheet"
      tabIndex={-1}
      aria-labelledby={labelledBy}
      onClose={onClose}
      onCancel={(event) => {
        event.preventDefault();
        closeSheet(event.currentTarget);
      }}
    >
      <div class="sheet-body">{children}</div>
    </dialog>
  );
}
