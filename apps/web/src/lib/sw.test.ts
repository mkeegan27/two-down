import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';

/** What the server sends a phone, decrypted (`sendNotice` in packages/pair/src/server/push.ts). */
const NOTICE = {
  title: 'Sam left you a hint',
  body: 'Your turn.',
  navigate: 'https://two-down.test/play/team?day=2026-12-18',
  tag: 'team20261218',
};

type Handler = (event: object) => void;

/** Runs public/sw.js as a browser would, on a phone with `pages` of the app open. */
function worker(pages: object[] = []) {
  const handlers = new Map<string, Handler>();
  const showNotification = vi.fn(() => Promise.resolve());
  const openWindow = vi.fn(() => Promise.resolve());
  const self = {
    addEventListener: (type: string, handler: Handler) => handlers.set(type, handler),
    registration: { showNotification },
    clients: { matchAll: () => Promise.resolve(pages), openWindow },
  };
  const code = readFileSync(new URL('../../public/sw.js', import.meta.url), 'utf8');
  // eslint-disable-next-line @typescript-eslint/no-implied-eval, @typescript-eslint/no-unsafe-call -- it's a script, not a module
  new Function('self', code)(self);

  /** Sends it an event, and waits for the work it asks the browser to wait for. */
  async function send(type: string, event: object) {
    let work: unknown;
    handlers.get(type)?.({ ...event, waitUntil: (promise: unknown) => (work = promise) });
    expect(work).toBeInstanceOf(Promise);
    await work;
  }
  return { send, showNotification, openWindow };
}

describe('notifications', () => {
  it('shows what the server sent, in place of the same game’s last one', async () => {
    const { send, showNotification } = worker();
    await send('push', { data: { json: () => ({ web_push: 8030, notification: NOTICE }) } });
    expect(showNotification).toHaveBeenCalledExactlyOnceWith(
      NOTICE.title,
      expect.objectContaining({
        body: NOTICE.body,
        tag: NOTICE.tag,
        renotify: true,
        data: { navigate: NOTICE.navigate },
      }),
    );
  });

  const tap = () => ({ notification: { close: vi.fn(), data: { navigate: NOTICE.navigate } } });

  it('opens the game when tapped', async () => {
    const { send, openWindow } = worker();
    const tapped = tap();
    await send('notificationclick', tapped);
    expect(tapped.notification.close).toHaveBeenCalledOnce();
    expect(openWindow).toHaveBeenCalledExactlyOnceWith(NOTICE.navigate);
  });

  it('takes the app to the game when it’s open already', async () => {
    const page = {
      focus: vi.fn(() => Promise.resolve()),
      navigate: vi.fn(() => Promise.resolve()),
    };
    const { send, openWindow } = worker([page]);
    await send('notificationclick', tap());
    expect(page.focus).toHaveBeenCalledOnce();
    expect(page.navigate).toHaveBeenCalledExactlyOnceWith(NOTICE.navigate);
    expect(openWindow).not.toHaveBeenCalled();
  });
});
