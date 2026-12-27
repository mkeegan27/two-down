import { inviteText, type TeamInfo } from '@two-down/game';
import { joinLink } from './api';

/** Whether this phone has a share sheet. Where it doesn't, invites are copied instead. */
export const canShare = () => typeof navigator.share === 'function';

/** What to say with a team's join link: about the hint waiting in it, or just who's asking. */
export function inviteMessage(t: Pick<TeamInfo, 'hint' | 'names' | 'seat'>): string {
  return t.hint
    ? inviteText(t.hint.colors)
    : `${t.names[t.seat] ?? 'A friend'} wants to play 2 Down with you.`;
}

/** A team's join link, for the code in its invite. */
export const inviteLink = (t: Pick<TeamInfo, 'hint'>, code: string) =>
  joinLink(code, t.hint !== undefined);

/** Copies a team's join link and nothing else. False if it couldn't. */
export async function copyInviteLink(t: TeamInfo): Promise<boolean> {
  if (!t.invite) return false;
  try {
    await navigator.clipboard.writeText(inviteLink(t, t.invite));
    return true;
  } catch {
    return false;
  }
}

/** Shares a team's invite, or copies it. False if it didn't go anywhere. */
export async function sendInvite(
  t: Pick<TeamInfo, 'hint' | 'names' | 'seat' | 'invite'>,
): Promise<boolean> {
  if (!t.invite) return false;
  const text = inviteMessage(t);
  const url = inviteLink(t, t.invite);
  try {
    if (canShare()) await navigator.share({ title: '2 Down', text, url });
    else await navigator.clipboard.writeText(`${text}\n${url}`);
    return true;
  } catch {
    // They closed the share sheet, or the browser wants a fresh tap.
    return false;
  }
}
