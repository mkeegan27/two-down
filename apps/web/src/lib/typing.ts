import { backspace, submitMode, typeLetter } from '../store';
import { useHardwareKeys } from './hardware-keys';

/** On a keyboard, typing goes to whichever word the keys point at, and Enter plays it. */
export function useTyping(submit: () => void = submitMode): void {
  useHardwareKeys({ letter: typeLetter, back: backspace, enter: submit });
}
