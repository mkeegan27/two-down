import { nudgeText, type TeamInfo, type Turn } from '@two-down/game';
import { playLink } from './api';
import { canShare } from './invite';

/** Shares `text` with a link to the team's game, or copies the link where there's no share sheet. */
export async function sendPlayLink(
  t: TeamInfo,
  text: string,
  which?: Parameters<typeof playLink>[1],
): Promise<'shared' | 'copied' | 'closed' | 'failed'> {
  const url = playLink(t.id, which);
  if (canShare()) {
    try {
      await navigator.share({ title: '2 Down', text, url });
      return 'shared';
    } catch (error) {
      // Closing the share sheet isn't a failure.
      if (error instanceof DOMException && error.name === 'AbortError') return 'closed';
    }
  }
  try {
    await navigator.clipboard.writeText(url);
    return 'copied';
  } catch {
    return 'failed';
  }
}

/** The text for a partner who isn't looking: what you just did, and that it's their turn. */
export function turnText(last: Turn | null, seat: TeamInfo['seat']): string {
  return nudgeText(last?.seat === seat ? last.kind : null);
}
