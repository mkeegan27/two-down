import { describe, expect, it } from 'vitest';
import { addressKey } from './limits';

describe('addressKey', () => {
  it('keeps an IPv4 address whole', () => {
    expect(addressKey('203.0.113.7')).toBe('203.0.113.7');
  });

  it('counts every address in an IPv6 /64 as one, however it is written', () => {
    const key = addressKey('2001:db8:1:2:aaaa:bbbb:cccc:dddd');
    expect(addressKey('2001:db8:1:2::1')).toBe(key);
    expect(addressKey('2001:0DB8:0001:0002::ffff')).toBe(key);
    expect(addressKey('2001:db8:1:3::1')).not.toBe(key);
    expect(addressKey('2001:db8::1')).toBe(addressKey('2001:db8:0:0:5::'));
  });

  it('copes with no address', () => {
    expect(addressKey(null)).toBe('unknown');
  });
});
