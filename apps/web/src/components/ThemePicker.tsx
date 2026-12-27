import { setTheme, themeChoice, type ThemeChoice } from '../lib/theme';
import { Segmented } from './Segmented';

const CHOICES: { value: ThemeChoice; label: string }[] = [
  { value: 'system', label: 'Auto' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
];

/** Light, dark, or whatever the phone is set to. */
export function ThemePicker() {
  return (
    <Segmented
      name="theme"
      label="Theme"
      options={CHOICES}
      value={themeChoice.value}
      onPick={setTheme}
    />
  );
}
