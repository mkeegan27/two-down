import { describe, expect, it } from 'vitest';
import { fullFrom } from './full';

describe('running out of what the plan allows', () => {
  it('knows a daily limit from a spending limit', () => {
    for (const what of ['rows written', 'duration', 'requests']) {
      const cause = new Error(`Exceeded allowed ${what} in Durable Objects free tier.`);
      expect(fullFrom(cause)).toBe('today');
    }
    const cap = new Error('Exceeded the account’s spending cap for Durable Objects.');
    expect(fullFrom(cap)).toBe('later');
  });

  it('leaves any other failure as one', () => {
    expect(fullFrom(new Error('No such team'))).toBeNull();
    expect(fullFrom(new Error('Durable Object is overloaded.'))).toBeNull();
    expect(fullFrom('Exceeded')).toBeNull();
  });
});
