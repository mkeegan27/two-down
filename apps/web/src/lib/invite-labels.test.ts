import type { TeamInfo } from '@two-down/game';
import { describe, expect, it } from 'vitest';
import { openInviteLabels } from './invite-labels';

const team = (id: string, partner: string | null, hint?: string): TeamInfo => ({
  id,
  seat: 1,
  names: { 1: 'Maya', 2: partner },
  today: '2026-12-18',
  hasPuzzle: true,
  invite: partner ? null : `${id}.invite`,
  shortCode: null,
  ...(hint && { hint: { word: hint, colors: [] } }),
});

const labels = (...teams: TeamInfo[]) => [...openInviteLabels(teams).values()];

describe('openInviteLabels', () => {
  it('leaves a lone open invite alone', () => {
    expect(labels(team('a', 'Sam'), team('b', null, 'hare'))).toEqual([]);
  });

  it('names each of several by the hint sent with it', () => {
    expect(labels(team('a', null, 'hare'), team('b', 'Sam'), team('c', null, 'hold'))).toEqual([
      'HARE invite',
      'HOLD invite',
    ]);
  });

  it('numbers the ones that would still read the same', () => {
    expect(
      labels(team('a', null), team('b', null, 'hare'), team('c', null), team('d', null, 'hare')),
    ).toEqual(['New partner', 'HARE invite', 'New partner 2', 'HARE invite 2']);
  });
});
