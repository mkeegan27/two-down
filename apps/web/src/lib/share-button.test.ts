import { describe, expect, it } from 'vitest';
import { shareButton } from './share-button';

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15';
const IPAD = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15';

describe('where Share is', () => {
  it('follows the version of Safari on an iPhone, whatever iOS it says it is', () => {
    const safari = (version: string) =>
      shareButton(`${IPHONE} (KHTML, like Gecko) Version/${version} Mobile/15E148 Safari/604.1`);
    expect(safari('18.6')).toBe('bottom');
    expect(safari('26.4')).toBe('more');
    expect(safari('27.3')).toBe('page-menu');
    expect(safari('28.0')).toBe('page-menu');
  });

  it('is at the top on an iPad', () => {
    expect(shareButton(`${IPAD} (KHTML, like Gecko) Version/27.0 Safari/605.1.15`)).toBe('top');
  });

  it('is somewhere else in other browsers', () => {
    expect(shareButton(`${IPHONE} CriOS/147.0 Mobile/15E148 Safari/604.1`)).toBe('address');
    expect(shareButton(`${IPAD} CriOS/147.0 Safari/605.1.15`)).toBe('address');
    expect(shareButton(`${IPHONE} FxiOS/147.0 Mobile/15E148 Safari/605.1.15`)).toBe('menu');
    expect(shareButton(`${IPHONE} Version/26.0 EdgiOS/147.0 Mobile/15E148 Safari/604.1`)).toBe(
      'menu',
    );
    expect(shareButton(`${IPHONE} Mobile/15E148 Instagram 400.0`)).toBe('menu');
  });
});
