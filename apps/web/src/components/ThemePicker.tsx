import { setTheme, themeChoice, type ThemeChoice } from '../lib/theme';

const CHOICES: { value: ThemeChoice; label: string }[] = [
  { value: 'system', label: 'Auto' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
];

/**
 * Light, dark, or whatever the phone is set to. Three radio buttons drawn as
 * one segmented control, so arrow keys move between them and a screen reader
 * hears "Theme, Auto, selected, 1 of 3".
 */
export function ThemePicker() {
  return (
    <fieldset class="theme-picker">
      <legend class="section-label">Theme</legend>
      <div class="segmented">
        {CHOICES.map(({ value, label }) => (
          <label key={value} class="segmented-option">
            <input
              type="radio"
              name="theme"
              value={value}
              checked={themeChoice.value === value}
              onChange={(event) => {
                setTheme(value, event.currentTarget);
              }}
            />
            <span>{label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
