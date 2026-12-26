/**
 * One choice out of a few, in the menu. Radio buttons drawn as one segmented
 * control, so arrow keys move between them and a screen reader hears
 * "Theme, Auto, selected, 1 of 3".
 */
export function Segmented<T extends string>({
  name,
  label,
  options,
  value,
  onPick,
}: {
  name: string;
  label: string;
  options: readonly { value: T; label: string }[];
  value: T;
  /** `from` is the option that was picked. */
  onPick: (value: T, from: HTMLElement) => void;
}) {
  return (
    <fieldset class="menu-choice">
      <legend class="section-label">{label}</legend>
      <div class="segmented">
        {options.map((option) => (
          <label key={option.value} class="segmented-option">
            <input
              type="radio"
              name={name}
              value={option.value}
              checked={value === option.value}
              onChange={(event) => {
                onPick(option.value, event.currentTarget);
              }}
            />
            <span>{option.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
