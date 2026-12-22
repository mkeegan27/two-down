import { describe, expect, it } from 'vitest';
import { inAppBrowser } from './inapp';

const IOS = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15';
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 7';
const CHROME = 'AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36';

describe('inAppBrowser', () => {
  it('leaves real browsers alone', () => {
    expect(inAppBrowser(`${IOS} (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1`)).toBe(
      null,
    );
    expect(inAppBrowser(`${IOS} (KHTML, like Gecko) CriOS/130.0 Mobile/15E148 Safari/604.1`)).toBe(
      null,
    );
    expect(inAppBrowser(`${ANDROID}) ${CHROME}`)).toBe(null);
  });

  it('names the app when it says', () => {
    expect(inAppBrowser(`${IOS} Mobile/15E148 Reddit/2026.1`)).toEqual({
      app: 'Reddit',
      browser: 'Safari',
    });
    expect(inAppBrowser(`${ANDROID}; wv) ${CHROME} Instagram 300.0`)).toEqual({
      app: 'Instagram',
      browser: 'Chrome',
    });
  });

  it('catches unnamed web views', () => {
    expect(inAppBrowser(`${ANDROID}; wv) ${CHROME}`)).toEqual({ app: null, browser: 'Chrome' });
    expect(inAppBrowser(`${IOS} (KHTML, like Gecko) Mobile/15E148`)).toEqual({
      app: null,
      browser: 'Safari',
    });
  });

  it('knows a home screen app is not one', () => {
    expect(inAppBrowser(`${IOS} (KHTML, like Gecko) Mobile/15E148`, true)).toBe(null);
  });
});
