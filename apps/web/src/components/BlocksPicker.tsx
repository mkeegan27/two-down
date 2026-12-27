import { useEffect } from 'preact/hooks';
import { blocksChoice, readyWood, setBlocks, type BlocksChoice } from '../lib/theme';
import { Segmented } from './Segmented';

const CHOICES: { value: BlocksChoice; label: string }[] = [
  { value: 'plain', label: 'Plain' },
  { value: 'wood', label: 'Carved wood' },
];

/** What the blocks are made of. Either goes with light or dark. */
export function BlocksPicker() {
  useEffect(readyWood, []);
  return (
    <Segmented
      name="blocks"
      label="Blocks"
      options={CHOICES}
      value={blocksChoice.value}
      onPick={setBlocks}
    />
  );
}
