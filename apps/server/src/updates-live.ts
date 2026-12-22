/**
 * The email sign-up for updates (see updates.ts for where addresses go).
 *
 *   GET  /api/updates   { open }: whether this site takes sign-ups
 *   POST /api/updates   { email }: sends that address an email to confirm from
 *
 * Without a Kit key and form, sign-ups are closed.
 */

import { sameOrigin } from '@two-down/pair/server';
import { answer, error, readBody } from './live.ts';
import type { Env } from './objects.ts';
import { cleanEmail, signUp } from './updates.ts';

export async function handleUpdates(request: Request, env: Env): Promise<Response | null> {
  if (new URL(request.url).pathname !== '/api/updates') return null;
  const { KIT_API_KEY: key, KIT_FORM_ID: form } = env;
  if (request.method === 'GET') return answer({ open: Boolean(key && form) });
  if (request.method !== 'POST') return error(405, 'Method not allowed');
  if (!sameOrigin(request)) return error(403, 'Wrong origin');
  if (!key || !form) return error(404, 'Sign-ups are closed');

  const email = cleanEmail((await readBody(request))?.email);
  if (!email) return error(400, 'Send { email }');
  const result = await signUp(email, { key, form });
  if (result === 'refused') return error(400, 'That address can’t get email');
  return result === 'sent' ? answer({ ok: true }) : error(502, 'Couldn’t sign you up');
}
