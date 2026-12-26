import { setSound, soundOn } from '../lib/sound';
import { Segmented } from './Segmented';

const CHOICES: { value: 'off' | 'on'; label: string }[] = [
  { value: 'off', label: 'Off' },
  { value: 'on', label: 'On' },
];

/** The tune at the win, and the notes on the way to it. Turning it on plays a few. */
export function SoundPicker() {
  return (
    <Segmented
      name="sound"
      label="Sound"
      options={CHOICES}
      value={soundOn.value ? 'on' : 'off'}
      onPick={(value) => {
        setSound(value === 'on');
      }}
    />
  );
}
