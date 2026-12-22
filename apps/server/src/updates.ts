/**
 * Adding someone to the email list for updates, which lives in Kit, a
 * newsletter service. Kit sends the confirmation and handles unsubscribing.
 * Nobody is on the list until they've tapped the link in that email. Nothing
 * about the sign-up is kept or logged here, and Kit is told only the address.
 */

export interface UpdatesEnv {
  /** Kit's v4 API key. */
  KIT_API_KEY?: string;
  /** The Kit form people join, which must have its confirmation email turned on. */
  KIT_FORM_ID?: string;
}

const KIT = 'https://api.kit.com/v4';
const KIT_TIMEOUT_MS = 8000;

/** The longest address email allows. */
const MAX_EMAIL_LENGTH = 254;

/** Something@somewhere.tld. The confirmation email is the real check. */
const EMAIL = /^[^\s@<>(),;:"\\]+@[^\s@<>(),;:"\\]+\.[^\s@<>(),;:"\\.]+$/;

/** An email address, trimmed, or null if it can't be one. */
export function cleanEmail(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const email = raw.trim();
  return email.length <= MAX_EMAIL_LENGTH && EMAIL.test(email) ? email : null;
}

/**
 * Asks Kit to email `email` a link to confirm from. A new address and a known
 * one get the same answer, so this can't be used to look people up.
 */
export async function signUp(
  email: string,
  { key, form }: { key: string; form: string },
  send: typeof fetch = (input, init) => fetch(input, init),
): Promise<'sent' | 'refused' | 'failed'> {
  const post = (path: string, body: unknown) =>
    send(`${KIT}${path}`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'application/json',
        'x-kit-api-key': key,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(KIT_TIMEOUT_MS),
    });
  try {
    // Inactive means unconfirmed. Kit's default, active, would skip the confirmation.
    // Someone already on the list stays as they are.
    const added = await post('/subscribers', { email_address: email, state: 'inactive' });
    if (added.status === 422) return 'refused';
    if (!added.ok) return failed(added.status);
    // Joining the form is what sends the confirmation email.
    const joined = await post(`/forms/${encodeURIComponent(form)}/subscribers`, {
      email_address: email,
    });
    return joined.ok ? 'sent' : failed(joined.status);
  } catch {
    return failed('no answer');
  }
}

/** Logs why, without the address or anything Kit said about it. */
function failed(why: number | string): 'failed' {
  console.error(`Kit didn’t take a sign-up: ${why}`);
  return 'failed';
}
