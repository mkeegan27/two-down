import { BackButton } from '@two-down/ui';
import { go } from '../path';

export const HOME = '/lab/party';

/** Out of a party's screen. This phone keeps its place: the link or the code goes straight back in. */
export function Back() {
  return (
    <BackButton
      onClick={() => {
        go(HOME);
      }}
    />
  );
}
