import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanEmail, signUp } from './updates';

const KIT = { key: 'key', form: '42' };
const ADDRESS = 'sam@example.com';

/** A stand-in for Kit that answers with each status in turn. */
function kit(...statuses: number[]) {
  const calls: { url: string; key: string | null; body: unknown }[] = [];
  const send = ((url: string, init: RequestInit) => {
    calls.push({
      url,
      key: new Headers(init.headers).get('x-kit-api-key'),
      body: JSON.parse(init.body as string),
    });
    const status = statuses.shift();
    return status
      ? Promise.resolve(new Response('{}', { status }))
      : Promise.reject(new Error(`No answer about ${ADDRESS}`));
  }) as typeof fetch;
  return { calls, send };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('cleanEmail', () => {
  it('trims an address, and refuses what can’t be one', () => {
    expect(cleanEmail(` ${ADDRESS} `)).toBe(ADDRESS);
    expect(cleanEmail('sam+2down@mail.example.co.uk')).toBe('sam+2down@mail.example.co.uk');
    const bad = ['', 'sam', 'sam@example', 'sam@@example.com', 'a b@example.com', null, 7];
    for (const raw of [...bad, 'sam@example.com,maya@example.com', `${'a'.repeat(250)}@b.co`]) {
      expect(cleanEmail(raw)).toBeNull();
    }
  });
});

describe('signUp', () => {
  it('adds the address as unconfirmed, then to the form that emails it', async () => {
    const { calls, send } = kit(201, 201);
    expect(await signUp(ADDRESS, KIT, send)).toBe('sent');
    expect(calls).toEqual([
      {
        url: 'https://api.kit.com/v4/subscribers',
        key: 'key',
        body: { email_address: ADDRESS, state: 'inactive' },
      },
      {
        url: 'https://api.kit.com/v4/forms/42/subscribers',
        key: 'key',
        body: { email_address: ADDRESS },
      },
    ]);
  });

  it('answers the same for an address that’s already on the list', async () => {
    expect(await signUp(ADDRESS, KIT, kit(200, 200).send)).toBe('sent');
  });

  it('says so when Kit refuses the address', async () => {
    expect(await signUp(ADDRESS, KIT, kit(422).send)).toBe('refused');
  });

  it('fails without logging the address when Kit does', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    for (const statuses of [[401], [201, 500], []]) {
      expect(await signUp(ADDRESS, KIT, kit(...statuses).send)).toBe('failed');
    }
    expect(log).toHaveBeenCalledTimes(3);
    expect(JSON.stringify(log.mock.calls)).not.toContain(ADDRESS);
  });
});
