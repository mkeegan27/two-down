/**
 * Makes, lists and revokes practice keys on the live site (see
 * apps/server/src/practice.ts). Needs the admin token the site was deployed
 * with, in PRACTICE_ADMIN_TOKEN.
 *
 *   pnpm practice:key new --phones 15 --hours 24 --label "family chat"
 *   pnpm practice:key list
 *   pnpm practice:key revoke <id>                 stop the link; unlocked phones stay unlocked
 *   pnpm practice:key revoke <id> --lock-phones   ...and lock every phone it unlocked
 *   pnpm practice:key lock-all                    stop every link and lock every phone (e.g. at launch)
 *
 * --url points it at another deploy, such as a PR preview or local dev
 * (default https://2down.mikekeegan.com).
 */

import { parseArgs } from 'node:util';

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: {
    phones: { type: 'string', default: '1' },
    hours: { type: 'string', default: '24' },
    label: { type: 'string', default: '' },
    url: { type: 'string', default: 'https://2down.mikekeegan.com' },
    'lock-phones': { type: 'boolean', default: false },
  },
});

const token = process.env.PRACTICE_ADMIN_TOKEN;
if (!token) {
  console.error('Set PRACTICE_ADMIN_TOKEN to the admin token the site was deployed with.');
  process.exit(1);
}
const base = values.url.replace(/\/+$/, '');

async function call(path: string, body?: unknown): Promise<unknown> {
  const res = await fetch(`${base}/api/practice/keys${path}`, {
    method: body === undefined && path === '' ? 'GET' : 'POST',
    headers: {
      authorization: `Bearer ${token ?? ''}`,
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  if (res.status === 404) {
    throw new Error(
      `${base} doesn’t know that token (or that key). Check PRACTICE_ADMIN_TOKEN and --url.`,
    );
  }
  if (!res.ok) throw new Error(`${base} answered ${res.status}: ${await res.text()}`);
  return res.json();
}

const when = (ms: number) => new Date(ms).toLocaleString();

interface Summary {
  id: string;
  label: string;
  expiresAt: number;
  maxPhones: number;
  phones: number;
  status: string;
}

const [command, id] = positionals;
if (command === 'new') {
  const made = (await call('', {
    label: values.label,
    hours: Number(values.hours),
    phones: Number(values.phones),
  })) as { id: string; path: string; expiresAt: number; maxPhones: number };
  console.log(base + made.path);
  console.log(
    `Key ${made.id}: unlocks up to ${made.maxPhones} phone${made.maxPhones === 1 ? '' : 's'}, until ${when(made.expiresAt)}.`,
  );
} else if (command === 'list') {
  const keys = (await call('')) as Summary[];
  if (keys.length === 0) console.log('No practice keys yet.');
  for (const k of keys) {
    const label = k.label ? `  ${k.label}` : '';
    console.log(
      `${k.id}  ${k.status.padEnd(7)}  ${k.phones}/${k.maxPhones} phones  until ${when(k.expiresAt)}${label}`,
    );
  }
} else if (command === 'revoke' && id) {
  const lock = values['lock-phones'];
  const action = lock ? 'lock' : 'revoke';
  const k = (await call(`/${encodeURIComponent(id)}/${action}`, {})) as Summary & {
    locked?: number;
  };
  console.log(
    lock
      ? `Key ${k.id} revoked, and ${k.locked ?? 0} phone${k.locked === 1 ? '' : 's'} it unlocked locked again.`
      : `Key ${k.id} revoked. Phones it already unlocked stay unlocked (add --lock-phones to lock them).`,
  );
} else if (command === 'lock-all') {
  const { locked } = (await call('/lock-all', {})) as { locked: number };
  console.log(`Every key revoked, and ${locked} phone${locked === 1 ? '' : 's'} locked again.`);
} else {
  console.log('Usage: pnpm practice:key new [--phones 15] [--hours 24] [--label "family chat"]');
  console.log('       pnpm practice:key list');
  console.log('       pnpm practice:key revoke <id> [--lock-phones]');
  console.log('       pnpm practice:key lock-all');
  console.log('Add --url <site> to use a preview or local dev.');
  process.exit(command ? 1 : 0);
}
