/** The part of the screen's width that a camera at the side doesn't cover, in px. */
export function openSides(): { left: number; width: number } {
  const css = getComputedStyle(document.body);
  const left = parseFloat(css.paddingLeft) || 0;
  const right = parseFloat(css.paddingRight) || 0;
  return { left, width: document.documentElement.clientWidth - left - right };
}
